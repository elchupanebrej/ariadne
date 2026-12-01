import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { readSnapshotArchiveFiles } from "../extraction/decomposition.js";
import { DEFAULT_METIS_STORAGE_DIR, resolveSnapshotDirectory } from "../ingestion/storage.js";
import { computeCanonicalDigest, computeRawDigest } from "./canonical-serialization.js";
import { isAtomizationSourceUnit, sourceUnitRef } from "./inventory.js";
import {
  BASIS_DIMENSIONS,
  RELATIONSHIP_KINDS,
  SourceUnitAtomizationVerdictSchema,
  SourceUnitAuditEvidenceSchema,
  type AnalysisArtifactStore,
  type AtomizationWorkSubmission,
  type AtomizationEvidenceChunk,
  type ComponentDefinitionV2,
  type Digest,
  type PendingObligation,
  type RunStatus,
  type SkillAtomizationVerdict,
  type SkillEvidenceChunk,
  type SourceUnitAtomizationVerdict,
  type SourceUnitAuditEvidence,
  type SourceUnitEvidenceChunk,
  type SourceIRSet,
  type SourceObligation,
  type SourceSpan,
  type SubmitResult,
  type WorkRequest,
  type WorkRequestSet,
  type WorkSubmission,
} from "./types.js";
import { invalidateRootAndDependents, recordResultDependencies, reopenInvalidatedResults } from "./invalidation.js";

export class AtomizationError extends Error {
  constructor(
    message: string,
    readonly code:
      | "INVALID_REQUEST"
      | "DUPLICATE_KEY"
      | "VERDICT_CONFLICT"
      | "FOREIGN_REFERENCE"
      | "INVALID_SPAN"
      | "INVALID_SUPERSESSION"
      | "INVALID_SOURCE_UNIT_VERDICT"
      | "SOURCE_UNIT_IDENTITY_MISMATCH"
      | "SOURCE_SNAPSHOT_MISMATCH" = "INVALID_REQUEST",
  ) {
    super(message);
    this.name = "AtomizationError";
  }
}

async function pinnedSourceVectorDigest(runStatus: RunStatus, store: AnalysisArtifactStore): Promise<string | undefined> {
  const s00Root = runStatus.stage_roots.S00;
  if (!s00Root) return undefined;
  const s00 = await store.getJson<{ source_vector_digest?: string }>(s00Root);
  return s00?.source_vector_digest;
}

async function sourceVectorDependencies(runStatus: RunStatus, store: AnalysisArtifactStore): Promise<string[]> {
  const digest = await pinnedSourceVectorDigest(runStatus, store);
  return digest ? [`source-vector:${digest}`] : [];
}

function sourceRevisionDependencies(runStatus: RunStatus): string[] {
  return runStatus.sources.map((source) =>
    `source:${source.framework_id}:${source.commit_sha}:${source.snapshot_digest}`,
  );
}

function sourceUnitAtomizationDependency(sourceUnitRef: string): string {
  return `source-unit-atomization:${sourceUnitRef}`;
}

function atomizationDependency(scopeKey: string): string {
  return scopeKey.startsWith("source_unit:")
    ? sourceUnitAtomizationDependency(scopeKey)
    : `atomization:${scopeKey}`;
}

function sourceUnitBytes(data: SourceUnitAuditEvidence): Buffer {
  const bytes = data.content_encoding === "utf8"
    ? Buffer.from(data.content, "utf8")
    : Buffer.from(data.content, "base64");
  const contentIsCanonical = data.content_encoding === "utf8"
    ? bytes.toString("utf8") === data.content
    : bytes.toString("base64") === data.content;
  if (!contentIsCanonical || bytes.byteLength !== data.byte_size || computeRawDigest(bytes) !== data.sha256) {
    throw new AtomizationError(
      `Pinned source-unit content does not match its exact byte size/hash for '${data.path}'`,
      "SOURCE_SNAPSHOT_MISMATCH",
    );
  }
  return bytes;
}

function expectedSourceRef(data: SourceUnitAuditEvidence, startByte: number, endByte: number): string {
  return `src:${data.commit_sha.slice(0, 8)}:${data.sha256.slice(0, 16)}:${startByte}_${endByte}`;
}

function validateSourceUnitSpan(
  span: SourceSpan,
  data: SourceUnitAuditEvidence,
  bytes: Buffer,
): void {
  const [startByte, endByte] = span.byte_range;
  if (!Number.isInteger(startByte) || !Number.isInteger(endByte) || startByte < 0 || endByte <= startByte || endByte > bytes.byteLength) {
    throw new AtomizationError(`Invalid byte range in source-unit span ${span.source_ref}`, "INVALID_SPAN");
  }
  if (span.path !== data.path || span.file_hash !== data.sha256 || span.source_ref !== expectedSourceRef(data, startByte, endByte)) {
    throw new AtomizationError(`Source-unit span identity does not match pinned path/hash/range for '${data.path}'`, "INVALID_SPAN");
  }
  if (data.content_encoding === "utf8") {
    const spanBytes = bytes.subarray(startByte, endByte);
    if (!Buffer.from(spanBytes.toString("utf8"), "utf8").equals(spanBytes)) {
      throw new AtomizationError(`Source-unit span ${span.source_ref} splits or contains invalid UTF-8 bytes`, "INVALID_SPAN");
    }
  }
}

function validateSourceUnitVerdict(
  sourceUnitRefValue: string,
  rawVerdict: unknown,
  evidence: SourceUnitEvidenceChunk,
): SourceUnitAtomizationVerdict {
  const parsed = SourceUnitAtomizationVerdictSchema.safeParse(rawVerdict);
  if (!parsed.success) {
    throw new AtomizationError(
      `Invalid source-unit atomization verdict for '${sourceUnitRefValue}': ${parsed.error.message}`,
      "INVALID_SOURCE_UNIT_VERDICT",
    );
  }
  const verdict = parsed.data;
  if (verdict.source_unit_ref !== sourceUnitRefValue || verdict.source_unit_ref !== evidence.scope_key) {
    throw new AtomizationError(`Source-unit verdict does not identify '${sourceUnitRefValue}'`, "FOREIGN_REFERENCE");
  }
  if (verdict.source_unit_sha256 !== evidence.data.sha256) {
    throw new AtomizationError(`Source-unit verdict for '${sourceUnitRefValue}' is not bound to pinned bytes`, "SOURCE_UNIT_IDENTITY_MISMATCH");
  }
  if (sourceUnitRef(evidence.data.framework_id, evidence.data.path) !== sourceUnitRefValue) {
    throw new AtomizationError(`Source-unit evidence key does not match its pinned framework/path`, "FOREIGN_REFERENCE");
  }
  const bytes = sourceUnitBytes(evidence.data);
  for (const atom of verdict.atoms) {
    for (const span of atom.spans) validateSourceUnitSpan(span, evidence.data, bytes);
  }
  for (const obligation of verdict.obligations) {
    if (obligation.skill_membership !== sourceUnitRefValue) {
      throw new AtomizationError(`Source-unit obligation '${obligation.ref}' has a foreign membership`, "FOREIGN_REFERENCE");
    }
    for (const span of obligation.spans) validateSourceUnitSpan(span, evidence.data, bytes);
  }
  const boundRefKeys = (verdict.source_bound_refs ?? []).map((boundRef) => `${boundRef.kind}:${boundRef.ref}`);
  if (new Set(boundRefKeys).size !== boundRefKeys.length) {
    throw new AtomizationError(`Source-unit canonical refs must be unique for '${sourceUnitRefValue}'`, "DUPLICATE_KEY");
  }
  for (const boundRef of verdict.source_bound_refs ?? []) {
    for (const span of boundRef.spans) validateSourceUnitSpan(span, evidence.data, bytes);
  }
  const atomRefs = verdict.atoms.map((atom) => atom.ref);
  const obligationRefs = verdict.obligations.map((obligation) => obligation.ref);
  if (new Set(atomRefs).size !== atomRefs.length || new Set(obligationRefs).size !== obligationRefs.length) {
    throw new AtomizationError(`Source-unit component refs must be unique for '${sourceUnitRefValue}'`, "DUPLICATE_KEY");
  }
  const ownAtomRefs = new Set(atomRefs);
  const ownObligationRefs = new Set(obligationRefs);
  if ((verdict.source_bound_refs ?? []).some((boundRef) =>
    boundRef.kind === "atom" ? ownAtomRefs.has(boundRef.ref) : ownObligationRefs.has(boundRef.ref))) {
    throw new AtomizationError(`Source-unit refs cannot duplicate owned definitions for '${sourceUnitRefValue}'`, "DUPLICATE_KEY");
  }
  return verdict;
}

function spanIdentity(span: SourceSpan): string {
  return `${span.source_ref}\u0000${span.path}\u0000${span.file_hash}\u0000${span.byte_range[0]}_${span.byte_range[1]}`;
}

export function rebuildSourceIRComponentsFromVerdicts(sourceIRSet: SourceIRSet, requireCompleteBindings = false): void {
  const atoms: SourceIRSet["atoms"] = {};
  const obligations: SourceIRSet["obligations"] = {};
  const addAtom = (atom: ComponentDefinitionV2) => {
    if (atoms[atom.ref]) throw new AtomizationError(`Duplicate atom reference across source memberships: ${atom.ref}`, "DUPLICATE_KEY");
    atoms[atom.ref] = { ...atom, spans: [...atom.spans] };
  };
  const addObligation = (obligation: SourceObligation) => {
    if (obligations[obligation.ref]) throw new AtomizationError(`Duplicate obligation reference across source memberships: ${obligation.ref}`, "DUPLICATE_KEY");
    obligations[obligation.ref] = { ...obligation, spans: [...obligation.spans] };
  };

  for (const verdict of Object.values(sourceIRSet.skills)) {
    for (const atom of verdict.atoms) addAtom(atom);
    for (const obligation of verdict.obligations) addObligation(obligation);
  }
  for (const verdict of Object.values(sourceIRSet.source_unit_verdicts ?? {})) {
    for (const atom of verdict.atoms) addAtom(atom);
    for (const obligation of verdict.obligations) addObligation(obligation);
  }

  for (const verdict of Object.values(sourceIRSet.source_unit_verdicts ?? {})) {
    for (const boundRef of verdict.source_bound_refs ?? []) {
      const skill = sourceIRSet.skills[boundRef.skill_id];
      const canonicalRefExists = boundRef.kind === "atom"
        ? skill?.atoms.some((atom) => atom.ref === boundRef.ref)
        : skill?.obligations.some((obligation) => obligation.ref === boundRef.ref);
      const target = boundRef.kind === "atom" ? atoms[boundRef.ref] : obligations[boundRef.ref];
      if (!canonicalRefExists || !target) {
        if (skill || requireCompleteBindings) {
          throw new AtomizationError(
            `Source-unit ref '${boundRef.ref}' does not resolve to a canonical ${boundRef.kind} in skill '${boundRef.skill_id}'`,
            "FOREIGN_REFERENCE",
          );
        }
        continue;
      }
      const spansByIdentity = new Map(target.spans.map((span) => [spanIdentity(span), span]));
      for (const span of boundRef.spans) spansByIdentity.set(spanIdentity(span), span);
      target.spans = [...spansByIdentity.values()];
    }
  }

  sourceIRSet.atoms = atoms;
  sourceIRSet.obligations = obligations;
}

function extractSpans(content: string, path: string, fileHash: Digest, commitSha: string): {
  frontmatterSpan: SourceSpan;
  sections: Array<{ title: string; span: SourceSpan; content: string }>;
} {
  const buffer = Buffer.from(content, "utf8");
  const lines = content.split("\n");

  let frontmatterEndIndex = 0;
  let frontmatterEndByte = 0;
  if (content.startsWith("---")) {
    const secondDash = content.indexOf("\n---", 3);
    if (secondDash !== -1) {
      frontmatterEndIndex = secondDash + 4; // include newline and ---
      frontmatterEndByte = Buffer.byteLength(content.slice(0, frontmatterEndIndex), "utf8");
    }
  }

  const frontmatterSpan: SourceSpan = {
    source_ref: `src:${commitSha.slice(0, 8)}:${fileHash.slice(0, 16)}:0_${frontmatterEndByte}`,
    path,
    file_hash: fileHash,
    byte_range: [0, frontmatterEndByte],
    role: "frontmatter",
  };

  const sections: Array<{ title: string; span: SourceSpan; content: string }> = [];
  const headingRegex = /^(#{1,6})\s+(.+)$/gm;
  let match: RegExpExecArray | null;
  const matches: Array<{ title: string; index: number }> = [];

  while ((match = headingRegex.exec(content)) !== null) {
    matches.push({ title: match[2].trim(), index: match.index });
  }

  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const nextIndex = i + 1 < matches.length ? matches[i + 1].index : content.length;
    const startByte = Buffer.byteLength(content.slice(0, cur.index), "utf8");
    const endByte = Buffer.byteLength(content.slice(0, nextIndex), "utf8");
    const sectionText = content.slice(cur.index, nextIndex);

    sections.push({
      title: cur.title,
      span: {
        source_ref: `src:${commitSha.slice(0, 8)}:${fileHash.slice(0, 16)}:${startByte}_${endByte}`,
        path,
        file_hash: fileHash,
        byte_range: [startByte, endByte],
        role: "section",
      },
      content: sectionText,
    });
  }

  // If no sections found, treat whole body as single section
  if (sections.length === 0) {
    const bodyStartByte = frontmatterEndByte;
    const bodyEndByte = buffer.length;
    sections.push({
      title: "Body",
      span: {
        source_ref: `src:${commitSha.slice(0, 8)}:${fileHash.slice(0, 16)}:${bodyStartByte}_${bodyEndByte}`,
        path,
        file_hash: fileHash,
        byte_range: [bodyStartByte, bodyEndByte],
        role: "body",
      },
      content: content.slice(frontmatterEndIndex),
    });
  }

  return { frontmatterSpan, sections };
}

export async function prepareAtomizationRequest(
  runStatus: RunStatus,
  store: AnalysisArtifactStore,
  options: { storageRoot?: string } = {},
): Promise<WorkRequestSet<AtomizationEvidenceChunk>> {
  const storageRoot = options.storageRoot || DEFAULT_METIS_STORAGE_DIR;
  const evidenceChunks: Record<string, AtomizationEvidenceChunk> = {};
  const allSkillIds: string[] = [];
  const allSourceUnitRefs: string[] = [];

  for (const source of runStatus.sources) {
    const snapshotDir = resolveSnapshotDirectory(storageRoot, source.framework_id, source.commit_sha);
    const manifestPath = join(snapshotDir, "snapshot-manifest.json");
    const tarPath = join(snapshotDir, "source.tar");

    const manifestBytes = await readFile(manifestPath);
    const rawManifest = JSON.parse(manifestBytes.toString("utf8"));
    const filesMap = await readSnapshotArchiveFiles(tarPath, rawManifest);

    const inventory = runStatus.inventories[source.framework_id];
    if (!inventory) continue;

    for (const skill of inventory.skills) {
      allSkillIds.push(skill.skill_id);
      const fileBytes = filesMap.get(skill.primary_path);
      if (!fileBytes) {
        throw new AtomizationError(`Missing skill archive content: ${skill.primary_path}`);
      }

      const content = fileBytes.toString("utf8");
      const fileHash = computeRawDigest(fileBytes);
      const { frontmatterSpan, sections } = extractSpans(content, skill.primary_path, fileHash, source.commit_sha);

      const chunk: SkillEvidenceChunk = {
        skill_id: skill.skill_id,
        framework_id: source.framework_id,
        commit_sha: source.commit_sha,
        path: skill.primary_path,
        file_hash: fileHash,
        frontmatter_span: frontmatterSpan,
        sections,
        raw_content: content,
      };

      const chunkDigest = await store.putJson(chunk, "ariadne.evidence.skill_chunk");
      evidenceChunks[skill.skill_id] = chunk;
    }

    for (const file of inventory.files.filter(isAtomizationSourceUnit)) {
      const fileBytes = filesMap.get(file.path);
      if (!fileBytes || fileBytes.byteLength !== file.byte_size || computeRawDigest(fileBytes) !== file.sha256) {
        throw new AtomizationError(`Source-unit archive bytes do not match pinned inventory: ${file.path}`, "SOURCE_SNAPSHOT_MISMATCH");
      }
      const decoded = fileBytes.toString("utf8");
      const isUtf8 = Buffer.from(decoded, "utf8").equals(fileBytes);
      const unitRef = sourceUnitRef(source.framework_id, file.path);
      const data = SourceUnitAuditEvidenceSchema.parse({
        framework_id: source.framework_id,
        commit_sha: source.commit_sha,
        path: file.path,
        kind: file.kind,
        git_mode: file.git_mode,
        byte_size: fileBytes.byteLength,
        sha256: file.sha256,
        content_encoding: isUtf8 ? "utf8" : "base64",
        content: isUtf8 ? decoded : fileBytes.toString("base64"),
      }) satisfies SourceUnitAuditEvidence;
      const chunk: SourceUnitEvidenceChunk = {
        scope_key: unitRef,
        kind: "source_unit",
        data,
      };
      await store.putJson(chunk, "ariadne.evidence.source_unit_chunk");
      evidenceChunks[unitRef] = chunk;
      allSourceUnitRefs.push(unitRef);
    }
  }

  const accumulatedIR = runStatus.stage_roots.S01_accumulated
    ? await store.getJson<SourceIRSet>(runStatus.stage_roots.S01_accumulated)
    : null;
  const scope = [...allSkillIds, ...allSourceUnitRefs];
  const resolvedKeys = new Set([
    ...Object.keys(accumulatedIR?.skills ?? {}),
    ...Object.keys(accumulatedIR?.source_unit_verdicts ?? {}),
  ]);
  const pendingKeys = scope.filter((key) => !resolvedKeys.has(key));

  const requestId = computeCanonicalDigest({
    run_id: runStatus.run_id,
    stage: "S01",
    kind: "atomization",
    scope,
    pending_keys: pendingKeys,
  }, "ariadne.work.request");

  const now = new Date().toISOString();
  const request: WorkRequest = {
    request_id: requestId,
    run_id: runStatus.run_id,
    run_revision: runStatus.run_revision,
    stage: "S01",
    kind: "atomization",
    scope,
    pending_keys: pendingKeys,
    expected_schema: "SourceIRAtomizationProposal",
    hard_constraints: [
      "No category assignment alone as proof of atomicity",
      "Conserve all source spans and text",
      "Explicit responsibility and dependency boundaries",
    ],
    created_at: now,
  };

  const workRequestSet: WorkRequestSet<AtomizationEvidenceChunk> = {
    request,
    evidence_chunks: evidenceChunks,
  };

  const setDigest = await store.putJson(workRequestSet, "ariadne.work.request_set");
  runStatus.next_request = request;
  runStatus.stage_roots.S01_request = setDigest;
  recordResultDependencies(runStatus, setDigest, [
    ...(runStatus.stage_roots.S00 ? ["root:S00"] : []),
    ...await sourceVectorDependencies(runStatus, store),
    ...sourceRevisionDependencies(runStatus),
    "rubric:atomization:v1",
  ]);
  await store.saveRunStatus(runStatus);

  return workRequestSet;
}

export async function showAtomizationRequest(
  requestId: string,
  store: AnalysisArtifactStore,
  page = 1,
  pageSize = 10,
): Promise<{
  request: WorkRequest;
  page: number;
  total_pages: number;
  total_items: number;
  items: AtomizationEvidenceChunk[];
}> {
  // Find run and work request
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
    throw new AtomizationError(`WorkRequest '${requestId}' not found`, "INVALID_REQUEST");
  }

  const setDigest = targetRunStatus.stage_roots.S01_request;
  const set = setDigest ? await store.getJson<WorkRequestSet<AtomizationEvidenceChunk>>(setDigest) : null;
  const allChunks = set ? Object.values(set.evidence_chunks) : [];

  const totalItems = allChunks.length;
  const totalPages = Math.ceil(totalItems / pageSize) || 1;
  const startIdx = (page - 1) * pageSize;
  const items = allChunks.slice(startIdx, startIdx + pageSize);

  return {
    request: foundRequest,
    page,
    total_pages: totalPages,
    total_items: totalItems,
    items,
  };
}

export async function submitAtomization(
  runStatus: RunStatus,
  submission: WorkSubmission | AtomizationWorkSubmission,
  store: AnalysisArtifactStore,
): Promise<SubmitResult> {
  const pendingRequest = runStatus.next_request;
  if (!pendingRequest || pendingRequest.request_id !== submission.request_id) {
    throw new AtomizationError(
      `Submission request_id '${submission.request_id}' does not match pending request '${pendingRequest?.request_id}'`,
      "INVALID_REQUEST",
    );
  }

  // Idempotency check: hash submission payload
  const submissionDigest = computeCanonicalDigest(submission, "ariadne.submission");
  const submissionsRecordKey = `submission_${submissionDigest}`;
  if (runStatus.stage_roots[submissionsRecordKey]) {
    const priorResultDigest = runStatus.stage_roots[submissionsRecordKey];
    const priorResult = await store.getJson<SubmitResult>(priorResultDigest);
    if (priorResult) return priorResult;
  }

  const validScope = new Set(pendingRequest.scope);
  const requestRoot = runStatus.stage_roots.S01_request;
  const requestSet = requestRoot
    ? await store.getJson<WorkRequestSet<AtomizationEvidenceChunk>>(requestRoot)
    : null;
  if (!requestSet || requestSet.request.request_id !== pendingRequest.request_id) {
    throw new AtomizationError("Pinned S01 atomization evidence is unavailable or stale", "INVALID_REQUEST");
  }
  const sourceUnitEvidence = new Map<string, SourceUnitEvidenceChunk>();
  for (const [scopeKey, chunk] of Object.entries(requestSet.evidence_chunks)) {
    if ("kind" in chunk && chunk.kind === "source_unit") {
      if (scopeKey !== chunk.scope_key || !validScope.has(scopeKey)) {
        throw new AtomizationError(`Source-unit evidence key is outside the pinned S01 scope: ${scopeKey}`, "FOREIGN_REFERENCE");
      }
      sourceUnitEvidence.set(scopeKey, chunk);
    }
  }
  for (const scopeKey of validScope) {
    if (scopeKey.startsWith("source_unit:") && !sourceUnitEvidence.has(scopeKey)) {
      throw new AtomizationError(`Pinned S01 request is missing source-unit evidence for '${scopeKey}'`, "INVALID_REQUEST");
    }
  }
  const resolvedKeys = new Set<string>();
  const conflicts: string[] = [];
  const invalidatedRefs: string[] = [];

  // Load existing SourceIRSet if available
  let sourceIRSet: SourceIRSet = {
    skills: {},
    source_unit_verdicts: {},
    atoms: {},
    obligations: {},
    supersessions: [],
  };

  const existingIRDigest = runStatus.stage_roots.S01_accumulated;
  if (existingIRDigest) {
    const loaded = await store.getJson<SourceIRSet>(existingIRDigest);
    if (loaded) sourceIRSet = loaded;
  }
  sourceIRSet.source_vector_digest ??= await pinnedSourceVectorDigest(runStatus, store);
  sourceIRSet.source_unit_verdicts ??= {};
  sourceIRSet.verdict_refs ??= {};
  sourceIRSet.supersessions ??= [];

  const incomingKeys = Object.keys(submission.verdicts);
  const submittedSupersessionRefs = submission.supersedes || [];
  const supersedesSet = new Set(submittedSupersessionRefs);
  if (supersedesSet.size !== submittedSupersessionRefs.length) {
    throw new AtomizationError("Supersession references must be unique", "INVALID_SUPERSESSION");
  }
  const currentSupersessionRefs = new Set<string>();
  for (const scopeKey of incomingKeys) {
    const existingVerdict = sourceUnitEvidence.has(scopeKey)
      ? sourceIRSet.source_unit_verdicts[scopeKey]
      : sourceIRSet.skills[scopeKey];
    if (!existingVerdict) continue;
    const currentRef = sourceIRSet.verdict_refs[scopeKey];
    if (!currentRef) {
      throw new AtomizationError(
        `Accepted verdict for '${scopeKey}' has no immutable reference to supersede`,
        "INVALID_SUPERSESSION",
      );
    }
    if (!supersedesSet.has(currentRef)) {
      throw new AtomizationError(
        `Verdict for '${scopeKey}' already exists; supersedes must include its exact accepted verdict reference`,
        "VERDICT_CONFLICT",
      );
    }
    currentSupersessionRefs.add(currentRef);
  }
  for (const ref of supersedesSet) {
    if (!currentSupersessionRefs.has(ref)) {
      throw new AtomizationError(
        `Supersession reference '${ref}' is stale or does not identify an incoming accepted verdict`,
        "INVALID_SUPERSESSION",
      );
    }
  }

  const seenInSubmission = new Set<string>();
  const incomingKeySet = new Set(incomingKeys);

  for (const scopeKey of incomingKeys) {
    if (seenInSubmission.has(scopeKey)) {
      throw new AtomizationError(`Duplicate key in submission: ${scopeKey}`, "DUPLICATE_KEY");
    }
    seenInSubmission.add(scopeKey);

    if (!validScope.has(scopeKey)) {
      throw new AtomizationError(`Foreign key not in declared scope: ${scopeKey}`, "FOREIGN_REFERENCE");
    }

    if (sourceUnitEvidence.has(scopeKey)) {
      const evidence = sourceUnitEvidence.get(scopeKey)!;
      const verdict = validateSourceUnitVerdict(scopeKey, submission.verdicts[scopeKey], evidence);
      const previousVerdict = sourceIRSet.source_unit_verdicts[scopeKey];
      const priorVerdictRef = previousVerdict ? sourceIRSet.verdict_refs[scopeKey] : undefined;
      const replacedAtomRefs = new Set(previousVerdict?.atoms.map((atom) => atom.ref) ?? []);
      const replacedObligationRefs = new Set(previousVerdict?.obligations.map((obligation) => obligation.ref) ?? []);
      for (const atom of verdict.atoms) {
        if (sourceIRSet.atoms[atom.ref] && !replacedAtomRefs.has(atom.ref)) {
          throw new AtomizationError(`Duplicate atom reference across source memberships: ${atom.ref}`, "DUPLICATE_KEY");
        }
      }
      for (const obligation of verdict.obligations) {
        if (sourceIRSet.obligations[obligation.ref] && !replacedObligationRefs.has(obligation.ref)) {
          throw new AtomizationError(`Duplicate obligation reference across source memberships: ${obligation.ref}`, "DUPLICATE_KEY");
        }
      }
      for (const atomRef of replacedAtomRefs) delete sourceIRSet.atoms[atomRef];
      for (const obligationRef of replacedObligationRefs) delete sourceIRSet.obligations[obligationRef];

      sourceIRSet.source_unit_verdicts[scopeKey] = verdict;
      for (const atom of verdict.atoms) sourceIRSet.atoms[atom.ref] = atom;
      for (const obligation of verdict.obligations) sourceIRSet.obligations[obligation.ref] = obligation;

      const nextVerdictRef = await store.putJson(verdict, "ariadne.atomization.source_unit_verdict");
      sourceIRSet.verdict_refs[scopeKey] = nextVerdictRef;
      if (priorVerdictRef) {
        sourceIRSet.supersessions.push({
          prior_ref: priorVerdictRef,
          new_ref: nextVerdictRef,
          reason: submission.rationale || "superseded_by_submission",
        });
        invalidatedRefs.push(`verdict:${scopeKey}`);
      }
      resolvedKeys.add(scopeKey);
      continue;
    }

    // Check if already resolved without supersedes
    const priorVerdictRef = sourceIRSet.skills[scopeKey]
      ? sourceIRSet.verdict_refs[scopeKey]
      : undefined;

    const skillId = scopeKey;
    const verdict = submission.verdicts[skillId] as SkillAtomizationVerdict;
    if (!verdict || !Array.isArray(verdict.atoms) || !Array.isArray(verdict.obligations)) {
      throw new AtomizationError(`Malformed verdict payload for ${skillId}`, "INVALID_REQUEST");
    }

    if (priorVerdictRef) {
      for (const [unitRef, unitVerdict] of Object.entries(sourceIRSet.source_unit_verdicts)) {
        const mapsToSkill = (unitVerdict.source_bound_refs ?? []).some((boundRef) => boundRef.skill_id === skillId);
        if (mapsToSkill && !incomingKeySet.has(unitRef)) {
          delete sourceIRSet.source_unit_verdicts[unitRef];
          delete sourceIRSet.verdict_refs[unitRef];
          invalidatedRefs.push(`verdict:${unitRef}`);
        }
      }
    }

    // Validate atoms and spans
    for (const atom of verdict.atoms) {
      if (!BASIS_DIMENSIONS.includes(atom.dimension)) {
        throw new AtomizationError(`Invalid basis dimension '${atom.dimension}' in atom ${atom.ref}`, "INVALID_REQUEST");
      }
      if (!atom.spans || atom.spans.length === 0) {
        throw new AtomizationError(`Atom ${atom.ref} has no source span witnesses`, "INVALID_SPAN");
      }
      for (const span of atom.spans) {
        if (span.byte_range[0] < 0 || span.byte_range[1] < span.byte_range[0]) {
          throw new AtomizationError(`Invalid byte range in span ${span.source_ref}`, "INVALID_SPAN");
        }
      }
    }

    // Validate obligations and spans
    for (const ob of verdict.obligations) {
      if (!ob.spans || ob.spans.length === 0) {
        throw new AtomizationError(`Obligation ${ob.ref} has no source span witnesses`, "INVALID_SPAN");
      }
      for (const span of ob.spans) {
        if (span.byte_range[0] < 0 || span.byte_range[1] < span.byte_range[0]) {
          throw new AtomizationError(`Invalid byte range in span ${span.source_ref}`, "INVALID_SPAN");
        }
      }
    }

    // Validate relationships
    if (verdict.relationships) {
      for (const rel of verdict.relationships) {
        if (!RELATIONSHIP_KINDS.includes(rel.kind)) {
          throw new AtomizationError(`Invalid relationship kind '${rel.kind}'`, "INVALID_REQUEST");
        }
      }
    }

    // Store verdict in accumulated set
    sourceIRSet.skills[skillId] = verdict;
    const nextVerdictRef = await store.putJson(verdict, "ariadne.atomization.verdict");
    sourceIRSet.verdict_refs[skillId] = nextVerdictRef;
    if (priorVerdictRef) {
      sourceIRSet.supersessions.push({
        prior_ref: priorVerdictRef,
        new_ref: nextVerdictRef,
        reason: submission.rationale || "superseded_by_submission",
      });
      invalidatedRefs.push(`verdict:${skillId}`);
    }
    for (const atom of verdict.atoms) {
      sourceIRSet.atoms[atom.ref] = atom;
    }
    for (const ob of verdict.obligations) {
      sourceIRSet.obligations[ob.ref] = ob;
    }

    resolvedKeys.add(skillId);
  }

  // Retire the old aggregate and every exact downstream consumer before publishing its replacement.
  if (supersedesSet.size > 0) {
    const aggregateRoot = runStatus.stage_roots.S01_accumulated ? "S01_accumulated" : "S01";
    const invalidation = invalidateRootAndDependents(
      runStatus,
      aggregateRoot,
      `source-verdict-supersession:${submissionDigest}`,
    );
    reopenInvalidatedResults(runStatus, invalidation);
    invalidatedRefs.push(...invalidation.invalidated_results.map((entry) => entry.result_ref));
  }

  // Determine remaining pending keys
  const allResolvedKeys = new Set([
    ...Object.keys(sourceIRSet.skills),
    ...Object.keys(sourceIRSet.source_unit_verdicts ?? {}),
  ]);
  const remainingPendingKeys = pendingRequest.scope.filter((k) => !allResolvedKeys.has(k));

  rebuildSourceIRComponentsFromVerdicts(sourceIRSet, remainingPendingKeys.length === 0);

  // Save accumulated IR in CAS
  const accumulatedDigest = await store.putJson(sourceIRSet, "ariadne.ir.source_set");
  runStatus.stage_roots.S01_accumulated = accumulatedDigest;
  recordResultDependencies(runStatus, accumulatedDigest, [
    ...(runStatus.stage_roots.S00 ? ["root:S00"] : []),
    ...await sourceVectorDependencies(runStatus, store),
    ...sourceRevisionDependencies(runStatus),
    ...Object.entries(sourceIRSet.verdict_refs).flatMap(([scopeKey, verdictRef]) => [verdictRef, atomizationDependency(scopeKey)]),
    "rubric:atomization:v1",
  ]);

  // Update pending obligations in runStatus
  runStatus.pending_obligations = runStatus.pending_obligations.filter((ob) =>
    !(ob.stage === "S01" && allResolvedKeys.has(ob.scope_key)));

  const nextRequests: WorkRequest[] = [];

  // Completion includes every scoped skill and every non-excluded source unit.
  if (remainingPendingKeys.length === 0) {
    const s01StageRoot = await store.putJson(sourceIRSet, "ariadne.stage.S01");
    runStatus.stage_roots.S01 = s01StageRoot;
    recordResultDependencies(runStatus, s01StageRoot, [
      "root:S01_accumulated",
      ...(runStatus.stage_roots.S00 ? ["root:S00"] : []),
      ...await sourceVectorDependencies(runStatus, store),
      ...sourceRevisionDependencies(runStatus),
      "rubric:atomization:v1",
    ]);
    runStatus.stage = "S01";
    runStatus.status = "advanced";

    // Prepare S02 Basis Audit pending obligations
    const basisObligations: PendingObligation[] = [];
    const basisScope: string[] = [];

    for (const [atomRef, atom] of Object.entries(sourceIRSet.atoms)) {
      basisScope.push(atomRef);
      basisObligations.push({
        id: `ob:s02:${atomRef}`,
        stage: "S02",
        scope_key: atomRef,
        requirement_ids: ["R02"],
        claim_ref: `clm:basis_audit:${atomRef}`,
        required_method: "semantic-basis-independence-audit",
        minimum_evidence: "responsibility_non_redundancy_witness",
        reason: `Verify basis independence and within-source non-redundancy for atom ${atom.normative_statement.slice(0, 40)}`,
      });
    }

    const existingObligationIds = new Set(runStatus.pending_obligations.map((obligation) => obligation.id));
    runStatus.pending_obligations.push(...basisObligations.filter((obligation) => !existingObligationIds.has(obligation.id)));

    const priorBasis = runStatus.stage_roots.S02_accumulated
      ? await store.getJson<{ atom_audits?: Record<string, unknown> }>(runStatus.stage_roots.S02_accumulated)
      : null;
    const pendingBasisScope = basisScope.filter((atomRef) => !priorBasis?.atom_audits?.[atomRef]);

    const s02Request: WorkRequest = {
      request_id: computeCanonicalDigest({
        run_id: runStatus.run_id,
        stage: "S02",
        kind: "basis-audit",
        scope: basisScope,
      }, "ariadne.work.request"),
      run_id: runStatus.run_id,
      run_revision: `rev-${Date.now()}`,
      stage: "S02",
      kind: "basis-audit",
      scope: basisScope,
      pending_keys: pendingBasisScope,
      expected_schema: "AcceptedBasisAudit",
      hard_constraints: [
        "Audit within-source independence",
        "Whole-source semantic coverage required",
        "Splits and uncertain audits reopen S01",
      ],
      created_at: new Date().toISOString(),
    };

    runStatus.next_request = s02Request;
    nextRequests.push(s02Request);
  } else {
    runStatus.stage = "S00";
    runStatus.status = "awaiting_judgment";
    runStatus.next_request = {
      ...pendingRequest,
      pending_keys: remainingPendingKeys,
    };
    nextRequests.push(runStatus.next_request);
  }

  runStatus.updated_at = new Date().toISOString();
  await store.saveRunStatus(runStatus);

  const result: SubmitResult = {
    accepted_submission_ref: `sub:${submissionDigest}`,
    resolved_keys: Array.from(resolvedKeys),
    pending_keys: remainingPendingKeys,
    conflicts,
    invalidated_refs: invalidatedRefs,
    next_requests: nextRequests,
    stage_status: remainingPendingKeys.length === 0 ? "S01_complete" : "S01_pending",
  };

  const resultDigest = await store.putJson(result, "ariadne.submit_result");
  runStatus.stage_roots[submissionsRecordKey] = resultDigest;
  recordResultDependencies(runStatus, resultDigest, [
    ...(requestRoot ? [requestRoot, "root:S01_request"] : []),
    ...(runStatus.stage_roots.S01_accumulated ? [runStatus.stage_roots.S01_accumulated] : []),
    ...(runStatus.stage_roots.S01 ? [runStatus.stage_roots.S01] : []),
    ...await sourceVectorDependencies(runStatus, store),
    ...sourceRevisionDependencies(runStatus),
    ...(submission.evidence_refs ?? []),
    `submission:${submissionDigest}`,
    "rubric:atomization:v1",
  ]);
  await store.saveRunStatus(runStatus);

  return result;
}

export async function continueAtomization(
  runStatus: RunStatus,
  store: AnalysisArtifactStore,
): Promise<RunStatus> {
  const existingIRDigest = runStatus.stage_roots.S01_accumulated;
  if (!existingIRDigest) {
    return runStatus;
  }
  const sourceIRSet = await store.getJson<SourceIRSet>(existingIRDigest);
  if (!sourceIRSet) return runStatus;

  const totalScope = runStatus.next_request?.scope.length || 0;
  const resolvedKeys = Object.keys(sourceIRSet.skills).length + Object.keys(sourceIRSet.source_unit_verdicts ?? {}).length;

  if (totalScope > 0 && resolvedKeys >= totalScope) {
    runStatus.stage = "S01";
    runStatus.status = "advanced";
    runStatus.updated_at = new Date().toISOString();
    await store.saveRunStatus(runStatus);
  }

  return runStatus;
}
