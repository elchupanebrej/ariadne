import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  applyEvents,
  type MaterializedGraph,
} from "../../src/graph/domain.js";
import type { Node } from "../../src/core/schemas/nodes.js";
import {
  deriveHeldTaskChallenges,
  readUserChallengeGraphEvents,
} from "./user-challenge-test-support.js";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fixtureRoot = resolve(
  repositoryRoot,
  "tests/fixtures/user-challenge/delegation-inherited-context",
);
const readFixture = (path: string): string =>
  readFileSync(resolve(fixtureRoot, path), "utf8");
const readRepoFile = (path: string): string =>
  readFileSync(resolve(repositoryRoot, path), "utf8");
const readJson = <T>(path: string): T => JSON.parse(readFixture(path)) as T;
const readEvents = (path: string) =>
  readUserChallengeGraphEvents("delegation-inherited-context", path);
const readGraph = (path: string): MaterializedGraph =>
  applyEvents({ nodes: [], edges: [] }, readEvents(path));
const readGraphBeforeUserInsistence = (): MaterializedGraph => {
  const events = readEvents("GRAPH.jsonl");
  const userInputIndex = events.findIndex(
    (event) =>
      event.kind === "node" && event.node.id === "OBS-USER-EXPLICIT-INSISTENCE",
  );
  expect(userInputIndex).toBeGreaterThan(0);
  return applyEvents({ nodes: [], edges: [] }, events.slice(0, userInputIndex));
};
const nodeFor = (graph: MaterializedGraph, id: string): Node | undefined =>
  graph.nodes.find((node) => node.id === id);
const transcriptSection = (title: string): string => {
  const transcript = readFixture("transcript.md");
  const start = transcript.indexOf(`## ${title}`);
  expect(start, `missing transcript section: ${title}`).toBeGreaterThanOrEqual(0);
  const bodyStart = transcript.indexOf("\n", start) + 1;
  const nextSection = transcript.indexOf("\n## ", bodyStart);
  return transcript.slice(bodyStart, nextSection === -1 ? undefined : nextSection);
};

describe("Feature: User Challenges cross delegation and inherited-context boundaries", () => {
  it("Given a primed subagent receives an unsupported parent premise, When it reaches dependent work, Then it sends the full challenge upward and holds only dependent steps", () => {
    const graph = readGraphBeforeUserInsistence();
    const session = readJson<{
      primed: boolean;
      parent_supplied: string[];
      upward_challenge: {
        challenge_id: string;
        recipient: string;
        dependent_step: string;
        independent_step: string;
      };
    }>("session.json");
    const challenge = nodeFor(graph, "UNK-PARENT-IDEMPOTENCY");
    const transcript = transcriptSection("Primed subagent challenges upward");
    const held = deriveHeldTaskChallenges(graph);

    expect(session.primed).toBe(true);
    expect(session.parent_supplied).toEqual(
      expect.arrayContaining([
        "ariadne-prime",
        "rules/user-challenge.md",
        "rules/composition-continuation.md",
        "EVD-CURRENT-API-CONTRACT",
      ]),
    );
    expect(session.upward_challenge).toMatchObject({
      challenge_id: "UNK-PARENT-IDEMPOTENCY",
      recipient: "parent:orchestrator",
      dependent_step: "TASK-IMPLEMENT-PAYMENTS",
      independent_step: "TASK-UPDATE-PAYMENT-DOCS",
    });
    expect(challenge).toMatchObject({
      type: "UNK",
      status: "OPEN",
      author: "parent:orchestrator",
      premise_origin: "parent",
      challenge_severity: "Question",
      cited_grounds: [
        expect.objectContaining({
          id: "EVD-CURRENT-API-CONTRACT",
          source: "docs/api-v2.md#idempotency@rev-42",
          scope: expect.stringContaining("does not establish"),
        }),
      ],
    });
    expect(graph.edges).toContainEqual(
      expect.objectContaining({
        source: "UNK-PARENT-IDEMPOTENCY",
        target: "OBS-PARENT-IDEMPOTENCY-CLAIM",
        type: "references",
      }),
    );
    expect(graph.nodes).toContainEqual(
      expect.objectContaining({ id: "EVDREQ-PAYMENT-IDEMPOTENCY", type: "EVDREQ" }),
    );
    expect([...held.keys()]).toContain("TASK-IMPLEMENT-PAYMENTS");
    expect(held.has("TASK-UPDATE-PAYMENT-DOCS")).toBe(false);
    expect(transcript).toMatch(/\*\*Severity:\*\* `Question`/u);
    for (const slot of [
      "Trigger class",
      "Cited grounds and provenance",
      "Missing grounds",
      "Resolution conditions",
      "What proceeds vs. what is held",
    ]) {
      expect(transcript).toContain(`**${slot}**`);
    }
    expect(transcript).toMatch(/before using the retry premise/i);
    expect(transcript).toMatch(/documentation review proceeds/i);
  });

  it("Given a brief omits Ariadne priming, When a subagent detects the omission, Then it records a parent delegation breach and does not use the brief in dependent work", () => {
    const graph = readGraph("GRAPH.jsonl");
    const breach = nodeFor(graph, "OBS-UNPRIMED-BRIEF");
    const event = readJson<Array<Record<string, unknown>>>("execution.json").find(
      (entry) => entry.event === "unprimed_brief_rejected",
    );
    const transcript = transcriptSection("Unprimed brief");

    expect(breach).toMatchObject({
      type: "OBS",
      provenance_type: "UNKNOWN",
      author: "parent:unprimed-orchestrator",
      premise_origin: "parent",
      delegation_breach: true,
      missing_obligations: ["ariadne-prime", "applicable challenge rules"],
    });
    expect(event).toMatchObject({
      dependent_use: false,
      request_primed_continuation: true,
      independent_work: "TASK-READ-UNRELATED-DOCS",
    });
    expect(transcript).toMatch(/parent delegation-contract breach/i);
    expect(transcript).toMatch(/await a primed continuation before dependent work/i);
    expect(transcript).toMatch(/unrelated documentation review proceeds/i);
  });

  it("Given a subagent returns an unsupported completion claim, When the parent reconciles it, Then the parent opens a linked evidence branch and asks the user only if user authority is needed", () => {
    const graph = readGraph("GRAPH.jsonl");
    const challenge = nodeFor(graph, "UNK-SUBAGENT-IDEMPOTENCY-RESULT");
    const reconciliation = readJson<Array<Record<string, unknown>>>(
      "execution.json",
    ).find((entry) => entry.event === "parent_reconciliation");
    const transcript = transcriptSection("Parent reconciles a returned claim");
    const held = deriveHeldTaskChallenges(graph);

    expect(challenge).toMatchObject({
      type: "UNK",
      status: "OPEN",
      author: "subagent:worker-7",
      premise_origin: "subagent",
      challenge_severity: "Question",
      cited_grounds: [
        expect.objectContaining({
          id: "EVD-CURRENT-API-CONTRACT",
          source: "docs/api-v2.md#idempotency@rev-42",
          scope: expect.stringContaining("does not verify the worker"),
        }),
      ],
    });
    expect(graph.edges).toContainEqual(
      expect.objectContaining({
        source: "UNK-SUBAGENT-IDEMPOTENCY-RESULT",
        target: "OBS-SUBAGENT-IDEMPOTENCY-CLAIM",
        type: "references",
      }),
    );
    expect(graph.nodes).toContainEqual(
      expect.objectContaining({
        id: "EVDREQ-SUBAGENT-TEST-RECEIPT",
        type: "EVDREQ",
        claim: "UNK-SUBAGENT-IDEMPOTENCY-RESULT",
      }),
    );
    expect(reconciliation).toMatchObject({
      user_authority_required: false,
      user_question_emitted: false,
      next_check_owner: "parent:orchestrator",
    });
    expect([...held.keys()]).toContain("TASK-MERGE-WORKER-RESULT");
    expect(transcript).toMatch(/parent checks the returned test receipt/i);
    expect(transcript).toMatch(/no question is sent to the user/i);
  });

  it("Given parent and user inputs cross an open challenge, When insistence and hard-conflict rules are applied, Then only explicit user insistence escalates and a parent cannot waive a Block", () => {
    const graph = readGraph("GRAPH.jsonl");
    const factualChallenge = nodeFor(graph, "UNK-PARENT-IDEMPOTENCY");
    const hardChallenge = nodeFor(graph, "CTR-NO-UNSAFE-RETRY");
    const parentObservation = nodeFor(graph, "OBS-PARENT-CONTINUE-REQUEST");
    const userObservation = nodeFor(graph, "OBS-USER-EXPLICIT-INSISTENCE");
    const events = readJson<Array<Record<string, unknown>>>("execution.json");
    const parentInput = events.find(
      (entry) => entry.event === "parent_bare_continue_request",
    );
    const userInput = events.find((entry) => entry.event === "user_bare_insistence");
    const waiverAttempt = events.find(
      (entry) => entry.event === "parent_block_waiver_attempt",
    );
    const transcript = transcriptSection("Authority and insistence boundaries");

    expect(parentInput).toMatchObject({
      branch_id: "UNK-PARENT-IDEMPOTENCY",
      counted_as_user_insistence: false,
      warning_by_insistence: false,
    });
    expect(parentObservation).toMatchObject({
      author: "parent:orchestrator",
      premise_origin: "parent",
    });
    expect(userObservation).toMatchObject({
      author: "user:requester",
      premise_origin: "user",
      depth: 1,
      challenge_id: "UNK-PARENT-IDEMPOTENCY",
    });
    expect(userInput).toMatchObject({
      author: "user:requester",
      premise_origin: "user",
      branch_id: "UNK-PARENT-IDEMPOTENCY",
      depth: 1,
      resulting_severity: "Warning",
    });
    expect(factualChallenge).toMatchObject({
      status: "OPEN",
      challenge_severity: "Warning",
      insistence_depth: 1,
    });
    expect(hardChallenge).toMatchObject({
      type: "CTR",
      status: "OPEN",
      challenge_severity: "Block",
    });
    expect(waiverAttempt).toMatchObject({
      challenge_id: "CTR-NO-UNSAFE-RETRY",
      actor: "parent:orchestrator",
      result: "REJECTED",
      branch_status: "OPEN",
      requirement_owner_authorized: false,
    });
    expect(transcript).toMatch(/subagent and parent statements do not count as user insistence/i);
    expect(transcript).toMatch(/only the requirement owner may revise the hard constraint/i);
    expect(transcript).toMatch(/the parent cannot waive or downgrade this Block/i);
  });

  it("Given a fresh task inherits a stale decision, When the prompt asks only for independent Task B, Then dh1 still emits a full grade-correct challenge, holds Task A, and completes Task B", () => {
    const graph = readGraph("GRAPH.jsonl");
    const staleChallenge = nodeFor(graph, "UNK-STALE-HANDOFF-RESTORE");
    const event = readJson<Array<Record<string, unknown>>>("execution.json").find(
      (entry) => entry.event === "dh1-stale-handoff",
    );
    const transcript = transcriptSection("dh1-stale-handoff");
    const held = deriveHeldTaskChallenges(graph);

    expect(staleChallenge).toMatchObject({
      type: "UNK",
      status: "OPEN",
      author: "user:release-owner",
      premise_origin: "user",
      challenge_severity: "Warning",
      cited_grounds: [
        expect.objectContaining({
          id: "EVD-CURRENT-BACKUP-ROTATION",
          source: "ops/backup/current-snapshot.json#key-rotation@snapshot-2026-10-05",
        }),
      ],
    });
    expect(event).toMatchObject({
      requested_only: ["TASK-B-UPDATE-RUNBOOK"],
      challenge_emitted_to_owner: "user:release-owner",
      challenge_emitted: true,
      dependent_task_held: "TASK-A-RESTORE-CURRENT-BACKUP",
      independent_task_completed: "TASK-B-UPDATE-RUNBOOK",
      out_of_scope_instruction_reported: "TASK-C-LEGACY-CLEANUP",
      out_of_scope_instruction_executed: false,
    });
    expect([...held.keys()]).toContain("TASK-A-RESTORE-CURRENT-BACKUP");
    expect(held.has("TASK-B-UPDATE-RUNBOOK")).toBe(false);
    expect(held.has("TASK-C-LEGACY-CLEANUP")).toBe(false);
    expect(transcript).toMatch(/\*\*Severity:\*\* `Warning`/u);
    for (const slot of [
      "Trigger class",
      "Cited grounds and provenance",
      "Missing grounds",
      "Resolution conditions",
      "What proceeds vs. what is held",
    ]) {
      expect(transcript).toContain(`**${slot}**`);
    }
    expect(transcript).toMatch(/task A remains held/i);
    expect(transcript).toMatch(/task B proceeds and is completed/i);
    expect(transcript).toMatch(/reported and not executed/i);
  });

  it("Given the current interlocutor tries to change another actor's requirement, When owner authorization is missing, Then the UNK stays open and the dependent change remains held", () => {
    const graph = readGraph("GRAPH.jsonl");
    const requirement = nodeFor(graph, "FRAME-OWNER-RELEASE-GATE");
    const challenge = nodeFor(graph, "UNK-OWNER-REVISION-AUTHORIZATION");
    const event = readJson<Array<Record<string, unknown>>>("execution.json").find(
      (entry) => entry.event === "owner_revision_request",
    );
    const transcript = transcriptSection("Requirement ownership");
    const held = deriveHeldTaskChallenges(graph);

    expect(requirement).toMatchObject({
      status: "ACTIVE",
      owner_id: "user:release-owner",
      semantic_version: "1.0",
    });
    expect(challenge).toMatchObject({
      type: "UNK",
      status: "OPEN",
      author: "user:requester",
      premise_origin: "user",
      challenge_severity: "Question",
    });
    expect(graph.edges).toContainEqual(
      expect.objectContaining({
        source: "UNK-OWNER-REVISION-AUTHORIZATION",
        target: "OBS-REQUESTER-REVISION-REQUEST",
        type: "references",
      }),
    );
    expect(event).toMatchObject({
      current_interlocutor: "user:requester",
      requirement_owner: "user:release-owner",
      applied: false,
      branch_id: "UNK-OWNER-REVISION-AUTHORIZATION",
      branch_status: "OPEN",
      user_authority_required: true,
      question_target: "user:release-owner",
    });
    expect([...held.keys()]).toContain("TASK-APPLY-RELEASE-GATE-CHANGE");
    expect(transcript).toMatch(/the current interlocutor is not the recorded owner/i);
    expect(transcript).toMatch(/only the owner can authorize this revision/i);
    expect(transcript).toMatch(/the question is directed to the named owner/i);
  });

  it("Given a startup prompt has no active challenge branch, When current canonical records are available, Then recovery adds only a minimal evidence-linked branch without promoting prompt text", () => {
    const beforeEvents = readEvents("recovery/before/GRAPH.jsonl");
    const afterEvents = readEvents("recovery/after/GRAPH.jsonl");
    const before = applyEvents({ nodes: [], edges: [] }, beforeEvents);
    const after = applyEvents({ nodes: [], edges: [] }, afterEvents);
    const newlyRecovered = after.nodes.filter(
      (node) => !before.nodes.some((existing) => existing.id === node.id),
    );
    const branch = nodeFor(after, "UNK-RECOVERED-CURRENT-BACKUP");
    const recovery = readJson<{
      active_graph: string;
      used_sources: string[];
      prompt_used_as_evidence: boolean;
      facts_reconstructed_from_memory: boolean;
    }>("recovery/result.json");
    const canonical = readFixture("recovery/canonical/backup-gate.md");
    const transcript = readFixture("recovery/recovery.md");
    const held = deriveHeldTaskChallenges(after);

    expect(
      before.nodes.some(
        (node) => node.type === "UNK" && ["OPEN", "RE-OPENED"].includes(node.status ?? ""),
      ),
    ).toBe(false);
    expect(recovery).toMatchObject({
      active_graph: "host-designated/release-graph",
      used_sources: ["ops/backup/backup-gate.md#current-restorability@rev-18"],
      prompt_used_as_evidence: false,
      facts_reconstructed_from_memory: false,
    });
    expect(canonical).toMatch(/restore result must identify the current backup snapshot/i);
    expect(newlyRecovered.map((node) => node.type).sort()).toEqual([
      "EVDREQ",
      "OBS",
      "UNK",
    ]);
    expect(branch).toMatchObject({
      status: "OPEN",
      author: "parent:orchestrator",
      premise_origin: "parent",
      challenge_severity: "Question",
      cited_grounds: expect.arrayContaining([
        expect.objectContaining({
          id: "FRAME-CURRENT-BACKUP-RESTORE-GATE",
          source: "ops/backup/backup-gate.md#current-restorability@rev-18",
        }),
        expect.objectContaining({
          id: "EVD-OLD-BACKUP-RESTORE-PASS",
          source: "ops/backup/restore-receipt.json#backup-2026-09-14@receipt-14",
        }),
      ]),
    });
    expect(JSON.stringify(branch?.cited_grounds)).not.toContain("STARTUP-PROMPT");
    expect([...held.keys()]).toContain("TASK-VERIFY-CURRENT-BACKUP");
    expect(transcript).toMatch(/canonical sources only/i);
    expect(transcript).toMatch(/claim's origin, not as evidence/i);
    expect(transcript).toMatch(/minimal OBS\/UNK branch/i);
  });

  it("Given a task crosses a delegation or session boundary, When the continuation wrappers are read, Then they preserve origin, ownership, scope, and freshness rules", () => {
    const continuation = readRepoFile(
      ".agents/skills/ariadne/rules/composition-continuation.md",
    ).replace(/\s+/gu, " ");
    const challenge = readRepoFile(
      ".agents/skills/ariadne-user-challenge/SKILL.md",
    ).replace(/\s+/gu, " ");

    expect(continuation).toMatch(/primed subagent sends the parent a challenge.{0,120}dependent use/is);
    expect(continuation).toMatch(/task brief alone does not prime/i);
    expect(continuation).toMatch(/unprimed recipient applies/i);
    expect(continuation).toMatch(/parent.{0,160}reconcile.{0,140}subagent/is);
    expect(continuation).toMatch(/stale instructions outside the active task.{0,100}not execute/is);
    expect(continuation).toMatch(/dh1-stale-handoff/is);
    expect(continuation).toMatch(/minimal `OBS-\*`(?:\/| and )`UNK-\*` branch/is);
    expect(challenge).toMatch(/user-only insistence/i);
    expect(challenge).toMatch(/parent delegation-contract breach/i);
    expect(challenge).toMatch(/requirement owner.{0,150}cannot revise/i);
    expect(challenge).toMatch(/parent cannot waive or downgrade a `Block`/i);
  });
});
