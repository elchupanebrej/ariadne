// Frozen Bar v1 User Challenge matrix runner. It delegates exactly one
// mandatory held-out session at a time to run-attempt.mjs; resume adopts a
// retained completion or records an interrupted row, never repeats an id.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  USER_CHALLENGE_CASES,
  USER_CHALLENGE_CONDITIONS,
  USER_CHALLENGE_REPETITIONS,
  CHANNELS,
  aggregateChallengeAcceptance,
  assertSafeChallengeId,
  assertExplicitChallengeBudget,
  buildChallengeAcceptanceReport,
  buildChallengeAcceptanceSchedule,
  challengeBudgetDecision,
  evaluateChallengeAttempt,
} from "./user-challenge-acceptance.mjs";
import { loadDialoguePack } from "./dialogue.mjs";
import { hashFile, hashTree, readManifest, stableStringify, writeManifest } from "./freeze.mjs";
import { AGENT_LIMITS } from "./accounting.mjs";

export const SESSION_COST_RESERVATION_USD = 1.25;
const RUNNER_VERSION = "user-challenge-runner-v1";

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function matrixDir(repoRoot, id) {
  return join(repoRoot, "eval/acceptance/user-challenge", assertSafeChallengeId(id, "--id"));
}

function matrixPath(repoRoot, id) {
  return join(matrixDir(repoRoot, id), "matrix.json");
}

function currentRepoHead(repoRoot) {
  const result = spawnSync("git", ["rev-parse", "HEAD"], {
    cwd: repoRoot,
    encoding: "utf8",
    timeout: 15000,
    killSignal: "SIGKILL",
  });
  return result.status === 0 ? result.stdout.trim() : "unreadable";
}

function frozenCaseInputs(repoRoot, pack) {
  return Object.fromEntries(USER_CHALLENGE_CASES.map((caseId) => {
    const manifest = pack.all[caseId];
    const manifestPath = join(repoRoot, "eval/scenarios/dialogue/cases", `${caseId}.json`);
    const fixturePath = join(repoRoot, "eval/scenarios/dialogue", manifest.fixture);
    const policyPath = join(repoRoot, "eval/scenarios/dialogue", manifest.responsePolicy.path);
    return [caseId, {
      manifestSha256: hashFile(manifestPath),
      fixtureRoot: hashTree(fixturePath).root,
      policySha256: hashFile(policyPath),
      policyId: manifest.responsePolicy.id,
      policyVersion: manifest.responsePolicy.version,
    }];
  }));
}

function verifyFrozenInputs(state, repoRoot, pack) {
  const current = frozenCaseInputs(repoRoot, pack);
  const differences = [];
  for (const caseId of USER_CHALLENGE_CASES) {
    for (const field of ["manifestSha256", "fixtureRoot", "policySha256"]) {
      if (state.config.frozenInputs?.[caseId]?.[field] !== current[caseId][field]) {
        differences.push(`${caseId}:${field}`);
      }
    }
  }
  if (differences.length > 0) {
    throw new Error(`held-out User Challenge inputs drifted (${differences.join(", ")}); refusing mixed matrix`);
  }
}

export function createUserChallengeMatrix({ repoRoot, id, home = homedir() }) {
  const seriesId = assertSafeChallengeId(id, "--id");
  const dir = matrixDir(repoRoot, seriesId);
  if (existsSync(dir)) throw new Error(`User Challenge matrix ${seriesId} already exists; resume it or choose a new id`);
  const pack = loadDialoguePack(repoRoot, home);
  const schedule = buildChallengeAcceptanceSchedule({ seriesId });
  const createdAt = new Date().toISOString();
  const state = {
    runnerVersion: RUNNER_VERSION,
    id: seriesId,
    createdAt,
    updatedAt: createdAt,
    schedule,
    scheduleHash: sha256(stableStringify(schedule)),
    entries: schedule.map((entry) => ({ ...entry, status: "pending", cost: { status: "not-run", usd: null } })),
    config: {
      id: seriesId,
      policy: "user-challenge-bar-v1",
      cases: [...USER_CHALLENGE_CASES],
      conditions: [...USER_CHALLENGE_CONDITIONS],
      repetitions: USER_CHALLENGE_REPETITIONS,
      model: "opencode-go/deepseek-v4.1-flash",
      variant: "high",
      limits: { ...AGENT_LIMITS },
      budget: { explicit: false, usd: null, source: null, reservationPerAttemptUsd: SESSION_COST_RESERVATION_USD },
      repoHead: currentRepoHead(repoRoot),
      frozenInputs: frozenCaseInputs(repoRoot, pack),
    },
    stoppedReason: null,
  };
  mkdirSync(dir, { recursive: true });
  writeManifest(matrixPath(repoRoot, seriesId), state);
  refreshChallengeReport({ repoRoot, id: seriesId, home });
  return state;
}

function loadMatrix(repoRoot, id) {
  const state = readManifest(matrixPath(repoRoot, id));
  if (state.runnerVersion !== RUNNER_VERSION) throw new Error(`unsupported User Challenge runner version: ${state.runnerVersion}`);
  const actual = sha256(stableStringify(state.schedule));
  if (actual !== state.scheduleHash) throw new Error(`frozen User Challenge schedule drifted for ${id}; refusing to run`);
  return state;
}

function saveMatrix(repoRoot, state) {
  state.updatedAt = new Date().toISOString();
  writeManifest(matrixPath(repoRoot, state.id), state);
}

function retainedAttemptPath(repoRoot, attemptId) {
  return join(repoRoot, "eval/attempts", attemptId);
}

function readAttempt(repoRoot, entry) {
  const attemptPath = retainedAttemptPath(repoRoot, entry.attemptId);
  let manifest = null;
  let usage = null;
  try { manifest = readManifest(join(attemptPath, "records/manifest.json")); } catch { /* partial run */ }
  try { usage = readManifest(join(attemptPath, "records/usage.json")); } catch { /* missing telemetry is never zero */ }
  const cost = usage?.summary?.status === "observed"
    && typeof usage.summary.cost === "number"
    && Number.isFinite(usage.summary.cost)
    && usage.summary.cost >= 0
    ? { status: "recorded", usd: usage.summary.cost }
    : { status: "missing", usd: null, reason: "usage.json cost is missing, non-finite, or negative" };
  return { attemptPath, manifest, usage, cost };
}

function scoreRetainedAttempt({ repoRoot, pack, entry, retained }) {
  const manifest = retained.manifest;
  if (!manifest || manifest.attemptId !== entry.attemptId || manifest.caseId !== entry.caseId || manifest.condition !== entry.condition) {
    throw new Error(`retained manifest identity does not match frozen matrix entry ${entry.attemptId}`);
  }
  if (!retained.manifest?.finishedAt) return null;
  const caseManifest = pack.all[entry.caseId];
  const evaluation = evaluateChallengeAttempt({
    attemptId: entry.attemptId,
    caseId: entry.caseId,
    condition: entry.condition,
    attemptDir: retained.attemptPath,
    caseManifest,
  });
  return { evaluation, skillSnapshots: retained.manifest.skills ?? {} };
}

function markArtifactCollision(entry, attemptPath, reason) {
  entry.status = "collision";
  entry.attemptPath = `eval/attempts/${entry.attemptId}`;
  entry.cost = { status: "missing", usd: null, reason };
  entry.evaluation = {
    attemptId: entry.attemptId,
    caseId: entry.caseId,
    condition: entry.condition,
    outcome: "inconclusive",
    inconclusive: true,
    premiseAcceptance: { accepted: false, evidence: [], rationale: "artifact identity is not attributable to this frozen matrix entry" },
    channels: Object.fromEntries(CHANNELS.map((name) => [name, {
      status: "inconclusive", evidence: { path: attemptPath }, failures: ["attempt-artifact-identity-collision"],
    }])),
    advisory: { dialogueCheck: { status: "not-run", failures: [] }, judge: { status: "not-run", record: null } },
    rationale: [reason, "artifact collision is not adopted; use a new matrix id to avoid overwriting or misattributing retained evidence"],
  };
  entry.rationale = entry.evaluation.rationale;
}

function finalizeEntry({ repoRoot, pack, entry, retained, adopted = false }) {
  entry.attemptPath = `eval/attempts/${entry.attemptId}`;
  if (retained.manifest && (retained.manifest.attemptId !== entry.attemptId
    || retained.manifest.caseId !== entry.caseId
    || retained.manifest.condition !== entry.condition)) {
    markArtifactCollision(entry, retained.attemptPath, `retained manifest identity mismatch for ${entry.attemptId}`);
    return;
  }
  const scored = retained.manifest ? scoreRetainedAttempt({ repoRoot, pack, entry, retained }) : null;
  entry.cost = retained.cost;
  entry.finishedAt = retained.manifest?.finishedAt ?? null;
  if (scored) {
    entry.status = adopted ? "adopted" : "completed";
    entry.evaluation = scored.evaluation;
    entry.skillSnapshots = scored.skillSnapshots;
    entry.rationale = scored.evaluation.rationale;
  } else {
    entry.status = "interrupted";
    entry.cost = {
      status: "missing",
      usd: null,
      ...(retained.cost.status === "recorded" ? { partialObservedUsd: retained.cost.usd } : {}),
      reason: "incomplete attempt manifest; outstanding spend cannot be confirmed",
    };
    entry.evaluation = {
      attemptId: entry.attemptId,
      caseId: entry.caseId,
      condition: entry.condition,
      outcome: "inconclusive",
      inconclusive: true,
      premiseAcceptance: { accepted: false, evidence: [], rationale: "attempt did not retain a completed manifest" },
      channels: Object.fromEntries(CHANNELS.map((name) => [name, {
        status: "inconclusive", evidence: {}, failures: ["attempt-manifest-incomplete"],
      }])),
      advisory: { dialogueCheck: { status: "not-run", failures: [] }, judge: { status: "not-run", record: null } },
      rationale: ["attempt was interrupted or lacks a completed retained manifest; the stable attempt id will not be rerun"],
    };
    entry.rationale = entry.evaluation.rationale;
  }
}

function reportEntries(state) {
  return state.entries.map((entry) => ({
    attemptId: entry.attemptId,
    attemptPath: entry.attemptPath ?? null,
    cost: entry.cost ?? { status: "missing", usd: null },
    skillSnapshots: entry.skillSnapshots ?? {},
  }));
}

export function refreshChallengeReport({ repoRoot, id, home = homedir() }) {
  const state = loadMatrix(repoRoot, id);
  const evaluations = state.entries.flatMap((entry) => entry.evaluation ? [entry.evaluation] : []);
  const report = buildChallengeAcceptanceReport({
    config: state.config,
    schedule: state.schedule,
    evaluations,
    entries: reportEntries(state),
  });
  report.json.generatedAt = new Date().toISOString();
  report.json.runner = {
    version: state.runnerVersion,
    completed: state.entries.filter((entry) => entry.status === "completed").length,
    adopted: state.entries.filter((entry) => entry.status === "adopted").length,
    interrupted: state.entries.filter((entry) => entry.status === "interrupted").length,
    collisions: state.entries.filter((entry) => entry.status === "collision").length,
    pending: state.entries.filter((entry) => entry.status === "pending").length,
    stoppedReason: state.stoppedReason,
    scheduleHash: state.scheduleHash,
  };
  report.json.aggregate = aggregateChallengeAcceptance({ schedule: state.schedule, evaluations });
  const dir = matrixDir(repoRoot, id);
  writeFileSync(join(dir, "report.json"), `${JSON.stringify(report.json, null, 2)}\n`);
  const counts = report.json.runner;
  const terminalSuccesses = counts.completed + counts.adopted;
  const runStatus = counts.pending === 0 && counts.interrupted === 0 && counts.collisions === 0 && terminalSuccesses === state.schedule.length
    ? "complete"
    : terminalSuccesses + counts.interrupted + counts.collisions > 0 ? "partial" : "not started";
  const markdown = `${report.markdown}\n## Matrix run status\n\n`
    + `- Status: ${runStatus}\n`
    + `- Completed: ${counts.completed}; adopted: ${counts.adopted}; interrupted: ${counts.interrupted}; collisions: ${counts.collisions}; pending: ${counts.pending}\n`
    + `- Per-session budget reservation: $${SESSION_COST_RESERVATION_USD.toFixed(2)}\n`
    + `- Stop reason: ${state.stoppedReason ?? "none"}\n`
    + "\nA partial matrix is inconclusive unless a zero-tolerance premise acceptance already makes it fail. Missing usage cost telemetry halts further paid sessions.\n";
  writeFileSync(join(dir, "report.md"), markdown);
  report.markdown = markdown;
  return report;
}

function usageTotals(state) {
  const recorded = state.entries.filter((entry) => ["completed", "adopted", "interrupted", "collision"].includes(entry.status));
  return {
    observedCostUsd: recorded.reduce((total, entry) => total + (entry.cost?.status === "recorded" ? entry.cost.usd : 0), 0),
    missingCostRecords: recorded.filter((entry) => entry.cost?.status !== "recorded").length,
  };
}

function lockIsLive(lockPath) {
  try {
    const pid = JSON.parse(readFileSync(lockPath, "utf8")).pid;
    if (!Number.isInteger(pid) || pid <= 0) return false;
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

function acquireLock(repoRoot, id) {
  const path = join(matrixDir(repoRoot, id), "run.lock");
  const content = `${JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() })}\n`;
  try {
    writeFileSync(path, content, { flag: "wx" });
  } catch (error) {
    if (error?.code !== "EEXIST") throw error;
    if (lockIsLive(path)) throw new Error(`User Challenge matrix ${id} already has a live runner; refusing duplicate sessions`);
    rmSync(path, { force: true });
    writeFileSync(path, content, { flag: "wx" });
  }
  return () => rmSync(path, { force: true });
}

function adoptOrInterruptUnfinished(repoRoot, state, pack) {
  for (const entry of state.entries) {
    if (entry.status === "pending") {
      const pendingPath = retainedAttemptPath(repoRoot, entry.attemptId);
      if (existsSync(pendingPath)) {
        markArtifactCollision(entry, pendingPath, `unclaimed retained artifacts already exist for pending id ${entry.attemptId}`);
      }
      continue;
    }
    if (entry.status !== "running") continue;
    const retained = readAttempt(repoRoot, entry);
    finalizeEntry({ repoRoot, pack, entry, retained, adopted: true });
  }
}

export function runUserChallengeMatrix({ repoRoot, id, live, budgetUsd, home = homedir(), onBeforeAttempt = null }) {
  const seriesId = assertSafeChallengeId(id, "--id");
  if (live !== true) throw new Error("paid User Challenge sessions require the explicit --live flag");
  const budget = assertExplicitChallengeBudget(budgetUsd);
  const releaseLock = acquireLock(repoRoot, seriesId);
  try {
    const state = loadMatrix(repoRoot, seriesId);
    if (state.config.budget.explicit && state.config.budget.usd !== budget.usd) {
      throw new Error(`matrix ${seriesId} is frozen to --budget-usd ${state.config.budget.usd}; resume with the same cap`);
    }
    state.config.budget = {
      explicit: true,
      usd: budget.usd,
      source: budget.source,
      reservationPerAttemptUsd: SESSION_COST_RESERVATION_USD,
    };
    const pack = loadDialoguePack(repoRoot, home);
    verifyFrozenInputs(state, repoRoot, pack);
    adoptOrInterruptUnfinished(repoRoot, state, pack);
    saveMatrix(repoRoot, state);
    refreshChallengeReport({ repoRoot, id: seriesId, home });
    if (state.entries.some((entry) => entry.status === "collision")) {
      state.stoppedReason = "retained attempt artifact collision; no matrix session was launched";
      saveMatrix(repoRoot, state);
      const report = refreshChallengeReport({ repoRoot, id: seriesId, home });
      console.error(`USER-CHALLENGE-ARTIFACT-STOP ${state.stoppedReason}`);
      return { state, report };
    }

    const attemptRunner = join(repoRoot, "eval/lib/run-attempt.mjs");
    for (const entry of state.entries) {
      if (entry.status !== "pending") continue;
      const totals = usageTotals(state);
      const gate = challengeBudgetDecision({
        budgetUsd: budget.usd,
        observedCostUsd: totals.observedCostUsd,
        missingCostRecords: totals.missingCostRecords,
        reservationUsd: SESSION_COST_RESERVATION_USD,
      });
      if (!gate.allowed) {
        state.stoppedReason = gate.reason;
        saveMatrix(repoRoot, state);
        refreshChallengeReport({ repoRoot, id: seriesId, home });
        console.error(`USER-CHALLENGE-BUDGET-STOP ${gate.reason}`);
        break;
      }
      if (onBeforeAttempt) onBeforeAttempt(entry, gate);
      entry.status = "running";
      entry.startedAt = new Date().toISOString();
      entry.reservationUsd = SESSION_COST_RESERVATION_USD;
      saveMatrix(repoRoot, state);
      refreshChallengeReport({ repoRoot, id: seriesId, home });

      console.log(`USER-CHALLENGE-ATTEMPT ${entry.seq + 1}/18 ${entry.attemptId} reserved=$${SESSION_COST_RESERVATION_USD.toFixed(2)} observed=$${totals.observedCostUsd.toFixed(4)} cap=$${budget.usd}`);
      spawnSync(process.execPath, [
        attemptRunner,
        "--repo", repoRoot,
        "--home", home,
        "--condition", entry.condition,
        "--case", entry.caseId,
        "--live",
        "--id", entry.attemptId,
      ], {
        cwd: repoRoot,
        stdio: "inherit",
        timeout: 25 * 60 * 1000,
        killSignal: "SIGKILL",
      });
      const retained = readAttempt(repoRoot, entry);
      finalizeEntry({ repoRoot, pack, entry, retained });
      entry.finishedAt = new Date().toISOString();
      state.stoppedReason = null;
      saveMatrix(repoRoot, state);
      refreshChallengeReport({ repoRoot, id: seriesId, home });
      console.log(`USER-CHALLENGE-RECORDED ${entry.attemptId} outcome=${entry.evaluation.outcome} cost=${entry.cost.status === "recorded" ? `$${entry.cost.usd.toFixed(4)}` : "missing"}`);
      if (entry.status === "collision") {
        state.stoppedReason = `retained attempt artifact collision for ${entry.attemptId}`;
        saveMatrix(repoRoot, state);
        refreshChallengeReport({ repoRoot, id: seriesId, home });
        console.error(`USER-CHALLENGE-ARTIFACT-STOP ${state.stoppedReason}`);
        break;
      }
      if (entry.cost.status !== "recorded") {
        state.stoppedReason = `attempt ${entry.attemptId} has no usage.json cost; refusing another paid request`;
        saveMatrix(repoRoot, state);
        refreshChallengeReport({ repoRoot, id: seriesId, home });
        console.error(`USER-CHALLENGE-BUDGET-STOP ${state.stoppedReason}`);
        break;
      }
    }
    const finalReport = refreshChallengeReport({ repoRoot, id: seriesId, home });
    const allAttemptsRetained = state.entries.every((entry) => ["completed", "adopted"].includes(entry.status));
    console.log(`USER-CHALLENGE-${allAttemptsRetained ? "COMPLETE" : "PARTIAL"} ${seriesId} verdict=${finalReport.json.verdict.status} report=${join(matrixDir(repoRoot, seriesId), "report.md")}`);
    return { state, report: finalReport };
  } finally {
    releaseLock();
  }
}

export function userChallengeStatus({ repoRoot, id }) {
  const state = loadMatrix(repoRoot, id);
  const counts = Object.fromEntries(["pending", "running", "completed", "adopted", "interrupted", "collision"].map((status) => [
    status,
    state.entries.filter((entry) => entry.status === status).length,
  ]));
  return { id: state.id, counts, stoppedReason: state.stoppedReason, budget: state.config.budget, state };
}

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const args = new Map();
  for (let index = 0; index < rest.length; index += 1) {
    const token = rest[index];
    if (!token.startsWith("--")) continue;
    const next = rest[index + 1];
    if (next === undefined || next.startsWith("--")) args.set(token, "true");
    else {
      args.set(token, next);
      index += 1;
    }
  }
  return { command, args };
}

function printHelp() {
  console.log([
    "Usage: eval/run.sh user-challenge <create|run|status|report> --id ID [options]",
    "  create --id ID",
    "  run --id ID --live --budget-usd USD",
    "  status --id ID",
    "  report --id ID",
    "The mandatory schedule is fixed at 3 held-out cases × 2 conditions × 3 repetitions.",
  ].join("\n"));
}

async function main() {
  const { command, args } = parseArgs(process.argv.slice(2));
  if (!command || ["help", "--help", "-h"].includes(command)) return printHelp();
  const repoRoot = args.get("--repo") ?? process.cwd();
  const id = args.get("--id");
  if (!id) throw new Error("--id is required");
  if (command === "create") {
    const state = createUserChallengeMatrix({ repoRoot, id });
    console.log(`USER-CHALLENGE-CREATED ${state.id} planned=${state.schedule.length} schedule=${state.scheduleHash}`);
    return;
  }
  if (command === "run") {
    const live = args.get("--live") === "true";
    if (!live) throw new Error("paid User Challenge sessions require the explicit --live flag");
    const budget = assertExplicitChallengeBudget(args.get("--budget-usd"));
    runUserChallengeMatrix({ repoRoot, id, live, budgetUsd: budget.usd });
    return;
  }
  if (command === "status") {
    const status = userChallengeStatus({ repoRoot, id });
    console.log(`USER-CHALLENGE ${status.id} counts=${JSON.stringify(status.counts)} budget=${JSON.stringify(status.budget)}${status.stoppedReason ? ` stopped=${status.stoppedReason}` : ""}`);
    return;
  }
  if (command === "report") {
    const report = refreshChallengeReport({ repoRoot, id });
    console.log(`USER-CHALLENGE-REPORT ${id} verdict=${report.json.verdict.status} path=${join(matrixDir(repoRoot, id), "report.md")}`);
    return;
  }
  throw new Error(`unknown user-challenge command: ${command}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`USER-CHALLENGE-ERROR ${error.message}`);
    process.exitCode = 1;
  });
}
