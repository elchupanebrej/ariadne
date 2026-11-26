import { createHash } from "node:crypto";
import { chmod, mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { canonicalSerialize, computeCanonicalDigest } from "../../../src/metis/composition/canonical-serialization.js";
import { COMPILER_VERSION, renderBundleModes } from "../../../src/metis/composition/bundle-compilation.js";
import {
  compileWorkflowProposal,
  type SourcePracticeAccounting,
  type WorkflowPhaseDefinition,
  type WorkflowProposal,
  type WorkflowProposalInput,
  type WorkflowTransitionRule,
} from "../../../src/metis/composition/workflow-proposals.js";
import { TALOS_GATE_NAMES } from "../../../src/metis/talos/barrier.js";
import {
  AcceptedThreadNavigationInputSchema,
  compileAcceptedThreadNavigationProjection,
  computePassthroughSkillSlugsDigest,
  type AcceptedThreadNavigationInput,
  type AcceptedThreadNavigationProjection,
} from "../../../src/metis/navigation/accepted-thread-projection.js";
import type {
  AcceptedComposition,
  AcceptedSharedCore,
  BundleArtifactSet,
  BundleDefinition,
  CompiledAsset,
  CompiledBundle,
  CompositionPlan,
  SourceIRSet,
  SourceRealizationArtifactSet,
  SourceRevision,
} from "../../../src/metis/composition/types.js";
import type { AcceptedSelectionAndThread, WorkflowThreadV3 } from "../../../src/metis/composition/workflow-selection.js";

const NOW = "2026-01-01T00:00:00.000Z";
export const ALPHA_ATOM = "atom:alpha:core";
export const ALPHA_OBLIGATION = "ob:alpha:req";
export const BETA_ATOM = "atom:beta:core";
export const BETA_OBLIGATION = "ob:beta:req";
export const CORE_BUNDLE = "bundle:core";
export const STANDALONE_BUNDLE = "bundle:standalone";
export const BLOCKED_BUNDLE = "bundle:blocked";
export const CORE_CAPABILITY = "cap:core";
export const STANDALONE_CAPABILITY = "cap:standalone";
export const CORE_CLAIM = "clm:cap:core";
export const STANDALONE_CLAIM = "clm:cap:standalone";
export const CANDIDATE_ID = "candidate:nav";
export const TASK_ID = "task:routine-engineering";
export const EXISTING_SLUG = "legacy-skill";
export const GUIDE_ASSET_REF = "asset:guide";
export const GUIDE_RELATIVE_PATH = "references/guide.md";
export const GUIDE_CONTENT = "Accepted reference guide for the standalone bundle.\n";

export interface NavigationFixtureOptions {
  coreTaskType?: string;
  failsStandaloneGate?: string;
  quarantinedAtoms?: string[];
  assetContent?: string;
  evidencePlanDigest?: string;
}

export interface NavigationFixture {
  input: AcceptedThreadNavigationInput;
  projection: AcceptedThreadNavigationProjection;
  candidateDigest: string;
  bundleRoot: string;
  s08Root: string;
  points: {
    artifactSetRef: string;
    traceRef: string;
    checkerRef: string;
  };
}

function digest(seed: string): string {
  return createHash("sha256").update(seed).digest("hex");
}

function canonical(value: unknown, domain: string, schemaVersion?: string): string {
  return computeCanonicalDigest(value, domain, schemaVersion);
}

const sources: SourceRevision[] = [
  {
    framework_id: "fmk:alpha",
    framework_slug: "alpha",
    commit_sha: "a".repeat(40),
    tree_hash: "b".repeat(40),
    snapshot_digest: digest("alpha:snapshot"),
    manifest_digest: digest("alpha:manifest"),
    archive_digest: digest("alpha:archive"),
    discovery_config_version: "1.0.0",
    repository_locator: "https://example.test/alpha.git",
  },
  {
    framework_id: "fmk:beta",
    framework_slug: "beta",
    commit_sha: "c".repeat(40),
    tree_hash: "d".repeat(40),
    snapshot_digest: digest("beta:snapshot"),
    manifest_digest: digest("beta:manifest"),
    archive_digest: digest("beta:archive"),
    discovery_config_version: "1.0.0",
    repository_locator: "https://example.test/beta.git",
  },
];

function sourceSpan(frameworkId: string, path: string) {
  return {
    source_ref: frameworkId,
    path,
    file_hash: digest(`${frameworkId}:${path}`),
    byte_range: [0, 10] as [number, number],
  };
}

function sourceIR(): SourceIRSet {
  const alphaAtom = {
    ref: ALPHA_ATOM,
    dimension: "Contracts" as const,
    normative_statement: "Alpha planning contract",
    canonical_body: "Alpha planning body",
    spans: [sourceSpan("fmk:alpha", "skills/alpha/SKILL.md")],
    origin: "source" as const,
  };
  const betaAtom = {
    ref: BETA_ATOM,
    dimension: "Operations" as const,
    normative_statement: "Beta execution contract",
    canonical_body: "Beta execution body",
    spans: [sourceSpan("fmk:beta", "skills/beta/SKILL.md")],
    origin: "source" as const,
  };
  const alphaObligation = {
    ref: ALPHA_OBLIGATION,
    skill_membership: "skill:alpha:core",
    normative_statement: "Alpha planning obligation",
    spans: [sourceSpan("fmk:alpha", "skills/alpha/SKILL.md")],
  };
  const betaObligation = {
    ref: BETA_OBLIGATION,
    skill_membership: "skill:beta:core",
    normative_statement: "Beta execution obligation",
    spans: [sourceSpan("fmk:beta", "skills/beta/SKILL.md")],
  };
  return {
    source_vector_digest: digest("source-vector"),
    skills: {
      "skill:alpha:core": {
        skill_id: "skill:alpha:core",
        atoms: [alphaAtom],
        obligations: [alphaObligation],
        relationships: [],
      },
      "skill:beta:core": {
        skill_id: "skill:beta:core",
        atoms: [betaAtom],
        obligations: [betaObligation],
        relationships: [],
      },
    },
    atoms: { [ALPHA_ATOM]: alphaAtom, [BETA_ATOM]: betaAtom },
    obligations: { [ALPHA_OBLIGATION]: alphaObligation, [BETA_OBLIGATION]: betaObligation },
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

function workflowProposalInput(): WorkflowProposalInput {
  const phases: WorkflowPhaseDefinition[] = [
    {
      phase_id: "plan",
      name: "Plan",
      description: "Plan the accepted engineering task",
      active_bundle_ref: CORE_BUNDLE,
      evidentiary_rung: 1,
      input_pointers: ["TASK_PROMPT"],
      output_pointers: ["PLAN_POINTER"],
      claim_refs: [ALPHA_ATOM, ALPHA_OBLIGATION],
      mode_bindings: [{ mode_id: "mode:standard", is_default: true }],
    },
    {
      phase_id: "build",
      name: "Build",
      description: "Build the planned change",
      active_bundle_ref: CORE_BUNDLE,
      evidentiary_rung: 1,
      input_pointers: ["PLAN_POINTER"],
      output_pointers: ["DIFF_RANGE"],
      claim_refs: [BETA_ATOM, BETA_OBLIGATION],
      mode_bindings: [{ mode_id: "mode:standard", is_default: true }],
    },
    {
      phase_id: "review",
      name: "Review",
      description: "Review the change against the mandatory gate",
      active_bundle_ref: CORE_BUNDLE,
      evidentiary_rung: 1,
      input_pointers: ["DIFF_RANGE"],
      output_pointers: [],
      mode_bindings: [{ mode_id: "mode:standard", is_default: true }],
      gate: { kind: "review", mandatory: true },
    },
  ];
  const transitions: WorkflowTransitionRule[] = [
    {
      from_phase: "plan",
      target_phase: "build",
      condition: "ON_SUCCESS",
      required_output_pointers: ["PLAN_POINTER"],
    },
    {
      from_phase: "build",
      target_phase: "review",
      condition: "ON_SUCCESS",
      required_output_pointers: ["DIFF_RANGE"],
    },
  ];
  return {
    candidate_id: CANDIDATE_ID,
    name: "Routine engineering candidate",
    description: "Whole workflow graph over the accepted core bundle",
    entry_phase_id: "plan",
    terminal_phase_ids: ["review"],
    phases,
    transitions,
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

function asset(content: string): CompiledAsset {
  return {
    asset_ref: GUIDE_ASSET_REF,
    relative_path: GUIDE_RELATIVE_PATH,
    content_digest: createHash("sha256").update(content).digest("hex"),
    git_mode: "100644",
    asset_kind: "reference",
    byte_length: Buffer.byteLength(content),
    content,
  };
}

function definition(
  bundleRef: string,
  atoms: string[],
  options: {
    taskType: string;
    description: string;
    inputs: Record<string, string>;
    outputs: Record<string, string>;
    assetRefs: string[];
  },
): BundleDefinition {
  return {
    bundle_ref: bundleRef,
    single_responsibility_claim: `${bundleRef} owns one accepted responsibility`,
    entry_operation: "execute",
    atom_instance_refs: atoms,
    typed_contracts: { inputs: options.inputs, outputs: options.outputs },
    capability_metadata: { task_type: options.taskType, description: options.description },
    runtime_requirements: { target_profiles: ["framework-neutral"], required_bins: [] },
    dependencies: [],
    asset_refs: options.assetRefs,
  };
}

function compiledBundle(
  definitionValue: BundleDefinition,
  modes: CompositionPlan["modes"],
  localizedAssets: CompiledAsset[],
): CompiledBundle {
  const pre = {
    bundle_ref: definitionValue.bundle_ref,
    single_responsibility_claim: definitionValue.single_responsibility_claim,
    entry_operation: {
      name: definitionValue.entry_operation,
      inputs: definitionValue.typed_contracts.inputs,
      outputs: definitionValue.typed_contracts.outputs,
    },
    canonical_bodies: Object.fromEntries(definitionValue.atom_instance_refs.map((atomRef) => [
      atomRef,
      `Accepted operational body for ${atomRef} in ${definitionValue.bundle_ref}.`,
    ])),
    rendered_modes: renderBundleModes(modes, definitionValue.bundle_ref),
    dependencies: definitionValue.dependencies,
    transitive_dependencies: [],
    localized_assets: localizedAssets,
    package_dependencies: [],
    usability_policy: {
      policy_version: "1.0.0",
      truncate_allowed: false,
      full_instructions_conserved: true,
    },
  };
  return {
    ...pre,
    content_hash: canonical(pre, "ariadne.compiled.bundle", COMPILER_VERSION),
    byte_length: Buffer.byteLength(canonicalSerialize(pre), "utf8"),
  };
}

function bundleArtifactSet(
  bundles: Record<string, CompiledBundle>,
  s04Root: string,
): BundleArtifactSet {
  const assets = bundles[STANDALONE_BUNDLE]?.localized_assets ?? [];
  const assetEntries = assets.map(({ asset_ref, relative_path, asset_kind, git_mode, byte_length, content_digest }) => ({
    asset_ref,
    relative_path,
    asset_kind,
    git_mode,
    byte_length,
    content_digest,
  })).sort((left, right) => left.asset_ref.localeCompare(right.asset_ref));
  const assetManifestDigest = assetEntries.length > 0
    ? canonical(assetEntries, "ariadne.composition.asset_manifest", "1.0.0")
    : undefined;
  const dependencyIdentities = Object.fromEntries(Object.entries(bundles).map(([bundleRef, bundle]) => [
    bundleRef,
    [
      ...(assetManifestDigest ? [`asset:manifest:${assetManifestDigest}`] : []),
      ...bundle.localized_assets.flatMap((entry) => [
        `asset:${entry.asset_ref}`,
        `asset:${entry.asset_ref}:${entry.content_digest}`,
      ]),
    ],
  ]));
  const pre = {
    stage: "S05" as const,
    stage_input_root: s04Root,
    generator_version: COMPILER_VERSION,
    bundles,
    output_memberships: [],
    dependency_identities: dependencyIdentities,
    load_identities: {},
    conflict_judgments: {},
    structural_checks: {},
    created_at: NOW,
  };
  return {
    artifact_set_ref: `artifact-set:bundles:${canonical(pre, "ariadne.bundle.artifact_set", COMPILER_VERSION)}`,
    ...pre,
  };
}

function realizationArtifactSet(s04Root: string, bundleRoot: string): SourceRealizationArtifactSet {
  const pre = {
    stage: "S05" as const,
    stage_input_root: s04Root,
    bundle_set_root: bundleRoot,
    generator_version: "1.0.0",
    realizations: {},
    source_memberships: {},
    provenance: {},
    output_memberships: [],
    created_at: NOW,
  };
  return {
    artifact_set_ref: `artifact-set:realizations:${canonical(pre, "ariadne.realization.artifact_set", "1.0.0")}`,
    ...pre,
  };
}

function comparisonResult(args: {
  track: "source-fidelity" | "universal-quality";
  planDigest: string;
  candidateRef: { kind: string; id: string; revision: string };
  baselineRef: { kind: string; id: string; revision: string };
  cells: unknown[];
  passed: number;
  overall: "passed" | "failed" | "inconclusive" | "pending";
}) {
  return {
    schema_version: "2.0.0",
    comparison_id: `comp-${digest(`comparison:${args.track}:${args.planDigest}`).slice(0, 16)}`,
    plan_digest: args.planDigest,
    track: args.track,
    baseline_ref: args.baselineRef,
    candidate_ref: args.candidateRef,
    total_planned_cells: args.cells.length,
    executed_cells: args.cells.length,
    passed_cells: args.passed,
    failed_cells: 0,
    inconclusive_cells: 0,
    pending_cells: [],
    missing_work: [],
    strata_by_task: {},
    strata_by_subject: {},
    overall_status: args.overall,
    precision_adequate: true,
    stopping_rule_satisfied: true,
    metrics: {},
    provenance_breakdown: { live_host_execution_count: args.cells.length, recorded_surrogate_replay_count: 0 },
    cell_results: args.cells,
  };
}

interface BundleEvidenceInput {
  bundleRef: string;
  contentHash: string;
  artifactSetRef: string;
  claimIds: string[];
  failingGate?: string;
}

function buildEvidence(args: {
  planDigest: string;
  candidateRef: { kind: string; id: string; revision: string };
  artifactSetRef: string;
  bundleRoot: string;
  traceRef: string;
  checkerRef: string;
  bundles: BundleEvidenceInput[];
}) {
  const loadedDefinitions = args.bundles.map((bundle) => ({
    ref: { kind: "ArtifactSet", id: args.artifactSetRef, revision: args.bundleRoot },
    definition_id: bundle.bundleRef,
    digest: bundle.contentHash,
  }));
  const evidence = args.bundles.map((bundle) => {
    const trialId = `trial:navigation-fixture:${bundle.bundleRef}`;
    const executionId = `exec:navigation-fixture:${bundle.bundleRef}`;
    const qualitativeId = `qual:navigation-fixture:${bundle.bundleRef}`;
    const subject = {
      artifact_set_ref: args.artifactSetRef,
      bundle_ref: bundle.bundleRef,
      content_hash: bundle.contentHash,
    };
    const gateFailed = Boolean(bundle.failingGate);
    const itemKeys = [...TALOS_GATE_NAMES, ...bundle.claimIds];
    const itemVerdicts = Object.fromEntries(itemKeys.map((key) => [
      key,
      gateFailed && (TALOS_GATE_NAMES as readonly string[]).includes(key)
        ? { score: 0, verdict: "fail" as const, rationale: "Declared failing bundle-scoped gate for this fixture" }
        : { score: 1, verdict: "pass" as const, rationale: "Accepted fixture verdict" },
    ]));
    const execution = {
      schema_version: "2.0.0" as const,
      receipt_id: executionId,
      trial_id: trialId,
      plan_digest: args.planDigest,
      track: "universal-quality" as const,
      subject_ref: args.candidateRef,
      host_identity: { host_id: "host:navigation-fixture", trust_boundary: "verified_host" as const },
      loaded_definitions: loadedDefinitions,
      environment: { runtime: "node-26", platform: "linux", env_fingerprint: "linux-x64-v1" },
      run_handle: `run:${trialId}`,
      execution_timestamp: NOW,
      duration_ms: 1000,
      command_trace_ref: args.traceRef,
      output_artifact_hashes: {},
      checker_output_ref: args.checkerRef,
      exit_status: { code: 0 },
      failures: [],
      measured_metrics: { tokens_used: { value: 1200, unit: "tokens" } },
      assertion_identities: ["assert:navigation-fixture"],
      evidence_provenance: "live_host_execution" as const,
    };
    const qualitative = {
      schema_version: "2.0.0" as const,
      receipt_id: qualitativeId,
      trial_id: trialId,
      plan_digest: args.planDigest,
      track: "universal-quality" as const,
      subject_ref: args.candidateRef,
      trial_artifact_refs: { "trace.log": args.traceRef },
      rubric_digest: digest("rubric"),
      rubric_version: "universal-quality-v1",
      judge_identity: { judge_id: "judge:external-rubric", model: "judge-model-v1", provider: "judge-provider" },
      rationale: "Independent fixture rubric judgment.",
      uncertainty: 0,
      item_verdicts: itemVerdicts,
    };
    const gatePayloads = TALOS_GATE_NAMES.map((gateName) => ({
      trial_id: trialId,
      execution_receipt_id: executionId,
      qualitative_receipt_id: qualitativeId,
      item_key: gateName,
      gate_name: gateName,
      status: gateFailed ? "failed" as const : "passed" as const,
      evidence_refs: [`execution:${executionId}`, `qualitative:${qualitativeId}#${gateName}`],
      subject,
    }));
    const claimPayloads = bundle.claimIds.map((claimId) => ({
      trial_id: trialId,
      execution_receipt_id: executionId,
      qualitative_receipt_id: qualitativeId,
      item_key: claimId,
      claim_id: claimId,
      rung: 4,
      evidence_refs: [`execution:${executionId}`, `qualitative:${qualitativeId}#${claimId}`],
      subject,
    }));
    const gateRefs = gatePayloads.map((payload) => canonical(payload, "ariadne.navigation.bundle-gate-receipt"));
    const claimRefs = claimPayloads.map((payload) => canonical(payload, "ariadne.navigation.bundle-claim-receipt"));
    const evidenceRefs = [...new Set([
      ...gatePayloads.flatMap((payload) => payload.evidence_refs),
      ...claimPayloads.flatMap((payload) => payload.evidence_refs),
    ])].sort();
    const evidenceRoot = canonical({
      plan_digest: args.planDigest,
      candidate_ref: args.candidateRef,
      bundle_ref: bundle.bundleRef,
      artifact_set_ref: args.artifactSetRef,
      content_hash: bundle.contentHash,
      receipt_refs: [...gateRefs, ...claimRefs].sort(),
      evidence_refs: evidenceRefs,
    }, "ariadne.navigation.bundle-evidence");
    const cell = {
      trial_id: trialId,
      subject_id: args.candidateRef.id,
      task_id: TASK_ID,
      iteration: 1,
      seed: 1,
      status: (gateFailed ? "failed" : "passed") as "failed" | "passed",
      execution_receipt: execution,
      qualitative_receipt: qualitative,
      failures: gateFailed ? ["Declared failing bundle-scoped gate for this fixture"] : [],
      evidence_provenance: "live_host_execution" as const,
      trust_boundary: "verified_host" as const,
    };
    return {
      cell,
      evidence: {
        source_stage: "S08" as const,
        plan_digest: args.planDigest,
        candidate_ref: args.candidateRef,
        bundle_ref: bundle.bundleRef,
        artifact_set_ref: args.artifactSetRef,
        content_hash: bundle.contentHash,
        evidence_refs: evidenceRefs,
        evidence_root: evidenceRoot,
        gate_receipts: gatePayloads.map((payload, index) => ({ ...payload, receipt_ref: gateRefs[index]!, evidence_root: evidenceRoot })),
        claim_evidence: claimPayloads.map((payload, index) => ({ ...payload, receipt_ref: claimRefs[index]!, evidence_root: evidenceRoot })),
      },
    };
  });
  return {
    evidence: evidence.map((entry) => entry.evidence),
    cells: evidence.map((entry) => entry.cell),
  };
}

/**
 * Builds one deterministic accepted S00–S09 navigation input. The pinned corpus
 * and a live host are unavailable in this checkout, so all trial receipts are
 * synthetic replay evidence for protocol determinism only.
 */
export function buildNavigationFixture(options: NavigationFixtureOptions = {}): NavigationFixture {
  const ir = sourceIR();
  const s00Root = digest("S00");
  const s01Root = canonical(ir, "ariadne.stage.S01");
  const core: AcceptedSharedCore = {
    core_ref: "core:navigation-fixture",
    atom_set_root: digest("atom-set"),
    scope_digest: digest("scope"),
    classes: {},
    atom_dispositions: { [ALPHA_ATOM]: "source_only", [BETA_ATOM]: "source_only" },
    quarantined_atoms: options.quarantinedAtoms ?? [],
    source_only_atoms: [ALPHA_ATOM, BETA_ATOM],
    created_at: NOW,
  };
  const s03Root = canonical(core, "ariadne.core.accepted");
  const guide = asset(options.assetContent ?? GUIDE_CONTENT);
  const modes: CompositionPlan["modes"] = {
    "mode:standard": {
      mode_ref: "mode:standard",
      mode_name: "standard",
      typed_parameters: { rigor: "standard" },
      predicate: { kind: "constant", value: true },
      body: "Standard accepted mode body.",
      is_default: true,
    },
  };
  const plan: CompositionPlan = {
    plan_ref: "plan:navigation-fixture",
    core_ref: core.core_ref,
    bundle_specs: {
      [CORE_BUNDLE]: definition(CORE_BUNDLE, [ALPHA_ATOM], {
        taskType: options.coreTaskType ?? "routine-engineering",
        description: "Run the accepted routine-engineering core",
        inputs: { TASK_PROMPT: "task" },
        outputs: { DIFF_RANGE: "diff" },
        assetRefs: [],
      }),
      [STANDALONE_BUNDLE]: definition(STANDALONE_BUNDLE, [BETA_ATOM], {
        taskType: "domain-context-review",
        description: "Review accepted domain context as a standalone capability",
        inputs: { DOMAIN_CONTEXT: "context" },
        outputs: { PLAN_POINTER: "plan" },
        assetRefs: [GUIDE_ASSET_REF],
      }),
      [BLOCKED_BUNDLE]: definition(BLOCKED_BUNDLE, [BETA_ATOM], {
        taskType: "blocked-experiment",
        description: "Bundle without accepted bundle-scoped evidence",
        inputs: { DOMAIN_CONTEXT: "context" },
        outputs: {},
        assetRefs: [],
      }),
    },
    modes,
    source_realizations: {},
    practice_dispositions: {
      [ALPHA_ATOM]: { action: "compose", rationale: "Alpha planning is composed into the default route." },
      [ALPHA_OBLIGATION]: { action: "compose", rationale: "Alpha obligation remains in the accepted core." },
      [BETA_ATOM]: { action: "compose", rationale: "Beta execution is composed into the default route." },
      [BETA_OBLIGATION]: { action: "compose", rationale: "Beta obligation remains in the accepted core." },
    },
    conflict_resolutions: {},
    capability_contracts: {
      [CORE_CAPABILITY]: { bundle_refs: [CORE_BUNDLE, STANDALONE_BUNDLE], claim_refs: [CORE_CLAIM] },
      [STANDALONE_CAPABILITY]: { bundle_refs: [STANDALONE_BUNDLE], claim_refs: [STANDALONE_CLAIM] },
    },
    created_at: NOW,
  };
  const composition: AcceptedComposition = {
    composition_ref: "composition:navigation-fixture",
    plan_root: canonical(plan, "ariadne.composition.plan"),
    plan,
    created_at: NOW,
  };
  const s04Root = canonical(composition, "ariadne.composition.accepted");
  const bundles: Record<string, CompiledBundle> = {
    [CORE_BUNDLE]: compiledBundle(plan.bundle_specs[CORE_BUNDLE]!, modes, []),
    [STANDALONE_BUNDLE]: compiledBundle(plan.bundle_specs[STANDALONE_BUNDLE]!, modes, [guide]),
    [BLOCKED_BUNDLE]: compiledBundle(plan.bundle_specs[BLOCKED_BUNDLE]!, modes, []),
  };
  const bundleSet = bundleArtifactSet(bundles, s04Root);
  const bundleRoot = canonical(bundleSet, "ariadne.composition.json");
  const realizationSet = realizationArtifactSet(s04Root, bundleRoot);
  const realizationRoot = canonical(realizationSet, "ariadne.composition.json");
  const s06Result = comparisonResult({
    track: "source-fidelity",
    planDigest: digest("s06-plan"),
    candidateRef: { kind: "SourceRealization", id: "realization:fixture", revision: realizationRoot },
    baselineRef: { kind: "OriginalFrameworkArchiveBaseline", id: "fmk:alpha", revision: sources[0]!.archive_digest },
    cells: [],
    passed: 0,
    overall: "pending",
  });
  const s06Root = canonical(s06Result, "ariadne.stage.S06");
  const proposalInputRoots = {
    S00: s00Root,
    S01: s01Root,
    S03: s03Root,
    S04: s04Root,
    S05_bundles: bundleRoot,
    S05_realizations: realizationRoot,
    S06: s06Root,
  };
  const proposal: WorkflowProposal = compileWorkflowProposal(workflowProposalInput(), {
    input_roots: proposalInputRoots,
    created_at: NOW,
  });
  const candidateDigest = proposal.candidate_digest;
  const candidateRef = { kind: "WorkflowCandidate", id: CANDIDATE_ID, revision: candidateDigest };
  const s07Root = digest("S07");
  const planDigest = options.evidencePlanDigest ?? digest("s08-plan");
  const traceRef = digest("trace");
  const checkerRef = digest("checker");
  const built = buildEvidence({
    planDigest,
    candidateRef,
    artifactSetRef: bundleSet.artifact_set_ref,
    bundleRoot,
    traceRef,
    checkerRef,
    bundles: [
      { bundleRef: CORE_BUNDLE, contentHash: bundles[CORE_BUNDLE]!.content_hash, artifactSetRef: bundleSet.artifact_set_ref, claimIds: [CORE_CLAIM] },
      { bundleRef: STANDALONE_BUNDLE, contentHash: bundles[STANDALONE_BUNDLE]!.content_hash, artifactSetRef: bundleSet.artifact_set_ref, claimIds: [CORE_CLAIM, STANDALONE_CLAIM], failingGate: options.failsStandaloneGate },
    ],
  });
  const baselineRef = { kind: "OriginalFrameworkArchiveBaseline", id: "fmk:alpha", revision: sources[0]!.archive_digest };
  const comparison = comparisonResult({
    track: "universal-quality",
    planDigest,
    candidateRef,
    baselineRef,
    cells: built.cells,
    passed: built.cells.filter((cell) => cell.status === "passed").length,
    overall: built.cells.every((cell) => cell.status === "passed") ? "passed" : "failed",
  });
  const s08Result = {
    schema_version: "1.0.0" as const,
    run_id: "run-navigation-fixture",
    input_roots: { ...proposalInputRoots, S07: s07Root },
    source_revision_vector: sources,
    source_fidelity_ref: s06Root,
    candidate_set_ref: s07Root,
    plan_set_ref: digest("S08_plans"),
    receipt_set_ref: digest("S08_receipts"),
    pairs: [{
      candidate_ref: candidateRef,
      baseline_ref: baselineRef,
      plan: {
        schema_version: "2.0.0" as const,
        plan_id: "plan-navigation-fixture",
        plan_digest: planDigest,
        track: "universal-quality" as const,
        claim_refs: [CORE_CLAIM, STANDALONE_CLAIM],
        baseline_artifact_set_ref: baselineRef,
        candidate_artifact_set_ref: candidateRef,
        tasks: [{
          task_id: TASK_ID,
          task_digest: digest("task"),
          fixture_digest: digest("fixture"),
          checker_digest: digest("checker"),
          rubric_digest: digest("rubric"),
        }],
        applicability: [
          { subject_ref: candidateRef, applicable: true },
          { subject_ref: baselineRef, applicable: true },
        ],
        hard_constraints: [...TALOS_GATE_NAMES],
        host_config_digest: digest("host-config"),
        seed_schedule: [1],
        iteration_schedule: [1],
        metrics_thresholds: { tokens_used: { max: 100000, unit: "tokens" } },
        confidence_stopping_rule: { rule_name: "fixture", min_samples: 1, max_samples: 1, target_precision: 1 },
        host_config: {
          host_id: "host:navigation-fixture",
          model: "fixture-model",
          provider: "fixture-provider",
          configuration: { env_fingerprint: "linux-x64-v1" },
          config_digest: digest("host-config"),
        },
        quality_dimensions: [],
        comparison_policy_version: "pareto-1" as const,
      },
      comparison,
    }],
    bundle_navigation_evidence: built.evidence,
    created_at: NOW,
  };
  const s08Root = canonical(s08Result, "ariadne.stage.S08");
  const inputRoots = {
    ...proposalInputRoots,
    S07: s07Root,
    S08: s08Root,
  };
  const evidenceVector = Object.entries(inputRoots)
    .map(([stage, ref]) => ({
      stage: stage === "S05_bundles" || stage === "S05_realizations" ? "S05" as const : stage as WorkflowThreadV3["evidence_vector"][number]["stage"],
      ref,
    }))
    .sort((left, right) => `${left.stage}:${left.ref}`.localeCompare(`${right.stage}:${right.ref}`));
  const selectionRef = digest("selection-decision");
  const threadPayload = {
    schema_version: "3.0.0" as const,
    selected_candidate_ref: candidateRef,
    evaluated_candidate_digest: candidateDigest,
    selection_ref: selectionRef,
    comparison_set_ref: s08Root,
    input_roots: inputRoots,
    source_revision_vector: sources,
    evidence_vector: evidenceVector,
    created_at: NOW,
    workflow_graph: proposal,
  };
  const threadDigest = canonical(threadPayload, "ariadne.thread.v3");
  const thread: WorkflowThreadV3 = {
    ...threadPayload,
    thread_id: `thread-v3-${threadDigest.slice(0, 16)}`,
    thread_digest: threadDigest,
  };
  const threadRef = canonical(thread, "ariadne.thread.v3");
  const selection: AcceptedSelectionAndThread = {
    schema_version: "1.0.0",
    run_id: "run-navigation-fixture",
    input_roots: inputRoots,
    selected_candidate_ref: candidateRef,
    selection_ref: selectionRef,
    comparison_set_ref: s08Root,
    thread_ref: threadRef,
    retained_alternatives: [],
    source_revision_vector: sources,
    created_at: NOW,
  };
  const acceptedS09Root = canonical(selection, "ariadne.stage.S09");
  const overlay = {
    overlay_id: "overlay:navigation-fixture",
    namespace: ".agents/skills",
    passthrough_membership_digest: computePassthroughSkillSlugsDigest([EXISTING_SLUG]),
  };
  const input = AcceptedThreadNavigationInputSchema.parse({
    accepted_s09_root: acceptedS09Root,
    accepted_s00_source_vector_digest: ir.source_vector_digest,
    accepted_selection: selection,
    thread,
    source_ir: ir,
    accepted_core: core,
    accepted_composition: composition,
    bundle_artifact_set: bundleSet,
    realization_artifact_set: realizationSet,
    accepted_s06_result: s06Result,
    accepted_s08_result: s08Result,
    overlay,
    existing_skill_slugs: [EXISTING_SLUG],
  });
  const projection = compileAcceptedThreadNavigationProjection(input);
  return {
    input,
    projection,
    candidateDigest,
    bundleRoot,
    s08Root,
    points: { artifactSetRef: bundleSet.artifact_set_ref, traceRef, checkerRef },
  };
}

export async function writeProjection(
  root: string,
  projection: AcceptedThreadNavigationProjection,
): Promise<void> {
  for (const file of projection.outputs) {
    const target = join(root, file.path);
    await mkdir(dirname(target), { recursive: true });
    const bytes = file.content_base64 === undefined
      ? Buffer.from(file.content ?? "", "utf8")
      : Buffer.from(file.content_base64, "base64");
    await writeFile(target, bytes, { mode: file.executable ? 0o755 : 0o644 });
    if (file.executable) await chmod(target, 0o755);
  }
}

export function manifestPathFor(root: string): string {
  return join(root, ".ariadne/metis/navigation/generation-manifest.json");
}
