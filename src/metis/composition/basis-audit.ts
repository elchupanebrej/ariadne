import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { computeCanonicalDigest, computeRawDigest } from "./canonical-serialization.js";
import { readSnapshotArchiveFiles } from "../extraction/decomposition.js";
import { SnapshotManifestSchema } from "../ingestion/manifest.js";
import { DEFAULT_METIS_STORAGE_DIR, resolveSnapshotDirectory } from "../ingestion/storage.js";
import type {
  AnalysisArtifactStore,
  AccumulatedBasisAudit,
  AcceptedSourceUnitAuditVerdict,
  AcceptedBasis,
  AtomAuditVerdict,
  BasisAuditEvidenceChunk,
  ObligationCoverageVerdict,
  PendingObligation,
  RunStatus,
  SourceUnitAuditEvidence,
  SourceUnitAuditVerdict,
  SourceIRSet,
  SubmitResult,
  WorkRequest,
  WorkRequestSet,
  WorkSubmission,
} from "./types.js";
import {
  BASIS_DIMENSIONS,
  SourceUnitAuditEvidenceSchema,
  SourceUnitAuditVerdictSchema,
} from "./types.js";
import { invalidateRootAndDependents, recordResultDependencies, reopenInvalidatedResults, replaceStageRoot } from "./invalidation.js";

export class BasisAuditError extends Error {
  constructor(
    message: string,
    public code: string,
  ) {
    super(message);
    this.name = "BasisAuditError";
  }
}

const TRIVIAL_RATIONALE_SUBSTRINGS = [
  "workflow category",
  "contracts category",
  "operations category",
  "policies category",
  "traits category",
  "artifacts category",
  "state category",
  "adapters category",
  "verification category",
  "short file",
  "file size",
  "small file",
  "single file",
  "entire skill",
  "whole skill description",
];

const CoveringAtomRefsSchema = z.array(z.string().min(1));

const TRIVIAL_REMOVAL_SUBSTRINGS = [
  "it is removed",
  "it is deleted",
  "deleted",
  "breaks things",
  "stuff breaks",
  "category missing",
  "none",
  "n/a",
];

function isTrivialRationale(rationale: string): boolean {
  if (!rationale || rationale.trim().length < 15) return true;
  const lower = rationale.toLowerCase().trim();
  for (const dim of BASIS_DIMENSIONS) {
    if (lower === dim.toLowerCase() || lower === `is a ${dim.toLowerCase()}` || lower === `category ${dim.toLowerCase()}`) {
      return true;
    }
  }
  for (const s of TRIVIAL_RATIONALE_SUBSTRINGS) {
    if (lower.includes(s)) return true;
  }
  return false;
}

function isTrivialRemovalWitness(witness: string): boolean {
  if (!witness || witness.trim().length < 15) return true;
  const lower = witness.toLowerCase().trim();
  for (const s of TRIVIAL_REMOVAL_SUBSTRINGS) {
    if (lower === s || lower.startsWith(s)) return true;
  }
  return false;
}

function isSourceUnitAuditComplete(
  audit: AcceptedSourceUnitAuditVerdict | undefined,
  coverageAudits: Record<string, ObligationCoverageVerdict>,
): boolean {
  if (!audit) return false;
  if (audit.disposition === "non_normative") return true;
  return audit.obligation_refs.every((obligationRef) => {
    const coverage = coverageAudits[obligationRef];
    return coverage?.coverage_judgment === "covered" &&
      audit.atom_refs.some((atomRef) => coverage.covering_atom_refs.includes(atomRef));
  }) && audit.atom_refs.every((atomRef) =>
    audit.obligation_refs.some((obligationRef) =>
      coverageAudits[obligationRef]?.covering_atom_refs.includes(atomRef),
    ),
  );
}

function repairObligationIdForFinding(
  key: string,
  verdict: unknown,
  validAtoms: ReadonlySet<string>,
  validObligations: ReadonlySet<string>,
  validSourceUnits: ReadonlySet<string>,
): string | undefined {
  if (validSourceUnits.has(key)) {
    return `ob:repair:source-unit:${computeCanonicalDigest(key, "ariadne.basis.source_unit.repair").slice(0, 16)}`;
  }
  const parsedVerdict = z.record(z.string(), z.unknown()).safeParse(verdict);
  if (!parsedVerdict.success) return undefined;
  const fields = parsedVerdict.data;
  if (validAtoms.has(key)) {
    const judgment = fields.atomicity_judgment;
    if (judgment === "accepted") {
      const independence = z.object({ is_independent: z.boolean() }).passthrough().safeParse(fields.within_source_independence);
      return independence.success && !independence.data.is_independent
        ? `ob:repair:atom:${key}:redundant`
        : undefined;
    }
    if (judgment === "uncertain" || judgment === "negative" || judgment === "split_required") {
      return `ob:repair:atom:${key}:${judgment}`;
    }
  }
  if (validObligations.has(key)) {
    const judgment = fields.coverage_judgment;
    if (judgment === "uncovered" || judgment === "partially_covered") {
      return `ob:repair:obligation:${key}:${judgment}`;
    }
  }
  return undefined;
}

function sourceUnitMappedRefs(
  sourceIRSet: SourceIRSet,
  sourceUnitRef: string,
  evidence: SourceUnitAuditEvidence,
): { exists: boolean; atomRefs: Set<string>; obligationRefs: Set<string> } {
  const unitVerdict = sourceIRSet.source_unit_verdicts?.[sourceUnitRef];
  const atomRefs = new Set((unitVerdict?.atoms ?? []).map((atom) => atom.ref));
  const obligationRefs = new Set((unitVerdict?.obligations ?? []).map((obligation) => obligation.ref));
  if (!unitVerdict) return { exists: false, atomRefs, obligationRefs };
  if (unitVerdict.source_unit_ref !== sourceUnitRef || unitVerdict.source_unit_sha256 !== evidence.sha256) {
    throw new BasisAuditError(`S01 source-unit atomization identity mismatch for '${sourceUnitRef}'`, "SOURCE_UNIT_WITNESS_MISMATCH");
  }

  const spanMatchesEvidence = (span: { source_ref: string; path: string; file_hash: string; byte_range: [number, number] }) => {
    const [startByte, endByte] = span.byte_range;
    return Number.isInteger(startByte) && Number.isInteger(endByte) && startByte >= 0 &&
      endByte > startByte && endByte <= evidence.byte_size && span.path === evidence.path &&
      span.file_hash === evidence.sha256 &&
      span.source_ref === `src:${evidence.commit_sha.slice(0, 8)}:${evidence.sha256.slice(0, 16)}:${startByte}_${endByte}`;
  };
  const canonicalHasWitness = (
    canonicalSpans: Array<{ source_ref: string; path: string; file_hash: string; byte_range: [number, number] }>,
    witness: { source_ref: string; path: string; file_hash: string; byte_range: [number, number] },
  ) => canonicalSpans.some((span) => span.source_ref === witness.source_ref && span.path === witness.path &&
    span.file_hash === witness.file_hash && span.byte_range[0] === witness.byte_range[0] &&
    span.byte_range[1] === witness.byte_range[1]);

  for (const atom of unitVerdict.atoms) {
    if (atom.spans.some((span) => !spanMatchesEvidence(span))) {
      throw new BasisAuditError(`S01 source-unit atom '${atom.ref}' has a span outside pinned unit '${sourceUnitRef}'`, "SOURCE_UNIT_WITNESS_MISMATCH");
    }
  }
  for (const obligation of unitVerdict.obligations) {
    if (obligation.spans.some((span) => !spanMatchesEvidence(span))) {
      throw new BasisAuditError(`S01 source-unit obligation '${obligation.ref}' has a span outside pinned unit '${sourceUnitRef}'`, "SOURCE_UNIT_WITNESS_MISMATCH");
    }
  }

  for (const witness of unitVerdict.source_bound_refs ?? []) {
    if (witness.spans.length === 0 || witness.spans.some((span) => !spanMatchesEvidence(span))) {
      throw new BasisAuditError(`S01 canonical-reference witness '${witness.ref}' is not bound to pinned unit '${sourceUnitRef}'`, "SOURCE_UNIT_WITNESS_MISMATCH");
    }
    if (witness.kind === "atom") {
      const linkedSkill = sourceIRSet.skills[witness.skill_id];
      const canonicalAtom = sourceIRSet.atoms[witness.ref];
      if (!linkedSkill?.atoms.some((atom) => atom.ref === witness.ref) || !canonicalAtom ||
        witness.spans.some((span) => !canonicalHasWitness(canonicalAtom.spans, span))) {
        throw new BasisAuditError(`S01 atom witness '${witness.ref}' is not owned by linked skill '${witness.skill_id}' with the exact pinned span`, "SOURCE_UNIT_WITNESS_MISMATCH");
      }
      atomRefs.add(witness.ref);
    } else {
      const linkedSkill = sourceIRSet.skills[witness.skill_id];
      const canonicalObligation = sourceIRSet.obligations[witness.ref];
      if (!linkedSkill?.obligations.some((obligation) => obligation.ref === witness.ref) || !canonicalObligation ||
        witness.spans.some((span) => !canonicalHasWitness(canonicalObligation.spans, span))) {
        throw new BasisAuditError(`S01 obligation witness '${witness.ref}' is not owned by linked skill '${witness.skill_id}' with the exact pinned span`, "SOURCE_UNIT_WITNESS_MISMATCH");
      }
      obligationRefs.add(witness.ref);
    }
  }

  return { exists: true, atomRefs, obligationRefs };
}

async function sourceUnitEvidenceChunks(
  runStatus: RunStatus,
  storageRoot: string,
): Promise<Record<string, BasisAuditEvidenceChunk>> {
  const chunks: Record<string, BasisAuditEvidenceChunk> = {};
  const sourcesByFramework = new Map(runStatus.sources.map((source) => [source.framework_id, source]));

  for (const [frameworkId, inventory] of Object.entries(runStatus.inventories ?? {})) {
    const source = sourcesByFramework.get(frameworkId);
    if (!source) {
      throw new BasisAuditError(`Source inventory '${frameworkId}' has no pinned source revision`, "INVALID_REQUEST");
    }

    const snapshotDir = resolveSnapshotDirectory(storageRoot, frameworkId, source.commit_sha);
    const manifestPath = join(snapshotDir, "snapshot-manifest.json");
    const archivePath = join(snapshotDir, "source.tar");
    const [manifestBytes, archiveBytes] = await Promise.all([readFile(manifestPath), readFile(archivePath)]);
    if (computeRawDigest(manifestBytes) !== source.manifest_digest || computeRawDigest(archiveBytes) !== source.archive_digest) {
      throw new BasisAuditError(`Pinned snapshot identity changed for '${frameworkId}'`, "SOURCE_SNAPSHOT_MISMATCH");
    }

    let manifest: ReturnType<typeof SnapshotManifestSchema.parse>;
    try {
      manifest = SnapshotManifestSchema.parse(JSON.parse(manifestBytes.toString("utf8")) as unknown);
    } catch (error) {
      throw new BasisAuditError(`Pinned snapshot manifest is invalid for '${frameworkId}': ${String(error)}`, "SOURCE_SNAPSHOT_MISMATCH");
    }
    if (manifest.framework_id !== frameworkId || manifest.commit_sha !== source.commit_sha || inventory.commit_sha !== source.commit_sha) {
      throw new BasisAuditError(`Pinned snapshot revision does not match inventory '${frameworkId}'`, "SOURCE_SNAPSHOT_MISMATCH");
    }

    const archivedFiles = await readSnapshotArchiveFiles(archivePath, manifest);
    for (const file of inventory.files) {
      if (file.kind === "skill" || file.kind === "excluded") continue;
      const bytes = archivedFiles.get(file.path);
      if (!bytes || bytes.byteLength !== file.byte_size || computeRawDigest(bytes) !== file.sha256) {
        throw new BasisAuditError(`Source-unit bytes do not match inventory for '${frameworkId}:${file.path}'`, "SOURCE_SNAPSHOT_MISMATCH");
      }

      const decoded = bytes.toString("utf8");
      const isUtf8 = Buffer.from(decoded, "utf8").equals(bytes);
      const unitRef = `source_unit:${frameworkId}:${file.path}`;
      const data = SourceUnitAuditEvidenceSchema.parse({
        framework_id: frameworkId,
        commit_sha: source.commit_sha,
        path: file.path,
        kind: file.kind,
        git_mode: file.git_mode,
        byte_size: bytes.byteLength,
        sha256: file.sha256,
        content_encoding: isUtf8 ? "utf8" : "base64",
        content: isUtf8 ? decoded : bytes.toString("base64"),
      }) satisfies SourceUnitAuditEvidence;
      chunks[unitRef] = { scope_key: unitRef, kind: "source_unit", data };
    }
  }

  return chunks;
}

export async function prepareBasisAuditRequest(
  runStatus: RunStatus,
  store: AnalysisArtifactStore,
  options?: { storageRoot?: string },
): Promise<WorkRequestSet<BasisAuditEvidenceChunk>> {
  const s01Root = runStatus.stage_roots.S01 || runStatus.stage_roots.S01_accumulated;
  if (!s01Root) {
    throw new BasisAuditError("Stage S01 must be completed before preparing S02 Basis Audit", "INVALID_REQUEST");
  }

  const sourceIRSet = (await store.getJson(s01Root)) as SourceIRSet | null;
  if (!sourceIRSet) {
    throw new BasisAuditError(`Unable to load SourceIRSet from root: ${s01Root}`, "INVALID_REQUEST");
  }

  const atomScope = Object.keys(sourceIRSet.atoms || {});
  const obligationScope = Object.keys(sourceIRSet.obligations || {});

  const storageRoot = options?.storageRoot || DEFAULT_METIS_STORAGE_DIR;
  const evidenceChunks = await sourceUnitEvidenceChunks(runStatus, storageRoot);
  const sourceUnitScope = Object.keys(evidenceChunks).sort();

  for (const [atomRef, atom] of Object.entries(sourceIRSet.atoms || {})) {
    evidenceChunks[atomRef] = {
      scope_key: atomRef,
      kind: "atom",
      data: atom,
    };
  }

  for (const [obRef, ob] of Object.entries(sourceIRSet.obligations || {})) {
    evidenceChunks[obRef] = {
      scope_key: obRef,
      kind: "obligation",
      data: ob,
    };
  }

  const allScope = [...atomScope, ...obligationScope, ...sourceUnitScope];
  const sourceUnitSetRoot = computeCanonicalDigest(
    sourceUnitScope.map((key) => {
      const chunk = evidenceChunks[key];
      if (!chunk || chunk.kind !== "source_unit") {
        throw new BasisAuditError(`Missing source-unit evidence for '${key}'`, "INVALID_REQUEST");
      }
      return { source_unit_ref: key, source_unit_sha256: chunk.data.sha256 };
    }),
    "ariadne.basis.source_unit_set",
  );

  const now = new Date().toISOString();
  const atomSetRoot = computeCanonicalDigest(sourceIRSet.atoms, "ariadne.basis.atom_set");

  const request: WorkRequest = {
    request_id: computeCanonicalDigest(
      {
        run_id: runStatus.run_id,
        stage: "S02",
        kind: "basis-audit",
        atom_set_root: atomSetRoot,
        source_unit_set_root: sourceUnitSetRoot,
        scope: allScope,
      },
      "ariadne.work.request",
    ),
    run_id: runStatus.run_id,
    run_revision: runStatus.run_revision || "rev-001",
    stage: "S02",
    kind: "basis-audit",
    scope: allScope,
    pending_keys: allScope,
    expected_schema: "AcceptedBasisAudit",
    hard_constraints: [
      "Audit within-source independence (no within-source redundancy)",
      "Single responsibility and split rationale required for each atom",
      "Removal witness required for each atom (demonstrating loss/breakage)",
      "Category labels, short files, or whole skill descriptions do not prove atomicity",
      "Whole-source semantic coverage required",
      "Every non-skill source unit requires a verdict bound to its exact source-byte SHA-256",
      "Config and support-asset source units require an explicit semantic disposition",
      "Mapped source units must reference in-scope atoms and obligations",
      "Preservation of byte remainder does not discharge unmapped normative obligations",
      "Negative or uncertain verdicts reopen required work and prevent S02 advancement",
    ],
    created_at: now,
  };

  const requestIdentity = computeCanonicalDigest({
    request_id: request.request_id,
    run_id: request.run_id,
    stage: request.stage,
    kind: request.kind,
    scope: request.scope,
    expected_schema: request.expected_schema,
    hard_constraints: request.hard_constraints,
    base_generation: request.base_generation,
  }, "ariadne.basis.audit.request-identity");
  const requestDependencies = [
    s01Root,
    ...(runStatus.stage_roots.S00 ? ["root:S00"] : []),
    "rubric:basis-audit:v1",
  ].sort();
  const existingRequestRoot = runStatus.stage_roots.S02_request;
  const existingRequestSet = existingRequestRoot
    ? await store.getJson<WorkRequestSet<BasisAuditEvidenceChunk>>(existingRequestRoot)
    : null;
  const existingRequestDependencies = existingRequestRoot
    ? runStatus.result_dependencies?.[existingRequestRoot]
    : undefined;
  const sameRequestInputs = Boolean(
    existingRequestRoot &&
      existingRequestSet &&
      computeCanonicalDigest({
        request_id: existingRequestSet.request.request_id,
        run_id: existingRequestSet.request.run_id,
        stage: existingRequestSet.request.stage,
        kind: existingRequestSet.request.kind,
        scope: existingRequestSet.request.scope,
        expected_schema: existingRequestSet.request.expected_schema,
        hard_constraints: existingRequestSet.request.hard_constraints,
        base_generation: existingRequestSet.request.base_generation,
      }, "ariadne.basis.audit.request-identity") === requestIdentity &&
      JSON.stringify([...(existingRequestDependencies ?? [])].sort()) === JSON.stringify(requestDependencies) &&
      computeCanonicalDigest(existingRequestSet.evidence_chunks, "ariadne.basis.source_unit_evidence_set") ===
        computeCanonicalDigest(evidenceChunks, "ariadne.basis.source_unit_evidence_set") &&
      !runStatus.invalidated_results?.some((entry) => entry.result_ref === existingRequestRoot),
  );
  const setDigest = sameRequestInputs
    ? existingRequestRoot!
    : await store.putJson({
        request: { ...request, pending_keys: allScope },
        evidence_chunks: evidenceChunks,
      }, "ariadne.work.set");
  if (!sameRequestInputs) {
    replaceStageRoot(runStatus, "S02_request", setDigest);
    recordResultDependencies(runStatus, setDigest, requestDependencies);
  }

  const previousAccumulatedRoot = runStatus.stage_roots.S02_accumulated;
  const existingBasis = previousAccumulatedRoot
    ? await store.getJson<AccumulatedBasisAudit>(previousAccumulatedRoot)
    : null;
  const currentBasis = existingBasis?.source_ir_root === s01Root && existingBasis.request_root === setDigest &&
      !runStatus.invalidated_results?.some((entry) => entry.result_ref === previousAccumulatedRoot)
    ? existingBasis
    : null;
  request.pending_keys = allScope.filter((key) => {
    if (atomScope.includes(key)) return !currentBasis?.atom_audits?.[key];
    if (obligationScope.includes(key)) return !currentBasis?.coverage_audits?.[key];
    return !isSourceUnitAuditComplete(currentBasis?.source_unit_audits?.[key], currentBasis?.coverage_audits ?? {});
  });
  const workSet: WorkRequestSet<BasisAuditEvidenceChunk> = {
    request,
    evidence_chunks: evidenceChunks,
  };
  runStatus.stage_roots.S02_request = setDigest;

  runStatus.next_request = request;
  await store.saveRunStatus(runStatus);

  return workSet;
}

export async function showBasisAuditRequest(
  requestId: string,
  store: AnalysisArtifactStore,
  page = 1,
  pageSize = 10,
) {
  const runIds = await store.listRuns();
  let foundRequest: WorkRequest | null = null;
  let targetRunStatus: RunStatus | null = null;

  for (const rId of runIds) {
    const status = await store.loadRunStatus(rId);
    if (status && status.next_request?.request_id === requestId) {
      foundRequest = status.next_request;
      targetRunStatus = status;
      break;
    }
  }

  if (!foundRequest || !targetRunStatus) {
    throw new BasisAuditError(`Work request '${requestId}' not found`, "INVALID_REQUEST");
  }

  const setDigest = targetRunStatus.stage_roots.S02_request;
  const set = setDigest ? await store.getJson<WorkRequestSet>(setDigest) : null;
  const allChunks = set ? Object.values(set.evidence_chunks) : [];

  const totalItems = allChunks.length;
  const totalPages = Math.ceil(totalItems / pageSize) || 1;
  const startIdx = (page - 1) * pageSize;
  const items = allChunks.slice(startIdx, startIdx + pageSize);

  return {
    request: foundRequest,
    page,
    page_size: pageSize,
    total_pages: totalPages,
    total_items: totalItems,
    items,
  };
}

export async function submitBasisAudit(
  runStatus: RunStatus,
  submission: WorkSubmission,
  store: AnalysisArtifactStore,
): Promise<SubmitResult> {
  if (submission.kind !== "basis-audit") {
    throw new BasisAuditError(`Expected kind 'basis-audit', got '${submission.kind}'`, "INVALID_REQUEST");
  }

  const submissionDigest = computeCanonicalDigest(submission, "ariadne.work.submission");

  // Check idempotency: exact replay of previously accepted submission
  if (runStatus.accepted_submissions?.includes(submissionDigest)) {
    const existingBasisRoot = runStatus.stage_roots.S02 || runStatus.stage_roots.S02_accumulated;
    return {
      accepted_submission_ref: submissionDigest,
      resolved_keys: Object.keys(submission.verdicts || {}),
      pending_keys: (runStatus.next_request?.pending_keys || []).filter(
        (k) => !Object.keys(submission.verdicts || {}).includes(k),
      ),
      conflicts: [],
      invalidated_refs: [],
      next_requests: runStatus.next_request ? [runStatus.next_request] : [],
      stage_status: existingBasisRoot ? "accepted" : "accumulating",
    };
  }

  const s01Root = runStatus.stage_roots.S01 || runStatus.stage_roots.S01_accumulated;
  if (!s01Root) {
    throw new BasisAuditError("Stage S01 must be completed before submitting S02 Basis Audit", "INVALID_REQUEST");
  }

  const sourceIRSet = (await store.getJson(s01Root)) as SourceIRSet | null;
  if (!sourceIRSet) {
    throw new BasisAuditError("Unable to load S01 source IR set from CAS", "INVALID_REQUEST");
  }
  if (!runStatus.stage_roots.S02_request) {
    await prepareBasisAuditRequest(runStatus, store);
  }
  const currentRequestRoot = runStatus.stage_roots.S02_request;
  if (!currentRequestRoot) {
    throw new BasisAuditError("Current S02 request root is required to bind accumulated basis judgments", "INVALID_REQUEST");
  }
  const currentRequestSet = await store.getJson<WorkRequestSet<BasisAuditEvidenceChunk>>(currentRequestRoot);
  const currentRequestId = currentRequestSet?.request.request_id;
  if (!currentRequestSet || !currentRequestId || currentRequestSet.request.stage !== "S02") {
    throw new BasisAuditError("Current S02 request root does not contain its immutable request identity", "INVALID_REQUEST");
  }

  const validAtoms = new Set(Object.keys(sourceIRSet.atoms || {}));
  const atomSkillMembership = new Map<string, string>();
  for (const [skillId, skill] of Object.entries(sourceIRSet.skills || {})) {
    for (const atom of skill.atoms) atomSkillMembership.set(atom.ref, skillId);
  }
  const validObligations = new Set(Object.keys(sourceIRSet.obligations || {}));
  const sourceUnitEvidence = new Map<string, SourceUnitAuditEvidence>();
  for (const [key, chunk] of Object.entries(currentRequestSet.evidence_chunks)) {
    if (chunk.kind !== "source_unit") continue;
    const parsedEvidence = SourceUnitAuditEvidenceSchema.safeParse(chunk.data);
    if (!parsedEvidence.success || chunk.scope_key !== key) {
      throw new BasisAuditError(`S02 request has invalid source-unit evidence for '${key}'`, "INVALID_REQUEST");
    }
    sourceUnitEvidence.set(key, parsedEvidence.data);
  }
  const validSourceUnits = new Set(sourceUnitEvidence.keys());
  const validScope = new Set(currentRequestSet.request.scope);

  // Flatten verdicts if wrapped
  let rawVerdicts = submission.verdicts;
  if (rawVerdicts.atom_verdicts || rawVerdicts.coverage_verdicts) {
    rawVerdicts = {
      ...(rawVerdicts.atom_verdicts as Record<string, unknown> || {}),
      ...(rawVerdicts.coverage_verdicts as Record<string, unknown> || {}),
    };
  }

  const incomingKeys = Object.keys(rawVerdicts);
  const seenInSubmission = new Set<string>();

  // Load accumulated audit state if exists
  let accumulatedBasis: AccumulatedBasisAudit = {
    source_ir_root: s01Root,
    request_root: currentRequestRoot,
    atom_audits: {},
    coverage_audits: {},
    source_unit_audits: {},
    negative_verdicts: {},
    supersessions: [],
    verdict_refs: {},
  };

  const previousAccumulatedRoot = runStatus.stage_roots.S02_accumulated;
  if (previousAccumulatedRoot) {
    const existing = await store.getJson<Partial<AccumulatedBasisAudit>>(previousAccumulatedRoot);
    const previousRootInvalidated = runStatus.invalidated_results?.some(
      (entry) => entry.result_ref === previousAccumulatedRoot,
    ) ?? false;
    if (existing && !previousRootInvalidated) {
      if (existing.source_ir_root === s01Root && existing.request_root === currentRequestRoot) {
        accumulatedBasis = { ...accumulatedBasis, ...existing };
      }
    }
  }
  accumulatedBasis.source_unit_audits ??= {};
  accumulatedBasis.verdict_refs ??= {};
  accumulatedBasis.supersessions ??= [];

  const submittedSupersessionRefs = submission.supersedes || [];
  const supersedesSet = new Set(submittedSupersessionRefs);
  if (supersedesSet.size !== submittedSupersessionRefs.length) {
    throw new BasisAuditError("Supersession references must be unique", "INVALID_SUPERSESSION");
  }
  const currentSupersessionRefs = new Set<string>();
  for (const key of incomingKeys) {
    const alreadyResolved = accumulatedBasis.atom_audits[key] ||
      accumulatedBasis.coverage_audits[key] ||
      accumulatedBasis.source_unit_audits[key] ||
      Object.hasOwn(accumulatedBasis.negative_verdicts, key) ||
      Object.hasOwn(accumulatedBasis.verdict_refs ?? {}, key);
    if (!alreadyResolved) continue;
    const currentRef = accumulatedBasis.verdict_refs[key];
    if (!currentRef) {
      throw new BasisAuditError(
        `Accepted verdict for '${key}' has no immutable reference to supersede`,
        "INVALID_SUPERSESSION",
      );
    }
    if (!supersedesSet.has(currentRef)) {
      throw new BasisAuditError(
        `Verdict for '${key}' already exists; supersedes must include its exact accepted verdict reference`,
        "VERDICT_CONFLICT",
      );
    }
    currentSupersessionRefs.add(currentRef);
  }
  for (const ref of supersedesSet) {
    if (!currentSupersessionRefs.has(ref)) {
      throw new BasisAuditError(
        `Supersession reference '${ref}' is stale or does not identify an incoming accepted verdict`,
        "INVALID_SUPERSESSION",
      );
    }
  }

  const resolvedKeys = new Set<string>();
  const conflicts: string[] = [];
  const sourceUnitRepairKeys = new Set<string>();
  const supersededRepairObligationIds = new Set<string>();
  const invalidatedRefs: string[] = [];
  let hasNegativeOrUncertainFindings = false;

  for (const key of incomingKeys) {
    if (seenInSubmission.has(key)) {
      throw new BasisAuditError(`Duplicate key in submission: ${key}`, "DUPLICATE_KEY");
    }
    seenInSubmission.add(key);

    const verdict = rawVerdicts[key] as any;
    if (!verdict) {
      throw new BasisAuditError(`Missing verdict payload for ${key}`, "INVALID_REQUEST");
    }

    // Check if it's an atom audit or obligation coverage verdict
    const isAtom = validAtoms.has(key) || verdict.atom_ref !== undefined;
    const isObligation = validObligations.has(key) || verdict.obligation_ref !== undefined;
    const isSourceUnit = validSourceUnits.has(key);

    if (!validScope.has(key) || (!isAtom && !isObligation && !isSourceUnit) || (isSourceUnit && (isAtom || isObligation))) {
      throw new BasisAuditError(`Foreign key not in declared basis scope: ${key}`, "FOREIGN_REFERENCE");
    }

    // Check conflict if already judged without explicit supersession
    const alreadyResolved = accumulatedBasis.atom_audits[key] ||
      accumulatedBasis.coverage_audits[key] ||
      accumulatedBasis.source_unit_audits[key] ||
      Object.hasOwn(accumulatedBasis.negative_verdicts, key) ||
      Object.hasOwn(accumulatedBasis.verdict_refs, key);
    if (alreadyResolved && !supersedesSet.has(accumulatedBasis.verdict_refs[key] || "")) {
      throw new BasisAuditError(
        `Verdict for '${key}' already exists without superseding its exact accepted verdict reference`,
        "VERDICT_CONFLICT",
      );
    }
    const priorVerdictRef = alreadyResolved ? accumulatedBasis.verdict_refs[key] : undefined;
    if (alreadyResolved && !priorVerdictRef) {
      throw new BasisAuditError(
        `Cannot supersede '${key}' without its current accepted verdict reference`,
        "INVALID_SUPERSESSION",
      );
    }
    const priorNegativeVerdict = Object.hasOwn(accumulatedBasis.negative_verdicts, key)
      ? accumulatedBasis.negative_verdicts[key]
      : undefined;
    const priorRepairObligationId = priorNegativeVerdict === undefined
      ? undefined
      : repairObligationIdForFinding(key, priorNegativeVerdict, validAtoms, validObligations, validSourceUnits);
    if (priorRepairObligationId) supersededRepairObligationIds.add(priorRepairObligationId);

    if (isAtom) {
      const atomRef = verdict.atom_ref || key;
      if (!validAtoms.has(atomRef)) {
        throw new BasisAuditError(`Foreign atom reference: ${atomRef}`, "FOREIGN_REFERENCE");
      }

      const independence = verdict.within_source_independence;
      if (!independence || typeof independence.is_independent !== "boolean") {
        throw new BasisAuditError(
          `Atom ${atomRef} must include a boolean within-source independence verdict`,
          "INVALID_INDEPENDENCE_VERDICT",
        );
      }
      const redundancyWith = independence.redundancy_with;
      if (redundancyWith !== undefined && !Array.isArray(redundancyWith)) {
        throw new BasisAuditError(
          `Atom ${atomRef} has malformed redundancy references`,
          "INVALID_REDUNDANCY_EVIDENCE",
        );
      }
      if (independence.is_independent && (redundancyWith?.length || 0) > 0) {
        throw new BasisAuditError(
          `Atom ${atomRef} cannot report redundancy references while marked independent`,
          "REDUNDANCY_DETECTED",
        );
      }
      if (!independence.is_independent) {
        if (!redundancyWith || redundancyWith.length === 0) {
          throw new BasisAuditError(
            `Atom ${atomRef} reports redundancy without identifying another atom`,
            "INVALID_REDUNDANCY_EVIDENCE",
          );
        }
        if (new Set(redundancyWith).size !== redundancyWith.length) {
          throw new BasisAuditError(
            `Atom ${atomRef} repeats a redundancy reference`,
            "INVALID_REDUNDANCY_EVIDENCE",
          );
        }
        for (const redundantAtomRef of redundancyWith) {
          if (typeof redundantAtomRef !== "string" || !validAtoms.has(redundantAtomRef)) {
            throw new BasisAuditError(
              `Atom ${atomRef} references foreign redundant atom '${String(redundantAtomRef)}'`,
              "FOREIGN_REFERENCE",
            );
          }
          if (redundantAtomRef === atomRef) {
            throw new BasisAuditError(
              `Atom ${atomRef} cannot be redundant with itself`,
              "INVALID_REDUNDANCY_EVIDENCE",
            );
          }
          if (atomSkillMembership.get(redundantAtomRef) !== atomSkillMembership.get(atomRef)) {
            throw new BasisAuditError(
              `Atom ${atomRef} has a cross-skill within-source redundancy reference`,
              "INVALID_REDUNDANCY_EVIDENCE",
            );
          }
        }
      }

      const atomJudgment = verdict.atomicity_judgment as string;
      if (!["accepted", "uncertain", "negative", "split_required"].includes(atomJudgment)) {
        throw new BasisAuditError(`Invalid atomicity judgment '${atomJudgment}' for ${atomRef}`, "INVALID_REQUEST");
      }

      if (atomJudgment === "accepted") {
        // Enforce strict responsibility rationale
        if (isTrivialRationale(verdict.responsibility_rationale)) {
          throw new BasisAuditError(
            `Invalid responsibility rationale for atom ${atomRef}: category label, short file or whole skill description does not prove atomicity`,
            "INVALID_RATIONALE",
          );
        }

        // Enforce strict removal witness
        if (isTrivialRemovalWitness(verdict.removal_witness)) {
          throw new BasisAuditError(
            `Invalid removal witness for atom ${atomRef}: must describe concrete loss or specific breakage`,
            "INVALID_REMOVAL_WITNESS",
          );
        }

        if (!independence.is_independent) {
          const conflict = `atom:${atomRef}:redundant`;
          delete accumulatedBasis.atom_audits[atomRef];
          hasNegativeOrUncertainFindings = true;
          conflicts.push(conflict);
          accumulatedBasis.negative_verdicts[atomRef] = verdict;
        } else {
          accumulatedBasis.atom_audits[atomRef] = {
            atom_ref: atomRef,
            atomicity_judgment: "accepted",
            responsibility_rationale: verdict.responsibility_rationale,
            removal_witness: verdict.removal_witness,
            within_source_independence: {
              is_independent: true,
            },
            notes: verdict.notes,
          };
          delete accumulatedBasis.negative_verdicts[atomRef];
        }
      } else {
        // Negative / uncertain / split_required finding
        delete accumulatedBasis.atom_audits[atomRef];
        hasNegativeOrUncertainFindings = true;
        conflicts.push(`atom:${atomRef}:${atomJudgment}`);
        accumulatedBasis.negative_verdicts[atomRef] = verdict;
      }
    } else if (isObligation) {
      const obRef = verdict.obligation_ref || key;
      if (!validObligations.has(obRef)) {
        throw new BasisAuditError(`Foreign obligation reference: ${obRef}`, "FOREIGN_REFERENCE");
      }

      const covJudgment = verdict.coverage_judgment as string;
      if (!["covered", "uncovered", "partially_covered"].includes(covJudgment)) {
        throw new BasisAuditError(`Invalid coverage judgment '${covJudgment}' for ${obRef}`, "INVALID_REQUEST");
      }

      const refsResult = CoveringAtomRefsSchema.safeParse(
        verdict.covering_atom_refs === undefined ? [] : verdict.covering_atom_refs,
      );
      if (!refsResult.success) {
        throw new BasisAuditError(
          `Invalid covering atom references for ${obRef}: ${refsResult.error.message}`,
          "INVALID_COVERAGE_REFS",
        );
      }
      const coveringAtomRefs = refsResult.data;
      for (const atRef of coveringAtomRefs) {
        if (!validAtoms.has(atRef)) {
          throw new BasisAuditError(`Obligation ${obRef} references foreign atom: ${atRef}`, "FOREIGN_REFERENCE");
        }
      }

      const originalOb = sourceIRSet.obligations[obRef];
      const isNormativeObligation = Boolean(originalOb &&
        (originalOb.strength === "mandatory" || originalOb.normative_statement));
      if (verdict.disposition === "remainder") {
        const qualifier = isNormativeObligation ? "Normative obligation" : "Obligation";
        throw new BasisAuditError(
          `${qualifier} ${obRef} cannot be discharged by remainder: byte conservation and semantic coverage are distinct`,
          "UNCOVERED_OBLIGATION",
        );
      }
      if (covJudgment === "covered" && coveringAtomRefs.length === 0) {
        throw new BasisAuditError(
          `Covered obligation ${obRef} requires at least one covering atom reference`,
          "UNCOVERED_OBLIGATION",
        );
      }
      if (isNormativeObligation && covJudgment !== "uncovered" && coveringAtomRefs.length === 0) {
        throw new BasisAuditError(
          `Normative obligation ${obRef} requires atom references unless explicitly judged uncovered: byte conservation and semantic coverage are distinct`,
          "UNCOVERED_OBLIGATION",
        );
      }

      if (covJudgment === "covered") {
        accumulatedBasis.coverage_audits[obRef] = {
          obligation_ref: obRef,
          coverage_judgment: "covered",
          covering_atom_refs: coveringAtomRefs,
          disposition: verdict.disposition || "covered_by_atom",
          notes: verdict.notes,
        };
        delete accumulatedBasis.negative_verdicts[obRef];
      } else {
        delete accumulatedBasis.coverage_audits[obRef];
        hasNegativeOrUncertainFindings = true;
        conflicts.push(`obligation:${obRef}:${covJudgment}`);
        accumulatedBasis.negative_verdicts[obRef] = verdict;
      }
    } else if (isSourceUnit) {
      const parsedVerdict = SourceUnitAuditVerdictSchema.safeParse(verdict);
      if (!parsedVerdict.success) {
        throw new BasisAuditError(`Invalid source-unit verdict for '${key}': ${parsedVerdict.error.message}`, "INVALID_SOURCE_UNIT_VERDICT");
      }
      const sourceUnitVerdict: SourceUnitAuditVerdict = parsedVerdict.data;
      const evidence = sourceUnitEvidence.get(key);
      if (!evidence || sourceUnitVerdict.source_unit_ref !== key) {
        throw new BasisAuditError(`Source-unit verdict does not identify '${key}'`, "FOREIGN_REFERENCE");
      }
      if (sourceUnitVerdict.source_unit_sha256 !== evidence.sha256) {
        throw new BasisAuditError(`Source-unit verdict for '${key}' is not bound to the pinned source bytes`, "SOURCE_UNIT_IDENTITY_MISMATCH");
      }
      if (isTrivialRationale(sourceUnitVerdict.rationale)) {
        throw new BasisAuditError(`Source-unit verdict for '${key}' requires a substantive rationale`, "INVALID_RATIONALE");
      }
      if (new Set(sourceUnitVerdict.atom_refs).size !== sourceUnitVerdict.atom_refs.length ||
        new Set(sourceUnitVerdict.obligation_refs).size !== sourceUnitVerdict.obligation_refs.length) {
        throw new BasisAuditError(`Source-unit references must be unique for '${key}'`, "INVALID_SOURCE_UNIT_VERDICT");
      }
      const sourceUnitRefs = sourceUnitMappedRefs(sourceIRSet, key, evidence);
      for (const atomRef of sourceUnitVerdict.atom_refs) {
        if (!validAtoms.has(atomRef)) {
          throw new BasisAuditError(`Source unit '${key}' references foreign atom '${atomRef}'`, "FOREIGN_REFERENCE");
        }
        if (!sourceUnitRefs.atomRefs.has(atomRef)) {
          throw new BasisAuditError(
            `Atom '${atomRef}' is not source-bound to '${key}' in S01`,
            "CROSS_SOURCE_REFERENCE",
          );
        }
      }
      for (const obligationRef of sourceUnitVerdict.obligation_refs) {
        if (!validObligations.has(obligationRef)) {
          throw new BasisAuditError(`Source unit '${key}' references foreign obligation '${obligationRef}'`, "FOREIGN_REFERENCE");
        }
        if (!sourceUnitRefs.obligationRefs.has(obligationRef)) {
          throw new BasisAuditError(
            `Obligation '${obligationRef}' is not source-bound to '${key}' in S01`,
            "CROSS_SOURCE_REFERENCE",
          );
        }
      }

      if (sourceUnitVerdict.disposition === "non_normative" &&
        (sourceUnitRefs.atomRefs.size > 0 || sourceUnitRefs.obligationRefs.size > 0)) {
        throw new BasisAuditError(
          `Source unit '${key}' cannot be non-normative while its S01 atomization contains source-bound components`,
          "SOURCE_UNIT_DISPOSITION_MISMATCH",
        );
      }
      if (sourceUnitVerdict.disposition === "mapped_to_obligations") {
        const atomRefsMatch = sourceUnitVerdict.atom_refs.length === sourceUnitRefs.atomRefs.size &&
          sourceUnitVerdict.atom_refs.every((atomRef) => sourceUnitRefs.atomRefs.has(atomRef));
        const obligationRefsMatch = sourceUnitVerdict.obligation_refs.length === sourceUnitRefs.obligationRefs.size &&
          sourceUnitVerdict.obligation_refs.every((obligationRef) => sourceUnitRefs.obligationRefs.has(obligationRef));
        if (!sourceUnitRefs.exists || !atomRefsMatch || !obligationRefsMatch) {
          throw new BasisAuditError(
            `Source unit '${key}' must account for every source-bound S01 atom and obligation`,
            "INCOMPLETE_SOURCE_UNIT_MAPPING",
          );
        }
      }

      if (sourceUnitVerdict.disposition === "uncovered" || sourceUnitVerdict.disposition === "uncertain") {
        hasNegativeOrUncertainFindings = true;
        conflicts.push(`source-unit:${key}:${sourceUnitVerdict.disposition}`);
        sourceUnitRepairKeys.add(key);
        delete accumulatedBasis.source_unit_audits[key];
        accumulatedBasis.negative_verdicts[key] = sourceUnitVerdict;
      } else {
        const acceptedVerdict: AcceptedSourceUnitAuditVerdict = sourceUnitVerdict;
        accumulatedBasis.source_unit_audits[key] = acceptedVerdict;
        delete accumulatedBasis.negative_verdicts[key];
      }
    }

    const nextVerdictRef = await store.putJson(verdict, "ariadne.basis.verdict");
    accumulatedBasis.verdict_refs[key] = nextVerdictRef;
    if (priorVerdictRef) {
      accumulatedBasis.supersessions.push({
        prior_ref: priorVerdictRef,
        new_ref: nextVerdictRef,
        reason: submission.rationale || "superseded_by_submission",
      });
      invalidatedRefs.push(`verdict:${key}`);
    }

    resolvedKeys.add(key);
  }

  if (supersededRepairObligationIds.size > 0) {
    runStatus.pending_obligations = runStatus.pending_obligations.filter(
      (obligation) => !supersededRepairObligationIds.has(obligation.id),
    );
  }

  // A superseding judgment changes the accepted basis lineage. Retire its previous
  // aggregate and every exact downstream consumer before publishing the replacement.
  if (supersedesSet.size > 0) {
    const aggregateRoot = runStatus.stage_roots.S02_accumulated ? "S02_accumulated" : "S02";
    const invalidation = invalidateRootAndDependents(
      runStatus,
      aggregateRoot,
      `basis-verdict-supersession:${submissionDigest}`,
    );
    reopenInvalidatedResults(runStatus, invalidation);
    invalidatedRefs.push(...invalidation.invalidated_results.map((entry) => entry.result_ref));
  }

  // Save accumulated basis state to CAS
  const accumulatedDigest = await store.putJson(accumulatedBasis, "ariadne.basis.accumulated");
  runStatus.stage_roots.S02_accumulated = accumulatedDigest;
  recordResultDependencies(runStatus, accumulatedDigest, [
    s01Root,
    "root:S02_request",
    ...(runStatus.stage_roots.S00 ? ["root:S00"] : []),
    ...Object.values(accumulatedBasis.verdict_refs),
    "rubric:basis-audit:v1",
  ]);

  if (!runStatus.accepted_submissions) {
    runStatus.accepted_submissions = [];
  }
  runStatus.accepted_submissions.push(submissionDigest);

  const pendingAtoms = Array.from(validAtoms).filter((atomRef) => !accumulatedBasis.atom_audits[atomRef]);
  const pendingObligations = Array.from(validObligations).filter((obligationRef) =>
    !accumulatedBasis.coverage_audits[obligationRef] ||
    accumulatedBasis.coverage_audits[obligationRef].coverage_judgment !== "covered",
  );
  const pendingSourceUnits = Array.from(validSourceUnits).filter((sourceUnitRef) =>
    !isSourceUnitAuditComplete(accumulatedBasis.source_unit_audits[sourceUnitRef], accumulatedBasis.coverage_audits),
  );
  const remainingPendingKeys = [...pendingAtoms, ...pendingObligations, ...pendingSourceUnits];
  // Supersession invalidates downstream results and clears next_request. Restore
  // the still-current S02 request so outstanding and repaired scopes can resume.
  if (runStatus.next_request?.stage !== "S02") {
    runStatus.next_request = {
      ...currentRequestSet.request,
      run_revision: runStatus.run_revision,
      pending_keys: remainingPendingKeys,
    };
  }
  const resolvedBasisScopeKeys = new Set<string>();
  for (const atomRef of validAtoms) {
    const audit = accumulatedBasis.atom_audits[atomRef];
    if (audit?.atomicity_judgment === "accepted" && audit.within_source_independence.is_independent) {
      resolvedBasisScopeKeys.add(atomRef);
    }
  }
  for (const obligationRef of validObligations) {
    if (accumulatedBasis.coverage_audits[obligationRef]?.coverage_judgment === "covered") {
      resolvedBasisScopeKeys.add(obligationRef);
    }
  }
  for (const sourceUnitRef of validSourceUnits) {
    if (isSourceUnitAuditComplete(accumulatedBasis.source_unit_audits[sourceUnitRef], accumulatedBasis.coverage_audits)) {
      resolvedBasisScopeKeys.add(sourceUnitRef);
    }
  }
  runStatus.pending_obligations = runStatus.pending_obligations.filter((ob) =>
    !(ob.stage === "S02" && resolvedBasisScopeKeys.has(ob.scope_key)));

  // If there are negative or uncertain findings, prepare explicit repair obligations and halt S02 advance
  if (hasNegativeOrUncertainFindings || Object.keys(accumulatedBasis.negative_verdicts).length > 0) {
    for (const conflict of conflicts) {
      if (conflict.startsWith("source-unit:")) continue;
      const obligationId = `ob:repair:${conflict}`;
      if (runStatus.pending_obligations.some((obligation) => obligation.id === obligationId)) continue;
      runStatus.pending_obligations.push({
        id: obligationId,
        stage: "S02",
        scope_key: conflict,
        requirement_ids: ["R02"],
        claim_ref: `clm:repair:${conflict}`,
        required_method: "semantic-repair",
        minimum_evidence: "split_merge_coverage_repair",
        reason: `Negative/uncertain basis audit finding requires repair: ${conflict}`,
      });
    }
    for (const sourceUnitRef of sourceUnitRepairKeys) {
      const obligationId = `ob:repair:source-unit:${computeCanonicalDigest(sourceUnitRef, "ariadne.basis.source_unit.repair").slice(0, 16)}`;
      if (runStatus.pending_obligations.some((obligation) => obligation.id === obligationId)) continue;
      runStatus.pending_obligations.push({
        id: obligationId,
        stage: "S02",
        scope_key: sourceUnitRef,
        requirement_ids: ["R02"],
        claim_ref: `clm:source-unit-coverage:${sourceUnitRef}`,
        required_method: "semantic-repair",
        minimum_evidence: "source_unit_coverage_repair",
        reason: `Source unit '${sourceUnitRef}' contains uncovered or uncertain normative material`,
      });
    }

    runStatus.stage = "S01";
    runStatus.status = "awaiting_judgment";
    if (runStatus.next_request?.stage === "S02") {
      runStatus.next_request = { ...runStatus.next_request, pending_keys: remainingPendingKeys };
    }
    await store.saveRunStatus(runStatus);

    return {
      accepted_submission_ref: submissionDigest,
      resolved_keys: Array.from(resolvedKeys),
      pending_keys: remainingPendingKeys,
      conflicts,
      invalidated_refs: invalidatedRefs,
      next_requests: runStatus.next_request ? [runStatus.next_request] : [],
      stage_status: "incomplete",
    };
  }

  // Check if every atom, obligation, and pinned source unit has an accepted audit.
  const allAtomsAudited = Array.from(validAtoms).every((a) => accumulatedBasis.atom_audits[a] !== undefined);
  const allObligationsCovered = Array.from(validObligations).every(
    (o) => accumulatedBasis.coverage_audits[o] !== undefined && accumulatedBasis.coverage_audits[o].coverage_judgment === "covered",
  );
  const allSourceUnitsReviewed = Array.from(validSourceUnits).every((sourceUnitRef) =>
    isSourceUnitAuditComplete(accumulatedBasis.source_unit_audits[sourceUnitRef], accumulatedBasis.coverage_audits),
  );

  const nextRequests: WorkRequest[] = [];

  if (allAtomsAudited && allObligationsCovered && allSourceUnitsReviewed && Object.keys(accumulatedBasis.negative_verdicts).length === 0) {
    const atomSetRoot = computeCanonicalDigest(sourceIRSet.atoms, "ariadne.basis.atom_set");
    const acceptedBasis: AcceptedBasis = {
      basis_ref: `basis:${computeCanonicalDigest({
        source_ir_root: s01Root,
        request_id: currentRequestId,
        accepted_verdict_refs: Object.entries(accumulatedBasis.verdict_refs).sort(([left], [right]) => left.localeCompare(right)),
      }, "ariadne.basis.accepted.ref")}`,
      atom_set_root: atomSetRoot,
      atom_audits: accumulatedBasis.atom_audits,
      obligation_coverage: accumulatedBasis.coverage_audits,
      source_unit_audits: accumulatedBasis.source_unit_audits,
      within_source_independence_verified: true,
      whole_source_coverage_verified: true,
      total_atoms: validAtoms.size,
      total_obligations: validObligations.size,
      total_source_units: validSourceUnits.size,
    };

    const s02StageRoot = await store.putJson(acceptedBasis, "ariadne.basis.accepted");
    runStatus.stage_roots.S02 = s02StageRoot;
    recordResultDependencies(runStatus, s02StageRoot, [
      s01Root,
      "root:S02_request",
      "root:S02_accumulated",
      ...(runStatus.stage_roots.S00 ? ["root:S00"] : []),
      "rubric:basis-audit:v1",
    ]);
    runStatus.stage = "S02";
    runStatus.status = "advanced";

    // Prepare S03 next request (relations / comparison scope)
    const atomList = Object.keys(sourceIRSet.atoms);
    const comparisonPairs: string[] = [];
    for (let i = 0; i < atomList.length; i++) {
      for (let j = i + 1; j < atomList.length; j++) {
        comparisonPairs.push(`${atomList[i]}::${atomList[j]}`);
      }
    }

    const s03Request: WorkRequest = {
      request_id: computeCanonicalDigest(
        {
          run_id: runStatus.run_id,
          stage: "S03",
          kind: "relations",
          basis_root: s02StageRoot,
        },
        "ariadne.work.request",
      ),
      run_id: runStatus.run_id,
      run_revision: `rev-${Date.now()}`,
      stage: "S03",
      kind: "relations",
      scope: comparisonPairs,
      pending_keys: comparisonPairs,
      expected_schema: "AcceptedSharedCore",
      hard_constraints: [
        "Complete pair/block cell accounting",
        "Dispositions into shared, delta, mode, source-only, or conflict",
        "No lexical threshold or Top-K scope exclusion",
      ],
      created_at: new Date().toISOString(),
    };

    runStatus.next_request = s03Request;
    nextRequests.push(s03Request);

    // Add S03 pending obligations
    runStatus.pending_obligations.push({
      id: `ob:s03:complete_scope`,
      stage: "S03",
      scope_key: "comparison_scope",
      requirement_ids: ["R03"],
      claim_ref: "clm:relations:complete_scope",
      required_method: "external-relation-judgment",
      minimum_evidence: "complete_triangular_matrix",
      reason: "Account for all comparison cells across accepted basis atoms",
    });

    await store.saveRunStatus(runStatus);

    return {
      accepted_submission_ref: submissionDigest,
      resolved_keys: Array.from(resolvedKeys),
      pending_keys: [],
      conflicts: [],
      invalidated_refs: invalidatedRefs,
      next_requests: nextRequests,
      stage_status: "advanced",
    };
  }

  // Still accumulating
  runStatus.stage = "S01";
  runStatus.status = "awaiting_judgment";
  if (runStatus.next_request) {
    runStatus.next_request = {
      ...runStatus.next_request,
      pending_keys: remainingPendingKeys,
    };
  }
  await store.saveRunStatus(runStatus);

  return {
    accepted_submission_ref: submissionDigest,
    resolved_keys: Array.from(resolvedKeys),
    pending_keys: remainingPendingKeys,
    conflicts: [],
    invalidated_refs: invalidatedRefs,
    next_requests: runStatus.next_request ? [runStatus.next_request] : [],
    stage_status: "accumulating",
  };
}

export async function continueBasisAudit(
  runStatus: RunStatus,
  store: AnalysisArtifactStore,
): Promise<RunStatus> {
  if (runStatus.stage_roots.S02) {
    runStatus.stage = "S02";
    runStatus.status = "advanced";
  } else {
    runStatus.stage = "S01";
    runStatus.status = "awaiting_judgment";
  }
  await store.saveRunStatus(runStatus);
  return runStatus;
}
