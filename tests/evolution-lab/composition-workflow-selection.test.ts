import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  deriveTrialRequests,
  freezeTrialPlan,
  type ExecutionReceipt,
  type QualitativeReceipt,
  type TrialPlan,
  type TrialPlanInput,
  type TrustPolicy,
} from "../../src/evolution-lab/composition/trial-receipts.js";
import type { CompiledBundle, ObjectRef } from "../../src/evolution-lab/composition/types.js";
import { compileWorkflowProposal, type WorkflowProposal, type WorkflowProposalInput } from "../../src/evolution-lab/composition/workflow-proposals.js";
import {
  freezeUniversalWorkflowSelectionPolicy,
  selectAndPersistWorkflowForRun,
  selectEvaluatedWorkflow,
  type CandidateWorkflowTrials,
  type UniversalWorkflowSelectionPolicyInput,
} from "../../src/evolution-lab/composition/workflow-selection.js";
import { FileAnalysisArtifactStore } from "../../src/evolution-lab/composition/store.js";
import type { RunStatus } from "../../src/evolution-lab/composition/types.js";

const SOURCE_A = { framework_id: "fmk:source-a", revision: "a".repeat(40) };
const SOURCE_B = { framework_id: "fmk:source-b", revision: "b".repeat(40) };
const BASELINE_A: ObjectRef = { kind: "ArtifactSet", id: "original-a", revision: "1".repeat(64) };
const BASELINE_B: ObjectRef = { kind: "ArtifactSet", id: "original-b", revision: "2".repeat(64) };
const HOST_CONFIG_DIGEST = "3".repeat(64);

type QualityDimensionId =
  | "task_correctness"
  | "task_adequacy"
  | "instruction_gate_compliance"
  | "host_compatibility"
  | "resource_use"
  | "transition_burden";

interface CandidateSpec {
  id: string;
  phases: "two-phase" | "three-phase";
  tokens: number;
  transitions: number;
  hardFailure?: boolean;
}

function makeBundle(bundleRef: string): CompiledBundle {
  const contentHash = (bundleRef === "bundle:frame" ? "4" : bundleRef === "bundle:review" ? "5" : "6").repeat(64);
  return {
    bundle_ref: bundleRef,
    single_responsibility_claim: `Responsibility for ${bundleRef}`,
    entry_operation: { name: "run", inputs: {}, outputs: {} },
    canonical_bodies: { main: `private operational body for ${bundleRef}` },
    rendered_modes: {
      default: {
        mode_name: "default",
        predicate: { kind: "constant", value: true },
        typed_parameters: { context: "TASK_PROMPT" },
        rendered_body: `private rendered mode body for ${bundleRef}`,
        is_default: true,
      },
    },
    dependencies: [],
    transitive_dependencies: [],
    localized_assets: [],
    package_dependencies: [],
    usability_policy: { policy_version: "1.0.0", truncate_allowed: false, full_instructions_conserved: true },
    content_hash: contentHash,
    byte_length: 100,
  };
}

function makeProposalInput(spec: CandidateSpec): WorkflowProposalInput {
  const frame = {
    phase_id: "phase:frame",
    name: "Frame",
    description: "Frames the task.",
    active_bundle_ref: "bundle:frame",
    evidentiary_rung: 9,
    input_pointers: ["TASK_PROMPT"],
    output_pointers: ["PLAN_POINTER"],
    definition_refs: ["main"],
    context_fallbacks: { DOMAIN_CONTEXT: "PROMPT_USER" as const },
    mode_bindings: [{ mode_id: "default" }],
  };
  const review = {
    phase_id: "phase:review",
    name: "Review",
    description: "Checks the plan against explicit constraints.",
    active_bundle_ref: "bundle:review",
    evidentiary_rung: 3,
    input_pointers: ["PLAN_POINTER"],
    output_pointers: ["APPROVED_SPEC"],
    definition_refs: ["main"],
    gate: { kind: "review" as const, mandatory: true },
    mode_bindings: [{ mode_id: "default" }],
  };
  const terminal = {
    phase_id: "phase:terminal",
    name: "Validate and finish",
    description: "Validates and records the result.",
    active_bundle_ref: "bundle:verify",
    evidentiary_rung: 2,
    input_pointers: [spec.phases === "three-phase" ? "APPROVED_SPEC" : "PLAN_POINTER"],
    output_pointers: ["TEST_RECEIPTS"],
    definition_refs: ["main"],
    gate: { kind: "validation" as const, mandatory: true },
    mode_bindings: [{ mode_id: "default" }],
  };
  const phases = spec.phases === "three-phase" ? [frame, review, terminal] : [frame, terminal];
  const transitions = spec.phases === "three-phase"
    ? [
        {
          from_phase: "phase:frame",
          target_phase: "phase:review",
          condition: "ON_SUCCESS" as const,
          guard_predicate: { kind: "equals" as const, field: "task_ready", value: true },
          required_output_pointers: ["PLAN_POINTER"],
        },
        {
          from_phase: "phase:review",
          target_phase: "phase:terminal",
          condition: "ON_SUCCESS" as const,
          required_output_pointers: ["APPROVED_SPEC"],
        },
      ]
    : [
        {
          from_phase: "phase:frame",
          target_phase: "phase:terminal",
          condition: "ON_SUCCESS" as const,
          guard_predicate: { kind: "equals" as const, field: "task_ready", value: true },
          required_output_pointers: ["PLAN_POINTER"],
        },
      ];

  return {
    candidate_id: spec.id,
    name: `Workflow ${spec.id}`,
    description: `A candidate workflow for ${spec.id}.`,
    entry_phase_id: "phase:frame",
    terminal_phase_ids: ["phase:terminal"],
    phases,
    transitions,
    bypasses: [],
    recovery_loops: [],
    practice_accounting: {
      "practice:source-a": {
        source_practice_id: "practice:source-a",
        source_framework: SOURCE_A.framework_id,
        disposition: "combined",
        rationale: "Its task framing obligations shape the shared entry phase.",
        source_contribution_refs: ["atom:source-a:framing"],
      },
      "practice:source-b": {
        source_practice_id: "practice:source-b",
        source_framework: SOURCE_B.framework_id,
        disposition: "retained",
        rationale: "Its required review gate remains on the supported route.",
        source_contribution_refs: ["atom:source-b:review"],
      },
    },
    edit_plan: {
      added_phases: spec.phases === "three-phase" ? ["phase:review"] : [],
      split_phases: [],
      combined_phases: [],
      removed_phases: [],
      reordered_phases: [],
    },
  };
}

function makeProposal(spec: CandidateSpec): WorkflowProposal {
  return compileWorkflowProposal(makeProposalInput(spec));
}

function makePlan(candidate: WorkflowProposal, source: typeof SOURCE_A | typeof SOURCE_B): TrialPlan {
  const baseline = source.framework_id === SOURCE_A.framework_id ? BASELINE_A : BASELINE_B;
  const input: TrialPlanInput = {
    track: "universal-quality",
    claim_refs: [`claim:universal-quality:${candidate.candidate_id}`],
    baseline_artifact_set_ref: baseline,
    candidate_artifact_set_ref: {
      kind: "WorkflowCandidate",
      id: candidate.candidate_id,
      revision: candidate.candidate_digest,
    },
    tasks: [{
      task_id: "task:repository-change",
      task_digest: "7".repeat(64),
      fixture_digest: "8".repeat(64),
      checker_digest: "9".repeat(64),
      rubric_digest: "a".repeat(64),
    }],
    applicability: [
      { subject_ref: baseline, applicable: true, rationale: `Original ${source.framework_id} workflow.` },
      {
        subject_ref: {
          kind: "WorkflowCandidate",
          id: candidate.candidate_id,
          revision: candidate.candidate_digest,
        },
        applicable: true,
        rationale: "Exact compiled whole-workflow candidate.",
      },
    ],
    hard_constraints: ["no_gate_bypass"],
    host_config_digest: HOST_CONFIG_DIGEST,
    seed_schedule: [17],
    iteration_schedule: [1],
    metrics_thresholds: {},
    confidence_stopping_rule: { rule_name: "single-fixture-protocol-test", min_samples: 2, max_samples: 2 },
  };
  return freezeTrialPlan(input);
}

function makeSelectionPolicyInput(
  proposals: WorkflowProposal[],
  plans: Array<{ candidate_id: string; baseline_framework_id: string; plan: TrialPlan }>,
  defaultCandidateId?: string,
  defaultRationale?: string,
): UniversalWorkflowSelectionPolicyInput {
  return {
    task_domain: {
      id: "routine-repository-engineering",
      description: "Routine engineering changes in a repository with shell, file, and git access.",
    },
    host_config: {
      host_id: "selection-test-host",
      model: "test-model",
      provider: "test-provider",
      configuration: {},
      config_digest: HOST_CONFIG_DIGEST,
    },
    source_frameworks: [
      { ...SOURCE_A, baseline_artifact_set_ref: BASELINE_A },
      { ...SOURCE_B, baseline_artifact_set_ref: BASELINE_B },
    ],
    dimensions: [
      { dimension_id: "task_correctness", evidence_kind: "qualitative", rubric_item_key: "task_correctness" },
      { dimension_id: "task_adequacy", evidence_kind: "qualitative", rubric_item_key: "task_adequacy" },
      { dimension_id: "instruction_gate_compliance", evidence_kind: "qualitative", rubric_item_key: "instruction_gate_compliance" },
      { dimension_id: "host_compatibility", evidence_kind: "qualitative", rubric_item_key: "host_compatibility" },
      { dimension_id: "resource_use", evidence_kind: "metric", metric_name: "tokens_used", unit: "tokens", direction: "lower_is_better", indifference_margin: 0 },
      { dimension_id: "transition_burden", evidence_kind: "metric", metric_name: "transition_count", unit: "count", direction: "lower_is_better", indifference_margin: 0 },
    ],
    hard_constraints: [{ constraint_id: "no_gate_bypass", rubric_item_key: "no_gate_bypass" }],
    plan_bindings: plans.map(({ candidate_id, baseline_framework_id, plan }) => ({
      candidate_id,
      baseline_framework_id,
      plan_digest: plan.plan_digest,
    })),
    proposed_default_candidate_id: defaultCandidateId,
    default_rationale: defaultRationale,
    no_alternative_rationale: proposals.length === 1 ? "The reviewed domain constraints admit one coherent whole graph." : undefined,
  };
}

function makeEvidence(
  candidate: WorkflowProposal,
  source: typeof SOURCE_A | typeof SOURCE_B,
  spec: CandidateSpec,
  plan = makePlan(candidate, source),
): { plan: TrialPlan; executions: ExecutionReceipt[]; qualitative: QualitativeReceipt[] } {
  const requests = deriveTrialRequests(plan, {
    host_id: "selection-test-host",
    model: "test-model",
    provider: "test-provider",
    configuration: {},
    config_digest: HOST_CONFIG_DIGEST,
  });
  const baseline = source.framework_id === SOURCE_A.framework_id ? BASELINE_A : BASELINE_B;
  const candidateRef = plan.candidate_artifact_set_ref;
  const executions: ExecutionReceipt[] = [];
  const qualitative: QualitativeReceipt[] = [];
  for (const request of requests) {
    const isCandidate = request.subject_ref.id === candidateRef.id;
    const reference = isCandidate ? candidateRef : baseline;
    const metrics = isCandidate
      ? { tokens_used: spec.tokens, transition_count: spec.transitions }
      : { tokens_used: 100, transition_count: 4 };
    executions.push({
      schema_version: "2.0.0",
      receipt_id: `exec:${candidate.candidate_id}:${source.framework_id}:${request.subject_ref.id}`,
      trial_id: request.trial_id,
      plan_digest: plan.plan_digest,
      track: "universal-quality",
      subject_ref: request.subject_ref,
      host_identity: { host_id: "selection-test-host", trust_boundary: "verified_host" },
      loaded_definitions: [{
        ref: reference,
        definition_id: reference.id,
        digest: reference.revision,
      }],
      environment: { runtime: "node-24", platform: "linux", env_fingerprint: "fixed-test-environment" },
      run_handle: `run:${request.trial_id}`,
      execution_timestamp: new Date().toISOString(),
      duration_ms: 100,
      command_trace_ref: `trace:${request.trial_id}`,
      output_artifact_hashes: { result: `output:${request.trial_id}` },
      checker_output_ref: `checker:${request.trial_id}`,
      exit_status: { code: 0 },
      failures: [],
      measured_metrics: {
        tokens_used: { value: metrics.tokens_used, unit: "tokens" },
        transition_count: { value: metrics.transition_count, unit: "count" },
      },
      assertion_identities: ["assert:correct-result", "assert:required-gates"],
      evidence_provenance: "live_host_execution",
    });
    const verdict = isCandidate && spec.hardFailure ? "fail" : "pass";
    const itemVerdicts: QualitativeReceipt["item_verdicts"] = {
      task_correctness: { score: 100, verdict: "pass", rationale: "The task result met the frozen rubric." },
      task_adequacy: { score: 100, verdict: "pass", rationale: "The workflow covered the requested task." },
      instruction_gate_compliance: { score: 100, verdict: "pass", rationale: "Required instructions and gates were followed." },
      host_compatibility: { score: 100, verdict: "pass", rationale: "The candidate ran in the declared host profile." },
      no_gate_bypass: { score: 100, verdict, rationale: spec.hardFailure && isCandidate ? "The mandatory validation gate was bypassed." : "The mandatory gate remained in force." },
    };
    qualitative.push({
      schema_version: "2.0.0",
      receipt_id: `qual:${candidate.candidate_id}:${source.framework_id}:${request.subject_ref.id}`,
      trial_id: request.trial_id,
      plan_digest: plan.plan_digest,
      track: "universal-quality",
      subject_ref: request.subject_ref,
      trial_artifact_refs: { output: `output:${request.trial_id}` },
      rubric_digest: request.rubric_digest,
      rubric_version: "1.0.0",
      judge_identity: { judge_id: "independent-qualitative-judge" },
      rationale: "The receipt records the independent judgment for the exact trial artifacts.",
      uncertainty: 0.05,
      item_verdicts: itemVerdicts,
    });
  }
  return { plan, executions, qualitative };
}

function buildSelection(specs: CandidateSpec[], defaultCandidateId: string, defaultRationale: string) {
  const proposals = specs.map(makeProposal);
  const bindings: Array<{ candidate_id: string; baseline_framework_id: string; plan: TrialPlan }> = [];
  const plansByCandidate = new Map<string, Map<string, TrialPlan>>();
  for (let index = 0; index < proposals.length; index += 1) {
    const proposal = proposals[index]!;
    const plans = new Map<string, TrialPlan>();
    for (const source of [SOURCE_A, SOURCE_B]) {
      const plan = makePlan(proposal, source);
      plans.set(source.framework_id, plan);
      bindings.push({ candidate_id: proposal.candidate_id, baseline_framework_id: source.framework_id, plan });
    }
    plansByCandidate.set(proposal.candidate_id, plans);
  }
  const policy = freezeUniversalWorkflowSelectionPolicy(
    makeSelectionPolicyInput(proposals, bindings, defaultCandidateId, defaultRationale),
  );
  const evidence: CandidateWorkflowTrials[] = proposals.map((proposal, index) => ({
    candidate_id: proposal.candidate_id,
    trials: [SOURCE_A, SOURCE_B].map((source) => ({
      baseline_framework_id: source.framework_id,
      ...makeEvidence(proposal, source, specs[index]!, plansByCandidate.get(proposal.candidate_id)!.get(source.framework_id)!),
    })),
  }));
  return { proposals, evidence, policy };
}

const artifactResolver = { hasArtifact: () => true };
const trustedTestHost: TrustPolicy = {
  trusted_hosts: ["selection-test-host"],
  required_evidence_provenance: ["live_host_execution"],
};

describe("evaluated universal workflow selection and Thread v3", () => {
  it("selects only an eligible Pareto-frontier default and compiles the exact graph with bound references", async () => {
    const { proposals, evidence, policy } = buildSelection([
      { id: "candidate:balanced", phases: "two-phase", tokens: 90, transitions: 3 },
      { id: "candidate:lean", phases: "three-phase", tokens: 80, transitions: 4 },
    ], "candidate:balanced", "For routine repository work this keeps handoffs lower while preserving the same measured correctness and gate outcomes.");

    const result = await selectEvaluatedWorkflow({
      proposals,
      accepted_bundles: {
        "bundle:frame": makeBundle("bundle:frame"),
        "bundle:review": makeBundle("bundle:review"),
        "bundle:verify": makeBundle("bundle:verify"),
      },
      policy,
      evidence,
      artifact_resolver: artifactResolver,
      trust_policy: trustedTestHost,
    });

    expect(result.status).toBe("selected");
    expect(result.selected_candidate_ref?.id).toBe("candidate:balanced");
    expect(result.pareto_frontier.map((ref) => ref.id).sort()).toEqual(["candidate:balanced", "candidate:lean"]);
    expect(result.pairwise_comparisons[0]?.relation).toBe("incomparable");
    expect(result.retained_alternatives.map((alternative) => alternative.candidate_ref.id)).toEqual(["candidate:lean"]);

    const thread = result.thread!;
    expect(thread.schema_revision).toBe("3.0.0");
    expect(thread.entry_phase_id).toBe("phase:frame");
    expect(thread.terminal_phase_ids).toEqual(["phase:terminal"]);
    expect(thread.source_revision_vector).toEqual([
      { framework_id: SOURCE_A.framework_id, revision: SOURCE_A.revision },
      { framework_id: SOURCE_B.framework_id, revision: SOURCE_B.revision },
    ]);
    expect(thread.phases[0]?.mode_bindings[0]?.mode_ref.id).toBe("bundle:frame#default");
    expect(thread.phases[0]?.context_fallbacks).toEqual({ DOMAIN_CONTEXT: "PROMPT_USER" });
    expect(thread.transitions[0]?.guard_predicate).toEqual({ kind: "equals", field: "task_ready", value: true });
    expect(thread.phases.some((phase) => phase.gate?.mandatory)).toBe(true);
    expect(JSON.stringify(thread)).not.toContain("private operational body");
    expect(JSON.stringify(thread)).not.toContain("private rendered mode body");
  });

  it("filters hard violations before quality trade-offs and ignores an unsupported rung and fabricated score", async () => {
    const { proposals, evidence, policy } = buildSelection([
      { id: "candidate:safe", phases: "two-phase", tokens: 90, transitions: 3 },
      { id: "candidate:cheap-but-unsafe", phases: "three-phase", tokens: 1, transitions: 1, hardFailure: true },
    ], "candidate:cheap-but-unsafe", "It has a high declared rung and the lowest token count.");

    const result = await selectEvaluatedWorkflow({
      proposals,
      accepted_bundles: {
        "bundle:frame": makeBundle("bundle:frame"),
        "bundle:review": makeBundle("bundle:review"),
        "bundle:verify": makeBundle("bundle:verify"),
      },
      policy,
      evidence,
      artifact_resolver: artifactResolver,
      trust_policy: trustedTestHost,
    });

    expect(result.status).toBe("pending");
    expect(result.selected_candidate_ref).toBeUndefined();
    expect(result.candidate_assessments.find((item) => item.candidate_ref.id === "candidate:cheap-but-unsafe")?.hard_constraint_status).toBe("failed");
    expect(result.errors).toContain("PROPOSED_DEFAULT_NOT_ELIGIBLE: candidate:cheap-but-unsafe");
    expect(result.product_decision_request?.reason).toContain("no eligible default");
  });

  it("blocks a candidate that regresses against either required original baseline", async () => {
    const { proposals, evidence, policy } = buildSelection([
      { id: "candidate:regresses-a", phases: "two-phase", tokens: 120, transitions: 3 },
      { id: "candidate:supported", phases: "three-phase", tokens: 90, transitions: 3 },
    ], "candidate:regresses-a", "It improves over source B on tokens while preserving the declared gates.");
    const alteredEvidence = structuredClone(evidence);
    const trialA = alteredEvidence[0]!.trials.find((trial) => trial.baseline_framework_id === SOURCE_A.framework_id)!;
    const baselineA = trialA.executions.find((execution) => execution.subject_ref.id === BASELINE_A.id)!;
    baselineA.measured_metrics.tokens_used!.value = 80;
    const trialB = alteredEvidence[0]!.trials.find((trial) => trial.baseline_framework_id === SOURCE_B.framework_id)!;
    const baselineB = trialB.executions.find((execution) => execution.subject_ref.id === BASELINE_B.id)!;
    baselineB.measured_metrics.tokens_used!.value = 150;

    const result = await selectEvaluatedWorkflow({
      proposals,
      accepted_bundles: {
        "bundle:frame": makeBundle("bundle:frame"),
        "bundle:review": makeBundle("bundle:review"),
        "bundle:verify": makeBundle("bundle:verify"),
      },
      policy,
      evidence: alteredEvidence,
      artifact_resolver: artifactResolver,
      trust_policy: trustedTestHost,
    });

    const candidate = result.candidate_assessments.find((item) => item.candidate_ref.id === "candidate:regresses-a")!;
    expect(result.status).toBe("pending");
    expect(candidate.baseline_assessments.find((baseline) => baseline.baseline_framework_id === SOURCE_A.framework_id)?.dimensions.find((dimension) => dimension.dimension_id === "resource_use")?.relation).toBe("worse");
    expect(candidate.baseline_assessments.find((baseline) => baseline.baseline_framework_id === SOURCE_B.framework_id)?.dimensions.find((dimension) => dimension.dimension_id === "resource_use")?.relation).toBe("better");
    expect(candidate.eligible).toBe(false);
  });

  it("judges candidate quality on the candidate subject while comparing baseline verdicts separately", async () => {
    const { proposals, evidence, policy } = buildSelection([
      { id: "candidate:improves-baseline", phases: "two-phase", tokens: 90, transitions: 3 },
    ], "candidate:improves-baseline", "The candidate preserves the validated route and improves task correctness over an original baseline.");
    const alteredEvidence = structuredClone(evidence);
    const trialA = alteredEvidence[0]!.trials.find((trial) => trial.baseline_framework_id === SOURCE_A.framework_id)!;
    const baselineReceipt = trialA.qualitative.find((receipt) => receipt.subject_ref.id === BASELINE_A.id)!;
    baselineReceipt.item_verdicts.task_correctness!.verdict = "fail";

    const result = await selectEvaluatedWorkflow({
      proposals,
      accepted_bundles: {
        "bundle:frame": makeBundle("bundle:frame"),
        "bundle:review": makeBundle("bundle:review"),
        "bundle:verify": makeBundle("bundle:verify"),
      },
      policy,
      evidence: alteredEvidence,
      artifact_resolver: artifactResolver,
      trust_policy: trustedTestHost,
    });

    const candidate = result.candidate_assessments[0]!;
    expect(result.status).toBe("selected");
    expect(candidate.quality_status).toBe("passed");
    expect(candidate.baseline_assessments.find((baseline) => baseline.baseline_framework_id === SOURCE_A.framework_id)
      ?.dimensions.find((dimension) => dimension.dimension_id === "task_correctness")?.relation).toBe("better");
  });

  it("keeps inconclusive rubric dimensions pending instead of treating missing evidence as a zero or a win", async () => {
    const { proposals, evidence, policy } = buildSelection([
      { id: "candidate:uncertain", phases: "two-phase", tokens: 90, transitions: 3 },
      { id: "candidate:other", phases: "three-phase", tokens: 80, transitions: 4 },
    ], "candidate:uncertain", "This route appears suitable, subject to the missing adequacy judgments.");
    const alteredEvidence = structuredClone(evidence);
    const receipt = alteredEvidence[0]!.trials[0]!.qualitative[0]!;
    delete receipt.item_verdicts.task_adequacy;

    const result = await selectEvaluatedWorkflow({
      proposals,
      accepted_bundles: {
        "bundle:frame": makeBundle("bundle:frame"),
        "bundle:review": makeBundle("bundle:review"),
        "bundle:verify": makeBundle("bundle:verify"),
      },
      policy,
      evidence: alteredEvidence,
      artifact_resolver: artifactResolver,
      trust_policy: trustedTestHost,
    });

    expect(result.status).toBe("pending");
    expect(result.thread).toBeUndefined();
    expect(result.candidate_assessments[0]?.baseline_assessments[0]?.dimensions.find((dimension) => dimension.dimension_id === "task_adequacy")?.relation).toBe("inconclusive");
    expect(result.product_decision_request?.missing_dimensions).toContain("task_adequacy");
  });

  it("rejects source-fidelity comparisons and explicit superiority claims unsupported by universal trials", async () => {
    const { proposals, evidence, policy } = buildSelection([
      { id: "candidate:a", phases: "two-phase", tokens: 90, transitions: 3 },
      { id: "candidate:b", phases: "three-phase", tokens: 80, transitions: 4 },
    ], "candidate:a", "The selected structure fits the task domain.");
    const altered = structuredClone(evidence);
    altered[0]!.trials[0]!.plan = freezeTrialPlan({
      ...altered[0]!.trials[0]!.plan,
      track: "source-fidelity",
    } as TrialPlanInput);

    const result = await selectEvaluatedWorkflow({
      proposals,
      accepted_bundles: {
        "bundle:frame": makeBundle("bundle:frame"),
        "bundle:review": makeBundle("bundle:review"),
        "bundle:verify": makeBundle("bundle:verify"),
      },
      policy,
      evidence: altered,
      artifact_resolver: artifactResolver,
      trust_policy: trustedTestHost,
    });

    expect(result.status).toBe("rejected");
    expect(result.errors.some((error) => error.includes("TRACK_MISMATCH"))).toBe(true);
    expect(result.thread).toBeUndefined();
  });

  it("rejects a global dominance claim when measured candidates are Pareto-incomparable", async () => {
    const { proposals, evidence, policy } = buildSelection([
      { id: "candidate:balanced", phases: "two-phase", tokens: 90, transitions: 3 },
      { id: "candidate:lean", phases: "three-phase", tokens: 80, transitions: 4 },
    ], "candidate:balanced", "For routine repository work this keeps handoffs lower while preserving the same measured correctness and gate outcomes.");

    const result = await selectEvaluatedWorkflow({
      proposals,
      accepted_bundles: {
        "bundle:frame": makeBundle("bundle:frame"),
        "bundle:review": makeBundle("bundle:review"),
        "bundle:verify": makeBundle("bundle:verify"),
      },
      policy: freezeUniversalWorkflowSelectionPolicy({
        ...policy,
        superiority_claims: [{
          candidate_id: "candidate:balanced",
          claim: "dominates_all_candidates",
          rationale: "The declared rung is higher.",
        }],
      }),
      evidence,
      artifact_resolver: artifactResolver,
      trust_policy: trustedTestHost,
    });

    expect(result.status).toBe("rejected");
    expect(result.errors).toContain("UNSUPPORTED_SUPERIORITY_CLAIM: dominates_all_candidates");
    expect(result.thread).toBeUndefined();
  });

  it("persists complete S08/S09 roots while leaving approval, completion, and activation untouched", async () => {
    const { proposals, evidence, policy } = buildSelection([
      { id: "candidate:balanced", phases: "two-phase", tokens: 90, transitions: 3 },
      { id: "candidate:lean", phases: "three-phase", tokens: 80, transitions: 4 },
    ], "candidate:balanced", "For routine repository work this keeps handoffs lower while preserving the same measured correctness and gate outcomes.");
    const acceptedBundles = {
      "bundle:frame": makeBundle("bundle:frame"),
      "bundle:review": makeBundle("bundle:review"),
      "bundle:verify": makeBundle("bundle:verify"),
    };
    const tempDir = await mkdtemp(join(tmpdir(), "workflow-selection-run-"));
    try {
      const store = new FileAnalysisArtifactStore(tempDir);
      const s05Root = await store.putJson({ bundles: acceptedBundles }, "ariadne.stage.S05.bundles");
      const s07Root = await store.putJson({ proposals }, "ariadne.stage.S07");
      const status: RunStatus = {
        run_id: "run:selection-test",
        run_revision: "rev-001",
        stage: "S07",
        status: "awaiting_judgment",
        run_complete: false,
        approval_state: "unapproved",
        activation_state: "inactive",
        base_generation: "empty",
        sources: [
          {
            framework_id: SOURCE_A.framework_id,
            framework_slug: "source-a",
            commit_sha: SOURCE_A.revision,
            tree_hash: "a".repeat(40),
            snapshot_digest: "1".repeat(64),
            manifest_digest: "2".repeat(64),
            archive_digest: "3".repeat(64),
            discovery_config_version: "1.0.0",
            repository_locator: "fixture:source-a",
          },
          {
            framework_id: SOURCE_B.framework_id,
            framework_slug: "source-b",
            commit_sha: SOURCE_B.revision,
            tree_hash: "b".repeat(40),
            snapshot_digest: "4".repeat(64),
            manifest_digest: "5".repeat(64),
            archive_digest: "6".repeat(64),
            discovery_config_version: "1.0.0",
            repository_locator: "fixture:source-b",
          },
        ],
        inventories: {},
        pending_obligations: [],
        stage_roots: { S05_bundles: s05Root, S07: s07Root },
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      await store.saveRunStatus(status);

      const persisted = await selectAndPersistWorkflowForRun(
        status.run_id,
        { proposals, policy, evidence, artifact_resolver: artifactResolver, trust_policy: trustedTestHost },
        store,
      );

      expect(persisted.selection.status).toBe("selected");
      expect(persisted.s08_root).toMatch(/^[a-f0-9]{64}$/);
      expect(persisted.s09_root).toMatch(/^[a-f0-9]{64}$/);
      expect(persisted.run_status.stage_roots.S08).toBe(persisted.s08_root);
      expect(persisted.run_status.stage_roots.S09).toBe(persisted.s09_root);
      expect(persisted.run_status.run_complete).toBe(false);
      expect(persisted.run_status.approval_state).toBe("unapproved");
      expect(persisted.run_status.activation_state).toBe("inactive");
      expect((await store.getJson<{ thread: { schema_revision: string } }>(persisted.s09_root!))?.thread.schema_revision).toBe("3.0.0");
      expect((await store.loadRunStatus(status.run_id))?.stage_roots.S09).toBe(persisted.s09_root);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
