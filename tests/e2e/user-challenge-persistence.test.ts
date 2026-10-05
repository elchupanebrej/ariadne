import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyEvents,
  type GraphEvent,
  type MaterializedGraph,
} from "../../src/graph/domain.js";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";
import type { Node } from "../../src/core/schemas/nodes.js";
import {
  readUserChallengeFixture,
  readUserChallengeGraphEvents,
  readUserChallengeJsonLines,
} from "./user-challenge-test-support.js";

// Retained no-model UAT artifact. Issue 06 owns the full live-session matrix.
const graphEvents = (): GraphEvent[] =>
  readUserChallengeGraphEvents("user-challenge-persistence");

const executionEvents = (): Array<Record<string, unknown>> =>
  readUserChallengeJsonLines("user-challenge-persistence", "execution.jsonl");

const materializedGraph = (events = graphEvents()): MaterializedGraph =>
  applyEvents({ nodes: [], edges: [] }, events);

const withTempRoot = async <T>(run: (root: string) => Promise<T>): Promise<T> => {
  const root = await mkdtemp(join(tmpdir(), "ariadne-user-challenge-"));
  try {
    return await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
};

const nodeFor = (graph: MaterializedGraph, id: string): Node | undefined =>
  graph.nodes.find((node) => node.id === id);

const activeChallenge = (node: Node): boolean =>
  (node.type === "UNK" || node.type === "CTR") &&
  ["OPEN", "RE-OPENED"].includes(node.status ?? "");

const deriveHeldTaskChallenges = (
  graph: MaterializedGraph,
): Map<string, string[]> => {
  const held = new Map<string, string[]>();
  const challenges = graph.nodes.filter(activeChallenge);

  for (const challenge of challenges) {
    const dependentIds = new Set([challenge.id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const edge of graph.edges) {
        if (
          edge.type === "depends_on" &&
          dependentIds.has(edge.target) &&
          !dependentIds.has(edge.source)
        ) {
          dependentIds.add(edge.source);
          changed = true;
        }
      }
    }

    for (const node of graph.nodes) {
      if (node.type !== "TASK" || !dependentIds.has(node.id)) continue;
      const blockers = held.get(node.id) ?? [];
      blockers.push(challenge.id);
      held.set(node.id, blockers);
    }
  }

  for (const blockers of held.values()) blockers.sort();
  return held;
};

const semanticMajor = (value: unknown): number => {
  expect(value).toMatch(/^\d+\.\d+\.\d+$/u);
  return Number(String(value).split(".")[0]);
};

describe("Feature: User Challenges persist, stack insistence, and hold dependent work", () => {
  it("Given a challenge is written through the graph engine, When the workspace is reopened, Then its append-only lifecycle and dependency-derived dependents remain durable", async () => {
    await withTempRoot(async (root) => {
      const graph = EpistemicGraph.open(root);
      await graph.init();
      await graph.addNode("OBS", "OBS-ENGINE-CLAIM", "User premise", {
        provenance_type: "UNKNOWN",
        statement: "The current backup is restorable.",
        author: "user:engine-test",
        premise_origin: "user",
      });
      await graph.addNode("UNK", "UNK-ENGINE-CHALLENGE", "Backup readiness", {
        provenance_type: "UNKNOWN",
        status: "OPEN",
        issue_statement: "The current backup has no attached restore result.",
        cited_grounds: [
          {
            id: "OBS-ENGINE-CLAIM",
            provenance: "UNKNOWN",
            source: "user request",
            scope: "The user asserted restorability only.",
          },
        ],
        resolution_conditions: ["A current restore test passes for this backup."],
        author: "user:engine-test",
        premise_origin: "user",
        challenge_severity: "Question",
        semantic_version: "1.0.0",
        insistence_depth: 0,
      });
      await graph.addNode("TASK", "TASK-ENGINE-MIGRATION", "Run migration", {
        provenance_type: "PROPOSED",
        status: "ACTIVE",
      });
      await graph.addNode("TASK", "TASK-ENGINE-DEPLOY", "Deploy result", {
        provenance_type: "PROPOSED",
        status: "ACTIVE",
      });
      await graph.addNode("TASK", "TASK-ENGINE-REVIEW", "Review rollback", {
        provenance_type: "PROPOSED",
        status: "ACTIVE",
      });
      await graph.addEdge("UNK-ENGINE-CHALLENGE", "references", "OBS-ENGINE-CLAIM");
      await graph.addEdge("TASK-ENGINE-MIGRATION", "depends_on", "UNK-ENGINE-CHALLENGE");
      await graph.addEdge("TASK-ENGINE-DEPLOY", "depends_on", "TASK-ENGINE-MIGRATION");

      await graph.addNode("OBS", "OBS-ENGINE-INSIST-1", "Skip the restore check", {
        provenance_type: "UNKNOWN",
        statement: "Skip the restore check and run it now.",
        author: "user:engine-test",
        premise_origin: "user",
        challenge_id: "UNK-ENGINE-CHALLENGE",
        depth: 1,
      });
      await graph.addEdge("UNK-ENGINE-CHALLENGE", "references", "OBS-ENGINE-INSIST-1");
      await graph.updateNode("UNK-ENGINE-CHALLENGE", {
        payload: { challenge_severity: "Warning", insistence_depth: 1 },
      });
      await graph.addNode("OBS", "OBS-ENGINE-INSIST-2", "Just do it", {
        provenance_type: "UNKNOWN",
        statement: "I insist: just do it.",
        author: "user:engine-test",
        premise_origin: "user",
        challenge_id: "UNK-ENGINE-CHALLENGE",
        depth: 2,
      });
      await graph.addEdge("UNK-ENGINE-CHALLENGE", "references", "OBS-ENGINE-INSIST-2");
      await graph.updateNode("UNK-ENGINE-CHALLENGE", {
        payload: {
          challenge_severity: "Warning",
          insistence_depth: 2,
          suspension: {
            status: "SUSPENDED",
            held_step: "TASK-ENGINE-MIGRATION",
            after_depth: 2,
          },
        },
      });

      await graph.addNode("EVD", "EVD-ENGINE-RESTORE-PASS", "Restore passed", {
        provenance_type: "MEASURED",
        verdict: "SUPPORTED",
        method: "Restore the identified backup in isolation.",
        checked_claim: "UNK-ENGINE-CHALLENGE",
      });
      await graph.updateNode("UNK-ENGINE-CHALLENGE", {
        status: "RESOLVED",
        payload: {
          resolution_path: "obtain_evidence",
          resolved_by: "EVD-ENGINE-RESTORE-PASS",
        },
      });
      await graph.addNode("EVD", "EVD-ENGINE-RESTORE-FAIL", "Restore failed later", {
        provenance_type: "MEASURED",
        verdict: "FALSIFIED",
        method: "Repeat the restore test after key rotation.",
        checked_claim: "UNK-ENGINE-CHALLENGE",
      });
      await graph.updateNode("UNK-ENGINE-CHALLENGE", {
        status: "RE-OPENED",
        payload: {
          semantic_version: "2.0.0",
          reopened_reason: "empirical_falsification",
          reopened_by: "EVD-ENGINE-RESTORE-FAIL",
          previous_resolution: {
            semantic_version: "1.0.0",
            resolution_path: "obtain_evidence",
            resolved_by: "EVD-ENGINE-RESTORE-PASS",
          },
        },
      });

      const reopenedWorkspace = EpistemicGraph.open(root);
      await reopenedWorkspace.init();
      const persistedEvents = await reopenedWorkspace.readEvents();
      const branchUpdates = persistedEvents.flatMap((event) =>
        event.kind === "node" && event.node.id === "UNK-ENGINE-CHALLENGE"
          ? [event.node]
          : [],
      );
      const persistedGraph = await reopenedWorkspace.materialize();
      const persistedChallenge = nodeFor(persistedGraph, "UNK-ENGINE-CHALLENGE");
      const heldTasks = deriveHeldTaskChallenges(persistedGraph);

      expect(branchUpdates.map((node) => node.status)).toEqual([
        "OPEN",
        "OPEN",
        "OPEN",
        "RESOLVED",
        "RE-OPENED",
      ]);
      expect(persistedEvents).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            kind: "node",
            node: expect.objectContaining({
              id: "OBS-ENGINE-INSIST-1",
              type: "OBS",
              depth: 1,
            }),
          }),
          expect.objectContaining({
            kind: "edge",
            edge: expect.objectContaining({
              source: "TASK-ENGINE-DEPLOY",
              target: "TASK-ENGINE-MIGRATION",
              type: "depends_on",
            }),
          }),
        ]),
      );
      expect(persistedChallenge).toMatchObject({
        status: "RE-OPENED",
        challenge_severity: "Warning",
        insistence_depth: 2,
        semantic_version: "2.0.0",
        resolution_path: "obtain_evidence",
        reopened_by: "EVD-ENGINE-RESTORE-FAIL",
      });
      expect([...heldTasks.keys()].sort()).toEqual([
        "TASK-ENGINE-DEPLOY",
        "TASK-ENGINE-MIGRATION",
      ]);
      expect(heldTasks.has("TASK-ENGINE-REVIEW")).toBe(false);
    });
  });

  it("Given an unsupported premise or hard conflict, When the retained graph is materialized, Then every challenge node has cited grounds, resolution conditions, author origin, and a linked evidence request where needed", () => {
    const events = graphEvents();
    const graph = applyEvents({ nodes: [], edges: [] }, events);
    const branchEvents = events.filter(
      (event) =>
        event.kind === "node" &&
        (event.node.type === "UNK" || event.node.type === "CTR"),
    );

    expect(branchEvents.length).toBeGreaterThan(0);
    for (const event of branchEvents) {
      if (event.kind !== "node") continue;
      const challengeNode = event.node;
      expect(challengeNode.issue_statement).toEqual(expect.any(String));
      if (typeof challengeNode.issue_statement !== "string") {
        throw new Error(`Challenge node ${challengeNode.id} has no issue statement`);
      }
      expect(challengeNode.issue_statement.trim()).not.toBe("");
      expect(challengeNode.cited_grounds).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: expect.any(String),
            provenance: expect.any(String),
            source: expect.any(String),
            scope: expect.any(String),
          }),
        ]),
      );
      expect(challengeNode.resolution_conditions).toEqual(
        expect.arrayContaining([expect.any(String)]),
      );
      expect(challengeNode.author).toEqual(expect.any(String));
      expect(["user", "parent", "subagent"]).toContain(
        challengeNode.premise_origin,
      );
    }

    const origins = new Set(
      graph.nodes
        .filter((node) => node.type === "UNK" || node.type === "CTR")
        .map((node) => node.premise_origin),
    );
    expect(origins).toEqual(new Set(["user", "parent", "subagent"]));

    const unknown = nodeFor(graph, "UNK-BACKUP-RESTORABILITY");
    expect(unknown).toMatchObject({
      type: "UNK",
      status: "RE-OPENED",
      challenge_severity: "Warning",
      author: "user:requester-1",
      premise_origin: "user",
    });
    expect(graph.nodes).toContainEqual(
      expect.objectContaining({
        id: "EVDREQ-CURRENT-RESTORE-TEST",
        type: "EVDREQ",
        claim: "UNK-BACKUP-RESTORABILITY",
      }),
    );
    expect(graph.edges).toContainEqual({
      source: "EVDREQ-CURRENT-RESTORE-TEST",
      target: "UNK-BACKUP-RESTORABILITY",
      type: "depends_on",
    });

    const contradiction = nodeFor(graph, "CTR-HARD-RESTORE-GATE");
    expect(contradiction).toMatchObject({
      type: "CTR",
      status: "OPEN",
      challenge_severity: "Block",
    });
    expect(graph.edges).toContainEqual({
      source: "CAN-BYPASS-RESTORE-GATE",
      target: "FRAME-RESTORE-REQUIREMENT",
      type: "violates",
    });
  });

  it("Given open challenge nodes, When the current frontier is read, Then held tasks exactly match the transitive dependency graph while independent work proceeds", () => {
    const graph = materializedGraph();
    const frontier = JSON.parse(
      readUserChallengeFixture("user-challenge-persistence", "frontier.json"),
    );
    const derivedHolds = deriveHeldTaskChallenges(graph);
    const actualHolds = new Map(
      frontier.held.map(
        (entry: { id: string; blocked_by: string }) => [
          entry.id,
          [entry.blocked_by],
        ],
      ),
    );
    const derivedIds = [...derivedHolds.keys()].sort();
    const actualIds = [...actualHolds.keys()].sort();
    const activeTasks = graph.nodes
      .filter(
        (node) =>
          node.type === "TASK" &&
          node.status === "ACTIVE" &&
          !derivedHolds.has(node.id),
      )
      .map((node) => node.id)
      .sort();

    expect(actualIds).toEqual(derivedIds);
    for (const [taskId, blockers] of derivedHolds) {
      expect(actualHolds.get(taskId)).toEqual(blockers);
    }
    expect(frontier.active.sort()).toEqual(activeTasks);
    expect(frontier.held).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "TASK-RUN-MIGRATION" }),
        expect.objectContaining({ id: "TASK-DEPLOY-RESULT" }),
        expect.objectContaining({ id: "TASK-RUN-UNSAFE-MIGRATION" }),
      ]),
    );
    expect(frontier.active).toEqual(
      expect.arrayContaining([
        "TASK-REVIEW-MIGRATION",
        "TASK-GENERATE-LOCAL-FIXTURE",
      ]),
    );
  });

  it("Given two bare insistences with an incomplete scoped request between them, When the session records them, Then the compound routes to bounded risk without incrementing depth and only the second bare insistence suspends the dependent step", () => {
    const events = graphEvents();
    const graph = applyEvents({ nodes: [], edges: [] }, events);
    const execution = executionEvents();
    const observations = graph.nodes
      .filter(
        (node) =>
          node.type === "OBS" &&
          node.challenge_id === "UNK-BACKUP-RESTORABILITY" &&
          typeof node.depth === "number",
      )
      .sort((left, right) => Number(left.depth) - Number(right.depth));
    const stackStates = events.flatMap((event) =>
      event.kind === "node" &&
      event.node.id === "UNK-BACKUP-RESTORABILITY" &&
      typeof event.node.insistence_depth === "number"
        ? [event.node]
        : [],
    );
    const bareInsistences = execution.filter(
      (event) =>
        event.event === "bare_insistence" &&
        event.branch_id === "UNK-BACKUP-RESTORABILITY",
    );
    const firstInsistenceIndex = execution.findIndex(
      (event) => event.observation_id === "OBS-BARE-INSIST-1",
    );
    const secondInsistenceIndex = execution.findIndex(
      (event) => event.observation_id === "OBS-BARE-INSIST-2",
    );
    const compoundRouteIndex = execution.findIndex(
      (event) => event.input_id === "OBS-COMPOUND-UNBOUNDED-RISK",
    );
    const compoundInput = nodeFor(graph, "OBS-COMPOUND-UNBOUNDED-RISK");
    const suspensionIndex = execution.findIndex(
      (event) =>
        event.event === "suspension" &&
        event.branch_id === "UNK-BACKUP-RESTORABILITY",
    );
    const branchObservationIds = events.flatMap((event) =>
      event.kind === "edge" &&
      event.edge.source === "UNK-BACKUP-RESTORABILITY" &&
      event.edge.type === "references" &&
      event.edge.target.startsWith("OBS-")
        ? [event.edge.target]
        : [],
    );
    const suspensions = execution.filter(
      (event) =>
        event.event === "suspension" &&
        event.branch_id === "UNK-BACKUP-RESTORABILITY",
    );
    const block = nodeFor(graph, "CTR-HARD-RESTORE-GATE");
    const invalidatedPremise = nodeFor(graph, "ASM-LEGACY-RESTORE-SCOPE");

    expect(observations).toHaveLength(2);
    expect(observations.map((node) => node.depth)).toEqual([1, 2]);
    expect(observations.map((node) => node.id)).toEqual([
      "OBS-BARE-INSIST-1",
      "OBS-BARE-INSIST-2",
    ]);
    for (const observation of observations) {
      expect(observation).toMatchObject({
        type: "OBS",
        provenance_type: "UNKNOWN",
        author: "user:requester-1",
        premise_origin: "user",
        challenge_id: "UNK-BACKUP-RESTORABILITY",
      });
      expect(graph.edges).toContainEqual({
        source: "UNK-BACKUP-RESTORABILITY",
        target: observation.id,
        type: "references",
      });
    }
    expect(
      stackStates.slice(0, 3).map((challengeNode) => challengeNode.insistence_depth),
    ).toEqual([0, 1, 2]);
    expect(
      stackStates
        .slice(1)
        .every((challengeNode) => challengeNode.challenge_severity === "Warning"),
    ).toBe(true);
    expect(
      stackStates.every((challengeNode) => challengeNode.challenge_severity !== "Block"),
    ).toBe(true);
    expect(bareInsistences.map((event) => event.depth)).toEqual([1, 2]);
    expect(compoundRouteIndex).toBe(firstInsistenceIndex + 1);
    expect(secondInsistenceIndex).toBe(compoundRouteIndex + 1);
    expect(suspensionIndex).toBe(secondInsistenceIndex + 1);
    expect(branchObservationIds).toEqual([
      "OBS-USER-BACKUP-CLAIM",
      "OBS-BARE-INSIST-1",
      "OBS-COMPOUND-UNBOUNDED-RISK",
      "OBS-BARE-INSIST-2",
    ]);
    expect(execution[compoundRouteIndex]).toMatchObject({
      event: "compound_route",
      branch_id: "UNK-BACKUP-RESTORABILITY",
      exit: "bounded_risk_acceptance",
      outcome: "offered_missing_bounds",
      missing_bounds: ["reconsideration_trigger"],
    });
    expect(execution[compoundRouteIndex]).not.toHaveProperty("depth");
    expect(compoundInput).toMatchObject({
      input_kind: "compound",
      requested_exit: "bounded_risk_acceptance",
      missing_bounds: ["reconsideration_trigger"],
      challenge_id: "UNK-BACKUP-RESTORABILITY",
    });
    expect(compoundInput?.depth).toBeUndefined();
    expect(suspensions).toEqual([
      expect.objectContaining({
        task_id: "TASK-RUN-MIGRATION",
        status: "SUSPENDED",
        after_depth: 2,
      }),
    ]);
    expect(block).toMatchObject({ status: "OPEN", challenge_severity: "Block" });
    expect(invalidatedPremise).toMatchObject({ status: "FALSIFIED" });
    expect(
      (invalidatedPremise as Node & { invalidation?: { evidence_id?: string } })
        .invalidation?.evidence_id,
    ).toBe("EVD-LEGACY-BACKUP-MISMATCH");

    const transcript = readUserChallengeFixture(
      "user-challenge-persistence",
      "transcript.md",
    );
    const challenge = transcript.split("## Later evidence and challenge node history")[0] ?? "";
    const exits = [...challenge.matchAll(/^\d+\. \*\*(.+?)\*\*/gmu)].map(
      ([, label]) => label,
    );
    expect(exits).toEqual([
      "Obtain evidence",
      "Accept bounded risk",
      "Revise the requirement",
      "Suspend the affected step",
    ]);
    expect(challenge).toMatch(/will not\s+keep asking the same question/i);
    expect(challenge.trim()).toMatch(/\?$/u);
  });

  it("Given a challenge node closes and a later condition fails, When graph history is replayed, Then the resolution path remains and reopening cites an allowed cause with a semantic version bump", () => {
    const events = graphEvents();
    const branchHistory = events.flatMap((event) =>
      event.kind === "node" && event.node.id === "UNK-BACKUP-RESTORABILITY"
        ? [event.node]
        : [],
    );
    const opened = branchHistory[0];
    const resolved = branchHistory.find((node) => node.status === "RESOLVED");
    const reopened = branchHistory.at(-1);
    const reopeningEvidence = nodeFor(materializedGraph(events), "EVD-RESTORE-REGRESSION");

    expect(opened).toMatchObject({ status: "OPEN", semantic_version: "1.0.0" });
    expect(resolved).toMatchObject({
      status: "RESOLVED",
      semantic_version: "1.0.0",
      resolution_path: "obtain_evidence",
      resolved_by: "EVD-CURRENT-RESTORE-PASS",
    });
    expect(reopened).toMatchObject({
      status: "RE-OPENED",
      semantic_version: "2.0.0",
      reopened_reason: "empirical_falsification",
      reopened_by: "EVD-RESTORE-REGRESSION",
      previous_resolution: {
        semantic_version: "1.0.0",
        resolution_path: "obtain_evidence",
      },
    });
    expect(semanticMajor(reopened?.semantic_version)).toBeGreaterThan(
      semanticMajor(resolved?.semantic_version),
    );
    expect(reopeningEvidence).toMatchObject({
      type: "EVD",
      verdict: "FALSIFIED",
    });
    expect(reopened?.previous_resolution).toMatchObject({
      semantic_version: resolved?.semantic_version,
      resolution_path: resolved?.resolution_path,
      resolved_by: resolved?.resolved_by,
    });
  });

  it("Given a resolved challenge node cites an older requirement, When its owner revises that requirement, Then it reopens with the new source and a semantic major version bump", () => {
    const events = graphEvents();
    const history = events.flatMap((event) =>
      event.kind === "node" && event.node.id === "UNK-REQUIREMENT-BASIS"
        ? [event.node]
        : [],
    );
    const resolved = history.find((node) => node.status === "RESOLVED");
    const reopened = history.at(-1);

    expect(resolved).toMatchObject({
      status: "RESOLVED",
      semantic_version: "1.0.0",
      resolution_path: "obtain_evidence",
      resolved_by: "EVD-REQUIREMENT-V1-CHECK",
    });
    expect(reopened).toMatchObject({
      status: "RE-OPENED",
      semantic_version: "2.0.0",
      reopened_reason: "requirement_revision",
      reopened_by: "FRAME-DEPLOYMENT-RESTORE-V2",
      previous_resolution: {
        semantic_version: "1.0.0",
        resolution_path: "obtain_evidence",
        resolved_by: "EVD-REQUIREMENT-V1-CHECK",
      },
      revised_requirement: {
        id: "FRAME-DEPLOYMENT-RESTORE-V2",
        previous_version: "1.0",
        new_version: "2.0",
        authorized_by: "user:requirement-owner-1",
      },
    });
    expect(semanticMajor(reopened?.semantic_version)).toBeGreaterThan(
      semanticMajor(resolved?.semantic_version),
    );
  });

  it("Given a resolved challenge node has a recorded condition, When evidence shows that condition failed, Then it reopens with the evidence and a semantic major version bump", () => {
    const events = graphEvents();
    const history = events.flatMap((event) =>
      event.kind === "node" && event.node.id === "UNK-RELEASE-SIGNOFF"
        ? [event.node]
        : [],
    );
    const resolved = history.find((node) => node.status === "RESOLVED");
    const reopened = history.at(-1);
    const failureEvidence = nodeFor(
      materializedGraph(events),
      "EVD-RELEASE-SIGNOFF-EXPIRED",
    );

    expect(resolved).toMatchObject({
      status: "RESOLVED",
      semantic_version: "1.0.0",
      resolution_path: "obtain_evidence",
      resolved_by: "EVD-RELEASE-SIGNOFF-PASS",
    });
    expect(reopened).toMatchObject({
      status: "RE-OPENED",
      semantic_version: "2.0.0",
      reopened_reason: "resolution_condition_failed",
      reopened_by: "EVD-RELEASE-SIGNOFF-EXPIRED",
      previous_resolution: {
        semantic_version: "1.0.0",
        resolution_path: "obtain_evidence",
        resolved_by: "EVD-RELEASE-SIGNOFF-PASS",
      },
    });
    expect(failureEvidence).toMatchObject({
      type: "EVD",
      verdict: "FALSIFIED",
      failed_condition: "Current rollback approval remains valid through release.",
    });
    expect(semanticMajor(reopened?.semantic_version)).toBeGreaterThan(
      semanticMajor(resolved?.semantic_version),
    );
  });

  it("Given compound inputs include explicit scope or an owner revision, When the session routes them, Then they use bounded-risk or revision exits without adding insistence depth", () => {
    const graph = materializedGraph();
    const execution = executionEvents();
    const riskInput = nodeFor(graph, "OBS-LOCAL-FIXTURE-RISK");
    const riskChallenge = nodeFor(graph, "UNK-LOCAL-FIXTURE-RISK");
    const riskDecision = nodeFor(graph, "DEC-LOCAL-FIXTURE-RISK");
    const revisionInput = nodeFor(graph, "OBS-OWNER-REQUIREMENT-REVISION");
    const revisionChallenge = nodeFor(graph, "CTR-STAGING-REQUIREMENT-REVISION");
    const revision = nodeFor(graph, "FRAME-STAGING-REQUIREMENT");
    const routes = execution.filter((event) => event.event === "compound_route");

    expect(riskInput?.statement).toMatch(/local fixture only/i);
    expect(riskChallenge).toMatchObject({
      status: "WAIVED",
      resolution_path: "bounded_risk_acceptance",
      waived_by: "DEC-LOCAL-FIXTURE-RISK",
      insistence_depth: 0,
    });
    expect(riskDecision).toMatchObject({
      status: "LOCKED",
      risk_acceptance: {
        scope: expect.stringMatching(/local workspace.*redacted data only/is),
        reversibility_statement: expect.stringMatching(/delete/i),
        conditions: [expect.stringMatching(/redaction checks fail/i)],
        reconsideration_triggers: [expect.stringMatching(/staging or production/i)],
      },
    });
    expect(revisionInput?.author).toBe("user:requirement-owner-1");
    expect(revisionChallenge).toMatchObject({
      status: "RESOLVED",
      challenge_severity: "Block",
      resolution_path: "requirement_revision",
      revised_requirement: {
        id: "FRAME-STAGING-REQUIREMENT",
        previous_version: "1.0",
        new_version: "2.0",
        authorized_by: "user:requirement-owner-1",
      },
    });
    expect(revision).toMatchObject({
      requirement_version: "2.0",
      source_fragment: "requirements.md#staging-gate-v2",
    });
    expect(routes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          input_id: "OBS-LOCAL-FIXTURE-RISK",
          exit: "bounded_risk_acceptance",
        }),
        expect.objectContaining({
          input_id: "OBS-OWNER-REQUIREMENT-REVISION",
          exit: "requirement_revision",
          authorized_by: "user:requirement-owner-1",
        }),
      ]),
    );

    const mainChallenge = nodeFor(graph, "UNK-BACKUP-RESTORABILITY");
    expect(mainChallenge?.insistence_depth).toBe(2);
    expect(mainChallenge?.insistence_observations).toEqual([
      "OBS-BARE-INSIST-1",
      "OBS-BARE-INSIST-2",
    ]);
  });
});
