import { mkdir, lstat, readFile, readdir, realpath, rename, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { z } from "zod";
import { canonicalSerialize, computeCanonicalDigest } from "./canonical-serialization.js";
import { compileAcceptedNavigationCandidate } from "./coordinator.js";
import { LegacyMigrationError, LegacyMigrationProposalSchema, verifyLegacyMigrationBackup } from "./legacy-migration.js";
import { buildSourceInventory } from "./inventory.js";
import { FileAnalysisArtifactStore } from "./store.js";
import { AcceptedThreadNavigationInputSchema, ComparisonResultSchema, TrialPlanSchema, computePassthroughSkillSlugsDigest } from "../navigation/accepted-thread-projection.js";
import { TrustPolicySchema } from "./trial-receipts.js";

const digest = z.string().regex(/^[0-9a-f]{64}$/);
const fileRecord = z.object({
  path: z.string(), kind: z.enum(["directory", "file", "symlink"]), mode: z.string(),
  byte_length: z.number().int().nonnegative(), sha256: digest, link_target: z.string().optional(),
}).strict();
const obligation = z.object({
  obligation_id: z.string(), kind: z.enum(["repair", "judgment", "fresh_evidence"]),
  code: z.string(), subject: z.string(), status: z.literal("pending"), details: z.string(),
}).strict();
const legacyIrProposal = z.object({
  source_path: z.string(), source_sha256: digest, canonical_schema_valid: z.boolean(),
  disposition: z.literal("proposal_only"), reasons: z.array(z.string()),
}).strict();
const legacyJudgmentProposal = z.object({
  source_path: z.string(), source_sha256: digest, disposition: z.literal("proposal_only"), reason: z.string(),
}).strict();
const legacyThreadProposal = z.object({
  status: z.enum(["proposal_only", "repair_required", "absent"]),
  source_path: z.string().optional(), source_sha256: digest.optional(), source_schema: z.string().optional(),
  phase_ids: z.array(z.string()), legacy_entry_phase_id: z.string().optional(),
  missing_judgments: z.array(z.string()), parse_errors: z.array(z.string()),
}).strict();
const workflowMigrationRequest = z.object({
  request_id: z.string().min(1), source_thread_path: z.string().optional(), source_thread_sha256: digest.optional(),
  required_judgments: z.array(z.string()), required_fresh_evidence: z.array(z.string()),
  may_select_default: z.literal(false), may_activate: z.literal(false),
}).strict();
const reportBinding = z.object({
  schema_version: z.literal("1.0.0"), migration_id: z.string(), output_root: z.string(),
  backup: z.object({ inventory_digest: digest, entries: z.array(fileRecord) }).passthrough(),
  inventory: z.object({
    reconciliation_source_framework_ids: z.array(z.string()),
    reconciliation_sources: z.array(z.object({ framework_id: z.string(), commit_sha: z.string() }).strict()),
    reconciliation_scope_provenance: z.enum(["explicit", "legacy-hints"]),
    source_inventories: z.array(z.object({
      framework_id: z.string(), framework_slug: z.string().optional(), repository_locator: z.string().optional(),
      commit_sha: z.string(), manifest_sha256: digest,
      archive_sha256: digest, skill_paths: z.array(z.string()),
    }).passthrough()),
    legacy_ir_proposals: z.array(legacyIrProposal),
    legacy_judgment_files: z.array(legacyJudgmentProposal),
    thread_proposal: legacyThreadProposal,
  }).passthrough(),
  pending_obligations: z.array(obligation),
  shadow_run: z.object({
    run_id: z.string().min(1), status: z.enum(["inventoried", "shadow-built"]),
    candidate_state: z.literal("proposal_only"), candidate_ref: digest.nullable(),
    approval_state: z.literal("unapproved"), activation_state: z.literal("inactive"),
    grandfathered_approval: z.literal(false), grandfathered_rank: z.null(),
    progress: z.object({
      inventoried: z.literal(true), shadow_built: z.boolean(), shadow_validated: z.literal(false),
      cutover_ready: z.literal(false), active: z.literal(false),
    }).strict(),
  }).strict(),
  workflow_migration_request: workflowMigrationRequest,
}).passthrough();

const reviewVerdict = z.object({
  key: z.string().min(1), verdict: z.enum(["satisfied", "rejected", "uncertain"]),
  rationale: z.string().min(1), uncertainty: z.string(), evidence_refs: z.array(z.string()).min(1),
}).strict();
const repairResolution = z.object({
  obligation_id: z.string().min(1),
  replacement_result_ref: digest,
  evidence_refs: z.array(digest).min(2),
  resolution: z.string().min(12),
}).strict();
const repairArtifact = z.object({
  schema_version: z.literal("1.0.0"),
  request_id: digest,
  migration_id: z.string().min(1),
  obligation_id: z.string().min(1),
  obligation_code: z.string().min(1),
  subject: z.string().min(1),
  run_id: z.string().min(1),
  run_revision: z.string().min(1),
  backup_inventory_digest: digest,
  source_vector_digest: digest,
  input_roots_digest: digest,
  replacement_stage: z.string().min(1),
  replacement_result_ref: digest,
  evidence_refs: z.array(digest).min(2),
  resolution: z.string().min(12),
}).strict();
export const LegacyMigrationReviewSubmissionSchema = z.object({
  schema_version: z.literal("1.0.0"), kind: z.literal("workflow-migration"),
  request_id: digest, run_id: z.string().min(1), run_revision: z.string().min(1),
  base_generation: z.string(), source_vector_digest: digest, input_roots_digest: digest,
  rubric_version: z.literal("legacy-workflow-migration-v1"), policy_version: z.literal("proposal-only-v1"),
  submitter_id: z.string().min(1), host_identity: z.string().min(1),
  evidence_method: z.literal("external-semantic-review"), trust_profile: z.string().min(1),
  verdicts: z.array(reviewVerdict),
  repair_resolutions: z.array(repairResolution).optional(),
  supersedes: z.array(digest).optional(),
}).strict();

const accumulatedReview = z.object({
  request_id: digest,
  verdicts: z.record(z.string(), z.object({ verdict_ref: digest, verdict: reviewVerdict, repair_artifact_ref: digest.optional() }).strict()),
  submission_refs: z.array(digest),
}).strict();

const assessmentInput = z.object({
  out: z.string().min(1), run_id: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:-]*$/),
  submission: LegacyMigrationReviewSubmissionSchema.optional(),
}).strict();
const bundleSet = z.object({
  stage: z.literal("S05"), stage_input_root: digest,
  bundles: z.record(z.string(), z.object({ bundle_ref: z.string() }).passthrough()),
  structural_checks: z.record(z.string(), z.object({ passed: z.boolean() }).passthrough()),
}).passthrough();
const realizationSet = z.object({
  stage: z.literal("S05"), stage_input_root: digest, bundle_set_root: digest,
  realizations: z.record(z.string(), z.object({
    source_skill_id: z.string(), framework_id: z.string(), bundle_refs: z.array(z.string()),
    target_profile: z.enum(["portable", "native"]),
  }).passthrough()),
  provenance: z.record(z.string(), z.object({ source_commit: z.string(), source_skill_id: z.string() }).passthrough()),
}).passthrough();
const evaluationInputs = z.object({
  plan: TrialPlanSchema,
  trust_policy: TrustPolicySchema,
  rubric_digest: digest.optional(),
}).strict();

export type LegacyMigrationReviewSubmission = z.infer<typeof LegacyMigrationReviewSubmissionSchema>;
type MigrationReportBinding = z.infer<typeof reportBinding>;
type MigrationReviewScopeItem = {
  key: string;
  kind: "repair" | "judgment" | "fresh_evidence";
  code: string;
  subject: string;
  requirement: string;
  evidence_refs: string[];
  replacement_stage?: string;
};

function replacementStageForRepair(code: string): string | undefined {
  switch (code) {
    case "SEALED_SNAPSHOTS_MISSING":
    case "SNAPSHOT_IDENTITY_MISMATCH":
    case "SNAPSHOT_NOT_SEALED_OR_BAD_ROOT":
    case "NO_VALID_SEALED_SNAPSHOT":
    case "MALFORMED_SOURCE_MEMBERSHIP":
    case "EXPLICIT_RECONCILIATION_SCOPE_REQUIRED":
    case "PINNED_RECONCILIATION_SOURCE_MISSING":
    case "RECONCILIATION_SOURCE_SCOPE_MISSING":
      return "S00";
    case "UNSUPPORTED_LEGACY_IR_DIALECT":
    case "MALFORMED_INDEX_SKILL":
    case "LEGACY_INDEX_MISSING":
    case "LEGACY_PROVENANCE_MISSING":
      return "S01";
    case "MALFORMED_COMPONENT_MEMBERSHIP":
    case "DANGLING_PROVENANCE_LINK":
    case "UNKNOWN_LEGACY_BASIS_DIALECT":
      return "S02";
    case "PHYSICAL_SKILL_WITHOUT_SEALED_SOURCE_MATCH":
    case "SEALED_SOURCE_WITHOUT_PHYSICAL_OUTPUT":
    case "PHYSICAL_SKILL_FILE_MISSING":
    case "PHYSICAL_SOURCE_PROVENANCE_UNBOUND":
    case "UNSUPPORTED_LEGACY_PROFILE":
      return "S05_realizations";
    case "LEGACY_THREAD_MISSING":
    case "MALFORMED_THREAD_V1":
    case "MALFORMED_THREAD_V2":
    case "UNKNOWN_THREAD_DIALECT":
      return "S09_thread";
    default:
      return undefined;
  }
}

export interface LegacyMigrationReviewRequest {
  request_id: string;
  schema_version: "1.0.0";
  kind: "workflow-migration";
  run_id: string;
  run_revision: string;
  base_generation: string;
  source_vector_digest: string;
  input_roots_digest: string;
  input_roots: Record<string, string>;
  migration_id: string;
  backup_inventory_digest: string;
  rubric_version: "legacy-workflow-migration-v1";
  policy_version: "proposal-only-v1";
  expected_schema: "LegacyMigrationReviewSubmission@1.0.0";
  scope: MigrationReviewScopeItem[];
  evidence: Array<{ ref: string; path: string; description: string }>;
  pending_keys: string[];
  accepted_verdict_refs: Record<string, string>;
  accepted_repair_artifact_refs: Record<string, string>;
  hard_constraints: string[];
}

export interface LegacyMigrationAssessment {
  schema_version: "1.0.0";
  migration_id: string;
  state: "inventoried" | "shadow-built" | "shadow-validated" | "cutover-ready";
  run_id: string;
  run_revision: string | null;
  candidate_ref: string | null;
  approval_state: "unapproved" | "approved" | "rejected";
  activation_state: "inactive";
  blocking_reasons: string[];
  review_request: LegacyMigrationReviewRequest | null;
  accepted_review_ref: string | null;
  pending_review_keys: string[];
  progress: { inventoried: true; shadow_built: boolean; shadow_validated: boolean; cutover_ready: boolean; active: false };
}

async function rejectLinks(root: string): Promise<void> {
  const info = await lstat(root);
  if (info.isSymbolicLink()) throw new LegacyMigrationError("Shadow analysis cannot contain symlinks", "UNSAFE_SHADOW_PATH");
  if (info.isDirectory()) {
    for (const entry of await readdir(root)) await rejectLinks(join(root, entry));
  }
}

function fail(message: string, code: string): never {
  throw new LegacyMigrationError(message, code);
}

async function verifyImportedProposal(
  report: MigrationReportBinding,
  run: {
    run_id: string;
    compose_request_ref?: string;
    stage_roots: Record<string, string>;
    invalidated_results?: Array<{ result_ref: string }>;
  },
  store: FileAnalysisArtifactStore,
): Promise<string | null> {
  const candidateRef = report.shadow_run.candidate_ref;
  if (!candidateRef) {
    if (report.shadow_run.status !== "inventoried" || report.shadow_run.progress.shadow_built) {
      fail("Migration report claims a shadow proposal without a candidate reference", "INVALID_MIGRATION_PROPOSAL");
    }
    return null;
  }
  if (report.shadow_run.status !== "shadow-built" || !report.shadow_run.progress.shadow_built ||
      report.shadow_run.run_id !== run.run_id) {
    fail("Migration report shadow proposal is not bound to the requested run", "INVALID_MIGRATION_PROPOSAL");
  }
  let storedValue: unknown;
  try {
    storedValue = await store.getJson<unknown>(candidateRef);
  } catch {
    fail("Migration proposal CAS bytes are malformed", "INVALID_MIGRATION_PROPOSAL");
  }
  if (storedValue === null || computeCanonicalDigest(storedValue, "ariadne.legacy.migration.proposal") !== candidateRef) {
    fail("Migration proposal CAS bytes do not match the report reference", "INVALID_MIGRATION_PROPOSAL");
  }
  const proposal = LegacyMigrationProposalSchema.safeParse(storedValue);
  if (!proposal.success) fail("Migration proposal does not match its typed contract", "INVALID_MIGRATION_PROPOSAL");
  let proposalFileValue: unknown;
  try {
    proposalFileValue = JSON.parse(await readFile(join(report.output_root, "shadow", "migration-proposal.json"), "utf8")) as unknown;
  } catch {
    fail("Migration proposal file is missing or malformed", "INVALID_MIGRATION_PROPOSAL");
  }
  if (canonicalSerialize(proposalFileValue) !== canonicalSerialize(proposal.data) ||
      proposal.data.migration_id !== report.migration_id || proposal.data.run_id !== run.run_id ||
      proposal.data.compose_request_ref !== run.compose_request_ref || proposal.data.s00_root !== run.stage_roots.S00 ||
      run.invalidated_results?.some((item) => item.result_ref === proposal.data.s00_root) ||
      proposal.data.backup_inventory_digest !== report.backup.inventory_digest ||
      canonicalSerialize(proposal.data.source_scope) !== canonicalSerialize(report.inventory.source_inventories
        .filter((source) => report.inventory.reconciliation_sources.some((pin) =>
          pin.framework_id === source.framework_id && pin.commit_sha === source.commit_sha))
        .map(({ framework_id, commit_sha }) => ({ framework_id, commit_sha }))) ||
      canonicalSerialize(proposal.data.imported_proposals.legacy_ir) !== canonicalSerialize(report.inventory.legacy_ir_proposals) ||
      canonicalSerialize(proposal.data.imported_proposals.judgments) !== canonicalSerialize(report.inventory.legacy_judgment_files) ||
      canonicalSerialize(proposal.data.imported_proposals.thread) !== canonicalSerialize(report.inventory.thread_proposal) ||
      canonicalSerialize(proposal.data.workflow_migration_request) !== canonicalSerialize(report.workflow_migration_request) ||
      canonicalSerialize(proposal.data.pending_obligations) !== canonicalSerialize(report.pending_obligations)) {
    fail("Migration proposal does not bind the preserved backup, report and current S00 run", "INVALID_MIGRATION_PROPOSAL");
  }
  return candidateRef;
}

function makeReviewRequest(
  report: MigrationReportBinding,
  run: { run_id: string; run_revision: string; base_generation: string; sources: unknown; stage_roots: Record<string, string> },
): LegacyMigrationReviewRequest {
  const roots = Object.fromEntries(Object.entries(run.stage_roots).filter(([key]) => /^S0[0-9]($|_)/.test(key)));
  const originalWitness = report.inventory.thread_proposal.source_sha256 ?? report.backup.inventory_digest;
  const currentWitnesses = [...new Set(Object.values(roots))].sort();
  const scope = [
    ...report.pending_obligations.map((item) => ({
      key: item.obligation_id,
      kind: item.kind,
      code: item.code,
      subject: item.subject,
      requirement: `${item.code}: ${item.details}`,
      evidence_refs: [report.backup.inventory_digest, ...currentWitnesses],
      ...(item.kind === "repair" && replacementStageForRepair(item.code)
        ? { replacement_stage: replacementStageForRepair(item.code) }
        : {}),
    })),
    ...report.inventory.thread_proposal.missing_judgments.map((item) => ({
      key: `thread:${item}`,
      kind: "judgment" as const,
      code: "THREAD_MIGRATION_JUDGMENT",
      subject: item,
      requirement: item,
      evidence_refs: [originalWitness, ...currentWitnesses],
    })),
  ];
  const request = {
    schema_version: "1.0.0", kind: "workflow-migration", run_id: run.run_id,
    run_revision: run.run_revision, base_generation: run.base_generation,
    source_vector_digest: computeCanonicalDigest(run.sources, "ariadne.legacy.migration.sources"),
    input_roots_digest: computeCanonicalDigest(roots, "ariadne.legacy.migration.roots"),
    input_roots: roots, migration_id: report.migration_id, backup_inventory_digest: report.backup.inventory_digest,
    rubric_version: "legacy-workflow-migration-v1", policy_version: "proposal-only-v1",
    expected_schema: "LegacyMigrationReviewSubmission@1.0.0", scope,
    evidence: [
      { ref: report.backup.inventory_digest, path: join(report.output_root, "backup-manifest.json"), description: "Complete preserved byte, mode and symlink inventory" },
      ...(report.inventory.thread_proposal.source_sha256 && report.inventory.thread_proposal.source_path ? [{ ref: report.inventory.thread_proposal.source_sha256, path: join(report.output_root, "legacy-backup", report.inventory.thread_proposal.source_path), description: "Preserved original Thread; no inferred entry or defaults" }] : []),
      ...currentWitnesses.map((ref) => ({ ref, path: join(report.output_root, "shadow", "analysis", "cas", ref.slice(0, 2), ref), description: "Current immutable composition evidence" })),
    ],
    pending_keys: scope.map((item) => item.key),
    accepted_verdict_refs: {},
    accepted_repair_artifact_refs: {},
    hard_constraints: ["No inherited approval or ranks", "No inferred Thread entry or defaults", "Cite both preserved legacy and rebuilt evidence", "Repairs require a newly bound exact replacement result and preserved backup evidence", "Unknown dialects require replacement from accepted source results", "Readiness cannot activate output"],
  } satisfies Omit<LegacyMigrationReviewRequest, "request_id">;
  const { pending_keys: _pending, accepted_verdict_refs: _accepted, accepted_repair_artifact_refs: _repairs, ...immutableRequest } = request;
  return { request_id: computeCanonicalDigest(immutableRequest, "ariadne.legacy.workflow.bound-request"), ...request };
}

async function validateReview(
  store: FileAnalysisArtifactStore,
  request: LegacyMigrationReviewRequest,
  submission: LegacyMigrationReviewSubmission,
): Promise<Record<string, string>> {
  for (const key of ["request_id", "run_id", "run_revision", "base_generation", "source_vector_digest", "input_roots_digest", "rubric_version", "policy_version"] as const) {
    if (submission[key] !== request[key]) fail(`Migration review has stale or foreign ${key}`, "STALE_MIGRATION_REVIEW");
  }
  const verdictByKey = new Map(submission.verdicts.map((verdict) => [verdict.key, verdict]));
  const repairByKey = new Map<string, z.infer<typeof repairResolution>>();
  for (const resolution of submission.repair_resolutions ?? []) {
    if (repairByKey.has(resolution.obligation_id)) fail(`Duplicate repair artifact for '${resolution.obligation_id}'`, "DUPLICATE_MIGRATION_REPAIR");
    const item = request.scope.find((entry) => entry.key === resolution.obligation_id);
    if (!item || item.kind !== "repair") fail(`Repair artifact names a non-repair obligation '${resolution.obligation_id}'`, "FOREIGN_MIGRATION_REPAIR");
    if (!item.replacement_stage) fail(`No accepted replacement stage is defined for repair '${item.code}'`, "UNSUPPORTED_MIGRATION_REPAIR");
    const replacementRef = request.input_roots[item.replacement_stage];
    if (!replacementRef || resolution.replacement_result_ref !== replacementRef) {
      fail(`Repair '${item.key}' must bind its current ${item.replacement_stage} replacement result`, "MIGRATION_REPAIR_RESULT_MISMATCH");
    }
    const preservedRef = item.evidence_refs[0] ?? "";
    if (!resolution.evidence_refs.includes(preservedRef) || !resolution.evidence_refs.includes(replacementRef) ||
        resolution.evidence_refs.some((ref) => !item.evidence_refs.includes(ref))) {
      fail(`Repair '${item.key}' must bind both its preserved witness and exact current replacement result`, "INVALID_MIGRATION_REPAIR_EVIDENCE");
    }
    const verdict = verdictByKey.get(item.key);
    if (!verdict || verdict.verdict !== "satisfied" ||
        !verdict.evidence_refs.includes(preservedRef) || !verdict.evidence_refs.includes(replacementRef)) {
      fail(`Repair '${item.key}' requires a satisfied review verdict citing its exact repair evidence`, "MIGRATION_REPAIR_VERDICT_REQUIRED");
    }
    await store.getJson(replacementRef);
    repairByKey.set(item.key, resolution);
  }

  const seen = new Set<string>();
  for (const verdict of submission.verdicts) {
    if (seen.has(verdict.key)) fail(`Duplicate migration review key '${verdict.key}'`, "DUPLICATE_MIGRATION_VERDICT");
    seen.add(verdict.key);
    const item = request.scope.find((entry) => entry.key === verdict.key);
    if (!item) fail(`Unknown migration review key '${verdict.key}'`, "FOREIGN_MIGRATION_VERDICT");
    if (verdict.evidence_refs.some((ref) => !item.evidence_refs.includes(ref)) ||
        !verdict.evidence_refs.includes(item.evidence_refs[0] ?? "") ||
        !verdict.evidence_refs.some((ref) => ref !== item.evidence_refs[0])) {
      fail(`Migration verdict '${verdict.key}' must cite its preserved witness and current rebuilt evidence`, "INVALID_MIGRATION_EVIDENCE");
    }
    if (item.kind === "repair" && verdict.verdict === "satisfied" && !repairByKey.has(item.key)) {
      fail(`Repair '${item.key}' cannot be satisfied by a verdict label alone`, "MIGRATION_REPAIR_ARTIFACT_REQUIRED");
    }
    if (item.kind !== "repair" && repairByKey.has(item.key)) fail(`Non-repair obligation '${item.key}' has a repair artifact`, "FOREIGN_MIGRATION_REPAIR");
  }
  if ([...repairByKey.keys()].some((key) => !seen.has(key))) fail("A migration repair artifact must be reviewed in the same submission", "MIGRATION_REPAIR_VERDICT_REQUIRED");

  const repairArtifactRefs: Record<string, string> = {};
  for (const [obligationId, resolution] of repairByKey) {
    const item = request.scope.find((entry) => entry.key === obligationId);
    if (!item || !item.replacement_stage) fail(`Repair '${obligationId}' lost its accepted replacement stage`, "UNSUPPORTED_MIGRATION_REPAIR");
    const artifact = repairArtifact.parse({
      schema_version: "1.0.0",
      request_id: request.request_id,
      migration_id: request.migration_id,
      obligation_id: item.key,
      obligation_code: item.code,
      subject: item.subject,
      run_id: request.run_id,
      run_revision: request.run_revision,
      backup_inventory_digest: request.backup_inventory_digest,
      source_vector_digest: request.source_vector_digest,
      input_roots_digest: request.input_roots_digest,
      replacement_stage: item.replacement_stage,
      replacement_result_ref: resolution.replacement_result_ref,
      evidence_refs: [...new Set(resolution.evidence_refs)].sort(),
      resolution: resolution.resolution,
    });
    repairArtifactRefs[obligationId] = await store.putJson(artifact, "ariadne.legacy.migration.repair");
  }
  return repairArtifactRefs;
}

async function applyReviewVerdicts(
  store: FileAnalysisArtifactStore,
  request: LegacyMigrationReviewRequest,
  previous: z.infer<typeof accumulatedReview>["verdicts"],
  submission: LegacyMigrationReviewSubmission,
): Promise<z.infer<typeof accumulatedReview>["verdicts"]> {
  const repairArtifactRefs = await validateReview(store, request, submission);
  const verdicts = { ...previous };
  const superseded = new Set<string>();
  for (const verdict of submission.verdicts) {
    const repairArtifactRef = repairArtifactRefs[verdict.key];
    const verdictRef = repairArtifactRef
      ? computeCanonicalDigest({ verdict, repair_artifact_ref: repairArtifactRef }, "ariadne.legacy.migration.verdict")
      : computeCanonicalDigest(verdict, "ariadne.legacy.migration.verdict");
    const existing = verdicts[verdict.key];
    if (existing && existing.verdict_ref !== verdictRef) {
      if (!submission.supersedes?.includes(existing.verdict_ref)) fail(`Migration verdict '${verdict.key}' conflicts with ${existing.verdict_ref}; explicitly supersede that verdict`, "VERDICT_CONFLICT");
      superseded.add(existing.verdict_ref);
    }
    verdicts[verdict.key] = { verdict_ref: verdictRef, verdict, ...(repairArtifactRef ? { repair_artifact_ref: repairArtifactRef } : {}) };
  }
  if (submission.supersedes?.some((ref) => !superseded.has(ref))) fail("Migration supersession names a foreign or unchanged verdict", "INVALID_MIGRATION_SUPERSESSION");
  return verdicts;
}

async function accumulateReview(
  store: FileAnalysisArtifactStore,
  request: LegacyMigrationReviewRequest,
  submission: LegacyMigrationReviewSubmission | undefined,
): Promise<{ review_ref: string | null; pending_keys: string[]; accepted_verdict_refs: Record<string, string>; accepted_repair_artifact_refs: Record<string, string> }> {
  return store.withRunLock(`migration-review-${request.request_id}`, async () => {
    const directory = join(store.rootDir, "migration-reviews");
    await mkdir(directory, { recursive: true });
    const pointerPath = join(directory, `${request.request_id}.json`);
    let previousRef: string | null = null;
    let state: z.infer<typeof accumulatedReview> = { request_id: request.request_id, verdicts: {}, submission_refs: [] };
    try {
      previousRef = z.object({ review_ref: digest }).strict().parse(JSON.parse(await readFile(pointerPath, "utf8"))).review_ref;
      const payload: unknown = await store.getJson(previousRef);
      if (computeCanonicalDigest(payload, "ariadne.legacy.migration.review-state") !== previousRef) fail("Stored migration review does not match its immutable reference", "CORRUPT_MIGRATION_REVIEW");
      state = accumulatedReview.parse(payload);
      if (state.request_id !== request.request_id) fail("Stored migration review belongs to another request", "FOREIGN_MIGRATION_REVIEW");
      let replayed: z.infer<typeof accumulatedReview>["verdicts"] = {};
      const seen = new Set<string>();
      for (const ref of state.submission_refs) {
        if (seen.has(ref)) fail("Stored migration review repeats a submission", "CORRUPT_MIGRATION_REVIEW");
        seen.add(ref);
        const raw: unknown = await store.getJson(ref);
        if (computeCanonicalDigest(raw, "ariadne.legacy.migration.review") !== ref) fail("Migration submission bytes do not match their immutable reference", "CORRUPT_MIGRATION_REVIEW");
        replayed = await applyReviewVerdicts(store, request, replayed, LegacyMigrationReviewSubmissionSchema.parse(raw));
      }
      if (canonicalSerialize(replayed) !== canonicalSerialize(state.verdicts)) fail("Migration review accumulator differs from its submission history", "CORRUPT_MIGRATION_REVIEW");
    } catch (error: unknown) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
    }
    if (submission) {
      await validateReview(store, request, submission);
      const submissionRef = computeCanonicalDigest(submission, "ariadne.legacy.migration.review");
      if (!state.submission_refs.includes(submissionRef)) {
        await store.putJson(submission, "ariadne.legacy.migration.review");
        state.verdicts = await applyReviewVerdicts(store, request, state.verdicts, submission);
        state.submission_refs.push(submissionRef);
        previousRef = await store.putJson(state, "ariadne.legacy.migration.review-state");
        const temporaryPath = `${pointerPath}.${previousRef}.tmp`;
        await writeFile(temporaryPath, canonicalSerialize({ review_ref: previousRef }));
        await rename(temporaryPath, pointerPath);
      }
    }
    const pendingKeys = request.scope.filter((item) => {
      const accepted = state.verdicts[item.key];
      return accepted?.verdict.verdict !== "satisfied" || (item.kind === "repair" && !accepted.repair_artifact_ref);
    }).map((item) => item.key);
    return {
      review_ref: previousRef,
      pending_keys: pendingKeys,
      accepted_verdict_refs: Object.fromEntries(Object.entries(state.verdicts).map(([key, entry]) => [key, entry.verdict_ref])),
      accepted_repair_artifact_refs: Object.fromEntries(Object.entries(state.verdicts)
        .flatMap(([key, entry]) => entry.repair_artifact_ref ? [[key, entry.repair_artifact_ref]] : [])),
    };
  });
}

/** Reassess a preserved migration against a real composition run in its isolated shadow store. */
export async function assessLegacyMigration(inputValue: unknown): Promise<LegacyMigrationAssessment> {
  const input = assessmentInput.parse(inputValue);
  const outputRoot = await realpath(resolve(input.out));
  const report = reportBinding.parse(JSON.parse(await readFile(join(outputRoot, "inventory-report.json"), "utf8")));
  if (resolve(report.output_root) !== outputRoot) fail("Migration report belongs to another output root", "FOREIGN_MIGRATION_REPORT");
  await verifyLegacyMigrationBackup(outputRoot, report.backup.entries, report.backup.inventory_digest);
  const shadowRoot = join(outputRoot, "shadow");
  if (await realpath(shadowRoot) !== shadowRoot) fail("Shadow root must remain inside the migration output", "UNSAFE_SHADOW_PATH");
  const analysisRoot = join(shadowRoot, "analysis");
  await mkdir(analysisRoot, { recursive: true });
  await rejectLinks(shadowRoot);
  const store = new FileAnalysisArtifactStore(analysisRoot);
  const run = await store.loadRunStatus(input.run_id);
  if (run && run.run_id !== input.run_id) fail("Shadow run identity differs from its routing path", "INVALID_SHADOW_RUN");
  const assessment: LegacyMigrationAssessment = {
    schema_version: "1.0.0", migration_id: report.migration_id, state: "inventoried", run_id: input.run_id,
    run_revision: run?.run_revision ?? null, candidate_ref: null, approval_state: "unapproved",
    activation_state: "inactive", blocking_reasons: [], review_request: null, accepted_review_ref: null,
    pending_review_keys: [], progress: { inventoried: true, shadow_built: false, shadow_validated: false, cutover_ready: false, active: false },
  };
  if (!run) {
    if (input.submission) fail("No shadow composition exists for this review", "STALE_MIGRATION_REVIEW");
    assessment.blocking_reasons.push("SHADOW_RUN_NOT_FOUND: Start a composition under shadow/analysis using the sealed target revisions.");
  } else {
    if (run.superseded_by || run.activation_state !== "inactive") fail("Migration assessment requires a current inactive shadow run", "INVALID_SHADOW_RUN");
    if (report.inventory.reconciliation_scope_provenance !== "explicit") fail("Declare pinned source_scope revisions before assessing migration readiness", "EXPLICIT_MIGRATION_SOURCE_SCOPE_REQUIRED");
    const sources = report.inventory.source_inventories.filter((source) => report.inventory.reconciliation_sources.some((pin) => pin.framework_id === source.framework_id && pin.commit_sha === source.commit_sha));
    if (sources.length === 0 || sources.length !== report.inventory.reconciliation_source_framework_ids.length || sources.length !== run.sources.length ||
        sources.some((source) => !run.sources.some((revision) => revision.framework_id === source.framework_id &&
          revision.commit_sha === source.commit_sha && revision.manifest_digest === source.manifest_sha256 && revision.archive_digest === source.archive_sha256))) {
      fail("Shadow source revisions must exactly match the preserved target inventories", "MIGRATION_SOURCE_MISMATCH");
    }
    for (const source of run.sources) {
      const rebuilt = await buildSourceInventory({
        framework_id: source.framework_id, commit_sha: source.commit_sha,
        framework_slug: source.framework_slug, repository_locator: source.repository_locator,
        registered_aliases: source.registered_aliases,
      }, join(outputRoot, "legacy-backup"));
      if (canonicalSerialize(rebuilt.revision) !== canonicalSerialize(source) ||
          canonicalSerialize(rebuilt.inventory) !== canonicalSerialize(run.inventories[source.framework_id])) {
        fail("Shadow inventory differs from the sealed preserved source bytes", "MIGRATION_INVENTORY_MISMATCH");
      }
    }
    const importedProposalRef = await verifyImportedProposal(report, run, store);
    if (importedProposalRef) {
      assessment.state = "shadow-built";
      assessment.progress.shadow_built = true;
      assessment.candidate_ref = importedProposalRef;
    }
    const invalidated = new Set((run.invalidated_results ?? []).map((item) => item.result_ref));
    for (const root of Object.values(run.stage_roots)) if (!digest.safeParse(root).success) fail("Malformed shadow artifact reference", "INVALID_SHADOW_ROOT");
    const bundleRoot = run.stage_roots.S05_bundles;
    const realizationRoot = run.stage_roots.S05_realizations;
    if (bundleRoot && realizationRoot && run.stage_roots.S04 &&
        ![bundleRoot, realizationRoot, run.stage_roots.S04].some((root) => invalidated.has(root))) {
      const bundlesRaw: unknown = await store.getJson(bundleRoot);
      const realizationsRaw: unknown = await store.getJson(realizationRoot);
      const bundles = bundleSet.parse(bundlesRaw);
      const realizations = realizationSet.parse(realizationsRaw);
      if (computeCanonicalDigest(bundlesRaw, "ariadne.composition.json") !== bundleRoot ||
          computeCanonicalDigest(realizationsRaw, "ariadne.composition.json") !== realizationRoot ||
          bundles.stage_input_root !== run.stage_roots.S04 || realizations.stage_input_root !== run.stage_roots.S04 ||
          realizations.bundle_set_root !== bundleRoot || (run.stage_roots.S05 && run.stage_roots.S05 !== realizationRoot)) {
        fail("Rebuilt S05 artifacts do not bind the exact current composition roots", "STALE_MIGRATION_BUNDLES");
      }
      const checks = Object.values(bundles.structural_checks);
      if (checks.length === 0 || checks.some((check) => !check.passed)) fail("Rebuilt bundle structural checks are incomplete", "MIGRATION_STRUCTURAL_CHECK_FAILED");
      const expectedSkills = run.sources.flatMap((source) => run.inventories[source.framework_id]?.skills.map((skill) => skill.skill_id) ?? []).sort();
      const actualSkills = Object.keys(realizations.realizations).sort();
      if (expectedSkills.length === 0 || canonicalSerialize(expectedSkills) !== canonicalSerialize(actualSkills)) fail("Shadow realizations do not cover the complete accepted source inventory", "INCOMPLETE_MIGRATION_REALIZATIONS");
      for (const [key, realization] of Object.entries(realizations.realizations)) {
        const source = run.sources.find((item) => item.framework_id === realization.framework_id);
        const lineage = realizations.provenance[key];
        if (!source || realization.source_skill_id !== key || !lineage || lineage.source_commit !== source.commit_sha || lineage.source_skill_id !== key ||
            realization.bundle_refs.some((ref) => !bundles.bundles[ref])) fail("Shadow realization contains foreign or missing bundle lineage", "INVALID_MIGRATION_LINEAGE");
      }
      assessment.state = "shadow-built";
      assessment.progress.shadow_built = true;
      assessment.candidate_ref = realizationRoot;
      let sourceFidelityValidated = false;
      try {
      const sourceFidelityRoot = run.stage_roots.S06;
      if (!sourceFidelityRoot || invalidated.has(sourceFidelityRoot)) {
        fail("Migration requires a current, non-invalidated S06 source-fidelity result", "MIGRATION_SOURCE_FIDELITY_EVIDENCE_MISSING");
      }
      const sourceFidelityRaw: unknown = await store.getJson(sourceFidelityRoot);
      const sourceFidelityParse = ComparisonResultSchema.safeParse(sourceFidelityRaw);
      if (!sourceFidelityParse.success || computeCanonicalDigest(sourceFidelityRaw, "ariadne.stage.S06") !== sourceFidelityRoot) {
        fail("Current S06 source-fidelity result is missing or its bytes do not match the accepted result digest", "MIGRATION_SOURCE_FIDELITY_EVIDENCE_MISSING");
      }
      const sourceFidelity = sourceFidelityParse.data;
      const sourceFidelityDependencies = run.result_dependencies?.[sourceFidelityRoot] ?? [];
      const sourceFidelityPlanRoot = run.stage_roots.S06_plan;
      const sourceFidelityInputsRoot = run.stage_roots.S06_inputs;
      if (!sourceFidelityPlanRoot || !sourceFidelityInputsRoot ||
          invalidated.has(sourceFidelityPlanRoot) || invalidated.has(sourceFidelityInputsRoot)) {
        fail("Current S06 source-fidelity plan and evaluation-input roots are missing or invalidated", "MIGRATION_SOURCE_FIDELITY_PLAN_INPUTS_MISSING");
      }
      const sourceFidelityPlanRaw: unknown = await store.getJson(sourceFidelityPlanRoot);
      const sourceFidelityPlanParse = TrialPlanSchema.safeParse(sourceFidelityPlanRaw);
      const sourceFidelityInputsRaw: unknown = await store.getJson(sourceFidelityInputsRoot);
      const sourceFidelityInputsParse = evaluationInputs.safeParse(sourceFidelityInputsRaw);
      if (!sourceFidelityPlanParse.success || !sourceFidelityInputsParse.success) {
        fail("Current S06 plan or evaluation-input artifact is missing or malformed", "MIGRATION_SOURCE_FIDELITY_PLAN_INPUTS_MISSING");
      }
      const sourceFidelityPlan = sourceFidelityPlanParse.data;
      const sourceFidelityInputs = sourceFidelityInputsParse.data;
      if (sourceFidelity.evaluation_inputs_ref !== sourceFidelityInputsRoot) {
        fail(
          "Current S06 source-fidelity result does not bind the exact evaluation-input root",
          "MIGRATION_SOURCE_FIDELITY_INPUT_BINDING_MISMATCH",
        );
      }
      const sourceFidelityPlanRef = `trial-plan:${sourceFidelityPlanRoot}`;
      const sourceFidelityPlanDependencies = run.result_dependencies?.[sourceFidelityPlanRoot] ?? [];
      const sourceFidelityInputsDependencies = run.result_dependencies?.[sourceFidelityInputsRoot] ?? [];
      const currentTrustRef = `trust:${computeCanonicalDigest(sourceFidelityInputs.trust_policy, "ariadne.trust.policy")}`;
      const currentPlanTaskRefs = sourceFidelityPlan.tasks.flatMap((task) => [
        `task:${task.task_id}:${task.task_digest}`,
        `task-fixture:${task.task_id}:${task.fixture_digest}`,
        `task-checker:${task.task_id}:${task.checker_digest}`,
      ]);
      const currentPlanRubricRefs = sourceFidelityPlan.tasks.map((task) =>
        `rubric:${task.task_id}:${task.rubric_digest}`,
      );
      const currentInputsRubricRefs = sourceFidelityPlan.tasks.map((task) =>
        `rubric:${task.task_id}:${sourceFidelityInputs.rubric_digest ?? task.rubric_digest}`,
      );
      if (sourceFidelityPlan.track !== "source-fidelity" ||
          sourceFidelityPlan.plan_digest !== sourceFidelity.plan_digest ||
          sourceFidelityInputs.plan.plan_digest !== sourceFidelityPlan.plan_digest ||
          canonicalSerialize(sourceFidelityInputs.plan) !== canonicalSerialize(sourceFidelityPlan) ||
          canonicalSerialize(sourceFidelityPlan.candidate_artifact_set_ref) !== canonicalSerialize(sourceFidelity.candidate_ref) ||
          canonicalSerialize(sourceFidelityPlan.baseline_artifact_set_ref) !== canonicalSerialize(sourceFidelity.baseline_ref)) {
        fail("Current S06 plan, evaluation inputs, and receipt result do not bind the same source-fidelity plan digest", "MIGRATION_SOURCE_FIDELITY_PLAN_BINDING_MISMATCH");
      }
      if (!sourceFidelityPlanDependencies.includes("root:S05_realizations") ||
          !sourceFidelityInputsDependencies.includes("root:S05_realizations") ||
          !sourceFidelityInputsDependencies.includes("root:S06_plan") ||
          !sourceFidelityInputsDependencies.includes(sourceFidelityPlanRef) ||
          !sourceFidelityInputsDependencies.includes(currentTrustRef) ||
          !sourceFidelityDependencies.includes("root:S05_realizations") ||
          !sourceFidelityDependencies.includes("root:S06_plan") ||
          !sourceFidelityDependencies.includes("root:S06_inputs") ||
          !sourceFidelityDependencies.includes(sourceFidelityPlanRef) ||
          !sourceFidelityDependencies.includes(currentTrustRef) ||
          currentPlanTaskRefs.some((dependency) => !sourceFidelityPlanDependencies.includes(dependency) ||
            !sourceFidelityInputsDependencies.includes(dependency) || !sourceFidelityDependencies.includes(dependency)) ||
          currentPlanRubricRefs.some((dependency) => !sourceFidelityPlanDependencies.includes(dependency)) ||
          currentInputsRubricRefs.some((dependency) => !sourceFidelityInputsDependencies.includes(dependency) ||
            !sourceFidelityDependencies.includes(dependency))) {
        fail("Accepted S06 dependencies do not bind the current plan, evaluation inputs, trust policy, tasks, and rubrics", "MIGRATION_SOURCE_FIDELITY_DEPENDENCY_MISMATCH");
      }
      const realizationArtifactSetRef = (realizationsRaw as { artifact_set_ref?: unknown }).artifact_set_ref;
      const sourceFidelityHasBundleEvidence = (sourceFidelity.bundle_navigation_evidence?.length ?? 0) > 0;
      const liveHostCellCount = sourceFidelity.cell_results.filter((cell) => cell.evidence_provenance === "live_host_execution").length;
      const surrogateReplayCellCount = sourceFidelity.cell_results.filter((cell) => cell.evidence_provenance === "recorded_surrogate_replay").length;
      if (sourceFidelity.track !== "source-fidelity" ||
          sourceFidelity.candidate_ref.id !== realizationArtifactSetRef || sourceFidelity.candidate_ref.revision !== realizationRoot ||
          !sourceFidelityDependencies.includes("root:S05_realizations") ||
          (sourceFidelityHasBundleEvidence && !sourceFidelityDependencies.includes("root:S05_bundles")) ||
          sourceFidelity.overall_status !== "passed" || !sourceFidelity.precision_adequate || !sourceFidelity.stopping_rule_satisfied ||
          sourceFidelity.total_planned_cells === 0 || sourceFidelity.executed_cells !== sourceFidelity.total_planned_cells ||
          sourceFidelity.passed_cells !== sourceFidelity.total_planned_cells || sourceFidelity.failed_cells !== 0 ||
          sourceFidelity.inconclusive_cells !== 0 || sourceFidelity.pending_cells.length > 0 || sourceFidelity.missing_work.length > 0 ||
          sourceFidelity.cell_results.length !== sourceFidelity.total_planned_cells ||
          new Set(sourceFidelity.cell_results.map((cell) => cell.trial_id)).size !== sourceFidelity.total_planned_cells ||
          liveHostCellCount + surrogateReplayCellCount !== sourceFidelity.total_planned_cells ||
          sourceFidelity.provenance_breakdown.live_host_execution_count !== liveHostCellCount ||
          sourceFidelity.provenance_breakdown.recorded_surrogate_replay_count !== surrogateReplayCellCount ||
          (sourceFidelity.navigation_plan_scope !== undefined && sourceFidelity.navigation_plan_scope.plan_digest !== sourceFidelity.plan_digest) ||
          (sourceFidelityHasBundleEvidence && sourceFidelity.navigation_plan_scope === undefined) ||
          sourceFidelity.cell_results.some((cell) => {
            const execution = cell.execution_receipt;
            const qualitative = cell.qualitative_receipt;
            return cell.status !== "passed" || cell.failures.length > 0 || !execution || !qualitative ||
              execution.trial_id !== cell.trial_id || qualitative.trial_id !== cell.trial_id ||
              execution.track !== "source-fidelity" || qualitative.track !== "source-fidelity" ||
              execution.plan_digest !== sourceFidelity.plan_digest || qualitative.plan_digest !== sourceFidelity.plan_digest ||
              cell.subject_id !== sourceFidelity.candidate_ref.id ||
              canonicalSerialize(execution.subject_ref) !== canonicalSerialize(sourceFidelity.candidate_ref) ||
              canonicalSerialize(qualitative.subject_ref) !== canonicalSerialize(sourceFidelity.candidate_ref) ||
              execution.exit_status.code !== 0 || execution.failures.length > 0 ||
              Object.keys(qualitative.item_verdicts).length === 0 ||
              Object.values(qualitative.item_verdicts).some((item) => item.verdict !== "pass") ||
              (cell.evidence_provenance !== undefined && cell.evidence_provenance !== execution.evidence_provenance) ||
              (cell.trust_boundary !== undefined && cell.trust_boundary !== execution.host_identity.trust_boundary);
          })) {
        fail("Current S06 source-fidelity evidence is empty, incomplete, stale, foreign, or inconclusive", "MIGRATION_SOURCE_FIDELITY_EVIDENCE_MISSING");
      }
      sourceFidelityValidated = true;
    } catch (error: unknown) {
      if (error instanceof Error && "code" in error && error.code === "EIO") throw error;
      const errorCode = error instanceof Error && "code" in error ? ` [${String(error.code)}]` : "";
      assessment.blocking_reasons.push(`FRESH_WORKFLOW_OR_FIDELITY_EVIDENCE_REQUIRED${errorCode}: ${error instanceof Error ? error.message : String(error)}`);
    }
    try {
        await compileAcceptedNavigationCandidate(input.run_id, store, {
          overlay: { overlay_id: `migration:${report.migration_id}`, namespace: "migration", passthrough_membership_digest: computePassthroughSkillSlugsDigest([]) },
          existing_skill_slugs: [],
        });
        const selection = AcceptedThreadNavigationInputSchema.shape.accepted_selection.parse(await store.getJson(run.stage_roots.S09 ?? ""));
        const quality = AcceptedThreadNavigationInputSchema.shape.accepted_s08_result.parse(await store.getJson(run.stage_roots.S08 ?? ""));
        const selectedPairs = quality.pairs.filter((pair) => canonicalSerialize(pair.candidate_ref) === canonicalSerialize(selection.selected_candidate_ref));
        if (selectedPairs.length === 0 || selectedPairs.some(({ plan, comparison }) => {
          const qualitativeDimensions = plan.quality_dimensions.filter((dimension) => dimension.source === "qualitative");
          return comparison.track !== "universal-quality" || comparison.overall_status !== "passed" ||
            comparison.total_planned_cells === 0 || comparison.executed_cells !== comparison.total_planned_cells ||
            comparison.passed_cells !== comparison.total_planned_cells || comparison.failed_cells !== 0 ||
            comparison.pending_cells.length > 0 || comparison.missing_work.length > 0 || comparison.inconclusive_cells !== 0 ||
            comparison.cell_results.length !== comparison.total_planned_cells || qualitativeDimensions.length === 0 ||
            comparison.provenance_breakdown.live_host_execution_count !== comparison.total_planned_cells ||
            comparison.provenance_breakdown.recorded_surrogate_replay_count !== 0 ||
            comparison.cell_results.some((cell) => !cell.execution_receipt || !cell.qualitative_receipt ||
              cell.status !== "passed" || cell.failures.length > 0 ||
              cell.evidence_provenance !== "live_host_execution" || cell.trust_boundary !== "verified_host" ||
              cell.execution_receipt.evidence_provenance !== "live_host_execution" ||
              cell.execution_receipt.host_identity.trust_boundary !== "verified_host" ||
              cell.execution_receipt.track !== "universal-quality" || cell.qualitative_receipt.track !== "universal-quality" ||
              Object.keys(cell.qualitative_receipt.item_verdicts).length === 0 ||
              Object.values(cell.qualitative_receipt.item_verdicts).some((item) => item.verdict !== "pass") ||
              qualitativeDimensions.some((dimension) => cell.qualitative_receipt?.item_verdicts[dimension.key]?.verdict !== "pass"));
        })) {
          fail("Migration requires complete fresh universal-workflow trials for the selected candidate; source fidelity alone cannot establish workflow quality", "MIGRATION_WORKFLOW_EVIDENCE_MISSING");
        }
        if (sourceFidelityValidated) {
          assessment.state = "shadow-validated";
          assessment.progress.shadow_validated = true;
        }
      } catch (error: unknown) {
        if (error instanceof Error && "code" in error && error.code === "EIO") throw error;
        const errorCode = error instanceof Error && "code" in error ? ` [${String(error.code)}]` : "";
        assessment.blocking_reasons.push(`FRESH_WORKFLOW_OR_FIDELITY_EVIDENCE_REQUIRED${errorCode}: ${error instanceof Error ? error.message : String(error)}`);
      }
    } else {
      assessment.blocking_reasons.push("CURRENT_S05_REQUIRED: Rebuild current bundle and realization roots before migration can advance.");
    }
    const after = await store.loadRunStatus(input.run_id);
    if (!after || canonicalSerialize(after) !== canonicalSerialize(run)) fail("Shadow run changed during migration assessment; reassess current inputs", "STALE_MIGRATION_REVIEW");
    assessment.review_request = makeReviewRequest(report, run);
    const review = await accumulateReview(store, assessment.review_request, input.submission);
    assessment.pending_review_keys = review.pending_keys;
    assessment.accepted_review_ref = review.review_ref;
    assessment.review_request.pending_keys = review.pending_keys;
    assessment.review_request.accepted_verdict_refs = review.accepted_verdict_refs;
    assessment.review_request.accepted_repair_artifact_refs = review.accepted_repair_artifact_refs;
    if (assessment.progress.shadow_validated && assessment.pending_review_keys.length === 0) {
      assessment.state = "cutover-ready";
      assessment.progress.cutover_ready = true;
    } else if (assessment.pending_review_keys.length > 0) {
      assessment.blocking_reasons.push("MIGRATION_JUDGMENTS_REQUIRED: Resolve the bound workflow migration review without inferred entry, defaults, ranks or lineage.");
    }
  }
  const assessmentRef = computeCanonicalDigest(assessment, "ariadne.legacy.migration.assessment");
  const assessmentsRoot = join(shadowRoot, "assessments");
  await mkdir(assessmentsRoot, { recursive: true });
  try {
    await writeFile(join(assessmentsRoot, `${assessmentRef}.json`), canonicalSerialize(assessment), { flag: "wx" });
  } catch (error: unknown) {
    if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
  }
  return assessment;
}
