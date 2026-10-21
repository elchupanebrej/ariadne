import { computeCanonicalDigest } from "./canonical-serialization.js";
import type {
  AnalysisArtifactStore,
  AcceptedBasis,
  AtomAuditVerdict,
  BasisAuditEvidenceChunk,
  ObligationCoverageVerdict,
  PendingObligation,
  RunStatus,
  SourceIRSet,
  SubmitResult,
  WorkRequest,
  WorkRequestSet,
  WorkSubmission,
} from "./types.js";
import { BASIS_DIMENSIONS } from "./types.js";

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

export async function prepareBasisAuditRequest(
  runStatus: RunStatus,
  store: AnalysisArtifactStore,
  options?: { storageRoot?: string },
): Promise<WorkRequestSet> {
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

  // Extract non-skill source files from inventories (e.g. support assets, rules, command files)
  const sourceUnitScope: string[] = [];
  const evidenceChunks: Record<string, BasisAuditEvidenceChunk> = {};

  if (runStatus.inventories) {
    for (const [frameworkId, inv] of Object.entries(runStatus.inventories)) {
      for (const file of inv.files) {
        if (file.kind !== "skill" && file.kind !== "excluded") {
          const unitRef = `source_unit:${frameworkId}:${file.path}`;
          sourceUnitScope.push(unitRef);
          evidenceChunks[unitRef] = {
            scope_key: unitRef,
            kind: "source_unit",
            data: {
              framework_id: frameworkId,
              path: file.path,
              kind: file.kind,
              byte_size: file.byte_size,
              sha256: file.sha256,
            },
          };
        }
      }
    }
  }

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

  const now = new Date().toISOString();
  const atomSetRoot = computeCanonicalDigest(sourceIRSet.atoms, "ariadne.basis.atom_set");

  const request: WorkRequest = {
    request_id: computeCanonicalDigest(
      {
        run_id: runStatus.run_id,
        stage: "S02",
        kind: "basis-audit",
        atom_set_root: atomSetRoot,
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
      "Preservation of byte remainder does not discharge unmapped normative obligations",
      "Negative or uncertain verdicts reopen required work and prevent S02 advancement",
    ],
    created_at: now,
  };

  const workSet: WorkRequestSet = {
    request,
    evidence_chunks: evidenceChunks,
  };
  const setDigest = await store.putJson(workSet, "ariadne.work.set");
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

  const validAtoms = new Set(Object.keys(sourceIRSet.atoms || {}));
  const validObligations = new Set(Object.keys(sourceIRSet.obligations || {}));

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
  let accumulatedBasis: {
    atom_audits: Record<string, AtomAuditVerdict>;
    coverage_audits: Record<string, ObligationCoverageVerdict>;
    negative_verdicts: Record<string, unknown>;
    supersessions: Array<{ prior_ref: string; new_ref: string; reason: string }>;
  } = {
    atom_audits: {},
    coverage_audits: {},
    negative_verdicts: {},
    supersessions: [],
  };

  if (runStatus.stage_roots.S02_accumulated) {
    const existing = await store.getJson(runStatus.stage_roots.S02_accumulated);
    if (existing) {
      accumulatedBasis = existing as typeof accumulatedBasis;
    }
  }

  const supersedesSet = new Set(submission.supersedes || []);
  const resolvedKeys = new Set<string>();
  const conflicts: string[] = [];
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

    if (!isAtom && !isObligation) {
      throw new BasisAuditError(`Foreign key not in declared basis scope: ${key}`, "FOREIGN_REFERENCE");
    }

    // Check conflict if already judged without explicit supersession
    const alreadyResolved = accumulatedBasis.atom_audits[key] || accumulatedBasis.coverage_audits[key];
    if (alreadyResolved && !supersedesSet.has(key)) {
      throw new BasisAuditError(
        `Verdict for '${key}' already exists without explicit supersession`,
        "VERDICT_CONFLICT",
      );
    }

    if (isAtom) {
      const atomRef = verdict.atom_ref || key;
      if (!validAtoms.has(atomRef)) {
        throw new BasisAuditError(`Foreign atom reference: ${atomRef}`, "FOREIGN_REFERENCE");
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

        // Enforce within-source independence
        if (!verdict.within_source_independence || verdict.within_source_independence.is_independent === false) {
          throw new BasisAuditError(
            `Atom ${atomRef} cannot be accepted when within-source redundancy is detected`,
            "REDUNDANCY_DETECTED",
          );
        }
        if (verdict.within_source_independence.redundancy_with?.length > 0) {
          throw new BasisAuditError(
            `Atom ${atomRef} reports within-source redundancy with [${verdict.within_source_independence.redundancy_with.join(", ")}]`,
            "REDUNDANCY_DETECTED",
          );
        }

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
      } else {
        // Negative / uncertain / split_required finding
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

      // Check remainder vs semantic coverage
      if (verdict.disposition === "remainder" || !verdict.covering_atom_refs || verdict.covering_atom_refs.length === 0) {
        const originalOb = sourceIRSet.obligations[obRef];
        if (originalOb && (originalOb.strength === "mandatory" || originalOb.normative_statement)) {
          throw new BasisAuditError(
            `Normative obligation ${obRef} cannot be discharged by remainder: byte conservation and semantic coverage are distinct`,
            "UNCOVERED_OBLIGATION",
          );
        }
      }

      if (covJudgment === "covered") {
        for (const atRef of verdict.covering_atom_refs || []) {
          if (!validAtoms.has(atRef)) {
            throw new BasisAuditError(`Obligation ${obRef} references foreign atom: ${atRef}`, "FOREIGN_REFERENCE");
          }
        }

        accumulatedBasis.coverage_audits[obRef] = {
          obligation_ref: obRef,
          coverage_judgment: "covered",
          covering_atom_refs: verdict.covering_atom_refs,
          disposition: verdict.disposition || "covered_by_atom",
          notes: verdict.notes,
        };
      } else {
        hasNegativeOrUncertainFindings = true;
        conflicts.push(`obligation:${obRef}:${covJudgment}`);
        accumulatedBasis.negative_verdicts[obRef] = verdict;
      }
    }

    if (supersedesSet.has(key)) {
      accumulatedBasis.supersessions.push({
        prior_ref: `verdict:${key}:prior`,
        new_ref: `verdict:${key}:${submissionDigest.slice(0, 12)}`,
        reason: submission.rationale || "superseded_by_submission",
      });
      invalidatedRefs.push(`verdict:${key}`);
    }

    resolvedKeys.add(key);
  }

  // Save accumulated basis state to CAS
  const accumulatedDigest = await store.putJson(accumulatedBasis, "ariadne.basis.accumulated");
  runStatus.stage_roots.S02_accumulated = accumulatedDigest;

  if (!runStatus.accepted_submissions) {
    runStatus.accepted_submissions = [];
  }
  runStatus.accepted_submissions.push(submissionDigest);

  // If there are negative or uncertain findings, prepare explicit repair obligations and halt S02 advance
  if (hasNegativeOrUncertainFindings) {
    for (const conflict of conflicts) {
      runStatus.pending_obligations.push({
        id: `ob:repair:${conflict}`,
        stage: "S02",
        scope_key: conflict,
        requirement_ids: ["R02"],
        claim_ref: `clm:repair:${conflict}`,
        required_method: "semantic-repair",
        minimum_evidence: "split_merge_coverage_repair",
        reason: `Negative/uncertain basis audit finding requires repair: ${conflict}`,
      });
    }

    runStatus.stage = "S01";
    runStatus.status = "awaiting_judgment";
    await store.saveRunStatus(runStatus);

    return {
      accepted_submission_ref: submissionDigest,
      resolved_keys: Array.from(resolvedKeys),
      pending_keys: Array.from(conflicts),
      conflicts,
      invalidated_refs: invalidatedRefs,
      next_requests: runStatus.next_request ? [runStatus.next_request] : [],
      stage_status: "incomplete",
    };
  }

  // Check if ALL atoms and ALL obligations are accepted
  const allAtomsAudited = Array.from(validAtoms).every((a) => accumulatedBasis.atom_audits[a] !== undefined);
  const allObligationsCovered = Array.from(validObligations).every(
    (o) => accumulatedBasis.coverage_audits[o] !== undefined && accumulatedBasis.coverage_audits[o].coverage_judgment === "covered",
  );

  const pendingAtoms = Array.from(validAtoms).filter((a) => !accumulatedBasis.atom_audits[a]);
  const pendingObligations = Array.from(validObligations).filter(
    (o) => !accumulatedBasis.coverage_audits[o] || accumulatedBasis.coverage_audits[o].coverage_judgment !== "covered",
  );
  const remainingPendingKeys = [...pendingAtoms, ...pendingObligations];

  const nextRequests: WorkRequest[] = [];

  if (allAtomsAudited && allObligationsCovered && Object.keys(accumulatedBasis.negative_verdicts).length === 0) {
    const atomSetRoot = computeCanonicalDigest(sourceIRSet.atoms, "ariadne.basis.atom_set");
    const acceptedBasis: AcceptedBasis = {
      basis_ref: `basis:${runStatus.run_id}:${Date.now()}`,
      atom_set_root: atomSetRoot,
      atom_audits: accumulatedBasis.atom_audits,
      obligation_coverage: accumulatedBasis.coverage_audits,
      within_source_independence_verified: true,
      whole_source_coverage_verified: true,
      total_atoms: validAtoms.size,
      total_obligations: validObligations.size,
      created_at: new Date().toISOString(),
    };

    const s02StageRoot = await store.putJson(acceptedBasis, "ariadne.basis.accepted");
    runStatus.stage_roots.S02 = s02StageRoot;
    runStatus.stage = "S02";
    runStatus.status = "advanced";

    // Satisfy S02 pending obligations
    runStatus.pending_obligations = runStatus.pending_obligations.map((ob) => {
      if (ob.stage === "S02") {
        return { ...ob, minimum_evidence: "satisfied_by_accepted_basis" };
      }
      return ob;
    });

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
