import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  MAX_WORKERS,
  claimAttempt,
  finalizeClaim,
  listClaims,
  parseWorkers,
  runSeriesParallel,
  scheduleBlocks,
  withSeriesLock,
} from "../lib/parallel.mjs";
import { buildSchedule, createSeriesState } from "../lib/series.mjs";
import { writeManifest } from "../lib/freeze.mjs";

function tmp() {
  const dir = mkdtempSync(join(tmpdir(), "eval-parallel-"));
  mkdirSync(dir, { recursive: true });
  return dir;
}

function storeFor(file) {
  return {
    load: () => JSON.parse(readFileSync(file, "utf8")),
    save: (state) => writeManifest(file, state),
  };
}

function freshRun({ cases = ["c1", "c2"], repetitions = 1 } = {}) {
  const dir = tmp();
  const file = join(dir, "series.json");
  const schedule = buildSchedule({ seriesId: "s-par", label: "dev-parallel", cases, repetitions });
  const state = createSeriesState({ seriesId: "s-par", label: "dev-parallel", schedule });
  writeManifest(file, state);
  return { dir, file, schedule, store: storeFor(file) };
}

const okResult = (over = {}) => ({
  exit: 0,
  timedOut: false,
  elapsedSeconds: 5,
  usageSummary: { status: "missing" },
  verifyPass: true,
  fixtureCheckOk: true,
  ...over,
});

async function waitFor(predicate, { timeoutMs = 5000, label = "condition" } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error(`waitFor timeout: ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

function gatedExecutor(result = () => okResult()) {
  const releases = [];
  const started = [];
  let active = 0;
  let peak = 0;
  const execute = async (entry, { attemptId }) => {
    active += 1;
    peak = Math.max(peak, active);
    started.push(attemptId);
    await new Promise((resolve) => releases.push(resolve));
    active -= 1;
    return result(entry, attemptId);
  };
  return {
    execute,
    started,
    peak: () => peak,
    releaseAll: () => {
      while (releases.length > 0) releases.shift()();
    },
  };
}

describe("bounded-parallel workers and blocks", () => {
  it("parses --workers with a default of 1 and a cap of 5", () => {
    assert.equal(parseWorkers(undefined), 1);
    assert.equal(parseWorkers("3"), 3);
    assert.equal(parseWorkers("9"), MAX_WORKERS);
    assert.throws(() => parseWorkers("0"), />= 1/);
    assert.throws(() => parseWorkers("two"), /integer/);
  });

  it("assembles whole case+repetition blocks of four conditions", () => {
    const schedule = buildSchedule({ seriesId: "s", label: "dev-blocks", cases: ["c1", "c2"], repetitions: 1 });
    const blocks = scheduleBlocks(schedule);
    assert.equal(blocks.length, 2);
    for (const block of blocks) {
      assert.equal(block.entries.length, 4);
      assert.deepEqual(
        block.entries.map((entry) => entry.condition).sort(),
        ["ariadne", "baseline", "combined", "matt"],
      );
    }
    assert.deepEqual(blocks.flatMap((block) => block.entries), schedule);
  });

  it("claims whole blocks in frozen order, with the next block's first entry in flight", async () => {
    const { dir, schedule, store } = freshRun();
    const gate = gatedExecutor();
    const run = runSeriesParallel({ seriesPath: dir, store, execute: gate.execute, workers: 5 });
    await waitFor(() => gate.started.length === 5, { label: "five claims" });
    assert.deepEqual(gate.started, schedule.slice(0, 5).map((entry) => entry.attemptId));
    assert.equal(gate.peak(), 5);
    gate.releaseAll();
    await waitFor(() => gate.started.length === 8, { label: "drained claims" });
    gate.releaseAll();
    const state = await run;
    assert.equal(gate.peak(), 5);
    assert.ok(Object.values(state.entries).every((entry) => entry.status === "complete"));
  });
});

describe("claims and the state lock", () => {
  it("claims atomically and finalizes with retained records", () => {
    const dir = tmp();
    assert.equal(claimAttempt(dir, { attemptId: "a1", entryId: "e00", retry: 0 }), true);
    assert.equal(claimAttempt(dir, { attemptId: "a1", entryId: "e00", retry: 0 }), false);
    assert.ok(existsSync(join(dir, "claims", "a1", "claim.json")));
    const before = listClaims(dir);
    assert.equal(before.length, 1);
    assert.equal(before[0].finalized, false);
    finalizeClaim(dir, "a1", { outcome: "success", retry: 0, usageSummary: { status: "observed" } });
    const after = listClaims(dir);
    assert.equal(after[0].finalized, true);
    assert.ok(existsSync(join(dir, "claims", "a1", "finalized.json")));
  });

  it("serializes read-modify-write across processes (single-writer discipline)", async () => {
    const dir = tmp();
    const counter = join(dir, "counter.txt");
    writeFileSync(counter, "0");
    const workerPath = join(dir, "lock-worker.mjs");
    writeFileSync(workerPath, `
import { readFileSync, writeFileSync } from "node:fs";
import { withSeriesLock } from ${JSON.stringify(new URL("../lib/parallel.mjs", import.meta.url).pathname)};
const [seriesPath, counterPath, count] = process.argv.slice(2);
for (let i = 0; i < Number(count); i += 1) {
  withSeriesLock(seriesPath, () => {
    const value = Number(readFileSync(counterPath, "utf8"));
    const until = Date.now() + 2;
    while (Date.now() < until) { /* widen the read-modify-write window */ }
    writeFileSync(counterPath, String(value + 1));
  });
}
`);
    const children = [1, 2].map(() => new Promise((resolve, reject) => {
      const child = fork(workerPath, [dir, counter, "25"], { execArgv: [], stdio: "ignore" });
      child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`worker exit ${code}`))));
      child.on("error", reject);
    }));
    await Promise.all(children);
    assert.equal(readFileSync(counter, "utf8"), "50");
  });
});

describe("budget gate and status under concurrency", () => {
  it("reserves in-flight usage against the shared cap and resume never resets it", async () => {
    const { dir, file, schedule, store } = freshRun();
    // A retained $0.04 attempt sets the in-flight reservation for every claim.
    const state = store.load();
    const last = state.entries[schedule[7].entryId];
    last.status = "complete";
    last.outcome = "success";
    last.attempts = [{ retry: 0, attemptId: schedule[7].attemptId, outcome: "success", usageSummary: { status: "observed", cost: 0.04 } }];
    state.totals.attemptRecords = 1;
    state.totals.costObserved = 0.04;
    state.config.budget = { usd: 0.05, explicit: true, source: "test cap" };
    state.config.budgetUsd = 0.05;
    store.save(state);

    const gate = gatedExecutor(() => okResult({ usageSummary: { status: "observed", cost: 0.02 } }));
    const run = runSeriesParallel({ seriesPath: dir, store, execute: gate.execute, workers: 5 });
    await waitFor(() => gate.started.length === 1, { label: "single budgeted claim" });
    const during = JSON.parse(readFileSync(join(dir, "status.json"), "utf8"));
    assert.equal(during.inFlight.length, 1);
    assert.equal(during.inFlight[0].reservedUsd, 0.04);
    assert.deepEqual(during.inFlight[0].planned, { tokens: 100000, timeSeconds: 900 });
    gate.releaseAll();
    const done = await run;
    assert.equal(gate.started.length, 1);
    assert.match(done.control.stoppedReason, /USD 0.05 cap reached/);
    assert.equal(done.totals.costObserved, 0.06);

    const resumed = await runSeriesParallel({ seriesPath: dir, store, execute: gate.execute, workers: 5 });
    assert.equal(gate.started.length, 1, "resume must not reset the allowance");
    assert.match(resumed.control.stoppedReason, /USD 0.05 cap reached/);
    const after = JSON.parse(readFileSync(join(dir, "status.json"), "utf8"));
    assert.deepEqual(after.inFlight, []);
  });

  it("writes status after every retention, preserving counts and remaining state", async () => {
    const { dir, store } = freshRun();
    const gate = gatedExecutor();
    const run = runSeriesParallel({ seriesPath: dir, store, execute: gate.execute, workers: 2 });
    await waitFor(() => gate.started.length === 2, { label: "two claims" });
    let status = JSON.parse(readFileSync(join(dir, "status.json"), "utf8"));
    assert.equal(status.inFlight.length, 2);
    assert.equal(status.counts.unexecuted, 8);
    gate.releaseAll();
    await waitFor(() => JSON.parse(readFileSync(join(dir, "status.json"), "utf8")).counts.success === 2, { label: "two retentions" });
    status = JSON.parse(readFileSync(join(dir, "status.json"), "utf8"));
    assert.equal(status.counts.success, 2);
    assert.equal(status.remaining.length, 6);
    let finished = false;
    run.then(() => { finished = true; });
    while (!finished) {
      gate.releaseAll();
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    await run;
    status = JSON.parse(readFileSync(join(dir, "status.json"), "utf8"));
    assert.equal(status.counts.success, 8);
    assert.equal(status.remaining.length, 0);
  });
});

describe("failure and stall halting", () => {
  it("pauses after three consecutive terminal technical failures and drains in flight", async () => {
    const { dir, store } = freshRun();
    const technical = () => okResult({ exit: 4, verifyPass: false, fixtureCheckOk: null });
    const gate = gatedExecutor(technical);
    const run = runSeriesParallel({ seriesPath: dir, store, execute: gate.execute, workers: 3 });
    for (let round = 0; round < 12; round += 1) {
      gate.releaseAll();
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    const state = await run;
    assert.equal(state.control.paused, true);
    assert.match(state.control.stoppedReason, /three consecutive/);
    // Six executions (three entries, each with its single retry) plus at most
    // two entries claimed before the third terminal failure settled.
    assert.ok(gate.started.length >= 6 && gate.started.length <= 8, `started ${gate.started.length}`);
    const unfinished = Object.values(state.entries).filter((entry) => entry.status !== "complete");
    assert.ok(unfinished.length > 0, "the pause leaves the remainder resumable");
  });

  it("halts claiming after two consecutive provider stalls and records them", async () => {
    const { dir, store } = freshRun({ cases: ["c1"], repetitions: 1 });
    const stalled = () => okResult({ verifyPass: false, fixtureCheckOk: false, stalled: true });
    const gate = gatedExecutor(stalled);
    const run = runSeriesParallel({ seriesPath: dir, store, execute: gate.execute, workers: 2 });
    await waitFor(() => gate.started.length === 2, { label: "two stalled claims" });
    gate.releaseAll();
    const state = await run;
    assert.equal(gate.started.length, 2);
    assert.ok(state.control.providerStallHalt);
    assert.equal(state.control.providerStalls.length, 2);
    assert.match(state.control.stoppedReason, /provider stalls/);
    assert.equal(state.control.providerStallHalt.attempts.length, 2);
  });

  it("resets the stall streak on a non-stalled completion", async () => {
    const { dir, store } = freshRun({ cases: ["c1"], repetitions: 1 });
    const results = [true, false, true, false].map((stalled) => () => okResult({ stalled }));
    let index = 0;
    const execute = async () => results[Math.min(index++, results.length - 1)]();
    const state = await runSeriesParallel({ seriesPath: dir, store, execute, workers: 1 });
    assert.equal(state.control.providerStallHalt, null);
    assert.equal(state.control.consecutiveProviderStalls, 0);
    assert.ok(Object.values(state.entries).every((entry) => entry.status === "complete"));
  });
});

describe("crash adoption", () => {
  it("adopts a fully retained orphan trace instead of finalizing it interrupted", async () => {
    const { dir, schedule, store } = freshRun({ cases: ["c1"], repetitions: 1 });
    const entry = schedule[0];
    assert.equal(claimAttempt(dir, { attemptId: entry.attemptId, entryId: entry.entryId, retry: 0 }), true);
    const adopted = {
      exit: 0,
      timedOut: false,
      elapsedSeconds: 42,
      usageSummary: { status: "observed", cost: 0.01 },
      verifyPass: true,
      fixtureCheckOk: true,
      stalled: false,
    };
    let calls = 0;
    const state = await runSeriesParallel({
      seriesPath: dir,
      store,
      workers: 1,
      execute: async () => {
        calls += 1;
        return okResult();
      },
      adopt: (claim) => (claim.attemptId === entry.attemptId ? adopted : null),
    });
    const est = state.entries[entry.entryId];
    assert.equal(est.attempts.length, 1);
    assert.equal(est.attempts[0].attemptId, entry.attemptId);
    assert.equal(est.attempts[0].outcome, "success");
    assert.equal(est.attempts[0].elapsedSeconds, 42);
    assert.notEqual(est.attempts[0].interrupted, true);
    assert.equal(calls, 3, "the other three entries still execute");
  });
});

describe("operator stop sentinel", () => {
  it("takes no new claims while <series>/STOP exists and resumes after removal", async () => {
    const { dir, store } = freshRun({ cases: ["c1"], repetitions: 1 });
    writeFileSync(join(dir, "STOP"), "operator window stop");
    let calls = 0;
    const execute = async () => { calls += 1; return okResult(); };
    const stopped = await runSeriesParallel({ seriesPath: dir, store, execute, workers: 3 });
    assert.equal(calls, 0);
    assert.match(stopped.control.stoppedReason, /STOP sentinel/);
    assert.equal(
      Object.values(stopped.entries).filter((entry) => entry.status !== "complete").length,
      4,
    );
    // Remove the sentinel: the remainder resumes with no repeats.
    rmSync(join(dir, "STOP"));
    const resumed = await runSeriesParallel({ seriesPath: dir, store, execute, workers: 2 });
    assert.equal(calls, 4);
    assert.ok(Object.values(resumed.entries).every((entry) => entry.status === "complete"));
  });
});

describe("crash recovery", () => {
  it("finalizes an unfinalized claim as interrupted, then runs its single retry", async () => {
    const { dir, schedule, store } = freshRun({ cases: ["c1"], repetitions: 1 });
    const entry = schedule[0];
    assert.equal(claimAttempt(dir, { attemptId: entry.attemptId, entryId: entry.entryId, retry: 0 }), true);
    const executions = [];
    const execute = async (candidate, { attemptId }) => {
      executions.push(attemptId);
      return okResult();
    };
    const state = await runSeriesParallel({ seriesPath: dir, store, execute, workers: 1 });
    const est = state.entries[entry.entryId];
    assert.deepEqual(
      executions.filter((attemptId) => attemptId.startsWith(entry.attemptId)),
      [`${entry.attemptId}--retry1`],
      "only the retry executes; the interrupted claim is never silently rerun",
    );
    assert.equal(est.attempts.length, 2);
    assert.equal(est.attempts[0].interrupted, true);
    assert.equal(est.attempts[0].usageSummary.status, "missing");
    assert.equal(est.attempts[0].outcome, "inconclusive-technical");
    assert.equal(est.attempts[1].outcome, "success");
    assert.equal(est.outcome, "success");
    assert.equal(state.control.consecutiveTechnicalFailures, 0);
    const claim = listClaims(dir).find((candidate) => candidate.attemptId === entry.attemptId);
    assert.equal(claim.finalized, true);
  });
});
