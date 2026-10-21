import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { readSnapshotArchiveFiles } from "../extraction/decomposition.js";
import { computeCanonicalDigest, computeRawDigest } from "./canonical-serialization.js";
import { invalidateResultClosure, recordResultDependencies } from "./invalidation.js";
import {
  BASIS_DIMENSIONS,
  RELATIONSHIP_KINDS,
  type AnalysisArtifactStore,
  type ComponentDefinitionV2,
  type Digest,
  type PendingObligation,
  type RunStatus,
  type SkillAtomizationVerdict,
  type SkillEvidenceChunk,
  type SourceIRSet,
  type SourceObligation,
  type SourceSpan,
  type SubmitResult,
  type WorkRequest,
  type WorkRequestSet,
  type WorkSubmission,
} from "./types.js";

export class AtomizationError extends Error {
  constructor(
    message: string,
    readonly code: "INVALID_REQUEST" | "DUPLICATE_KEY" | "VERDICT_CONFLICT" | "FOREIGN_REFERENCE" | "INVALID_SPAN" = "INVALID_REQUEST",
  ) {
    super(message);
    this.name = "AtomizationError";
  }
}

function extractSpans(content: string, path: string, fileHash: Digest, commitSha: string): {
  frontmatterSpan: SourceSpan;
  sections: Array<{ title: string; span: SourceSpan; content: string }>;
} {
  const buffer = Buffer.from(content, "utf8");
  const lines = content.split("\n");

  let frontmatterEndByte = 0;
  if (content.startsWith("---")) {
    const secondDash = content.indexOf("\n---", 3);
    if (secondDash !== -1) {
      frontmatterEndByte = secondDash + 4; // include newline and ---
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
      content: content.slice(frontmatterEndByte),
    });
  }

  return { frontmatterSpan, sections };
}

export async function prepareAtomizationRequest(
  runStatus: RunStatus,
  store: AnalysisArtifactStore,
  options: { storageRoot?: string } = {},
): Promise<WorkRequestSet<SkillEvidenceChunk>> {
  const storageRoot = options.storageRoot || ".harness-lab";
  const evidenceChunks: Record<string, SkillEvidenceChunk> = {};
  const allSkillIds: string[] = [];

  for (const source of runStatus.sources) {
    const snapshotDir = join(storageRoot, "snapshots", source.framework_id, source.commit_sha);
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
  }

  const requestId = computeCanonicalDigest({
    run_id: runStatus.run_id,
    stage: "S01",
    kind: "atomization",
    scope: allSkillIds,
  }, "ariadne.work.request");

  const now = new Date().toISOString();
  const request: WorkRequest = {
    request_id: requestId,
    run_id: runStatus.run_id,
    run_revision: runStatus.run_revision,
    stage: "S01",
    kind: "atomization",
    scope: allSkillIds,
    pending_keys: allSkillIds,
    expected_schema: "SourceIRSetProposal",
    hard_constraints: [
      "No category assignment alone as proof of atomicity",
      "Conserve all source spans and text",
      "Explicit responsibility and dependency boundaries",
    ],
    created_at: now,
  };

  const workRequestSet: WorkRequestSet<SkillEvidenceChunk> = {
    request,
    evidence_chunks: evidenceChunks,
  };

  const setDigest = await store.putJson(workRequestSet, "ariadne.work.request_set");
  runStatus.next_request = request;
  runStatus.stage_roots.S01_request = setDigest;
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
  items: SkillEvidenceChunk[];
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
  const set = setDigest ? await store.getJson<WorkRequestSet<SkillEvidenceChunk>>(setDigest) : null;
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
  submission: WorkSubmission,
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
  const resolvedKeys = new Set<string>();
  const conflicts: string[] = [];
  const invalidatedRefs: string[] = [];

  // Load existing SourceIRSet if available
  let sourceIRSet: SourceIRSet = {
    skills: {},
    atoms: {},
    obligations: {},
    supersessions: [],
    verdict_refs: {},
  };

  const existingIRDigest = runStatus.stage_roots.S01_accumulated;
  if (existingIRDigest) {
    const loaded = await store.getJson<SourceIRSet>(existingIRDigest);
    if (loaded) sourceIRSet = loaded;
  }
  sourceIRSet.verdict_refs ??= {};
  sourceIRSet.supersessions ??= [];

  const supersedesSet = new Set(submission.supersedes || []);
  const incomingKeys = Object.keys(submission.verdicts);
  const seenInSubmission = new Set<string>();

  for (const skillId of incomingKeys) {
    if (seenInSubmission.has(skillId)) {
      throw new AtomizationError(`Duplicate key in submission: ${skillId}`, "DUPLICATE_KEY");
    }
    seenInSubmission.add(skillId);

    if (!validScope.has(skillId)) {
      throw new AtomizationError(`Foreign skill ID not in declared scope: ${skillId}`, "FOREIGN_REFERENCE");
    }

    // Check if already resolved without supersedes
    if (sourceIRSet.skills[skillId] && !supersedesSet.has(skillId)) {
      throw new AtomizationError(
        `Verdict for '${skillId}' already exists without explicit supersession`,
        "VERDICT_CONFLICT",
      );
    }
    if (supersedesSet.has(skillId) && !sourceIRSet.skills[skillId]) {
      throw new AtomizationError(
        `Cannot supersede '${skillId}' because the run has no accepted verdict for it`,
        "VERDICT_CONFLICT",
      );
    }

    const verdict = submission.verdicts[skillId] as SkillAtomizationVerdict;
    if (!verdict || !Array.isArray(verdict.atoms) || !Array.isArray(verdict.obligations)) {
      throw new AtomizationError(`Malformed verdict payload for ${skillId}`, "INVALID_REQUEST");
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

    const priorVerdictRef = sourceIRSet.verdict_refs[skillId];
    // If superseding, invalidate every current aggregate that consumed the old immutable verdict.
    if (supersedesSet.has(skillId)) {
      const priorVerdict = sourceIRSet.skills[skillId];
      const changedRef = priorVerdictRef || `atomization:${skillId}`;
      const invalidation = invalidateResultClosure(
        runStatus,
        [changedRef, `atomization:${skillId}`],
        runStatus.run_revision,
      );
      invalidatedRefs.push(...invalidation.invalidated_results.map((entry) => entry.result_ref));
      if (priorVerdict) {
        const priorAtomRefs = new Set(priorVerdict.atoms.map((atom) => atom.ref));
        const priorObligationRefs = new Set(priorVerdict.obligations.map((obligation) => obligation.ref));
        for (const [otherSkillId, otherVerdict] of Object.entries(sourceIRSet.skills)) {
          if (otherSkillId === skillId) continue;
          otherVerdict.atoms.forEach((atom) => priorAtomRefs.delete(atom.ref));
          otherVerdict.obligations.forEach((obligation) => priorObligationRefs.delete(obligation.ref));
        }
        priorAtomRefs.forEach((ref) => delete sourceIRSet.atoms[ref]);
        priorObligationRefs.forEach((ref) => delete sourceIRSet.obligations[ref]);
      }
      invalidatedRefs.push(`verdict:${skillId}`);
    }

    const sourceEntry = Object.entries(runStatus.inventories).find(([, inventory]) =>
      inventory.skills.some((skill) => skill.skill_id === skillId),
    );
    const sourceRevision = sourceEntry
      ? runStatus.sources.find((source) => source.framework_id === sourceEntry[0])
      : undefined;
    const sourceInputRef = sourceRevision
      ? `source:${sourceRevision.framework_id}:${sourceRevision.commit_sha}:${sourceRevision.snapshot_digest}`
      : `source-skill:${skillId}`;
    const spanInputRefs = [...verdict.atoms.flatMap((atom) => atom.spans), ...verdict.obligations.flatMap((obligation) => obligation.spans)]
      .flatMap((span) => [
        `source-span:${sourceInputRef}:${skillId}:${span.path}:${span.file_hash}:${span.byte_range[0]}:${span.byte_range[1]}`,
        `source-context:${sourceInputRef}:${skillId}:${span.path}:${span.file_hash}`,
      ]);
    const verdictDigest = await store.putJson({
      skill_id: skillId,
      request_id: pendingRequest.request_id,
      source_input_ref: sourceInputRef,
      ...(supersedesSet.has(skillId) ? { supersedes: priorVerdictRef || `verdict:${skillId}:prior` } : {}),
      verdict,
    }, "ariadne.source.skill_verdict");
    recordResultDependencies(runStatus, verdictDigest, [
      sourceInputRef,
      `atomization:${skillId}`,
      ...spanInputRefs,
    ]);
    if (supersedesSet.has(skillId)) {
      sourceIRSet.supersessions?.push({
        prior_ref: priorVerdictRef || `verdict:${skillId}:prior`,
        new_ref: verdictDigest,
        reason: submission.rationale || "superseded_by_submission",
      });
    }

    // Store verdict in accumulated set
    sourceIRSet.skills[skillId] = verdict;
    sourceIRSet.verdict_refs[skillId] = verdictDigest;
    for (const atom of verdict.atoms) {
      sourceIRSet.atoms[atom.ref] = atom;
    }
    for (const ob of verdict.obligations) {
      sourceIRSet.obligations[ob.ref] = ob;
    }

    resolvedKeys.add(skillId);
  }

  // Save accumulated IR in CAS
  const accumulatedDigest = await store.putJson(sourceIRSet, "ariadne.ir.source_set");
  runStatus.stage_roots.S01_accumulated = accumulatedDigest;
  recordResultDependencies(runStatus, accumulatedDigest, [
    "root:S01_request",
    ...Object.entries(sourceIRSet.verdict_refs).flatMap(([skillId, verdictRef]) => [verdictRef, `atomization:${skillId}`]),
  ]);

  // Determine remaining pending keys
  const allResolvedKeys = new Set(Object.keys(sourceIRSet.skills));
  const remainingPendingKeys = pendingRequest.scope.filter((k) => !allResolvedKeys.has(k));

  // Update pending obligations in runStatus
  runStatus.pending_obligations = runStatus.pending_obligations.map((ob) => {
    if (allResolvedKeys.has(ob.scope_key)) {
      return { ...ob, minimum_evidence: "satisfied_by_accepted_verdict" };
    }
    return ob;
  });

  const nextRequests: WorkRequest[] = [];

  // Check if S01 is completely resolved (all source skills accounted for).
  if (remainingPendingKeys.length === 0) {
    const s01StageRoot = await store.putJson(sourceIRSet, "ariadne.stage.S01");
    runStatus.stage_roots.S01 = s01StageRoot;
    recordResultDependencies(runStatus, s01StageRoot, [
      "root:S01_accumulated",
      ...Object.entries(sourceIRSet.verdict_refs).flatMap(([skillId, verdictRef]) => [verdictRef, `atomization:${skillId}`]),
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

    runStatus.pending_obligations.push(...basisObligations);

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
      pending_keys: basisScope,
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

  const totalSkills = runStatus.next_request?.scope.length || 0;
  const resolvedSkills = Object.keys(sourceIRSet.skills).length;

  if (totalSkills > 0 && resolvedSkills >= totalSkills) {
    runStatus.stage = "S01";
    runStatus.status = "advanced";
    runStatus.updated_at = new Date().toISOString();
    await store.saveRunStatus(runStatus);
  }

  return runStatus;
}
