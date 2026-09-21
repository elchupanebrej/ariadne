import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  AGENT_LIMITS,
  ATTEMPT_SPAWN_TIMEOUT_MS,
  JUDGE_LIMITS,
  SERIES_BUDGET_USD,
  checkAttemptBudget,
  costOf,
  seriesAllowsRequest,
  seriesTotals,
  tokensTotal,
} from "../lib/accounting.mjs";

const observed = (over = {}) => ({
  status: "observed",
  messages: 2,
  input: 100,
  output: 10,
  reasoning: 5,
  cacheRead: 120,
  cacheWrite: 0,
  cost: 0.0001,
  modelID: "deepseek-v4.1-flash",
  providerID: "opencode-go",
  variant: "high",
  ...over,
});

describe("shared accounting boundary", () => {
  it("pins agent, judge, and series budgets before any live request", () => {
    assert.deepEqual(AGENT_LIMITS, { timeSeconds: 900, maxTokens: 100000 });
    assert.deepEqual(JUDGE_LIMITS, { timeSeconds: 300, maxTokens: 40000 });
    assert.equal(SERIES_BUDGET_USD, 25);
  });

  it("counts repeated context and reasoning without double-counting cache", () => {
    // input already includes resent context; cache reads overlap provider
    // totals and are reported separately, never added again.
    assert.equal(tokensTotal(observed()), 115);
    assert.equal(tokensTotal({ status: "missing" }), "missing");
    assert.equal(costOf(observed({ cost: 0.002 })), 0.002);
    assert.equal(costOf({ status: "missing" }), "missing");
  });

  it("checks agent token limits after the response, disclosing overshoot", () => {
    const over = checkAttemptBudget({
      usageSummary: observed({ input: 90000, output: 9000, reasoning: 2000 }),
      elapsedSeconds: 60,
      kind: "agent",
    });
    assert.equal(over.tokens, 101000);
    assert.equal(over.overTokens, true);
    assert.equal(over.exhausted, true);
    assert.equal(over.overTime, false);
  });

  it("treats the exact limit as inside budget", () => {
    const edge = checkAttemptBudget({
      usageSummary: observed({ input: 99900, output: 90, reasoning: 10 }),
      elapsedSeconds: 900,
      kind: "agent",
    });
    assert.equal(edge.tokens, 100000);
    assert.equal(edge.overTokens, false);
    assert.equal(edge.overTime, false);
    assert.equal(edge.exhausted, false);
  });

  it("enforces the separate judge boundary through the same function", () => {
    const over = checkAttemptBudget({
      usageSummary: observed({ input: 39000, output: 900, reasoning: 200 }),
      elapsedSeconds: 60,
      kind: "judge",
    });
    assert.equal(over.overTokens, true);
    assert.equal(over.exhausted, true);
    const slow = checkAttemptBudget({
      usageSummary: observed(),
      elapsedSeconds: 301,
      kind: "judge",
    });
    assert.equal(slow.overTime, true);
    assert.equal(slow.exhausted, true);
  });

  it("never reports missing telemetry as zero or as proof of enforcement", () => {
    const unknown = checkAttemptBudget({
      usageSummary: { status: "missing" },
      elapsedSeconds: 60,
      kind: "agent",
    });
    assert.equal(unknown.tokens, "missing");
    assert.equal(unknown.overTokens, "unknown");
    assert.equal(unknown.exhausted, false);
  });
  it("bounds the attempt subprocess with room to retain a stalled trace", () => {
    // The outer kill must leave several minutes after the agent's own
    // SIGKILL for verification and retention, or stalled attempts lose
    // their trace (seen 2026-09-20 on the combined condition).
    assert.ok(ATTEMPT_SPAWN_TIMEOUT_MS >= (AGENT_LIMITS.timeSeconds + 300) * 1000);
  });
});

describe("series spending gate", () => {
  it("stops issuing new requests once USD 25 observed cost is reached", () => {
    assert.equal(seriesAllowsRequest(24.9999).allowed, true);
    const stopped = seriesAllowsRequest(25);
    assert.equal(stopped.allowed, false);
    assert.match(stopped.reason, /25/);
    assert.equal(seriesAllowsRequest(30.5).allowed, false);
  });

  it("never counts missing cost as zero in totals", () => {
    const totals = seriesTotals([{ cost: 0.01 }, { cost: "missing" }, { cost: 0.02 }]);
    assert.ok(Math.abs(totals.costObserved - 0.03) < 1e-12);
    assert.equal(totals.costMissing, 1);
    // The gate uses observed cost but discloses the unknown remainder.
    const gate = seriesAllowsRequest(totals.costObserved, totals.costMissing);
    assert.equal(gate.allowed, true);
    assert.equal(gate.unknownCosts, 1);
  });
});
