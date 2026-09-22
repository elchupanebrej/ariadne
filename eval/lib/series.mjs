// Bounded comparison series: frozen schedule, resume, and status (ticket 02).
// Pure logic over a plain state object; the CLI in run-series.mjs supplies
// the file store and the attempt executor. Host-side, per ADR-0018.
import {
  AGENT_LIMITS,
  JUDGE_LIMITS,
  SERIES_BUDGET_USD,
  budgetCap,
  checkAttemptBudget,
  costOf,
  seriesAllowsRequest,
} from "./accounting.mjs";
import { CONDITIONS } from "./conditions.mjs";

export const MAX_RETRIES = 1;
export const PAUSE_AFTER_CONSECUTIVE_TECHNICAL = 3;
export const OUTCOMES = [
  "success",
  "agent-failure",
  "budget-exhausted",
  "inconclusive-technical",
  "inconclusive-evidence",
  "unexecuted",
];

const FOUR = [...CONDITIONS].sort();

function sameTreatments(conditions) {
  return conditions.length === 4 && [...conditions].sort().every((c, i) => c === FOUR[i]);
}

// Balanced, frozen ordering: every case/repetition block holds each of the
// four conditions exactly once; within-block order rotates deterministically
// so no treatment always runs first. Frozen in the series record on creation;
// resume never recomputes it.
export function buildSchedule({ seriesId, label, cases, repetitions, conditions = [...CONDITIONS] }) {
  if (!seriesId || typeof seriesId !== "string") throw new Error("seriesId is required");
  if (!Array.isArray(cases) || cases.length === 0) throw new Error("at least one case is required");
  if (!Number.isInteger(repetitions) || repetitions < 1) throw new Error("repetitions must be >= 1");
  if (!sameTreatments(conditions)) throw new Error("a schedule block holds exactly the four conditions");
  const isFull = cases.length === 12 && repetitions === 2;
  if (label === "full-96") {
    if (!isFull) throw new Error("full-96 requires 12 cases and 2 repetitions");
  } else if (!label.startsWith("dev-") && !label.startsWith("rerun-")) {
    throw new Error('smaller schedules must carry an explicit "dev-" or targeted "rerun-" label');
  }
  const schedule = [];
  let seq = 0;
  cases.forEach((caseId, caseIdx) => {
    for (let rep = 1; rep <= repetitions; rep += 1) {
      const rotate = (caseIdx * repetitions + (rep - 1)) % conditions.length;
      const block = conditions.map((_, i) => conditions[(i + rotate) % conditions.length]);
      for (const condition of block) {
        schedule.push({
          entryId: `e${String(seq).padStart(2, "0")}`,
          seq,
          seriesId,
          caseId,
          repetition: rep,
          condition,
          attemptId: `${seriesId}--${caseId}-r${rep}--${condition}`,
          retryOf: null,
        });
        seq += 1;
      }
    }
  });
  return schedule;
}

export function createSeriesState({ seriesId, label, schedule, config = {} }) {
  const entries = {};
  for (const entry of schedule) {
    entries[entry.entryId] = { status: "unexecuted", outcome: "unexecuted", attempts: [] };
  }
  return {
    version: 1,
    seriesId,
    label,
    createdAt: new Date().toISOString(),
    config: {
      model: config.model ?? "opencode-go/deepseek-v4.1-flash",
      variant: config.variant ?? "high",
      agentLimits: AGENT_LIMITS,
      judgeLimits: JUDGE_LIMITS,
      budgetUsd: SERIES_BUDGET_USD,
      budget: {
        usd: SERIES_BUDGET_USD,
        explicit: false,
        source: "unset at creation (initial-series allowance, not standing authority)",
      },
      cases: [...new Set(schedule.map((e) => e.caseId))],
      repetitions: Math.max(...schedule.map((e) => e.repetition)),
      conditions: [...CONDITIONS],
      ...config,
    },
    schedule: JSON.parse(JSON.stringify(schedule)),
    entries,
    totals: { attemptRecords: 0, costObserved: 0, costMissing: 0, tokensObserved: 0, tokensMissing: 0 },
    control: {
      consecutiveTechnicalFailures: 0,
      paused: false,
      stoppedReason: null,
      inFlight: {},
      consecutiveProviderStalls: 0,
      providerStalls: [],
      providerStallHalt: null,
    },
  };
}

function abnormalExit(exit) {
  return exit !== 0;
}

// Agent outcome from one executed attempt. Ordering is load-bearing:
// budget exhaustion is checked before infra signals, and an injected
// scenario failure is scored by the checks — never auto-classified as an
// infrastructure outage.
export function classifyAgentAttempt(result) {
  const budget = checkAttemptBudget({
    usageSummary: result.usageSummary,
    elapsedSeconds: result.elapsedSeconds,
    kind: "agent",
  });
  if (budget.exhausted) return { outcome: "budget-exhausted", budget, scenarioFailure: result.scenarioFailure ?? null };
  const technical = result.interrupted === true
    || typeof result.persistError === "string"
    || (result.scenarioFailure == null && (result.timedOut === true || abnormalExit(result.exit)));
  if (technical) {
    return {
      outcome: "inconclusive-technical",
      budget,
      interrupted: result.interrupted === true,
      scenarioFailure: null,
    };
  }
  if (result.verifyPass === true) {
    return { outcome: "success", budget, scenarioFailure: result.scenarioFailure ?? null };
  }
  if (result.fixtureCheckOk === false || result.scenarioFailure != null) {
    return { outcome: "agent-failure", budget, scenarioFailure: result.scenarioFailure ?? null };
  }
  return { outcome: "inconclusive-evidence", budget, scenarioFailure: null };
}

// Judge outcome through the same retry boundary (5 min / 40k per call).
export function classifyJudgeCall(result) {
  const budget = checkAttemptBudget({
    usageSummary: result.usageSummary,
    elapsedSeconds: result.elapsedSeconds,
    kind: "judge",
  });
  if (budget.exhausted) return { outcome: "budget-exhausted", budget };
  if (result.timedOut === true || abnormalExit(result.exit)) return { outcome: "inconclusive-technical", budget };
  if (result.judged === true) return { outcome: "success", budget };
  return { outcome: "inconclusive-evidence", budget };
}

// One retry for a technical failure only. Wrong solutions, exhausted
// budgets, and missing evidence never auto-retry.
export function shouldRetry({ outcome, retriesUsed }) {
  return outcome === "inconclusive-technical" && retriesUsed < MAX_RETRIES;
}

function entryState(state, entryId) {
  if (!state.entries[entryId]) {
    state.entries[entryId] = { status: "unexecuted", outcome: "unexecuted", attempts: [] };
  }
  return state.entries[entryId];
}

export const retriesUsed = (est) => est.attempts.filter((a) => a.retry > 0).length;

export function recordAttempt(state, est, record) {
  est.attempts.push(record);
  state.totals.attemptRecords += 1;
  const cost = costOf(record.usageSummary);
  if (cost === "missing") state.totals.costMissing += 1;
  else state.totals.costObserved += cost;
  const tokens = record.budget?.tokens;
  if (tokens === "missing" || tokens === undefined) state.totals.tokensMissing += 1;
  else state.totals.tokensObserved += tokens;
}

function noteTechnical(state, outcome) {
  // Entry-level counting: one increment per entry that settles
  // inconclusive-technical (after its retry, if any). A pause therefore
  // fires on three consecutive terminally-technical entries, never mid-entry
  // and never on comparative results.
  if (outcome === "inconclusive-technical") {
    state.control.consecutiveTechnicalFailures += 1;
    if (state.control.consecutiveTechnicalFailures >= PAUSE_AFTER_CONSECUTIVE_TECHNICAL) {
      state.control.paused = true;
      state.control.stoppedReason =
        `paused after three consecutive technical failures; operator review required `
        + `(results never stop or extend a series)`;
    }
  } else {
    state.control.consecutiveTechnicalFailures = 0;
  }
}

// Operator recovery after a pause or provider-stall halt: clears the gate
// (never the records) so a resume can continue. Counters restart — the stop
// itself stays visible in the retained record via the acknowledgement stamps.
export function acknowledgePause(state) {
  let cleared = false;
  if (state.control.paused) {
    state.control.paused = false;
    state.control.stoppedReason = null;
    state.control.consecutiveTechnicalFailures = 0;
    state.control.pauseAcknowledgedAt = new Date().toISOString();
    cleared = true;
  }
  if (state.control.providerStallHalt) {
    state.control.providerStallHalt = null;
    state.control.consecutiveProviderStalls = 0;
    state.control.stallAcknowledgedAt = new Date().toISOString();
    if (!state.control.paused) state.control.stoppedReason = null;
    cleared = true;
  }
  return cleared;
}

function budgetStop(state) {
  const gate = seriesAllowsRequest(state.totals.costObserved, state.totals.costMissing, budgetCap(state).usd);
  if (!gate.allowed) {
    state.control.stoppedReason = gate.reason;
    return true;
  }
  return false;
}

function checkpoint(store, state) {
  if (!store) return;
  try {
    store.save(state);
  } catch (error) {
    throw new Error(`persistence failure: ${error.message}`);
  }
}

// Finalize an uncertain interrupted attempt: kept as inconclusive-technical
// with missing telemetry (never silent success), eligible only for the
// normal single budgeted retry — never a fresh free rerun.
export function finalizeInterrupted(state, entry, est, claimedAttemptId = null) {
  const record = {
    retry: est.attempts.length,
    attemptId: claimedAttemptId
      ?? (est.attempts.length === 0 ? entry.attemptId : `${entry.attemptId}--retry${est.attempts.length}`),
    at: new Date().toISOString(),
    exit: null,
    timedOut: false,
    elapsedSeconds: "missing",
    usageSummary: { status: "missing" },
    verifyPass: false,
    fixtureCheckOk: null,
    interrupted: true,
    partial: est.partial ?? null,
    outcome: "inconclusive-technical",
    budget: { tokens: "missing", overTokens: "unknown", overTime: "unknown", exhausted: false },
  };
  recordAttempt(state, est, record);
}

function executeNew(state, entry, est, execute, store) {
  const retry = est.attempts.length === 0 ? 0 : est.attempts.length;
  const attemptId = retry === 0 ? entry.attemptId : `${entry.attemptId}--retry${retry}`;
  const result = execute(entry, { attemptId, retry });
  const classified = classifyAgentAttempt(result);
  const record = {
    retry,
    attemptId,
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
    budget: { tokens: classified.budget.tokens, overTokens: classified.budget.overTokens, overTime: classified.budget.overTime, exhausted: classified.budget.exhausted },
  };
  recordAttempt(state, est, record);
  est.status = "complete";
  est.outcome = classified.outcome;
  checkpoint(store, state);
  return record;
}

// Settle an entry: count its terminal outcome toward the pause rule only
// when no retry will run for it in this pass. A retry-eligible entry left
// standing by a gate is settled by the pass that finally closes it, so no
// outcome is ever counted twice across resumes.
export function settleEntry(state, est) {
  if (est.outcome === "inconclusive-technical" && shouldRetry({ outcome: est.outcome, retriesUsed: retriesUsed(est) })) {
    return false;
  }
  noteTechnical(state, est.outcome);
  return true;
}

// Run every remaining schedule entry to a terminal outcome. A technical
// failure retries immediately (same pass) under the same gates; completed
// entries are skipped (duplicate prevention). Honors the USD 25 pre-request
// gate and the three-failure pause, and never branches on results.
export function runToCompletion(state, execute, store = null, { maxEntries = Infinity } = {}) {
  let started = 0;
  for (const entry of state.schedule) {
    const est = entryState(state, entry.entryId);
    const needsWork = est.status !== "complete"
      || (est.outcome === "inconclusive-technical"
        && shouldRetry({ outcome: est.outcome, retriesUsed: retriesUsed(est) }));
    if (!needsWork) continue;
    if (state.control.paused || budgetStop(state)) break;
    if (started >= maxEntries) break;
    if (est.status === "in-progress") {
      finalizeInterrupted(state, entry, est);
      est.status = "complete";
      est.outcome = "inconclusive-technical";
      checkpoint(store, state);
      if (settleEntry(state, est)) continue;
    } else if (est.status !== "complete") {
      est.status = "in-progress";
      checkpoint(store, state);
    }
    while (true) {
      if (state.control.paused || budgetStop(state)) {
        settleEntry(state, est);
        checkpoint(store, state);
        break;
      }
      if (started >= maxEntries) break;
      est.status = "in-progress";
      checkpoint(store, state);
      started += 1;
      executeNew(state, entry, est, execute, store);
      if (settleEntry(state, est)) break;
    }
    if (state.control.paused || budgetStop(state)) break;
  }
  checkpoint(store, state);
  return state;
}

// Dry-run of runToCompletion: entries still needing work, in schedule order,
// stopping at the first gate. Never mutates state.
export function resumePlan(state) {
  if (state.control.paused) {
    return { toRun: [], paused: true, stoppedReason: state.control.stoppedReason };
  }
  const gate = seriesAllowsRequest(state.totals.costObserved, state.totals.costMissing);
  if (!gate.allowed) {
    return { toRun: [], paused: false, stoppedReason: gate.reason };
  }
  const toRun = [];
  for (const entry of state.schedule) {
    const est = state.entries[entry.entryId] ?? { status: "unexecuted", outcome: "unexecuted", attempts: [] };
    if (est.status === "complete") {
      if (est.outcome === "inconclusive-technical" && shouldRetry({ outcome: est.outcome, retriesUsed: retriesUsed(est) })) {
        toRun.push(entry.entryId);
      }
      continue;
    }
    toRun.push(entry.entryId);
  }
  // A resume walks the whole remainder; gates re-fire during execution.
  return { toRun, paused: false, stoppedReason: state.control.stoppedReason };
}

// Inspectable partial-series status: remaining schedule plus resource
// totals. Missing telemetry stays visible as missing — never zero.
export function projectStatus(state) {
  const counts = { success: 0, "agent-failure": 0, "budget-exhausted": 0, "inconclusive-technical": 0, "inconclusive-evidence": 0, unexecuted: 0 };
  const remaining = [];
  const overshoot = [];
  for (const entry of state.schedule) {
    const est = state.entries[entry.entryId] ?? { status: "unexecuted", outcome: "unexecuted", attempts: [] };
    const outcome = est.status === "complete" ? est.outcome : "unexecuted";
    counts[outcome] += 1;
    if (est.status !== "complete") {
      remaining.push({ entryId: entry.entryId, attemptId: entry.attemptId, caseId: entry.caseId, repetition: entry.repetition, condition: entry.condition });
    }
    for (const attempt of est.attempts) {
      if (attempt.budget?.overTokens === true || attempt.budget?.overTime === true) {
        overshoot.push({ entryId: entry.entryId, attemptId: attempt.attemptId, tokens: attempt.budget.tokens, elapsedSeconds: attempt.elapsedSeconds });
      }
    }
  }
  const budget = budgetCap(state);
  const inFlight = Object.entries(state.control?.inFlight ?? {}).map(([attemptId, flight]) => ({ attemptId, ...flight }));
  return {
    seriesId: state.seriesId,
    label: state.label,
    counts,
    remaining,
    inFlight,
    providerStalls: state.control?.providerStalls ?? [],
    providerStallHalt: state.control?.providerStallHalt ?? null,
    totals: {
      ...state.totals,
      budgetUsd: budget.usd,
      budgetExplicit: budget.explicit,
      budgetSource: budget.source,
      budgetRemainingObserved: budget.usd - state.totals.costObserved,
    },
    overshoot,
    paused: state.control.paused,
    stoppedReason: state.control.stoppedReason,
    disclaimer: "client accounting only: totals cover retained records and in-flight overshoot is disclosed; "
      + "this is not a provider-invoice ceiling and missing telemetry proves no limit. "
      + (budget.explicit
        ? `paid requests are capped at the explicit USD ${budget.usd} series budget (${budget.source}).`
        : "no explicit budget is recorded: live spending is refused; the initial USD "
          + `${SERIES_BUDGET_USD} allowance is not standing authority for paid reruns.`),
  };
}
