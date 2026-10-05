import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  applyEvents,
  GraphEventSchema,
  type MaterializedGraph,
} from "../../src/graph/domain.js";
import { deriveHeldTaskChallenges } from "./user-challenge-test-support.js";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fixtureRoot = resolve(
  repositoryRoot,
  "tests/fixtures/user-challenge/workflow-wrappers",
);
const readFixture = (path: string): string =>
  readFileSync(resolve(fixtureRoot, path), "utf8");
const readRepoFile = (path: string): string =>
  readFileSync(resolve(repositoryRoot, path), "utf8");
const readJson = <T>(path: string): T => JSON.parse(readFixture(path)) as T;
const readGraph = (path: string): MaterializedGraph => {
  const events = readFixture(path)
    .trim()
    .split("\n")
    .map((line) => GraphEventSchema.parse(JSON.parse(line)));
  return applyEvents({ nodes: [], edges: [] }, events);
};

describe("Feature: User Challenges preserve grilling and implementation workflows", () => {
  it("Given an unsupported answer arrives during a grilling round, When its challenge is persisted, Then held questions leave the frontier and remaining independent questions continue in that round", () => {
    const session = readJson<{
      round_id: string;
      questions_asked_in_round: string[];
      challenge_after_answer: string;
      answer_evaluation_order: string[];
      remaining_independent_questions: string[];
      active_after_challenge: string[];
      held_after_challenge: string[];
      round_status: string;
    }>("grilling/session-with-independent.json");
    const transcript = readFixture("grilling/round-with-independent.md");

    expect(session).toMatchObject({
      round_id: "R1",
      questions_asked_in_round: ["Q1", "Q2"],
      challenge_after_answer: "Q1",
      answer_evaluation_order: ["Q1", "challenge", "Q2"],
      remaining_independent_questions: ["Q2"],
      active_after_challenge: ["TASK-Q-LOG-REDACTION"],
      held_after_challenge: [
        "TASK-Q-CACHE-CONSISTENCY",
        "TASK-Q-CACHE-PERSISTENCE",
      ],
      round_status: "CLOSED",
    });
    expect(
      [...deriveHeldTaskChallenges(readGraph("grilling/GRAPH-open.jsonl")).keys()].sort(),
    ).toEqual(session.held_after_challenge);
    expect(transcript).toMatch(/fires a clarification branch immediately/i);
    expect(transcript.indexOf("❓ **Q2**")).toBeLessThan(
      transcript.indexOf("User answers in R1"),
    );
    expect(transcript).toMatch(/same round/i);
    expect(transcript).toMatch(/Q1 and Q3 are held/i);
  });

  it("Given a challenge leaves no independent question in the grilling frontier, When the round is updated, Then it closes with the held set instead of waiting artificially", () => {
    const session = readJson<{
      active_after_challenge: string[];
      held_after_challenge: string[];
      round_status: string;
      next_action: string;
    }>("grilling/session-without-independent.json");
    const transcript = readFixture("grilling/round-without-independent.md");

    expect(session).toMatchObject({
      active_after_challenge: [],
      held_after_challenge: [
        "TASK-Q-CACHE-CONSISTENCY",
        "TASK-Q-CACHE-PERSISTENCE",
      ],
      round_status: "CLOSED",
      next_action: "await_resolution_or_next_user_choice",
    });
    expect(
      [...deriveHeldTaskChallenges(readGraph("grilling/GRAPH-no-independent.jsonl")).keys()].sort(),
    ).toEqual(session.held_after_challenge);
    expect(transcript).toMatch(/round closes/i);
    expect(transcript).toMatch(/Q1 and dependent Q3 are held/i);
    expect(transcript).not.toMatch(/pause until the challenge is resolved/i);
  });

  it("Given grill-with-docs has one settled independent choice and one dependent challenge, When its artifacts are retained, Then documents update without a decision-tree fork or a finalized dependent decision", () => {
    const session = readJson<{
      decision_tree_forks: number;
      open_challenges: string[];
      finalized_decisions: string[];
      unfinalized_decisions: string[];
    }>("grilling/grill-with-docs/session.json");
    const graph = readGraph("grilling/GRAPH-grill-with-docs.jsonl");
    const context = readFixture("grilling/grill-with-docs/CONTEXT.md");
    const adr = readFixture("grilling/grill-with-docs/ADR-0042-log-redaction.md");
    const dependentDecision = graph.nodes.find(
      (node) => node.id === "DEC-CACHE-CONSISTENCY",
    );

    expect(session).toEqual({
      decision_tree_forks: 0,
      open_challenges: ["UNK-CACHE-FAILOVER-GUARANTEE"],
      finalized_decisions: ["DEC-LOG-REDACTION"],
      unfinalized_decisions: ["DEC-CACHE-CONSISTENCY"],
    });
    expect(graph.nodes).toContainEqual(
      expect.objectContaining({
        id: "UNK-CACHE-FAILOVER-GUARANTEE",
        type: "UNK",
        status: "OPEN",
      }),
    );
    expect(graph.nodes).toContainEqual(
      expect.objectContaining({ id: "DEC-LOG-REDACTION", status: "LOCKED" }),
    );
    expect(dependentDecision).toMatchObject({ type: "DEC", status: "UNLOCKED" });
    expect(context).toMatch(/log redaction is required for exported diagnostics/i);
    expect(adr).toMatch(/Decision: redact user tokens from exported diagnostics/i);
    expect(adr).not.toMatch(/cache consistency is finalized/i);
  });

  it("Given a clarification branch resolves, When the grilling frontier is recomputed from its current grounds, Then supported wording returns unchanged and a revision or alternative rewords dependent questions", () => {
    const resumes = readJson<{
      supported: {
        branch_status: string;
        resolution_path: string;
        active_question: { id: string; wording: string };
      };
      revised: {
        branch_status: string;
        resolution_path: string;
        requirement_version: string;
        active_question: { id: string; wording: string };
      };
    }>("grilling/resumption.json");
    const rule = readRepoFile(
      ".agents/skills/ariadne/rules/composition-grilling.md",
    );
    const flattenedRule = rule.replace(/\s+/gu, " ");
    const originalQuestion = readGraph("grilling/GRAPH-open.jsonl").nodes.find(
      (node) => node.id === "TASK-Q-CACHE-CONSISTENCY",
    )?.statement?.replace(/^Q3: /u, "");

    expect(resumes.supported).toMatchObject({
      branch_status: "RESOLVED",
      resolution_path: "obtain_evidence",
      active_question: {
        id: "TASK-Q-CACHE-CONSISTENCY",
        wording: "Which cache consistency mode fits the failover guarantee?",
      },
    });
    expect(resumes.revised).toMatchObject({
      branch_status: "RESOLVED",
      resolution_path: "requirement_revision",
      requirement_version: "2.0",
      active_question: {
        id: "TASK-Q-CACHE-CONSISTENCY",
        wording:
          "Given archive-only recovery is now required, which cache consistency mode fits that recovery path?",
      },
    });
    expect(resumes.supported.active_question.wording).toBe(originalQuestion);
    expect(resumes.revised.active_question.wording).not.toBe(originalQuestion);
    expect(flattenedRule).toMatch(/recompute the host frontier from the current graph dependencies/i);
    expect(flattenedRule).toMatch(/supports the original premise.{0,100}original wording/i);
    expect(flattenedRule).toMatch(/revision or alternative.{0,100}reword/i);
  });

  it("Given implementation readiness fails for one dependent step, When the challenge is presented, Then only that step is withheld while independent work proceeds through the four shared exits", () => {
    const readiness = readJson<{
      checks: Record<string, { status: string }>;
      dependent_step: string;
      independent_step: string;
      decision: string;
    }>("implementation/readiness.json");
    const execution = readFixture("implementation/execution.jsonl")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    const transcript = readFixture("implementation/challenge.md");
    const graph = readGraph("implementation/GRAPH.jsonl");
    const exits = [
      ...transcript.matchAll(/^\s*- \*\*(.+?)\*\*/gmu),
    ].map(([, label]) => label);

    expect(Object.keys(readiness.checks).sort()).toEqual([
      "critical_dependencies",
      "evidence",
      "invariants",
      "requirements",
    ]);
    expect(readiness.checks).toMatchObject({
      requirements: { status: "PASS" },
      invariants: { status: "PASS" },
      evidence: { status: "FAIL" },
      critical_dependencies: { status: "FAIL" },
    });
    expect(readiness).toMatchObject({
      dependent_step: "TASK-IMPLEMENT-CLIENT",
      independent_step: "TASK-UPDATE-API-DOCS",
      decision: "SUSPEND_DEPENDENT_STEP",
    });
    expect(execution).toContainEqual(
      expect.objectContaining({
        event: "step_suspended",
        task_id: "TASK-IMPLEMENT-CLIENT",
        challenge_id: "UNK-CLIENT-CONTRACT",
      }),
    );
    expect(execution).toContainEqual(
      expect.objectContaining({
        event: "completed",
        task_id: "TASK-UPDATE-API-DOCS",
      }),
    );
    expect(exits).toEqual([
      "Obtain evidence",
      "Accept bounded risk",
      "Revise the requirement",
      "Suspend the affected step",
    ]);
    expect(transcript).toMatch(/generic override is not available/i);
    expect([...deriveHeldTaskChallenges(graph).keys()].sort()).toEqual([
      "TASK-IMPLEMENT-CLIENT",
    ]);
    expect(graph.nodes).toContainEqual(
      expect.objectContaining({ id: "EVDREQ-CLIENT-CONTRACT", type: "EVDREQ" }),
    );
    expect(graph.nodes.map((node) => node.type)).toEqual(
      expect.arrayContaining(["UNK", "EVDREQ", "FRAME", "EVD", "TASK"]),
    );
  });

  it("Given implementation is primed, When its wrapper checks readiness, Then it reuses graph records and host workflow state without introducing a second schema", () => {
    const rule = readRepoFile(
      ".agents/skills/ariadne/rules/composition-implementation.md",
    );
    const flattenedRule = rule.replace(/\s+/gu, " ");

    expect(flattenedRule).toMatch(/before each dependent coding step/i);
    expect(flattenedRule).toMatch(/requirements, invariants, evidence, and critical graph dependencies/i);
    expect(flattenedRule).toMatch(/refuse only the failed dependent step/i);
    expect(flattenedRule).toMatch(/continue independent grounded steps that meet their own readiness checks/i);
    expect(flattenedRule).toMatch(/`EVDREQ-\*` and `EVD-\*`/i);
    expect(flattenedRule).toMatch(/`ariadne waive <UNK-id> --by <DEC-id>`/i);
    expect(flattenedRule).toMatch(/source fragment and version/i);
    expect(flattenedRule).toMatch(/do not add an implementation-specific schema/i);
  });
});
