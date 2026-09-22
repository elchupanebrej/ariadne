// Bounded-parallel series scheduler (delivery ticket 08). Host-side
// orchestration only (ADR-0018): the attempt path, bounds, and records are
// unchanged; this module adds a claim log, a lock-protected state/budget
// gate, and a worker pool that executes whole four-condition blocks.
//
// Rules that keep the comparison valid:
// - Claims are taken in frozen schedule order (a block's four conditions
//   first, then the next block's first entry while a slow condition drains);
//   at most MAX_WORKERS attempts are in flight.
// - A claim is an atomic mkdir under <series>/claims/<attemptId>; EEXIST
//   means someone else owns it. Finalization retains the claim directory
//   with a finalized.json record, never deletes it.
// - All accounting/status writes happen under one exclusive lock, with
//   in-flight attempts reserved at the most expensive retained attempt's
//   observed cost. The gate is client accounting; overshoot is disclosed.
// - Two consecutive provider stalls (no provider response) halt new claims
//   and drain in-flight work; three consecutive terminal technical failures
//   reuse the sequential pause semantics (settled entries only).
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AGENT_LIMITS, budgetCap, costOf, seriesAllowsRequest } from "./accounting.mjs";
import { writeManifest } from "./freeze.mjs";
import {
  MAX_RETRIES,
  classifyAgentAttempt,
  finalizeInterrupted,
  projectStatus,
  recordAttempt,
  retriesUsed,
  settleEntry,
} from "./series.mjs";

export const MAX_WORKERS = 5;
export const STALL_HALT_AFTER = 2;
const LOCK_POLL_MS = 25;
const LOCK_TIMEOUT_MS = 120000;
const LOCK_STALE_MS = 60000;

export function parseWorkers(value) {
  if (value === undefined || value === null || value === "" || value === true) return 1;
  const parsed = Number.parseInt(String(value), 10);
  if (!Number.isInteger(parsed) || parsed < 1) throw new Error("--workers must be an integer >= 1");
  return Math.min(parsed, MAX_WORKERS);
}

// Node's main thread may block briefly here; lock sections are milliseconds.
function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

function lockIsStale(lockDir, now) {
  let ageMs;
  try {
    ageMs = now - statSync(lockDir).mtimeMs;
  } catch {
    return true; // the lock vanished while we looked at it
  }
  if (ageMs > LOCK_STALE_MS) return true;
  try {
    const owner = JSON.parse(readFileSync(join(lockDir, "owner.json"), "utf8"));
    if (typeof owner.pid === "number" && !pidAlive(owner.pid)) return true;
  } catch {
    // No owner record yet: the holder may be between mkdir and its write.
  }
  return false;
}

// Exclusive lock around read-modify-write of series.json/status.json. mkdir is
// atomic; a lock older than LOCK_STALE_MS or owned by a dead pid is reclaimed.
export function withSeriesLock(seriesPath, fn) {
  const lockDir = join(seriesPath, "locks", "state.lock");
  mkdirSync(join(seriesPath, "locks"), { recursive: true });
  const deadline = Date.now() + LOCK_TIMEOUT_MS;
  for (;;) {
    try {
      mkdirSync(lockDir);
      break;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      if (lockIsStale(lockDir, Date.now())) {
        rmSync(lockDir, { recursive: true, force: true });
        continue;
      }
      if (Date.now() > deadline) throw new Error(`series state lock held too long: ${lockDir}`);
      sleepSync(LOCK_POLL_MS);
    }
  }
  try {
    writeFileSync(join(lockDir, "owner.json"), JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
    return fn();
  } finally {
    // Never remove a lock another process reclaimed as stale under us.
    try {
      const owner = JSON.parse(readFileSync(join(lockDir, "owner.json"), "utf8"));
      if (owner.pid === process.pid) rmSync(lockDir, { recursive: true, force: true });
    } catch {
      // Owner record unreadable: leave the lock for stale reclamation.
    }
  }
}

function claimPath(seriesPath, attemptId) {
  return join(seriesPath, "claims", attemptId);
}

// Atomic claim: mkdir either creates the claim or fails with EEXIST.
export function claimAttempt(seriesPath, claim) {
  const dir = claimPath(seriesPath, claim.attemptId);
  mkdirSync(join(seriesPath, "claims"), { recursive: true });
  try {
    mkdirSync(dir);
  } catch (error) {
    if (error.code === "EEXIST") return false;
    throw error;
  }
  writeManifest(join(dir, "claim.json"), {
    at: new Date().toISOString(),
    pid: process.pid,
    attemptId: claim.attemptId,
    entryId: claim.entryId,
    retry: claim.retry,
  });
  return true;
}

export function finalizeClaim(seriesPath, attemptId, record) {
  writeManifest(join(claimPath(seriesPath, attemptId), "finalized.json"), {
    at: new Date().toISOString(),
    attemptId,
    outcome: record.outcome ?? null,
    retry: record.retry ?? null,
    usageStatus: record.usageSummary?.status ?? "missing",
    interrupted: record.interrupted === true,
  });
}

export function listClaims(seriesPath) {
  const dir = join(seriesPath, "claims");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).sort().map((attemptId) => {
    let claim = null;
    try {
      claim = JSON.parse(readFileSync(join(dir, attemptId, "claim.json"), "utf8"));
    } catch {
      claim = null;
    }
    return { attemptId, finalized: existsSync(join(dir, attemptId, "finalized.json")), claim };
  });
}

// Case+repetition blocks in frozen schedule order: each holds the four
// conditions exactly once. Parallel execution keeps blocks whole by claiming
// strictly in schedule order.
export function scheduleBlocks(schedule) {
  const blocks = [];
  for (const entry of schedule) {
    const last = blocks[blocks.length - 1];
    if (last && last.caseId === entry.caseId && last.repetition === entry.repetition) {
      last.entries.push(entry);
    } else {
      blocks.push({ caseId: entry.caseId, repetition: entry.repetition, entries: [entry] });
    }
  }
  return blocks;
}

// Each in-flight attempt is reserved at the most expensive retained attempt's
// observed cost (0 until a cost is observed). A projection for the shared cap,
// not a provider-invoice guarantee: overshoot stays disclosed.
export function attemptReserveUsd(state) {
  let max = 0;
  for (const est of Object.values(state.entries)) {
    for (const attempt of est.attempts ?? []) {
      const cost = costOf(attempt.usageSummary);
      if (typeof cost === "number") max = Math.max(max, cost);
    }
  }
  return max;
}

export function inFlightUsd(state) {
  let sum = 0;
  for (const flight of Object.values(state.control?.inFlight ?? {})) {
    if (typeof flight.reservedUsd === "number") sum += flight.reservedUsd;
  }
  return sum;
}

// Pre-claim gate: observed cost plus in-flight reservations against the cap.
export function budgetStopWithReserve(state) {
  const cap = budgetCap(state);
  const gate = seriesAllowsRequest(
    state.totals.costObserved + inFlightUsd(state),
    state.totals.costMissing,
    cap.usd,
  );
  if (!gate.allowed) {
    if (!state.control.stoppedReason) state.control.stoppedReason = gate.reason;
    return true;
  }
  return false;
}

function attemptIdFor(entry, est) {
  return est.attempts.length === 0 ? entry.attemptId : `${entry.attemptId}--retry${est.attempts.length}`;
}

// First work item in frozen schedule order: unfinished entries first, then
// retry-eligible terminal technical entries (single budgeted retry).
export function nextCandidate(state, seriesPath, skip = new Set()) {
  for (const entry of state.schedule) {
    const est = state.entries[entry.entryId] ?? { status: "unexecuted", outcome: "unexecuted", attempts: [] };
    if (est.status === "complete") {
      if (est.outcome === "inconclusive-technical" && retriesUsed(est) < MAX_RETRIES) {
        const attemptId = attemptIdFor(entry, est);
        if (!skip.has(attemptId) && !existsSync(claimPath(seriesPath, attemptId))) {
          return { entry, attemptId, retry: est.attempts.length };
        }
      }
      continue;
    }
    const attemptId = attemptIdFor(entry, est);
    if (!skip.has(attemptId) && !existsSync(claimPath(seriesPath, attemptId))) {
      return { entry, attemptId, retry: est.attempts.length };
    }
  }
  return null;
}

// Recover crash residue before any new claim. An unfinalized claim whose
// attempt process fully retained its trace (adopt returns a result) is
// recorded from that retained trace instead of being discarded. Anything else
// is finalized as inconclusive-technical with missing telemetry (never silent
// success, never a free rerun), exactly like the sequential in-progress path.
// The single retry stays available afterwards.
export function recoverUnfinished(state, seriesPath, { adopt = null } = {}) {
  let recovered = 0;
  for (const entry of state.schedule) {
    const est = state.entries[entry.entryId]
      ?? (state.entries[entry.entryId] = { status: "unexecuted", outcome: "unexecuted", attempts: [] });
    const related = listClaims(seriesPath).filter(
      (claim) => claim.attemptId === entry.attemptId || claim.attemptId.startsWith(`${entry.attemptId}--retry`),
    );
    for (const claim of related) {
      if (claim.finalized) continue;
      if (est.attempts.some((attempt) => attempt.attemptId === claim.attemptId)) {
        finalizeClaim(seriesPath, claim.attemptId, { outcome: "recorded" });
        continue;
      }
      const target = state.schedule.find((candidate) => candidate.entryId === claim.claim?.entryId) ?? entry;
      const adopted = adopt ? adopt(claim) : null;
      if (adopted) {
        applyParallelResult(state, seriesPath, {
          entry: target,
          attemptId: claim.attemptId,
          retry: claim.claim?.retry ?? est.attempts.length,
        }, adopted);
        recovered += 1;
        continue;
      }
      est.partial = { note: "scheduler stopped before retention; finalized as interrupted", claim: claim.attemptId };
      finalizeInterrupted(state, entry, est, claim.attemptId);
      est.status = "complete";
      est.outcome = "inconclusive-technical";
      settleEntry(state, est);
      finalizeClaim(seriesPath, claim.attemptId, { outcome: "inconclusive-technical", interrupted: true });
      recovered += 1;
    }
    if (est.status === "in-progress" && !related.some((claim) => !claim.finalized)) {
      est.partial = { note: "in-progress without a claim; finalized as interrupted" };
      finalizeInterrupted(state, entry, est);
      est.status = "complete";
      est.outcome = "inconclusive-technical";
      settleEntry(state, est);
      recovered += 1;
    }
  }
  return recovered;
}

// Apply one completed attempt under the caller's lock: retain the record,
// clear its in-flight reservation, track provider stalls, and settle the
// entry (pause counting only when no retry will run).
export function applyParallelResult(state, seriesPath, claim, result) {
  const entry = claim.entry;
  const est = state.entries[entry.entryId]
    ?? (state.entries[entry.entryId] = { status: "unexecuted", outcome: "unexecuted", attempts: [] });
  const classified = classifyAgentAttempt(result);
  const record = {
    retry: claim.retry,
    attemptId: claim.attemptId,
    at: new Date().toISOString(),
    exit: result.exit ?? null,
    timedOut: result.timedOut ?? false,
    elapsedSeconds: result.elapsedSeconds ?? "missing",
    usageSummary: result.usageSummary ?? { status: "missing" },
    verifyPass: result.verifyPass ?? false,
    fixtureCheckOk: result.fixtureCheckOk ?? null,
    scenarioFailure: result.scenarioFailure ?? null,
    interrupted: result.interrupted ?? false,
    outcome: classified.outcome,
    budget: {
      tokens: classified.budget.tokens,
      overTokens: classified.budget.overTokens,
      overTime: classified.budget.overTime,
      exhausted: classified.budget.exhausted,
    },
  };
  recordAttempt(state, est, record);
  est.status = "complete";
  est.outcome = classified.outcome;
  if (state.control.inFlight) delete state.control.inFlight[claim.attemptId];
  if (result.stalled === true) {
    state.control.consecutiveProviderStalls = (state.control.consecutiveProviderStalls ?? 0) + 1;
    state.control.providerStalls = state.control.providerStalls ?? [];
    state.control.providerStalls.push({
      attemptId: claim.attemptId,
      entryId: entry.entryId,
      at: record.at,
      reason: result.stallReason ?? "no provider response",
    });
    if (state.control.consecutiveProviderStalls >= STALL_HALT_AFTER && !state.control.providerStallHalt) {
      state.control.providerStallHalt = {
        at: record.at,
        reason: `halted after ${STALL_HALT_AFTER} consecutive provider stalls; `
          + "no new claims; in-flight attempts drained (results never stop or extend a series)",
        attempts: state.control.providerStalls.slice(-STALL_HALT_AFTER).map((stall) => stall.attemptId),
      };
      if (!state.control.stoppedReason) state.control.stoppedReason = state.control.providerStallHalt.reason;
    }
  } else {
    state.control.consecutiveProviderStalls = 0;
  }
  const settled = settleEntry(state, est);
  finalizeClaim(seriesPath, claim.attemptId, record);
  return { record, settled };
}

export function writeStatusFile(seriesPath, state, meta = {}) {
  writeManifest(join(seriesPath, "status.json"), { at: new Date().toISOString(), ...projectStatus(state), ...meta });
}

// Operator stop sentinel: while <series>/STOP exists no new claim is taken;
// in-flight attempts drain normally and the reason is retained in state.
// Remove the file to resume.
function stopRequested(state, seriesPath) {
  if (!existsSync(join(seriesPath, "STOP"))) return false;
  if (!state.control.stoppedReason) {
    state.control.stoppedReason =
      "operator STOP sentinel: no new claims; in-flight attempts drained (remove STOP to resume)";
  }
  return true;
}

function claimNextLocked(state, seriesPath, started, maxEntries) {
  if (state.control.paused || state.control.providerStallHalt) return null;
  if (started >= maxEntries) return null;
  if (stopRequested(state, seriesPath)) return null;
  if (budgetStopWithReserve(state)) return null;
  const skip = new Set();
  for (;;) {
    const candidate = nextCandidate(state, seriesPath, skip);
    if (!candidate) return null;
    const claimed = claimAttempt(seriesPath, {
      attemptId: candidate.attemptId,
      entryId: candidate.entry.entryId,
      retry: candidate.retry,
    });
    if (!claimed) {
      skip.add(candidate.attemptId);
      continue;
    }
    state.control.inFlight = state.control.inFlight ?? {};
    state.control.inFlight[candidate.attemptId] = {
      entryId: candidate.entry.entryId,
      caseId: candidate.entry.caseId,
      condition: candidate.entry.condition,
      repetition: candidate.entry.repetition,
      retry: candidate.retry,
      claimedAt: new Date().toISOString(),
      reservedUsd: attemptReserveUsd(state),
      planned: { tokens: AGENT_LIMITS.maxTokens, timeSeconds: AGENT_LIMITS.timeSeconds },
    };
    const est = state.entries[candidate.entry.entryId];
    if (est) est.status = "in-progress";
    return candidate;
  }
}

// Run remaining entries with a bounded worker pool. The executor is awaited
// per claim; results are applied under the lock in completion order. Claims
// stop on pause, provider-stall halt, budget gate, or --max-entries; in-flight
// attempts always drain before returning.
export async function runSeriesParallel({
  seriesPath,
  store,
  execute,
  workers,
  maxEntries = Infinity,
  adopt = null,
  statusMeta = () => ({}),
  log = () => {},
}) {
  withSeriesLock(seriesPath, () => {
    const state = store.load();
    const recovered = recoverUnfinished(state, seriesPath, { adopt });
    store.save(state);
    writeStatusFile(seriesPath, state, statusMeta());
    if (recovered > 0) log(`SERIES-RECOVERED ${recovered} unfinished claim(s) finalized as interrupted`);
  });
  const running = new Map();
  let started = 0;
  let fatal = null;
  const claimNext = () => withSeriesLock(seriesPath, () => {
    const state = store.load();
    const claim = claimNextLocked(state, seriesPath, started, maxEntries);
    store.save(state);
    if (claim) {
      writeStatusFile(seriesPath, state, statusMeta());
      started += 1;
    }
    return claim;
  });
  for (;;) {
    while (!fatal && running.size < workers) {
      const claim = claimNext();
      if (!claim) break;
      const task = (async () => {
        let result;
        try {
          result = await execute(claim.entry, { attemptId: claim.attemptId, retry: claim.retry });
        } catch (error) {
          result = {
            exit: -1,
            timedOut: false,
            elapsedSeconds: "missing",
            usageSummary: { status: "missing" },
            verifyPass: false,
            fixtureCheckOk: null,
            infraError: String(error?.message ?? error),
          };
        }
        try {
          withSeriesLock(seriesPath, () => {
            const state = store.load();
            const entry = state.schedule.find((candidate) => candidate.entryId === claim.entry.entryId);
            applyParallelResult(state, seriesPath, { ...claim, entry }, result);
            store.save(state);
            writeStatusFile(seriesPath, state, statusMeta());
          });
        } catch (error) {
          fatal = fatal ?? error;
        }
      })();
      running.set(claim.attemptId, task);
      const clear = () => running.delete(claim.attemptId);
      task.then(clear, clear);
    }
    if (running.size === 0) break;
    await Promise.race(running.values());
  }
  if (fatal) throw fatal;
  return store.load();
}
