import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FileAnalysisArtifactStore } from "../../src/metis/composition/store.js";
import {
  getCompositionStatus,
  prepareStage,
  submitStage,
} from "../../src/metis/composition/coordinator.js";
import {
  aggregateTrialResults,
  computeHostConfigDigest,
  deriveTrialRequests,
  type ExecutionReceipt,
  type HostConfig,
  type QualitativeReceipt,
} from "../../src/metis/composition/trial-receipts.js";
import {
  WORKFLOW_QUALITY_DIMENSIONS,
  analyzeWorkflowSelection,
  freezeWorkflowTrialPlan,
  type QualityComparisonSet,
  type WorkflowQualityDimensionPolicy,
  type WorkflowTrialPlan,
} from "../../src/metis/composition/workflow-selection.js";
import {
  compileWorkflowCandidateArtifact,
  compileWorkflowProposal,
  type SourcePracticeAccounting,
  type WorkflowCandidateSet,
  type WorkflowProposalInput,
} from "../../src/metis/composition/workflow-proposals.js";
import type { ObjectRef, RunStatus, WorkSubmission } from "../../src/metis/composition/types.js";

const ALPHA_ATOM = "atom:alpha:core";
const ALPHA_OBLIGATION = "ob:alpha:req";
const BETA_ATOM = "atom:beta:core";
const BETA_OBLIGATION = "ob:beta:req";
const TASK_ID = "task:routine-engineering";
const HOST: HostConfig = {
  host_id: "host:selection-tests",
  model: "test-model-4",
  provider: "test-provider",
  configuration: { env_fingerprint: "linux-x64-v1" },
};
const HOST_CONFIG_DIGEST = computeHostConfigDigest(HOST);

interface Scores {
  task_correctness: number;
  task_adequacy: number;
  instruction_gate_compliance: number;
  compatibility: number;
  tokens_used: number;
  transition_burden: number;
}

interface CandidateScenario {
  id: string;
  scores: Scores;
  rung?: number;
  hard_constraint?: "pass" | "fail";
  uncertain_dimension?: "task_adequacy" | "instruction_gate_compliance" | "compatibility";
}

interface Scenario {
  baseline: Scores;
  candidates: CandidateScenario[];
}

const BASELINE_SCORES: Scores = {
  task_correctness: 0.6,
  task_adequacy: 0.6,
  instruction_gate_compliance: 0.6,
  compatibility: 0.6,
  tokens_used: 1200,
  transition_burden: 9,
};

function digest(seed: string): string {
  return createHash("sha256").update(seed).digest("hex");
}

function sourceRevision(frameworkId: string, slug: string): RunStatus["sources"][number] {
  return {
    framework_id: frameworkId,
    framework_slug: slug,
    commit_sha: "a".repeat(40),
    tree_hash: "b".repeat(40),
    snapshot_digest: digest(`${frameworkId}:snapshot`),
    manifest_digest: digest(`${frameworkId}:manifest`),
    archive_digest: digest(`${frameworkId}:archive`),
    discovery_config_version: "1.0.0",
    repository_locator: `https://example.test/${slug}.git`,
  };
}

function practiceAccounting(): Record<string, SourcePracticeAccounting> {
  return {
    [ALPHA_ATOM]: {
      source_practice_id: ALPHA_ATOM,
      source_framework: "fmk:alpha",
      disposition: "retained",
      rationale: "Alpha planning discipline stays in the default route.",
      source_contribution_refs: [ALPHA_ATOM],
    },
    [ALPHA_OBLIGATION]: {
      source_practice_id: ALPHA_OBLIGATION,
      source_framework: "fmk:alpha",
      disposition: "retained",
      rationale: "Alpha planning obligation remains a mandatory contribution.",
      source_contribution_refs: [ALPHA_OBLIGATION],
    },
    [BETA_ATOM]: {
      source_practice_id: BETA_ATOM,
      source_framework: "fmk:beta",
      disposition: "combined",
      rationale: "Beta execution discipline combines with the shared build phase.",
      source_contribution_refs: [BETA_ATOM],
    },
    [BETA_OBLIGATION]: {
      source_practice_id: BETA_OBLIGATION,
      source_framework: "fmk:beta",
      disposition: "combined",
      rationale: "Beta execution obligation combines with the shared build phase.",
      source_contribution_refs: [BETA_OBLIGATION],
    },
  };
}

function candidateInput(id: string, rung = 1): WorkflowProposalInput {
  return {
    candidate_id: id,
    name: `Candidate ${id}`,
    description: `Whole workflow candidate ${id} over the accepted capabilities`,
    entry_phase_id: "plan",
    terminal_phase_ids: ["review"],
    phases: [
      {
        phase_id: "plan",
        name: "Plan",
        description: "Plan the accepted engineering task",
        active_bundle_ref: "bundle:core",
        evidentiary_rung: rung,
        input_pointers: ["TASK_PROMPT"],
        output_pointers: ["PLAN_POINTER"],
        mode_bindings: [{ mode_id: "mode:core", is_default: true }],
      },
      {
        phase_id: "build",
        name: "Build",
        description: "Build the planned change",
        active_bundle_ref: "bundle:core",
        evidentiary_rung: rung,
        input_pointers: ["PLAN_POINTER"],
        output_pointers: ["DIFF_RANGE"],
        mode_bindings: [{ mode_id: "mode:core", is_default: true }],
      },
      {
        phase_id: "review",
        name: "Review",
        description: "Review the change against the mandatory gate",
        active_bundle_ref: "bundle:core",
        evidentiary_rung: rung,
        input_pointers: ["DIFF_RANGE"],
        output_pointers: [],
        mode_bindings: [{ mode_id: "mode:core", is_default: true }],
        gate: { kind: "review", mandatory: true },
      },
    ],
    transitions: [
      { from_phase: "plan", target_phase: "build", condition: "ON_SUCCESS", required_output_pointers: ["PLAN_POINTER"] },
      { from_phase: "build", target_phase: "review", condition: "ON_SUCCESS", required_output_pointers: ["DIFF_RANGE"] },
    ],
    bypasses: [],
    recovery_loops: [],
    practice_accounting: practiceAccounting(),
    edit_plan: {
      added_phases: [],
      split_phases: [],
      combined_phases: [],
      removed_phases: [],
      reordered_phases: [],
    },
  };
}

const QUALITY_DIMENSIONS: WorkflowQualityDimensionPolicy[] = [
  { dimension_id: "compatibility", source: "qualitative", key: "compatibility", direction: "higher_is_better", non_compensatory: false },
  { dimension_id: "instruction_gate_compliance", source: "qualitative", key: "instruction_gate_compliance", direction: "higher_is_better", non_compensatory: true },
  { dimension_id: "resource_use", source: "metric", key: "tokens_used", unit: "tokens", direction: "lower_is_better", non_compensatory: false },
  { dimension_id: "task_adequacy", source: "qualitative", key: "task_adequacy", direction: "higher_is_better", non_compensatory: false },
  { dimension_id: "task_correctness", source: "metric", key: "task_correctness", unit: "score", direction: "higher_is_better", non_compensatory: true },
  { dimension_id: "transition_burden", source: "metric", key: "transition_burden", unit: "steps", direction: "lower_is_better", non_compensatory: false },
];

function freezePlan(
  candidate: WorkflowCandidateSet["candidates"][number],
  baselineRef: ObjectRef,
): WorkflowTrialPlan {
  return freezeWorkflowTrialPlan({
    track: "universal-quality",
    claim_refs: ["clm:universal-workflow-quality"],
    baseline_artifact_set_ref: baselineRef,
    candidate_artifact_set_ref: candidate.artifact_ref,
    tasks: [{
      task_id: TASK_ID,
      task_digest: digest("task"),
      fixture_digest: digest("fixture"),
      checker_digest: digest("checker"),
      rubric_digest: digest("rubric"),
    }],
    applicability: [
      { subject_ref: candidate.artifact_ref, applicable: true },
      { subject_ref: baselineRef, applicable: true },
    ],
    hard_constraints: ["no_fatal_violations"],
    host_config_digest: HOST_CONFIG_DIGEST,
    seed_schedule: [11, 12],
    iteration_schedule: [1],
    metrics_thresholds: {
      task_correctness: { max: 1, unit: "score" },
      tokens_used: { max: 100000, unit: "tokens" },
      transition_burden: { max: 100, unit: "steps" },
    },
    confidence_stopping_rule: { rule_name: "fixed-two-replicates", min_samples: 2, max_samples: 2, target_precision: 0 },
    host_config: HOST,
    quality_dimensions: QUALITY_DIMENSIONS,
  });
}

function executionReceipt(
  request: ReturnType<typeof deriveTrialRequests>[number],
  plan: WorkflowTrialPlan,
  scores: Scores,
  artifacts: { trace: string; checker: string },
): ExecutionReceipt {
  return {
    schema_version: "2.0.0",
    receipt_id: `exec:${request.trial_id.slice(0, 12)}`,
    trial_id: request.trial_id,
    plan_digest: plan.plan_digest,
    track: "universal-quality",
    subject_ref: request.subject_ref,
    host_identity: { host_id: HOST.host_id, trust_boundary: "verified_host" },
    loaded_definitions: [{ ref: request.subject_ref, definition_id: request.subject_ref.id, digest: request.subject_ref.revision }],
    environment: { runtime: "node-26", platform: "linux", env_fingerprint: "linux-x64-v1" },
    run_handle: `run:${request.trial_id.slice(0, 12)}`,
    execution_timestamp: "2026-01-01T00:00:00.000Z",
    duration_ms: 1000,
    command_trace_ref: artifacts.trace,
    output_artifact_hashes: {},
    checker_output_ref: artifacts.checker,
    exit_status: { code: 0 },
    failures: [],
    measured_metrics: {
      task_correctness: { value: scores.task_correctness, unit: "score" },
      tokens_used: { value: scores.tokens_used, unit: "tokens" },
      transition_burden: { value: scores.transition_burden, unit: "steps" },
    },
    assertion_identities: ["assert:task-completed"],
    evidence_provenance: "live_host_execution",
  };
}

function qualitativeReceipt(
  request: ReturnType<typeof deriveTrialRequests>[number],
  plan: WorkflowTrialPlan,
  scores: Scores,
  candidate: CandidateScenario | undefined,
  artifacts: { trace: string; checker: string },
): QualitativeReceipt {
  const verdictFor = (key: "task_adequacy" | "instruction_gate_compliance" | "compatibility") =>
    candidate?.uncertain_dimension === key ? "inconclusive" as const : "pass" as const;
  return {
    schema_version: "2.0.0",
    receipt_id: `qual:${request.trial_id.slice(0, 12)}`,
    trial_id: request.trial_id,
    plan_digest: plan.plan_digest,
    track: "universal-quality",
    subject_ref: request.subject_ref,
    trial_artifact_refs: { "trace.log": artifacts.trace },
    rubric_digest: plan.tasks[0]!.rubric_digest,
    rubric_version: "universal-quality-v1",
    judge_identity: { judge_id: "judge:external-rubric", model: "judge-model-v1", provider: "judge-provider" },
    rationale: `Independent rubric judgment for ${request.trial_id}.`,
    uncertainty: 0,
    item_verdicts: {
      no_fatal_violations: { score: 1, verdict: candidate?.hard_constraint === "fail" ? "fail" : "pass" },
      task_adequacy: { score: scores.task_adequacy, verdict: verdictFor("task_adequacy") },
      instruction_gate_compliance: { score: scores.instruction_gate_compliance, verdict: verdictFor("instruction_gate_compliance") },
      compatibility: { score: scores.compatibility, verdict: verdictFor("compatibility") },
    },
  };
}

interface SeededSelection {
  status: RunStatus;
  inputRoots: Record<string, string>;
  candidateSet: WorkflowCandidateSet;
  comparisonSet: QualityComparisonSet;
}

async function seedS09(store: FileAnalysisArtifactStore, scenario: Scenario): Promise<SeededSelection> {
  const trace = await store.putArtifact("host command trace", "ariadne.log");
  const checker = await store.putArtifact("checker output", "ariadne.log");
  const artifacts = { trace, checker };
  const inputRoots: Record<string, string> = {
    S00: await store.putJson({ accepted: "S00" }, "test.s00"),
    S01: await store.putJson({ accepted: "S01" }, "test.s01"),
    S03: await store.putJson({ accepted: "S03" }, "test.s03"),
    S04: await store.putJson({ accepted: "S04" }, "test.s04"),
    S05_bundles: await store.putJson({ accepted: "S05_bundles" }, "test.s05.bundles"),
    S05_realizations: await store.putJson({ accepted: "S05_realizations" }, "test.s05.realizations"),
    S06: await store.putJson({ accepted: "S06", claim_scope: "source-fidelity" }, "test.s06"),
  };
  const candidates = scenario.candidates.map((item) =>
    compileWorkflowCandidateArtifact(compileWorkflowProposal(candidateInput(item.id, item.rung ?? 1), {
      created_at: "2026-01-01T00:00:00.000Z",
    })));
  const candidateSet: WorkflowCandidateSet = {
    schema_version: "2.0.0",
    input_roots: { ...inputRoots },
    candidates,
    submitted_by: "agent:test-workflow",
    submission_ref: digest("S07_submission"),
    structural_validation: "passed",
    created_at: "2026-01-01T00:00:00.000Z",
  };
  inputRoots.S07 = await store.putJson(candidateSet, "ariadne.workflow.candidate-set");

  const sources = [sourceRevision("fmk:alpha", "alpha"), sourceRevision("fmk:beta", "beta")];
  const baselines: Array<{ framework_id: string; ref: ObjectRef }> = sources.map((source) => ({
    framework_id: source.framework_id,
    ref: { kind: "OriginalFrameworkArchiveBaseline", id: source.framework_id, revision: source.archive_digest },
  }));
  const plans: WorkflowTrialPlan[] = [];
  const executions: ExecutionReceipt[] = [];
  const qualitative: QualitativeReceipt[] = [];
  for (const candidate of candidates) {
    const candidateScenario = scenario.candidates.find((item) => item.id === candidate.candidate_id)!;
    for (const baseline of baselines) {
      const plan = freezePlan(candidate, baseline.ref);
      plans.push(plan);
      for (const request of deriveTrialRequests(plan, HOST)) {
        const isCandidate = request.subject_ref.id === candidate.candidate_id;
        const scores = isCandidate ? candidateScenario.scores : scenario.baseline;
        executions.push(executionReceipt(request, plan, scores, artifacts));
        qualitative.push(qualitativeReceipt(request, plan, scores, isCandidate ? candidateScenario : undefined, artifacts));
      }
    }
  }
  const planSetRoot = await store.putJson({
    schema_version: "1.0.0",
    run_id: "run-workflow-selection",
    input_roots: inputRoots,
    source_revision_vector: sources,
    plans,
    plan_request_ref: digest("S08_request"),
    accepted_submission_ref: digest("S08_submission"),
    created_at: "2026-01-01T00:00:00.000Z",
  }, "ariadne.workflow.trial-plan-set");
  const receiptSetRoot = await store.putJson({
    schema_version: "1.0.0",
    plan_set_ref: planSetRoot,
    submissions: [],
    executions,
    qualitative,
  }, "ariadne.workflow.trial-receipt-batches");
  const comparisonSet: QualityComparisonSet = {
    schema_version: "1.0.0",
    run_id: "run-workflow-selection",
    input_roots: inputRoots,
    source_revision_vector: sources,
    source_fidelity_ref: inputRoots.S06!,
    candidate_set_ref: inputRoots.S07,
    plan_set_ref: planSetRoot,
    receipt_set_ref: receiptSetRoot,
    pairs: plans.map((plan) => ({
      candidate_ref: plan.candidate_artifact_set_ref,
      baseline_ref: plan.baseline_artifact_set_ref,
      plan,
      comparison: aggregateTrialResults(
        plan,
        executions.filter((receipt) => receipt.plan_digest === plan.plan_digest),
        qualitative.filter((receipt) => receipt.plan_digest === plan.plan_digest),
      ),
    })),
    created_at: "2026-01-01T00:00:00.000Z",
  };
  const s08Root = await store.putJson(comparisonSet, "ariadne.stage.S08");
  const status: RunStatus = {
    run_id: "run-workflow-selection",
    run_revision: "rev-001",
    stage: "S08",
    status: "awaiting_judgment",
    run_complete: false,
    approval_state: "unapproved",
    activation_state: "inactive",
    base_generation: "empty",
    sources,
    inventories: {},
    pending_obligations: [],
    stage_roots: {
      ...inputRoots,
      S08: s08Root,
      S08_plans: planSetRoot,
      S08_receipt_batches: receiptSetRoot,
    },
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
  await store.saveRunStatus(status);
  return { status, inputRoots, candidateSet, comparisonSet };
}

function selectionVerdict(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    action: "select_default",
    default_candidate_id: "candidate:alpha-default",
    rationale: "Routine repository engineering benefits from a staged plan, build and review default.",
    profile_rationales: {
      [TASK_ID]: "The pinned routine-engineering profile exercises plan, build and mandatory review.",
    },
    source_contributions: {
      "fmk:alpha": { practice_ids: [ALPHA_ATOM, ALPHA_OBLIGATION], rationale: "Alpha contributes the up-front planning discipline." },
      "fmk:beta": { practice_ids: [BETA_ATOM, BETA_OBLIGATION], rationale: "Beta contributes the execution and completion discipline." },
    },
    alternative_rationales: {
      "candidate:beta-alternative": "Retained as an alternative with a different adequacy and resource trade-off.",
    },
    ...overrides,
  };
}

async function prepareSelection(store: FileAnalysisArtifactStore, seeded: SeededSelection) {
  const workSet = await prepareStage(seeded.status, "S09", store);
  const status = await getCompositionStatus(seeded.status.run_id, store);
  return { workSet, status };
}

function submissionFor(
  workSet: { request: { request_id: string } },
  status: RunStatus,
  verdicts: Record<string, unknown>,
  inputRoots: Record<string, string>,
  s08Root: string,
): WorkSubmission {
  return {
    request_id: workSet.request.request_id,
    run_id: status.run_id,
    run_revision: status.run_revision,
    kind: "workflow-selection",
    submitter_id: "agent:test-selection",
    verdicts,
    rationale: "Selection submission under test",
    evidence_refs: [...Object.values(inputRoots), s08Root],
  };
}

const TWO_COMPETING = {
  candidates: [
    {
      id: "candidate:alpha-default",
      scores: { task_correctness: 0.9, task_adequacy: 0.9, instruction_gate_compliance: 0.9, compatibility: 0.9, tokens_used: 900, transition_burden: 6 },
    },
    {
      id: "candidate:beta-alternative",
      scores: { task_correctness: 0.8, task_adequacy: 0.8, instruction_gate_compliance: 0.8, compatibility: 0.8, tokens_used: 1500, transition_burden: 7 },
    },
  ],
  baseline: BASELINE_SCORES,
};

describe("S09 evaluated workflow selection and Thread v3 (Ticket 15)", () => {
  it("selects an evaluated default against both original baselines and compiles the exact Thread v3", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-selection-default-"));
    try {
      const store = new FileAnalysisArtifactStore(tempDir);
      const seeded = await seedS09(store, TWO_COMPETING);
      const { workSet, status } = await prepareSelection(store, seeded);
      expect(workSet.request.stage).toBe("S09");
      expect(workSet.request.kind).toBe("workflow-selection");
      expect(workSet.request.scope).toEqual(["candidate:alpha-default", "candidate:beta-alternative"]);
      expect(workSet.evidence_chunks.source_frameworks).toEqual(["fmk:alpha", "fmk:beta"]);
      expect(String(workSet.evidence_chunks.rule)).toContain("provenance context only");

      const s08Root = status.stage_roots.S08!;
      const verdicts = {
        selection: selectionVerdict({
          superiority_claims: [{ candidate_id: "candidate:alpha-default", comparator_id: "fmk:alpha", dimension_id: "task_correctness" }],
        }),
      };
      const result = await submitStage(
        status,
        submissionFor(workSet, status, verdicts, seeded.inputRoots, s08Root),
        store,
      );
      expect(result.stage_status).toBe("advanced");
      expect(result.resolved_keys).toContain("thread-v3");

      const finalStatus = await getCompositionStatus(status.run_id, store);
      expect(finalStatus.stage_roots.S09).toBeDefined();
      expect(finalStatus.stage_roots.S09_thread).toBeDefined();
      expect(finalStatus.run_complete).toBe(false);
      expect(finalStatus.approval_state).toBe("unapproved");
      expect(finalStatus.activation_state).toBe("inactive");

      const accepted = (await store.getJson<Record<string, unknown>>(finalStatus.stage_roots.S09!))!;
      expect(accepted.selected_candidate_ref).toEqual(seeded.candidateSet.candidates[0]!.artifact_ref);
      expect(accepted.selection_ref).toBe(finalStatus.stage_roots.S09_selection);
      expect(accepted.comparison_set_ref).toBe(s08Root);
      const retained = accepted.retained_alternatives as Array<Record<string, unknown>>;
      expect(retained).toHaveLength(1);
      expect(retained[0]!.candidate_ref).toEqual(seeded.candidateSet.candidates[1]!.artifact_ref);
      expect(retained[0]!.rationale).toContain("alternative");
      expect(String(retained[0]!.relation)).toBe("left_dominates");

      const thread = (await store.getJson<Record<string, unknown>>(finalStatus.stage_roots.S09_thread!))!;
      expect(thread.schema_version).toBe("3.0.0");
      expect(thread.selected_candidate_ref).toEqual(seeded.candidateSet.candidates[0]!.artifact_ref);
      expect(thread.evaluated_candidate_digest).toBe(seeded.candidateSet.candidates[0]!.candidate_digest);
      expect(thread.selection_ref).toBe(finalStatus.stage_roots.S09_selection);
      expect(thread.comparison_set_ref).toBe(s08Root);
      expect(thread.source_revision_vector).toEqual(seeded.status.sources);
      const evidenceStages = (thread.evidence_vector as Array<{ stage: string }>).map((entry) => entry.stage).sort();
      expect(evidenceStages).toEqual(["S00", "S01", "S03", "S04", "S05", "S05", "S06", "S07", "S08"]);
      // The Thread carries the exact evaluated graph; no operational body is rerendered.
      expect(thread.workflow_graph).toEqual(seeded.candidateSet.candidates[0]!.proposal);
      const graph = thread.workflow_graph as Record<string, unknown>;
      expect(graph.entry_phase_id).toBe("plan");
      expect(graph.terminal_phase_ids).toEqual(["review"]);
      expect((graph.phases as Array<Record<string, unknown>>).find((phase) => phase.phase_id === "review")?.gate)
        .toEqual({ kind: "review", mandatory: true });

      // The evaluated candidate set stays byte-identical and discoverable.
      const candidateSetAfter = (await store.getJson<WorkflowCandidateSet>(seeded.inputRoots.S07!))!;
      expect(candidateSetAfter).toEqual(seeded.candidateSet);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("rejects unsupported superiority claims and caller-supplied scores, ranks or rungs", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-selection-claims-"));
    try {
      const store = new FileAnalysisArtifactStore(tempDir);
      const seeded = await seedS09(store, {
        baseline: BASELINE_SCORES,
        candidates: [
          {
            id: "candidate:alpha-default",
            scores: { task_correctness: 0.9, task_adequacy: 0.9, instruction_gate_compliance: 0.9, compatibility: 0.9, tokens_used: 1500, transition_burden: 9 },
          },
          {
            id: "candidate:beta-alternative",
            scores: { task_correctness: 0.9, task_adequacy: 0.9, instruction_gate_compliance: 0.9, compatibility: 0.9, tokens_used: 900, transition_burden: 6 },
          },
        ],
      });
      const { workSet, status } = await prepareSelection(store, seeded);
      const s08Root = status.stage_roots.S08!;

      await expect(submitStage(status, submissionFor(workSet, status, {
        selection: selectionVerdict({
          superiority_claims: [{ candidate_id: "candidate:alpha-default", comparator_id: "fmk:alpha", dimension_id: "resource_use" }],
        }),
      }, seeded.inputRoots, s08Root), store)).rejects.toThrow(/UNSUPPORTED_SUPERIORITY_CLAIM/);

      const fabricated = await submitStage(status, submissionFor(workSet, status, {
        selection: {
          ...selectionVerdict(),
          evidentiary_rung: 9,
          scores: { "candidate:alpha-default": 100 },
        },
      }, seeded.inputRoots, s08Root), store).catch((error: unknown) => error);
      expect(String(fabricated)).toMatch(/UNSUPPORTED_SELECTION_FIELD/);
      expect(String(fabricated)).toContain("evidentiary_rung");
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("filters non-compensatory regressions and hard-constraint failures before default selection", async () => {
    for (const regression of [
      { name: "non-compensatory", scores: { task_correctness: 0.4, task_adequacy: 0.9, instruction_gate_compliance: 0.9, compatibility: 0.9, tokens_used: 900, transition_burden: 6 } },
      { name: "hard-constraint", scores: { task_correctness: 0.9, task_adequacy: 0.9, instruction_gate_compliance: 0.9, compatibility: 0.9, tokens_used: 900, transition_burden: 6 }, hard_constraint: "fail" as const },
    ]) {
      const tempDir = await mkdtemp(join(tmpdir(), `ariadne-selection-${regression.name}-`));
      try {
        const store = new FileAnalysisArtifactStore(tempDir);
        const seeded = await seedS09(store, {
          baseline: BASELINE_SCORES,
          candidates: [
            { id: "candidate:alpha-default", ...regression },
            {
              id: "candidate:beta-alternative",
              scores: { task_correctness: 0.8, task_adequacy: 0.8, instruction_gate_compliance: 0.8, compatibility: 0.8, tokens_used: 1500, transition_burden: 7 },
            },
          ],
        });
        const { workSet, status } = await prepareSelection(store, seeded);
        const analysis = analyzeWorkflowSelection(seeded.candidateSet, seeded.comparisonSet, ["fmk:alpha", "fmk:beta"]);
        expect(analysis.candidates["candidate:alpha-default"]!.eligible).toBe(false);
        expect(analysis.supported_defaults).not.toContain("candidate:alpha-default");

        const result = await submitStage(status, submissionFor(workSet, status, {
          selection: selectionVerdict(),
        }, seeded.inputRoots, status.stage_roots.S08!), store);
        expect(result.stage_status).toBe("awaiting_judgment");
        expect(result.pending_keys).toEqual(["default-candidate"]);

        const finalStatus = await getCompositionStatus(status.run_id, store);
        expect(finalStatus.stage_roots.S09).toBeUndefined();
        expect(finalStatus.stage_roots.S09_pending).toBeDefined();
        expect(finalStatus.next_request).toBeUndefined();
        expect(finalStatus.pending_obligations.map((obligation) => obligation.id)).toContain("ob:s09:product-decision");
        const pending = (await store.getJson<Record<string, unknown>>(finalStatus.stage_roots.S09_pending!))!;
        expect(pending.kind).toBe("FocusedProductDecisionRequest");
        expect((pending.unresolved_reasons as string[]).join(" ")).toMatch(/failure|regress/i);
      } finally {
        await rm(tempDir, { recursive: true, force: true });
      }
    }
  });

  it("keeps inconclusive evidence explicit and returns a focused product decision instead of inventing a default", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-selection-inconclusive-"));
    try {
      const store = new FileAnalysisArtifactStore(tempDir);
      const seeded = await seedS09(store, {
        baseline: BASELINE_SCORES,
        candidates: [
          {
            id: "candidate:alpha-default",
            scores: { task_correctness: 0.9, task_adequacy: 0.9, instruction_gate_compliance: 0.9, compatibility: 0.9, tokens_used: 900, transition_burden: 6 },
            uncertain_dimension: "compatibility",
          },
          {
            id: "candidate:beta-alternative",
            scores: { task_correctness: 0.9, task_adequacy: 0.9, instruction_gate_compliance: 0.9, compatibility: 0.9, tokens_used: 1500, transition_burden: 6 },
          },
        ],
      });
      const analysis = analyzeWorkflowSelection(seeded.candidateSet, seeded.comparisonSet, ["fmk:alpha", "fmk:beta"]);
      const alpha = analysis.candidates["candidate:alpha-default"]!;
      expect(alpha.against_baselines["fmk:alpha"]!.dimensions.compatibility.outcome).toBe("inconclusive");
      expect(alpha.unresolved).toBe(true);
      expect(analysis.supported_defaults).not.toContain("candidate:alpha-default");

      const { workSet, status } = await prepareSelection(store, seeded);
      const result = await submitStage(status, submissionFor(workSet, status, {
        selection: selectionVerdict(),
      }, seeded.inputRoots, status.stage_roots.S08!), store);
      expect(result.stage_status).toBe("awaiting_judgment");
      const finalStatus = await getCompositionStatus(status.run_id, store);
      expect(finalStatus.stage_roots.S09).toBeUndefined();
      const pending = (await store.getJson<Record<string, unknown>>(finalStatus.stage_roots.S09_pending!))!;
      expect((pending.unresolved_reasons as string[]).join(" ")).toMatch(/inconclusive/i);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("retains Pareto-incomparable alternatives and ignores a higher declared phase rung", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-selection-incomparable-"));
    try {
      const store = new FileAnalysisArtifactStore(tempDir);
      const seeded = await seedS09(store, {
        baseline: BASELINE_SCORES,
        candidates: [
          {
            id: "candidate:alpha-default",
            rung: 1,
            scores: { task_correctness: 0.9, task_adequacy: 0.8, instruction_gate_compliance: 0.9, compatibility: 0.8, tokens_used: 1100, transition_burden: 8 },
          },
          {
            id: "candidate:beta-alternative",
            rung: 9,
            scores: { task_correctness: 0.85, task_adequacy: 0.95, instruction_gate_compliance: 0.85, compatibility: 0.95, tokens_used: 900, transition_burden: 5 },
          },
        ],
      });
      const analysis = analyzeWorkflowSelection(seeded.candidateSet, seeded.comparisonSet, ["fmk:alpha", "fmk:beta"]);
      const relation = analysis.candidate_relations.find(
        (entry) => entry.left_candidate_id === "candidate:alpha-default" && entry.right_candidate_id === "candidate:beta-alternative",
      )!;
      expect(relation.relation).toBe("incomparable");
      expect(analysis.supported_defaults).toContain("candidate:alpha-default");

      const { workSet, status } = await prepareSelection(store, seeded);
      const result = await submitStage(status, submissionFor(workSet, status, {
        selection: selectionVerdict(),
      }, seeded.inputRoots, status.stage_roots.S08!), store);
      expect(result.stage_status).toBe("advanced");

      const finalStatus = await getCompositionStatus(status.run_id, store);
      const accepted = (await store.getJson<Record<string, unknown>>(finalStatus.stage_roots.S09!))!;
      expect(accepted.selected_candidate_ref).toEqual(seeded.candidateSet.candidates[0]!.artifact_ref);
      const retained = accepted.retained_alternatives as Array<Record<string, unknown>>;
      expect(retained[0]!.relation).toBe("incomparable");
      // Rung 9 on the alternative never displaces the evidence-supported default.
      expect((seeded.candidateSet.candidates[1]!.proposal.phases[0]!).evidentiary_rung).toBe(9);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("does not gate whole-graph selection on a 15% token hysteresis but still rejects material regressions", async () => {
    const smallImprovement = await mkdtemp(join(tmpdir(), "ariadne-selection-hysteresis-"));
    try {
      const store = new FileAnalysisArtifactStore(smallImprovement);
      const seeded = await seedS09(store, {
        baseline: BASELINE_SCORES,
        candidates: [
          {
            id: "candidate:alpha-default",
            scores: { task_correctness: 0.9, task_adequacy: 0.9, instruction_gate_compliance: 0.9, compatibility: 0.9, tokens_used: 1188, transition_burden: 8 },
          },
          {
            id: "candidate:beta-alternative",
            scores: { task_correctness: 0.8, task_adequacy: 0.8, instruction_gate_compliance: 0.8, compatibility: 0.8, tokens_used: 1500, transition_burden: 7 },
          },
        ],
      });
      const { workSet, status } = await prepareSelection(store, seeded);
      const result = await submitStage(status, submissionFor(workSet, status, {
        selection: selectionVerdict(),
      }, seeded.inputRoots, status.stage_roots.S08!), store);
      // A 1% token improvement passes because the 15% rule is a local replacement
      // stability policy, not a whole-graph construction gate.
      expect(result.stage_status).toBe("advanced");
    } finally {
      await rm(smallImprovement, { recursive: true, force: true });
    }

    const bigImprovementRegression = await mkdtemp(join(tmpdir(), "ariadne-selection-regression-"));
    try {
      const store = new FileAnalysisArtifactStore(bigImprovementRegression);
      const seeded = await seedS09(store, {
        baseline: BASELINE_SCORES,
        candidates: [
          {
            id: "candidate:alpha-default",
            scores: { task_correctness: 0.9, task_adequacy: 0.9, instruction_gate_compliance: 0.9, compatibility: 0.9, tokens_used: 900, transition_burden: 6 },
          },
          {
            id: "candidate:beta-alternative",
            scores: { task_correctness: 0.5, task_adequacy: 0.9, instruction_gate_compliance: 0.9, compatibility: 0.9, tokens_used: 100, transition_burden: 6 },
          },
        ],
      });
      const { workSet, status } = await prepareSelection(store, seeded);
      const result = await submitStage(status, submissionFor(workSet, status, {
        selection: selectionVerdict({
          default_candidate_id: "candidate:beta-alternative",
          alternative_rationales: { "candidate:alpha-default": "Retained as the correctness-first alternative." },
        }),
      }, seeded.inputRoots, status.stage_roots.S08!), store);
      // A large token win cannot compensate for a non-compensatory correctness regression.
      expect(result.stage_status).toBe("awaiting_judgment");
      const finalStatus = await getCompositionStatus(status.run_id, store);
      expect(finalStatus.stage_roots.S09).toBeUndefined();
      expect(finalStatus.stage_roots.S09_pending).toBeDefined();
    } finally {
      await rm(bigImprovementRegression, { recursive: true, force: true });
    }
  });

  it("requires complete S08 evidence for both baselines and every accepted input root", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-selection-prereq-"));
    try {
      const store = new FileAnalysisArtifactStore(tempDir);
      const seeded = await seedS09(store, TWO_COMPETING);

      const withoutS08 = { ...seeded.status, stage_roots: { ...seeded.status.stage_roots } };
      delete withoutS08.stage_roots.S08;
      await store.saveRunStatus(withoutS08);
      await expect(prepareStage(withoutS08, "S09", store)).rejects.toThrow(/MISSING_S08/);
      await store.saveRunStatus(seeded.status);

      const incomplete = {
        ...seeded.comparisonSet,
        pairs: seeded.comparisonSet.pairs.slice(0, -1),
      };
      const incompleteRoot = await store.putJson(incomplete, "ariadne.stage.S08");
      const incompleteStatus = { ...seeded.status, stage_roots: { ...seeded.status.stage_roots, S08: incompleteRoot } };
      await store.saveRunStatus(incompleteStatus);
      await expect(prepareStage(incompleteStatus, "S09", store)).rejects.toThrow(/INCOMPLETE_COMPARISON_MATRIX|INCOMPLETE_BASELINE_MATRIX/);
      await store.saveRunStatus(seeded.status);

      const { workSet, status } = await prepareSelection(store, seeded);
      const missingEvidence = submissionFor(workSet, status, { selection: selectionVerdict() }, seeded.inputRoots, status.stage_roots.S08!);
      missingEvidence.evidence_refs = [status.stage_roots.S08!];
      await expect(submitStage(status, missingEvidence, store)).rejects.toThrow(/MISSING_EVIDENCE_REFERENCE/);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("rejects source-fidelity plans as universal-quality evidence", () => {
    expect(WORKFLOW_QUALITY_DIMENSIONS).toHaveLength(6);
    expect(() => freezeWorkflowTrialPlan({
      track: "universal-quality",
      claim_refs: ["clm:source-fidelity-parity"],
      baseline_artifact_set_ref: { kind: "OriginalFrameworkArchiveBaseline", id: "fmk:alpha", revision: "a".repeat(64) },
      candidate_artifact_set_ref: { kind: "WorkflowCandidate", id: "candidate:one", revision: "b".repeat(64) },
      tasks: [{ task_id: TASK_ID, task_digest: digest("t"), fixture_digest: digest("f"), checker_digest: digest("c"), rubric_digest: digest("r") }],
      applicability: [
        { subject_ref: { kind: "WorkflowCandidate", id: "candidate:one", revision: "b".repeat(64) }, applicable: true },
        { subject_ref: { kind: "OriginalFrameworkArchiveBaseline", id: "fmk:alpha", revision: "a".repeat(64) }, applicable: true },
      ],
      hard_constraints: ["no_fatal_violations"],
      host_config_digest: HOST_CONFIG_DIGEST,
      seed_schedule: [1, 2],
      iteration_schedule: [1],
      metrics_thresholds: { task_correctness: { max: 1, unit: "score" }, tokens_used: { max: 100, unit: "tokens" }, transition_burden: { max: 100, unit: "steps" } },
      confidence_stopping_rule: { rule_name: "fixed", min_samples: 2, max_samples: 2, target_precision: 0 },
      host_config: HOST,
      quality_dimensions: QUALITY_DIMENSIONS,
    })).toThrow(/MIXED_EVALUATION_TRACKS/);
  });
});
