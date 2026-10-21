import { canonicalSerialize, computeCanonicalDigest } from "./canonical-serialization.js";
import {
  APPROVED_GENERATION_SCHEMA_VERSION,
  ApprovedGenerationSchema,
  type ApprovedGeneration,
} from "./generation.js";
import type {
  AcceptedBasis,
  AccumulatedRelations,
  AnalysisArtifactStore,
  BasisDimension,
  RelationBlockVerdict,
  RelationCell,
  RelationCellVerdict,
  RelationScope,
  RelationVerdictKind,
  RunStatus,
  PendingObligation,
  SourceIRSet,
  SubmitResult,
  WorkRequest,
  WorkRequestSet,
  WorkSubmission,
} from "./types.js";

export class RelationScopeError extends Error {
  constructor(
    message: string,
    public code: string,
  ) {
    super(message);
    this.name = "RelationScopeError";
  }
}

function computeSimpleLexicalOverlap(textA: string, textB: string): number {
  const tokenize = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length > 2),
    );

  const setA = tokenize(textA);
  const setB = tokenize(textB);
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }

  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

interface PinnedBaseRelationInputs {
  generation: ApprovedGeneration;
  sourceIRRoot: string;
  acceptedBasisRoot: string;
  sourceIR: SourceIRSet;
  acceptedBasis: AcceptedBasis;
}

async function resolvePinnedBaseRelationInputs(
  generationRef: string,
  store: AnalysisArtifactStore,
): Promise<PinnedBaseRelationInputs> {
  const runIds = (await store.listRuns()).sort();
  for (const runId of runIds) {
    const status = await store.loadRunStatus(runId);
    if (!status) continue;

    const candidateRoots = [
      status.stage_roots.S11,
      ...(status.invalidated_results ?? [])
        .filter((result) => result.root_keys.includes("S11"))
        .map((result) => result.result_ref),
    ].filter((root): root is string => Boolean(root));

    for (const root of [...new Set(candidateRoots)]) {
      const rawGeneration = await store.getJson<unknown>(root);
      if (!rawGeneration || typeof rawGeneration !== "object" ||
          (rawGeneration as { generation_ref?: unknown }).generation_ref !== generationRef) {
        continue;
      }

      let generation: ApprovedGeneration;
      try {
        generation = ApprovedGenerationSchema.parse(rawGeneration);
      } catch (error) {
        throw new RelationScopeError(
          `Pinned base generation '${generationRef}' has an invalid immutable closure: ${error instanceof Error ? error.message : String(error)}`,
          "INVALID_BASE_GENERATION_CLOSURE",
        );
      }
      const { generation_ref: actualGenerationRef, ...generationPayload } = generation;
      const contentAddressedRef = `generation:${computeCanonicalDigest(
        generationPayload,
        "ariadne.approved.generation",
        APPROVED_GENERATION_SCHEMA_VERSION,
      )}`;
      if (contentAddressedRef !== actualGenerationRef) {
        throw new RelationScopeError(
          `Pinned base generation '${generationRef}' does not match its immutable content identity`,
          "INVALID_BASE_GENERATION_CLOSURE",
        );
      }

      const sourceIRRoot = generation.accepted_stage_refs.S01;
      const acceptedBasisRoot = generation.accepted_stage_refs.S02;
      if (!sourceIRRoot || !acceptedBasisRoot) {
        throw new RelationScopeError(
          `Pinned base generation '${generationRef}' does not retain accepted S01 and S02 roots`,
          "MISSING_BASE_GENERATION_CLOSURE",
        );
      }
      const retainedRoots = new Set(generation.retained_cas_roots);
      const requiredClosureRoots = [
        ...Object.values(generation.accepted_stage_refs),
        generation.gate_report_ref,
        generation.completion_report_ref,
        ...generation.complete_artifact_manifest.map(({ digest }) => digest),
      ];
      if (requiredClosureRoots.some((ref) => !retainedRoots.has(ref))) {
        throw new RelationScopeError(
          `Pinned base generation '${generationRef}' omits a required immutable closure root`,
          "INVALID_BASE_GENERATION_CLOSURE",
        );
      }

      const [sourceIR, acceptedBasis] = await Promise.all([
        store.getJson<SourceIRSet>(sourceIRRoot),
        store.getJson<AcceptedBasis>(acceptedBasisRoot),
      ]);
      if (!sourceIR || !acceptedBasis) {
        throw new RelationScopeError(
          `Pinned base generation '${generationRef}' has missing accepted atomization or basis content`,
          "MISSING_BASE_GENERATION_CLOSURE",
        );
      }

      return { generation, sourceIRRoot, acceptedBasisRoot, sourceIR, acceptedBasis };
    }
  }

  throw new RelationScopeError(
    `Pinned base generation '${generationRef}' has no matching retained S11 closure in the artifact store`,
    "BASE_GENERATION_NOT_FOUND",
  );
}

export async function prepareRelationScopeRequest(
  runStatus: RunStatus,
  store: AnalysisArtifactStore,
  options: { pageSize?: number } = {},
): Promise<WorkRequestSet> {
  const s02Root = runStatus.stage_roots.S02;
  if (!s02Root) {
    throw new RelationScopeError(
      "Stage S02 (AcceptedBasis) must be completed before preparing S03 relations scope",
      "INVALID_REQUEST",
    );
  }

  const acceptedBasis = (await store.getJson(s02Root)) as AcceptedBasis | null;
  if (!acceptedBasis) {
    throw new RelationScopeError(`Unable to load AcceptedBasis from root: ${s02Root}`, "INVALID_REQUEST");
  }

  const s01Root = runStatus.stage_roots.S01;
  const sourceIRSet = s01Root ? ((await store.getJson(s01Root)) as SourceIRSet | null) : null;
  const incomingAtomRefs = Object.keys(acceptedBasis.atom_audits || {}).sort();
  if (incomingAtomRefs.length > 0 && !sourceIRSet) {
    throw new RelationScopeError("Unable to load SourceIRSet for accepted atoms", "MISSING_ATOM_CONTENT");
  }

  const baseInputs = runStatus.base_generation === "empty"
    ? null
    : await resolvePinnedBaseRelationInputs(runStatus.base_generation, store);
  const baseAtomRefs = Object.keys(baseInputs?.acceptedBasis.atom_audits ?? {}).sort();
  const sortedAtomRefs = [...new Set([...incomingAtomRefs, ...baseAtomRefs])].sort();
  const incomingAtoms = sourceIRSet?.atoms ?? {};
  const baseAtoms = baseInputs?.sourceIR.atoms ?? {};
  const atoms: SourceIRSet["atoms"] = {};

  for (const atomRef of sortedAtomRefs) {
    const incomingAtom = incomingAtomRefs.includes(atomRef) ? incomingAtoms[atomRef] : undefined;
    const baseAtom = baseAtomRefs.includes(atomRef) ? baseAtoms[atomRef] : undefined;
    if ((incomingAtomRefs.includes(atomRef) && !incomingAtom) || (baseAtomRefs.includes(atomRef) && !baseAtom)) {
      throw new RelationScopeError(
        `Accepted atom '${atomRef}' is missing from its pinned SourceIRSet`,
        "MISSING_ATOM_CONTENT",
      );
    }
    if (incomingAtom && baseAtom && canonicalSerialize(incomingAtom) !== canonicalSerialize(baseAtom)) {
      throw new RelationScopeError(
        `Atom reference '${atomRef}' resolves to different accepted definitions in the incoming sources and pinned base generation`,
        "ATOM_REFERENCE_COLLISION",
      );
    }
    atoms[atomRef] = incomingAtom ?? baseAtom!;
  }

  // Preserve source identity as data. Skill IDs are the exact join between atom
  // witnesses and registered inventory entries; slug aliases are a fallback for
  // older SourceIR records that retain a namespaced skill ID but no inventory row.
  const frameworkBySkill = new Map<string, string>();
  for (const [frameworkId, inventory] of Object.entries(runStatus.inventories ?? {})) {
    for (const skill of inventory.skills) frameworkBySkill.set(skill.skill_id, frameworkId);
  }
  const frameworkBySlug = new Map<string, string | null>();
  for (const source of runStatus.sources) {
    const aliases = [source.framework_slug, source.framework_id, ...(source.registered_aliases ?? [])]
      .filter((alias): alias is string => Boolean(alias));
    for (const alias of aliases) {
      const prior = frameworkBySlug.get(alias);
      frameworkBySlug.set(alias, prior === undefined || prior === source.framework_id ? source.framework_id : null);
    }
  }
  for (const source of baseInputs?.generation.source_vector ?? []) {
    const aliases = [source.framework_slug, source.framework_id, ...(source.registered_aliases ?? [])];
    for (const alias of aliases) {
      const prior = frameworkBySlug.get(alias);
      frameworkBySlug.set(alias, prior === undefined || prior === source.framework_id ? source.framework_id : null);
    }
  }
  const frameworkForAtom = (atomRef: string): string | undefined => {
    const atom = atoms[atomRef];
    const identities = new Set<string>();
    for (const witness of atom?.source_witnesses ?? []) {
      const exactFramework = frameworkBySkill.get(witness);
      if (exactFramework) {
        identities.add(exactFramework);
        continue;
      }
      const namespacedSkill = /^skill:([^:]+):/.exec(witness);
      const aliasFramework = namespacedSkill ? frameworkBySlug.get(namespacedSkill[1]) : undefined;
      if (aliasFramework) identities.add(aliasFramework);
    }
    return identities.size === 1 ? [...identities][0] : undefined;
  };

  // Bind the complete incoming + retained-base scope to the exact immutable
  // accepted roots and atom definitions that supplied it.
  const totalAtoms = sortedAtomRefs.length;
  const totalCells = (totalAtoms * (totalAtoms - 1)) / 2;
  const atomSetRoot = computeCanonicalDigest({
    base_generation: runStatus.base_generation,
    incoming: {
      source_ir_root: s01Root ?? null,
      accepted_basis_root: s02Root,
      accepted_atom_set_root: acceptedBasis.atom_set_root,
    },
    pinned_base: baseInputs ? {
      generation_ref: baseInputs.generation.generation_ref,
      source_ir_root: baseInputs.sourceIRRoot,
      accepted_basis_root: baseInputs.acceptedBasisRoot,
      accepted_atom_set_root: baseInputs.acceptedBasis.atom_set_root,
    } : null,
    sorted_atom_refs: sortedAtomRefs,
    atom_definitions: Object.fromEntries(sortedAtomRefs.map((atomRef) => [
      atomRef,
      computeCanonicalDigest(atoms[atomRef], "ariadne.relations.atom_definition"),
    ])),
  }, "ariadne.relations.atom_set");

  const cellKeys: string[] = [];
  const cells: Record<string, RelationCell> = {};

  for (let i = 0; i < totalAtoms; i++) {
    const atomA = sortedAtomRefs[i];
    const defA = atoms[atomA];
    const frameworkA = frameworkForAtom(atomA);

    for (let j = i + 1; j < totalAtoms; j++) {
      const atomB = sortedAtomRefs[j];
      const defB = atoms[atomB];
      const frameworkB = frameworkForAtom(atomB);

      const cellKey = `cell:${atomA}::${atomB}`;
      cellKeys.push(cellKey);

      const crossFramework = Boolean(frameworkA && frameworkB && frameworkA !== frameworkB);
      const sameCategory = Boolean(defA?.dimension && defB?.dimension && defA.dimension === defB.dimension);

      const lexicalOverlap =
        defA?.normative_statement && defB?.normative_statement
          ? computeSimpleLexicalOverlap(defA.normative_statement, defB.normative_statement)
          : 0;

      cells[cellKey] = {
        cell_key: cellKey,
        atom_a: atomA,
        atom_b: atomB,
        framework_a: frameworkA,
        framework_b: frameworkB,
        cross_framework: crossFramework,
        category_a: defA?.dimension as BasisDimension | undefined,
        category_b: defB?.dimension as BasisDimension | undefined,
        same_category: sameCategory,
        diagnostic_hints: {
          lexical_overlap: Math.round(lexicalOverlap * 1000) / 1000,
          heuristic_category_match: sameCategory,
        },
        status: "pending",
      };
    }
  }

  const pageSize = options.pageSize || 50;
  const totalPages = Math.max(1, Math.ceil(totalCells / pageSize));
  const pageDigests: string[] = [];

  for (let p = 0; p < totalPages; p++) {
    const slice = cellKeys.slice(p * pageSize, (p + 1) * pageSize);
    pageDigests.push(computeCanonicalDigest(slice, "ariadne.relations.page"));
  }

  const relationScope: RelationScope = {
    atom_set_root: atomSetRoot,
    base_generation: runStatus.base_generation,
    sorted_atom_refs: sortedAtomRefs,
    total_atoms: totalAtoms,
    total_cells: totalCells,
    cell_keys: cellKeys,
    page_size: pageSize,
    total_pages: totalPages,
    page_digests: pageDigests,
    cells,
  };

  const scopeDigest = await store.putJson(relationScope, "ariadne.relations.scope");
  runStatus.stage_roots.S03_scope = scopeDigest;

  const now = new Date().toISOString();
  const request: WorkRequest = {
    request_id: computeCanonicalDigest(
      {
        run_id: runStatus.run_id,
        stage: "S03",
        kind: "relations",
        base_generation: runStatus.base_generation,
        atom_set_root: atomSetRoot,
        total_cells: totalCells,
        scope_digest: scopeDigest,
      },
      "ariadne.work.request",
    ),
    run_id: runStatus.run_id,
    run_revision: runStatus.run_revision || "rev-001",
    stage: "S03",
    kind: "relations",
    scope: cellKeys,
    pending_keys: cellKeys,
    expected_schema: "AcceptedSharedCore",
    hard_constraints: [
      "Complete triangular cell matrix (all pairs must be judged or block-disposed)",
      "Lexical score, name match, or category mismatch cannot classify novelty or exclude cells from semantic scope",
      "Explicit block membership, provenance, and rationale required for block dispositions",
      "Overlapping or contradictory explicit/block verdicts reject without state mutation",
      "Partial submissions keep unresolved cells visibly pending and cannot advance the stage",
    ],
    base_generation: runStatus.base_generation,
    created_at: now,
  };

  const workSet: WorkRequestSet = {
    request,
    evidence_chunks: cells,
  };

  const setDigest = await store.putJson(workSet, "ariadne.work.set");
  runStatus.stage_roots.S03_request = setDigest;
  runStatus.next_request = request;

  const priorAccumulated = runStatus.stage_roots.S03_accumulated
    ? await store.getJson<AccumulatedRelations>(runStatus.stage_roots.S03_accumulated)
    : null;
  let currentAccumulated = priorAccumulated?.atom_set_root === atomSetRoot ? priorAccumulated : null;
  if (priorAccumulated && !currentAccumulated) {
    // Verdicts are scoped to the exact accepted atom definitions, source roots,
    // base generation, and complete pair set. Keep the old CAS artifact for
    // history, but do not rebind its verdicts to this changed scope.
    delete runStatus.stage_roots.S03_accumulated;
  }
  const resolved = new Set(Object.keys(currentAccumulated?.cell_verdicts ?? {}));
  for (const block of Object.values(currentAccumulated?.block_verdicts ?? {})) {
    block.cell_keys.forEach((key) => resolved.add(key));
  }
  const coreMatchesCurrentScope = Boolean(
    runStatus.stage_roots.S03 &&
    (await store.getJson<{ scope_digest?: string }>(runStatus.stage_roots.S03))?.scope_digest === scopeDigest,
  );
  const relationObligations: PendingObligation[] = cellKeys.map((cellKey) => ({
    id: `ob:s03:cell:${cellKey}`,
    stage: "S03",
    scope_key: cellKey,
    requirement_ids: ["R03"],
    claim_ref: `clm:relation:${cellKey}`,
    required_method: "external-relation-judgment",
    minimum_evidence: resolved.has(cellKey) ? "satisfied_by_accepted_relation" : "accepted_relation_verdict",
    reason: `Account for the complete relation cell ${cellKey}`,
  }));
  relationObligations.push({
    id: `ob:s03:set:${atomSetRoot}`,
    stage: "S03",
    scope_key: `set:${atomSetRoot}`,
    requirement_ids: ["R03"],
    claim_ref: `clm:relation-set:${atomSetRoot}`,
    required_method: "complete-relation-and-set-core-audit",
    minimum_evidence: coreMatchesCurrentScope ? "satisfied_by_accepted_relation_set" : "all_cells_and_complete_set_audit",
    reason: "Review the entire atom relation scope and commit one complete membership root, including its set-level disposition audit",
  });
  runStatus.pending_obligations = [
    ...runStatus.pending_obligations.filter((obligation) => obligation.stage !== "S03"),
    ...relationObligations,
  ];

  await store.saveRunStatus(runStatus);

  return workSet;
}

export async function showRelationScopeRequest(
  requestId: string,
  store: AnalysisArtifactStore,
  page = 1,
  pageSize = 50,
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
    throw new RelationScopeError(`Work request '${requestId}' not found`, "INVALID_REQUEST");
  }

  const scopeDigest = targetRunStatus.stage_roots.S03_scope;
  const relationScope = scopeDigest ? await store.getJson<RelationScope>(scopeDigest) : null;
  if (!relationScope) {
    throw new RelationScopeError(`Relation scope missing for request '${requestId}'`, "INVALID_REQUEST");
  }

  // Load accumulated relations if any to reflect current status
  const accumDigest = targetRunStatus.stage_roots.S03_accumulated;
  const accum = accumDigest ? await store.getJson<AccumulatedRelations>(accumDigest) : null;

  const totalItems = relationScope.total_cells;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const currentPage = Math.max(1, Math.min(page, totalPages));

  const startIdx = (currentPage - 1) * pageSize;
  const endIdx = Math.min(startIdx + pageSize, totalItems);
  const pageCellKeys = relationScope.cell_keys.slice(startIdx, endIdx);

  let acceptedCount = 0;
  let blockDisposedCount = 0;
  let pendingCount = 0;

  const items: RelationCell[] = [];
  for (const k of relationScope.cell_keys) {
    const cell = relationScope.cells[k];
    let status: "pending" | "accepted" | "block_disposed" | "reused" = "pending";

    if (accum?.cell_verdicts[k]) {
      status = "accepted";
      acceptedCount++;
    } else {
      // Check if covered by any block
      let inBlock = false;
      if (accum?.block_verdicts) {
        for (const b of Object.values(accum.block_verdicts)) {
          if (b.cell_keys.includes(k)) {
            inBlock = true;
            break;
          }
        }
      }
      if (inBlock) {
        status = "block_disposed";
        blockDisposedCount++;
      } else {
        pendingCount++;
      }
    }

    if (pageCellKeys.includes(k)) {
      items.push({
        ...cell,
        status,
      });
    }
  }

  return {
    request: foundRequest,
    page: currentPage,
    page_size: pageSize,
    total_pages: totalPages,
    total_items: totalItems,
    accepted_count: acceptedCount,
    block_disposed_count: blockDisposedCount,
    pending_count: pendingCount,
    items,
  };
}

export async function submitRelations(
  runStatus: RunStatus,
  submission: WorkSubmission,
  store: AnalysisArtifactStore,
): Promise<SubmitResult> {
  if (submission.kind !== "relations") {
    throw new RelationScopeError(`Expected kind 'relations', got '${submission.kind}'`, "INVALID_REQUEST");
  }

  const submissionDigest = computeCanonicalDigest(submission, "ariadne.work.submission");

  if (!runStatus.next_request || runStatus.next_request.request_id !== submission.request_id) {
    throw new RelationScopeError(
      `Submission request_id '${submission.request_id}' does not match pending request '${runStatus.next_request?.request_id}'`,
      "STALE_REVISION",
    );
  }

  // Idempotency check: exact replay of previously accepted submission
  if (runStatus.accepted_submissions?.includes(submissionDigest)) {
    return {
      accepted_submission_ref: submissionDigest,
      resolved_keys: Object.keys(submission.verdicts || {}),
      pending_keys: (runStatus.next_request?.pending_keys || []).filter(
        (k) => !Object.keys(submission.verdicts || {}).includes(k),
      ),
      conflicts: [],
      invalidated_refs: [],
      next_requests: runStatus.next_request ? [runStatus.next_request] : [],
      stage_status: "accumulating",
    };
  }

  const scopeDigest = runStatus.stage_roots.S03_scope;
  if (!scopeDigest) {
    throw new RelationScopeError("Relation scope must be prepared before submitting verdicts", "INVALID_REQUEST");
  }

  const relationScope = await store.getJson<RelationScope>(scopeDigest);
  if (!relationScope) {
    throw new RelationScopeError("Unable to load RelationScope from CAS", "INVALID_REQUEST");
  }

  const validScopeKeys = new Set(relationScope.cell_keys);

  // Load accumulated relations
  let accumulated: AccumulatedRelations = {
    atom_set_root: relationScope.atom_set_root,
    cell_verdicts: {},
    block_verdicts: {},
    supersessions: [],
  };

  if (runStatus.stage_roots.S03_accumulated) {
    const existing = await store.getJson<AccumulatedRelations>(runStatus.stage_roots.S03_accumulated);
    if (existing) {
      accumulated = existing;
    }
  }

  const supersedesSet = new Set(submission.supersedes || []);
  const resolvedInThisSubmission = new Set<string>();
  const conflicts: string[] = [];
  const invalidatedRefs: string[] = [];

  // Parse verdicts: can contain explicit cell verdicts and/or block verdicts
  const rawVerdicts = submission.verdicts || {};
  const explicitVerdicts: Record<string, RelationCellVerdict> = (rawVerdicts.cell_verdicts as any) || {};
  const blockVerdicts: Record<string, RelationBlockVerdict> = (rawVerdicts.block_verdicts as any) || {};

  // If verdicts are provided at top level
  for (const [key, val] of Object.entries(rawVerdicts)) {
    if (key === "cell_verdicts" || key === "block_verdicts") continue;
    if (key.startsWith("cell:")) {
      explicitVerdicts[key] = val as RelationCellVerdict;
    } else if (key.startsWith("block:")) {
      blockVerdicts[key] = val as RelationBlockVerdict;
    }
  }

  // 1. Validate block verdicts
  const cellsCoveredByBlocksInSubmission = new Set<string>();
  for (const [blockKey, bVerdict] of Object.entries(blockVerdicts)) {
    if (!bVerdict.cell_keys || !Array.isArray(bVerdict.cell_keys) || bVerdict.cell_keys.length === 0) {
      throw new RelationScopeError(`Block verdict '${blockKey}' has no cell_keys`, "INVALID_BLOCK");
    }
    if (!bVerdict.rationale || bVerdict.rationale.trim().length < 15) {
      throw new RelationScopeError(`Block verdict '${blockKey}' must provide meaningful rationale`, "INVALID_RATIONALE");
    }

    for (const cKey of bVerdict.cell_keys) {
      if (!validScopeKeys.has(cKey)) {
        throw new RelationScopeError(`Block '${blockKey}' contains foreign cell key '${cKey}'`, "FOREIGN_REFERENCE");
      }
      if (cellsCoveredByBlocksInSubmission.has(cKey)) {
        throw new RelationScopeError(
          `Cell '${cKey}' is covered by multiple blocks within the same submission`,
          "INVALID_BLOCK",
        );
      }
      cellsCoveredByBlocksInSubmission.add(cKey);
    }
  }

  // 2. Validate explicit cell verdicts
  const seenExplicitKeys = new Set<string>();
  for (const [cellKey, cVerdict] of Object.entries(explicitVerdicts)) {
    if (seenExplicitKeys.has(cellKey)) {
      throw new RelationScopeError(`Duplicate explicit cell verdict: ${cellKey}`, "DUPLICATE_KEY");
    }
    seenExplicitKeys.add(cellKey);

    if (!validScopeKeys.has(cellKey)) {
      throw new RelationScopeError(`Foreign cell key not in scope: ${cellKey}`, "FOREIGN_REFERENCE");
    }

    // Check conflict between explicit verdict and block verdict in same submission
    if (cellsCoveredByBlocksInSubmission.has(cellKey)) {
      throw new RelationScopeError(
        `Cell '${cellKey}' has both an explicit cell verdict and a block verdict in the same submission`,
        "INVALID_BLOCK",
      );
    }

    if (!cVerdict.relation) {
      throw new RelationScopeError(`Missing relation kind for cell ${cellKey}`, "INVALID_REQUEST");
    }
    if (!cVerdict.rationale || cVerdict.rationale.trim().length < 15) {
      throw new RelationScopeError(
        `Invalid rationale for cell ${cellKey}: must describe semantic relationship basis`,
        "INVALID_RATIONALE",
      );
    }

    // Check conflict with previously accepted verdicts without supersession
    if (accumulated.cell_verdicts[cellKey] && !supersedesSet.has(cellKey)) {
      throw new RelationScopeError(
        `Verdict for '${cellKey}' already exists without explicit supersession`,
        "VERDICT_CONFLICT",
      );
    }
  }

  // 3. Check block verdicts conflict with previously accepted explicit verdicts
  for (const [blockKey, bVerdict] of Object.entries(blockVerdicts)) {
    for (const cKey of bVerdict.cell_keys) {
      if (accumulated.cell_verdicts[cKey] && !supersedesSet.has(cKey) && !supersedesSet.has(blockKey)) {
        throw new RelationScopeError(
          `Block '${blockKey}' conflicts with already accepted explicit verdict for '${cKey}' without explicit supersession`,
          "VERDICT_CONFLICT",
        );
      }
    }
  }

  // 4. Commit accepted verdicts into accumulator
  for (const [cellKey, cVerdict] of Object.entries(explicitVerdicts)) {
    if (supersedesSet.has(cellKey)) {
      accumulated.supersessions.push({
        prior_ref: `verdict:${cellKey}:prior`,
        new_ref: `verdict:${cellKey}:${submissionDigest.slice(0, 12)}`,
        reason: submission.rationale || "superseded",
      });
      invalidatedRefs.push(`verdict:${cellKey}`);
    }
    accumulated.cell_verdicts[cellKey] = {
      ...cVerdict,
      cell_key: cellKey,
    };
    resolvedInThisSubmission.add(cellKey);
  }

  for (const [blockKey, bVerdict] of Object.entries(blockVerdicts)) {
    if (supersedesSet.has(blockKey)) {
      accumulated.supersessions.push({
        prior_ref: `block:${blockKey}:prior`,
        new_ref: `block:${blockKey}:${submissionDigest.slice(0, 12)}`,
        reason: submission.rationale || "superseded",
      });
      invalidatedRefs.push(`block:${blockKey}`);
    }
    accumulated.block_verdicts[blockKey] = {
      ...bVerdict,
      block_key: blockKey,
    };
    for (const cKey of bVerdict.cell_keys) {
      resolvedInThisSubmission.add(cKey);
    }
  }

  // Save accumulated relations in CAS
  const accumDigest = await store.putJson(accumulated, "ariadne.relations.accumulated");
  runStatus.stage_roots.S03_accumulated = accumDigest;

  if (!runStatus.accepted_submissions) {
    runStatus.accepted_submissions = [];
  }
  runStatus.accepted_submissions.push(submissionDigest);

  // Compute all resolved cells
  const allResolved = new Set<string>(Object.keys(accumulated.cell_verdicts));
  for (const b of Object.values(accumulated.block_verdicts)) {
    for (const cKey of b.cell_keys) {
      allResolved.add(cKey);
    }
  }

  const remainingPending = relationScope.cell_keys.filter((k) => !allResolved.has(k));
  runStatus.pending_obligations = runStatus.pending_obligations.map((obligation) =>
    obligation.stage === "S03" && obligation.id.startsWith("ob:s03:cell:") && allResolved.has(obligation.scope_key)
      ? { ...obligation, minimum_evidence: "satisfied_by_accepted_relation" }
      : obligation,
  );

  if (remainingPending.length === 0) {
    // All cells accounted for!
    runStatus.stage = "S02"; // Still S02 until S03 consistent shared core is accepted in Ticket 06
    runStatus.status = "awaiting_judgment";
    if (runStatus.next_request) {
      runStatus.next_request.pending_keys = [];
    }
    await store.saveRunStatus(runStatus);

    return {
      accepted_submission_ref: submissionDigest,
      resolved_keys: Array.from(resolvedInThisSubmission),
      pending_keys: [],
      conflicts: [],
      invalidated_refs: invalidatedRefs,
      next_requests: runStatus.next_request ? [runStatus.next_request] : [],
      stage_status: "scope_complete",
    };
  }

  // Partial submission: keep unresolved cells pending
  runStatus.stage = "S02";
  runStatus.status = "awaiting_judgment";
  if (runStatus.next_request) {
    runStatus.next_request = {
      ...runStatus.next_request,
      pending_keys: remainingPending,
    };
  }
  await store.saveRunStatus(runStatus);

  return {
    accepted_submission_ref: submissionDigest,
    resolved_keys: Array.from(resolvedInThisSubmission),
    pending_keys: remainingPending,
    conflicts: [],
    invalidated_refs: invalidatedRefs,
    next_requests: runStatus.next_request ? [runStatus.next_request] : [],
    stage_status: "accumulating",
  };
}
