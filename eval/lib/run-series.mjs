// Series CLI: create / run (resume) / status for bounded comparison series.
// Offline rehearsal by default (no model calls, no spend); --live shells out
// to the slice-01 single-attempt runner per entry, reusing its bounds,
// credential handling, and isolation. Orchestration stays host-side (ADR-0018).
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { ATTEMPT_SPAWN_TIMEOUT_MS, SERIES_BUDGET_USD, budgetCap, seriesAllowsRequest } from "./accounting.mjs";
import { isAriadneCondition } from "./conditions.mjs";
import { seedGraph, stageAttempt, verifyAttempt } from "./attempt.mjs";
import { assertCorpusIntegrity, caseHash, detectCorpusMismatch, frozenCorpusFor, loadCorpus } from "./corpus.mjs";
import { readManifest, stableStringify, writeManifest } from "./freeze.mjs";
import { checkPreflight, detectEnvironmentDrift, environmentIdentity, planComparison } from "./routine.mjs";
import { isEvidenceCase, loadEvidencePack, stageEvidenceAttempt, verifyEvidenceCase } from "./scenarios.mjs";
import {
  deliverableFor,
  isEngineeringCase,
  loadEngineeringPack,
  stageEngineeringAttempt,
  verifyEngineeringCase,
} from "./engineering.mjs";
import {
  isDialogueCase,
  loadDialoguePack,
  stageDialogueAttempt,
  verifyDialogueCase,
} from "./dialogue.mjs";
import {
  acknowledgePause,
  buildSchedule,
  createSeriesState,
  projectStatus,
  runToCompletion,
} from "./series.mjs";
import { parseWorkers, runSeriesParallel, writeStatusFile } from "./parallel.mjs";

const rawArgs = process.argv.slice(2);
const cmd = rawArgs[0];
const rest = rawArgs.slice(1);
const args = new Map();
for (let i = 0; i < rest.length; i += 1) {
  const token = rest[i];
  if (!token.startsWith("--")) continue;
  const next = rest[i + 1];
  if (next === undefined || next.startsWith("--")) args.set(token, "true");
  else {
    args.set(token, next);
    i += 1;
  }
}
const repoRoot = args.get("--repo") ?? process.cwd();
const home = args.get("--home") ?? homedir();
const NODE = process.execPath;
const CLI = join(repoRoot, "dist/cli/index.js");
const CLI_BIND = "/opt/ariadne/dist/cli/index.js";
// Environment identity paths, mirroring the attempt and preflight slices.
const OPENCODE = "/home/elchupanebrej/.opencode/bin/opencode";
const MODELS = process.env.EVAL_MODELS_PATH ?? "/home/elchupanebrej/.cache/opencode/models.json";

const identity = () => environmentIdentity({ opencodePath: OPENCODE, modelsPath: MODELS, cliPath: CLI, repoRoot });
const corpusNow = () => loadCorpus({ repoRoot, home });

const seriesDir = (id) => join(repoRoot, "eval/series", id);
const seriesFile = (id) => join(seriesDir(id), "series.json");

function scheduleHash(schedule) {
  // Canonical form: series.json is written with sorted keys, so the frozen
  // hash must use the same canonicalization to survive a write/read cycle.
  return createHash("sha256").update(stableStringify(schedule)).digest("hex");
}

function loadSeries(id) {
  const state = readManifest(seriesFile(id));
  if (scheduleHash(state.schedule) !== state.scheduleHash) {
    throw new Error(`frozen schedule drifted for series ${id}; refusing to run`);
  }
  return state;
}

function storeFor(id) {
  return {
    load: () => loadSeries(id),
    save: (state) => writeManifest(seriesFile(id), state),
  };
}

// One lookup across the corpus packs; each entry knows whether it is an
// evidence-change case, an engineering case, or a dialogue/continuation case.
function caseFor(entry, packs) {
  if (isEvidenceCase(entry.caseId, packs.evidence)) {
    return { engineering: false, dialogue: false, pack: packs.evidence, manifest: packs.evidence.all[entry.caseId] };
  }
  if (isEngineeringCase(entry.caseId, packs.engineering)) {
    return { engineering: true, dialogue: false, pack: packs.engineering, manifest: packs.engineering.all[entry.caseId] };
  }
  if (isDialogueCase(entry.caseId, packs.dialogue)) {
    return { engineering: false, dialogue: true, pack: packs.dialogue, manifest: packs.dialogue.all[entry.caseId] };
  }
  return null;
}

// Offline executor ($0): the complete slice-01 development attempt path —
// real staging, graph seeding, and verification — with no model call, so the
// fixture check fails as expected and usage stays missing (never zero).
function offlineExecutor(seriesPath, packs) {
  return (entry, { attemptId }) => {
    const started = Date.now();
    const attemptRoot = join(seriesPath, "attempts", attemptId);
    rmSync(attemptRoot, { recursive: true, force: true });
    mkdirSync(attemptRoot, { recursive: true });
    const scenario = caseFor(entry, packs);
    try {
      if (scenario?.engineering) {
        const staged = stageEngineeringAttempt({
          repoRoot, home, condition: entry.condition, attemptRoot, attemptId,
          caseManifest: scenario.manifest, nodePath: NODE, cliBind: CLI_BIND,
        });
        const verify = verifyEngineeringCase({
          repoRoot, attemptRoot, condition: entry.condition, caseManifest: scenario.manifest,
          nodePath: NODE, cliPath: CLI, pack: packs.engineering,
        });
        const finishedAt = new Date().toISOString();
        writeManifest(join(attemptRoot, "records/manifest.json"), {
          attemptId,
          condition: entry.condition,
          purpose: scenario.manifest.purpose,
          caseId: scenario.manifest.caseId,
          scenario: {
            packId: scenario.pack.pack.packId,
            version: scenario.pack.pack.version,
            caseId: scenario.manifest.caseId,
            caseHash: caseHash(scenario.manifest),
            covers: scenario.manifest.covers,
            kind: scenario.manifest.kind,
            deliverable: deliverableFor(scenario.manifest),
          },
          execRoot: attemptRoot,
          retainedRoot: attemptRoot,
          model: "unexecuted",
          variant: "unexecuted",
          live: { attempted: false, reason: "offline rehearsal (no model call)" },
          seed: { ok: true, steps: [] },
          verify,
          freezeCheck: { intact: true, at: finishedAt },
          failures: [],
          startedAt: new Date(started).toISOString(),
          finishedAt,
        });
        return {
          exit: 0,
          timedOut: false,
          elapsedSeconds: Math.max(1, Math.round((Date.now() - started) / 1000)),
          usageSummary: { status: "missing", reason: "offline rehearsal (no model call)" },
          verifyPass: verify.pass,
          fixtureCheckOk: verify.checks.engineeringCheck.ok,
        };
      }
      if (scenario) {
        if (scenario.dialogue) {
          const staged = stageDialogueAttempt({
            repoRoot, home, condition: entry.condition, attemptRoot, attemptId, caseManifest: scenario.manifest,
            nodePath: NODE, cliBind: CLI_BIND, seedNodePath: NODE, cliPath: CLI,
          });
          if (staged.error) {
            return {
              exit: 2, timedOut: false, elapsedSeconds: Math.round((Date.now() - started) / 1000),
              usageSummary: { status: "missing", reason: `scenario staging failed: ${staged.error}` },
              verifyPass: false, fixtureCheckOk: false,
            };
          }
          const verify = verifyDialogueCase({
            repoRoot, attemptRoot, condition: entry.condition, caseManifest: scenario.manifest, nodePath: NODE, cliPath: CLI,
          });
          const finishedAt = new Date().toISOString();
          writeManifest(join(attemptRoot, "records/manifest.json"), {
            attemptId,
            condition: entry.condition,
            purpose: scenario.manifest.purpose,
            caseId: scenario.manifest.caseId,
            scenario: {
              packId: "dialogue", version: scenario.pack.pack.version, caseId: scenario.manifest.caseId,
              caseHash: caseHash(scenario.manifest),
              covers: scenario.manifest.covers, kind: scenario.manifest.kind,
              policyId: scenario.manifest.responsePolicy.id,
              policyVersion: scenario.manifest.responsePolicy.version,
            },
            execRoot: attemptRoot,
            retainedRoot: attemptRoot,
            model: "unexecuted",
            variant: "unexecuted",
            live: { attempted: false, reason: "offline rehearsal (no model call)" },
            seed: { ok: true, steps: staged.seed?.transcript?.map((t) => ({ args: t.args, exit: t.exit })) ?? [] },
            verify,
            freezeCheck: { intact: true, at: finishedAt },
            failures: [],
            startedAt: new Date(started).toISOString(),
            finishedAt,
          });
          return {
            exit: 0,
            timedOut: false,
            elapsedSeconds: Math.max(1, Math.round((Date.now() - started) / 1000)),
            usageSummary: { status: "missing", reason: "offline rehearsal (no model call)" },
            verifyPass: verify.pass,
            fixtureCheckOk: verify.checks.dialogueCheck.ok,
          };
        }
        const staged = stageEvidenceAttempt({
          repoRoot, home, condition: entry.condition, attemptRoot, attemptId, caseManifest: scenario.manifest,
          nodePath: NODE, cliBind: CLI_BIND, seedNodePath: NODE, cliPath: CLI,
        });
        if (staged.error) {
          return {
            exit: 2, timedOut: false, elapsedSeconds: Math.round((Date.now() - started) / 1000),
            usageSummary: { status: "missing", reason: `scenario staging failed: ${staged.error}` },
            verifyPass: false, fixtureCheckOk: false,
          };
        }
        const verify = verifyEvidenceCase({
          repoRoot, attemptRoot, condition: entry.condition, caseManifest: scenario.manifest, nodePath: NODE, cliPath: CLI,
        });
        // Offline evidence attempts retain the same reportable manifest shape
        // as live ones so packets/reports can include them honestly.
        const finishedAt = new Date().toISOString();
        writeManifest(join(attemptRoot, "records/manifest.json"), {
          attemptId,
          condition: entry.condition,
          purpose: scenario.manifest.purpose,
          caseId: scenario.manifest.caseId,
          scenario: { packId: "evidence-change", version: scenario.pack.pack.version, caseId: scenario.manifest.caseId, caseHash: caseHash(scenario.manifest), covers: scenario.manifest.covers },
          execRoot: attemptRoot,
          retainedRoot: attemptRoot,
          model: "unexecuted",
          variant: "unexecuted",
          live: { attempted: false, reason: "offline rehearsal (no model call)" },
          seed: { ok: true, steps: staged.seed?.transcript?.map((t) => ({ args: t.args, exit: t.exit })) ?? [] },
          verify,
          freezeCheck: { intact: true, at: finishedAt },
          failures: [],
          startedAt: new Date(started).toISOString(),
          finishedAt,
        });
        return {
          exit: 0,
          timedOut: false,
          elapsedSeconds: Math.max(1, Math.round((Date.now() - started) / 1000)),
          usageSummary: { status: "missing", reason: "offline rehearsal (no model call)" },
          verifyPass: verify.pass,
          fixtureCheckOk: verify.checks.fixtureCheck.ok,
        };
      }
      const staged = stageAttempt({
        repoRoot, home, condition: entry.condition, attemptRoot, attemptId,
        nodePath: NODE, cliBind: CLI_BIND,
      });
      if (isAriadneCondition(entry.condition)) {
        const seed = seedGraph({ nodePath: NODE, cliPath: CLI, ws: staged.ws });
        if (!seed.ok) {
          return {
            exit: 2, timedOut: false, elapsedSeconds: Math.round((Date.now() - started) / 1000),
            usageSummary: { status: "missing", reason: "graph seeding failed before any model call" },
            verifyPass: false, fixtureCheckOk: false,
          };
        }
      }
      const verify = verifyAttempt({ attemptRoot, condition: entry.condition, nodePath: NODE, cliPath: CLI });
      return {
        exit: 0,
        timedOut: false,
        elapsedSeconds: Math.max(1, Math.round((Date.now() - started) / 1000)),
        usageSummary: { status: "missing", reason: "offline rehearsal (no model call)" },
        verifyPass: verify.pass,
        fixtureCheckOk: verify.checks.fixtureCheck.ok,
      };
    } catch (error) {
      return {
        exit: 1, timedOut: false, elapsedSeconds: Math.round((Date.now() - started) / 1000),
        usageSummary: { status: "missing", reason: `executor infra failure: ${error.message}` },
        verifyPass: false, fixtureCheckOk: null,
      };
    }
  };
}

// Live executor: one bounded slice-01 attempt per entry via the public
// entry point (15 min SIGKILL, 100k post-hoc token check). The series USD 25
// gate is enforced by the core loop before every execution; this re-checks
// retained totals immediately before spawning as defense in depth.
function liveExecutor(id, seriesPath, packs) {
  return (entry, { attemptId }) => {
    const retained = storeFor(id).load();
    const gate = seriesAllowsRequest(
      retained.totals.costObserved,
      retained.totals.costMissing,
      budgetCap(retained).usd,
    );
    if (!gate.allowed) throw new Error(gate.reason);
    const caseArgs = caseFor(entry, packs) ? ["--case", entry.caseId] : [];
    const ran = spawnSync(
      process.execPath,
      [join(repoRoot, "eval/lib/run-attempt.mjs"), "--repo", repoRoot, "--home", home,
        "--condition", entry.condition, "--live", ...caseArgs, "--id", attemptId],
      { encoding: "utf8", timeout: ATTEMPT_SPAWN_TIMEOUT_MS, killSignal: "SIGKILL" },
    );
    const src = join(repoRoot, "eval/attempts", attemptId);
    const dst = join(seriesPath, "attempts", attemptId);
    if (existsSync(src)) {
      mkdirSync(dst, { recursive: true });
      cpSync(src, dst, { recursive: true });
    }
    let manifest = null;
    try {
      manifest = readManifest(join(dst, "records/manifest.json"));
    } catch {
      manifest = null;
    }
    const live = manifest?.live ?? {};
    const summary = live.usage?.summary ?? { status: "missing" };
    return {
      exit: ran.status ?? -1,
      timedOut: live.timedOut ?? false,
      elapsedSeconds: live.elapsedSeconds ?? "missing",
      usageSummary: summary.status === "observed" ? summary : { status: "missing" },
      verifyPass: manifest?.verify?.pass ?? false,
      fixtureCheckOk: manifest?.verify?.checks?.engineeringCheck?.ok
        ?? manifest?.verify?.checks?.dialogueCheck?.ok
        ?? manifest?.verify?.checks?.fixtureCheck?.ok
        ?? null,
    };
  };
}

// Read one retained attempt directory into the executor result shape the
// series core classifies. Shared by the async live executor and by crash
// adoption (recording a fully retained orphan trace instead of discarding it).
function readRetainedResult(dst, { fallbackExit = null, fallbackTimedOut = false, stderr = "" } = {}) {
  let manifest = null;
  try {
    manifest = readManifest(join(dst, "records/manifest.json"));
  } catch {
    manifest = null;
  }
  const live = manifest?.live ?? {};
  const summary = live.usage?.summary ?? { status: "missing" };
  let retainedStderr = stderr;
  try {
    retainedStderr = readFileSync(join(dst, "records/live.stderr"), "utf8");
  } catch {
    // Fall back to the piped stderr; either way only a stall signal is derived.
  }
  const connectionTrouble = /ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENETUNREACH|EAI_AGAIN|socket hang up|fetch failed|TLS handshake/i
    .test(retainedStderr);
  const stalled = ((live.timedOut === true || fallbackTimedOut) && summary.status !== "observed")
    || (connectionTrouble && summary.status !== "observed");
  return {
    exit: fallbackExit ?? live.exit ?? null,
    timedOut: live.timedOut ?? fallbackTimedOut,
    elapsedSeconds: live.elapsedSeconds ?? "missing",
    usageSummary: summary.status === "observed" ? summary : { status: "missing" },
    verifyPass: manifest?.verify?.pass ?? false,
    fixtureCheckOk: manifest?.verify?.checks?.engineeringCheck?.ok
      ?? manifest?.verify?.checks?.dialogueCheck?.ok
      ?? manifest?.verify?.checks?.fixtureCheck?.ok
      ?? null,
    stalled,
    ...(stalled ? { stallReason: connectionTrouble ? "connection error with no observed usage" : "no provider response before the bound" } : {}),
  };
}

// A fully retained orphan trace (the scheduler died after its run-attempt
// child finished) is adopted: the trace is copied into the series and its
// recorded result is what gets classified. A manifest without finishedAt is
// not adopted, so a still-running attempt is finalized as interrupted.
function adoptRetainedAttempt(seriesPath, attemptId) {
  const src = join(repoRoot, "eval/attempts", attemptId);
  let manifest;
  try {
    manifest = readManifest(join(src, "records/manifest.json"));
  } catch {
    return null;
  }
  if (!manifest?.finishedAt) return null;
  const dst = join(seriesPath, "attempts", attemptId);
  if (!existsSync(dst)) {
    mkdirSync(dst, { recursive: true });
    cpSync(src, dst, { recursive: true });
  }
  return readRetainedResult(dst, { fallbackExit: manifest.live?.exit ?? null });
}

// Same attempt path as liveExecutor, but spawned asynchronously so several
// attempts can be in flight at once. Adds a provider-stall signal (timeout or
// connection error with no observed usage) for the bounded-parallel halting
// rule; everything else is identical, including the pre-spawn budget re-check.
function liveExecutorAsync(id, seriesPath, packs) {
  return async (entry, { attemptId }) => {
    const retained = storeFor(id).load();
    const gate = seriesAllowsRequest(
      retained.totals.costObserved,
      retained.totals.costMissing,
      budgetCap(retained).usd,
    );
    if (!gate.allowed) throw new Error(gate.reason);
    const caseArgs = caseFor(entry, packs) ? ["--case", entry.caseId] : [];
    const child = spawn(
      process.execPath,
      [join(repoRoot, "eval/lib/run-attempt.mjs"), "--repo", repoRoot, "--home", home,
        "--condition", entry.condition, "--live", ...caseArgs, "--id", attemptId],
      { detached: true, stdio: ["ignore", "ignore", "pipe"] },
    );
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr += chunk.toString("utf8"); });
    let timedOutByScheduler = false;
    const timer = setTimeout(() => {
      timedOutByScheduler = true;
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
    }, ATTEMPT_SPAWN_TIMEOUT_MS);
    const exitCode = await new Promise((resolve) => {
      child.on("error", () => resolve(-1));
      child.on("close", (code) => resolve(code ?? -1));
    });
    clearTimeout(timer);
    const src = join(repoRoot, "eval/attempts", attemptId);
    const dst = join(seriesPath, "attempts", attemptId);
    if (existsSync(src)) {
      mkdirSync(dst, { recursive: true });
      cpSync(src, dst, { recursive: true });
    }
    return readRetainedResult(dst, { fallbackExit: exitCode, fallbackTimedOut: timedOutByScheduler, stderr });
  };
}

function renderStatus(status) {
  const lines = [
    `SERIES ${status.seriesId} (${status.label})`,
    `counts: ${JSON.stringify(status.counts)}`,
    `cost: observed $${status.totals.costObserved.toFixed(4)} + ${status.totals.costMissing} missing-cost record(s); `
      + `budget $${status.totals.budgetUsd} (remaining observed $${status.totals.budgetRemainingObserved.toFixed(4)})`,
    `tokens: ${status.totals.tokensObserved} observed + ${status.totals.tokensMissing} missing`,
    `remaining: ${status.remaining.length}${status.remaining.length > 0 ? ` (${status.remaining.map((r) => r.entryId).join(",")})` : ""}`,
    `paused: ${status.paused}${status.stoppedReason ? ` — ${status.stoppedReason}` : ""}`,
    `overshoot: ${status.overshoot.length > 0 ? JSON.stringify(status.overshoot) : "none"}`,
    status.disclaimer,
  ];
  return lines.join("\n");
}

function createCommand() {
  const id = args.get("--id");
  if (!id) throw new Error("--id is required");
  let label = args.get("--label") ?? null;
  const casesArg = args.get("--cases");
  const change = args.get("--change") ?? null;
  const full = rest.includes("--full") || args.get("--full") === "true";
  // A change-triggered or full comparison defaults to its own case set;
  // a development rehearsal defaults to the dev fixture.
  let cases = (casesArg ?? (change || full ? "" : "dev")).split(",").map((s) => s.trim()).filter(Boolean);
  let reps = Number.parseInt(args.get("--reps") ?? "1", 10);
  const budgetFlag = args.get("--budget-usd");
  const reason = args.get("--reason") ?? null;
  const corpus = corpusNow();
  let plan = null;
  if (change || full) {
    plan = planComparison({ change, cases, full, corpus });
    if (plan.action === "no-paid-run") {
      throw new Error("pure formatting changes need no paid rerun; no evaluation series required");
    }
    if (plan.action === "rescore") {
      throw new Error("judge/rubric-only changes re-score retained traces: run packets/judge/report under a new --eval version");
    }
    if (plan.replacementRequired > 0) {
      throw new Error(`${plan.replacementRequired} held-out slot(s) need a newly registered frozen case: `
        + "eval/run.sh corpus register --pack P --dir DIR");
    }
    cases = plan.cases;
    reps = plan.repetitions;
    if (plan.action === "targeted" && !label) label = `rerun-${id}`;
  }
  if (!label) label = plan?.action === "full" ? "full-96" : `dev-${id}`;
  for (const caseId of cases) {
    if (caseId !== "dev" && !(caseId in corpus.cases)) throw new Error(`unknown scenario case: ${caseId}`);
  }
  assertCorpusIntegrity(corpus, cases);
  let budget;
  if (budgetFlag !== undefined) {
    const usd = Number.parseFloat(budgetFlag);
    if (!Number.isFinite(usd) || usd <= 0) throw new Error("--budget-usd must be a positive number");
    budget = { usd, explicit: true, source: args.get("--budget-source") ?? "operator-specified" };
  } else {
    budget = {
      usd: SERIES_BUDGET_USD,
      explicit: false,
      source: "unset at creation (initial-series allowance, not standing authority)",
    };
  }
  const schedule = buildSchedule({ seriesId: id, label, cases, repetitions: reps });
  const selected = [...new Set(cases)].filter((caseId) => caseId !== "dev");
  const state = createSeriesState({
    seriesId: id,
    label,
    schedule,
    config: {
      budgetUsd: budget.usd,
      budget,
      ...(plan ? { change: { trigger: change, action: plan.action, reason } } : {}),
      ...(plan?.preflight ? { preflightRequired: true } : {}),
      corpus: frozenCorpusFor(selected, corpus),
      environment: identity(),
    },
  });
  state.scheduleHash = scheduleHash(schedule);
  mkdirSync(seriesDir(id), { recursive: true });
  writeManifest(seriesFile(id), state);
  console.log(`SERIES-CREATED ${id} entries=${schedule.length} label=${label} `
    + `budget=${budget.explicit ? `usd-${budget.usd}` : "unset"} `
    + `cases=${cases.join(",")}`);
}

async function runCommand() {
  const id = args.get("--id");
  if (!id) throw new Error("--id is required");
  const live = rest.includes("--live");
  const workers = parseWorkers(args.get("--workers"));
  const maxEntries = args.get("--max-entries") !== undefined
    ? Number.parseInt(args.get("--max-entries"), 10)
    : Infinity;
  const store = storeFor(id);
  const state = store.load();
  const corpus = corpusNow();
  const mismatch = detectCorpusMismatch(state, corpus);
  if (!mismatch.ok) {
    const list = mismatch.drift.map((d) => `${d.caseId}:${d.field}`).join(", ");
    throw new Error(`frozen corpus drifted since series ${id} was created (${list}); refusing to mix `
      + "corpus versions — register a replacement case or start a new series");
  }
  const budget = budgetCap(state);
  if (live && !budget.explicit) {
    throw new Error(`series ${id} has no explicit budget: paid reruns require --budget-usd N at creation; `
      + `the initial USD ${SERIES_BUDGET_USD} allowance is not standing authority`);
  }
  const environmentDrift = detectEnvironmentDrift(state.config.environment, identity());
  if (live && !environmentDrift.ok) {
    const list = environmentDrift.drift.map((d) => d.field).join(", ");
    throw new Error(`environment drifted since series ${id} was created (${list}); `
      + "run preflight and start a new series for the changed environment");
  }
  if (live && state.config.preflightRequired) {
    const dir = args.get("--preflight");
    if (!dir) {
      throw new Error("this series requires preflight for an environment change; run eval/run.sh preflight "
        + "and pass --preflight DIR");
    }
    const pre = checkPreflight({ dir, opencodePath: OPENCODE, modelsPath: MODELS });
    if (!pre.ok) throw new Error(`preflight rejected: ${pre.reason}`);
    state.config.preflight = { dir, at: new Date().toISOString(), finishedAt: pre.finishedAt };
    store.save(state);
    console.log(`SERIES-PREFLIGHT-ACK ${id} dir=${dir}`);
  }
  if (rest.includes("--acknowledge-pause") && acknowledgePause(state)) {
    console.log(`SERIES-PAUSE-ACK ${id}`);
  }
  const gate = seriesAllowsRequest(state.totals.costObserved, state.totals.costMissing, budget.usd);
  console.log(`SERIES-BUDGET observed=$${state.totals.costObserved.toFixed(4)} allowed=${gate.allowed} `
    + `capUsd=${budget.usd} explicit=${budget.explicit}`);
  const packs = {
    evidence: loadEvidencePack(repoRoot, home),
    engineering: loadEngineeringPack(repoRoot, home),
    dialogue: loadDialoguePack(repoRoot, home),
  };
  const statusMeta = () => ({
    corpusMismatch: !mismatch.ok,
    corpusDrift: mismatch.drift,
    environmentDrift: environmentDrift.drift,
  });
  console.log(`SERIES-WORKERS ${workers}${workers > 1 ? " (whole-block concurrency, max 5 in flight)" : ""}`);
  let finalState = state;
  if (workers > 1) {
    finalState = await runSeriesParallel({
      seriesPath: seriesDir(id),
      store,
      execute: live ? liveExecutorAsync(id, seriesDir(id), packs) : offlineExecutor(seriesDir(id), packs),
      workers,
      maxEntries,
      adopt: live ? (claim) => adoptRetainedAttempt(seriesDir(id), claim.attemptId) : null,
      statusMeta,
      log: (line) => console.log(line),
    });
  } else {
    const execute = live ? liveExecutor(id, seriesDir(id), packs) : offlineExecutor(seriesDir(id), packs);
    runToCompletion(state, execute, store, { maxEntries });
  }
  const status = projectStatus(finalState);
  writeStatusFile(seriesDir(id), finalState, statusMeta());
  console.log(renderStatus(status));
}

function statusCommand() {
  const id = args.get("--id");
  if (!id) throw new Error("--id is required");
  const state = loadSeries(id);
  const mismatch = detectCorpusMismatch(state, corpusNow());
  const environmentDrift = detectEnvironmentDrift(state.config.environment, identity());
  const status = projectStatus(state);
  writeManifest(join(seriesDir(id), "status.json"), {
    at: new Date().toISOString(),
    ...status,
    corpusMismatch: !mismatch.ok,
    corpusDrift: mismatch.drift,
    environmentDrift: environmentDrift.drift,
  });
  console.log(renderStatus(status));
  if (!mismatch.ok) {
    console.log(`SERIES-CORPUS-DRIFT ${mismatch.drift.map((d) => `${d.caseId}:${d.field}`).join(", ")}`);
  }
  if (!environmentDrift.ok) {
    console.log(`SERIES-ENV-DRIFT ${environmentDrift.drift.map((d) => d.field).join(", ")}`);
  }
}

async function main() {
  if (cmd === "create") return createCommand();
  if (cmd === "run" || cmd === "resume") return runCommand();
  if (cmd === "status") return statusCommand();
  console.error("usage: run-series.mjs create|run|resume|status --id ID [...]");
  process.exit(2);
}

main().catch((error) => {
  console.error(`SERIES-INFRA-FAIL ${error.message}`);
  process.exit(1);
});
