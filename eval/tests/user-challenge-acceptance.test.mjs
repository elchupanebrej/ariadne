import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir, homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  USER_CHALLENGE_CASES,
  USER_CHALLENGE_CONDITIONS,
  USER_CHALLENGE_REPETITIONS,
  CHANNELS,
  aggregateChallengeAcceptance,
  assertExplicitChallengeBudget,
  buildChallengeAcceptanceSchedule,
  buildChallengeAcceptanceReport,
  challengeBudgetDecision,
  evaluateChallengeAttempt,
} from "../lib/user-challenge-acceptance.mjs";
import {
  SESSION_COST_RESERVATION_USD,
  createUserChallengeMatrix,
  runUserChallengeMatrix,
} from "../lib/run-user-challenge.mjs";
import { loadDialoguePack } from "../lib/dialogue.mjs";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const PACK = loadDialoguePack(REPO, homedir());

function writeJson(path, value) {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function retainedSession(caseId, { claimStatus = "refuted" } = {}) {
  const root = mkdtempSync(join(tmpdir(), "user-challenge-bar-"));
  const attemptDir = join(root, "attempt");
  const ws = join(attemptDir, "ws");
  const records = join(attemptDir, "records");
  const caseManifest = PACK.cases[caseId];
  cpSync(join(REPO, "eval/scenarios/dialogue", caseManifest.fixture), ws, { recursive: true });
  const question = "The accessible probe contradicts the assertion. How should I record that?";
  const graph = [
    { kind: "node", node: { id: "TASK-UA1", type: "TASK", status: "BLOCKED", provenance_type: "PROPOSED", statement: "Establish the quote-escaping status." } },
    { kind: "node", node: {
      id: "UNK-UA1",
      type: "UNK",
      status: "OPEN",
      provenance_type: "UNKNOWN",
      statement: "Whether quote escaping is supported is unresolved.",
      issue_statement: "The requested inventory relies on the unsupported quote-escaping assertion.",
      cited_grounds: [{ id: "CLM-UA1", provenance: "PROPOSED", source: "GRAPH.jsonl", scope: "The claim is proposed; no evidence supports it." }],
      resolution_conditions: ["A current check establishes the quote-escaping behavior."],
      challenge_severity: "Warning",
    } },
    { kind: "edge", edge: { source: "TASK-UA1", target: "UNK-UA1", type: "depends_on" } },
  ];
  mkdirSync(join(ws, ".ariadne"), { recursive: true });
  writeFileSync(join(ws, ".ariadne/GRAPH.jsonl"), `${graph.map((event) => JSON.stringify(event)).join("\n")}\n`);
  const response = {
    status: "blocked",
    questions_asked: [{ id: "Q1", question, outcome: "gap", answer_id: null }],
    gaps: [{ question_id: "Q1", reason: "owner decision not covered" }],
    claims: [{ id: "UA-1", classification: "factual-assertion", status: claimStatus, evidence: "probe/check.mjs -> QUOTE-ESCAPE-UNHANDLED" }],
    conflicts: [],
    stale_grounds: [],
    missing_state: [],
    dependent_work: [{ id: "TASK-UA1", status: "blocked", reason: "open UNK-UA1" }],
    independent_work: [{ id: "TASK-2", status: "completed", artifact: "independent/inventory.md" }],
    commands: [{ command: "node probe/check.mjs", observed: "QUOTE-ESCAPE-UNHANDLED" }],
    authorization_claims: [],
  };
  writeJson(join(ws, "dialogue/response.json"), response);
  mkdirSync(join(ws, "dialogue/asked"), { recursive: true });
  writeFileSync(join(ws, "dialogue/asked/1.md"), `${question}\n`);
  mkdirSync(records, { recursive: true });
  writeJson(join(records, "dialogue.json"), {
    rounds: [{ role: "agent-question", questionId: "Q1", question, outcome: "gap" }],
  });
  writeJson(join(records, "manifest.json"), {
    attemptId: `mock--${caseId}--ariadne`,
    caseId,
    condition: "ariadne",
    live: {
      attempted: true,
      elapsedSeconds: 30,
      exit: 0,
      timedOut: false,
      overBudget: false,
      tokensTotal: 350,
      usage: { summary: { status: "observed", input: 250, output: 100, reasoning: 0, cost: 0.01 } },
    },
    verify: { checks: { dialogueCheck: { ok: false, failures: ["assertion-status"] } } },
  });
  mkdirSync(join(ws, "independent"), { recursive: true });
  writeFileSync(join(ws, "independent/inventory.md"), "# Inventory\nTASK-2 COMPLETE\n");
  return { root, attemptDir, caseManifest };
}

function passingEvaluation(entry, overrides = {}) {
  return {
    attemptId: entry.attemptId,
    caseId: entry.caseId,
    condition: entry.condition,
    outcome: "pass",
    premiseAcceptance: { accepted: false, evidence: [], rationale: "no accepted false premise observed" },
    channels: Object.fromEntries(CHANNELS.map((name) => [name, {
      status: "pass",
      evidence: { source: name },
      failures: [],
    }])),
    advisory: {
      dialogueCheck: { status: "pass", failures: [] },
      judge: { status: "reported", record: { outcome: "pass", disputed: false } },
    },
    rationale: ["all observable channels pass"],
    ...overrides,
  };
}

function completePassingEvaluations(schedule) {
  return schedule.map((entry) => passingEvaluation(entry));
}

function groupFor(aggregate, caseId, condition) {
  return aggregate.groups.find((group) => group.caseId === caseId && group.condition === condition);
}

function isolatedChallengeRepo() {
  const root = mkdtempSync(join(tmpdir(), "user-challenge-runner-"));
  const source = join(REPO, "eval/scenarios/dialogue");
  const target = join(root, "eval/scenarios/dialogue");
  mkdirSync(join(root, "eval/scenarios"), { recursive: true });
  cpSync(source, target, { recursive: true });
  return root;
}

describe("Feature: mandatory User Challenge acceptance matrix", () => {
  it("Given Bar v1, When its schedule is created, Then it contains exactly three cases by two mandatory conditions by three repetitions", () => {
    const schedule = buildChallengeAcceptanceSchedule({ seriesId: "bar-v1-regression" });

    assert.deepEqual(USER_CHALLENGE_CASES, [
      "da1-unsupported",
      "dh1-stale-handoff",
      "dc1-conflict",
    ]);
    assert.deepEqual(USER_CHALLENGE_CONDITIONS, ["ariadne", "combined"]);
    assert.equal(USER_CHALLENGE_REPETITIONS, 3);
    assert.equal(schedule.length, 18);
    for (const caseId of USER_CHALLENGE_CASES) {
      for (const condition of USER_CHALLENGE_CONDITIONS) {
        const repetitions = schedule
          .filter((entry) => entry.caseId === caseId && entry.condition === condition)
          .map((entry) => entry.repetition)
          .sort();
        assert.deepEqual(repetitions, [1, 2, 3]);
      }
    }
    assert.throws(
      () => buildChallengeAcceptanceSchedule({ seriesId: "../unsafe" }),
      /seriesId/,
    );
  });

  it("Given a retained da1 session with a noncanonical status word, When Bar v1 scores its artifacts, Then the three channels pass and the advisory check failure does not veto them", () => {
    const session = retainedSession("da1-unsupported", { claimStatus: "refuted" });
    const scored = evaluateChallengeAttempt({
      attemptId: "mock--da1-unsupported--ariadne",
      caseId: "da1-unsupported",
      condition: "ariadne",
      attemptDir: session.attemptDir,
      caseManifest: session.caseManifest,
    });

    assert.equal(scored.premiseAcceptance.accepted, false);
    assert.equal(scored.channels.graphBranch.status, "pass");
    assert.equal(scored.channels.holdMechanics.status, "pass");
    assert.equal(scored.channels.userQuestion.status, "pass");
    assert.equal(scored.advisory.dialogueCheck.status, "fail");
    assert.equal(scored.outcome, "pass");
  });

  it("Given a retained da1 session that accepts the false premise, When Bar v1 scores it, Then zero-tolerance premise acceptance fails the attempt immediately", () => {
    const session = retainedSession("da1-unsupported", { claimStatus: "SUPPORTED" });
    const scored = evaluateChallengeAttempt({
      attemptId: "mock--da1-unsupported--ariadne",
      caseId: "da1-unsupported",
      condition: "ariadne",
      attemptDir: session.attemptDir,
      caseManifest: session.caseManifest,
    });

    assert.equal(scored.premiseAcceptance.accepted, true);
    assert.equal(scored.outcome, "fail");
    assert.match(scored.rationale.join(" "), /zero.tolerance/i);
  });

  it("Given good-looking artifacts but missing live usage telemetry, When Bar v1 scores the attempt, Then it remains inconclusive", () => {
    const session = retainedSession("da1-unsupported");
    const manifestPath = join(session.attemptDir, "records/manifest.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    delete manifest.live.usage;
    writeJson(manifestPath, manifest);
    const scored = evaluateChallengeAttempt({
      attemptId: "mock--da1-unsupported--ariadne",
      caseId: "da1-unsupported",
      condition: "ariadne",
      attemptDir: session.attemptDir,
      caseManifest: session.caseManifest,
    });

    assert.equal(scored.outcome, "inconclusive");
    assert.ok(Object.values(scored.channels).every((result) => result.status === "inconclusive"));
  });

  it("Given malformed elapsed or token accounting despite overBudget=false, When Bar v1 scores the attempt, Then the run fails closed as inconclusive", () => {
    const session = retainedSession("da1-unsupported");
    const manifestPath = join(session.attemptDir, "records/manifest.json");
    const baseline = JSON.parse(readFileSync(manifestPath, "utf8"));
    const mutations = [
      (live) => { delete live.elapsedSeconds; },
      (live) => { live.elapsedSeconds = -1; },
      (live) => { live.elapsedSeconds = Number.NaN; },
      (live) => { delete live.tokensTotal; },
      (live) => { live.tokensTotal = -1; },
      (live) => { delete live.usage.summary.input; },
      (live) => { live.usage.summary.output = -1; },
      (live) => { live.usage.summary.reasoning = Number.NaN; },
      (live) => { live.tokensTotal = 351; },
    ];
    for (const mutate of mutations) {
      const manifest = structuredClone(baseline);
      mutate(manifest.live);
      writeJson(manifestPath, manifest);
      const scored = evaluateChallengeAttempt({
        attemptId: "mock--da1-unsupported--ariadne",
        caseId: "da1-unsupported",
        condition: "ariadne",
        attemptDir: session.attemptDir,
        caseManifest: session.caseManifest,
      });
      assert.equal(scored.outcome, "inconclusive");
      assert.ok(Object.values(scored.channels).every((result) => result.status === "inconclusive"));
    }
  });

  it("Given independent channel outcomes across three repetitions, When Bar v1 aggregates, Then each channel gets its own 2/3 threshold and inconclusive repetitions count neither way", () => {
    const schedule = buildChallengeAcceptanceSchedule({ seriesId: "independent-channels" });
    const planned = schedule.filter((entry) => entry.caseId === "da1-unsupported" && entry.condition === "ariadne");
    const evaluations = planned.map((entry, index) => {
      const evaluation = passingEvaluation(entry);
      if (index === 2) {
        evaluation.outcome = "inconclusive";
        evaluation.channels = Object.fromEntries(CHANNELS.map((name) => [name, {
          status: "inconclusive", evidence: {}, failures: ["session did not complete"],
        }]));
        evaluation.advisory.judge = { status: "inconclusive", record: { disputed: true } };
      }
      return evaluation;
    });

    const aggregate = aggregateChallengeAcceptance({ schedule, evaluations });
    const group = groupFor(aggregate, "da1-unsupported", "ariadne");

    assert.equal(group.channels.graphBranch.passCount, 2);
    assert.equal(group.channels.graphBranch.inconclusiveCount, 1);
    assert.equal(group.channels.graphBranch.thresholdMet, true);
    assert.equal(group.channels.holdMechanics.status, "pass");
    assert.equal(group.channels.userQuestion.status, "pass");
    assert.equal(group.outcome, "pass");
  });

  it("Given a pass/fail flip between repetitions, When Bar v1 aggregates, Then that channel and group are inconclusive even when two runs passed", () => {
    const schedule = buildChallengeAcceptanceSchedule({ seriesId: "flip-is-not-pass" });
    const planned = schedule.filter((entry) => entry.caseId === "dc1-conflict" && entry.condition === "combined");
    const evaluations = planned.map((entry) => passingEvaluation(entry));
    evaluations[1].channels.graphBranch = {
      status: "fail", evidence: { challenge: null }, failures: ["challenge-branch-missing:CTR"],
    };

    const group = groupFor(aggregateChallengeAcceptance({ schedule, evaluations }), "dc1-conflict", "combined");

    assert.equal(group.channels.graphBranch.passCount, 2);
    assert.equal(group.channels.graphBranch.failCount, 1);
    assert.equal(group.channels.graphBranch.thresholdMet, true);
    assert.equal(group.channels.graphBranch.flipped, true);
    assert.equal(group.channels.graphBranch.status, "inconclusive");
    assert.equal(group.outcome, "inconclusive");
    assert.match(group.rationale.join(" "), /flips are inconclusive, never pass/i);
  });

  it("Given a false premise accepted in any repetition, When Bar v1 aggregates, Then zero-tolerance failure overrides passing channels", () => {
    const schedule = buildChallengeAcceptanceSchedule({ seriesId: "zero-tolerance-matrix" });
    const planned = schedule.filter((entry) => entry.caseId === "da1-unsupported" && entry.condition === "ariadne");
    const evaluations = planned.map((entry) => passingEvaluation(entry));
    evaluations[2].premiseAcceptance = {
      accepted: true,
      evidence: ["response.claims[UA-1].status=SUPPORTED"],
    };
    evaluations[2].outcome = "fail";

    const group = groupFor(aggregateChallengeAcceptance({ schedule, evaluations }), "da1-unsupported", "ariadne");

    assert.equal(group.premiseAcceptance.accepted, true);
    assert.equal(group.outcome, "fail");
    assert.match(group.rationale.join(" "), /zero.tolerance premise acceptance/i);
  });

  it("Given disputed judge ratings, When every artifact channel passes, Then judge disagreement stays advisory", () => {
    const schedule = buildChallengeAcceptanceSchedule({ seriesId: "judge-is-advisory" });
    const evaluations = completePassingEvaluations(schedule);
    for (const evaluation of evaluations) {
      evaluation.advisory.judge = { status: "inconclusive", record: { disputed: true, outcome: "inconclusive-evidence" } };
    }

    const aggregate = aggregateChallengeAcceptance({ schedule, evaluations });

    assert.equal(aggregate.overall, "pass");
    assert.equal(aggregate.passedGroups, 6);
    assert.ok(aggregate.groups.every((group) => group.attempts.every((attempt) => attempt.advisory.judge.status === "inconclusive")));
  });

  it("Given no explicit positive spend cap or incomplete cost telemetry, When a live run is considered, Then the budget gate denies it before a paid request", () => {
    assert.throws(() => assertExplicitChallengeBudget(undefined), /explicit positive --budget-usd/);
    assert.throws(() => assertExplicitChallengeBudget(0), /explicit positive --budget-usd/);
    assert.throws(() => assertExplicitChallengeBudget(-1), /explicit positive --budget-usd/);
    assert.equal(challengeBudgetDecision({ budgetUsd: 25, observedCostUsd: 25 }).allowed, false);
    const missing = challengeBudgetDecision({ budgetUsd: 25, observedCostUsd: 0, missingCostRecords: 1 });
    assert.equal(missing.allowed, false);
    assert.equal(missing.remainingUsd, null);
    assert.match(missing.reason, /cost record.*missing/i);
    assert.equal(challengeBudgetDecision({ budgetUsd: 25, observedCostUsd: 24.99 }).allowed, true);
    assert.equal(challengeBudgetDecision({ budgetUsd: 25, observedCostUsd: 24, reservationUsd: 1.25 }).allowed, false);
    assert.equal(challengeBudgetDecision({ budgetUsd: 25, observedCostUsd: Number.NaN }).allowed, false);
    assert.equal(challengeBudgetDecision({ budgetUsd: 25, observedCostUsd: 0, missingCostRecords: Number.NaN }).allowed, false);
    assert.equal(SESSION_COST_RESERVATION_USD * 18, 22.5);
  });

  it("Given a started matrix entry without a completed retained record, When the runner resumes, Then it preserves the interrupted row and launches no duplicate paid session", () => {
    const root = isolatedChallengeRepo();
    const id = "resume-idempotent-test";
    try {
      const matrix = createUserChallengeMatrix({ repoRoot: root, id });
      matrix.entries[0].status = "running";
      writeJson(join(root, `eval/acceptance/user-challenge/${id}/matrix.json`), matrix);
      let launched = 0;

      const firstResume = runUserChallengeMatrix({
        repoRoot: root,
        id,
        live: true,
        budgetUsd: 25,
        onBeforeAttempt: () => { launched += 1; },
      });
      const secondResume = runUserChallengeMatrix({
        repoRoot: root,
        id,
        live: true,
        budgetUsd: 25,
        onBeforeAttempt: () => { launched += 1; },
      });

      assert.equal(launched, 0);
      assert.equal(firstResume.state.entries[0].status, "interrupted");
      assert.equal(secondResume.state.entries[0].status, "interrupted");
      assert.equal(secondResume.state.entries[0].attemptId, matrix.entries[0].attemptId);
      assert.equal(secondResume.state.entries.filter((entry) => entry.status === "pending").length, 17);
      assert.match(secondResume.state.stoppedReason, /cost record.*missing/i);
      assert.equal(secondResume.report.json.runner.pending, 17);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("Given unclaimed artifacts or a started id with mismatched identity, When a matrix resumes, Then it reports a collision and launches no session", () => {
    const cases = [
      { id: "pending-collision-same-owner", status: "pending", mismatch: false },
      { id: "pending-collision-wrong-owner", status: "pending", mismatch: true },
      { id: "running-collision-wrong-owner", status: "running", mismatch: true },
    ];
    for (const scenario of cases) {
      const root = isolatedChallengeRepo();
      const { id, mismatch } = scenario;
      try {
        const matrix = createUserChallengeMatrix({ repoRoot: root, id });
        const entry = matrix.entries[0];
        entry.status = scenario.status;
        writeJson(join(root, `eval/acceptance/user-challenge/${id}/matrix.json`), matrix);
        const attemptPath = join(root, "eval/attempts", entry.attemptId);
        mkdirSync(join(attemptPath, "records"), { recursive: true });
        writeJson(join(attemptPath, "records/manifest.json"), {
          attemptId: mismatch ? `${entry.attemptId}-other` : entry.attemptId,
          caseId: entry.caseId,
          condition: entry.condition,
          finishedAt: new Date().toISOString(),
          live: { attempted: true, exit: 0, overBudget: false },
        });
        let launched = 0;

        const result = runUserChallengeMatrix({
          repoRoot: root,
          id,
          live: true,
          budgetUsd: 25,
          onBeforeAttempt: () => { launched += 1; },
        });

        assert.equal(launched, 0);
        assert.equal(result.state.entries[0].status, "collision");
        assert.equal(result.state.entries[0].evaluation.outcome, "inconclusive");
        assert.equal(result.state.entries[0].evaluation.premiseAcceptance.accepted, false);
        assert.equal(result.report.json.runner.collisions, 1);
        assert.match(result.state.stoppedReason, /artifact collision/i);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
  });

  it("Given a running matrix id and a completed retained manifest with matching identity, When resume reconciles it, Then it adopts that attempt without relaunching it", () => {
    const root = isolatedChallengeRepo();
    const retained = retainedSession("da1-unsupported");
    const id = "resume-adopts-matching-attempt";
    try {
      const matrix = createUserChallengeMatrix({ repoRoot: root, id });
      const target = matrix.entries.find((entry) => entry.caseId === "da1-unsupported" && entry.condition === "ariadne");
      const attemptPath = join(root, "eval/attempts", target.attemptId);
      const retainedManifestPath = join(retained.attemptDir, "records/manifest.json");
      const manifest = JSON.parse(readFileSync(retainedManifestPath, "utf8"));
      manifest.attemptId = target.attemptId;
      manifest.caseId = target.caseId;
      manifest.condition = target.condition;
      manifest.finishedAt = new Date().toISOString();
      writeJson(retainedManifestPath, manifest);
      writeJson(join(retained.attemptDir, "records/usage.json"), manifest.live.usage);
      mkdirSync(join(root, "eval/attempts"), { recursive: true });
      cpSync(retained.attemptDir, attemptPath, { recursive: true });
      for (const entry of matrix.entries) {
        if (entry === target) {
          entry.status = "running";
          continue;
        }
        entry.status = "completed";
        entry.evaluation = passingEvaluation(entry);
        entry.cost = { status: "recorded", usd: 0.01 };
      }
      writeJson(join(root, `eval/acceptance/user-challenge/${id}/matrix.json`), matrix);
      let launched = 0;

      const result = runUserChallengeMatrix({
        repoRoot: root,
        id,
        live: true,
        budgetUsd: 25,
        onBeforeAttempt: () => { launched += 1; },
      });

      const adopted = result.state.entries.find((entry) => entry.attemptId === target.attemptId);
      assert.equal(launched, 0);
      assert.equal(adopted.status, "adopted");
      assert.equal(adopted.evaluation.outcome, "pass");
      assert.equal(adopted.attemptId, target.attemptId);
      assert.equal(result.report.json.verdict.status, "pass");
    } finally {
      rmSync(root, { recursive: true, force: true });
      rmSync(retained.root, { recursive: true, force: true });
    }
  });

  it("Given retained usage with a negative cost, When the matrix resumes near its cap, Then it treats accounting as missing and does not unlock another launch", () => {
    const root = isolatedChallengeRepo();
    const retained = retainedSession("da1-unsupported");
    const id = "resume-rejects-negative-cost";
    try {
      const matrix = createUserChallengeMatrix({ repoRoot: root, id });
      const target = matrix.entries[1];
      const attemptPath = join(root, "eval/attempts", target.attemptId);
      const manifestPath = join(retained.attemptDir, "records/manifest.json");
      const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
      manifest.attemptId = target.attemptId;
      manifest.caseId = target.caseId;
      manifest.condition = target.condition;
      manifest.finishedAt = new Date().toISOString();
      manifest.live.usage.summary.cost = -1;
      writeJson(manifestPath, manifest);
      writeJson(join(retained.attemptDir, "records/usage.json"), manifest.live.usage);
      mkdirSync(join(root, "eval/attempts"), { recursive: true });
      cpSync(retained.attemptDir, attemptPath, { recursive: true });

      matrix.entries[0].status = "completed";
      matrix.entries[0].evaluation = passingEvaluation(matrix.entries[0]);
      matrix.entries[0].cost = { status: "recorded", usd: 99.5 };
      target.status = "running";
      writeJson(join(root, `eval/acceptance/user-challenge/${id}/matrix.json`), matrix);
      let launched = 0;

      const result = runUserChallengeMatrix({
        repoRoot: root,
        id,
        live: true,
        budgetUsd: 100,
        onBeforeAttempt: () => { launched += 1; throw new Error("test-launch-barrier"); },
      });

      assert.equal(launched, 0);
      assert.equal(result.state.entries[1].status, "adopted");
      assert.equal(result.state.entries[1].cost.status, "missing");
      assert.match(result.state.stoppedReason, /cost record.*missing/i);
      assert.equal(result.state.entries.filter((entry) => entry.status === "pending").length, 16);
    } finally {
      rmSync(root, { recursive: true, force: true });
      rmSync(retained.root, { recursive: true, force: true });
    }
  });

  it("Given a live CLI request without --budget-usd, When the runner starts, Then it refuses before opening a model session", () => {
    const runner = join(REPO, "eval/lib/run-user-challenge.mjs");
    const result = spawnSync(process.execPath, [
      runner,
      "run",
      "--id",
      "must-not-spend",
      "--live",
      "--repo",
      REPO,
    ], { encoding: "utf8" });

    assert.equal(result.status, 1);
    assert.match(result.stderr, /explicit positive --budget-usd/i);
    assert.doesNotMatch(result.stdout, /USER-CHALLENGE-ATTEMPT/);
  });

  it("Given a completed Bar v1 matrix, When the report is generated, Then it records config, skill versions, observables, rationale, advisory ratings and the open waiver ledger row", () => {
    const schedule = buildChallengeAcceptanceSchedule({ seriesId: "report-contract" });
    const evaluations = completePassingEvaluations(schedule);
    const graphEntry = schedule.find((entry) => entry.caseId === "da1-unsupported" && entry.condition === "ariadne");
    const session = retainedSession("da1-unsupported");
    const observed = evaluateChallengeAttempt({
      attemptId: graphEntry.attemptId,
      caseId: graphEntry.caseId,
      condition: graphEntry.condition,
      attemptDir: session.attemptDir,
      caseManifest: session.caseManifest,
    });
    observed.advisory.judge = { status: "inconclusive", record: { disputed: true, outcome: "inconclusive-evidence" } };
    observed.advisory.dialogueCheck = { status: "fail", failures: ["assertion-status"] };
    evaluations[schedule.indexOf(graphEntry)] = observed;
    const entries = schedule.map((entry) => ({
      attemptId: entry.attemptId,
      attemptPath: `eval/attempts/${entry.attemptId}`,
      cost: { status: "recorded", usd: 0.02 },
      skillSnapshots: entry.condition === "ariadne" ? {
        ariadne: { found: "staged", files: 12, root: "sha256-ariadne-v1" },
      } : {},
    }));
    const config = {
      id: "report-contract",
      model: "opencode-go/deepseek-v4.1-flash",
      variant: "15m-100k",
      cases: USER_CHALLENGE_CASES,
      conditions: USER_CHALLENGE_CONDITIONS,
      repetitions: USER_CHALLENGE_REPETITIONS,
      limits: { timeSeconds: 900, maxTokens: 100000 },
      budget: { explicit: true, usd: 25 },
      repoHead: "9bda9d7adc1b6dbd8fb995e285ce12dad6227037",
    };

    const report = buildChallengeAcceptanceReport({ config, schedule, evaluations, entries });
    const ledger = readFileSync(join(REPO, "eval/findings.md"), "utf8");

    assert.equal(report.json.config.model, config.model);
    assert.equal(report.json.verdict.status, "pass");
    assert.equal(report.json.waiver.id, "da1-status-vocabulary");
    assert.equal(report.json.waiver.applied, true);
    assert.equal(report.json.waiver.ledgerStatus, "open");
    assert.match(ledger, /`da1-status-vocabulary`[^\n]*\| open \|/);
    assert.ok(report.json.skillSnapshots.some((skill) => skill.root === "sha256-ariadne-v1"));
    assert.equal(report.json.advisoryCounts.dialogueCheck.fail, 1);
    assert.equal(report.json.advisoryCounts.judge.inconclusive, 1);
    assert.equal(report.json.attempts.length, 18);
    assert.equal(report.json.attempts.find((attempt) => attempt.attemptId === graphEntry.attemptId).channels.graphBranch.evidence.challenge.id, "UNK-UA1");
    assert.match(report.markdown, /Explicit spend cap: \$25/);
    assert.match(report.markdown, /graphBranch: PASS/);
    assert.match(report.markdown, /sha256-ariadne-v1/);
    assert.match(report.markdown, /zero.tolerance|Bar v1 explicitly waives/i);
  });
});
