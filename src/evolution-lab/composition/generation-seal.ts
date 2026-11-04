import { chmod, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { z } from "zod";
import { canonicalSerialize, computeCanonicalDigest, computeRawDigest } from "./canonical-serialization.js";
import { compileAcceptedNavigationCandidate, describeCompletion, navigationSemanticDependencyRefs, replayAcceptedComposition } from "./coordinator.js";
import { buildSourceInventory } from "./inventory.js";
import { buildCommandClosures } from "./command-closures.js";
import { readSnapshotArchiveFiles } from "../extraction/decomposition.js";
import { SnapshotManifestSchema } from "../ingestion/manifest.js";
import { COMPILER_VERSION } from "./bundle-compilation.js";
import { REALIZATION_GENERATOR_VERSION } from "./source-realizations.js";
import { GenerationApprovalPolicySchema } from "./generation-policy.js";
import { withRecoverableFileLock } from "./file-lock.js";
import { createStoreArtifactResolver, createTrustedEvidenceRevocationRecord, createTrustedEvidenceRevocationRegistry, deriveTrialRequests, freezeTrialPlan, parseTrustedEvidenceRevocationRegistry, validateExecutionReceipt, validateQualitativeReceipt } from "./trial-receipts.js";
import { freezeWorkflowTrialPlan } from "./workflow-selection.js";
import { invalidateResultClosure, reopenInvalidatedResults, replaceStageRoot } from "./invalidation.js";
import { TRUSTED_EVIDENCE_REVOCATION_REGISTRY_FILE, type AnalysisArtifactStore, type RunStatus, type SourceSpan, type TrustedEvidenceRevocationRecord } from "./types.js";
import { AcceptedNavigationGenerationManifestSchema, AcceptedThreadNavigationInputSchema, BundleArtifactSetSchema, SourceRealizationArtifactSetSchema, ComparisonResultSchema, ExecutionReceiptSchema, TrialPlanSchema, NAVIGATION_PROJECTION_PATHS, sameCanonicalDefinitionWithWitnessSpans } from "../navigation/accepted-thread-projection.js";
import { candidateLoadResponse, candidateNextResponse, candidateRouteResponse, openCandidateManifest } from "../navigation/host-runtime.js";
import { BundleLoadBindingsSchema, NavigationLoadResponseSchema, NavigationNextDecisionSchema, NavigationRouteDecisionSchema, NavigationTaskSchema, NavigationVersionResponseSchema, NextStepRequestSchema, NAVIGATION_CLI_FEATURES } from "../navigation/host-protocol.js";

const DIGEST_REGEX = /^[a-f0-9]{64}$/;
export function isDigest(value: unknown): value is string {
  return typeof value === "string" && value.length === 64 && DIGEST_REGEX.test(value);
}
const DigestSchema = z.string().regex(DIGEST_REGEX);
const WorkflowTrialPlanSchema = TrialPlanSchema.extend({
  host_config: z.object({
    host_id: z.string().min(1),
    model: z.string().min(1),
    provider: z.string().min(1),
    configuration: z.record(z.string(), z.unknown()),
    config_digest: DigestSchema.optional(),
  }),
  quality_dimensions: z.array(z.object({
    dimension_id: z.enum([
      "task_correctness",
      "task_adequacy",
      "instruction_gate_compliance",
      "compatibility",
      "resource_use",
      "transition_burden",
    ]),
    source: z.enum(["metric", "qualitative"]),
    key: z.string().min(1),
    unit: z.string().optional(),
    direction: z.enum(["higher_is_better", "lower_is_better"]),
    non_compensatory: z.boolean(),
  })),
  comparison_policy_version: z.literal("pareto-1"),
});
const processLocalRunLockTails = new Map<string, Promise<void>>();

async function withProcessLocalRunLock<T>(key: string, operation: () => Promise<T>): Promise<T> {
  const previous = processLocalRunLockTails.get(key) ?? Promise.resolve();
  let release = (): void => {};
  const gate = new Promise<void>((resolveGate) => {
    release = resolveGate;
  });
  const tail = previous.then(() => gate);
  processLocalRunLockTails.set(key, tail);
  await previous;
  try {
    return await operation();
  } finally {
    release();
    if (processLocalRunLockTails.get(key) === tail) processLocalRunLockTails.delete(key);
  }
}

const REQUIREMENTS = ["R01", "R02", "R03", "R04", "R05", "R06", "R07", "R08", "R09"] as const;
const COMPLETION_REQUIREMENTS = [...REQUIREMENTS, "R10"] as const;
const SEAL_DOMAIN = "ariadne.generation.approval";
export const GENERATION_COMPILER_VERSION = "1.1.0";
const CANDIDATE_READINESS_EVALUATOR = "ariadne.generation-seal" as const;
const CANDIDATE_READINESS_EVALUATOR_VERSION = GENERATION_COMPILER_VERSION;
const REQUIRED_ACCEPTED_ROOT_KEYS = [
  "S00", "S01", "S01_request", "S01_accumulated",
  "S02", "S02_request", "S02_accumulated",
  "S03", "S03_request", "S03_scope", "S03_accumulated",
  "S04", "S04_request", "S04_acceptance", "S05", "S05_bundles", "S05_realizations",
  "S06", "S07", "S08", "S09", "S09_selection", "S09_thread", "S10",
] as const;
const REQUIRED_GATE_EVIDENCE_ROOTS: Readonly<Record<(typeof REQUIREMENTS)[number], readonly string[]>> = {
  R01: ["S00"],
  R02: ["S01", "S02", "S02_request", "S02_accumulated"],
  R03: ["S03", "S03_scope", "S03_accumulated", "S04"],
  R04: ["S04", "S05", "S05_bundles", "S05_realizations"],
  R05: ["S05", "S05_bundles", "S05_realizations", "S06"],
  R06: ["S07", "S08", "S09", "S09_selection", "S09_thread"],
  R07: ["S06", "S08", "S09"],
  R08: ["S10"],
  R09: ["S10"],
};
const ROOT_DOMAINS: Readonly<Record<string, string>> = {
  S00: "ariadne.stage.S00",
  S01: "ariadne.stage.S01",
  S01_accumulated: "ariadne.ir.source_set",
  S02: "ariadne.basis.accepted",
  S02_accumulated: "ariadne.basis.accumulated",
  S02_request: "ariadne.work.set",
  S03: "ariadne.core.accepted",
  S03_accumulated: "ariadne.relations.accumulated",
  S03_request: "ariadne.work.set",
  S03_scope: "ariadne.relations.scope",
  S04: "ariadne.composition.accepted",
  S04_request: "ariadne.work.set",
  S04_acceptance: "ariadne.composition.acceptance",
  S05: "ariadne.composition.json",
  S05_bundles: "ariadne.composition.json",
  S05_realizations: "ariadne.composition.json",
  S06: "ariadne.stage.S06",
  S07: "ariadne.workflow.candidate-set",
  S07_candidates: "ariadne.workflow.candidate-set",
  S08: "ariadne.stage.S08",
  S08_comparisons: "ariadne.stage.S08",
  S08_plans: "ariadne.workflow.trial-plan-set",
  S08_receipt_batches: "ariadne.workflow.trial-receipt-batches",
  S08_plan_result: "ariadne.workflow.trial-plan-result",
  S08_progress: "ariadne.workflow.trial-progress",
  S08_receipt_results: "ariadne.workflow.trial-receipt-results",
  S08_receipt_result: "ariadne.workflow.trial-receipt-result",
  S09: "ariadne.stage.S09",
  S09_selection: "ariadne.workflow.selection-decision",
  S09_thread: "ariadne.thread.v3",
  S09_submission: "ariadne.work.submission",
  S09_result: "ariadne.workflow.selection-result",
  S10: "ariadne.stage.S10",
};
const SourceRevisionVectorSchema = z.array(z.object({
  framework_id: z.string(), framework_slug: z.string(), commit_sha: z.string(), tree_hash: z.string(),
  snapshot_digest: DigestSchema, manifest_digest: DigestSchema, archive_digest: DigestSchema,
  discovery_config_version: z.string(), repository_locator: z.string(), registered_aliases: z.array(z.string()).optional(),
}).strict());
const SourceSymlinkRecordSchema = z.object({
  framework_id: z.string().min(1),
  commit_sha: z.string().min(1),
  path: z.string().min(1),
  git_mode: z.literal("120000"),
  target_byte_length: z.number().int().positive(),
  target_sha256: DigestSchema,
  target_bytes_base64: z.string().min(1),
}).strict().superRefine((record, context) => {
  const targetBytes = Buffer.from(record.target_bytes_base64, "base64");
  if (targetBytes.toString("base64") !== record.target_bytes_base64 ||
    targetBytes.byteLength !== record.target_byte_length ||
    computeRawDigest(targetBytes) !== record.target_sha256) {
    context.addIssue({ code: "custom", path: ["target_bytes_base64"], message: "Source symlink target bytes do not match their digest and length" });
  }
});
function sourceSymlinkIdentity(link: Pick<z.infer<typeof SourceSymlinkRecordSchema>, "framework_id" | "commit_sha" | "path">): string {
  return JSON.stringify([link.framework_id, link.commit_sha, link.path]);
}
function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
const SourceSymlinkClosureSchema = z.object({
  schema_version: z.literal("1.0.0"),
  links: z.array(SourceSymlinkRecordSchema),
}).strict().superRefine((closure, context) => {
  const identities = closure.links.map(sourceSymlinkIdentity);
  if (new Set(identities).size !== identities.length ||
    !equal(identities, [...identities].sort(compareText))) {
    context.addIssue({ code: "custom", path: ["links"], message: "Source symlink closure must have unique, sorted identities" });
  }
});
const AcceptedRootsSchema = z.record(z.string(), DigestSchema);
export const CandidateGateOutcomeReceiptSchema = z.object({
  schema_version: z.literal("1.0.0"),
  receipt_kind: z.literal("candidate-gate-outcome"),
  evaluator: z.literal(CANDIDATE_READINESS_EVALUATOR),
  evaluator_version: z.literal(CANDIDATE_READINESS_EVALUATOR_VERSION),
  receipt_id: z.string().min(1),
  requirement_id: z.enum(REQUIREMENTS),
  state: z.enum(["satisfied", "failed", "pending", "unavailable", "not_applicable", "ready_to_activate"]),
  run_id: z.string().min(1),
  run_revision: z.string().min(1),
  source_revision_vector: SourceRevisionVectorSchema,
  accepted_roots: AcceptedRootsSchema,
  candidate_artifact_root: DigestSchema,
  approval_policy_ref: DigestSchema,
  evidence_refs: z.array(DigestSchema).min(1),
}).strict();
export type CandidateGateOutcomeReceipt = z.infer<typeof CandidateGateOutcomeReceiptSchema>;
const CandidateGateOutcomeSchema = z.object({
  id: z.enum(REQUIREMENTS),
  state: z.enum(["satisfied", "failed", "pending", "unavailable", "not_applicable", "ready_to_activate"]),
  receipt_refs: z.array(DigestSchema),
}).strict();
export const CandidateGenerationGateReportSchema = z.object({
  schema_version: z.literal("1.0.0"),
  report_kind: z.literal("candidate-readiness-gate"),
  run_id: z.string().min(1),
  run_revision: z.string().min(1),
  source_revision_vector: SourceRevisionVectorSchema,
  accepted_roots: AcceptedRootsSchema,
  candidate_artifact_root: DigestSchema,
  approval_policy_ref: DigestSchema,
  evaluator: z.literal(CANDIDATE_READINESS_EVALUATOR),
  evaluator_version: z.literal(CANDIDATE_READINESS_EVALUATOR_VERSION),
  outcomes: z.array(CandidateGateOutcomeSchema).length(REQUIREMENTS.length),
}).strict().superRefine((report, context) => {
  const outcomes = new Map(report.outcomes.map((outcome) => [outcome.id, outcome]));
  for (const id of REQUIREMENTS) {
    const outcome = outcomes.get(id);
    if (!outcome) {
      context.addIssue({ code: "custom", message: `Candidate gate omitted ${id}`, path: ["outcomes"] });
      continue;
    }
  }
  if (outcomes.size !== REQUIREMENTS.length) {
    context.addIssue({ code: "custom", message: "Candidate gate requirement IDs must be unique", path: ["outcomes"] });
  }
});
export type CandidateGenerationGateReport = z.infer<typeof CandidateGenerationGateReportSchema>;

const CompletionRequirementSchema = z.object({
  satisfied: z.boolean(),
  observable_receipt: DigestSchema.optional(),
  missing_obligations: z.array(z.string()),
}).strict();
export const LifecycleCompletionReportSchema = z.object({
  run_id: z.string().min(1),
  run_complete: z.boolean(),
  approval_state: z.enum(["unapproved", "approved", "rejected"]),
  activation_state: z.enum(["inactive", "active", "rolled_back"]),
  requirements: z.record(z.string(), CompletionRequirementSchema),
}).strict().superRefine((report, context) => {
  const expected = [...COMPLETION_REQUIREMENTS].sort();
  if (!equal(Object.keys(report.requirements).sort(), expected)) {
    context.addIssue({ code: "custom", message: "Completion report must state every R01–R10 requirement exactly once", path: ["requirements"] });
  }
});
export type LifecycleCompletionReport = z.infer<typeof LifecycleCompletionReportSchema>;

export const CurrentLifecycleCompletionEvidenceSchema = z.object({
  schema_version: z.literal("1.0.0"),
  evidence_kind: z.literal("preseal-lifecycle-completion"),
  run_id: z.string().min(1),
  run_revision: z.string().min(1),
  source_revision_vector: SourceRevisionVectorSchema,
  accepted_roots: AcceptedRootsSchema,
  candidate_artifact_root: DigestSchema,
  approval_policy_ref: DigestSchema,
  report: LifecycleCompletionReportSchema,
}).strict();
export type CurrentLifecycleCompletionEvidence = z.infer<typeof CurrentLifecycleCompletionEvidenceSchema>;
const AcceptedBasisClosureSchema = z.object({
  atom_set_root: DigestSchema,
  atom_audits: z.record(z.string(), z.object({
    atomicity_judgment: z.enum(["accepted", "uncertain", "negative", "split_required"]),
    responsibility_rationale: z.string(),
    removal_witness: z.string(),
    within_source_independence: z.object({ is_independent: z.boolean(), redundancy_with: z.array(z.string()).optional() }).strict(),
  }).passthrough()),
  obligation_coverage: z.record(z.string(), z.object({
    obligation_ref: z.string(),
    coverage_judgment: z.enum(["covered", "uncovered", "partially_covered"]),
    covering_atom_refs: z.array(z.string()),
    disposition: z.enum(["covered_by_atom", "remainder", "unmapped"]).optional(),
  }).passthrough()),
  within_source_independence_verified: z.boolean(),
  whole_source_coverage_verified: z.boolean(),
  total_atoms: z.number().int().nonnegative(),
  total_obligations: z.number().int().nonnegative(),
}).passthrough();

export const HostPilotSubmissionSchema = z.object({
  plan: TrialPlanSchema,
  host_config: z.object({ host_id: z.string().min(1), model: z.string().min(1), provider: z.string().min(1), configuration: z.record(z.string(), z.unknown()), config_digest: DigestSchema.optional() }).strict(),
  execution: ExecutionReceiptSchema,
  protocol_evidence_ref: DigestSchema,
}).strict();
export type HostPilotSubmission = z.infer<typeof HostPilotSubmissionSchema>;

/** Recorded public protocol values; actual execution remains a separately trusted receipt. */
export const HostPilotProtocolEvidenceSchema = z.object({
  schema_version: z.literal("1.0.0"),
  candidate_artifact_root: DigestSchema,
  installed_version: NavigationVersionResponseSchema,
  discovery_paths: z.array(z.string().min(1)).min(1),
  task: NavigationTaskSchema,
  route_response: NavigationRouteDecisionSchema,
  load_bindings: BundleLoadBindingsSchema,
  load_response: NavigationLoadResponseSchema,
  continuation_request: NextStepRequestSchema,
  continuation_response: NavigationNextDecisionSchema,
}).strict();

const ClosureFileSchema = z.object({
  path: z.string().min(1), content_hash: DigestSchema, byte_length: z.number().int().nonnegative(), executable: z.boolean(),
}).strict();
const ApprovalPayloadSchema = z.object({
  schema_version: z.literal("1.0.0"), compiler_version: z.literal(GENERATION_COMPILER_VERSION), policy_version: z.literal("mandatory-live-evidence-1"),
  approval_state: z.literal("approved"), activation_state: z.literal("inactive"), run_complete: z.literal(false),
  accepted_roots: z.record(z.string(), DigestSchema),
  source_revision_vector: SourceRevisionVectorSchema,
  base_generation: z.string().min(1),
  candidate_artifact_root: DigestSchema,
  candidate_manifest_digest: DigestSchema,
  host_pilot_digest: DigestSchema,
  candidate_gate_report_ref: DigestSchema,
  completion_report_ref: DigestSchema,
  approval_policy_ref: DigestSchema,
  trusted_hosts: z.array(z.string().min(1)).min(1),
  requirements: z.array(CandidateGateOutcomeSchema).length(REQUIREMENTS.length),
  output_closure: z.array(ClosureFileSchema).min(1),
  retained_cas: z.array(DigestSchema),
}).strict();
const AcceptedRunProofSchema = z.object({
  run_id: z.string().min(1), run_revision: z.string().min(1), base_generation: z.string().min(1),
  sources: ApprovalPayloadSchema.shape.source_revision_vector,
  stage_roots: z.record(z.string(), DigestSchema),
  result_dependencies: z.record(z.string(), z.array(z.string())),
  failed_stage_evidence: z.record(z.string(), z.array(DigestSchema)),
  approval_policy_ref: DigestSchema,
  passthrough_skill_slugs: z.array(z.string().min(1)),
}).strict();
export const ApprovedGenerationSchema = ApprovalPayloadSchema.extend({ generation_id: z.string().regex(/^generation:[a-f0-9]{64}$/), generation_digest: DigestSchema }).strict();
export type ApprovedGeneration = z.infer<typeof ApprovedGenerationSchema>;
export interface SealGenerationInput {
  run_id: string;
  candidate_manifest: string;
  snapshot_root: string;
  generation_root: string;
  host_pilot: unknown;
  /** Untrusted claim, checked against the seal's deterministic readiness result when present. */
  candidate_gate_report?: CandidateGenerationGateReport;
  completion_evidence: CurrentLifecycleCompletionEvidence;
  passthrough_skill_slugs: string[];
}

function fail(code: string, message: string): never {
  throw Object.assign(new Error(`${code}: ${message}`), { code });
}
function equal(left: unknown, right: unknown): boolean {
  return canonicalSerialize(left, false) === canonicalSerialize(right, false);
}
function safePath(root: string, path: string): string {
  if (path.includes("\\") || path.split("/").some((part) => !part || part === "." || part === "..") || isAbsolute(path)) fail("INVALID_GENERATION_PATH", path);
  const target = resolve(root, path);
  const rel = relative(root, target);
  if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) fail("INVALID_GENERATION_PATH", path);
  return target;
}
async function filesIn(root: string, prefix = ""): Promise<string[]> {
  const entries = await readdir(join(root, prefix), { withFileTypes: true });
  const result: string[] = [];
  for (const entry of entries) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isSymbolicLink()) fail("GENERATION_SYMLINK_REJECTED", path);
    if (entry.isDirectory()) result.push(...await filesIn(root, path));
    else if (entry.isFile()) result.push(path);
    else fail("INVALID_GENERATION_FILE", path);
  }
  return result.sort();
}
async function readRegularFile(root: string, path: string): Promise<{ bytes: Buffer; executable: boolean }> {
  let current = root;
  for (const part of path.split("/")) {
    current = safePath(root, relative(root, join(current, part)).split(sep).join("/"));
    if ((await lstat(current)).isSymbolicLink()) fail("GENERATION_SYMLINK_REJECTED", path);
  }
  const target = safePath(root, path);
  const info = await lstat(target);
  if (!info.isFile()) fail("INVALID_GENERATION_FILE", path);
  return { bytes: await readFile(target), executable: (info.mode & 0o111) !== 0 };
}
async function storeValueFromGeneration(root: string, ref: string): Promise<unknown> {
  if (!isDigest(ref)) fail("INVALID_GENERATION_CAS_REF", ref);
  let bytes: Buffer;
  try {
    bytes = (await readRegularFile(root, `cas/${ref}`)).bytes;
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") fail("MISSING_GENERATION_CAS", ref);
    throw error;
  }
  try { return JSON.parse(bytes.toString("utf8")); }
  catch { fail("INVALID_GENERATION_CAS", ref); }
}
function digestStrings(value: unknown): string[] {
  const result: string[] = [];
  const stack: unknown[] = [value];
  while (stack.length > 0) {
    const current = stack.pop();
    if (typeof current === "string") {
      if (isDigest(current)) result.push(current);
    } else if (Array.isArray(current)) {
      for (let index = current.length - 1; index >= 0; index -= 1) stack.push(current[index]);
    } else if (current && typeof current === "object") {
      for (const item of Object.values(current)) stack.push(item);
    }
  }
  return result;
}

const REQUIRED_CAS_FIELDS = new Set(["command_trace_ref", "checker_output_ref", "protocol_evidence_ref", "evaluation_inputs_ref", "accepted_submission_ref", "plan_request_ref", "source_fidelity_ref", "candidate_set_ref", "plan_set_ref", "receipt_set_ref", "selection_ref", "request_ref", "approval_policy_ref"]);
const REQUIRED_CAS_COLLECTIONS = new Set(["output_artifact_hashes", "trial_artifact_refs", "verdict_refs", "accepted_roots", "dependency_roots", "evidence_refs"]);
const REQUIRED_CAS_MAPS = new Set(["input_roots", "accepted_roots", "dependency_roots", "result_dependencies", "artifact_refs"]);
function walkValues(value: unknown, visit: (value: unknown) => void): void {
  const stack: unknown[] = [value];
  while (stack.length > 0) {
    const current = stack.pop();
    visit(current);
    if (Array.isArray(current)) {
      for (let index = current.length - 1; index >= 0; index -= 1) stack.push(current[index]);
    } else if (current && typeof current === "object") {
      const values = Object.values(current);
      for (let index = values.length - 1; index >= 0; index -= 1) stack.push(values[index]);
    }
  }
}

export function typedCasRefs(value: unknown, key = ""): string[] {
  const result: string[] = [];
  const stack: Array<{ value: unknown; key: string }> = [{ value, key }];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (typeof current.value === "string") {
      if (isDigest(current.value) && current.key !== "receipt_ref" && /(?:^|_)(?:ref|refs)$/.test(current.key)) result.push(current.value);
      continue;
    }
    if (Array.isArray(current.value)) {
      for (let index = current.value.length - 1; index >= 0; index -= 1) stack.push({ value: current.value[index], key: current.key });
      continue;
    }
    if (current.value && typeof current.value === "object") {
      const entries = REQUIRED_CAS_MAPS.has(current.key)
        ? Object.values(current.value).map((item) => ["ref", item] as const)
        : Object.entries(current.value);
      for (let index = entries.length - 1; index >= 0; index -= 1) {
        const [name, item] = entries[index]!;
        stack.push({ value: item, key: name });
      }
    }
  }
  return result;
}

function expectedNavigationDependencies(
  acceptedRoots: Readonly<Record<string, string>>,
  dependencyRoots: Readonly<Record<string, string>>,
  manifest: z.infer<typeof AcceptedNavigationGenerationManifestSchema>,
): string[] {
  return [...new Set([
    ...Object.values(acceptedRoots),
    ...navigationSemanticDependencyRefs(dependencyRoots),
    ...manifest.asset_manifest_dependencies,
    `renderer:navigation:${manifest.renderer_version}`,
    `navigation-output:${manifest.artifact_set_root}`,
    `profile:overlay:${computeCanonicalDigest(manifest.overlay, "ariadne.navigation.overlay")}`,
  ])].sort();
}

async function validateSourceSnapshots(
  root: string,
  sources: RunStatus["sources"],
  expectedInventories?: RunStatus["inventories"],
): Promise<{ inventories: RunStatus["inventories"]; symlink_closure: z.infer<typeof SourceSymlinkClosureSchema> }> {
  const inventories: RunStatus["inventories"] = {};
  const symlinks: z.infer<typeof SourceSymlinkRecordSchema>[] = [];
  for (const source of sources) {
    const snapshotDir = join(root, "snapshots", source.framework_id, source.commit_sha);
    const manifestBytes = await readFile(join(snapshotDir, "snapshot-manifest.json"));
    const manifest = SnapshotManifestSchema.parse(JSON.parse(manifestBytes.toString("utf8")));
    if (manifest.framework_id !== source.framework_id || manifest.framework_slug !== source.framework_slug || manifest.commit_sha !== source.commit_sha || manifest.tree_hash !== source.tree_hash) fail("FOREIGN_SOURCE_SNAPSHOT", source.framework_id);
    const archivePath = join(snapshotDir, "source.tar");
    const archiveFiles = await readSnapshotArchiveFiles(archivePath, manifest);
    const expectedArchiveFiles = manifest.files.map((file) => file.path).sort();
    if (!equal([...archiveFiles.keys()].sort(), expectedArchiveFiles)) fail("SOURCE_ARCHIVE_MEMBERSHIP_MISMATCH", source.framework_id);
    for (const file of manifest.files) {
      const bytes = archiveFiles.get(file.path);
      if (!bytes || bytes.byteLength !== file.byte_size || computeRawDigest(bytes) !== file.sha256) fail("SOURCE_ARCHIVE_CONTENT_MISMATCH", `${source.framework_id}:${file.path}`);
      if (file.git_mode === "120000") {
        symlinks.push({
          framework_id: source.framework_id,
          commit_sha: source.commit_sha,
          path: file.path,
          git_mode: file.git_mode,
          target_byte_length: bytes.byteLength,
          target_sha256: computeRawDigest(bytes),
          target_bytes_base64: bytes.toString("base64"),
        });
      }
    }
    const actual = await buildSourceInventory(source, root);
    if (!equal(actual.revision, source) || (expectedInventories && !equal(actual.inventory, expectedInventories[source.framework_id]))) fail("STALE_SOURCE_SNAPSHOT", source.framework_id);
    inventories[source.framework_id] = actual.inventory;
  }
  return {
    inventories,
    symlink_closure: SourceSymlinkClosureSchema.parse({
      schema_version: "1.0.0",
      links: symlinks.sort((left, right) => compareText(sourceSymlinkIdentity(left), sourceSymlinkIdentity(right))),
    }),
  };
}

async function validateAcceptedRootClosure(status: RunStatus, store: AnalysisArtifactStore): Promise<Record<string, string>> {
  const acceptedRoots = Object.fromEntries(Object.entries(status.stage_roots).filter(([key]) => !/^S1[12](?:_|$)/.test(key)));
  for (const key of REQUIRED_ACCEPTED_ROOT_KEYS) {
    if (!DigestSchema.safeParse(acceptedRoots[key]).success) fail("INCOMPLETE_ACCEPTED_STAGE_CLOSURE", `Missing current accepted root ${key}`);
  }
  for (const [key, ref] of Object.entries(acceptedRoots)) {
    if (!DigestSchema.safeParse(ref).success) fail("INVALID_ACCEPTED_STAGE_ROOT", key);
    const bytes = await store.getArtifact(ref);
    if (!bytes) fail("MISSING_GENERATION_CAS", `${key}:${ref}`);
    const domain = ROOT_DOMAINS[key];
    if (domain) {
      let value: unknown;
      try { value = JSON.parse(bytes.toString("utf8")); }
      catch { fail("INVALID_ACCEPTED_STAGE_CAS", `${key}:${ref}`); }
      if (computeCanonicalDigest(value, domain) !== ref) fail("INVALID_ACCEPTED_STAGE_CAS", `${key}:${ref}`);
    }
  }
  const rootRefs = new Set(Object.values(acceptedRoots));
  const graph = new Map<string, string[]>();
  const nonCanonicalDependencies: string[] = [];
  for (const ref of rootRefs) {
    const dependencyRecords = status.result_dependencies;
    if (!dependencyRecords || !Object.hasOwn(dependencyRecords, ref) || !Array.isArray(dependencyRecords[ref])) {
      fail("MISSING_ACCEPTED_DEPENDENCY_RECORD", `Accepted root ${ref} has no complete dependency record`);
    }
    const dependencies = dependencyRecords[ref];
    if (dependencies.includes(ref)) fail("CYCLIC_ACCEPTED_STAGE_IDENTITY", ref);
    if (!equal(dependencies, [...new Set(dependencies)].sort())) {
      nonCanonicalDependencies.push(ref);
    }
    graph.set(ref, dependencies.filter((dependency) => rootRefs.has(dependency)));
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (ref: string): void => {
    if (visiting.has(ref)) fail("CYCLIC_ACCEPTED_STAGE_IDENTITY", ref);
    if (visited.has(ref)) return;
    visiting.add(ref);
    for (const dependency of graph.get(ref) ?? []) visit(dependency);
    visiting.delete(ref);
    visited.add(ref);
  };
  for (const ref of graph.keys()) visit(ref);
  if (nonCanonicalDependencies.length > 0) {
    fail("INVALID_ACCEPTED_DEPENDENCY_RECORD", `Accepted root ${nonCanonicalDependencies[0]} dependencies are not a canonical complete set`);
  }
  return acceptedRoots;
}

function assertCurrentEvidenceBinding(
  status: RunStatus,
  acceptedRoots: Readonly<Record<string, string>>,
  completionEvidence: CurrentLifecycleCompletionEvidence,
  pilotCandidateArtifactRoot: string,
): void {
  if (completionEvidence.run_id !== status.run_id || completionEvidence.run_revision !== status.run_revision ||
    !equal(completionEvidence.source_revision_vector, status.sources) || !equal(completionEvidence.accepted_roots, acceptedRoots)) {
    fail("STALE_GENERATION_EVIDENCE", "Lifecycle completion is not bound to this run revision, source vector, and exact accepted roots");
  }
  if (completionEvidence.candidate_artifact_root !== pilotCandidateArtifactRoot ||
    completionEvidence.approval_policy_ref !== status.stage_roots.S11_policy) {
    fail("STALE_COMPLETION_EVIDENCE", "Lifecycle completion evidence is not bound to the exact host-pilot candidate and current S11 policy");
  }
  if (completionEvidence.report.run_id !== status.run_id || completionEvidence.report.run_complete ||
    completionEvidence.report.approval_state !== "unapproved" || completionEvidence.report.activation_state !== "inactive") {
    fail("INVALID_PRESEAL_COMPLETION_REPORT", "S11 requires a current unapproved, inactive, incomplete lifecycle report");
  }
  for (const id of REQUIREMENTS.slice(0, 8)) {
    const requirement = completionEvidence.report.requirements[id];
    if (!requirement?.satisfied || requirement.missing_obligations.length > 0) {
      fail("INCOMPLETE_PRESEAL_COMPLETION_REPORT", `${id} is not complete in the current lifecycle report`);
    }
  }
  if (completionEvidence.report.requirements.R09.satisfied || completionEvidence.report.requirements.R10.satisfied) {
    fail("INVALID_PRESEAL_COMPLETION_REPORT", "S11 cannot claim active R09 or overall R10 completion before activation");
  }
}

type CandidateReadinessBinding = Pick<CandidateGenerationGateReport,
  "run_id" | "run_revision" | "source_revision_vector" | "accepted_roots" | "candidate_artifact_root" | "approval_policy_ref">;

interface CandidateReadinessArtifacts {
  report: CandidateGenerationGateReport;
  receipts: Array<{ ref: string; receipt: CandidateGateOutcomeReceipt }>;
}

/**
 * Candidate readiness is a deterministic seal result derived from accepted roots
 * and the validated host pilot. Caller-authored evaluator labels are never authority.
 */
function buildCandidateReadinessArtifacts(
  binding: CandidateReadinessBinding,
  pilotRef: string,
): CandidateReadinessArtifacts {
  const receipts: CandidateReadinessArtifacts["receipts"] = [];
  const outcomes = REQUIREMENTS.map((id) => {
    const state = id === "R09" ? "ready_to_activate" : "satisfied";
    const requiredRoots = REQUIRED_GATE_EVIDENCE_ROOTS[id].map((key) => binding.accepted_roots[key]);
    if (requiredRoots.some((ref) => !ref || !DigestSchema.safeParse(ref).success)) {
      fail("INCOMPLETE_ACCEPTED_STAGE_CLOSURE", `${id} is missing one of its required accepted evidence roots`);
    }
    const evidenceRefs = [...new Set([
      ...requiredRoots.filter((ref): ref is string => ref !== undefined),
      ...(id === "R08" || id === "R09" ? [pilotRef] : []),
    ])].sort();
    const receipt = CandidateGateOutcomeReceiptSchema.parse({
      schema_version: "1.0.0",
      receipt_kind: "candidate-gate-outcome",
      evaluator: CANDIDATE_READINESS_EVALUATOR,
      evaluator_version: CANDIDATE_READINESS_EVALUATOR_VERSION,
      receipt_id: `s11:${binding.run_id}:${binding.run_revision}:${id}`,
      requirement_id: id,
      state,
      ...binding,
      evidence_refs: evidenceRefs,
    });
    const ref = computeCanonicalDigest(receipt, "ariadne.generation.candidate-gate-outcome");
    receipts.push({ ref, receipt });
    return { id, state, receipt_refs: [ref] };
  });
  const report = CandidateGenerationGateReportSchema.parse({
    schema_version: "1.0.0",
    report_kind: "candidate-readiness-gate",
    ...binding,
    evaluator: CANDIDATE_READINESS_EVALUATOR,
    evaluator_version: CANDIDATE_READINESS_EVALUATOR_VERSION,
    outcomes,
  });
  return { report, receipts };
}

async function assertCandidateGatePassed(
  gateReport: CandidateGenerationGateReport,
  binding: Pick<CandidateGenerationGateReport, "run_id" | "run_revision" | "source_revision_vector" | "accepted_roots" | "candidate_artifact_root" | "approval_policy_ref">,
  pilotRef: string,
  cas: ReadonlyMap<string, Buffer>,
  trustedEvidenceRefs: ReadonlySet<string>,
  evidenceRefs: string[],
): Promise<void> {
  const outcomeById = new Map(gateReport.outcomes.map((outcome) => [outcome.id, outcome]));
  if (!equal({
    run_id: gateReport.run_id,
    run_revision: gateReport.run_revision,
    source_revision_vector: gateReport.source_revision_vector,
    accepted_roots: gateReport.accepted_roots,
    candidate_artifact_root: gateReport.candidate_artifact_root,
    approval_policy_ref: gateReport.approval_policy_ref,
  }, binding)) {
    failWithEvidence("STALE_GENERATION_GATE_REPORT", "Candidate gate binding differs from the sealed candidate inputs", evidenceRefs);
  }
  const expectedArtifacts = buildCandidateReadinessArtifacts(binding, pilotRef);
  if (!equal(gateReport, expectedArtifacts.report)) {
    failWithEvidence("FOREIGN_GENERATION_GATE_REPORT", "Candidate gate is not the deterministic readiness result for this exact accepted closure", evidenceRefs);
  }
  const expectedReceipts = new Map(expectedArtifacts.receipts.map(({ ref, receipt }) => [ref, receipt]));
  for (const id of REQUIREMENTS) {
    const outcome = outcomeById.get(id);
    if (!outcome) failWithEvidence("INCOMPLETE_GENERATION_GATE", `Candidate gate omitted ${id}`, evidenceRefs);
    const expectedState = id === "R09" ? "ready_to_activate" : "satisfied";
    if (outcome.state !== expectedState || outcome.receipt_refs.length === 0) {
      failWithEvidence("UNSATISFIED_GENERATION_GATE", `${id} must be ${expectedState} with current receipts`, evidenceRefs);
    }
    const requiredEvidenceRefs = REQUIRED_GATE_EVIDENCE_ROOTS[id].map((key) => binding.accepted_roots[key]);
    if (requiredEvidenceRefs.some((ref) => ref === undefined)) {
      failWithEvidence("INCOMPLETE_ACCEPTED_STAGE_CLOSURE", `${id} is missing one of its required accepted evidence roots`, evidenceRefs);
    }
    const requiredReceipts = [...requiredEvidenceRefs.filter((ref): ref is string => ref !== undefined)];
    if (id === "R08" || id === "R09") requiredReceipts.push(pilotRef);
    for (const receiptRef of outcome.receipt_refs) {
      const bytes = cas.get(receiptRef);
      if (!bytes) failWithEvidence("MISSING_GENERATION_GATE_RECEIPT", `${id} receipt ${receiptRef} is outside retained CAS`, evidenceRefs);
      let value: unknown;
      try { value = JSON.parse(bytes.toString("utf8")); }
      catch { failWithEvidence("INVALID_GENERATION_GATE_RECEIPT", `${id} receipt ${receiptRef} is not JSON`, evidenceRefs); }
      const parsed = CandidateGateOutcomeReceiptSchema.safeParse(value);
      if (!parsed.success) failWithEvidence("INVALID_GENERATION_GATE_RECEIPT", `${id} receipt ${receiptRef} has an invalid seal-readiness outcome schema`, evidenceRefs);
      const receipt = parsed.data;
      const expectedReceipt = expectedReceipts.get(receiptRef);
      if (!expectedReceipt || !equal(receipt, expectedReceipt) ||
        computeCanonicalDigest(receipt, "ariadne.generation.candidate-gate-outcome") !== receiptRef ||
        receipt.requirement_id !== id || receipt.state !== expectedState ||
        receipt.run_id !== binding.run_id || receipt.run_revision !== binding.run_revision ||
        !equal(receipt.source_revision_vector, binding.source_revision_vector) || !equal(receipt.accepted_roots, binding.accepted_roots) ||
        receipt.candidate_artifact_root !== binding.candidate_artifact_root || receipt.approval_policy_ref !== binding.approval_policy_ref ||
        receipt.evaluator_version !== gateReport.evaluator_version) {
        failWithEvidence("FOREIGN_GENERATION_GATE_RECEIPT", `${id} receipt ${receiptRef} does not bind this exact gate and candidate`, evidenceRefs);
      }
      if (requiredReceipts.some((ref) => !receipt.evidence_refs.includes(ref))) {
        failWithEvidence("INCOMPLETE_GENERATION_GATE_RECEIPT", `${id} receipt ${receiptRef} omits required current roots`, evidenceRefs);
      }
for (const ref of receipt.evidence_refs) {
if (!cas.has(ref)) {
failWithEvidence("UNRETAINED_GENERATION_GATE_EVIDENCE", `${id} receipt ${receiptRef} cites evidence outside retained CAS`, evidenceRefs);
}
if (!trustedEvidenceRefs.has(ref)) {
failWithEvidence("UNVERIFIED_GENERATION_GATE_EVIDENCE", `${id} receipt ${receiptRef} cites evidence outside the validated current closure`, evidenceRefs);
}
      }
    }
  }
}

function failWithEvidence(code: string, message: string, evidenceRefs: string[]): never {
  throw Object.assign(new Error(`${code}: ${message}`), { code, evidence_refs: evidenceRefs });
}

export function mandatoryCasRefs(value: unknown, key = ""): string[] {
  const result: string[] = [];
  const stack: Array<{ value: unknown; key: string }> = [{ value, key }];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (typeof current.value === "string") {
      if (REQUIRED_CAS_FIELDS.has(current.key) && isDigest(current.value)) result.push(current.value);
      continue;
    }
    if (Array.isArray(current.value)) {
      const nested: Array<{ value: unknown; key: string }> = [];
      for (const item of current.value) {
        if (REQUIRED_CAS_COLLECTIONS.has(current.key) && typeof item === "string" && isDigest(item)) result.push(item);
        else nested.push({ value: item, key: current.key });
      }
      for (let index = nested.length - 1; index >= 0; index -= 1) stack.push(nested[index]!);
      continue;
    }
    if (current.value && typeof current.value === "object") {
      const nested: Array<{ value: unknown; key: string }> = [];
      for (const [name, item] of Object.entries(current.value)) {
        if (REQUIRED_CAS_COLLECTIONS.has(current.key) && typeof item === "string" && isDigest(item)) result.push(item);
        else nested.push({ value: item, key: name });
      }
      for (let index = nested.length - 1; index >= 0; index -= 1) stack.push(nested[index]!);
    }
  }
  return result;
}

function normalizedFailedStageEvidence(status: RunStatus): Record<string, string[]> {
  return Object.fromEntries(Object.entries(status.failed_stage_evidence ?? {}).sort(([left], [right]) => compareText(left, right)).map(([stage, refs]) => {
    for (const ref of refs) {
      if (!isDigest(ref)) fail("INVALID_FAILED_STAGE_EVIDENCE_REF", `${stage}:${ref}`);
    }
    return [stage, [...new Set(refs)].sort(compareText)];
  }));
}

async function collectCas(status: RunStatus, store: AnalysisArtifactStore, additional: string[]): Promise<Map<string, Buffer>> {
  const roots = Object.entries(status.stage_roots).filter(([key]) => !/^S1[12](?:_|$)/.test(key)).map(([, ref]) => ref);
  const acceptedDependencyRefs = roots.flatMap((root) => (status.result_dependencies?.[root] ?? []).filter((ref) => isDigest(ref)));
  const failedStageEvidenceRefs = Object.entries(status.failed_stage_evidence ?? {}).flatMap(([stage, refs]) => refs.map((ref) => {
    if (!isDigest(ref)) fail("INVALID_FAILED_STAGE_EVIDENCE_REF", `${stage}:${ref}`);
    return ref;
  }));
  const mandatory = new Set([...roots, ...acceptedDependencyRefs, ...failedStageEvidenceRefs, ...additional]);
  const pending = [...mandatory];
  const queued = new Set<string>(mandatory);
  const result = new Map<string, Buffer>();
  while (pending.length > 0) {
    const ref = pending.pop()!;
    const bytes = await store.getArtifact(ref);
    if (!bytes) { if (mandatory.has(ref)) fail("MISSING_GENERATION_CAS", ref); continue; }
    result.set(ref, bytes);
    try {
      const value: unknown = JSON.parse(bytes.toString("utf8"));
      const required = [...new Set([...mandatoryCasRefs(value), ...typedCasRefs(value)])];
      for (const dependency of required) mandatory.add(dependency);
      for (const dependency of required) {
        const dependencyBytes = await store.getArtifact(dependency);
        if (!dependencyBytes) fail("MISSING_TYPED_GENERATION_CAS", dependency);
      }
      for (const dependency of required) {
        if (!queued.has(dependency)) {
          queued.add(dependency);
          pending.push(dependency);
        }
      }
      for (const digest of digestStrings(value)) {
        if (!queued.has(digest)) {
          queued.add(digest);
          pending.push(digest);
        }
      }
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
  }
  return result;
}

async function validateArtifactMembership(status: RunStatus, store: AnalysisArtifactStore): Promise<Map<string, { bytes: Buffer; executable: boolean }>> {
  const bundleSet = BundleArtifactSetSchema.parse(await store.getJson(status.stage_roots.S05_bundles!));
  const realizations = SourceRealizationArtifactSetSchema.parse(await store.getJson(status.stage_roots.S05_realizations!));
  const sourceIR = AcceptedThreadNavigationInputSchema.shape.source_ir.parse(await store.getJson(status.stage_roots.S01!));
  const core = AcceptedThreadNavigationInputSchema.shape.accepted_core.parse(await store.getJson(status.stage_roots.S03!));
  const accepted = AcceptedThreadNavigationInputSchema.shape.accepted_composition.parse(await store.getJson(status.stage_roots.S04!));
  const sourceIds = status.sources.map((source) => source.framework_id).sort();
  if (sourceIds.length === 0 || new Set(sourceIds).size !== sourceIds.length || !equal(sourceIds, Object.keys(status.inventories).sort())) fail("INCOMPLETE_SOURCE_INVENTORY", "Every pinned source must have exactly one inventory");
  const expectedSkillsBySource = Object.fromEntries(status.sources.map((source) => {
    const inventory = status.inventories[source.framework_id];
    if (!inventory || inventory.framework_id !== source.framework_id || inventory.commit_sha !== source.commit_sha || inventory.skills_count !== inventory.skills.length || inventory.commands_count !== inventory.commands.length || inventory.total_files !== inventory.files.length || new Set(inventory.files.map((file) => file.path)).size !== inventory.files.length) fail("INCOMPLETE_SOURCE_INVENTORY", source.framework_id);
    return [source.framework_id, inventory.skills.map((skill) => skill.skill_id).sort()] as const;
  }));
  const expectedSkills = Object.values(expectedSkillsBySource).flat().sort();
  if (expectedSkills.length === 0 || new Set(expectedSkills).size !== expectedSkills.length || Object.keys(sourceIR.atoms).length === 0 || Object.keys(sourceIR.obligations).length === 0 || !equal(expectedSkills, Object.keys(realizations.realizations).sort()) || !equal(expectedSkills, Object.keys(sourceIR.skills).sort()) || !equal(expectedSkills, Object.keys(realizations.provenance).sort()) || !equal(sourceIds, Object.keys(realizations.source_memberships).sort()) || sourceIds.some((frameworkId) => !equal(expectedSkillsBySource[frameworkId], realizations.source_memberships[frameworkId]))) fail("INCOMPLETE_SOURCE_REALIZATIONS", "Every inventoried source skill needs accepted atomization plus exactly one realization, membership and provenance record");
  const acceptedAtoms = Object.keys(sourceIR.atoms).sort();
  if (!equal(acceptedAtoms, Object.keys(core.atom_dispositions).sort()) || acceptedAtoms.some((ref) => !sourceIR.atoms[ref])) fail("INCOMPLETE_ACCEPTED_CORE", "Every accepted source definition must have exactly one disposition");
const sourceBoundSpans = new Map<string, SourceSpan[]>();
for (const verdict of Object.values(sourceIR.source_unit_verdicts ?? {})) {
for (const boundRef of verdict.source_bound_refs ?? []) {
const key = `${boundRef.kind}:${boundRef.ref}`;
sourceBoundSpans.set(key, [...(sourceBoundSpans.get(key) ?? []), ...boundRef.spans]);
}
}
  const atomMemberships: string[] = [];
  const obligationMemberships: string[] = [];
  for (const [skillId, verdict] of Object.entries(sourceIR.skills)) {
    const source = status.sources.find((candidate) => status.inventories[candidate.framework_id]?.skills.some((skill) => skill.skill_id === skillId));
    const sourceSkill = source && status.inventories[source.framework_id]!.skills.find((skill) => skill.skill_id === skillId);
    if (!source || !sourceSkill || verdict.skill_id !== skillId || verdict.atoms.length === 0) fail("INVALID_SOURCE_ATOMIZATION", skillId);
    for (const atom of verdict.atoms) {
      const canonicalAtom = sourceIR.atoms[atom.ref];
      if (!canonicalAtom || !sameCanonicalDefinitionWithWitnessSpans(atom, canonicalAtom, sourceBoundSpans.get(`atom:${atom.ref}`) ?? []) || atom.spans.length === 0 || atom.spans.some((span) => !status.inventories[source.framework_id]!.files.some((file) => file.path === span.path && file.sha256 === span.file_hash))) fail("UNBOUND_SOURCE_DEFINITION", atom.ref);
      atomMemberships.push(atom.ref);
    }
    for (const obligation of verdict.obligations) {
      const canonicalObligation = sourceIR.obligations[obligation.ref];
      if (!canonicalObligation || !sameCanonicalDefinitionWithWitnessSpans(obligation, canonicalObligation, sourceBoundSpans.get(`obligation:${obligation.ref}`) ?? []) || obligation.skill_membership !== skillId || obligation.spans.length === 0 || obligation.spans.some((span) => !status.inventories[source.framework_id]!.files.some((file) => file.path === span.path && file.sha256 === span.file_hash))) fail("UNBOUND_SOURCE_OBLIGATION", obligation.ref);
      obligationMemberships.push(obligation.ref);
    }
  }
  for (const [unitRef, verdict] of Object.entries(sourceIR.source_unit_verdicts ?? {})) {
    const source = status.sources.find((candidate) => unitRef.startsWith(`source_unit:${candidate.framework_id}:`));
    const filePath = source && unitRef.slice(`source_unit:${source.framework_id}:`.length);
    const sourceFile = source && status.inventories[source.framework_id]?.files.find((file) => file.path === filePath);
    if (!source || !sourceFile || verdict.source_unit_ref !== unitRef) fail("INVALID_SOURCE_UNIT_VERDICT", unitRef);
    for (const atom of verdict.atoms ?? []) {
      const canonicalAtom = sourceIR.atoms[atom.ref];
      if (!canonicalAtom || !sameCanonicalDefinitionWithWitnessSpans(atom, canonicalAtom, sourceBoundSpans.get(`atom:${atom.ref}`) ?? []) || atom.spans.length === 0 || atom.spans.some((span) => !status.inventories[source.framework_id]!.files.some((file) => file.path === span.path && file.sha256 === span.file_hash))) fail("UNBOUND_SOURCE_DEFINITION", atom.ref);
      atomMemberships.push(atom.ref);
    }
    for (const obligation of verdict.obligations ?? []) {
      const canonicalObligation = sourceIR.obligations[obligation.ref];
      if (!canonicalObligation || !sameCanonicalDefinitionWithWitnessSpans(obligation, canonicalObligation, sourceBoundSpans.get(`obligation:${obligation.ref}`) ?? []) || obligation.spans.length === 0 || obligation.spans.some((span) => !status.inventories[source.framework_id]!.files.some((file) => file.path === span.path && file.sha256 === span.file_hash))) fail("UNBOUND_SOURCE_OBLIGATION", obligation.ref);
      obligationMemberships.push(obligation.ref);
    }
  }
  if (!equal(acceptedAtoms, atomMemberships.sort()) || new Set(atomMemberships).size !== atomMemberships.length || !equal(Object.keys(sourceIR.obligations).sort(), obligationMemberships.sort()) || new Set(obligationMemberships).size !== obligationMemberships.length) fail("INCOMPLETE_SOURCE_MEMBERSHIP", "Every source definition and obligation must belong to exactly one inventoried source skill or source unit");
  const acceptedBasis = AcceptedBasisClosureSchema.parse(await store.getJson(status.stage_roots.S02!));
  const obligationRefs = Object.keys(sourceIR.obligations).sort();
  if (acceptedBasis.atom_set_root !== computeCanonicalDigest(sourceIR.atoms, "ariadne.basis.atom_set") || acceptedBasis.total_atoms !== acceptedAtoms.length || acceptedBasis.total_obligations !== obligationRefs.length || !acceptedBasis.within_source_independence_verified || !acceptedBasis.whole_source_coverage_verified || !equal(acceptedAtoms, Object.keys(acceptedBasis.atom_audits).sort()) || !equal(obligationRefs, Object.keys(acceptedBasis.obligation_coverage).sort()) || Object.values(acceptedBasis.atom_audits).some((audit) => audit.atomicity_judgment !== "accepted" || !audit.within_source_independence.is_independent || audit.responsibility_rationale.trim().length === 0 || audit.removal_witness.trim().length === 0) || Object.values(acceptedBasis.obligation_coverage).some((coverage) => coverage.coverage_judgment !== "covered" || coverage.covering_atom_refs.length === 0 || coverage.covering_atom_refs.some((ref) => !sourceIR.atoms[ref]))) fail("INCOMPLETE_ACCEPTED_BASIS", "S02 must accept every definition and cover every source obligation with a referenced atom");
  if (!equal(Object.keys(accepted.plan.bundle_specs).sort(), Object.keys(bundleSet.bundles).sort())) fail("INCOMPLETE_BUNDLE_MEMBERSHIP", "Compiled bundles must exactly match the accepted composition plan");
  const material = new Map<string, { bytes: Buffer; executable: boolean }>();
  const addMaterial = (path: string, file: { bytes: Buffer; executable: boolean }): void => {
    safePath("/generation-closure", path);
    if (material.has(path)) fail("DUPLICATE_GENERATION_OUTPUT", path);
    material.set(path, file);
  };
  const memberships = new Map(bundleSet.output_memberships.map((member) => [member.bundle_ref, member]));
  if (memberships.size !== bundleSet.output_memberships.length || !equal([...memberships.keys()].sort(), Object.keys(bundleSet.bundles).sort()) || !equal(Object.keys(bundleSet.load_identities).sort(), Object.keys(bundleSet.bundles).sort())) fail("INCOMPLETE_BUNDLE_MEMBERSHIP", "Bundle index, load identities and outputs must match exactly");
  for (const [ref, bundle] of Object.entries(bundleSet.bundles)) {
    const { content_hash, byte_length, ...body } = bundle;
    const bytes = Buffer.from(canonicalSerialize(body));
    const member = memberships.get(ref)!;
    if (bundleSet.generator_version !== COMPILER_VERSION || computeCanonicalDigest(body, "ariadne.compiled.bundle", COMPILER_VERSION) !== content_hash || bytes.byteLength !== byte_length || member.content_hash !== content_hash || member.byte_length !== byte_length || bundleSet.load_identities[ref] !== content_hash) fail("INVALID_COMPILED_BUNDLE", ref);
    for (const suffix of ["contract_schema", "dependencies", "assets"]) { const receipt = bundleSet.structural_checks[`struct:${ref}:${suffix}`]; if (!receipt || !receipt.passed || receipt.target_ref !== ref || receipt.category !== "structural") fail("MISSING_STRUCTURAL_RECEIPT", `${ref}:${suffix}`); }
    if (bundle.transitive_dependencies.some((dependency) => !bundleSet.bundles[dependency])) fail("UNRESOLVED_BUNDLE_DEPENDENCY", ref);
    addMaterial(`artifacts/${member.path}`, { bytes, executable: false });
    for (const asset of bundle.localized_assets) {
      const assetBytes = asset.content_base64 === undefined ? Buffer.from(asset.content ?? "", "utf8") : Buffer.from(asset.content_base64, "base64");
      if ((asset.content_base64 !== undefined && assetBytes.toString("base64") !== asset.content_base64) || computeRawDigest(assetBytes) !== asset.content_digest || assetBytes.byteLength !== asset.byte_length) fail("INVALID_COMPILED_ASSET", `${ref}:${asset.asset_ref}`);
      addMaterial(`assets/${encodeURIComponent(ref)}/${asset.relative_path}`, { bytes: assetBytes, executable: asset.git_mode === "100755" });
    }
  }
  const realizationMembers = new Map(realizations.output_memberships.map((member) => [member.source_skill_id, member]));
  if (realizationMembers.size !== realizations.output_memberships.length || !equal([...realizationMembers.keys()].sort(), expectedSkills)) fail("INCOMPLETE_REALIZATION_OUTPUTS", "Source facade index and output membership differ");
  for (const [skillId, realization] of Object.entries(realizations.realizations)) {
    const source = status.sources.find((candidate) => candidate.framework_id === realization.framework_id);
    const inventorySkill = source && status.inventories[source.framework_id]?.skills.find((candidate) => candidate.skill_id === skillId);
    const provenance = realizations.provenance[skillId]!;
    const { content_hash, byte_length, ...body } = realization;
    const bytes = Buffer.from(canonicalSerialize(body));
    const obligations = Object.values(sourceIR.obligations).filter((obligation) => obligation.skill_membership === skillId).map((obligation) => obligation.ref).sort();
    const member = realizationMembers.get(skillId)!;
    if (!source || !inventorySkill || source.framework_slug !== realization.framework_slug || realization.source_skill_id !== skillId || realization.skill_name !== inventorySkill.name || provenance.source_commit !== source.commit_sha || provenance.source_skill_id !== skillId || realization.bundle_refs.length === 0 || realization.bundle_refs.some((ref) => !bundleSet.bundles[ref]) || !equal(provenance.bundle_refs, realization.bundle_refs) || !realizations.source_memberships[realization.framework_id]?.includes(skillId) || !equal([...provenance.covered_obligations].sort(), obligations) || !equal([...realization.covered_obligations].sort(), obligations) || realizations.generator_version !== REALIZATION_GENERATOR_VERSION || computeCanonicalDigest(body, "ariadne.source.realization", REALIZATION_GENERATOR_VERSION) !== content_hash || bytes.byteLength !== byte_length || member.content_hash !== content_hash || member.byte_length !== byte_length || member.path !== realization.facade_relative_path) fail("INVALID_SOURCE_REALIZATION", skillId);
    addMaterial(`realizations/${realization.facade_relative_path}`, { bytes: Buffer.from(realization.facade_content), executable: false });
    addMaterial(`realization-records/${encodeURIComponent(skillId)}.json`, { bytes: Buffer.from(canonicalSerialize(realization)), executable: false });
  }
  const commands = buildCommandClosures(accepted.plan, bundleSet, realizations);
  const mappings = [] as Array<Record<string, unknown>>;
  for (const source of status.sources) for (const command of status.inventories[source.framework_id]!.commands) {
    const resolved = commands.resolveCommand(`${source.framework_slug}:${command.name}`);
    if (resolved.framework_id !== source.framework_id || !realizations.realizations[resolved.target_skill_id] || resolved.target_bundle_ref !== realizations.realizations[resolved.target_skill_id]!.bundle_refs[0]) fail("UNRESOLVED_SOURCE_COMMAND", `${source.framework_id}:${command.name}`);
    mappings.push({
      source_framework_id: source.framework_id,
      source_commit: source.commit_sha,
      source_command: command.name,
      source_path: command.primary_path,
      source_sha256: command.sha256,
      source_byte_size: command.byte_size,
      command_name: resolved.command_name,
      aliases: [...resolved.aliases].sort(),
      target_skill_id: resolved.target_skill_id,
      target_bundle_ref: resolved.target_bundle_ref,
      target_profile: resolved.target_profile,
      input_contracts: resolved.input_contracts,
      context_mappings: resolved.context_mappings,
      mode_binding: resolved.mode_binding,
      asset_refs: resolved.transitive_assets.map((asset) => asset.asset_ref).sort(),
    });
  }
  addMaterial("command-mappings.json", { bytes: Buffer.from(canonicalSerialize(mappings)), executable: false });
  return material;
}

function addGenerationIndexes(
  material: Map<string, { bytes: Buffer; executable: boolean }>,
  status: RunStatus,
  acceptedRoots: Readonly<Record<string, string>>,
  approvalPolicyRef: string,
  hostPilotRef: string,
  manifest: z.infer<typeof AcceptedNavigationGenerationManifestSchema>,
  store: AnalysisArtifactStore,
): Promise<void> {
  return (async () => {
    const [sourceIRValue, coreValue, bundleSetValue, realizationSetValue] = await Promise.all([
      store.getJson(status.stage_roots.S01!),
      store.getJson(status.stage_roots.S03!),
      store.getJson(status.stage_roots.S05_bundles!),
      store.getJson(status.stage_roots.S05_realizations!),
    ]);
    const sourceIR = AcceptedThreadNavigationInputSchema.shape.source_ir.parse(sourceIRValue);
    const core = AcceptedThreadNavigationInputSchema.shape.accepted_core.parse(coreValue);
    const bundleSet = BundleArtifactSetSchema.parse(bundleSetValue);
    const realizationSet = SourceRealizationArtifactSetSchema.parse(realizationSetValue);
    const commandBytes = material.get("command-mappings.json")?.bytes;
    if (!commandBytes) fail("MISSING_COMMAND_INDEX", "command-mappings.json");
    const commandMappings = z.array(z.object({ target_skill_id: z.string(), source_path: z.string() }).passthrough()).parse(JSON.parse(commandBytes.toString("utf8")));
    const definitions = Object.fromEntries(Object.keys(sourceIR.atoms).sort().map((ref) => [ref, { record_ref: ref, cas_ref: status.stage_roots.S01 }]));
    const classes = Object.fromEntries(Object.entries(core.classes).sort(([left], [right]) => left.localeCompare(right)).map(([classId, value]) => {
      const memberRefs = [...value.members].sort();
      if (value.class_id !== classId || memberRefs.length === 0 || new Set(memberRefs).size !== memberRefs.length || memberRefs.some((ref) => !sourceIR.atoms[ref]) || !memberRefs.includes(value.exemplar_ref) || value.canonical_definition.origin !== "derived" || value.canonical_definition.ref.length === 0) fail("UNRESOLVED_CLASS_MEMBER", classId);
      return [classId, { record_ref: classId, cas_ref: status.stage_roots.S03, member_refs: memberRefs, exemplar_ref: value.exemplar_ref, canonical_definition_ref: value.canonical_definition.ref }];
    }));
    const instances = Object.fromEntries(Object.entries(sourceIR.skills).sort(([left], [right]) => left.localeCompare(right)).map(([skillId, skill]) => [skillId, {
      record_ref: skillId,
      cas_ref: status.stage_roots.S01,
      definition_refs: skill.atoms.map((atom) => atom.ref).sort(),
      obligation_refs: skill.obligations.map((obligation) => obligation.ref).sort(),
    }]));
    const bundleMemberships = new Map(bundleSet.output_memberships.map((member) => [member.bundle_ref, member]));
    const bundles = Object.fromEntries(Object.entries(bundleSet.bundles).sort(([left], [right]) => left.localeCompare(right)).map(([bundleRef, bundle]) => {
      const member = bundleMemberships.get(bundleRef);
      if (!member || bundle.bundle_ref !== bundleRef) fail("UNRESOLVED_BUNDLE_MEMBER", bundleRef);
      return [bundleRef, { record_ref: bundleRef, cas_ref: status.stage_roots.S05_bundles, content_hash: bundle.content_hash, output_path: `artifacts/${member.path}` }];
    }));
    const realizationMemberships = new Map(realizationSet.output_memberships.map((member) => [member.source_skill_id, member]));
    const sourceRealizations = Object.fromEntries(Object.entries(realizationSet.realizations).sort(([left], [right]) => left.localeCompare(right)).map(([skillId, realization]) => {
      const member = realizationMemberships.get(skillId);
      if (!member || realization.source_skill_id !== skillId) fail("UNRESOLVED_REALIZATION_MEMBER", skillId);
      return [skillId, { record_ref: skillId, cas_ref: status.stage_roots.S05_realizations, content_hash: realization.content_hash, bundle_refs: [...realization.bundle_refs].sort(), output_path: `realizations/${realization.facade_relative_path}` }];
    }));
    const pathSourceRefs = (path: string): string[] => {
      if (path.startsWith("cas/")) return [path.slice("cas/".length)];
      if (path.startsWith("snapshots/")) {
        const [, frameworkId, ...rest] = path.split("/");
        const source = status.sources.find((item) => item.framework_id === frameworkId && rest[0] === item.commit_sha);
        return source ? [source.snapshot_digest, source.manifest_digest, source.archive_digest] : [];
      }
      if (path === "source-links.json") {
        return [...new Set(status.sources.flatMap((source) => [source.snapshot_digest, source.manifest_digest, source.archive_digest]))].sort();
      }
      if (path.startsWith("artifacts/")) {
        const bundleRef = bundleSet.output_memberships.find((member) => `artifacts/${member.path}` === path)?.bundle_ref;
        return bundleRef ? [status.stage_roots.S05_bundles!, bundleRef] : [status.stage_roots.S05_bundles!];
      }
      if (path.startsWith("assets/")) {
        const bundleRef = decodeURIComponent(path.slice("assets/".length).split("/")[0] ?? "");
        return [status.stage_roots.S05_bundles!, bundleRef];
      }
      if (path.startsWith("realizations/") || path.startsWith("realization-records/")) {
        const skillId = path.startsWith("realization-records/") ? decodeURIComponent(path.slice("realization-records/".length, -".json".length)) : Object.entries(realizationSet.realizations).find(([, item]) => `realizations/${item.facade_relative_path}` === path)?.[0];
        const realization = skillId ? realizationSet.realizations[skillId] : undefined;
        const source = realization && status.sources.find((item) => item.framework_id === realization.framework_id);
        return source ? [status.stage_roots.S05_realizations!, source.snapshot_digest, skillId!] : [status.stage_roots.S05_realizations!];
      }
      if (path === "command-mappings.json") return [...new Set([...status.sources.map((source) => source.snapshot_digest), status.stage_roots.S05_bundles!, status.stage_roots.S05_realizations!])].sort();
      if (path === "accepted-run.json") return [...new Set([...Object.values(acceptedRoots), approvalPolicyRef])].sort();
      if (path.startsWith("projection/")) return [...new Set([status.stage_roots.S10!, ...Object.values(acceptedRoots), ...manifest.asset_manifest_dependencies])].sort();
      return [];
    };
    const outputMembership = [...material.entries()].map(([path, file]) => ({
      path,
      content_hash: computeRawDigest(file.bytes),
      byte_length: file.bytes.byteLength,
      executable: file.executable,
      source_refs: pathSourceRefs(path),
    })).sort((left, right) => left.path.localeCompare(right.path));
    if (outputMembership.some((output) => output.source_refs.length === 0) || new Set(outputMembership.map((item) => item.path)).size !== outputMembership.length) fail("INCOMPLETE_OUTPUT_PROVENANCE", "Every generated member must have unique path and one or more accepted provenance refs");
    const expectedMemberPaths = outputMembership.map((output) => output.path).sort();
    for (const item of [...Object.values(bundles), ...Object.values(sourceRealizations)]) if (!material.has(item.output_path)) fail("INDEX_ONLY_GENERATION_MEMBER", item.record_ref);
    const sourceSkillMemberships = Object.fromEntries(Object.entries(realizationSet.realizations).sort(([left], [right]) => left.localeCompare(right)).map(([skillId, realization]) => {
      const source = status.sources.find((item) => item.framework_id === realization.framework_id);
      const inventorySkill = source && status.inventories[source.framework_id]?.skills.find((skill) => skill.skill_id === skillId);
      if (!source || !inventorySkill) fail("MISSING_SOURCE_SKILL_INVENTORY", skillId);
      return [skillId, {
        source_framework_id: source.framework_id,
        source_commit: source.commit_sha,
        source_path: inventorySkill.primary_path,
        source_sha256: inventorySkill.sha256,
        definition_refs: instances[skillId]!.definition_refs,
        obligation_refs: instances[skillId]!.obligation_refs,
        bundle_refs: [...realization.bundle_refs].sort(),
        facade_path: `realizations/${realization.facade_relative_path}`,
        command_paths: commandMappings.filter((mapping) => mapping.target_skill_id === skillId).map((mapping) => mapping.source_path).sort(),
      }];
    }));
    const sourceFiles = Object.fromEntries(status.sources.flatMap((source) => status.inventories[source.framework_id]!.files.map((file) => {
      const fileRef = `${source.framework_id}:${source.commit_sha}:${file.path}:${file.sha256}`;
      return [fileRef, {
        record_ref: fileRef,
        cas_ref: status.stage_roots.S00,
        source_revision_ref: source.snapshot_digest,
        archive_path: `snapshots/${source.framework_id}/${source.commit_sha}/source.tar`,
        manifest_path: `snapshots/${source.framework_id}/${source.commit_sha}/snapshot-manifest.json`,
      }];
    })));
    const index = {
      schema_version: "2.0.0",
      index_kind: "DerivedMetisIndexV2",
      accepted_roots: acceptedRoots,
      approval_policy_ref: approvalPolicyRef,
      host_pilot_ref: hostPilotRef,
      records: { source_files: sourceFiles, definitions, classes, instances, bundles, source_realizations: sourceRealizations },
      source_skill_memberships: sourceSkillMemberships,
      output_membership: outputMembership,
      self_paths_excluded_from_hash_membership: ["generation-index-v2.json", "generation-provenance.json"],
    };
    const sourceOutputs = Object.fromEntries(status.sources.map((source) => [source.framework_id,
      outputMembership.filter((output) => output.source_refs.includes(source.snapshot_digest) || output.source_refs.includes(source.manifest_digest) || output.source_refs.includes(source.archive_digest)).map((output) => output.path).sort(),
    ]));
    const rootOutputs = Object.fromEntries(Object.entries(acceptedRoots).sort(([left], [right]) => left.localeCompare(right)).map(([key, ref]) => [key,
      outputMembership.filter((output) => output.source_refs.includes(ref)).map((output) => output.path).sort(),
    ]));
    if (Object.values(rootOutputs).some((paths) => paths.length === 0) || Object.values(sourceOutputs).some((paths) => paths.length === 0)) fail("INCOMPLETE_MANY_TO_MANY_PROVENANCE", "Every accepted root and source revision must resolve to one or more physical outputs");
    const provenance = {
      schema_version: "1.0.0",
      accepted_roots: acceptedRoots,
      approval_policy_ref: approvalPolicyRef,
      host_pilot_ref: hostPilotRef,
      source_revisions: status.sources.map((source) => ({
        framework_id: source.framework_id,
        commit_sha: source.commit_sha,
        snapshot_digest: source.snapshot_digest,
        manifest_digest: source.manifest_digest,
        archive_digest: source.archive_digest,
        inventory_root: status.inventories[source.framework_id]!.snapshot_inventory_root,
        output_paths: sourceOutputs[source.framework_id],
      })).sort((left, right) => left.framework_id.localeCompare(right.framework_id)),
      source_inventory_files: status.sources.flatMap((source) => status.inventories[source.framework_id]!.files.map((file) => ({
        framework_id: source.framework_id,
        commit_sha: source.commit_sha,
        path: file.path,
        kind: file.kind,
        sha256: file.sha256,
        byte_size: file.byte_size,
        git_mode: file.git_mode,
        skill_id: file.skill_id,
        command_name: file.command_name,
        archive_path: `snapshots/${source.framework_id}/${source.commit_sha}/source.tar`,
        manifest_path: `snapshots/${source.framework_id}/${source.commit_sha}/snapshot-manifest.json`,
      }))).sort((left, right) => `${left.framework_id}:${left.path}`.localeCompare(`${right.framework_id}:${right.path}`)),
      accepted_root_outputs: rootOutputs,
      output_sources: outputMembership.map(({ path, source_refs }) => ({ path, source_refs })),
      command_bindings: commandMappings,
      candidate_outputs: [...manifest.expected_outputs].sort(),
      expected_physical_member_paths: expectedMemberPaths,
    };
    material.set("generation-index-v2.json", { bytes: Buffer.from(canonicalSerialize(index)), executable: false });
    material.set("generation-provenance.json", { bytes: Buffer.from(canonicalSerialize(provenance)), executable: false });
  })();
}

async function validateComparisonEvidence(cas: Map<string, Buffer>, status: RunStatus, trustedHosts: string[], store: AnalysisArtifactStore): Promise<void> {
  const comparisons: z.infer<typeof ComparisonResultSchema>[] = [];
const plans = new Map<string, z.infer<typeof TrialPlanSchema> | z.infer<typeof WorkflowTrialPlanSchema>>();
  const collectComparisons = (value: unknown, found: z.infer<typeof ComparisonResultSchema>[]): void => {
    walkValues(value, (current) => {
      if (current && typeof current === "object" && !Array.isArray(current) && (current as Record<string, unknown>).schema_version === "2.0.0" && typeof (current as Record<string, unknown>).comparison_id === "string") {
        const comparison = ComparisonResultSchema.safeParse(current);
        if (comparison.success) found.push(comparison.data);
      }
    });
  };
  const currentCandidateRevisions = new Set<string>([
    ...["S05", "S05_bundles", "S05_realizations", "S07", "S07_candidates", "S09", "S09_selection", "S09_thread", "S10"]
      .map((key) => status.stage_roots[key])
      .filter((ref): ref is string => ref !== undefined && isDigest(ref)),
    ...status.sources.flatMap((source) => [source.snapshot_digest, source.manifest_digest, source.archive_digest]),
  ]);
  const collectCandidateRevisions = (value: unknown): void => {
    walkValues(value, (current) => {
      if (!current || typeof current !== "object" || Array.isArray(current)) return;
      const record = current as Record<string, unknown>;
      if (isDigest(record.candidate_digest)) currentCandidateRevisions.add(record.candidate_digest);
      if (isDigest(record.revision) && typeof record.kind === "string" && typeof record.id === "string") currentCandidateRevisions.add(record.revision);
    });
  };
  for (const key of ["S07", "S09", "S09_selection", "S09_thread"]) {
    const bytes = status.stage_roots[key] && cas.get(status.stage_roots[key]!);
    if (bytes) collectCandidateRevisions(JSON.parse(bytes.toString("utf8")));
  }
  const collectPlans = (value: unknown): void => {
    walkValues(value, (item) => {
      if (!item || typeof item !== "object" || Array.isArray(item) || (item as Record<string, unknown>).schema_version !== "2.0.0" || typeof (item as Record<string, unknown>).plan_id !== "string") return;
      const workflowPlan = WorkflowTrialPlanSchema.safeParse(item);
      let parsed: z.infer<typeof TrialPlanSchema> | z.infer<typeof WorkflowTrialPlanSchema>;
      if (workflowPlan.success) {
        parsed = workflowPlan.data;
      } else {
        const base = TrialPlanSchema.passthrough().safeParse(item);
        if (!base.success) return;
        const narrowed = TrialPlanSchema.safeParse(Object.fromEntries(Object.entries(base.data).filter(([key]) => Object.hasOwn(TrialPlanSchema.shape, key))));
        if (!narrowed.success) fail("INVALID_COMPARISON_PLAN", String((item as Record<string, unknown>).plan_id));
        parsed = narrowed.data;
      }
      const existing = plans.get(parsed.plan_digest);
      if (existing && !equal(existing, parsed)) fail("CONFLICTING_COMPARISON_PLAN", parsed.plan_digest);
      plans.set(parsed.plan_digest, parsed);
    });
  };
  for (const bytes of cas.values()) {
    try {
      const value: unknown = JSON.parse(bytes.toString("utf8"));
      collectComparisons(value, comparisons);
      collectPlans(value);
    } catch (error) { if (!(error instanceof SyntaxError)) throw error; }
  }
  const stageTracks = new Map<string, Set<string>>();
  for (const root of [status.stage_roots.S06, status.stage_roots.S08]) {
    const bytes = root && cas.get(root);
    if (!bytes) fail("MISSING_REQUIRED_COMPARISON", String(root));
    const found: z.infer<typeof ComparisonResultSchema>[] = [];
    collectComparisons(JSON.parse(bytes.toString("utf8")), found);
    stageTracks.set(root!, new Set(found.map((comparison) => comparison.track)));
  }
  if (!stageTracks.get(status.stage_roots.S06!)?.has("source-fidelity") || !stageTracks.get(status.stage_roots.S08!)?.has("universal-quality")) fail("MISSING_REQUIRED_COMPARISON", "Current S06 source-fidelity and S08 universal-quality comparisons are required");
  for (const comparison of comparisons) {
    const hasSurrogateExecution = comparison.cell_results.some((cell) =>
      cell.evidence_provenance === "recorded_surrogate_replay" ||
      cell.trust_boundary === "surrogate_replay" ||
      cell.execution_receipt?.evidence_provenance === "recorded_surrogate_replay" ||
      cell.execution_receipt?.host_identity.trust_boundary === "surrogate_replay",
    );
    if (hasSurrogateExecution) fail("UNTRUSTED_GENERATION_EVIDENCE", comparison.comparison_id);
  }
  const resolver = createStoreArtifactResolver(store);
  for (const comparison of comparisons) {
    if (comparison.overall_status !== "passed" || !comparison.precision_adequate || !comparison.stopping_rule_satisfied || comparison.pending_cells.length > 0 || comparison.missing_work.length > 0 || comparison.failed_cells > 0 || comparison.inconclusive_cells > 0 || comparison.total_planned_cells === 0 || comparison.passed_cells !== comparison.total_planned_cells) fail("UNSATISFIED_GENERATION_EVIDENCE", comparison.comparison_id);
    const plan = plans.get(comparison.plan_digest);
    if (!plan || plan.track !== comparison.track || !currentCandidateRevisions.has(plan.candidate_artifact_set_ref.revision)) {
      fail("MISSING_OR_FOREIGN_COMPARISON_PLAN", comparison.plan_digest);
    }
    const frozenPlanDigest = plan.track === "universal-quality"
      ? WorkflowTrialPlanSchema.safeParse(plan).success
        ? freezeWorkflowTrialPlan(WorkflowTrialPlanSchema.parse(plan)).plan_digest
        : undefined
      : freezeTrialPlan(plan).plan_digest;
    if (frozenPlanDigest !== plan.plan_digest) fail("MISSING_OR_FOREIGN_COMPARISON_PLAN", comparison.plan_digest);
    const requests = deriveTrialRequests(plan, { host_id: "seal-verifier", model: "seal-verifier", provider: "seal-verifier", configuration: {}, config_digest: plan.host_config_digest });
    if (comparison.cell_results.length !== requests.length || new Set(comparison.cell_results.map((cell) => cell.trial_id)).size !== requests.length) fail("INCOMPLETE_COMPARISON_CELLS", comparison.comparison_id);
    for (const request of requests) {
      const cell = comparison.cell_results.find((item) => item.trial_id === request.trial_id);
      if (!cell || cell.status !== "passed" || !cell.execution_receipt || !cell.qualitative_receipt || cell.failures.length > 0) fail("MISSING_REQUIRED_RECEIPT", request.trial_id);
      const execution = await validateExecutionReceipt(request, cell.execution_receipt, resolver, { trusted_hosts: trustedHosts, allow_surrogate_replay: false, allow_untrusted_self_report: false, required_evidence_provenance: ["live_host_execution"] });
      const qualitative = await validateQualitativeReceipt(request, cell.qualitative_receipt, request.rubric_digest, resolver);
      if (!execution.valid || !qualitative.valid || cell.execution_receipt.exit_status.code !== 0 || cell.execution_receipt.failures.length > 0 || Object.values(cell.qualitative_receipt.item_verdicts).some((item) => item.verdict !== "pass")) fail("UNTRUSTED_GENERATION_EVIDENCE", [...execution.errors, ...qualitative.errors].join("; ") || request.trial_id);
    }
  }
}

function isPortableAbsolutePath(path: string): boolean {
  return isAbsolute(path) || /^[A-Za-z]:[\\/]/.test(path) || /^[\\/]{2}/.test(path);
}

function normalizedLoadResponse(
  response: z.infer<typeof NavigationLoadResponseSchema>,
  openedRoot: string,
  requireCurrentRoot: boolean,
): z.infer<typeof NavigationLoadResponseSchema> | undefined {
  const bundles = [] as typeof response.bundles;
  for (const bundle of response.bundles) {
    const assets = [] as typeof bundle.assets;
    for (const asset of bundle.assets) {
      if (!asset.relative_path.startsWith(".agents/skills/") || !isPortableAbsolutePath(asset.path)) return undefined;
      const normalizedPath = asset.path.replace(/\\/g, "/");
      if (normalizedPath.split("/").some((part) => part === "." || part === "..")) return undefined;
      if (requireCurrentRoot) {
        if (!isAbsolute(asset.path)) return undefined;
        let expectedPath: string;
        try {
          expectedPath = safePath(openedRoot, asset.relative_path);
        } catch {
          return undefined;
        }
        if (resolve(asset.path) !== expectedPath) return undefined;
      } else if (!normalizedPath.endsWith(`/${asset.relative_path}`)) {
        return undefined;
      }
      assets.push({ ...asset, path: asset.relative_path });
    }
    bundles.push({ ...bundle, assets });
  }
  return { ...response, bundles };
}

function loadResponsesMatchAcrossRoots(
  current: z.infer<typeof NavigationLoadResponseSchema>,
  recorded: z.infer<typeof NavigationLoadResponseSchema>,
  openedRoot: string,
): boolean {
  const normalizedCurrent = normalizedLoadResponse(current, openedRoot, true);
  const normalizedRecorded = normalizedLoadResponse(recorded, openedRoot, false);
  return normalizedCurrent !== undefined && normalizedRecorded !== undefined && equal(normalizedCurrent, normalizedRecorded);
}

async function validatePilot(
  opened: Awaited<ReturnType<typeof openCandidateManifest>>,
  pilot: HostPilotSubmission,
  trustedHosts: string[],
  store: AnalysisArtifactStore,
): Promise<string[]> {
  if (pilot.plan.track !== "host-pilot" || freezeTrialPlan(pilot.plan).plan_digest !== pilot.plan.plan_digest || pilot.plan.candidate_artifact_set_ref.revision !== opened.manifest.artifact_set_root || pilot.plan.candidate_artifact_set_ref.id !== opened.generation_id) fail("FOREIGN_HOST_PILOT", "Pilot plan does not bind these exact candidate artifacts");
  const requests = deriveTrialRequests(pilot.plan, pilot.host_config);
  if (requests.length !== 1) fail("INVALID_HOST_PILOT", "A host pilot submission must bind one exact task occurrence");
  const request = requests[0]!;
  const validation = await validateExecutionReceipt(request, pilot.execution, createStoreArtifactResolver(store), { trusted_hosts: trustedHosts, allow_surrogate_replay: false, allow_untrusted_self_report: false, required_evidence_provenance: ["live_host_execution"] });
  if (!validation.valid || pilot.execution.exit_status.code !== 0 || pilot.execution.failures.length > 0) fail("INVALID_HOST_PILOT", validation.errors.join("; ") || "Host execution failed");
  const evidenceBytes = await store.getArtifact(pilot.protocol_evidence_ref);
  if (!evidenceBytes || computeRawDigest(evidenceBytes) !== pilot.protocol_evidence_ref) fail("MISSING_HOST_PROTOCOL_EVIDENCE", pilot.protocol_evidence_ref);
  const evidence = HostPilotProtocolEvidenceSchema.parse(JSON.parse(evidenceBytes.toString("utf8")));
  if (evidence.candidate_artifact_root !== opened.manifest.artifact_set_root || !NAVIGATION_CLI_FEATURES.every((feature) => evidence.installed_version.features.includes(feature))) fail("FOREIGN_HOST_PROTOCOL_EVIDENCE", "Candidate or installed CLI features differ");
  const discovery = opened.manifest.expected_outputs.filter((path) => path.endsWith("/SKILL.md"));
  if (!discovery.some((path) => evidence.discovery_paths.includes(path)) || evidence.discovery_paths.some((path) => !discovery.includes(path))) fail("INVALID_HOST_DISCOVERY", "Pilot discovery must name generated skills in this closure");
  if (!equal(candidateRouteResponse(opened, evidence.task), evidence.route_response)) fail("INVALID_HOST_ROUTE", "Recorded route differs from current deterministic protocol");
  const initial = NavigationNextDecisionSchema.parse(candidateNextResponse(opened, { ...evidence.continuation_request, last_result: undefined }));
  const step = initial.status === "step" ? initial : undefined;
  const result = evidence.continuation_request.last_result;
  if (!step || !result || !equal(evidence.continuation_request.task, evidence.task) || result.outcome !== "success" || !result.host_inspection.satisfies_step || result.host_inspection.trust_boundary === "untrusted_self_report") fail("UNINSPECTED_HOST_PILOT", "Pilot requires an inspected successful occurrence result");
  const load = await candidateLoadResponse(opened, step.bundle_ref, evidence.load_bindings);
  if (!loadResponsesMatchAcrossRoots(load, evidence.load_response, opened.root) || !equal(result.loaded_definition_refs, load.loaded_definition_refs)) fail("INVALID_HOST_LOAD", "Recorded common body, definitions, or asset identity differ from the loaded candidate");
  if (!pilot.execution.loaded_definitions.some((definition) => load.loaded_definition_refs.some((ref) => ref === definition.definition_id || ref === definition.ref.id))) fail("INVALID_HOST_LOAD_TRACE", "Execution trace does not identify a loaded common definition");
  const continuation = candidateNextResponse(opened, evidence.continuation_request);
  if (!equal(continuation, evidence.continuation_response) || !["step", "complete"].includes(evidence.continuation_response.status)) fail("INVALID_HOST_CONTINUATION", "Pilot must receive valid next-step or terminal behavior");
  const refs = [pilot.protocol_evidence_ref, pilot.execution.command_trace_ref, pilot.execution.checker_output_ref, ...Object.values(pilot.execution.output_artifact_hashes)];
  for (const output of result.output_bindings) if (output.digest && !Object.values(pilot.execution.output_artifact_hashes).includes(output.digest)) fail("UNBOUND_HOST_OUTPUT", output.ref);
  return refs;
}

/** S11 approval derives from current accepted roots and physical bytes, never a caller supplied approval flag. */
export async function sealGeneration(input: SealGenerationInput, store: AnalysisArtifactStore): Promise<ApprovedGeneration> {
  try { return await sealCurrentGeneration(input, store); }
  catch (error) {
    let rejectionRef: string | undefined;
    try {
      const status = await store.loadRunStatus(input.run_id);
      const evidenceRefs = error && typeof error === "object" && "evidence_refs" in error && Array.isArray(error.evidence_refs)
        ? error.evidence_refs.filter((ref): ref is string => typeof ref === "string" && DigestSchema.safeParse(ref).success)
        : [];
      const gateReport = CandidateGenerationGateReportSchema.safeParse(input.candidate_gate_report);
      if (gateReport.success) evidenceRefs.push(await store.putJson(gateReport.data, "ariadne.generation.candidate-readiness-gate"));
      const completionEvidence = CurrentLifecycleCompletionEvidenceSchema.safeParse(input.completion_evidence);
      if (completionEvidence.success) evidenceRefs.push(await store.putJson(completionEvidence.data, "ariadne.generation.completion-report"));
      const rejection = {
        schema_version: "1.0.0",
        run_id: input.run_id,
        run_revision: status?.run_revision ?? "unavailable",
        accepted_roots: status?.stage_roots ?? {},
        error_code: error && typeof error === "object" && "code" in error ? String(error.code) : "SEAL_REJECTED",
        error: error instanceof Error ? error.message : String(error),
        evidence_refs: [...new Set(evidenceRefs)].sort(),
      };
      rejectionRef = await store.putJson(rejection, "ariadne.generation.seal-rejection");
      const retain = async (): Promise<void> => {
        const current = await store.loadRunStatus(input.run_id);
        if (!current) return;
        current.failed_stage_evidence ??= {};
        current.failed_stage_evidence.S11 ??= [];
        current.failed_stage_evidence.S11 = [...new Set([...current.failed_stage_evidence.S11, rejectionRef!])];
        current.updated_at = new Date().toISOString();
        const revision = /^rev-(\d+)$/.exec(current.run_revision);
        current.run_revision = `rev-${String(revision ? Number(revision[1]) + 1 : 2).padStart(3, "0")}`;
        await store.saveRunStatus(current);
      };
      if (store.withRunLock) await store.withRunLock(input.run_id, retain);
      else await retain();
    } catch (retentionError) {
      if (error instanceof Error) Object.assign(error, { rejection_retention_error: retentionError instanceof Error ? retentionError.message : String(retentionError) });
    }
    if (error instanceof Error && rejectionRef) Object.assign(error, { rejection_ref: rejectionRef });
    throw error;
  }
}

async function sealCurrentGeneration(input: SealGenerationInput, store: AnalysisArtifactStore): Promise<ApprovedGeneration> {
  const pilot = HostPilotSubmissionSchema.parse(input.host_pilot);
  const submittedGateReport = input.candidate_gate_report === undefined
    ? undefined
    : CandidateGenerationGateReportSchema.parse(input.candidate_gate_report);
  const completionEvidence = CurrentLifecycleCompletionEvidenceSchema.parse(input.completion_evidence);
  const status = await store.loadRunStatus(input.run_id);
  if (!status || status.superseded_by) fail("RUN_UNAVAILABLE", input.run_id);
  if (status.sources.length === 0 || status.status === "active" || status.activation_state === "active" || status.run_complete) fail("RUN_UNAVAILABLE", "Only an inactive accepted candidate can be sealed");
  const revocationRegistryPath = join(dirname(resolve(input.generation_root)), TRUSTED_EVIDENCE_REVOCATION_REGISTRY_FILE);
  const existingSealRef = status.stage_roots.S11;
  await assertNoRevokedReceiptRefs(
    revocationRegistryPath,
    existingSealRef ? status.result_dependencies?.[existingSealRef] ?? [] : [],
  );
  const acceptedStageRoots = await validateAcceptedRootClosure(status, store);
  const composeRequestRef = status.compose_request_ref;
  if (!composeRequestRef) fail("MISSING_COMPOSE_REQUEST", "Accepted run has no immutable ComposeRequest root");
  const composeRequest = await store.getJson<unknown>(composeRequestRef);
  if (!composeRequest) fail("MISSING_COMPOSE_REQUEST", composeRequestRef);
  await replayAcceptedComposition(composeRequest, store);
  assertCurrentEvidenceBinding(status, acceptedStageRoots, completionEvidence, pilot.plan.candidate_artifact_set_ref.revision);
  const describedCompletion = LifecycleCompletionReportSchema.parse(await describeCompletion(status.run_id, store));
  if (!equal(completionEvidence.report, describedCompletion)) {
    fail("STALE_COMPLETION_REPORT", "Completion report differs from the current coordinator status");
  }
  const completionReportRef = await store.putJson(completionEvidence, "ariadne.generation.completion-report");
  const sealEvidenceRefs = [completionReportRef];
  const pilotDigest = computeCanonicalDigest(pilot, "ariadne.generation.host-pilot");
  const policyRef = status.stage_roots.S11_policy;
  if (!policyRef) fail("MISSING_TRUST_POLICY", "Configure the pinned generation approval policy before sealing");
  const policyValue = await store.getJson<unknown>(policyRef);
  if (!policyValue) fail("MISSING_TRUST_POLICY", policyRef);
  const policy = GenerationApprovalPolicySchema.parse(policyValue);
  if (computeCanonicalDigest(policy, "ariadne.generation.approval-policy") !== policyRef ||
    !equal(policy.trusted_hosts, [...new Set(policy.trusted_hosts)].sort())) {
    fail("INVALID_TRUST_POLICY", "Approval policy does not resolve to its exact canonical accepted root");
  }
  const trustedHosts = policy.trusted_hosts;
  // Reject missing or untrusted accepted S06/S08 evidence before compiling S10.
  // Passing this preflight does not approve anything; current navigation bytes,
  // host-pilot execution, and the complete final CAS are validated below.
  const acceptedCas = await collectCas(status, store, [policyRef]);
  await validateComparisonEvidence(acceptedCas, status, trustedHosts, store);
  const opened = await openCandidateManifest(input.candidate_manifest);
  const candidate = await compileAcceptedNavigationCandidate(input.run_id, store, { overlay: opened.manifest.overlay, existing_skill_slugs: input.passthrough_skill_slugs });
  if (candidate.artifact_set_root !== opened.manifest.artifact_set_root) fail("STALE_NAVIGATION_CANDIDATE", "Candidate differs from current accepted stage closure");
  const s10 = computeCanonicalDigest(opened.manifest, "ariadne.stage.S10");
  const publishedS10Root = status.stage_roots.S10;
  if (!publishedS10Root || publishedS10Root !== s10 || !equal(await store.getJson(publishedS10Root), opened.manifest)) {
    fail("UNPUBLISHED_NAVIGATION_CANDIDATE", "The exact candidate manifest must be published as the current S10 root before sealing");
  }
  const expectedS10Dependencies = expectedNavigationDependencies(candidate.provenance.accepted_roots, candidate.provenance.dependency_roots, opened.manifest);
  if (!equal(status.result_dependencies?.[s10], expectedS10Dependencies)) {
    fail("BROKEN_S10_DEPENDENCIES", "Published S10 dependencies differ from its accepted roots, asset manifest, renderer, output, or overlay identity");
  }
  const pending = status.pending_obligations.filter((item) =>
    !(item.stage === "S10" && item.id === "ob:s10:host-pilot") &&
    !(item.stage === "S11" && item.id === "ob:s11:generation-seal") &&
    item.stage !== "S12",
  );
  if (pending.length > 0) fail("PENDING_GENERATION_OBLIGATIONS", pending.map((item) => item.id).join(", "));
  const physical = await filesIn(opened.root);
  if (!equal(physical, [...opened.manifest.expected_outputs].sort())) fail("GENERATION_MEMBERSHIP_MISMATCH", "Physical output membership differs from the complete candidate manifest");
  const sourceSnapshots = await validateSourceSnapshots(input.snapshot_root, status.sources, status.inventories);
  const material = new Map<string, { bytes: Buffer; executable: boolean }>();
  material.set("source-links.json", { bytes: Buffer.from(canonicalSerialize(sourceSnapshots.symlink_closure)), executable: false });
  for (const [path, file] of await validateArtifactMembership(status, store)) material.set(path, file);
  const acceptedRootEntries = Object.entries(acceptedStageRoots);
  const acceptedRootDependencies = Object.fromEntries(acceptedRootEntries.map(([, ref]) => {
    const dependencies = status.result_dependencies?.[ref];
    if (!dependencies) fail("MISSING_ACCEPTED_DEPENDENCY_RECORD", ref);
    return [ref, dependencies];
  }));
  const acceptedProof = AcceptedRunProofSchema.parse({
    run_id: status.run_id,
    run_revision: status.run_revision,
    base_generation: status.base_generation,
    sources: status.sources,
    stage_roots: { ...Object.fromEntries(acceptedRootEntries), S10: s10 },
    result_dependencies: acceptedRootDependencies,
    failed_stage_evidence: normalizedFailedStageEvidence(status),
    approval_policy_ref: policyRef,
    passthrough_skill_slugs: [...input.passthrough_skill_slugs].sort(),
  });
  material.set("accepted-run.json", { bytes: Buffer.from(canonicalSerialize(acceptedProof)), executable: false });
  for (const output of candidate.outputs) {
    const file = await readRegularFile(opened.root, output.path);
    const expected = output.content_base64 === undefined ? Buffer.from(output.content ?? "", "utf8") : Buffer.from(output.content_base64, "base64");
    if (!file.bytes.equals(expected) || file.executable !== (output.executable ?? false)) fail("GENERATION_OUTPUT_DRIFT", output.path);
    material.set(`projection/${output.path}`, file);
  }
  const pilotRefs = await validatePilot(opened, pilot, trustedHosts, store);
  const persistedPilotDigest = await store.putJson(pilot, "ariadne.generation.host-pilot");
  if (persistedPilotDigest !== pilotDigest) fail("INVALID_HOST_PILOT_IDENTITY", "Host-pilot CAS identity changed while sealing");
  const readiness = buildCandidateReadinessArtifacts({
    run_id: status.run_id,
    run_revision: status.run_revision,
    source_revision_vector: status.sources,
    accepted_roots: acceptedStageRoots,
    candidate_artifact_root: opened.manifest.artifact_set_root,
    approval_policy_ref: policyRef,
  }, pilotDigest);
  if (submittedGateReport && !equal(submittedGateReport, readiness.report)) {
    const submittedGateRef = await store.putJson(submittedGateReport, "ariadne.generation.candidate-readiness-gate");
    sealEvidenceRefs.push(submittedGateRef);
    failWithEvidence("FOREIGN_GENERATION_GATE_REPORT", "Caller readiness claim differs from the deterministic result for this exact accepted closure", sealEvidenceRefs);
  }
  for (const { ref, receipt } of readiness.receipts) {
    const persistedRef = await store.putJson(receipt, "ariadne.generation.candidate-gate-outcome");
    if (persistedRef !== ref) fail("INVALID_GENERATION_GATE_RECEIPT", `Generated ${receipt.requirement_id} receipt identity changed`);
  }
  const gateReport = readiness.report;
  const gateReportRef = await store.putJson(gateReport, "ariadne.generation.candidate-readiness-gate");
  sealEvidenceRefs.push(gateReportRef);
  const gateReceiptRefs = gateReport.outcomes.flatMap((outcome) => outcome.receipt_refs);
  const cas = await collectCas(status, store, [s10, pilotDigest, policyRef, gateReportRef, completionReportRef, ...gateReceiptRefs, ...pilotRefs]);
  await validateComparisonEvidence(cas, status, trustedHosts, store);
  await assertCandidateGatePassed(gateReport, {
    run_id: status.run_id,
    run_revision: status.run_revision,
    source_revision_vector: status.sources,
    accepted_roots: acceptedStageRoots,
    candidate_artifact_root: opened.manifest.artifact_set_root,
    approval_policy_ref: policyRef,
  }, pilotDigest, cas, new Set([...Object.values(acceptedStageRoots), pilotDigest, ...pilotRefs]), sealEvidenceRefs);
  for (const [ref, bytes] of cas) material.set(`cas/${ref}`, { bytes, executable: false });
  for (const source of status.sources) {
    for (const name of ["source.tar", "snapshot-manifest.json"]) {
      const bytes = await readFile(join(input.snapshot_root, "snapshots", source.framework_id, source.commit_sha, name));
      material.set(`snapshots/${source.framework_id}/${source.commit_sha}/${name}`, { bytes, executable: false });
    }
  }
  const acceptedRoots: Record<string, string> = { ...acceptedStageRoots, S10: s10 };
  await addGenerationIndexes(material, status, acceptedRoots, policyRef, pilotDigest, opened.manifest, store);
  const payload = ApprovalPayloadSchema.parse({ schema_version: "1.0.0", compiler_version: GENERATION_COMPILER_VERSION, policy_version: "mandatory-live-evidence-1", approval_state: "approved", activation_state: "inactive", run_complete: false, accepted_roots: acceptedRoots, source_revision_vector: status.sources, base_generation: status.base_generation, candidate_artifact_root: opened.manifest.artifact_set_root, candidate_manifest_digest: opened.manifest_digest, host_pilot_digest: pilotDigest, candidate_gate_report_ref: gateReportRef, completion_report_ref: completionReportRef, approval_policy_ref: policyRef, trusted_hosts: trustedHosts, requirements: gateReport.outcomes, output_closure: [...material].map(([path, file]) => ({ path, content_hash: computeRawDigest(file.bytes), byte_length: file.bytes.byteLength, executable: file.executable })).sort((a, b) => a.path.localeCompare(b.path)), retained_cas: [...cas.keys()].sort() });
  const generationDigest = computeCanonicalDigest(payload, SEAL_DOMAIN);
  const approval = ApprovedGenerationSchema.parse({ ...payload, generation_id: `generation:${generationDigest}`, generation_digest: generationDigest });
  const generations = resolve(input.generation_root);
  await mkdir(generations, { recursive: true });
  const target = join(generations, generationDigest);
  const staging = await mkdtemp(join(generations, ".seal-"));
  try {
    for (const [path, file] of material) { const destination = safePath(staging, path); await mkdir(dirname(destination), { recursive: true }); await writeFile(destination, file.bytes, { flag: "wx", mode: file.executable ? 0o755 : 0o644 }); if (file.executable) await chmod(destination, 0o755); }
    await writeFile(join(staging, "approval.json"), canonicalSerialize(approval), { flag: "wx", mode: 0o644 });
    const commit = async () => {
      const current = await store.loadRunStatus(input.run_id);
      if (!current || current.run_revision !== status.run_revision || !equal(current.stage_roots, status.stage_roots)) fail("RUN_CHANGED", "Accepted run changed while sealing");
      if (current.stage_roots.S10 !== s10 || current.stage_roots.S11_policy !== policyRef) fail("RUN_CHANGED", "Published S10 or approval policy changed while sealing");
      await assertNoRevokedReceiptRefs(revocationRegistryPath, cas.keys());
      try { await rename(staging, target); } catch (error) { const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined; if (code !== "EEXIST" && code !== "ENOTEMPTY") throw error; await resolveApprovedGeneration(approval.generation_id, generations); }
      const sealRef = await store.putJson(approval, SEAL_DOMAIN);
      if (current.stage_roots.S10 !== s10) fail("RUN_CHANGED", "Published S10 root changed before the seal commit");
      replaceStageRoot(current, "S11", sealRef);
      current.stage_roots.S11_policy = policyRef;
      current.result_dependencies ??= {};
      current.result_dependencies[sealRef] = [...new Set([
        ...cas.keys(),
        s10,
        pilotDigest,
        policyRef,
        "root:S10",
        "approval-policy:generation:v1",
        "trust:approval:v1",
      ])].sort();
      current.approval_state = "approved"; current.activation_state = "inactive"; current.run_complete = false; current.stage = "S11"; current.status = "ready_to_activate";
      current.pending_obligations = current.pending_obligations.filter((item) => item.stage !== "S10" && item.stage !== "S11");
      const revision = /^rev-(\d+)$/.exec(current.run_revision); current.run_revision = `rev-${String(revision ? Number(revision[1]) + 1 : 2).padStart(3, "0")}`;
      await store.saveRunStatus(current);
    };
    const commitWithRegistryLock = () =>
      withProcessLocalRunLock(`trusted-evidence-revocations:${revocationRegistryPath}`, () =>
        withTrustedEvidenceRevocationRegistryLock(revocationRegistryPath, commit));
    await withProcessLocalRunLock(`run:${input.run_id}`, async () => {
      if (store.withRunLock) await store.withRunLock(input.run_id, commitWithRegistryLock);
      else await commitWithRegistryLock();
    });
    return approval;
  } finally { await rm(staging, { recursive: true, force: true }); }
}

/** Validates the complete immutable approved closure before returning its pinned projection. */
export async function resolveApprovedGeneration(generationId: string, generationRoot: string): Promise<{
  approval: ApprovedGeneration;
  root: string;
  candidate_manifest: string;
  passthrough_skill_slugs: string[];
}> {
  const match = /^generation:([a-f0-9]{64})$/.exec(generationId);
  if (!match) fail("INVALID_GENERATION_ID", generationId);
  const root = join(resolve(generationRoot), match[1]!);
  if ((await lstat(root)).isSymbolicLink()) fail("GENERATION_SYMLINK_REJECTED", root);
  const approval = ApprovedGenerationSchema.parse(JSON.parse((await readRegularFile(root, "approval.json")).bytes.toString("utf8")));
  const { generation_id, generation_digest, ...payload } = approval;
  if (generation_id !== generationId || generation_digest !== match[1] || computeCanonicalDigest(payload, SEAL_DOMAIN) !== generation_digest) fail("INVALID_GENERATION_APPROVAL", generationId);
  if (!equal((await filesIn(root)), [...approval.output_closure.map((file) => file.path), "approval.json"].sort()) || new Set(approval.output_closure.map((file) => file.path)).size !== approval.output_closure.length) fail("GENERATION_MEMBERSHIP_MISMATCH", generationId);
  for (const file of approval.output_closure) { const actual = await readRegularFile(root, file.path); if (computeRawDigest(actual.bytes) !== file.content_hash || actual.bytes.byteLength !== file.byte_length || actual.executable !== file.executable) fail("GENERATION_OUTPUT_DRIFT", file.path); }
  const candidateManifest = join(root, "projection", NAVIGATION_PROJECTION_PATHS.generationManifest);
  const candidate = await openCandidateManifest(candidateManifest);
  if (candidate.manifest.artifact_set_root !== approval.candidate_artifact_root || candidate.manifest_digest !== approval.candidate_manifest_digest || !equal(candidate.manifest.source_revision_vector, approval.source_revision_vector)) fail("FOREIGN_GENERATION_PROJECTION", generationId);
  const proof = AcceptedRunProofSchema.parse(JSON.parse((await readRegularFile(root, "accepted-run.json")).bytes.toString("utf8")));
  if (!equal(proof.sources, approval.source_revision_vector) || proof.base_generation !== approval.base_generation ||
    proof.approval_policy_ref !== approval.approval_policy_ref ||
    !equal(proof.stage_roots, approval.accepted_roots)) {
    fail("FOREIGN_GENERATION_INPUTS", generationId);
  }
  for (const key of REQUIRED_ACCEPTED_ROOT_KEYS) {
    if (!DigestSchema.safeParse(proof.stage_roots[key]).success) {
      fail("INCOMPLETE_ACCEPTED_STAGE_CLOSURE", `Missing current accepted root ${key}`);
    }
  }
  const gateReportValue = await storeValueFromGeneration(root, approval.candidate_gate_report_ref);
  const gateReport = CandidateGenerationGateReportSchema.parse(gateReportValue);
  if (computeCanonicalDigest(gateReport, "ariadne.generation.candidate-readiness-gate") !== approval.candidate_gate_report_ref ||
    gateReport.run_id !== proof.run_id || gateReport.run_revision !== proof.run_revision ||
    !equal(gateReport.source_revision_vector, proof.sources) || !equal(gateReport.accepted_roots, proof.stage_roots) ||
    !equal(gateReport.outcomes, approval.requirements)) {
    fail("FOREIGN_GENERATION_GATE_REPORT", generationId);
  }
  const completionValue = await storeValueFromGeneration(root, approval.completion_report_ref);
  const completionEvidence = CurrentLifecycleCompletionEvidenceSchema.parse(completionValue);
  if (computeCanonicalDigest(completionEvidence, "ariadne.generation.completion-report") !== approval.completion_report_ref ||
    completionEvidence.run_id !== proof.run_id || completionEvidence.run_revision !== proof.run_revision ||
    !equal(completionEvidence.source_revision_vector, proof.sources) || !equal(completionEvidence.accepted_roots, proof.stage_roots) ||
    completionEvidence.candidate_artifact_root !== approval.candidate_artifact_root ||
    completionEvidence.approval_policy_ref !== approval.approval_policy_ref ||
    completionEvidence.report.run_id !== proof.run_id || completionEvidence.report.run_complete ||
    completionEvidence.report.approval_state !== "unapproved" || completionEvidence.report.activation_state !== "inactive" ||
    REQUIREMENTS.slice(0, 8).some((id) => !completionEvidence.report.requirements[id].satisfied || completionEvidence.report.requirements[id].missing_obligations.length > 0) ||
    completionEvidence.report.requirements.R09.satisfied || completionEvidence.report.requirements.R10.satisfied) {
    fail("FOREIGN_GENERATION_COMPLETION_REPORT", generationId);
  }
  const sourceSnapshots = await validateSourceSnapshots(root, proof.sources);
  const inventories = sourceSnapshots.inventories;
  const status: RunStatus = { run_id: proof.run_id, run_revision: "sealed-inputs", stage: "S10", status: "advanced", run_complete: false, approval_state: "unapproved", activation_state: "inactive", base_generation: proof.base_generation, sources: proof.sources, inventories, stage_roots: proof.stage_roots, result_dependencies: proof.result_dependencies, failed_stage_evidence: proof.failed_stage_evidence, pending_obligations: [], created_at: "sealed-inputs", updated_at: "sealed-inputs" };
  const retainedCasSet = new Set(approval.retained_cas);
  const getArtifact = async (ref: string): Promise<Buffer | null> => {
    if (!isDigest(ref) || !retainedCasSet.has(ref)) return null;
    try { return (await readRegularFile(root, `cas/${ref}`)).bytes; }
    catch (error) { const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined; if (code === "ENOENT") return null; throw error; }
  };
  const immutable = (): never => fail("IMMUTABLE_GENERATION", "Pinned generation verification cannot mutate accepted inputs");
const store: AnalysisArtifactStore = {
  getArtifact,
  getJson: async <T>(ref: string): Promise<T | null> => {
    const bytes = await getArtifact(ref);
    return bytes ? JSON.parse(bytes.toString("utf8")) : null;
  },
  loadRunStatus: async (id) => id === status.run_id ? status : null,
  listRuns: async () => [status.run_id],
  putArtifact: async () => immutable(),
  putJson: async () => immutable(),
  saveRunStatus: async () => immutable(),
  withRunLock: <T>(runId: string, operation: () => Promise<T>) =>
    withProcessLocalRunLock(JSON.stringify([generationId, runId]), operation),
};
  await validateAcceptedRootClosure(status, store);
  const compiled = await compileAcceptedNavigationCandidate(status.run_id, store, { overlay: candidate.manifest.overlay, existing_skill_slugs: proof.passthrough_skill_slugs });
  if (compiled.artifact_set_root !== candidate.manifest.artifact_set_root || Object.entries(compiled.provenance.accepted_roots).some(([key, ref]) => approval.accepted_roots[key] !== ref)) fail("UNAPPROVED_GENERATION_INPUTS", generationId);
const s10 = computeCanonicalDigest(candidate.manifest, "ariadne.stage.S10");
if (approval.accepted_roots.S10 !== s10 || proof.stage_roots.S10 !== s10 ||
  !equal(proof.result_dependencies[s10] ?? [], expectedNavigationDependencies(compiled.provenance.accepted_roots, compiled.provenance.dependency_roots, candidate.manifest))) {
  fail("BROKEN_S10_DEPENDENCIES", generationId);
}
  const policy = GenerationApprovalPolicySchema.parse(await store.getJson(approval.approval_policy_ref));
  if (computeCanonicalDigest(policy, "ariadne.generation.approval-policy") !== approval.approval_policy_ref || !equal(policy.trusted_hosts, approval.trusted_hosts)) fail("INVALID_GENERATION_POLICY", generationId);
  const pilot = HostPilotSubmissionSchema.parse(await store.getJson(approval.host_pilot_digest));
  if (computeCanonicalDigest(pilot, "ariadne.generation.host-pilot") !== approval.host_pilot_digest) fail("INVALID_GENERATION_PILOT", generationId);
const pilotRefs = await validatePilot(candidate, pilot, policy.trusted_hosts, store);
  const gateReceiptRefs = gateReport.outcomes.flatMap((outcome) => outcome.receipt_refs);
  const cas = await collectCas(status, store, [approval.host_pilot_digest, approval.approval_policy_ref, approval.candidate_gate_report_ref, approval.completion_report_ref, ...gateReceiptRefs, ...pilotRefs]);
  if (!equal([...cas.keys()].sort(), approval.retained_cas) || !equal(approval.retained_cas, approval.output_closure.filter((file) => file.path.startsWith("cas/")).map((file) => file.path.slice(4)).sort())) fail("INCOMPLETE_GENERATION_CAS", generationId);
  await validateComparisonEvidence(cas, status, policy.trusted_hosts, store);
  await assertCandidateGatePassed(gateReport, {
    run_id: proof.run_id,
    run_revision: proof.run_revision,
    source_revision_vector: proof.sources,
    accepted_roots: proof.stage_roots,
    candidate_artifact_root: approval.candidate_artifact_root,
    approval_policy_ref: approval.approval_policy_ref,
  }, approval.host_pilot_digest, cas,
  new Set([...Object.values(proof.stage_roots), approval.host_pilot_digest, ...pilotRefs]),
  [approval.candidate_gate_report_ref, approval.completion_report_ref]);
  if (gateReport.outcomes.some((item) => item.receipt_refs.some((ref) => !cas.has(ref)))) fail("UNPROVEN_GENERATION_REQUIREMENTS", generationId);
  const regeneratedMaterial = await validateArtifactMembership(status, store);
  const addExpected = (path: string, file: { bytes: Buffer; executable: boolean }): void => {
    safePath("/generation-closure", path);
    if (regeneratedMaterial.has(path)) fail("DUPLICATE_GENERATION_OUTPUT", path);
    regeneratedMaterial.set(path, file);
  };
  addExpected("accepted-run.json", { bytes: Buffer.from(canonicalSerialize(proof)), executable: false });
  addExpected("source-links.json", { bytes: Buffer.from(canonicalSerialize(sourceSnapshots.symlink_closure)), executable: false });
  for (const output of compiled.outputs) {
    const actual = await readRegularFile(candidate.root, output.path);
    const expected = output.content_base64 === undefined ? Buffer.from(output.content ?? "", "utf8") : Buffer.from(output.content_base64, "base64");
    if (!actual.bytes.equals(expected) || actual.executable !== (output.executable ?? false)) fail("GENERATION_OUTPUT_DRIFT", output.path);
    addExpected(`projection/${output.path}`, actual);
  }
  for (const [ref, bytes] of cas) addExpected(`cas/${ref}`, { bytes, executable: false });
  for (const source of proof.sources) for (const name of ["source.tar", "snapshot-manifest.json"]) {
    addExpected(`snapshots/${source.framework_id}/${source.commit_sha}/${name}`, {
      bytes: await readFile(join(root, "snapshots", source.framework_id, source.commit_sha, name)),
      executable: false,
    });
  }
  await addGenerationIndexes(regeneratedMaterial, status, approval.accepted_roots, approval.approval_policy_ref, approval.host_pilot_digest, candidate.manifest, store);
  if (!equal([...regeneratedMaterial.keys()].sort(), approval.output_closure.map((file) => file.path).sort())) fail("GENERATION_INDEX_MEMBERSHIP_MISMATCH", generationId);
  for (const closure of approval.output_closure) {
    const expected = regeneratedMaterial.get(closure.path);
    const actual = await readRegularFile(root, closure.path);
    if (!expected || !actual.bytes.equals(expected.bytes) || actual.executable !== expected.executable || computeRawDigest(expected.bytes) !== closure.content_hash || expected.bytes.byteLength !== closure.byte_length || expected.executable !== closure.executable) fail("INCOMPLETE_GENERATION_CLOSURE", closure.path);
  }
  return { approval, root, candidate_manifest: candidateManifest, passthrough_skill_slugs: [...proof.passthrough_skill_slugs] };
}

const RevokeTrustedEvidenceReceiptInputSchema = z.strictObject({
  run_id: z.string().min(1),
  receipt_ref: DigestSchema,
  reason: z.string().trim().min(1),
  revoked_by: z.string().trim().min(1),
  storage_root: z.string().min(1),
  revoked_at: z.string().datetime().optional(),
});
export type RevokeTrustedEvidenceReceiptInput = z.infer<typeof RevokeTrustedEvidenceReceiptInputSchema>;

function codeOf(error: unknown): unknown {
  return typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
}

async function readTrustedEvidenceRevocationRegistry(path: string) {
  let value: unknown;
  try {
    const info = await lstat(path);
    if (info.isSymbolicLink() || !info.isFile()) fail("INVALID_EVIDENCE_REVOCATION_REGISTRY", "Registry must be a regular file");
    value = JSON.parse((await readFile(path)).toString("utf8")) as unknown;
  } catch (error) {
    if (codeOf(error) === "ENOENT") return createTrustedEvidenceRevocationRegistry([]);
    if (error instanceof SyntaxError) fail("INVALID_EVIDENCE_REVOCATION_REGISTRY", "Registry is not valid JSON");
    throw error;
  }
  try {
    return parseTrustedEvidenceRevocationRegistry(value);
  } catch (error) {
    fail("INVALID_EVIDENCE_REVOCATION_REGISTRY", error instanceof Error ? error.message : String(error));
  }
}

async function assertNoRevokedReceiptRefs(path: string, receiptRefs: Iterable<string>): Promise<void> {
  const refs = new Set(receiptRefs);
  const registry = await readTrustedEvidenceRevocationRegistry(path);
  const revoked = registry.revocations.find((record) => refs.has(record.receipt_ref));
  if (revoked) {
    fail(
      "REVOKED_EVIDENCE_SEAL_BLOCKED",
      `Receipt '${revoked.receipt_ref}' is revoked and cannot support a fresh generation approval`,
    );
  }
}

async function withTrustedEvidenceRevocationRegistryLock<T>(path: string, operation: () => Promise<T>): Promise<T> {
  return withRecoverableFileLock(`${path}.lock`, operation, {
    conflict_code: "REVOCATION_REGISTRY_BUSY",
    conflict_message: "Another trusted evidence revocation is being written",
    invalid_owner_code: "INVALID_REVOCATION_REGISTRY_LOCK",
    recovery_unavailable_code: "REVOCATION_REGISTRY_RECOVERY_UNAVAILABLE",
  });
}

async function writeTrustedEvidenceRevocationRegistry(path: string, registry: ReturnType<typeof createTrustedEvidenceRevocationRegistry>): Promise<void> {
  const temporaryRoot = await mkdtemp(join(dirname(path), ".trusted-evidence-revocations-"));
  try {
    const temporaryFile = join(temporaryRoot, TRUSTED_EVIDENCE_REVOCATION_REGISTRY_FILE);
    await writeFile(temporaryFile, canonicalSerialize(registry), { flag: "wx", mode: 0o600 });
    await rename(temporaryFile, path);
  } finally {
    await rm(temporaryRoot, { recursive: true, force: true });
  }
}

async function currentApprovalForRevokedReceipt(
  status: RunStatus,
  store: AnalysisArtifactStore,
  receiptRef: string,
): Promise<{ seal_ref: string; approval: ApprovedGeneration } | null> {
  const sealRef = status.stage_roots.S11;
  if (!sealRef || status.approval_state !== "approved") return null;
  const rawApproval = await store.getJson<unknown>(sealRef);
  const parsed = ApprovedGenerationSchema.safeParse(rawApproval);
  if (!parsed.success) fail("INVALID_CURRENT_APPROVAL", `Current S11 approval '${sealRef}' is malformed`);
  const approval = parsed.data;
  const { generation_id, generation_digest, ...payload } = approval;
  if (generation_id !== `generation:${generation_digest}` || computeCanonicalDigest(payload, SEAL_DOMAIN) !== generation_digest) {
    fail("INVALID_CURRENT_APPROVAL", `Current S11 approval '${sealRef}' has an invalid digest`);
  }
  if (!approval.retained_cas.includes(receiptRef) || !status.result_dependencies?.[sealRef]?.includes(receiptRef)) {
    return null;
  }
  return { seal_ref: sealRef, approval };
}

function bumpRunRevision(status: RunStatus): void {
  const revision = /^rev-(\d+)$/.exec(status.run_revision);
  status.run_revision = `rev-${String(revision ? Number(revision[1]) + 1 : 2).padStart(3, "0")}`;
  status.updated_at = new Date().toISOString();
}

/** Revokes a receipt in the external registry and invalidates any current approval that depends on it. */
export async function revokeTrustedEvidenceReceipt(
  inputValue: RevokeTrustedEvidenceReceiptInput,
  store: AnalysisArtifactStore,
): Promise<TrustedEvidenceRevocationRecord> {
  const input = RevokeTrustedEvidenceReceiptInputSchema.parse(inputValue);
  const storageRoot = resolve(input.storage_root);
  const registryPath = join(storageRoot, TRUSTED_EVIDENCE_REVOCATION_REGISTRY_FILE);

  const runCommit = async (): Promise<TrustedEvidenceRevocationRecord> =>
    withProcessLocalRunLock(`trusted-evidence-revocations:${registryPath}`, async () =>
      withTrustedEvidenceRevocationRegistryLock(registryPath, async () => {
        const loaded = await store.loadRunStatus(input.run_id);
        if (!loaded) fail("RUN_NOT_FOUND", `Composition run '${input.run_id}' does not exist`);
        const status = structuredClone(loaded);
        const registry = await readTrustedEvidenceRevocationRegistry(registryPath);
        const existing = registry.revocations.find((record) => record.run_id === input.run_id && record.receipt_ref === input.receipt_ref);
        const persistedRecord = status.trusted_evidence_revocations?.find((record) => record.run_id === input.run_id && record.receipt_ref === input.receipt_ref);
        const current = await currentApprovalForRevokedReceipt(status, store, input.receipt_ref);
        if (existing && persistedRecord?.revocation_id === existing.revocation_id && !current) return existing;
        if (!existing && !current) {
          fail("RECEIPT_NOT_IN_CURRENT_ACCEPTED_CLOSURE", `Receipt '${input.receipt_ref}' is not in the current approved S11 dependency closure`);
        }

        const record = existing ?? createTrustedEvidenceRevocationRecord({
          run_id: input.run_id,
          generation_id: current!.approval.generation_id,
          receipt_ref: input.receipt_ref,
          reason: input.reason,
          revoked_by: input.revoked_by,
          revoked_at: input.revoked_at ?? new Date().toISOString(),
        });

        if (!existing) {
          const nextRegistry = createTrustedEvidenceRevocationRegistry([...registry.revocations, record]);
          await writeTrustedEvidenceRevocationRegistry(registryPath, nextRegistry);
        }

        if (current) {
          const invalidation = invalidateResultClosure(status, [input.receipt_ref]);
          if (!invalidation.invalidated_root_keys.includes("S11")) {
            fail("APPROVAL_NOT_DEPENDENT_ON_RECEIPT", `Current S11 approval does not depend on receipt '${input.receipt_ref}'`);
          }
          reopenInvalidatedResults(status, invalidation);
        }
        status.trusted_evidence_revocations ??= [];
        if (!status.trusted_evidence_revocations.some((entry) => entry.revocation_id === record.revocation_id)) {
          status.trusted_evidence_revocations.push(record);
        }
        bumpRunRevision(status);
        await store.saveRunStatus(status);
        return record;
      }),
    );

  return withProcessLocalRunLock(`run:${input.run_id}`, async () => {
    if (store.withRunLock) return store.withRunLock(input.run_id, runCommit);
    return runCommit();
  });
}
