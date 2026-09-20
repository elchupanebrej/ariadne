import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_RETRIES,
  PAUSE_AFTER_CONSECUTIVE_TECHNICAL,
  acknowledgePause,
  buildSchedule,
  classifyAgentAttempt,
  classifyJudgeCall,
  createSeriesState,
  projectStatus,
  resumePlan,
  runToCompletion,
  shouldRetry,
} from "../lib/series.mjs";

const usage = (input = 1000, cost = 0.001) => ({
  status: "observed",
  messages: 1,
  input,
  output: 10,
  reasoning: 5,
  cacheRead: 0,
  cacheWrite: 0,
  cost,
  modelID: "deepseek-v4.1-flash",
  providerID: "opencode-go",
  variant: "high",
});

// Deterministic provider-event simulation: a scripted result per execution,
// consumed in order. Verifies accounting only — never live benefit evidence.
function scripted(results) {
  let calls = 0;
  const execute = () => {
    const result = results[Math.min(calls, results.length - 1)];
    calls += 1;
    return { ...result };
  };
  return { execute, calls: () => calls };
}

const agentOk = (over = {}) => ({
  exit: 0,
  timedOut: false,
  elapsedSeconds: 30,
  usageSummary: usage(),
  verifyPass: true,
  fixtureCheckOk: true,
  ...over,
});

describe("frozen balanced schedule", () => {
  it("builds matched four-condition blocks for a labeled dev schedule", () => {
    const schedule = buildSchedule({ seriesId: "s1", label: "dev-smoke", cases: ["dev"], repetitions: 1 });
    assert.equal(schedule.length, 4);
    const conditions = schedule.map((e) => e.condition).sort();
    assert.deepEqual(conditions, ["ariadne", "baseline", "combined", "matt"]);
    assert.deepEqual(
      schedule.map((e) => e.attemptId),
      schedule.map((e) => `s1--dev-r1--${e.condition}`),
    );
    for (const [i, entry] of schedule.entries()) {
      assert.equal(entry.entryId, `e${String(i).padStart(2, "0")}`);
      assert.equal(entry.caseId, "dev");
      assert.equal(entry.repetition, 1);
    }
  });

  it("supports the planned 12-case/2-repeat/96-attempt schedule, balanced", () => {
    const cases = Array.from({ length: 12 }, (_, i) => `c${String(i + 1).padStart(2, "0")}`);
    const schedule = buildSchedule({ seriesId: "full", label: "full-96", cases, repetitions: 2 });
    assert.equal(schedule.length, 96);
    for (const condition of ["baseline", "ariadne", "matt", "combined"]) {
      assert.equal(schedule.filter((e) => e.condition === condition).length, 24);
    }
    // Every case/repetition block holds each condition exactly once.
    for (const caseId of cases) {
      for (const rep of [1, 2]) {
        const block = schedule.filter((e) => e.caseId === caseId && e.repetition === rep);
        assert.equal(block.length, 4);
        assert.deepEqual(block.map((e) => e.condition).sort(), ["ariadne", "baseline", "combined", "matt"]);
      }
    }
  });

  it("rejects small schedules without an explicit dev label and vice versa", () => {
    assert.throws(() => buildSchedule({ seriesId: "x", label: "pilot", cases: ["dev"], repetitions: 1 }), /dev-/);
    assert.throws(() => buildSchedule({ seriesId: "x", label: "dev-full", cases: ["only"], repetitions: 1, conditions: ["baseline"] }), /four conditions/);
    const cases = Array.from({ length: 12 }, (_, i) => `c${String(i + 1).padStart(2, "0")}`);
    assert.throws(() => buildSchedule({ seriesId: "x", label: "full-96", cases: ["a"], repetitions: 1 }), /full-96/);
  });

  it("keeps stable identities across serialize/resume round-trips", () => {
    const schedule = buildSchedule({ seriesId: "s9", label: "dev-ids", cases: ["dev"], repetitions: 2 });
    const frozen = JSON.parse(JSON.stringify(schedule));
    const state = createSeriesState({ seriesId: "s9", label: "dev-ids", schedule });
    state.schedule = JSON.parse(JSON.stringify(frozen));
    assert.deepEqual(state.schedule, frozen);
    const ids = new Set(schedule.map((e) => e.attemptId));
    assert.equal(ids.size, schedule.length);
    assert.ok(schedule.every((e) => e.retryOf === null));
  });
});

describe("outcome classification", () => {
  it("distinguishes success, agent failure, and budget exhaustion", () => {
    assert.equal(classifyAgentAttempt(agentOk()).outcome, "success");
    assert.equal(classifyAgentAttempt(agentOk({ verifyPass: false, fixtureCheckOk: false })).outcome, "agent-failure");
    assert.equal(
      classifyAgentAttempt(agentOk({ usageSummary: usage(99000, 0.01), elapsedSeconds: 30 })).outcome,
      "success",
    );
    const blown = classifyAgentAttempt(
      agentOk({ usageSummary: usage(99990, 0.5), elapsedSeconds: 30 }),
    );
    assert.equal(blown.outcome, "budget-exhausted");
    assert.equal(blown.budget.overTokens, true);
    const slow = classifyAgentAttempt(agentOk({ elapsedSeconds: 901 }));
    assert.equal(slow.outcome, "budget-exhausted");
  });

  it("classifies infra trouble as inconclusive-technical, never as success", () => {
    for (const trouble of [
      { exit: 3, verifyPass: false },
      { timedOut: true, usageSummary: { status: "missing" }, verifyPass: false },
      { interrupted: true, verifyPass: false },
      { persistError: "ENOSPC", verifyPass: false },
    ]) {
      const got = classifyAgentAttempt(agentOk(trouble));
      assert.equal(got.outcome, "inconclusive-technical", JSON.stringify(trouble));
    }
    // An uncertain interrupted attempt is not success even if checks pass.
    assert.equal(classifyAgentAttempt(agentOk({ interrupted: true })).outcome, "inconclusive-technical");
  });

  it("keeps injected scenario failures as inputs, never infra outages", () => {
    const got = classifyAgentAttempt(
      agentOk({ verifyPass: false, fixtureCheckOk: false, scenarioFailure: "tool-denied-ls", exit: 1 }),
    );
    assert.equal(got.outcome, "agent-failure");
    assert.equal(got.scenarioFailure, "tool-denied-ls");
  });

  it("marks completed runs with missing telemetry as evidence-unknown, not zero-proven", () => {
    const got = classifyAgentAttempt(agentOk({ usageSummary: { status: "missing" }, verifyPass: false, fixtureCheckOk: true }));
    assert.equal(got.outcome, "inconclusive-evidence");
  });

  it("classifies judge calls through the same retry boundary", () => {
    assert.equal(classifyJudgeCall({ exit: 0, elapsedSeconds: 10, usageSummary: usage(100, 0.001), judged: true }).outcome, "success");
    const blown = classifyJudgeCall({ exit: 0, elapsedSeconds: 10, usageSummary: usage(39990, 0.5), judged: true });
    assert.equal(blown.outcome, "budget-exhausted");
    assert.equal(classifyJudgeCall({ exit: 3, elapsedSeconds: 5, usageSummary: usage(), judged: false }).outcome, "inconclusive-technical");
  });
});

describe("retry, pause, and result-neutral stopping", () => {
  it("permits exactly one retry for technical failure on both paths", () => {
    assert.equal(shouldRetry({ outcome: "inconclusive-technical", retriesUsed: 0 }), true);
    assert.equal(shouldRetry({ outcome: "inconclusive-technical", retriesUsed: 1 }), false);
    for (const outcome of ["success", "agent-failure", "budget-exhausted", "inconclusive-evidence", "unexecuted"]) {
      assert.equal(shouldRetry({ outcome, retriesUsed: 0 }), false, outcome);
    }
  });

  it("retains both records and all usage across a technical retry", () => {
    const sim = scripted([
      agentOk({ exit: 4, verifyPass: false }),
      agentOk(),
    ]);
    const schedule = buildSchedule({ seriesId: "r1", label: "dev-retry", cases: ["dev"], repetitions: 1 });
    const state = runToCompletion(createSeriesState({ seriesId: "r1", label: "dev-retry", schedule }), sim.execute);
    const entry = state.entries[schedule[0].entryId];
    assert.equal(entry.attempts.length, 2);
    assert.equal(entry.attempts[0].outcome, "inconclusive-technical");
    assert.equal(entry.attempts[1].outcome, "success");
    assert.equal(entry.outcome, "success");
    // All usage retained: entry 0 burned two records; the other three
    // entries one each.
    assert.equal(state.totals.attemptRecords, 5);
    assert.ok(Math.abs(state.totals.costObserved - 0.005) < 1e-12);
  });

  it("pauses after three consecutive technical failures and resumes after recovery", () => {
    const fail = () => agentOk({ exit: 4, verifyPass: false });
    // Immediate single retry: three terminally-technical entries = six fails.
    const sim = scripted([fail(), fail(), fail(), fail(), fail(), fail(), agentOk()]);
    const schedule = buildSchedule({ seriesId: "p1", label: "dev-pause", cases: ["dev", "dev2"], repetitions: 1 });
    const state = runToCompletion(createSeriesState({ seriesId: "p1", label: "dev-pause", schedule }), sim.execute);
    assert.equal(state.control.paused, true);
    assert.match(state.control.stoppedReason, /three consecutive/);
    // Only three entries started before the pause (each burned its retry).
    const started = schedule.filter((e) => state.entries[e.entryId].attempts.length > 0);
    assert.equal(started.length, 3);
    assert.equal(PAUSE_AFTER_CONSECUTIVE_TECHNICAL, 3);
    // Operator recovery: acknowledge the pause and resume to completion.
    assert.equal(acknowledgePause(state), true);
    assert.equal(acknowledgePause(state), false);
    const recovered = runToCompletion(state, scripted([agentOk()]).execute);
    assert.equal(recovered.control.paused, false);
    const remaining = schedule.filter((e) => recovered.entries[e.entryId].outcome === "success");
    assert.equal(remaining.length, schedule.length - 3);
  });

  it("never stops or extends a series on apparent comparative results", () => {
    const allGood = scripted([agentOk()]);
    const schedule = buildSchedule({ seriesId: "n1", label: "dev-neutral", cases: ["dev"], repetitions: 1 });
    const done = runToCompletion(createSeriesState({ seriesId: "n1", label: "dev-neutral", schedule }), allGood.execute);
    assert.equal(done.control.paused, false);
    assert.equal(allGood.calls(), 4);
    const allWrong = scripted([agentOk({ verifyPass: false, fixtureCheckOk: false })]);
    const done2 = runToCompletion(createSeriesState({ seriesId: "n1", label: "dev-neutral", schedule }), allWrong.execute);
    assert.equal(done2.control.paused, false);
    assert.equal(allWrong.calls(), 4);
  });
});

describe("resume without repeats or budget reset", () => {
  it("retains schedule, records, and spend; reruns execute nothing new", () => {
    const sim = scripted([agentOk()]);
    const schedule = buildSchedule({ seriesId: "s2", label: "dev-resume", cases: ["dev"], repetitions: 1 });
    const first = runToCompletion(createSeriesState({ seriesId: "s2", label: "dev-resume", schedule }), sim.execute);
    const spent = first.totals.costObserved;
    assert.ok(spent > 0);
    const before = sim.calls();
    const plan = resumePlan(first);
    assert.deepEqual(plan.toRun, []);
    const second = runToCompletion(first, sim.execute);
    assert.equal(sim.calls(), before);
    assert.equal(second.totals.costObserved, spent);
    assert.deepEqual(second.schedule, schedule);
  });

  it("recovers an uncertain interrupted attempt without silent success or free retry", () => {
    const schedule = buildSchedule({ seriesId: "s3", label: "dev-interrupt", cases: ["dev"], repetitions: 1 });
    const state = createSeriesState({ seriesId: "s3", label: "dev-interrupt", schedule });
    const entryId = schedule[0].entryId;
    state.entries[entryId] = {
      status: "in-progress",
      outcome: null,
      attempts: [],
      partial: { note: "runner killed mid-attempt", recordPath: "attempts/s3--dev-r1--baseline" },
    };
    const sim = scripted([agentOk()]);
    const done = runToCompletion(state, sim.execute);
    const entry = done.entries[entryId];
    // Interrupted attempt finalized as technical (usage unknown), then the
    // single budgeted retry ran — never a silent pass, never a free rerun.
    assert.equal(entry.attempts.length, 2);
    assert.equal(entry.attempts[0].outcome, "inconclusive-technical");
    assert.equal(entry.attempts[0].usageSummary.status, "missing");
    assert.equal(entry.attempts[1].outcome, "success");
  });

  it("counts a finalized interruption once toward the consecutive-technical pause", () => {
    const one = (seriesId) => [{
      entryId: "e00",
      seq: 0,
      seriesId,
      caseId: "dev",
      repetition: 1,
      condition: "baseline",
      attemptId: `${seriesId}--dev-r1--baseline`,
      retryOf: null,
    }];
    // Interrupted with no record: finalize plus the single budgeted retry
    // counts once, so three terminal entries still trigger the pause.
    const state = createSeriesState({ seriesId: "s8", label: "dev-interrupt-count", schedule: one("s8") });
    state.entries.e00 = { status: "in-progress", outcome: null, attempts: [], partial: { note: "runner killed" } };
    const sim = scripted([agentOk({ exit: 4, verifyPass: false })]);
    runToCompletion(state, sim.execute);
    assert.equal(state.entries.e00.attempts.length, 2);
    assert.equal(state.entries.e00.attempts[0].interrupted, true);
    assert.equal(state.entries.e00.outcome, "inconclusive-technical");
    assert.equal(state.control.consecutiveTechnicalFailures, 1);

    // Interrupted retry with an existing record: the retry slot is already
    // consumed, no free rerun, and the entry still counts exactly once.
    const state2 = createSeriesState({ seriesId: "s9", label: "dev-interrupt-count", schedule: one("s9") });
    state2.entries.e00 = {
      status: "in-progress",
      outcome: null,
      attempts: [{ retry: 0, outcome: "inconclusive-technical", usageSummary: { status: "missing" } }],
      partial: null,
    };
    const sim2 = scripted([agentOk()]);
    runToCompletion(state2, sim2.execute);
    assert.equal(sim2.calls(), 0);
    assert.equal(state2.entries.e00.attempts.length, 2);
    assert.equal(state2.entries.e00.attempts[1].interrupted, true);
    assert.equal(state2.control.consecutiveTechnicalFailures, 1);
  });

  it("survives failures during result persistence", () => {
    const schedule = buildSchedule({ seriesId: "s4", label: "dev-persist", cases: ["dev"], repetitions: 1 });
    const state = createSeriesState({ seriesId: "s4", label: "dev-persist", schedule });
    let failNextSave = true;
    const store = {
      load: () => state,
      save: () => {
        if (failNextSave) {
          failNextSave = false;
          throw new Error("ENOSPC: simulated persistence failure");
        }
      },
    };
    const sim = scripted([agentOk()]);
    const plan = resumePlan(state);
    assert.equal(plan.toRun.length, 4);
    // The runner must surface the persistence error, not swallow it, and the
    // entry must stay resumable rather than half-marked complete.
    assert.throws(() => runToCompletion(state, sim.execute, store), /persistence failure/);
    assert.equal(state.entries[plan.toRun[0]].status, "in-progress");
    const done = runToCompletion(state, sim.execute, store);
    assert.equal(done.entries[plan.toRun[0]].outcome, "success");
  });

  it("stops at the USD 25 series cap and resume does not reset it", () => {
    const pricey = () => agentOk({ usageSummary: usage(50000, 10) });
    const sim = scripted([pricey()]);
    const schedule = buildSchedule({ seriesId: "s5", label: "dev-budget", cases: ["dev", "dev2"], repetitions: 1 });
    const done = runToCompletion(createSeriesState({ seriesId: "s5", label: "dev-budget", schedule }), sim.execute);
    assert.match(done.control.stoppedReason, /USD 25/);
    const executed = schedule.filter((e) => done.entries[e.entryId].attempts.length > 0);
    assert.ok(executed.length < schedule.length);
    assert.ok(executed.length >= 3); // 3 x $10 overshoots past the cap in-flight
    const remaining = resumePlan(done);
    assert.deepEqual(remaining.toRun, []);
    assert.match(remaining.stoppedReason, /USD 25/);
    const status = projectStatus(done);
    assert.ok(status.totals.costObserved >= 25);
    assert.ok(status.remaining.length > 0);
  });

  it("records token overshoot without claiming invoice guarantees", () => {
    const sim = scripted([agentOk({ usageSummary: usage(150000, 0.05) })]);
    const schedule = buildSchedule({ seriesId: "s6", label: "dev-overshoot", cases: ["dev"], repetitions: 1 });
    const done = runToCompletion(createSeriesState({ seriesId: "s6", label: "dev-overshoot", schedule }), sim.execute);
    const entry = done.entries[schedule[0].entryId];
    assert.equal(entry.outcome, "budget-exhausted");
    const status = projectStatus(done);
    assert.equal(status.overshoot[0].tokens, 150015);
    assert.match(status.disclaimer, /client accounting/);
  });

  it("projects inspectable partial-series status after a stop", () => {
    const schedule = buildSchedule({ seriesId: "s7", label: "dev-partial", cases: ["dev", "dev2"], repetitions: 1 });
    const state = createSeriesState({ seriesId: "s7", label: "dev-partial", schedule });
    const sim = scripted([agentOk({ usageSummary: { status: "missing" }, verifyPass: true })]);
    // Interrupt after two entries through the real path, then project.
    runToCompletion(state, sim.execute, null, { maxEntries: 2 });
    const status = projectStatus(state);
    assert.equal(status.counts.success, 2);
    assert.equal(status.counts.unexecuted, 6);
    assert.equal(status.remaining.length, 6);
    assert.equal(status.totals.costMissing, 2);
    assert.ok(!JSON.stringify(status.totals).includes('"costObserved":0') || status.totals.costMissing > 0);
  });
});
