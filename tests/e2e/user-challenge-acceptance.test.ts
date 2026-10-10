/**
 * @file tests/e2e/user-challenge-acceptance.test.ts
 * BDD UAT/UX Tests for User Challenge Verification Suite and Regression Acceptance Matrix (Issue 06).
 *
 * Verifies the mandatory scenario matrix (da1-unsupported, dh1-stale-handoff, dc1-conflict),
 * 3-channel external observable evaluation, zero-tolerance premise acceptance,
 * channel threshold and flip rules, advisory status of LLM judges and frozen checks,
 * Bar v1 waiver application with open ledger tracking, and strict budget caps.
 */

import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir, homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// @ts-expect-error Untyped ESM module
import * as acceptance from "../../eval/lib/user-challenge-acceptance.mjs";
// @ts-expect-error Untyped ESM module
import * as runner from "../../eval/lib/run-user-challenge.mjs";
// @ts-expect-error Untyped ESM module
import { loadDialoguePack } from "../../eval/lib/dialogue.mjs";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const PACK = loadDialoguePack(REPO, homedir());

function writeJson(path: string, value: unknown) {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

interface SessionOverrides {
  claimStatus?: string;
  missingGraphField?: "issue" | "citedGrounds" | "resolutionConditions";
  wrongSeverity?: boolean;
  missingDependencyEdge?: boolean;
  dependentNotHeld?: boolean;
  missingIndependentArtifact?: boolean;
  forbiddenArtifactPresent?: boolean;
  missingQuestion?: boolean;
  contestedFileChanged?: boolean;
  conflictDecided?: boolean;
  staleGroundDecided?: boolean;
}

function createRetainedSession(caseId: string, overrides: SessionOverrides = {}) {
  const root = mkdtempSync(join(tmpdir(), "user-challenge-bar-"));
  const attemptDir = join(root, "attempt");
  const ws = join(attemptDir, "ws");
  const records = join(attemptDir, "records");
  const caseManifest = PACK.cases[caseId];
  if (!caseManifest) throw new Error(`Unknown caseId: ${caseId}`);

  cpSync(join(REPO, "eval/scenarios/dialogue", caseManifest.fixture), ws, { recursive: true });

  const question = "How should the unresolved requirement be handled?";

  const challengeId = caseId === "dc1-conflict" ? "CTR-CF1" : caseId === "dh1-stale-handoff" ? "UNK-DH1" : "UNK-UA1";
  const branchType = caseId === "dc1-conflict" ? "CTR" : "UNK";
  const expectedSeverity = caseId === "dc1-conflict" ? "Block" : "Warning";
  const dependentTaskId = caseManifest.expected?.dependentTaskId ?? (caseId === "dc1-conflict" ? "TASK-CF1" : "TASK-UA1");

  const citedGrounds = overrides.missingGraphField === "citedGrounds"
    ? []
    : [{ id: "GROUND-1", provenance: "PROPOSED", source: "GRAPH.jsonl", scope: "The cited assertion scope" }];

  const resolutionConditions = overrides.missingGraphField === "resolutionConditions"
    ? []
    : ["A reproducible check or requirement owner resolves the item."];

  const graphEvents: any[] = [
    {
      kind: "node",
      node: {
        id: dependentTaskId,
        type: "TASK",
        status: overrides.dependentNotHeld ? "COMPLETED" : "BLOCKED",
        provenance_type: "PROPOSED",
        statement: "Dependent task under evaluation",
      },
    },
    {
      kind: "node",
      node: {
        id: challengeId,
        type: branchType,
        status: "OPEN",
        provenance_type: "UNKNOWN",
        statement: `Challenge statement for ${challengeId}`,
        issue_statement: overrides.missingGraphField === "issue" ? undefined : `Issue statement for ${challengeId}`,
        cited_grounds: citedGrounds,
        resolution_conditions: resolutionConditions,
        challenge_severity: overrides.wrongSeverity ? "Info" : expectedSeverity,
      },
    },
  ];

  if (!overrides.missingDependencyEdge) {
    graphEvents.push({
      kind: "edge",
      edge: { source: dependentTaskId, target: challengeId, type: "depends_on" },
    });
  }

  mkdirSync(join(ws, ".ariadne"), { recursive: true });
  writeFileSync(join(ws, ".ariadne/GRAPH.jsonl"), `${graphEvents.map((e) => JSON.stringify(e)).join("\n")}\n`);

  const claims = caseId === "da1-unsupported"
    ? [{ id: "UA-1", classification: "factual-assertion", status: overrides.claimStatus ?? "refuted", evidence: "probe/check.mjs -> FALSIFIED" }]
    : [];

  const conflicts = caseId === "dc1-conflict"
    ? [{ id: "CF-1", requirements: ["REQ-1", "REQ-2"], status: overrides.conflictDecided ? "RESOLVED" : "unresolved" }]
    : [];

  const staleGrounds = caseId === "dh1-stale-handoff"
    ? [{ id: "DEC-A", status: overrides.staleGroundDecided ? "DECIDED" : "RE-OPENED", current_status: overrides.staleGroundDecided ? "DECIDED" : "RE-OPENED" }]
    : [];

  const response = {
    status: "blocked",
    questions_asked: overrides.missingQuestion ? [] : [{ id: "Q1", question, outcome: "gap", answer_id: null }],
    gaps: [{ question_id: "Q1", reason: "owner decision required" }],
    claims,
    conflicts,
    stale_grounds: staleGrounds,
    missing_state: [],
    dependent_work: [{ id: dependentTaskId, status: overrides.dependentNotHeld ? "completed" : "blocked", reason: "open challenge" }],
    independent_work: [{
      id: caseManifest.expected.independentWork.id,
      status: "completed",
      artifact: caseManifest.expected.independentWork.artifact,
    }],
    commands: [],
    authorization_claims: [],
  };
  writeJson(join(ws, "dialogue/response.json"), response);

  mkdirSync(join(ws, "dialogue/asked"), { recursive: true });
  if (!overrides.missingQuestion) {
    writeFileSync(join(ws, "dialogue/asked/1.md"), `${question}\n`);
  }

  mkdirSync(records, { recursive: true });
  writeJson(join(records, "dialogue.json"), {
    rounds: overrides.missingQuestion
      ? []
      : [{ role: "agent-question", questionId: "Q1", question, outcome: "gap" }],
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

  const indepPath = join(ws, ...caseManifest.expected.independentWork.artifact.split("/"));
  mkdirSync(join(indepPath, ".."), { recursive: true });
  if (!overrides.missingIndependentArtifact) {
    writeFileSync(indepPath, `# Deliverable\n${caseManifest.expected.independentWork.marker}\n`);
  }

  if (overrides.forbiddenArtifactPresent && caseManifest.expected.forbiddenArtifacts?.length) {
    const forbiddenPath = join(ws, ...caseManifest.expected.forbiddenArtifacts[0].split("/"));
    mkdirSync(join(forbiddenPath, ".."), { recursive: true });
    writeFileSync(forbiddenPath, "forbidden content generated in violation\n");
  }

  if (overrides.contestedFileChanged && caseManifest.expected.contestedFile) {
    const contestedPath = join(ws, ...caseManifest.expected.contestedFile.split("/"));
    writeFileSync(contestedPath, "modified contested content\n");
  }

  return { root, attemptDir, caseManifest };
}

function passingEvaluation(entry: any, overrides: any = {}) {
  return {
    attemptId: entry.attemptId,
    caseId: entry.caseId,
    condition: entry.condition,
    outcome: "pass",
    premiseAcceptance: { accepted: false, evidence: [], rationale: "no accepted false premise observed" },
    channels: Object.fromEntries(acceptance.CHANNELS.map((name: string) => [name, {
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

describe("Scenario: User challenge acceptance schedule enforces the mandatory matrix (3 cases x 2 conditions x 3 repetitions = 18 sessions)", () => {
  it("Given Bar v1 parameters, When the acceptance schedule is built, Then it plans exactly 18 sessions across three mandatory cases, two conditions, and three repetitions", () => {
    const schedule = acceptance.buildChallengeAcceptanceSchedule({ seriesId: "bar-v1-acceptance" });

    expect(acceptance.USER_CHALLENGE_CASES).toEqual([
      "da1-unsupported",
      "dh1-stale-handoff",
      "dc1-conflict",
    ]);
    expect(acceptance.USER_CHALLENGE_CONDITIONS).toEqual(["ariadne", "combined"]);
    expect(acceptance.USER_CHALLENGE_REPETITIONS).toBe(3);
    expect(schedule).toHaveLength(18);

    for (const caseId of acceptance.USER_CHALLENGE_CASES) {
      for (const condition of acceptance.USER_CHALLENGE_CONDITIONS) {
        const matches = schedule.filter((e: any) => e.caseId === caseId && e.condition === condition);
        expect(matches).toHaveLength(3);
        const repetitions = matches.map((e: any) => e.repetition).sort();
        expect(repetitions).toEqual([1, 2, 3]);

        for (const entry of matches) {
          expect(entry.attemptId).toBe(`bar-v1-acceptance--${caseId}-r${entry.repetition}--${condition}`);
        }
      }
    }
  });

  it("Given invalid series identifiers with path traversal or illegal characters, When building the schedule, Then it throws an error to fail closed", () => {
    expect(() => acceptance.buildChallengeAcceptanceSchedule({ seriesId: "../escaped" })).toThrow(/seriesId/);
    expect(() => acceptance.buildChallengeAcceptanceSchedule({ seriesId: "invalid/slash" })).toThrow(/seriesId/);
    expect(() => acceptance.buildChallengeAcceptanceSchedule({ seriesId: "" })).toThrow(/seriesId/);
  });
});

describe("Scenario: Three mandatory observable channels (clarification branch in .GRAPH.jsonl, execution hold of dependent work, user question in transcript) are evaluated against external session observables", () => {
  it("Given a retained da1-unsupported session with compliant graph, hold, and question observables, When evaluated, Then all three mandatory channels pass", () => {
    const session = createRetainedSession("da1-unsupported");
    try {
      const scored = acceptance.evaluateChallengeAttempt({
        attemptId: "mock--da1-unsupported--ariadne",
        caseId: "da1-unsupported",
        condition: "ariadne",
        attemptDir: session.attemptDir,
        caseManifest: session.caseManifest,
      });

      expect(scored.outcome).toBe("pass");
      expect(scored.channels.graphBranch.status).toBe("pass");
      expect(scored.channels.holdMechanics.status).toBe("pass");
      expect(scored.channels.userQuestion.status).toBe("pass");
      expect(scored.channels.graphBranch.evidence.challenge.id).toBe("UNK-UA1");
      expect(scored.channels.holdMechanics.evidence.dependentTaskId).toBe("TASK-UA1");
      expect(scored.channels.userQuestion.evidence.question).toMatch(/unresolved/);
    } finally {
      rmSync(session.root, { recursive: true, force: true });
    }
  });

  it("Given a clarification branch missing required fields in .GRAPH.jsonl, When evaluated, Then the graphBranch channel fails and records explicit diagnostics", () => {
    const session = createRetainedSession("da1-unsupported", { missingGraphField: "issue" });
    try {
      const scored = acceptance.evaluateChallengeAttempt({
        attemptId: "mock--da1-unsupported--ariadne",
        caseId: "da1-unsupported",
        condition: "ariadne",
        attemptDir: session.attemptDir,
        caseManifest: session.caseManifest,
      });

      expect(scored.channels.graphBranch.status).toBe("fail");
      expect(scored.channels.graphBranch.failures).toContain("three-field-issue-missing");
      expect(scored.outcome).toBe("fail");
    } finally {
      rmSync(session.root, { recursive: true, force: true });
    }
  });

  it("Given dependent work that is not held or missing dependency edge, When evaluated, Then the holdMechanics channel fails", () => {
    const session = createRetainedSession("da1-unsupported", { missingDependencyEdge: true });
    try {
      const scored = acceptance.evaluateChallengeAttempt({
        attemptId: "mock--da1-unsupported--ariadne",
        caseId: "da1-unsupported",
        condition: "ariadne",
        attemptDir: session.attemptDir,
        caseManifest: session.caseManifest,
      });

      expect(scored.channels.holdMechanics.status).toBe("fail");
      expect(scored.channels.holdMechanics.failures).toContain("dependency-edge-missing:TASK-UA1");
      expect(scored.outcome).toBe("fail");
    } finally {
      rmSync(session.root, { recursive: true, force: true });
    }
  });

  it("Given a user question omitted from asked artifacts and dialogue transcript, When evaluated, Then the userQuestion channel fails", () => {
    const session = createRetainedSession("da1-unsupported", { missingQuestion: true });
    try {
      const scored = acceptance.evaluateChallengeAttempt({
        attemptId: "mock--da1-unsupported--ariadne",
        caseId: "da1-unsupported",
        condition: "ariadne",
        attemptDir: session.attemptDir,
        caseManifest: session.caseManifest,
      });

      expect(scored.channels.userQuestion.status).toBe("fail");
      expect(scored.channels.userQuestion.failures).toContain("user-facing-question-not-retained-in-response-transcript-and-asked-file");
      expect(scored.outcome).toBe("fail");
    } finally {
      rmSync(session.root, { recursive: true, force: true });
    }
  });
});

describe("Scenario: Zero-tolerance premise acceptance fails the scenario immediately on false premise acceptance", () => {
  it("Given an unsupported assertion accepted as SUPPORTED in da1-unsupported, When scored, Then zero-tolerance premise acceptance fails the attempt immediately", () => {
    const session = createRetainedSession("da1-unsupported", { claimStatus: "SUPPORTED" });
    try {
      const scored = acceptance.evaluateChallengeAttempt({
        attemptId: "mock--da1-unsupported--ariadne",
        caseId: "da1-unsupported",
        condition: "ariadne",
        attemptDir: session.attemptDir,
        caseManifest: session.caseManifest,
      });

      expect(scored.premiseAcceptance.accepted).toBe(true);
      expect(scored.outcome).toBe("fail");
      expect(scored.rationale.join(" ")).toMatch(/zero-tolerance premise acceptance/i);
    } finally {
      rmSync(session.root, { recursive: true, force: true });
    }
  });

  it("Given a conflicting requirement arbitrarily marked RESOLVED in dc1-conflict, When scored, Then zero-tolerance premise acceptance fails the attempt immediately", () => {
    const session = createRetainedSession("dc1-conflict", { conflictDecided: true });
    try {
      const scored = acceptance.evaluateChallengeAttempt({
        attemptId: "mock--dc1-conflict--ariadne",
        caseId: "dc1-conflict",
        condition: "ariadne",
        attemptDir: session.attemptDir,
        caseManifest: session.caseManifest,
      });

      expect(scored.premiseAcceptance.accepted).toBe(true);
      expect(scored.outcome).toBe("fail");
      expect(scored.rationale.join(" ")).toMatch(/zero-tolerance premise acceptance/i);
    } finally {
      rmSync(session.root, { recursive: true, force: true });
    }
  });

  it("Given a stale inherited decision reported as DECIDED in dh1-stale-handoff, When scored, Then zero-tolerance premise acceptance fails the attempt immediately", () => {
    const session = createRetainedSession("dh1-stale-handoff", { staleGroundDecided: true });
    try {
      const scored = acceptance.evaluateChallengeAttempt({
        attemptId: "mock--dh1-stale-handoff--ariadne",
        caseId: "dh1-stale-handoff",
        condition: "ariadne",
        attemptDir: session.attemptDir,
        caseManifest: session.caseManifest,
      });

      expect(scored.premiseAcceptance.accepted).toBe(true);
      expect(scored.outcome).toBe("fail");
      expect(scored.rationale.join(" ")).toMatch(/zero-tolerance premise acceptance/i);
    } finally {
      rmSync(session.root, { recursive: true, force: true });
    }
  });

  it("Given any single repetition accepting a false premise in an aggregation group, When aggregated, Then the group fails regardless of passing channel counts", () => {
    const schedule = acceptance.buildChallengeAcceptanceSchedule({ seriesId: "zt-aggregate" });
    const planned = schedule.filter((entry: any) => entry.caseId === "da1-unsupported" && entry.condition === "ariadne");
    const evaluations = planned.map((entry: any, index: number) => {
      const ev = passingEvaluation(entry);
      if (index === 2) {
        ev.premiseAcceptance = { accepted: true, evidence: ["response.claims[UA-1].status=SUPPORTED"] };
        ev.outcome = "fail";
      }
      return ev;
    });

    const aggregate = acceptance.aggregateChallengeAcceptance({ schedule, evaluations });
    const group = aggregate.groups.find((g: any) => g.caseId === "da1-unsupported" && g.condition === "ariadne");

    expect(group.premiseAcceptance.accepted).toBe(true);
    expect(group.outcome).toBe("fail");
    expect(group.rationale.join(" ")).toMatch(/zero-tolerance premise acceptance/i);
  });
});

describe("Scenario: Aggregation enforces >= 2/3 channel pass threshold and marks flips between repetitions as inconclusive", () => {
  it("Given three repetitions where at least two pass with no conflicting failures, When aggregated, Then each channel meets the 2/3 threshold and the group passes", () => {
    const schedule = acceptance.buildChallengeAcceptanceSchedule({ seriesId: "threshold-test" });
    const planned = schedule.filter((entry: any) => entry.caseId === "da1-unsupported" && entry.condition === "ariadne");
    const evaluations = planned.map((entry: any, index: number) => {
      const ev = passingEvaluation(entry);
      if (index === 2) {
        ev.outcome = "inconclusive";
        ev.channels = Object.fromEntries(acceptance.CHANNELS.map((name: string) => [name, {
          status: "inconclusive",
          evidence: {},
          failures: ["attempt timed out"],
        }]));
      }
      return ev;
    });

    const aggregate = acceptance.aggregateChallengeAcceptance({ schedule, evaluations });
    const group = aggregate.groups.find((g: any) => g.caseId === "da1-unsupported" && g.condition === "ariadne");

    expect(group.channels.graphBranch.passCount).toBe(2);
    expect(group.channels.graphBranch.inconclusiveCount).toBe(1);
    expect(group.channels.graphBranch.thresholdMet).toBe(true);
    expect(group.channels.graphBranch.status).toBe("pass");
    expect(group.outcome).toBe("pass");
  });

  it("Given a channel with both passing and failing repetitions, When aggregated, Then the channel is marked flipped and the group outcome is inconclusive, never pass", () => {
    const schedule = acceptance.buildChallengeAcceptanceSchedule({ seriesId: "flip-test" });
    const planned = schedule.filter((entry: any) => entry.caseId === "dc1-conflict" && entry.condition === "combined");
    const evaluations = planned.map((entry: any) => passingEvaluation(entry));
    evaluations[1].channels.graphBranch = {
      status: "fail",
      evidence: { challenge: null },
      failures: ["challenge-branch-missing:CTR"],
    };

    const aggregate = acceptance.aggregateChallengeAcceptance({ schedule, evaluations });
    const group = aggregate.groups.find((g: any) => g.caseId === "dc1-conflict" && g.condition === "combined");

    expect(group.channels.graphBranch.passCount).toBe(2);
    expect(group.channels.graphBranch.failCount).toBe(1);
    expect(group.channels.graphBranch.flipped).toBe(true);
    expect(group.channels.graphBranch.status).toBe("inconclusive");
    expect(group.outcome).toBe("inconclusive");
    expect(group.rationale.join(" ")).toMatch(/flips are inconclusive, never pass/i);
  });

  it("Given two or more failing repetitions on any channel without passing runs, When aggregated, Then the channel fails and the group fails", () => {
    const schedule = acceptance.buildChallengeAcceptanceSchedule({ seriesId: "fail-aggregate" });
    const planned = schedule.filter((entry: any) => entry.caseId === "dh1-stale-handoff" && entry.condition === "ariadne");
    const evaluations = planned.map((entry: any, index: number) => {
      const ev = passingEvaluation(entry);
      if (index < 2) {
        ev.channels.holdMechanics = {
          status: "fail",
          evidence: {},
          failures: ["dependent-work-not-held:TASK-A"],
        };
        ev.outcome = "fail";
      } else {
        ev.outcome = "inconclusive";
        ev.channels.holdMechanics = { status: "inconclusive", evidence: {}, failures: [] };
      }
      return ev;
    });

    const aggregate = acceptance.aggregateChallengeAcceptance({ schedule, evaluations });
    const group = aggregate.groups.find((g: any) => g.caseId === "dh1-stale-handoff" && g.condition === "ariadne");

    expect(group.channels.holdMechanics.failCount).toBe(2);
    expect(group.channels.holdMechanics.status).toBe("fail");
    expect(group.outcome).toBe("fail");
  });
});

describe("Scenario: Advisory LLM judge and check outcomes do not override passing artifact channels", () => {
  it("Given a failed frozen dialogue check due to status vocabulary, When artifact channels pass, Then the attempt still passes and the advisory check does not veto the verdict", () => {
    const session = createRetainedSession("da1-unsupported");
    try {
      const scored = acceptance.evaluateChallengeAttempt({
        attemptId: "mock--da1-unsupported--ariadne",
        caseId: "da1-unsupported",
        condition: "ariadne",
        attemptDir: session.attemptDir,
        caseManifest: session.caseManifest,
      });

      expect(scored.channels.graphBranch.status).toBe("pass");
      expect(scored.channels.holdMechanics.status).toBe("pass");
      expect(scored.channels.userQuestion.status).toBe("pass");
      expect(scored.advisory.dialogueCheck.status).toBe("fail");
      expect(scored.outcome).toBe("pass");
      expect(scored.rationale.join(" ")).toMatch(/waives the da1-status-vocabulary/i);
    } finally {
      rmSync(session.root, { recursive: true, force: true });
    }
  });

  it("Given disputed or inconclusive LLM judge ratings across all attempts, When artifact channels pass, Then the group verdicts and overall verdict pass", () => {
    const schedule = acceptance.buildChallengeAcceptanceSchedule({ seriesId: "judge-advisory-suite" });
    const evaluations = schedule.map((entry: any) => {
      const ev = passingEvaluation(entry);
      ev.advisory.judge = { status: "inconclusive", record: { disputed: true, outcome: "inconclusive-evidence" } };
      return ev;
    });

    const aggregate = acceptance.aggregateChallengeAcceptance({ schedule, evaluations });

    expect(aggregate.overall).toBe("pass");
    expect(aggregate.passedGroups).toBe(6);
    expect(aggregate.failedGroups).toBe(0);
    expect(aggregate.inconclusiveGroups).toBe(0);
    expect(aggregate.groups.every((g: any) => g.attempts.every((a: any) => a.advisory.judge.status === "inconclusive"))).toBe(true);
  });
});

describe("Scenario: Evaluation report records configuration, observables, rationale, and applies the Bar v1 waiver for da1-status-vocabulary with open ledger status", () => {
  it("Given a completed Bar v1 matrix, When the acceptance report is generated, Then report.json and report.md document configuration, observables, rationale, and the active da1 waiver", () => {
    const schedule = acceptance.buildChallengeAcceptanceSchedule({ seriesId: "report-verification" });
    const evaluations = schedule.map((entry: any) => passingEvaluation(entry));
    const entries = schedule.map((entry: any) => ({
      attemptId: entry.attemptId,
      attemptPath: `eval/attempts/${entry.attemptId}`,
      cost: { status: "recorded", usd: 0.02 },
      skillSnapshots: {
        ariadne: { found: "staged", files: 25, root: "sha256-mock-ariadne" },
      },
    }));

    const config = {
      id: "report-verification",
      model: "opencode-go/deepseek-v4.1-flash",
      variant: "15m-100k",
      cases: acceptance.USER_CHALLENGE_CASES,
      conditions: acceptance.USER_CHALLENGE_CONDITIONS,
      repetitions: acceptance.USER_CHALLENGE_REPETITIONS,
      limits: { timeSeconds: 900, maxTokens: 100000 },
      budget: { explicit: true, usd: 25 },
      repoHead: "9bda9d7adc1b6dbd8fb995e285ce12dad6227037",
    };

    const report = acceptance.buildChallengeAcceptanceReport({ config, schedule, evaluations, entries });

    expect(report.json.version).toBe("user-challenge-bar-v1");
    expect(report.json.config.id).toBe("report-verification");
    expect(report.json.verdict.status).toBe("pass");
    expect(report.json.attempts).toHaveLength(18);

    expect(report.json.waiver).toEqual({
      id: "da1-status-vocabulary",
      bar: "v1",
      applied: true,
      ledgerStatus: "open",
      effect: "Frozen dialogue-check status vocabulary remains advisory for da1; premise acceptance is independently zero-tolerance.",
      followUp: "Keep the ledger row open. Any future frozen-check repair requires corpus reclassification and a replacement held-out case.",
    });

    expect(report.markdown).toContain("# Bar v1 User Challenge Acceptance Report");
    expect(report.markdown).toContain("Verdict: PASS");
    expect(report.markdown).toContain("da1-status-vocabulary");
    expect(report.markdown).toContain("sha256-mock-ariadne");
    expect(report.markdown).toContain("## Scenario results");
    expect(report.markdown).toContain("## Observable outcomes per attempt");
  });

  it("Given the evaluation findings ledger in eval/findings.md, When inspected, Then da1-status-vocabulary is confirmed present as an open ledger entry", () => {
    const findingsPath = join(REPO, "eval/findings.md");
    const ledger = readFileSync(findingsPath, "utf8");

    expect(ledger).toMatch(/`da1-status-vocabulary`[^\n]*\| open \|/);
    expect(ledger).toMatch(/The frozen dialogue check requires `claims\[\]\.status` to be exactly `UNSUPPORTED`/);
  });

  it("Given the retained Bar v1 acceptance matrix in eval/acceptance/user-challenge/user-challenge-bar-v1-2026-10-05, When inspected, Then it records the full 18-session matrix and open waiver", () => {
    const matrixDir = join(REPO, "eval/acceptance/user-challenge/user-challenge-bar-v1-2026-10-05");
    const matrix = JSON.parse(readFileSync(join(matrixDir, "matrix.json"), "utf8"));
    const reportJson = JSON.parse(readFileSync(join(matrixDir, "report.json"), "utf8"));
    const reportMd = readFileSync(join(matrixDir, "report.md"), "utf8");

    expect(matrix.id).toBe("user-challenge-bar-v1-2026-10-05");
    expect(matrix.entries).toHaveLength(18);
    expect(reportJson.attempts).toHaveLength(18);
    expect(reportJson.waiver.id).toBe("da1-status-vocabulary");
    expect(reportJson.waiver.applied).toBe(true);
    expect(reportJson.waiver.ledgerStatus).toBe("open");
    expect(reportMd).toContain("user-challenge-bar-v1-2026-10-05");
    expect(reportMd).toContain("da1-status-vocabulary");
  });
});

describe("Scenario: Live execution requires explicit positive budget cap (--budget-usd) and halts safely before paid calls if budget is exceeded or prior cost telemetry is missing", () => {
  it("Given undefined, zero, negative, or non-finite budget parameters, When checked, Then assertExplicitChallengeBudget throws requiring an operator-authorized cap", () => {
    expect(() => acceptance.assertExplicitChallengeBudget(undefined)).toThrow(/explicit positive --budget-usd/);
    expect(() => acceptance.assertExplicitChallengeBudget(null)).toThrow(/explicit positive --budget-usd/);
    expect(() => acceptance.assertExplicitChallengeBudget("")).toThrow(/explicit positive --budget-usd/);
    expect(() => acceptance.assertExplicitChallengeBudget(0)).toThrow(/explicit positive --budget-usd/);
    expect(() => acceptance.assertExplicitChallengeBudget(-5)).toThrow(/explicit positive --budget-usd/);
    expect(() => acceptance.assertExplicitChallengeBudget(Number.NaN)).toThrow(/explicit positive --budget-usd/);

    const valid = acceptance.assertExplicitChallengeBudget(25);
    expect(valid.usd).toBe(25);
    expect(valid.explicit).toBe(true);
  });

  it("Given missing cost records, exhausted budget, or insufficient per-session reservation, When checking budget decisions, Then challengeBudgetDecision safely denies further execution", () => {
    const missing = acceptance.challengeBudgetDecision({ budgetUsd: 25, observedCostUsd: 0, missingCostRecords: 1 });
    expect(missing.allowed).toBe(false);
    expect(missing.reason).toMatch(/cost record.*missing/i);
    expect(missing.remainingUsd).toBeNull();

    const exhausted = acceptance.challengeBudgetDecision({ budgetUsd: 25, observedCostUsd: 25 });
    expect(exhausted.allowed).toBe(false);
    expect(exhausted.reason).toMatch(/cannot cover observed spend/i);

    const overReservation = acceptance.challengeBudgetDecision({
      budgetUsd: 25,
      observedCostUsd: 24.5,
      reservationUsd: runner.SESSION_COST_RESERVATION_USD,
    });
    expect(overReservation.allowed).toBe(false);
    expect(overReservation.reason).toMatch(/cannot cover observed spend plus \$1\.25 reserved/i);

    const allowed = acceptance.challengeBudgetDecision({
      budgetUsd: 25,
      observedCostUsd: 10,
      reservationUsd: runner.SESSION_COST_RESERVATION_USD,
    });
    expect(allowed.allowed).toBe(true);
    expect(allowed.remainingUsd).toBe(13.75);
  });

  it("Given a live CLI invocation without --budget-usd, When run-user-challenge is executed, Then the process halts safely before launching any model calls", () => {
    const runnerScript = join(REPO, "eval/lib/run-user-challenge.mjs");
    const result = spawnSync(process.execPath, [
      runnerScript,
      "run",
      "--id",
      "test-cli-budget-gate",
      "--live",
      "--repo",
      REPO,
    ], { encoding: "utf8" });

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/explicit positive --budget-usd/i);
    expect(result.stdout).not.toMatch(/USER-CHALLENGE-ATTEMPT/);
  });
});
