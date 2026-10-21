import { z } from "zod";
import { canonicalSerialize, computeCanonicalDigest, computeRawDigest } from "./canonical-serialization.js";
import { recordResultDependencies } from "./invalidation.js";
import type {
  AnalysisArtifactStore,
  Digest,
  RunStatus,
  SourceRevision,
} from "./types.js";
import {
  createStoreArtifactResolver,
  validateExecutionReceipt,
  type ExecutionReceipt,
  type TrialRequest,
  type TrustPolicy,
} from "./trial-receipts.js";
import { NormalizedRelativePathSchema } from "../ingestion/manifest.js";
import {
  ACCEPTED_NAVIGATION_PATHS,
  AcceptedNavigationOwnershipManifestSchema,
  acceptedNavigationArtifactSetRoot,
} from "../navigation/accepted-projection.js";

export const APPROVED_GENERATION_SCHEMA_VERSION = "1.0.0" as const;

export const APPROVED_STAGE_ROOT_KEYS = [
  "S00",
  "S01",
  "S02",
  "S03",
  "S04",
  "S05_bundles",
  "S05_realizations",
  "S06",
  "S07",
  "S08",
  "S09",
  "S10",
] as const;

const DigestSchema = z.string().regex(/^[a-f0-9]{64}$/);
const StageRootKeySchema = z.enum(APPROVED_STAGE_ROOT_KEYS);
const RequirementIdSchema = z.enum(["R01", "R02", "R03", "R04", "R05", "R06", "R07", "R08", "R09"]);
const GitModeSchema = z.enum(["100644", "100755", "120000"]);

export const GenerationSourceRevisionSchema = z.object({
  framework_id: z.string().min(1),
  framework_slug: z.string().min(1),
  commit_sha: z.string().regex(/^[a-f0-9]{40}$/),
  tree_hash: z.string().regex(/^[a-f0-9]{40}$/),
  snapshot_digest: DigestSchema,
  manifest_digest: DigestSchema,
  archive_digest: DigestSchema,
  discovery_config_version: z.string().min(1),
  repository_locator: z.string().min(1),
  registered_aliases: z.array(z.string().min(1)).optional(),
}).strict();

export const GenerationArtifactMembershipSchema = z.object({
  path: NormalizedRelativePathSchema,
  digest: DigestSchema,
  git_mode: GitModeSchema,
  link_target: z.string().optional(),
}).strict().superRefine((item, context) => {
  if (item.git_mode === "120000" && item.link_target === undefined) {
    context.addIssue({ code: "custom", path: ["link_target"], message: "Symlink outputs require their literal link target" });
  }
  if (item.git_mode !== "120000" && item.link_target !== undefined) {
    context.addIssue({ code: "custom", path: ["link_target"], message: "Only symlink outputs may include a link target" });
  }
});
export type GenerationArtifactMembership = z.infer<typeof GenerationArtifactMembershipSchema>;

export const CompleteArtifactSchema = GenerationArtifactMembershipSchema.extend({
  kind: z.enum([
    "source-archive",
    "source-manifest",
    "shared-bundle",
    "shared-asset",
    "source-realization",
    "native-realization",
    "source-index",
    "provenance",
    "command-mapping",
    "thread",
    "navigation-catalog",
    "master-path",
    "navigator",
    "discovery-skill",
    "navigation-asset",
    "evidence",
    "other",
  ]),
  source_refs: z.array(z.string().min(1)).min(1),
  /** Compiler-level content identity where it differs from the raw file digest. */
  stage_content_hash: DigestSchema.optional(),
}).strict();
export type CompleteArtifact = z.infer<typeof CompleteArtifactSchema>;

export const GenerationGateOutcomeSchema = z.object({
  obligation_id: z.string().min(1),
  requirement_id: RequirementIdSchema,
  subject_ref: z.object({
    kind: z.string().min(1),
    id: z.string().min(1),
    revision: DigestSchema,
  }).strict(),
  applicability: z.literal("applicable"),
  status: z.enum(["passed", "failed", "pending", "unavailable", "inconclusive"]),
  method: z.enum(["structural", "semantic_judgment", "host_execution"]),
  reason: z.string().min(1).optional(),
  /** All accepted roots that the evidence was evaluated against. */
  accepted_stage_refs: z.record(StageRootKeySchema, DigestSchema),
  evidence_refs: z.array(DigestSchema),
}).strict().superRefine((outcome, context) => {
  if (outcome.status === "passed" && outcome.evidence_refs.length === 0) {
    context.addIssue({ code: "custom", path: ["evidence_refs"], message: "Passing gate outcomes require at least one evidence root" });
  }
});
export type GenerationGateOutcome = z.infer<typeof GenerationGateOutcomeSchema>;

export const GenerationGateReportSchema = z.object({
  schema: z.literal("1.0.0"),
  run_id: z.string().min(1),
  source_vector_digest: DigestSchema,
  accepted_stage_refs: z.record(StageRootKeySchema, DigestSchema),
  policy_digest: DigestSchema,
  trust_policy_digest: DigestSchema,
  candidate_manifest_digest: DigestSchema,
  outcomes: z.array(GenerationGateOutcomeSchema),
  result: z.enum(["passed", "blocked"]),
  blocked_obligations: z.array(z.string()),
}).strict();
export type GenerationGateReport = z.infer<typeof GenerationGateReportSchema>;

const ObjectRefSchema = z.object({
  kind: z.string().min(1),
  id: z.string().min(1),
  revision: DigestSchema,
}).strict();

const HostPilotRequestSchema = z.object({
  schema_version: z.literal("2.0.0"),
  trial_id: z.string().min(1),
  plan_digest: DigestSchema,
  track: z.literal("host-pilot"),
  subject_ref: ObjectRefSchema,
  baseline_ref: ObjectRefSchema.optional(),
  task_id: z.string().min(1),
  task_digest: DigestSchema,
  fixture_digest: DigestSchema,
  checker_digest: DigestSchema,
  rubric_digest: DigestSchema,
  host_config: z.object({
    host_id: z.string().min(1),
    model: z.string().min(1),
    provider: z.string().min(1),
    configuration: z.record(z.string(), z.unknown()),
    config_digest: DigestSchema,
  }).strict(),
  iteration: z.number().int().nonnegative(),
  seed: z.number().int(),
  applicable: z.literal(true),
  claim_refs: z.array(z.string().min(1)).min(1),
}).strict();

const HostPilotExecutionReceiptSchema = z.object({
  schema_version: z.literal("2.0.0"),
  receipt_id: z.string().min(1),
  trial_id: z.string().min(1),
  plan_digest: DigestSchema,
  track: z.literal("host-pilot"),
  subject_ref: ObjectRefSchema,
  host_identity: z.object({
    host_id: z.string().min(1),
    trust_boundary: z.enum(["verified_host", "untrusted_self_report", "surrogate_replay", "local_sandbox"]),
    version: z.string().optional(),
  }).strict(),
  loaded_definitions: z.array(z.object({
    ref: ObjectRefSchema,
    definition_id: z.string().min(1),
    digest: DigestSchema,
  }).strict()),
  environment: z.object({ runtime: z.string().min(1), platform: z.string().min(1), env_fingerprint: z.string().min(1) }).strict(),
  run_handle: z.string().min(1),
  execution_timestamp: z.string().datetime(),
  duration_ms: z.number().nonnegative(),
  command_trace_ref: DigestSchema,
  output_artifact_hashes: z.record(z.string(), DigestSchema),
  checker_output_ref: DigestSchema,
  exit_status: z.object({ code: z.number().int(), signal: z.string().optional() }).strict(),
  failures: z.array(z.string()),
  measured_metrics: z.record(z.string(), z.object({ value: z.number(), unit: z.string().min(1) }).strict()),
  assertion_identities: z.array(z.string().min(1)),
  evidence_provenance: z.literal("live_host_execution"),
}).strict();

export const GenerationHostPilotEvidenceSchema = z.object({
  schema: z.literal("1.0.0"),
  kind: z.literal("host-pilot-execution"),
  trust_policy_digest: DigestSchema,
  request: HostPilotRequestSchema,
  receipt: HostPilotExecutionReceiptSchema,
}).strict();
export type GenerationHostPilotEvidence = z.infer<typeof GenerationHostPilotEvidenceSchema>;

export const GenerationCompletionReportSchema = z.object({
  schema: z.literal("1.0.0"),
  run_id: z.string().min(1),
  run_complete: z.literal(false),
  approval_state: z.enum(["unapproved", "approved"]),
  activation_state: z.literal("inactive"),
  candidate_ready: z.boolean(),
  requirements: z.record(RequirementIdSchema, z.object({
    satisfied: z.boolean(),
    candidate_ready: z.boolean().optional(),
    missing_obligations: z.array(z.string()),
  }).strict()),
}).strict();
export type GenerationCompletionReport = z.infer<typeof GenerationCompletionReportSchema>;

export const ApprovedGenerationSchema = z.object({
  schema: z.literal(APPROVED_GENERATION_SCHEMA_VERSION),
  generation_ref: z.string().regex(/^generation:[a-f0-9]{64}$/),
  input_roots: z.record(z.string().min(1), DigestSchema),
  source_vector: z.array(GenerationSourceRevisionSchema).min(1),
  accepted_stage_refs: z.record(StageRootKeySchema, DigestSchema),
  complete_artifact_manifest: z.array(CompleteArtifactSchema).min(1),
  gate_report_ref: DigestSchema,
  completion_report_ref: DigestSchema,
  policy_compiler_versions: z.object({
    policy_version: z.string().min(1),
    policy_digest: DigestSchema,
    trust_policy_digest: DigestSchema,
    compiler_versions: z.record(z.string().min(1), z.string().min(1)),
  }).strict(),
  retained_cas_roots: z.array(DigestSchema).min(1),
}).strict();
export type ApprovedGeneration = z.infer<typeof ApprovedGenerationSchema>;

export const GenerationSealRequestSchema = z.object({
  candidate_manifest: z.unknown(),
  policy_version: z.string().min(1),
  policy_digest: DigestSchema,
  trust_policy_digest: DigestSchema,
  trust_policy: z.object({
    trusted_hosts: z.array(z.string().min(1)).optional(),
    allow_untrusted_self_report: z.boolean().optional(),
    allow_surrogate_replay: z.boolean().optional(),
    required_evidence_provenance: z.array(z.enum(["live_host_execution", "recorded_surrogate_replay"])).optional(),
  }).strict(),
  compiler_versions: z.record(z.string().min(1), z.string().min(1)),
  gate_report_ref: DigestSchema,
  complete_artifact_manifest: z.array(CompleteArtifactSchema),
  expected_membership: z.array(GenerationArtifactMembershipSchema),
  physical_membership: z.array(GenerationArtifactMembershipSchema),
  indexed_membership: z.array(GenerationArtifactMembershipSchema),
}).strict();
export type GenerationSealRequest = z.infer<typeof GenerationSealRequestSchema>;

export interface GenerationSealRequestWithBytes extends GenerationSealRequest {
  artifact_bytes: Readonly<Record<string, Uint8Array>>;
}

export interface GenerationSealResult {
  decision: "approved" | "blocked";
  generation?: ApprovedGeneration;
  generation_cas_ref?: Digest;
  gate_report: GenerationGateReport;
  gate_report_ref: Digest;
  completion_report: GenerationCompletionReport;
  completion_report_ref: Digest;
  status: RunStatus;
}

export class GenerationSealError extends Error {
  readonly code: string;
  constructor(message: string, code = "GENERATION_SEAL_ERROR") {
    super(message);
    this.name = "GenerationSealError";
    this.code = code;
  }
}

/**
 * Seal an immutable S00–S10 candidate into CAS. This records approval eligibility only;
 * it never writes an active pointer, materializes output paths, or produces an activation receipt.
 */
export async function sealApprovedGeneration(
  runRef: RunStatus | string,
  requestValue: GenerationSealRequestWithBytes,
  store: AnalysisArtifactStore,
): Promise<GenerationSealResult> {
  const status = typeof runRef === "string" ? await store.loadRunStatus(runRef) : await store.loadRunStatus(runRef.run_id);
  if (!status) throw new GenerationSealError(`Composition run '${typeof runRef === "string" ? runRef : runRef.run_id}' not found`, "RUN_NOT_FOUND");
  if (typeof runRef !== "string" && status.run_revision !== runRef.run_revision) {
    throw new GenerationSealError(`Run changed from ${runRef.run_revision} to ${status.run_revision}; reload before sealing`, "RUN_CHANGED");
  }
  if (status.approval_state === "approved" || status.activation_state !== "inactive" || status.run_complete) {
    throw new GenerationSealError("Generation sealing requires a current, inactive, unapproved run", "STALE_REVISION");
  }

  const { artifact_bytes: artifactBytesByPath, ...requestInput } = requestValue;
  const request = GenerationSealRequestSchema.parse(requestInput);
  const candidateManifest = AcceptedNavigationOwnershipManifestSchema.parse(request.candidate_manifest);
  const acceptedStageRefs = requireAcceptedStageRefs(status);
  const sources = [...status.sources].sort(compareSource);
  const sourceVectorDigest = computeCanonicalDigest(sources, "ariadne.generation.source-vector", APPROVED_GENERATION_SCHEMA_VERSION);
  const candidateManifestDigest = computeCanonicalDigest(candidateManifest, "ariadne.navigation.candidate.manifest", candidateManifest.schema_version);
  const trustPolicyDigest = computeGenerationTrustPolicyDigest(request.trust_policy);
  if (request.trust_policy_digest !== trustPolicyDigest) {
    throw new GenerationSealError("The supplied trust policy does not match its declared digest", "TRUST_POLICY_MISMATCH");
  }
  const candidateSubject = {
    kind: "GenerationCandidate",
    id: `candidate:${candidateManifest.artifact_set_root}`,
    revision: candidateManifestDigest,
  };

  const sourceGateReportValue = await store.getJson<unknown>(request.gate_report_ref);
  if (sourceGateReportValue === null) throw new GenerationSealError("The referenced generation GateReport is unavailable", "GATE_REPORT_MISSING");
  if (computeCanonicalDigest(sourceGateReportValue, "ariadne.generation.gate-report", APPROVED_GENERATION_SCHEMA_VERSION) !== request.gate_report_ref) {
    throw new GenerationSealError("The referenced generation GateReport does not match its CAS identity", "GATE_REPORT_DIGEST_MISMATCH");
  }
  const sourceGateReport = GenerationGateReportSchema.parse(sourceGateReportValue);
  validateGateReportIdentity(sourceGateReport, status.run_id, sourceVectorDigest, acceptedStageRefs, request.policy_digest, trustPolicyDigest, candidateManifestDigest);
  validateGateReportSummary(sourceGateReport);

  const artifactBytes = new Map<string, Buffer>();
  for (const artifact of request.complete_artifact_manifest) {
    const bytes = artifactBytesByPath[artifact.path];
    if (!bytes) throw new GenerationSealError(`Artifact bytes are missing for '${artifact.path}'`, "OUTPUT_MISSING");
    const raw = Buffer.from(bytes);
    if (computeRawDigest(raw) !== artifact.digest) {
      throw new GenerationSealError(`Artifact '${artifact.path}' does not match its declared raw digest`, "OUTPUT_DIGEST_MISMATCH");
    }
    validateLinkBytes(artifact, raw);
    artifactBytes.set(artifact.path, raw);
    if (await store.putArtifact(raw) !== artifact.digest) {
      throw new GenerationSealError(`Artifact '${artifact.path}' could not be retained under its declared CAS digest`, "OUTPUT_CAS_MISMATCH");
    }
  }

  const closureErrors = await validateAcceptedClosure(status, acceptedStageRefs, candidateManifest, request.complete_artifact_manifest, artifactBytes, store);
  const membershipErrors = compareMemberships(
    request.complete_artifact_manifest,
    request.expected_membership,
    request.physical_membership,
    request.indexed_membership,
  );
  const outcomes = await bindAndCompleteOutcomes(
    sourceGateReport.outcomes,
    acceptedStageRefs,
    candidateSubject,
    candidateManifest,
    request.trust_policy,
    trustPolicyDigest,
    store,
    status.pending_obligations,
    closureErrors.concat(membershipErrors),
  );
  const blocked = outcomes.filter((outcome) => outcome.status !== "passed").map((outcome) => outcome.obligation_id).sort();

  const gateReport = GenerationGateReportSchema.parse({
    ...sourceGateReport,
    outcomes,
    result: blocked.length === 0 ? "passed" : "blocked",
    blocked_obligations: blocked,
  });
  const gateReportRef = await store.putJson(gateReport, "ariadne.generation.gate-report", APPROVED_GENERATION_SCHEMA_VERSION);

  const completionReport = createGenerationCompletionReport(status.run_id, gateReport);
  const completionReportRef = await store.putJson(completionReport, "ariadne.generation.completion-report", APPROVED_GENERATION_SCHEMA_VERSION);

  const retainedRoots = uniqueSorted([
    ...Object.values(status.stage_roots),
    ...Object.values(acceptedStageRefs),
    ...status.sources.flatMap((source) => [source.manifest_digest, source.archive_digest]),
    ...(status.invalidated_results?.map((entry) => entry.result_ref) ?? []),
    ...outcomes.flatMap((outcome) => outcome.evidence_refs),
    ...request.complete_artifact_manifest.map((artifact) => artifact.digest),
    gateReportRef,
    completionReportRef,
  ]);
  for (const ref of retainedRoots) {
    if (!(await store.getArtifact(ref))) throw new GenerationSealError(`Referenced CAS root '${ref}' is unavailable`, "CAS_ROOT_MISSING");
  }

  if (blocked.length > 0) {
    const nextStatus = structuredClone(status);
    nextStatus.run_revision = nextRunRevision(status.run_revision);
    nextStatus.stage = "S11";
    nextStatus.status = "blocked";
    nextStatus.run_complete = false;
    nextStatus.approval_state = "unapproved";
    nextStatus.activation_state = "inactive";
    nextStatus.stage_roots.S11_pending = gateReportRef;
    const preexistingObligationIds = new Set(nextStatus.pending_obligations.map((obligation) => obligation.id));
    nextStatus.pending_obligations = [
      ...nextStatus.pending_obligations.filter((obligation) => obligation.stage !== "S11"),
      ...blocked.filter((id) => !preexistingObligationIds.has(id)).map((id) => ({
        id: `ob:s11:${id}`,
        stage: "S11" as const,
        scope_key: id,
        requirement_ids: [outcomes.find((outcome) => outcome.obligation_id === id)?.requirement_id ?? "R09"],
        claim_ref: `claim:generation:${id}`,
        required_method: "current-trusted-accepted-evidence",
        minimum_evidence: "all-current-stage-and-output-references",
        reason: gateReasonFor(id, outcomes, closureErrors, membershipErrors),
      })),
    ];
    recordResultDependencies(nextStatus, gateReportRef, approvalDependencies(acceptedStageRefs, request, gateReport, retainedRoots.filter((ref) => ref !== gateReportRef && ref !== completionReportRef)));
    nextStatus.updated_at = new Date().toISOString();
    await store.saveRunStatus(nextStatus);
    return {
      decision: "blocked",
      gate_report: gateReport,
      gate_report_ref: gateReportRef,
      completion_report: completionReport,
      completion_report_ref: completionReportRef,
      status: nextStatus,
    };
  }

  const completeArtifactManifest = [...request.complete_artifact_manifest].sort(compareArtifact);
  const inputRoots = {
    base_generation: computeCanonicalDigest(status.base_generation, "ariadne.generation.base-input", APPROVED_GENERATION_SCHEMA_VERSION),
    source_vector: sourceVectorDigest,
    accepted_stage_set: computeCanonicalDigest(acceptedStageRefs, "ariadne.generation.accepted-stages", APPROVED_GENERATION_SCHEMA_VERSION),
    gate_report: gateReportRef,
    candidate_manifest: candidateManifestDigest,
    artifact_closure: computeCanonicalDigest(completeArtifactManifest, "ariadne.generation.artifact-closure", APPROVED_GENERATION_SCHEMA_VERSION),
    policy: request.policy_digest,
    trust: request.trust_policy_digest,
    compiler_versions: computeCanonicalDigest(request.compiler_versions, "ariadne.generation.compiler-versions", APPROVED_GENERATION_SCHEMA_VERSION),
  };
  const generationPayload = {
    schema: APPROVED_GENERATION_SCHEMA_VERSION,
    input_roots: inputRoots,
    source_vector: sources,
    accepted_stage_refs: acceptedStageRefs,
    complete_artifact_manifest: completeArtifactManifest,
    gate_report_ref: gateReportRef,
    completion_report_ref: completionReportRef,
    policy_compiler_versions: {
      policy_version: request.policy_version,
      policy_digest: request.policy_digest,
      trust_policy_digest: request.trust_policy_digest,
      compiler_versions: request.compiler_versions,
    },
    retained_cas_roots: retainedRoots,
  };
  const generationDigest = computeCanonicalDigest(generationPayload, "ariadne.approved.generation", APPROVED_GENERATION_SCHEMA_VERSION);
  const generation = ApprovedGenerationSchema.parse({
    ...generationPayload,
    generation_ref: `generation:${generationDigest}`,
  });
  const generationCasRef = await store.putJson(generation, "ariadne.generation.approved", APPROVED_GENERATION_SCHEMA_VERSION);

  const nextStatus = structuredClone(status);
  nextStatus.run_revision = nextRunRevision(status.run_revision);
  nextStatus.stage = "S11";
  nextStatus.status = "ready_to_activate";
  nextStatus.run_complete = false;
  nextStatus.approval_state = "approved";
  nextStatus.activation_state = "inactive";
  nextStatus.stage_roots.S11 = generationCasRef;
  delete nextStatus.stage_roots.S11_pending;
  nextStatus.pending_obligations = nextStatus.pending_obligations.filter((obligation) => obligation.stage !== "S11");
  recordResultDependencies(nextStatus, generationCasRef, approvalDependencies(acceptedStageRefs, request, gateReport, retainedRoots));
  nextStatus.updated_at = new Date().toISOString();
  await store.saveRunStatus(nextStatus);
  return {
    decision: "approved",
    generation,
    generation_cas_ref: generationCasRef,
    gate_report: gateReport,
    gate_report_ref: gateReportRef,
    completion_report: completionReport,
    completion_report_ref: completionReportRef,
    status: nextStatus,
  };
}

function requireAcceptedStageRefs(status: RunStatus): Record<(typeof APPROVED_STAGE_ROOT_KEYS)[number], Digest> {
  const refs = {} as Record<(typeof APPROVED_STAGE_ROOT_KEYS)[number], Digest>;
  const invalidated = new Set(status.invalidated_results?.map((entry) => entry.result_ref) ?? []);
  for (const key of APPROVED_STAGE_ROOT_KEYS) {
    const ref = status.stage_roots[key];
    if (!ref) throw new GenerationSealError(`Cannot seal without current accepted stage root ${key}`, "MISSING_STAGE_ROOT");
    if (invalidated.has(ref)) throw new GenerationSealError(`Stage root ${key} was invalidated and cannot be sealed`, "STALE_STAGE_ROOT");
    refs[key] = DigestSchema.parse(ref);
  }
  return refs;
}

async function validateAcceptedClosure(
  status: RunStatus,
  refs: Record<(typeof APPROVED_STAGE_ROOT_KEYS)[number], Digest>,
  candidateManifest: z.infer<typeof AcceptedNavigationOwnershipManifestSchema>,
  artifacts: CompleteArtifact[],
  bytesByPath: Map<string, Buffer>,
  store: AnalysisArtifactStore,
): Promise<string[]> {
  const errors: string[] = [];
  const roots = new Map<string, unknown>();
  for (const [key, ref] of Object.entries(refs)) {
    const artifact = await store.getJson<unknown>(ref);
    if (artifact === null) errors.push(`missing-cas-stage:${key}`);
    else roots.set(key, artifact);
  }
  const s00 = asRecord(roots.get("S00"));
  if (!s00 || !sameCanonical(s00.sources, status.sources) || !sameCanonical(s00.inventories, status.inventories) || s00.base_generation !== status.base_generation) {
    errors.push("S00-source-vector-or-inventory-mismatch");
  }
  for (const [key, ref] of Object.entries(refs)) {
    const dependencyRefs = status.result_dependencies?.[ref] ?? [];
    const requiredDependency = key.startsWith("S05_") ? "root:S04" : key === "S10" ? "root:S09" : undefined;
    if (requiredDependency && !dependencyRefs.includes(requiredDependency)) errors.push(`stale-stage-dependency:${key}:${requiredDependency}`);
  }

  const inventoryIds = Object.values(status.inventories).flatMap((inventory) => inventory.skills.map((skill) => skill.skill_id)).sort();
  const ir = asRecord(roots.get("S01"));
  const irSkills = asRecord(ir?.skills);
  const acceptedSkills = irSkills ? Object.keys(irSkills).sort() : [];
  if (canonicalSerialize(inventoryIds) !== canonicalSerialize(acceptedSkills)) errors.push("source-membership-does-not-match-S01");

  const basis = asRecord(roots.get("S02"));
  if (!basis || basis.within_source_independence_verified !== true || basis.whole_source_coverage_verified !== true) errors.push("S02-coverage-or-independence-unverified");

  const core = asRecord(roots.get("S03"));
  if (!core || !asRecord(core.atom_dispositions) || (Array.isArray(core.quarantined_atoms) && core.quarantined_atoms.length > 0)) errors.push("S03-core-is-incomplete-or-quarantined");

  const s04 = asRecord(roots.get("S04"));
  const plan = asRecord(s04?.plan ?? s04);
  if (!plan || !asRecord(plan.bundle_specs) || !asRecord(plan.source_realizations)) errors.push("S04-plan-is-unavailable-or-malformed");
  else {
    const recipeSkills = Object.keys(asRecord(plan.source_realizations) ?? {}).sort();
    if (canonicalSerialize(inventoryIds) !== canonicalSerialize(recipeSkills)) errors.push("S04-source-realization-membership-mismatch");
  }

  const s05Bundles = asRecord(roots.get("S05_bundles"));
  const s05Realizations = asRecord(roots.get("S05_realizations"));
  if (!s05Bundles || s05Bundles.stage !== "S05" || !asRecord(s05Bundles.bundles) || !Array.isArray(s05Bundles.output_memberships)) errors.push("S05-bundle-output-set-invalid");
  if (!s05Realizations || s05Realizations.stage !== "S05" || !asRecord(s05Realizations.realizations) || !Array.isArray(s05Realizations.output_memberships)) errors.push("S05-realization-output-set-invalid");
  if (s05Bundles && s05Realizations) validateS05OutputMembership(status, s05Bundles, s05Realizations, artifacts, bytesByPath, errors);

  const s06 = asRecord(roots.get("S06"));
  if (!s06 || s06.overall_verdict !== "PASS") errors.push("S06-source-fidelity-not-passed");
  const s07 = asRecord(roots.get("S07"));
  const s08 = asRecord(roots.get("S08"));
  const s09 = asRecord(roots.get("S09"));
  if (!s07 || s07.status === "pending" || s07.status === "rejected") errors.push("S07-workflow-candidates-not-accepted");
  if (!s08 || s08.status !== "complete" || (Array.isArray(s08.pending) && s08.pending.length > 0)) errors.push("S08-trials-incomplete-or-inconclusive");
  if (!s09 || s09.status !== "accepted") errors.push("S09-selection-not-accepted");

  const s10 = roots.get("S10");
  if (!sameCandidateManifest(s10, candidateManifest)) errors.push("S10-candidate-manifest-mismatch");
  const manifestByPath = new Map(artifacts.map((artifact) => [artifact.path, artifact]));
  for (const path of candidateManifest.expected_outputs) {
    const artifact = manifestByPath.get(path);
    const bytes = bytesByPath.get(path);
    if (!artifact || !bytes) {
      errors.push(`S10-output-missing:${path}`);
      continue;
    }
    const expectedKind = expectedCandidateArtifactKind(path);
    if (expectedKind && artifact.kind !== expectedKind) errors.push(`S10-output-kind-mismatch:${path}`);
    const expectedDigest = candidateManifest.output_digests[path];
    if (expectedDigest && expectedDigest !== artifact.digest) errors.push(`S10-output-digest-mismatch:${path}`);
    if (path === ACCEPTED_NAVIGATION_PATHS.candidateManifest) {
      try {
        const embedded = JSON.parse(bytes.toString("utf8")) as unknown;
        if (canonicalSerialize(embedded) !== canonicalSerialize(candidateManifest)) errors.push("S10-manifest-child-mismatch");
      } catch {
        errors.push("S10-manifest-child-invalid-json");
      }
    }
  }
  const expectedNavigationRoot = acceptedNavigationArtifactSetRoot(candidateManifest.output_digests);
  if (candidateManifest.artifact_set_root !== expectedNavigationRoot) errors.push("S10-artifact-set-root-mismatch");

  for (const source of status.sources) {
    const archivePath = sourceArchivePath(source);
    const manifestPath = sourceManifestPath(source);
    const archive = manifestByPath.get(archivePath);
    const snapshot = manifestByPath.get(manifestPath);
    if (!archive || archive.digest !== source.archive_digest) errors.push(`source-archive-not-retained:${source.framework_id}`);
    if (!snapshot || snapshot.digest !== source.manifest_digest) errors.push(`source-manifest-not-retained:${source.framework_id}`);
  }
  validateArtifactProvenance(status, refs, artifacts, errors);
  return uniqueSorted(errors);
}

function validateArtifactProvenance(
  status: RunStatus,
  refs: Record<(typeof APPROVED_STAGE_ROOT_KEYS)[number], Digest>,
  artifacts: CompleteArtifact[],
  errors: string[],
): void {
  const acceptedStageRefs = new Set(Object.entries(refs).map(([stage, digest]) => `stage-root:${stage}:${digest}`));
  const sourceRefs = new Set(status.sources.map((source) => sourceIdentity(source)));
  for (const artifact of artifacts) {
    const resolvedStageRefs = artifact.source_refs.filter((ref) => acceptedStageRefs.has(ref));
    const resolvedSourceRefs = artifact.source_refs.filter((ref) => sourceRefs.has(ref));
    if (artifact.source_refs.some((ref) => !acceptedStageRefs.has(ref) && !sourceRefs.has(ref))) {
      errors.push("artifact-provenance-reference-unresolved");
    }
    if (resolvedStageRefs.length === 0) {
      errors.push(`artifact-provenance-stage-root-missing:${artifact.path}`);
      continue;
    }

    const requiredStage = requiredArtifactStage(artifact);
    if (requiredStage && !resolvedStageRefs.includes(`stage-root:${requiredStage}:${refs[requiredStage]}`)) {
      errors.push(`artifact-provenance-stage-root-mismatch:${artifact.path}`);
    }
    if (artifact.kind === "source-archive" || artifact.kind === "source-manifest") {
      const source = status.sources.find((candidate) => artifact.path === sourceArchivePath(candidate) || artifact.path === sourceManifestPath(candidate));
      if (!source || !resolvedSourceRefs.includes(sourceIdentity(source))) errors.push(`artifact-provenance-source-mismatch:${artifact.path}`);
      if (!resolvedStageRefs.includes(`stage-root:S00:${refs.S00}`)) errors.push(`artifact-provenance-stage-root-mismatch:${artifact.path}`);
    }
  }
}

function requiredArtifactStage(artifact: CompleteArtifact): (typeof APPROVED_STAGE_ROOT_KEYS)[number] | undefined {
  if (artifact.kind === "source-archive" || artifact.kind === "source-manifest") return "S00";
  if (artifact.kind === "shared-bundle") return "S05_bundles";
  if (artifact.kind === "source-realization" || artifact.kind === "native-realization") return "S05_realizations";
  if (artifact.kind === "source-index") return "S01";
  if (artifact.kind === "thread") return "S09";
  if (artifact.kind === "navigation-catalog" || artifact.kind === "master-path" || artifact.kind === "navigator" || artifact.kind === "discovery-skill" || artifact.kind === "navigation-asset") return "S10";
  if (artifact.kind === "shared-asset") return artifact.path.startsWith(".agents/skills/") ? "S10" : "S05_bundles";
  return undefined;
}

function expectedCandidateArtifactKind(path: string): CompleteArtifact["kind"] | undefined {
  if (path === ACCEPTED_NAVIGATION_PATHS.catalog) return "navigation-catalog";
  if (path === ACCEPTED_NAVIGATION_PATHS.masterPath) return "master-path";
  if (path === ACCEPTED_NAVIGATION_PATHS.navigatorSkill) return "navigator";
  if (path === ACCEPTED_NAVIGATION_PATHS.candidateManifest) return "navigation-asset";
  if (path.startsWith(".agents/skills/") && path.endsWith("/SKILL.md")) return "discovery-skill";
  if (path.startsWith(".agents/skills/") && path.includes("/assets/")) return "shared-asset";
  return "navigation-asset";
}

function sourceIdentity(source: SourceRevision): string {
  return `source:${source.framework_id}:${source.commit_sha}:${source.snapshot_digest}`;
}

function validateS05OutputMembership(
  status: RunStatus,
  bundles: Record<string, unknown>,
  realizations: Record<string, unknown>,
  artifacts: CompleteArtifact[],
  bytesByPath: Map<string, Buffer>,
  errors: string[],
): void {
  const artifactByPath = new Map(artifacts.map((artifact) => [artifact.path, artifact]));
  const bundleRecords = asRecord(bundles.bundles) ?? {};
  const bundleMemberships = bundles.output_memberships as Array<Record<string, unknown>>;
  const bundleIds = Object.keys(bundleRecords).sort();
  const listedBundleIds = bundleMemberships.map((membership) => typeof membership.bundle_ref === "string" ? membership.bundle_ref : "").sort();
  if (hasDuplicates(listedBundleIds) || !sameCanonical(bundleIds, listedBundleIds)) errors.push("S05-bundle-output-membership-incomplete");
  const bundlePaths = bundleMemberships.map((membership) => typeof membership.path === "string" ? membership.path : "");
  if (hasDuplicates(bundlePaths)) errors.push("S05-bundle-output-path-duplicate");
  if (!sameCanonical(
    artifacts.filter((artifact) => artifact.kind === "shared-bundle").map((artifact) => artifact.path).sort(),
    bundlePaths.sort(),
  )) errors.push("S05-bundle-artifact-closure-mismatch");
  for (const rawMembership of bundleMemberships) {
    const path = typeof rawMembership.path === "string" ? rawMembership.path : "";
    const bundleRef = typeof rawMembership.bundle_ref === "string" ? rawMembership.bundle_ref : "";
    const artifact = artifactByPath.get(path);
    const bytes = bytesByPath.get(path);
    const bundle = asRecord(bundleRecords[bundleRef]);
    if (!artifact || !bytes || !bundle || artifact.kind !== "shared-bundle" || artifact.stage_content_hash !== rawMembership.content_hash) {
      errors.push(`S05-bundle-output-missing-or-unbound:${path}`);
      continue;
    }
    if (bundle.bundle_ref !== bundleRef) errors.push(`S05-bundle-reference-mismatch:${bundleRef}`);
    try {
      const parsed = JSON.parse(bytes.toString("utf8")) as unknown;
      if (canonicalSerialize(parsed) !== canonicalSerialize(bundle) || bundle.content_hash !== rawMembership.content_hash) errors.push(`S05-bundle-output-content-mismatch:${path}`);
    } catch {
      errors.push(`S05-bundle-output-invalid-json:${path}`);
    }
  }

  const realizationRecords = asRecord(realizations.realizations) ?? {};
  const realizationMemberships = realizations.output_memberships as Array<Record<string, unknown>>;
  const realizationIds = Object.keys(realizationRecords).sort();
  const listedRealizationIds = realizationMemberships.map((membership) => typeof membership.source_skill_id === "string" ? membership.source_skill_id : "").sort();
  if (hasDuplicates(listedRealizationIds) || !sameCanonical(realizationIds, listedRealizationIds)) errors.push("S05-realization-output-membership-incomplete");
  const realizationPaths = realizationMemberships.map((membership) => typeof membership.path === "string" ? membership.path : "");
  if (hasDuplicates(realizationPaths)) errors.push("S05-realization-output-path-duplicate");
  if (!sameCanonical(
    artifacts.filter((artifact) => artifact.kind === "source-realization" || artifact.kind === "native-realization").map((artifact) => artifact.path).sort(),
    realizationPaths.sort(),
  )) errors.push("S05-realization-artifact-closure-mismatch");
  const expectedSkills = Object.values(status.inventories).flatMap((inventory) => inventory.skills.map((skill) => skill.skill_id)).sort();
  if (!sameCanonical(expectedSkills, realizationIds)) errors.push("S05-realization-source-membership-incomplete");
  const sourceMemberships = asRecord(realizations.source_memberships) ?? {};
  const provenance = asRecord(realizations.provenance) ?? {};
  if (!sameCanonical(Object.keys(sourceMemberships).sort(), realizationIds) || !sameCanonical(Object.keys(provenance).sort(), realizationIds)) {
    errors.push("S05-realization-provenance-membership-incomplete");
  }
  for (const skillId of realizationIds) {
    const realization = asRecord(realizationRecords[skillId]);
    const sourceMembership = sourceMemberships[skillId];
    const sourceProvenance = asRecord(provenance[skillId]);
    const bundleRefs = Array.isArray(realization?.bundle_refs) ? realization.bundle_refs : undefined;
    if (!realization || realization.source_skill_id !== skillId || !Array.isArray(bundleRefs) || bundleRefs.some((ref) => typeof ref !== "string" || !bundleRecords[ref])) {
      errors.push(`S05-realization-definition-unresolved:${skillId}`);
    }
    if (!sameCanonical(sourceMembership, bundleRefs)) errors.push(`S05-realization-bundle-membership-mismatch:${skillId}`);
    const inventory = Object.values(status.inventories).find((candidate) => candidate.skills.some((skill) => skill.skill_id === skillId));
    const source = status.sources.find((candidate) => candidate.framework_id === inventory?.framework_id);
    if (
      !sourceProvenance ||
      sourceProvenance.source_skill_id !== skillId ||
      sourceProvenance.source_commit !== source?.commit_sha ||
      !sameCanonical(sourceProvenance.bundle_refs, bundleRefs) ||
      !sameCanonical(sourceProvenance.covered_obligations, realization?.covered_obligations)
    ) errors.push(`S05-realization-provenance-mismatch:${skillId}`);
  }
  for (const rawMembership of realizationMemberships) {
    const path = typeof rawMembership.path === "string" ? rawMembership.path : "";
    const skillId = typeof rawMembership.source_skill_id === "string" ? rawMembership.source_skill_id : "";
    const artifact = artifactByPath.get(path);
    const bytes = bytesByPath.get(path);
    const realization = asRecord(realizationRecords[skillId]);
    const facade = typeof realization?.facade_content === "string" ? realization.facade_content : undefined;
    if (!artifact || !bytes || artifact.kind !== "source-realization" || artifact.stage_content_hash !== rawMembership.content_hash || !facade) {
      errors.push(`S05-realization-output-missing-or-unbound:${path}`);
      continue;
    }
    if (bytes.toString("utf8") !== facade || computeRawDigest(bytes) !== artifact.digest) errors.push(`S05-realization-output-content-mismatch:${path}`);
  }
}

export function computeGenerationTrustPolicyDigest(policy: TrustPolicy): Digest {
  const normalized = {
    ...(policy.trusted_hosts === undefined ? {} : { trusted_hosts: uniqueSorted(policy.trusted_hosts) }),
    ...(policy.allow_untrusted_self_report === undefined ? {} : { allow_untrusted_self_report: policy.allow_untrusted_self_report }),
    ...(policy.allow_surrogate_replay === undefined ? {} : { allow_surrogate_replay: policy.allow_surrogate_replay }),
    ...(policy.required_evidence_provenance === undefined ? {} : { required_evidence_provenance: uniqueSorted(policy.required_evidence_provenance) }),
  };
  return computeCanonicalDigest(normalized, "ariadne.generation.trust-policy", APPROVED_GENERATION_SCHEMA_VERSION);
}

function validateGateReportIdentity(
  report: GenerationGateReport,
  runId: string,
  sourceVectorDigest: Digest,
  acceptedStageRefs: Record<(typeof APPROVED_STAGE_ROOT_KEYS)[number], Digest>,
  policyDigest: Digest,
  trustPolicyDigest: Digest,
  candidateManifestDigest: Digest,
): void {
  if (
    report.run_id !== runId ||
    report.source_vector_digest !== sourceVectorDigest ||
    !sameRecord(report.accepted_stage_refs, acceptedStageRefs) ||
    report.policy_digest !== policyDigest ||
    report.trust_policy_digest !== trustPolicyDigest ||
    report.candidate_manifest_digest !== candidateManifestDigest
  ) {
    throw new GenerationSealError("The persisted GateReport is bound to a different candidate, policy, or accepted stage set", "STALE_GATE_EVIDENCE");
  }
}

function validateGateReportSummary(report: GenerationGateReport): void {
  const blocked = report.outcomes.filter((outcome) => outcome.status !== "passed").map((outcome) => outcome.obligation_id).sort();
  const result = blocked.length === 0 ? "passed" : "blocked";
  if (report.result !== result || !sameCanonical(report.blocked_obligations, blocked)) {
    throw new GenerationSealError("The persisted GateReport summary disagrees with its typed outcomes", "INVALID_GATE_REPORT");
  }
}

function requiredEvidenceStages(requirementId: GenerationGateOutcome["requirement_id"]): (typeof APPROVED_STAGE_ROOT_KEYS)[number][] {
  const byRequirement: Record<GenerationGateOutcome["requirement_id"], (typeof APPROVED_STAGE_ROOT_KEYS)[number][]> = {
    R01: ["S00"],
    R02: ["S01", "S02"],
    R03: ["S03"],
    R04: ["S04", "S05_bundles", "S05_realizations"],
    R05: ["S06"],
    R06: ["S07", "S09"],
    R07: ["S08"],
    R08: ["S10"],
    R09: ["S10"],
  };
  return byRequirement[requirementId];
}

async function validateHostPilotEvidence(
  evidenceRef: Digest,
  outcome: GenerationGateOutcome,
  candidateSubject: { kind: string; id: string; revision: string },
  candidateManifest: z.infer<typeof AcceptedNavigationOwnershipManifestSchema>,
  trustPolicy: TrustPolicy,
  trustPolicyDigest: Digest,
  store: AnalysisArtifactStore,
): Promise<{ valid: true } | { valid: false; unavailable: boolean; reason: string }> {
  const unavailable = (reason: string) => ({ valid: false as const, unavailable: true, reason });
  const rejected = (reason: string) => ({ valid: false as const, unavailable: false, reason });
  const value = await store.getJson<unknown>(evidenceRef);
  if (value === null) return unavailable(`Host pilot evidence '${evidenceRef}' is unavailable`);
  const parsed = GenerationHostPilotEvidenceSchema.safeParse(value);
  if (!parsed.success) return rejected(`Host pilot evidence is not a typed execution receipt: ${parsed.error.message}`);
  if (computeCanonicalDigest(value, "ariadne.generation.host-pilot-evidence", APPROVED_GENERATION_SCHEMA_VERSION) !== evidenceRef) {
    return rejected("Host pilot evidence does not match its CAS identity");
  }
  const evidence = parsed.data;
  const { request, receipt } = evidence;
  if (evidence.trust_policy_digest !== trustPolicyDigest) return rejected("Host pilot evidence was evaluated under a different trust policy");
  if (!sameCanonical(request.subject_ref, candidateSubject)) return rejected("Host pilot request names a different candidate subject");
  if (!request.claim_refs.includes("R08") && !request.claim_refs.includes(outcome.obligation_id)) {
    return rejected("Host pilot request does not claim the R08 navigator obligation");
  }
  if (request.host_config.host_id !== receipt.host_identity.host_id || receipt.host_identity.trust_boundary !== "verified_host") {
    return rejected("Host pilot receipt does not identify the verified host named by its request");
  }
  if (!trustPolicy.trusted_hosts?.includes(receipt.host_identity.host_id)) {
    return rejected(`Host '${receipt.host_identity.host_id}' is not explicitly trusted by the approval policy`);
  }
  if (!trustPolicy.required_evidence_provenance?.includes("live_host_execution")) {
    return rejected("Approval trust policy does not require live host execution evidence");
  }
  const navigatorDigest = candidateManifest.output_digests[ACCEPTED_NAVIGATION_PATHS.navigatorSkill];
  if (!navigatorDigest || !receipt.loaded_definitions.some((definition) => definition.digest === navigatorDigest)) {
    return rejected("Host pilot did not load the exact candidate navigator output");
  }
  if (!Object.values(receipt.output_artifact_hashes).includes(navigatorDigest)) {
    return rejected("Host pilot output set does not retain the exact candidate navigator digest");
  }
  if (!sameRecord(evidence.request.subject_ref, candidateSubject) || !sameRecord(receipt.subject_ref, candidateSubject)) {
    return rejected("Host pilot request and receipt do not bind to the exact candidate subject");
  }
  if (receipt.host_identity.trust_boundary !== "verified_host" || receipt.evidence_provenance !== "live_host_execution") {
    return rejected("Host pilot requires verified live-host execution");
  }

  const validation = await validateExecutionReceipt(
    request as TrialRequest,
    receipt as ExecutionReceipt,
    createStoreArtifactResolver(store),
    trustPolicy,
  );
  if (!validation.valid) {
    const isUnavailable = validation.errors.some((error) => error.startsWith("UNAVAILABLE_ARTIFACTS"));
    return isUnavailable
      ? unavailable(validation.errors.join("; "))
      : rejected(validation.errors.join("; "));
  }
  return { valid: true };
}

async function bindAndCompleteOutcomes(
  submitted: GenerationGateOutcome[],
  acceptedStageRefs: Record<(typeof APPROVED_STAGE_ROOT_KEYS)[number], Digest>,
  candidateSubject: { kind: string; id: string; revision: string },
  candidateManifest: z.infer<typeof AcceptedNavigationOwnershipManifestSchema>,
  trustPolicy: TrustPolicy,
  trustPolicyDigest: Digest,
  store: AnalysisArtifactStore,
  pendingObligations: RunStatus["pending_obligations"],
  closureErrors: string[],
): Promise<GenerationGateOutcome[]> {
  const outcomes: GenerationGateOutcome[] = [];
  const seen = new Set<string>();
  for (const outcome of submitted) {
    if (seen.has(outcome.obligation_id)) throw new GenerationSealError(`Duplicate gate obligation '${outcome.obligation_id}'`, "DUPLICATE_OBLIGATION");
    seen.add(outcome.obligation_id);
    if (!sameRecord(outcome.accepted_stage_refs, acceptedStageRefs)) {
      throw new GenerationSealError(`Gate evidence for '${outcome.obligation_id}' is bound to stale or foreign accepted roots`, "STALE_GATE_EVIDENCE");
    }
    if (!sameCanonical(outcome.subject_ref, candidateSubject)) {
      throw new GenerationSealError(`Gate evidence for '${outcome.obligation_id}' is bound to a stale or foreign candidate subject`, "STALE_GATE_EVIDENCE");
    }
    if (outcome.requirement_id === "R09" && outcome.obligation_id !== "R09:candidate-readiness") {
      throw new GenerationSealError("S11 accepts only the R09 candidate-readiness obligation; activation evidence belongs to S12", "ACTIVATION_EVIDENCE_CYCLE");
    }
    const normalized: GenerationGateOutcome = { ...outcome, evidence_refs: uniqueSorted(outcome.evidence_refs) };
    for (const evidenceRef of normalized.evidence_refs) {
      if (!(await store.getArtifact(evidenceRef))) {
        normalized.status = "unavailable";
        normalized.reason = `Evidence root '${evidenceRef}' is unavailable`;
      }
    }
    if (normalized.status === "passed") {
      const requiredRefs = requiredEvidenceStages(normalized.requirement_id).map((key) => acceptedStageRefs[key]);
      const additionalRefs = normalized.evidence_refs.filter((ref) => !requiredRefs.includes(ref));
      if (requiredRefs.some((ref) => !normalized.evidence_refs.includes(ref))) {
        normalized.status = "failed";
        normalized.reason = `Passing ${normalized.requirement_id} outcome does not reference every required accepted stage root`;
      } else if (normalized.requirement_id === "R08") {
        if (normalized.method !== "host_execution" || additionalRefs.length !== 1) {
          normalized.status = "unavailable";
          normalized.reason = "R08 requires one typed fresh-host pilot receipt bound to the candidate";
        } else {
          const receiptValidation = await validateHostPilotEvidence(
            additionalRefs[0]!,
            normalized,
            candidateSubject,
            candidateManifest,
            trustPolicy,
            trustPolicyDigest,
            store,
          );
          if (!receiptValidation.valid) {
            normalized.status = receiptValidation.unavailable ? "unavailable" : "failed";
            normalized.reason = receiptValidation.reason;
          }
        }
      } else if (normalized.requirement_id === "R09" && normalized.method !== "structural") {
        normalized.status = "failed";
        normalized.reason = "S11 candidate readiness is a structural closure claim; activation belongs to S12";
      } else if (normalized.method === "host_execution") {
        normalized.status = "failed";
        normalized.reason = "Host execution evidence is not bound to an R08 candidate pilot obligation";
      } else if (!sameCanonical(normalized.evidence_refs, uniqueSorted(requiredRefs))) {
        normalized.status = "failed";
        normalized.reason = `Passing ${normalized.requirement_id} outcome includes evidence outside its accepted stage closure`;
      }
    }
    outcomes.push(normalized);
  }

  const requirementIds = new Set(["R01", "R02", "R03", "R04", "R05", "R06", "R07", "R08", "R09"]);
  for (const obligation of pendingObligations) {
    const requirementId = obligation.requirement_ids.find((id) => requirementIds.has(id)) as GenerationGateOutcome["requirement_id"] | undefined
      ?? requirementForStage(obligation.stage);
    const existing = outcomes.find((outcome) => outcome.obligation_id === obligation.id);
    const pending: GenerationGateOutcome = {
      obligation_id: obligation.id,
      requirement_id: requirementId,
      applicability: "applicable",
      subject_ref: candidateSubject,
      status: "pending",
      method: requirementId === "R08" ? "host_execution" : "structural",
      reason: obligation.reason,
      accepted_stage_refs: acceptedStageRefs,
      evidence_refs: [],
    };
    if (existing) Object.assign(existing, pending);
    else outcomes.push(pending);
  }

  for (const requirementId of ["R01", "R02", "R03", "R04", "R05", "R06", "R07", "R08", "R09"] as const) {
    const requiredId = requirementId === "R09" ? "R09:candidate-readiness" : requirementId;
    if (!outcomes.some((outcome) => outcome.obligation_id === requiredId && outcome.requirement_id === requirementId)) {
      outcomes.push({
        obligation_id: requiredId,
        requirement_id: requirementId,
        applicability: "applicable",
        subject_ref: candidateSubject,
        status: "pending",
        method: requirementId === "R08" ? "host_execution" : "structural",
        reason: "No current trusted outcome was submitted for this mandatory requirement",
        accepted_stage_refs: acceptedStageRefs,
        evidence_refs: [acceptedStageRefs.S10],
      });
    }
  }

  for (const error of closureErrors) {
    const requirementId = obligationRequirement(error);
    outcomes.push({
      obligation_id: `closure:${error}`,
      requirement_id: requirementId,
      applicability: "applicable",
      subject_ref: candidateSubject,
      status: "failed",
      method: "structural",
      reason: error,
      accepted_stage_refs: acceptedStageRefs,
      evidence_refs: [acceptedStageRefs.S10],
    });
  }

  return outcomes.sort((left, right) => left.obligation_id.localeCompare(right.obligation_id));
}

function createGenerationCompletionReport(runId: string, gateReport: GenerationGateReport): GenerationCompletionReport {
  const requirements = {} as GenerationCompletionReport["requirements"];
  for (const requirementId of ["R01", "R02", "R03", "R04", "R05", "R06", "R07", "R08", "R09"] as const) {
    const requirementOutcomes = gateReport.outcomes.filter((outcome) => outcome.requirement_id === requirementId);
    const candidateReady = requirementId === "R09" && requirementOutcomes.length > 0 && requirementOutcomes.every((outcome) => outcome.status === "passed");
    requirements[requirementId] = {
      satisfied: requirementId !== "R09" && requirementOutcomes.length > 0 && requirementOutcomes.every((outcome) => outcome.status === "passed"),
      ...(requirementId === "R09" ? { candidate_ready: candidateReady } : {}),
      missing_obligations: requirementOutcomes.filter((outcome) => outcome.status !== "passed").map((outcome) => outcome.obligation_id),
    };
  }
  return GenerationCompletionReportSchema.parse({
    schema: "1.0.0",
    run_id: runId,
    run_complete: false,
    approval_state: gateReport.result === "passed" ? "approved" : "unapproved",
    activation_state: "inactive",
    candidate_ready: gateReport.result === "passed",
    requirements,
  });
}

function compareMemberships(
  artifacts: CompleteArtifact[],
  expected: GenerationArtifactMembership[],
  physical: GenerationArtifactMembership[],
  indexed: GenerationArtifactMembership[],
): string[] {
  const errors: string[] = [];
  const artifactMembership = artifacts.map(toMembership).sort(compareMembership);
  if (hasDuplicatePaths(artifactMembership)) errors.push("duplicate-complete-artifact-path");
  if (!sameCanonical(artifactMembership, [...expected].sort(compareMembership))) errors.push("expected-membership-does-not-match-complete-manifest");
  if (!sameCanonical(artifactMembership, [...physical].sort(compareMembership))) errors.push("physical-membership-does-not-match-complete-manifest");
  if (!sameCanonical(artifactMembership, [...indexed].sort(compareMembership))) errors.push("index-membership-does-not-match-complete-manifest");
  return errors;
}

function approvalDependencies(
  acceptedStageRefs: Record<(typeof APPROVED_STAGE_ROOT_KEYS)[number], Digest>,
  request: GenerationSealRequest,
  gateReport: GenerationGateReport,
  retainedRoots: Digest[],
): string[] {
  return uniqueSorted([
    ...Object.entries(acceptedStageRefs).flatMap(([key, value]) => [`root:${key}`, `stage-root:${key}:${value}`]),
    ...retainedRoots.map((ref) => `cas:${ref}`),
    ...request.complete_artifact_manifest.map((artifact) => `output:${artifact.path}:${artifact.digest}`),
    `approval-policy:generation:${request.policy_digest}`,
    `trust:approval:${request.trust_policy_digest}`,
    ...Object.entries(request.compiler_versions).map(([name, version]) => `compiler:${name}:${version}`),
    ...gateReport.outcomes.flatMap((outcome) => outcome.evidence_refs.map((ref) => `gate-evidence:${ref}`)),
    `renderer:navigation:${request.candidate_manifest && typeof request.candidate_manifest === "object" && "renderer_version" in request.candidate_manifest ? String((request.candidate_manifest as { renderer_version: unknown }).renderer_version) : "unknown"}`,
  ]);
}

function gateReasonFor(id: string, outcomes: GenerationGateOutcome[], closureErrors: string[], membershipErrors: string[]): string {
  const outcome = outcomes.find((candidate) => candidate.obligation_id === id);
  if (outcome) return `Required ${outcome.requirement_id} evidence is ${outcome.status}`;
  return `Generation closure is incomplete: ${[...closureErrors, ...membershipErrors].find((error) => id.endsWith(error)) ?? id}`;
}

function obligationRequirement(error: string): GenerationGateOutcome["requirement_id"] {
  if (error.startsWith("source-")) return "R01";
  if (error.startsWith("S01") || error.startsWith("S02") || error.startsWith("source-membership")) return "R02";
  if (error.startsWith("S03")) return "R03";
  if (error.startsWith("S04") || error.startsWith("S05")) return "R04";
  if (error.startsWith("S06")) return "R05";
  if (error.startsWith("S07") || error.startsWith("S09")) return "R06";
  if (error.startsWith("S08")) return "R07";
  return "R08";
}

function requirementForStage(stage: RunStatus["stage"]): GenerationGateOutcome["requirement_id"] {
  if (stage === "S00") return "R01";
  if (stage === "S01" || stage === "S02") return "R02";
  if (stage === "S03") return "R03";
  if (stage === "S04" || stage === "S05") return "R04";
  if (stage === "S06") return "R05";
  if (stage === "S07" || stage === "S09") return "R06";
  if (stage === "S08") return "R07";
  if (stage === "S10") return "R08";
  return "R09";
}

function nextRunRevision(current: string): string {
  const parsed = /^rev-(\d+)$/.exec(current);
  return `rev-${String((parsed ? Number(parsed[1]) : 1) + 1).padStart(3, "0")}`;
}

function sourceArchivePath(source: SourceRevision): string {
  return `.harness-lab/snapshots/${source.framework_id}/${source.commit_sha}/source.tar`;
}
function sourceManifestPath(source: SourceRevision): string {
  return `.harness-lab/snapshots/${source.framework_id}/${source.commit_sha}/snapshot-manifest.json`;
}
function sameCandidateManifest(value: unknown, candidate: unknown): boolean {
  const record = asRecord(value);
  const found = record && (record.ownership_manifest ?? record.candidate_manifest ?? record.manifest ?? value);
  try {
    return canonicalSerialize(AcceptedNavigationOwnershipManifestSchema.parse(found)) === canonicalSerialize(candidate);
  } catch {
    return false;
  }
}
function validateLinkBytes(artifact: CompleteArtifact, bytes: Buffer): void {
  if (artifact.git_mode !== "120000") return;
  const linkTarget = artifact.link_target!;
  if (bytes.toString("utf8") !== linkTarget) throw new GenerationSealError(`Symlink '${artifact.path}' bytes do not match its literal target`, "OUTPUT_LINK_MISMATCH");
  if (linkTarget.startsWith("/") || linkTarget.split("/").includes("..") || linkTarget.includes("\\")) {
    throw new GenerationSealError(`Symlink '${artifact.path}' escapes the approved output root`, "OUTPUT_LINK_ESCAPE");
  }
}
function toMembership(artifact: CompleteArtifact): GenerationArtifactMembership {
  return {
    path: artifact.path,
    digest: artifact.digest,
    git_mode: artifact.git_mode,
    ...(artifact.link_target === undefined ? {} : { link_target: artifact.link_target }),
  };
}
function hasDuplicatePaths(memberships: GenerationArtifactMembership[]): boolean {
  return new Set(memberships.map((membership) => membership.path)).size !== memberships.length;
}
function compareArtifact(left: CompleteArtifact, right: CompleteArtifact): number { return left.path.localeCompare(right.path); }
function compareMembership(left: GenerationArtifactMembership, right: GenerationArtifactMembership): number { return left.path.localeCompare(right.path); }
function compareSource(left: SourceRevision, right: SourceRevision): number { return left.framework_id.localeCompare(right.framework_id); }
function uniqueSorted(values: string[]): string[] { return [...new Set(values)].sort(); }
function hasDuplicates(values: string[]): boolean { return new Set(values).size !== values.length; }
function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}
function sameRecord(left: Record<string, unknown>, right: Record<string, unknown>): boolean { return sameCanonical(left, right); }
function sameCanonical(left: unknown, right: unknown): boolean { return canonicalSerialize(left) === canonicalSerialize(right); }
