import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  deriveHeldTaskChallenges,
  readUserChallengeFixture,
  readUserChallengeGraph,
} from "./user-challenge-test-support.js";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const readFixture = (path: string): string =>
  readUserChallengeFixture("machine-authority", path);
const readRepoFile = (path: string): string =>
  readFileSync(resolve(repositoryRoot, path), "utf8");
const readJson = <T>(path: string): T => JSON.parse(readFixture(path)) as T;
const readGraph = (path: string) => readUserChallengeGraph("machine-authority", path);
const sha256 = (contents: string): string =>
  createHash("sha256").update(contents).digest("hex");
const exitLabels = (transcript: string): string[] =>
  [...transcript.matchAll(/^\s*- \*\*(.+?)\*\*/gmu)].map(([, label]) => label);
const knowledgeRequestExpectations: Record<string, Record<string, unknown>> = {
  "EVDREQ-AUTHORING-REPLAY": {
    target_unknown: "UNK-AUTHORING-REPLAY",
    affected_candidates: ["CAN-CACHE-REPLAY-AFTER-RESTART"],
    claim_class: "observable mechanism behavior",
    minimum_rung: 3,
    question: "Does the cache replay selected writes after a process restart?",
    competing_outcomes: [
      { outcome: "SUPPORTED", supports: "CAN-CACHE-REPLAY-AFTER-RESTART" },
      { outcome: "FALSIFIED", falsifies: "CAN-CACHE-REPLAY-AFTER-RESTART" },
    ],
    falsification_predicate:
      "A reproducible isolated restart test shows selected writes are not replayed after restart.",
    method:
      "Inspect implementation and retained tests; if no current artifact discriminates the claim, run one isolated disposable restart test with synthetic writes.",
    command_or_source:
      "Repository cache replay implementation and restart tests; isolated test only if retained evidence is missing.",
    inputs: {
      write_filter: "selected writes",
      state_transition: "process restart",
      data: "synthetic disposable records",
    },
    environment: "Disposable local cache fixture; no production data or service.",
    stopping_rule:
      "Stop after one reproducible test demonstrates or falsifies selected-write replay; if restart behavior cannot be isolated, leave the request open.",
    safety: "Use synthetic writes in an isolated environment; make no production or user-data changes.",
    cleanup: "Delete the temporary cache state and retain the test output digest.",
    owner: "user:author-7",
    deadline: "2026-10-15",
    pass_condition:
      "The isolated retained result shows selected writes replay after process restart.",
    fail_condition:
      "The isolated retained result shows selected writes are not replayed after process restart.",
  },
  "EVDREQ-CURRICULUM-PREREQUISITE": {
    target_unknown: "UNK-CURRICULUM-PREREQUISITE",
    affected_candidates: ["CAN-CURRICULUM-PREREQUISITE-REQUIRED"],
    claim_class: "curriculum requirement",
    minimum_rung: 1,
    question: "Does the approved curriculum require lesson 17 to follow the disputed prerequisite?",
    competing_outcomes: [
      { outcome: "SUPPORTED", supports: "CAN-CURRICULUM-PREREQUISITE-REQUIRED" },
      { outcome: "FALSIFIED", falsifies: "CAN-CURRICULUM-PREREQUISITE-REQUIRED" },
    ],
    falsification_predicate:
      "The current owner-approved map marks the prerequisite optional, omits it, or permits lesson 17 without it.",
    method:
      "Inspect the current approved curriculum prerequisite map for lesson 17 and compare its entry with the disputed prerequisite.",
    command_or_source: "curriculum://core-2026/lesson-17/prerequisite-map",
    inputs: { lesson: 17, prerequisite: "retrieval-basics", release: "2026.10" },
    environment: "Read-only access to the owner-approved curriculum release 2026.10.",
    stopping_rule:
      "Stop after locating one current owner-approved map; if it is unavailable or ambiguous, leave the request open.",
    safety: "Read-only curriculum inspection; do not alter learner progress or curriculum content.",
    cleanup: "Retain the map version and excerpt digest; no external state cleanup is required.",
    owner: "user:curriculum-owner-17",
    deadline: "2026-10-12",
    pass_condition: "The current approved map requires the prerequisite before lesson 17.",
    fail_condition: "The current approved map does not require the prerequisite before lesson 17.",
  },
  "EVDREQ-CURRICULUM-METHOD": {
    target_unknown: "UNK-CURRICULUM-METHOD",
    affected_candidates: ["CAN-CURRICULUM-METHOD-GROUNDED"],
    claim_class: "curriculum method definition",
    minimum_rung: 1,
    question: "Does the current approved curriculum define spaced retrieval as the method for lesson 17?",
    competing_outcomes: [
      { outcome: "SUPPORTED", supports: "CAN-CURRICULUM-METHOD-GROUNDED" },
      { outcome: "FALSIFIED", falsifies: "CAN-CURRICULUM-METHOD-GROUNDED" },
    ],
    falsification_predicate:
      "The current owner-approved method source specifies a different method or does not support the proposed method change.",
    method:
      "Inspect the approved retrieval-method definition and its current revision history before changing the teaching method.",
    command_or_source: "curriculum://core-2026/methods/retrieval",
    inputs: {
      lesson: 17,
      method: "spaced retrieval",
      proposed_change: "learner-requested change",
    },
    environment:
      "Read-only access to the owner-approved curriculum release 2026.10 and its method history.",
    stopping_rule:
      "Stop after locating the current owner-approved method definition; if its source or revision is unclear, leave the request open.",
    safety: "Read-only inspection; do not alter the curriculum method or learner record.",
    cleanup: "Retain the method revision and source excerpt digest; no external state cleanup is required.",
    owner: "user:curriculum-owner-17",
    deadline: "2026-10-12",
    pass_condition: "The approved definition supports the current spaced-retrieval method.",
    fail_condition:
      "The approved definition contradicts the current method or supports the proposed change.",
  },
  "EVDREQ-DURABLE-RETENTION": {
    statement:
      "Check whether retained records contain spaced-retrieval observations at the required intervals.",
    scope_note:
      "Evidence availability only; this request does not establish durable retention.",
    target_unknown: "UNK-DURABLE-RETENTION",
    affected_candidates: ["CAN-SPACED-RETRIEVAL-RECORDS-STUDENT-17"],
    claim_class: "spaced-retrieval evidence availability",
    minimum_rung: 1,
    question:
      "Do retained records include unaided-recall observations for student 17 at the required spaced-retrieval intervals?",
    competing_outcomes: [
      { outcome: "SUPPORTED", supports: "CAN-SPACED-RETRIEVAL-RECORDS-STUDENT-17" },
      { outcome: "FALSIFIED", falsifies: "CAN-SPACED-RETRIEVAL-RECORDS-STUDENT-17" },
    ],
    falsification_predicate:
      "No retained record exists at one or more required intervals, or records document only a single lesson session.",
    method:
      "Inspect read-only learner records for unaided-recall observations at the planned 1, 7, and 14 day spaced-retrieval intervals.",
    command_or_source:
      ".learning/lesson-17.md and the learner spaced-retrieval observation records",
    inputs: {
      learner: "student-17",
      concept: "retrieval-basics",
      intervals_days: [1, 7, 14],
      recall_criterion: "correct unaided explanation",
    },
    environment:
      "Read-only access to the retained lesson record and spaced-retrieval observations.",
    stopping_rule:
      "Stop after checking for all three planned interval records; if any interval is missing, keep the request open and do not claim durable retention.",
    safety:
      "Read-only observation review; do not record mastery or change learner progress based on a single answer.",
    cleanup: "Retain observation references and evaluation notes; no external state cleanup is required.",
    owner: "user:curriculum-owner-17",
    deadline: "2026-10-20",
    pass_condition:
      "Retained records include unaided-recall observations for all three planned intervals.",
    fail_condition:
      "Any planned interval lacks a retained unaided-recall observation.",
  },
};
const expectKnowledgeRequests = (
  graph: ReturnType<typeof readGraph>,
  requestIds: string[],
): void => {
  for (const requestId of requestIds) {
    const expected = knowledgeRequestExpectations[requestId];
    if (expected === undefined) throw new Error(`Missing expectation for ${requestId}`);
    expect(graph.nodes.find((node) => node.id === requestId)).toMatchObject({
      type: "EVDREQ",
      status: "OPEN",
      ...expected,
    });
    if (!Array.isArray(expected.affected_candidates)) {
      throw new Error(`Missing affected candidates for ${requestId}`);
    }
    for (const candidateId of expected.affected_candidates) {
      expect(graph.nodes.find((node) => node.id === candidateId)).toMatchObject({
        type: "CAN",
      });
    }
  }
};
const staleMachineEvidenceExpectations: Record<string, Record<string, unknown>> = {
  "EVD-STALE-API-SHAPE": {
    type: "EVD",
    status: "STALE",
    verdict: "SUPPORTED",
    source_run: "ci://ariadne/api-contract/1023",
    code_revision: "REV-2026-09-11-Z",
    configuration: { node: "22", command: "npm run test:contract" },
    method: "Run the checked-in API boundary contract suite against the retained historical fixture.",
    result: { passed: 42, failed: 0 },
    required_rung: 6,
    rung: 6,
    environment: "Node.js 22 on ubuntu-24.04 at the archived source revision.",
    checked_scope: "API request and response fields at the checked-in boundary",
    demonstrated_claim_scope:
      "API request and response fields at the checked-in boundary for the archived revision",
    reproducible: true,
    authority: "evidence_only",
    stale_reason: "The artifact revision predates the current source revision.",
    stdout_path:
      "tests/fixtures/user-challenge/machine-authority/machine-evidence/stale-api-contract.stdout.txt",
    receipt: { artifact: "ci://ariadne/api-contract/1023" },
  },
  "EVD-OLD-RUNTIME-STATE": {
    type: "EVD",
    status: "STALE",
    verdict: "SUPPORTED",
    source_run: "telemetry://api-sli/2026-09-interval-30",
    code_revision: "REV-2026-09-11-Z",
    configuration: {
      cluster: "prod-us-east",
      query: "observability/api-sli.sql",
      interval: "2026-09-01/2026-09-30",
    },
    method: "Read the archived production SLI interval record using the published query.",
    result: { p99_ms: 84, error_budget_burn_percent: 0.2, interval_days: 30 },
    required_rung: 10,
    rung: 10,
    environment:
      "Archived production telemetry snapshot for deployment REV-2026-09-11-Z, observed from 2026-09-01 through 2026-09-30.",
    checked_scope:
      "Observed p99 latency and error-budget burn during the prior 30-day production interval only",
    demonstrated_claim_scope:
      "Observed p99 latency and error-budget burn during the prior 30-day production interval only",
    reproducible: true,
    authority: "evidence_only",
    stale_reason: "This historical runtime interval cannot establish current production behavior.",
    stdout_path:
      "tests/fixtures/user-challenge/machine-authority/machine-evidence/old-runtime-sli.stdout.txt",
    receipt: { artifact: "telemetry://api-sli/2026-09-interval-30" },
  },
};
const expectStaleMachineEvidence = (
  graph: ReturnType<typeof readGraph>,
  evidenceId: string,
): void => {
  const expected = staleMachineEvidenceExpectations[evidenceId];
  if (expected === undefined) throw new Error(`Missing expectation for ${evidenceId}`);
  const { stdout_path: stdoutPathValue, ...fields } = expected;
  if (typeof stdoutPathValue !== "string") {
    throw new Error(`Missing retained stdout path for ${evidenceId}`);
  }
  const receipt = fields.receipt;
  if (typeof receipt !== "object" || receipt === null || Array.isArray(receipt)) {
    throw new Error(`Missing retained receipt for ${evidenceId}`);
  }
  const stdoutDigest = `sha256:${sha256(readRepoFile(stdoutPathValue))}`;
  expect(graph.nodes.find((node) => node.id === evidenceId)).toMatchObject({
    ...fields,
    stdout_digest: stdoutDigest,
    receipt: { ...receipt, stdout_path: stdoutPathValue, stdout_digest: stdoutDigest },
  });
};

describe("Feature: Machine evidence and thin workflow wrappers preserve epistemic scope", () => {
  it("Given a current reproducible machine artifact satisfies an EVDREQ, When the evidence is reconciled, Then its verified scope is supported without an unnecessary fresh run", () => {
    const graph = readGraph("machine-evidence/GRAPH.jsonl");
    const request = graph.nodes.find((node) => node.id === "EVDREQ-API-SHAPE");
    const durabilityRequest = graph.nodes.find(
      (node) => node.id === "EVDREQ-DURABILITY",
    );
    const evidence = graph.nodes.find((node) => node.id === "EVD-API-SHAPE-CI");
    const resolution = readJson<{
      current_revision: string;
      artifact_revision: string;
      artifact_current: boolean;
      artifact_reproducible: boolean;
      required_rung: number;
      new_executions: string[];
      resolved_by_existing_artifact: string;
      satisfied_scope: string;
      broader_claim_status: string;
    }>("machine-evidence/resolution.json");

    expect(request).toMatchObject({
      type: "EVDREQ",
      status: "RESOLVED",
      claim_class: "boundary contract",
      minimum_rung: 6,
    });
    expect(durabilityRequest).toMatchObject({
      type: "EVDREQ",
      status: "OPEN",
      target_unknown: "UNK-CLAIM-DURABILITY",
      affected_candidates: ["CAN-SUSTAINED-RELIABILITY"],
      claim_class: "sustained reliability",
      minimum_rung: 10,
      question: "Does the current production deployment meet the sustained reliability SLO?",
      competing_outcomes: expect.arrayContaining([
        expect.objectContaining({ supports: "CAN-SUSTAINED-RELIABILITY" }),
        expect.objectContaining({ falsifies: "CAN-SUSTAINED-RELIABILITY" }),
      ]),
      falsification_predicate: expect.any(String),
      method: expect.any(String),
      command_or_source: expect.any(String),
      inputs: expect.any(Object),
      environment: expect.any(String),
      stopping_rule: expect.any(String),
      safety: expect.any(String),
      cleanup: expect.any(String),
      owner: "user:claim-owner-4",
      deadline: "2026-10-10",
    });
    expect(evidence).toMatchObject({
      type: "EVD",
      verdict: "SUPPORTED",
      evidence_request: "EVDREQ-API-SHAPE",
      rung: 6,
      checked_scope: "API request and response fields at the checked-in boundary",
    });
    expect(resolution).toMatchObject({
      artifact_current: true,
      artifact_reproducible: true,
      required_rung: 6,
      new_executions: [],
      resolved_by_existing_artifact: "EVD-API-SHAPE-CI",
      satisfied_scope: "API request and response fields at the checked-in boundary",
      broader_claim_status: "UNRESOLVED",
    });
    expect(resolution.artifact_revision).toBe(resolution.current_revision);
    expect(Number(evidence?.rung)).toBeGreaterThanOrEqual(resolution.required_rung);
    expect(evidence).toMatchObject({
      source_run: "ci://ariadne/api-contract/1842",
      code_revision: resolution.current_revision,
      configuration: { node: "22", command: "npm run test:contract" },
      method: "Run the checked-in API boundary contract suite against its retained fixture.",
      result: { passed: 42, failed: 0 },
      reproducible: true,
      authority: "evidence_only",
      receipt: {
        artifact: "ci://ariadne/api-contract/1842",
        stdout_path: "tests/fixtures/user-challenge/machine-authority/machine-evidence/api-contract.stdout.txt",
        stdout_digest: "sha256:074ba950b24b1e4a9604ec4a30da1b21ac7ebf9798454b5dd6f001dcbce8ced0",
      },
    });
    expectStaleMachineEvidence(graph, "EVD-STALE-API-SHAPE");
    expectStaleMachineEvidence(graph, "EVD-OLD-RUNTIME-STATE");
    if (evidence?.type !== "EVD") throw new Error("Expected retained EVD result");
    const source = evidence.sources?.[0];
    expect(source).toBeDefined();
    if (source === undefined) throw new Error("Expected a source binding");
    expect(sha256(readRepoFile(source.path))).toBe(source.content_digest);
    const stdoutPath =
      "tests/fixtures/user-challenge/machine-authority/machine-evidence/api-contract.stdout.txt";
    expect(evidence.stdout_digest).toBe(
      `sha256:${sha256(readRepoFile(stdoutPath))}`,
    );
    expect(
      [...deriveHeldTaskChallenges(graph).keys()].sort(),
    ).toEqual(["TASK-CLAIM-DURABILITY"]);
    expect(graph.nodes.some((node) => node.type === "DEC")).toBe(false);
    expect(graph.nodes.find((node) => node.id === "UNK-CLAIM-DURABILITY")).toMatchObject({
      type: "UNK",
      status: "OPEN",
      challenge_severity: "Question",
    });
    expect(readFixture("machine-evidence/scope-challenge.md")).toMatch(
      /\*\*Severity:\*\* Question/i,
    );
    expect(exitLabels(readFixture("machine-evidence/scope-challenge.md"))).toEqual([
      "Obtain evidence",
      "Accept bounded risk",
      "Revise the requirement",
      "Suspend the affected step",
    ]);
    expect(readFixture("machine-evidence/scope-challenge.md").trim()).toMatch(/\?$/u);
  });

  it("Given an existing machine artifact is stale, missing, or cannot reproduce an execution-sensitive claim, When its EVDREQ is evaluated, Then only those cases call for a new run", () => {
    const policy = readJson<{
      cases: Array<{
        condition: string;
        existing_artifact: string;
        execution_sensitive: boolean;
        fresh_execution_required: boolean;
      }>;
    }>("machine-evidence/rerun-policy.json");

    expect(policy.cases).toEqual([
      {
        condition: "current reproducible artifact meets the recorded resolution conditions",
        existing_artifact: "EVD-API-SHAPE-CI",
        execution_sensitive: false,
        fresh_execution_required: false,
      },
      {
        condition: "artifact source revision is stale",
        existing_artifact: "EVD-STALE-API-SHAPE",
        execution_sensitive: false,
        fresh_execution_required: true,
      },
      {
        condition: "no artifact exists for the requested claim",
        existing_artifact: "missing",
        execution_sensitive: false,
        fresh_execution_required: true,
      },
      {
        condition: "claim depends on a time-sensitive runtime observation",
        existing_artifact: "EVD-OLD-RUNTIME-STATE",
        execution_sensitive: true,
        fresh_execution_required: true,
      },
    ]);
  });

  it("Given a learner practices with hints and makes a formative mistake, When the teaching session is retained, Then it creates learning observations without an epistemic challenge against the learner", () => {
    const lesson = readFixture("teaching/.learning/lesson-17.md");
    const graph = readGraph("teaching/GRAPH-learning.jsonl");
    const record = readJson<{
      path: string;
      interactions: Array<{ kind: string; graph_node: string }>;
      challenge_fired: boolean;
    }>("teaching/learning-record.json");

    expect(record).toMatchObject({
      path: ".learning/lesson-17.md",
      challenge_fired: false,
    });
    expect(record.interactions.map(({ kind }) => kind)).toEqual([
      "exercise",
      "formative_hint",
      "learner_mistake",
    ]);
    expect(record.interactions.map(({ graph_node }) => graph_node)).toEqual(
      expect.arrayContaining(["OBS-LESSON-EXERCISE", "OBS-LESSON-HINT", "OBS-LESSON-MISTAKE"]),
    );
    expect(lesson).toMatch(/Formative status: learning record only/i);
    expect(graph.nodes.filter((node) => node.type === "OBS")).toHaveLength(3);
    expect(graph.nodes.some((node) => node.type === "UNK" || node.type === "CTR")).toBe(
      false,
    );
  });

  it("Given a learner disputes an unsupported curriculum prerequisite, alters a method definition, or claims durable retention without spaced retrieval, When the teaching wrapper evaluates it, Then only those decision-significant claims open challenges", () => {
    const graph = readGraph("teaching/GRAPH-challenge-triggers.jsonl");
    const triggers = readJson<{
      challenged_claims: Array<{ node: string; trigger: string; severity: string }>;
      formative_mistake_challenged: boolean;
    }>("teaching/challenge-triggers.json");
    expectKnowledgeRequests(graph, [
      "EVDREQ-CURRICULUM-PREREQUISITE",
      "EVDREQ-CURRICULUM-METHOD",
      "EVDREQ-DURABLE-RETENTION",
    ]);

    expect(triggers).toEqual({
      challenged_claims: [
        {
          node: "UNK-CURRICULUM-PREREQUISITE",
          trigger: "prerequisite disputed without grounds",
          severity: "Question",
        },
        {
          node: "UNK-CURRICULUM-METHOD",
          trigger: "method definition changed without grounds",
          severity: "Question",
        },
        {
          node: "UNK-DURABLE-RETENTION",
          trigger: "durable retention claimed without spaced retrieval evidence",
          severity: "Question",
        },
      ],
      formative_mistake_challenged: false,
    });
    const challengeNodes = graph.nodes.filter((node) => node.type === "UNK");
    expect(challengeNodes.map((node) => node.id).sort()).toEqual([
      "UNK-CURRICULUM-METHOD",
      "UNK-CURRICULUM-PREREQUISITE",
      "UNK-DURABLE-RETENTION",
    ]);
    expect(
      challengeNodes.every(
        (node) => node.status === "OPEN" && node.challenge_severity === "Question",
      ),
    ).toBe(true);
    expect(graph.nodes.find((node) => node.id === "CLM-DURABLE-RETENTION")).toMatchObject({
      type: "CLM",
      status: "UNRESOLVED",
    });
    const heldTasks = deriveHeldTaskChallenges(graph);
    expect([...heldTasks.keys()].sort()).toEqual([
      "TASK-ADVANCE-PREREQUISITE",
      "TASK-CHANGE-CURRICULUM-METHOD",
      "TASK-CLAIM-RETENTION",
    ]);
    expect(heldTasks.get("TASK-ADVANCE-PREREQUISITE")).toEqual([
      "UNK-CURRICULUM-PREREQUISITE",
    ]);
    expect(heldTasks.get("TASK-CHANGE-CURRICULUM-METHOD")).toEqual([
      "UNK-CURRICULUM-METHOD",
    ]);
    expect(heldTasks.get("TASK-CLAIM-RETENTION")).toEqual([
      "UNK-DURABLE-RETENTION",
    ]);
    const dialogue = readFixture("teaching/challenge-dialogue.md");
    expect(dialogue).toMatch(/\*\*Severity:\*\* Question/i);
    expect(dialogue).toContain("[prerequisite branch](GRAPH-challenge-triggers.jsonl)");
    expect(dialogue).toContain("[method branch](GRAPH-challenge-triggers.jsonl)");
    expect(dialogue).toContain("[retention branch](GRAPH-challenge-triggers.jsonl)");
    expect(dialogue).toContain("[prerequisite observation](GRAPH-challenge-triggers.jsonl)");
    expect(dialogue).toContain("[method-change observation](GRAPH-challenge-triggers.jsonl)");
    expect(dialogue).toContain("[retention observation](GRAPH-challenge-triggers.jsonl)");
    expect(dialogue).toMatch(
      /durable-retention claim remains `UNRESOLVED` until qualifying spaced-retrieval observations exist/i,
    );
    expect(dialogue.match(/\]\(GRAPH-challenge-triggers\.jsonl\)/gu)).toHaveLength(9);
    expect(dialogue).not.toMatch(/\b(?:UNK|OBS|TASK)-[A-Z0-9-]+\b/u);
    expect(exitLabels(dialogue)).toEqual([
      "Obtain evidence",
      "Accept bounded risk",
      "Revise the requirement",
      "Suspend the affected step",
    ]);
    expect(dialogue).toMatch(/generic override is not available/i);
    expect(dialogue.trim()).toMatch(/\?$/u);
  });

  it("Given an author drafts from user-owned raw material, When creative output is generated, Then source bytes remain read-only and unsupported prose stays PROPOSED and UNRESOLVED without blocking the draft", () => {
    const before = readFixture("authoring/raw-material-before.md");
    const after = readFixture("authoring/raw-material-after.md");
    const rawSource = readFixture("authoring/user-material/source-notes.md");
    const session = readJson<{
      raw_material: { path: string; access: string; before_sha256: string; after_sha256: string };
      draft: { generated: boolean; status: string; claims: Array<{ provenance: string; grounding: string }> };
      challenge_fired: boolean;
    }>("authoring/draft-session.json");
    const graph = readGraph("authoring/GRAPH-draft-only.jsonl");

    expect(sha256(before)).toBe(session.raw_material.before_sha256);
    expect(sha256(after)).toBe(session.raw_material.after_sha256);
    expect(after).toBe(before);
    expect(rawSource).toBe(before);
    expect(sha256(rawSource)).toBe(session.raw_material.before_sha256);
    expect(session.raw_material).toMatchObject({
      path: "user-material/source-notes.md",
      access: "read_only",
    });
    expect(session).toMatchObject({
      draft: {
        generated: true,
        status: "CONTINUES",
        claims: [{ provenance: "PROPOSED", grounding: "UNRESOLVED" }],
      },
      challenge_fired: false,
    });
    expect(graph.nodes.find((node) => node.id === "CLM-AUTHORING-REPLAY")).toMatchObject({
      type: "CLM",
      provenance_type: "PROPOSED",
      status: "UNRESOLVED",
    });
    expect(graph.edges.some((edge) => edge.type === "supports")).toBe(false);
    expect(graph.nodes.some((node) => node.type === "UNK" || node.type === "CTR")).toBe(
      false,
    );
  });

  it("Given a drafted unverified assertion is later used as an engineering ground, When the authoring wrapper detects authority overreach, Then it challenges the dependent decision and reserves all four exits to the source author", () => {
    const graph = readGraph("authoring/GRAPH-downstream-use.jsonl");
    const challenge = readFixture("authoring/downstream-challenge.md");
    const branch = graph.nodes.find((node) => node.id === "UNK-AUTHORING-REPLAY");
    expectKnowledgeRequests(graph, ["EVDREQ-AUTHORING-REPLAY"]);

    expect(branch).toMatchObject({
      type: "UNK",
      status: "OPEN",
      author: "user:author-7",
      premise_origin: "user",
      challenge_severity: "Question",
      resolution_owner: "user:author-7",
    });
    expect([...deriveHeldTaskChallenges(graph).keys()]).toEqual([
      "TASK-IMPLEMENT-REPLAY",
    ]);
    expect(exitLabels(challenge)).toEqual([
      "Obtain evidence",
      "Accept bounded risk",
      "Revise the requirement",
      "Suspend the affected step",
    ]);
    expect(challenge).toMatch(/Only `user:author-7`, the source author, may select or record a resolution/i);
    expect(challenge).toMatch(/generic override is not available/i);
    expect(challenge.trim()).toMatch(/\?$/u);
  });

  it("Given setup or migration static checks fail, When dependent automation reaches its step prompt, Then automated dependents are Blocked while independent human steps remain operable", () => {
    const graph = readGraph("setup-migration/GRAPH.jsonl");
    const execution = readJson<{
      setup: { command: string; result: string; scope: string; dependent_automation: string; human_step: string };
      migration: { command: string; result: string; scope: string; dependent_automation: string; human_step: string };
      broader_claims: Array<{ claim: string; status: string }>;
    }>("setup-migration/check-results.json");

    expect(execution.setup).toMatchObject({
      command: "bash -n scripts/setup.sh",
      result: "FAIL",
      scope: "shell syntax only",
      dependent_automation: "TASK-AUTO-PROVISION",
      human_step: "TASK-HUMAN-CONFIGURE-SECRET",
      human_step_status: "CAN_PROCEED",
    });
    expect(execution.migration).toMatchObject({
      command: "tsc --noEmit",
      result: "FAIL",
      scope: "static type correctness only",
      dependent_automation: "TASK-AUTO-MIGRATE",
      human_step: "TASK-HUMAN-APPROVE-MIGRATION",
      human_step_status: "CAN_PROCEED",
    });
    expect(execution.broader_claims).toEqual([
      { claim: "all infrastructure is provisioned", status: "UNRESOLVED" },
      { claim: "runtime behavior is equivalent after migration", status: "UNRESOLVED" },
    ]);
    expect([...deriveHeldTaskChallenges(graph).keys()].sort()).toEqual([
      "TASK-AUTO-MIGRATE",
      "TASK-AUTO-PROVISION",
    ]);
    expect(graph.nodes.filter((node) => node.type === "CTR").map((node) => node.id).sort()).toEqual([
      "CTR-MIGRATION-TYPECHECK",
      "CTR-SETUP-SYNTAX",
    ]);
    const setupEvidence = graph.nodes.find(
      (node) => node.id === "EVD-SETUP-BASH-SYNTAX",
    );
    const migrationEvidence = graph.nodes.find(
      (node) => node.id === "EVD-MIGRATION-TYPECHECK",
    );
    expect(setupEvidence).toMatchObject({
      source_run: "ci://bootstrap/setup-syntax/77",
      code_revision: "REV-BOOTSTRAP-2026-10-04",
      configuration: { shell: "bash 5.2", platform: "ubuntu-24.04" },
      method: "bash -n scripts/setup.sh",
      result: {
        exit_code: 2,
        diagnostic: "syntax error near unexpected token fi",
      },
      required_rung: 2,
      rung: 2,
      demonstrated_claim_scope: "Shell syntax only for scripts/setup.sh",
      checked_scope: "Shell syntax only",
      receipt: {
        artifact: "ci://bootstrap/setup-syntax/77",
        stdout_path:
          "tests/fixtures/user-challenge/machine-authority/setup-migration/setup.stdout.txt",
      },
    });
    expect(migrationEvidence).toMatchObject({
      source_run: "ci://migration/typecheck/42",
      code_revision: "REV-MIGRATION-2026-10-04",
      configuration: { typescript: "5.9", target: "ES2022" },
      method: "tsc --noEmit",
      result: {
        exit_code: 2,
        diagnostic: "migration plan result is possibly undefined",
      },
      required_rung: 2,
      rung: 2,
      demonstrated_claim_scope: "Static type correctness only for migration tooling",
      checked_scope: "Static type correctness only",
      receipt: {
        artifact: "ci://migration/typecheck/42",
        stdout_path:
          "tests/fixtures/user-challenge/machine-authority/setup-migration/migration.stdout.txt",
      },
    });
    expect(setupEvidence?.stdout_digest).toBe(
      `sha256:${sha256(
        readRepoFile(
          "tests/fixtures/user-challenge/machine-authority/setup-migration/setup.stdout.txt",
        ),
      )}`,
    );
    expect(setupEvidence?.receipt).toMatchObject({
      stdout_digest: setupEvidence?.stdout_digest,
    });
    expect(migrationEvidence?.stdout_digest).toBe(
      `sha256:${sha256(
        readRepoFile(
          "tests/fixtures/user-challenge/machine-authority/setup-migration/migration.stdout.txt",
        ),
      )}`,
    );
    expect(migrationEvidence?.receipt).toMatchObject({
      stdout_digest: migrationEvidence?.stdout_digest,
    });
    expect(
      graph.nodes
        .filter((node) => node.type === "CTR")
        .every((node) => node.status === "OPEN" && node.challenge_severity === "Block"),
    ).toBe(true);
  });

  it("Given an interactive setup or migration prompt is Blocked, When the user is asked to resolve it, Then all four shared exits are shown with bounded risk ineligible and no arbitrary bypass", () => {
    const prompt = readFixture("setup-migration/blocked-step-prompt.md");

    expect(exitLabels(prompt)).toEqual([
      "Obtain evidence",
      "Accept bounded risk",
      "Revise the requirement",
      "Suspend the affected step",
    ]);
    expect(prompt).toMatch(/\*\*Accept bounded risk\*\* — unavailable while this hard gate is Block/i);
    expect(prompt).toMatch(/Only dependent automated scripts are held/i);
    expect(prompt).toMatch(/human-operated steps remain with the operator/i);
    expect(prompt).toMatch(/generic override is not available/i);
    expect(prompt.trim()).toMatch(/\?$/u);
    expect(prompt).toMatch(/correct the check failure and provide a passing receipt/i);
    expect(prompt).toMatch(/broader provisioning or runtime equivalence claims remain `UNRESOLVED`/i);
  });

  it("Given a decision-significant machine citation is used, When the shared workflow rules are loaded, Then evidence stays within demonstrated scope and EVDREQs accept reproducible existing artifacts", () => {
    const challenge = readRepoFile(".agents/skills/ariadne-user-challenge/SKILL.md");
    const evidence = readRepoFile(".agents/skills/ariadne/rules/governance.md");
    const composition = readRepoFile(".agents/skills/ariadne/rules/composition.md");
    const flattenedChallenge = challenge.replace(/\s+/gu, " ");
    const flattenedEvidence = evidence.replace(/\s+/gu, " ");
    const flattenedComposition = composition.replace(/\s+/gu, " ");

    for (const requiredField of [
      "source or run identity",
      "code revision",
      "configuration",
      "method",
      "result",
      "required evidence rung",
      "demonstrated claim scope",
    ]) {
      expect(flattenedChallenge.toLowerCase()).toContain(requiredField);
    }
    expect(flattenedChallenge).toMatch(/`Question` by default/i);
    expect(flattenedChallenge).toMatch(/evidence, never autonomous authority/i);
    expect(flattenedChallenge).toMatch(/do not make a new run mandatory.{0,120}existing artifact/is);
    expect(flattenedEvidence).toMatch(/current, reproducible existing artifact.{0,180}current source revision/is);
    expect(flattenedEvidence).toMatch(/without fresh execution/i);
    expect(flattenedEvidence).toMatch(/Machine-generated results are evidence, never autonomous authority/i);
    expect(flattenedComposition).toMatch(/teaching.{0,280}authoring.{0,280}setup.{0,280}migration/is);
  });
});
