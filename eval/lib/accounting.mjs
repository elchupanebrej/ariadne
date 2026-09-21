// Shared accounting boundary for comparative-evaluation series (ticket 02).
// The judging slice reuses this module: one boundary for agent attempts
// (15 min / 100k tokens) and judge attempts (5 min / 40k), plus the USD 25
// series spending gate. Token limits are checked AFTER responses — an
// in-flight request may overshoot; overshoot is disclosed, never extended.
// Missing telemetry is returned as "missing"/"unknown", never zero.
export const AGENT_LIMITS = { timeSeconds: 900, maxTokens: 100000 };
export const JUDGE_LIMITS = { timeSeconds: 300, maxTokens: 40000 };
export const SERIES_BUDGET_USD = 25;
// Outer subprocess bound for one live attempt: the agent session's own
// SIGKILL (AGENT_LIMITS.timeSeconds) plus room for post-session verification
// and retention. A tighter bound killed two stalled attempts before their
// trace was written (2026-09-20), losing the evidence the technical failure
// has to be reported from.
export const ATTEMPT_SPAWN_TIMEOUT_MS = (AGENT_LIMITS.timeSeconds + 600) * 1000;

function num(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function limitsFor(kind) {
  if (kind === "agent") return AGENT_LIMITS;
  if (kind === "judge") return JUDGE_LIMITS;
  throw new Error(`unknown attempt kind: ${kind}`);
}

// Cumulative provider tokens across retained messages, including resent
// context and reasoning. Cache reads overlap provider totals and are
// reported separately — never added again.
export function tokensTotal(summary) {
  if (!summary || summary.status !== "observed") return "missing";
  return num(summary.input) + num(summary.output) + num(summary.reasoning);
}

export function costOf(summary) {
  if (!summary || summary.status !== "observed") return "missing";
  return typeof summary.cost === "number" && Number.isFinite(summary.cost)
    ? summary.cost
    : "missing";
}

export function checkAttemptBudget({ usageSummary, elapsedSeconds, kind }) {
  const limits = limitsFor(kind);
  const tokens = tokensTotal(usageSummary);
  const overTokens = tokens === "missing" ? "unknown" : tokens > limits.maxTokens;
  const overTime = typeof elapsedSeconds === "number" && Number.isFinite(elapsedSeconds)
    ? elapsedSeconds > limits.timeSeconds
    : "unknown";
  return {
    kind,
    limits,
    tokens,
    overTokens,
    overTime,
    exhausted: overTokens === true || overTime === true,
  };
}

// Series cost totals. Missing costs are counted, never converted to zero.
export function seriesTotals(records) {
  let costObserved = 0;
  let costMissing = 0;
  for (const record of records) {
    if (typeof record.cost === "number" && Number.isFinite(record.cost)) {
      costObserved += record.cost;
    } else {
      costMissing += 1;
    }
  }
  return { costObserved, costMissing };
}

// Pre-request gate: call before ANY live request (attempt, retry, or judge).
// Observed cost at or above the cap blocks; unknown costs disclose but do
// not deadlock the series (blocking on unknown would halt it after any
// telemetry gap — the unknown remainder is reported instead). The cap is
// explicit per series for paid reruns; a legacy series without a recorded
// budget falls back to the initial-series allowance and is NOT standing
// authority for new spending (routine-use policy, ticket 07).
export function budgetCap(state) {
  const budget = state?.config?.budget;
  if (budget && typeof budget.usd === "number" && Number.isFinite(budget.usd)) {
    return { usd: budget.usd, explicit: budget.explicit === true, source: budget.source ?? "unspecified" };
  }
  return {
    usd: SERIES_BUDGET_USD,
    explicit: false,
    source: "legacy-initial-series-allowance (not standing authority for paid reruns)",
  };
}

export function seriesAllowsRequest(costObserved, costMissing = 0, capUsd = SERIES_BUDGET_USD) {
  if (costObserved >= capUsd) {
    return {
      allowed: false,
      reason: `series USD ${capUsd} cap reached by client accounting `
        + `(observed $${costObserved.toFixed(4)}, ${costMissing} record(s) with missing cost); no new requests`,
      unknownCosts: costMissing,
      capUsd,
    };
  }
  return { allowed: true, reason: "within series budget", unknownCosts: costMissing, capUsd };
}

// Sum retained judge-call costs across records. Missing costs are counted,
// never converted to zero. Used to carry consumed budget across eval
// versions so a re-score never resets the spending gate.
export function sumJudgmentCosts(judgmentRecords) {
  let observed = 0;
  let missing = 0;
  for (const record of judgmentRecords) {
    for (const call of record?.calls ?? []) {
      if (typeof call.cost === "number" && Number.isFinite(call.cost)) observed += call.cost;
      else if (call.stub !== true) missing += 1;
    }
  }
  return { observed, missing };
}
