import { computeCanonicalDigest } from "./canonical-serialization.js";
import { recordResultDependencies, replaceStageRoot } from "./invalidation.js";
import type {
  AcceptedBasis,
  AccumulatedRelations,
  AnalysisArtifactStore,
  BasisDimension,
  RelationBlockVerdict,
  RelationCell,
  RelationCellVerdict,
  RelationScope,
  RelationSemanticReuseWitness,
  RelationVerdictKind,
  RunStatus,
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

function relationCellContextDigest(cell: RelationCell): string {
  return computeCanonicalDigest(cell, "ariadne.relations.cell-context");
}

function isDigest(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function validateRelationVerdictRefs(
  aggregate: AccumulatedRelations,
  scope: RelationScope | null,
  store: AnalysisArtifactStore,
): Promise<boolean> {
  if (!isRecord(aggregate.cell_verdicts) || !isRecord(aggregate.block_verdicts) ||
    !isRecord(aggregate.verdict_refs || {})) return false;
  const cellKeys = Object.keys(aggregate.cell_verdicts);
  const blockKeys = Object.keys(aggregate.block_verdicts);
  const refs = aggregate.verdict_refs || {};
  const activeKeys = [...cellKeys, ...blockKeys].sort();
  if (Object.keys(refs).sort().join("\0") !== activeKeys.join("\0")) return false;
  if (activeKeys.length === 0) return true;
  const witnessList = Array.isArray(aggregate.semantic_reuse_witnesses)
    ? aggregate.semantic_reuse_witnesses
    : [];
  const reuseWitness = witnessList.at(-1);
  if (aggregate.reused_from_result_ref && (!reuseWitness ||
    reuseWitness.current_scope_digest !== aggregate.scope_digest ||
    reuseWitness.prior_result_ref !== aggregate.reused_from_result_ref)) return false;
  if (!scope || !isDigest(aggregate.source_vector_digest) ||
    scope.source_vector_digest !== aggregate.source_vector_digest ||
    scope.atom_set_root !== aggregate.atom_set_root ||
    !isDigest(scope.source_ir_root) || !isDigest(scope.accepted_basis_root)) return false;

  for (const cellKey of cellKeys) {
    const ref = refs[cellKey];
    if (!isDigest(ref)) return false;
    const payload = await store.getJson<Record<string, unknown>>(ref);
    const verdict = aggregate.cell_verdicts[cellKey];
    const receiptScope = reuseWitness?.verdict_refs?.[cellKey] === ref
      ? reuseWitness.prior_scope_digest
      : aggregate.scope_digest;
    if (!payload || payload.schema !== "relation-cell-verdict-v1" || payload.cell_key !== cellKey ||
      payload.scope_digest !== receiptScope || payload.source_vector_digest !== aggregate.source_vector_digest ||
      !isDigest(payload.submission_digest) || !payload.verdict ||
      computeCanonicalDigest(payload.verdict, "ariadne.relations.receipt-check") !==
        computeCanonicalDigest(verdict, "ariadne.relations.receipt-check")) return false;
  }
  for (const blockKey of blockKeys) {
    const ref = refs[blockKey];
    if (!isDigest(ref)) return false;
    const payload = await store.getJson<Record<string, unknown>>(ref);
    const verdict = aggregate.block_verdicts[blockKey];
    const receiptScope = reuseWitness?.verdict_refs?.[blockKey] === ref
      ? reuseWitness.prior_scope_digest
      : aggregate.scope_digest;
    if (!payload || payload.schema !== "relation-block-verdict-v1" || payload.block_key !== blockKey ||
      payload.scope_digest !== receiptScope || payload.source_vector_digest !== aggregate.source_vector_digest ||
      !isDigest(payload.submission_digest) || !payload.verdict ||
      computeCanonicalDigest(payload.verdict, "ariadne.relations.receipt-check") !==
        computeCanonicalDigest(verdict, "ariadne.relations.receipt-check")) return false;
  }
  return true;
}

async function validateRelationReuseWitness(
  aggregate: AccumulatedRelations,
  currentScope: RelationScope | null,
  store: AnalysisArtifactStore,
): Promise<boolean> {
  if (!await validateRelationVerdictRefs(aggregate, currentScope, store)) return false;
  if (!aggregate.reused_from_result_ref) return true;
  const witnessCandidate = Array.isArray(aggregate.semantic_reuse_witnesses)
    ? aggregate.semantic_reuse_witnesses.at(-1)
    : undefined;
  const witness = isRecord(witnessCandidate)
    ? witnessCandidate as unknown as RelationSemanticReuseWitness
    : undefined;
  if (!witness || !isRecord(witness.verdict_refs) || !isRecord(witness.cell_context_digests) ||
    witness.schema !== "relation-semantic-reuse-v1" ||
    witness.prior_result_ref !== aggregate.reused_from_result_ref ||
    witness.current_scope_digest !== aggregate.scope_digest ||
    witness.current_scope_digest === witness.prior_scope_digest ||
    !isDigest(witness.witness_ref) ||
    !isDigest(witness.witness_digest) ||
    !isDigest(witness.prior_result_ref) ||
    !isDigest(witness.prior_scope_digest) ||
    !isDigest(witness.current_scope_digest) ||
    !isDigest(witness.source_vector_digest) ||
    !isDigest(witness.prior_source_ir_root) ||
    !isDigest(witness.prior_accepted_basis_root) ||
    !isDigest(witness.current_source_ir_root) ||
    !isDigest(witness.current_accepted_basis_root) ||
    !currentScope ||
    currentScope.source_vector_digest !== witness.source_vector_digest ||
    currentScope.source_ir_root !== witness.current_source_ir_root ||
    currentScope.accepted_basis_root !== witness.current_accepted_basis_root) {
    return false;
  }

  const { witness_digest, witness_ref, ...witnessBody } = witness;
  const persistedWitness = { ...witnessBody, witness_digest };
  if (computeCanonicalDigest(witnessBody, "ariadne.relations.semantic-reuse-witness-content") !== witness_digest) return false;
  const storedWitness = await store.getJson<Record<string, unknown>>(witness_ref);
  if (!storedWitness || computeCanonicalDigest(storedWitness, "ariadne.relations.semantic-reuse-witness-content") !==
    computeCanonicalDigest(persistedWitness, "ariadne.relations.semantic-reuse-witness-content")) return false;
  const priorResult = await store.getJson<AccumulatedRelations>(witness.prior_result_ref);
  const priorScope = await store.getJson<RelationScope>(witness.prior_scope_digest);
  if (!priorResult || !isRecord(priorResult.verdict_refs || {}) ||
    !isRecord(priorResult.cell_verdicts) || !isRecord(priorResult.block_verdicts) ||
    !priorScope || !isRecord(priorScope.cells) || priorResult.scope_digest !== witness.prior_scope_digest ||
    priorResult.source_vector_digest !== witness.source_vector_digest ||
    priorScope.source_vector_digest !== witness.source_vector_digest ||
    priorScope.source_ir_root !== witness.prior_source_ir_root ||
    priorScope.accepted_basis_root !== witness.prior_accepted_basis_root) {
    return false;
  }

  const expectedCellDigests: Record<string, string> = {};
  for (const [verdictKey, verdictRef] of Object.entries(witness.verdict_refs || {})) {
    if (!isDigest(verdictRef) || priorResult.verdict_refs?.[verdictKey] !== verdictRef) return false;
    const cellVerdict = priorResult.cell_verdicts[verdictKey];
    const blockVerdict = priorResult.block_verdicts[verdictKey];
    const payload = await store.getJson<Record<string, unknown>>(verdictRef);
    if (!payload || payload.scope_digest !== witness.prior_scope_digest ||
      payload.source_vector_digest !== witness.source_vector_digest || !payload.verdict) return false;

    let cellKeys: string[];
    if (cellVerdict) {
      if (payload.schema !== "relation-cell-verdict-v1" || payload.cell_key !== verdictKey ||
        computeCanonicalDigest(payload.verdict, "ariadne.relations.reuse-check") !==
          computeCanonicalDigest(cellVerdict, "ariadne.relations.reuse-check")) return false;
      cellKeys = [verdictKey];
    } else if (blockVerdict) {
      if (payload.schema !== "relation-block-verdict-v1" || payload.block_key !== verdictKey ||
        computeCanonicalDigest(payload.verdict, "ariadne.relations.reuse-check") !==
          computeCanonicalDigest(blockVerdict, "ariadne.relations.reuse-check")) return false;
      cellKeys = blockVerdict.cell_keys;
    } else {
      return false;
    }
    for (const cellKey of cellKeys) {
      const priorCell = priorScope.cells[cellKey];
      const currentCell = currentScope.cells[cellKey];
      if (!priorCell || !currentCell) return false;
      const contextDigest = relationCellContextDigest(priorCell);
      if (contextDigest !== relationCellContextDigest(currentCell)) return false;
      expectedCellDigests[cellKey] = contextDigest;
    }
  }
  const expectedKeys = Object.keys(expectedCellDigests).sort();
  const witnessedKeys = Object.keys(witness.cell_context_digests || {}).sort();
  return expectedKeys.length > 0 && expectedKeys.join("\0") === witnessedKeys.join("\0") &&
    expectedKeys.every((cellKey) => witness.cell_context_digests[cellKey] === expectedCellDigests[cellKey]);
}

function resolveAtomFrameworks(sourceIR: SourceIRSet, runStatus: RunStatus): Map<string, string> {
  const revisions = new Map(runStatus.sources.map((source) => [source.framework_id, source]));
  const frameworkBySkill = new Map<string, string>();
  for (const [frameworkId, inventory] of Object.entries(runStatus.inventories)) {
    const revision = revisions.get(frameworkId);
    if (inventory.framework_id !== frameworkId || !revision || inventory.commit_sha !== revision.commit_sha) {
      throw new RelationScopeError(`Source inventory '${frameworkId}' does not bind its accepted source revision`, "INVALID_SOURCE_WITNESS");
    }
    for (const skill of inventory.skills) {
      const priorFramework = frameworkBySkill.get(skill.skill_id);
      if (priorFramework && priorFramework !== frameworkId) {
        throw new RelationScopeError(`Source skill '${skill.skill_id}' is ambiguous across framework inventories`, "INVALID_SOURCE_WITNESS");
      }
      frameworkBySkill.set(skill.skill_id, frameworkId);
    }
  }

  const frameworkByAtom = new Map<string, string>();
  for (const [skillKey, verdict] of Object.entries(sourceIR.skills)) {
    if (skillKey !== verdict.skill_id) {
      throw new RelationScopeError(`S01 skill membership '${skillKey}' does not match its explicit skill identity`, "INVALID_SOURCE_WITNESS");
    }
    const frameworkId = frameworkBySkill.get(verdict.skill_id);
    if (!frameworkId) {
      throw new RelationScopeError(`S01 skill '${verdict.skill_id}' has no exact accepted inventory identity`, "INVALID_SOURCE_WITNESS");
    }
    for (const atom of verdict.atoms) {
      if (!sourceIR.atoms[atom.ref]) {
        throw new RelationScopeError(`S01 skill '${verdict.skill_id}' references missing source atom '${atom.ref}'`, "INVALID_SOURCE_WITNESS");
      }
      const priorFramework = frameworkByAtom.get(atom.ref);
      if (priorFramework && priorFramework !== frameworkId) {
        throw new RelationScopeError(`Source atom '${atom.ref}' has conflicting framework identities`, "INVALID_SOURCE_WITNESS");
      }
      frameworkByAtom.set(atom.ref, frameworkId);
    }
  }

  for (const [unitKey, verdict] of Object.entries(sourceIR.source_unit_verdicts ?? {})) {
    if (unitKey !== verdict.source_unit_ref) {
      throw new RelationScopeError(`S01 source-unit membership '${unitKey}' does not match its explicit identity`, "INVALID_SOURCE_WITNESS");
    }
    const matchedFramework = runStatus.sources.find((source) => unitKey.startsWith(`source_unit:${source.framework_id}:`))?.framework_id;
    if (!matchedFramework) {
      throw new RelationScopeError(`S01 source unit '${unitKey}' has no exact accepted inventory identity`, "INVALID_SOURCE_WITNESS");
    }
    for (const atom of verdict.atoms) {
      if (!sourceIR.atoms[atom.ref]) {
        throw new RelationScopeError(`S01 source unit '${unitKey}' references missing source atom '${atom.ref}'`, "INVALID_SOURCE_WITNESS");
      }
      const priorFramework = frameworkByAtom.get(atom.ref);
      if (priorFramework && priorFramework !== matchedFramework) {
        throw new RelationScopeError(`Source atom '${atom.ref}' has conflicting framework identities`, "INVALID_SOURCE_WITNESS");
      }
      frameworkByAtom.set(atom.ref, matchedFramework);
    }
  }
  return frameworkByAtom;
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
  if (!s01Root || !sourceIRSet) {
    throw new RelationScopeError("Accepted S01 source IR is required to bind relation atoms to source identities", "INVALID_REQUEST");
  }
  const atoms = sourceIRSet.atoms;
  const frameworkByAtom = resolveAtomFrameworks(sourceIRSet, runStatus);

  // Sort atom refs canonically to guarantee deterministic cell ordering
  const sortedAtomRefs = Object.keys(acceptedBasis.atom_audits || {}).sort();
  const totalAtoms = sortedAtomRefs.length;
  const totalCells = (totalAtoms * (totalAtoms - 1)) / 2;

  const atomSetRoot = computeCanonicalDigest(sortedAtomRefs, "ariadne.relations.atom_set");

  const cellKeys: string[] = [];
  const cells: Record<string, RelationCell> = {};

  for (let i = 0; i < totalAtoms; i++) {
    const atomA = sortedAtomRefs[i];
    const defA = atoms[atomA];
    const auditA = acceptedBasis.atom_audits[atomA];
    const frameworkA = frameworkByAtom.get(atomA);
    if (!defA || !auditA) {
      throw new RelationScopeError(`Accepted atom '${atomA}' is missing its source definition or basis judgment`, "INVALID_SOURCE_WITNESS");
    }
    if (!frameworkA) {
      throw new RelationScopeError(`Accepted source atom '${atomA}' has no explicit framework/skill identity`, "INVALID_SOURCE_WITNESS");
    }

    for (let j = i + 1; j < totalAtoms; j++) {
      const atomB = sortedAtomRefs[j];
      const defB = atoms[atomB];
      const auditB = acceptedBasis.atom_audits[atomB];
      const frameworkB = frameworkByAtom.get(atomB);
      if (!defB || !auditB) {
        throw new RelationScopeError(`Accepted atom '${atomB}' is missing its source definition or basis judgment`, "INVALID_SOURCE_WITNESS");
      }
      if (!frameworkB) {
        throw new RelationScopeError(`Accepted source atom '${atomB}' has no explicit framework/skill identity`, "INVALID_SOURCE_WITNESS");
      }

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
        atom_context_digest_a: computeCanonicalDigest(defA, "ariadne.relations.atom-context"),
        atom_context_digest_b: computeCanonicalDigest(defB, "ariadne.relations.atom-context"),
        basis_judgment_digest_a: computeCanonicalDigest(auditA, "ariadne.relations.basis-judgment"),
        basis_judgment_digest_b: computeCanonicalDigest(auditB, "ariadne.relations.basis-judgment"),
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
    ...(sourceIRSet.source_vector_digest ? { source_vector_digest: sourceIRSet.source_vector_digest } : {}),
    source_ir_root: s01Root,
    accepted_basis_root: s02Root,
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
  const priorAccumulatedRoot = runStatus.stage_roots.S03_accumulated;
  let existingRelations = priorAccumulatedRoot
    ? await store.getJson<AccumulatedRelations>(priorAccumulatedRoot)
    : null;
  replaceStageRoot(runStatus, "S03_scope", scopeDigest);
  recordResultDependencies(runStatus, scopeDigest, [
    "root:S01", "root:S02", `base:${runStatus.base_generation}`, "rubric:relations:v1",
  ]);

  const now = new Date().toISOString();
  const request: WorkRequest = {
    request_id: computeCanonicalDigest(
      {
        run_id: runStatus.run_id,
        stage: "S03",
        kind: "relations",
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
    base_generation: runStatus.base_generation,
    hard_constraints: [
      "Complete triangular cell matrix (all pairs must be judged or block-disposed)",
      "Lexical score, name match, or category mismatch cannot classify novelty or exclude cells from semantic scope",
      "Explicit block membership, provenance, and rationale required for block dispositions",
      "Overlapping or contradictory explicit/block verdicts reject without state mutation",
      "Partial submissions keep unresolved cells visibly pending and cannot advance the stage",
    ],
    created_at: now,
  };

  const workSet: WorkRequestSet = {
    request,
    evidence_chunks: cells,
  };

  if (existingRelations) {
    const scopeCells = new Set(cellKeys);
    const priorScopeDigest = existingRelations.scope_digest;
    const previousScope = existingRelations.scope_digest
      ? await store.getJson<RelationScope>(existingRelations.scope_digest)
      : null;
    const sameSourceVector = Boolean(sourceIRSet.source_vector_digest) &&
      existingRelations.source_vector_digest === sourceIRSet.source_vector_digest;
    const reuseWitnessValid = await validateRelationReuseWitness(existingRelations, previousScope, store);
    const unchangedCellContext = (cellKey: string) => Boolean(
      sameSourceVector && reuseWitnessValid && previousScope?.cells[cellKey] && cells[cellKey] &&
      relationCellContextDigest(previousScope.cells[cellKey]) === relationCellContextDigest(cells[cellKey]),
    );
    const cellVerdicts: Record<string, RelationCellVerdict> = {};
    const blockVerdicts: Record<string, RelationBlockVerdict> = {};
    const verdictRefs: Record<string, string> = {};
    const cellContextDigests: Record<string, string> = {};
    for (const [cellKey, verdict] of Object.entries(existingRelations.cell_verdicts)) {
      const verdictRef = existingRelations.verdict_refs?.[cellKey];
      if (!scopeCells.has(cellKey) || !verdictRef || !unchangedCellContext(cellKey)) continue;
      cellVerdicts[cellKey] = verdict;
      verdictRefs[cellKey] = verdictRef;
      cellContextDigests[cellKey] = relationCellContextDigest(cells[cellKey]);
    }
    for (const [blockKey, block] of Object.entries(existingRelations.block_verdicts)) {
      const verdictRef = existingRelations.verdict_refs?.[blockKey];
      if (!verdictRef || block.cell_keys.length === 0 ||
        !block.cell_keys.every((cellKey) => scopeCells.has(cellKey) && unchangedCellContext(cellKey))) continue;
      blockVerdicts[blockKey] = block;
      verdictRefs[blockKey] = verdictRef;
      for (const cellKey of block.cell_keys) {
        cellContextDigests[cellKey] = relationCellContextDigest(cells[cellKey]);
      }
    }
    const hasReusedVerdicts = Object.keys(verdictRefs).length > 0;
    const needsRebind = existingRelations.atom_set_root !== atomSetRoot ||
      existingRelations.scope_digest !== scopeDigest ||
      existingRelations.source_vector_digest !== sourceIRSet.source_vector_digest ||
      Object.keys(cellVerdicts).length !== Object.keys(existingRelations.cell_verdicts).length ||
      Object.keys(blockVerdicts).length !== Object.keys(existingRelations.block_verdicts).length ||
      Object.keys(verdictRefs).length !== Object.keys(existingRelations.verdict_refs || {}).length;
    if (needsRebind) {
      existingRelations = {
        ...existingRelations,
        atom_set_root: atomSetRoot,
        scope_digest: scopeDigest,
        source_vector_digest: sourceIRSet.source_vector_digest,
        verdict_refs: verdictRefs,
        cell_verdicts: cellVerdicts,
        block_verdicts: blockVerdicts,
      };
      if (hasReusedVerdicts && priorAccumulatedRoot) {
        existingRelations.reused_from_result_ref = priorAccumulatedRoot;
      } else {
        delete existingRelations.reused_from_result_ref;
      }
      const scopeChanged = priorScopeDigest !== scopeDigest;
      if (hasReusedVerdicts && priorAccumulatedRoot && scopeChanged && priorScopeDigest && previousScope) {
        const witnessBody = {
          schema: "relation-semantic-reuse-v1" as const,
          prior_result_ref: priorAccumulatedRoot,
          prior_scope_digest: priorScopeDigest,
          current_scope_digest: scopeDigest,
          source_vector_digest: sourceIRSet.source_vector_digest!,
          prior_source_ir_root: previousScope.source_ir_root,
          prior_accepted_basis_root: previousScope.accepted_basis_root,
          current_source_ir_root: s01Root,
          current_accepted_basis_root: s02Root,
          verdict_refs: verdictRefs,
          cell_context_digests: cellContextDigests,
        };
        const witnessDigest = computeCanonicalDigest(witnessBody, "ariadne.relations.semantic-reuse-witness-content");
        const persistedWitness = { ...witnessBody, witness_digest: witnessDigest };
        const witnessRef = await store.putJson(persistedWitness, "ariadne.relations.semantic-reuse-witness");
        existingRelations.semantic_reuse_witnesses = [{
          ...persistedWitness,
          witness_ref: witnessRef,
        }];
      } else if (!hasReusedVerdicts) {
        delete existingRelations.semantic_reuse_witnesses;
      }
      if (hasReusedVerdicts && scopeChanged &&
        !await validateRelationReuseWitness(existingRelations, relationScope, store)) {
        throw new RelationScopeError("Semantic relation reuse witness failed exact scope, context, or receipt validation", "INVALID_REBIND_WITNESS");
      }
  if (sourceIRSet.source_vector_digest) existingRelations.source_vector_digest = sourceIRSet.source_vector_digest;
  if (priorAccumulatedRoot) existingRelations.previous_result_ref = priorAccumulatedRoot;
      const accumulatedRoot = await store.putJson(existingRelations, "ariadne.relations.accumulated");
      replaceStageRoot(runStatus, "S03_accumulated", accumulatedRoot);
      recordResultDependencies(runStatus, accumulatedRoot, [
    "root:S01", "root:S02", "root:S03_scope",
        ...(sourceIRSet.source_vector_digest ? [`source-vector:${sourceIRSet.source_vector_digest}`] : []),
        ...(priorAccumulatedRoot ? [priorAccumulatedRoot] : []),
      ]);
    }
  }
  const resolvedCells = new Set(Object.keys(existingRelations?.cell_verdicts || {}));
  for (const block of Object.values(existingRelations?.block_verdicts || {})) {
    for (const cellKey of block.cell_keys) resolvedCells.add(cellKey);
  }
  request.pending_keys = cellKeys.filter((cellKey) => !resolvedCells.has(cellKey));
  workSet.request = request;
  const requestRoot = await store.putJson(workSet, "ariadne.work.set");
  runStatus.stage_roots.S03_request = requestRoot;
  recordResultDependencies(runStatus, requestRoot, [
    "root:S01",
    "root:S02",
    "root:S03_scope",
    `base:${runStatus.base_generation}`,
    "rubric:relations:v1",
  ]);
  runStatus.next_request = request;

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
  const previousAccumulatedRoot = runStatus.stage_roots.S03_accumulated;
  let accumulated: AccumulatedRelations = {
    atom_set_root: relationScope.atom_set_root,
    scope_digest: scopeDigest,
    source_vector_digest: relationScope.source_vector_digest,
    cell_verdicts: {},
    block_verdicts: {},
    verdict_refs: {},
    supersessions: [],
  };

  if (previousAccumulatedRoot) {
    const existing = await store.getJson<AccumulatedRelations>(previousAccumulatedRoot);
    if (existing) {
      if (existing.atom_set_root !== relationScope.atom_set_root) {
        throw new RelationScopeError("Accumulated relation receipts do not bind the current accepted atom set", "STALE_ATOM_SET");
      }
      accumulated = existing;
    }
  }
  accumulated.verdict_refs ??= {};

  const submittedSupersessionRefs = submission.supersedes || [];
  const supersedesSet = new Set(submittedSupersessionRefs);
  if (supersedesSet.size !== submittedSupersessionRefs.length) {
    throw new RelationScopeError("Supersession references must be unique", "INVALID_SUPERSESSION");
  }
  const usedSupersessionRefs = new Set<string>();
  const blocksToReplace = new Set<string>();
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
  const incomingExplicitKeys = new Set(Object.keys(explicitVerdicts));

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

    // A prior block is a single verdict over its entire membership. Do not replace
    // only one cell under that block: all of its cells must be re-judged together.
    for (const [priorBlockKey, priorBlock] of Object.entries(accumulated.block_verdicts)) {
      if (!priorBlock.cell_keys.includes(cellKey)) continue;
      if (!priorBlock.cell_keys.every((priorCellKey) => incomingExplicitKeys.has(priorCellKey))) {
        throw new RelationScopeError(
          `Cell '${cellKey}' is covered by block '${priorBlockKey}'; supersede the complete block verdict`,
          "INVALID_SUPERSESSION",
        );
      }
      const priorRef = accumulated.verdict_refs[priorBlockKey];
      if (!priorRef || !supersedesSet.has(priorRef)) {
        throw new RelationScopeError(
          `Block '${priorBlockKey}' must be superseded by its exact accepted verdict reference`,
          "VERDICT_CONFLICT",
        );
      }
      usedSupersessionRefs.add(priorRef);
      blocksToReplace.add(priorBlockKey);
    }

    if (accumulated.cell_verdicts[cellKey]) {
      const priorRef = accumulated.verdict_refs[cellKey];
      if (!priorRef || !supersedesSet.has(priorRef)) {
        throw new RelationScopeError(
          `Verdict for '${cellKey}' already exists without explicit supersession of its exact accepted verdict reference`,
          "VERDICT_CONFLICT",
        );
      }
      usedSupersessionRefs.add(priorRef);
    }
  }

  // 3. Check block verdicts conflict with previously accepted explicit verdicts
  for (const [blockKey, bVerdict] of Object.entries(blockVerdicts)) {
    const priorBlockForKey = accumulated.block_verdicts[blockKey];
    if (priorBlockForKey) {
      const priorRef = accumulated.verdict_refs[blockKey];
      if (!priorRef || !supersedesSet.has(priorRef)) {
        throw new RelationScopeError(
          `Block '${blockKey}' already exists; supersedes must include its exact accepted verdict reference`,
          "VERDICT_CONFLICT",
        );
      }
      usedSupersessionRefs.add(priorRef);
      blocksToReplace.add(blockKey);
    }
    for (const cKey of bVerdict.cell_keys) {
      if (accumulated.cell_verdicts[cKey]) {
        const priorRef = accumulated.verdict_refs[cKey];
        if (!priorRef || !supersedesSet.has(priorRef)) {
          throw new RelationScopeError(
            `Block '${blockKey}' conflicts with accepted cell '${cKey}' without explicit supersession of its exact accepted verdict reference`,
            "VERDICT_CONFLICT",
          );
        }
        usedSupersessionRefs.add(priorRef);
      }
      for (const [priorBlockKey, priorBlock] of Object.entries(accumulated.block_verdicts)) {
        if (!priorBlock.cell_keys.includes(cKey) || priorBlockKey === blockKey) continue;
        throw new RelationScopeError(
          `Block '${blockKey}' overlaps accepted block '${priorBlockKey}'; replace the original block under its exact key`,
          "INVALID_SUPERSESSION",
        );
      }
    }
  }

  for (const ref of supersedesSet) {
    if (!usedSupersessionRefs.has(ref)) {
      throw new RelationScopeError(
        `Supersession reference '${ref}' is stale or does not identify an incoming accepted verdict`,
        "INVALID_SUPERSESSION",
      );
    }
  }

  // Remove any complete prior block whose accepted ref is explicitly superseded.
  // Its immutable verdict remains in CAS and in the supersession lineage below.
  const replacedBlocks = new Map<string, RelationBlockVerdict>();
  const replacedBlockRefs = new Map<string, string>();
  for (const blockKey of blocksToReplace) {
    const priorBlock = accumulated.block_verdicts[blockKey];
    const priorRef = accumulated.verdict_refs[blockKey];
    if (!priorBlock || !priorRef) continue;
    replacedBlocks.set(blockKey, priorBlock);
    replacedBlockRefs.set(blockKey, priorRef);
    delete accumulated.block_verdicts[blockKey];
    delete accumulated.verdict_refs[blockKey];
  }

  // 4. Commit accepted verdicts into accumulator
  for (const [cellKey, cVerdict] of Object.entries(explicitVerdicts)) {
    const priorCellRef = accumulated.verdict_refs[cellKey];
    const verdict = { ...cVerdict, cell_key: cellKey };
    const nextRef = await store.putJson({
      schema: "relation-cell-verdict-v1",
      cell_key: cellKey,
      scope_digest: scopeDigest,
      source_vector_digest: relationScope.source_vector_digest,
      submission_digest: submissionDigest,
      verdict,
    }, "ariadne.relations.cell-verdict");
    if (priorCellRef) {
      accumulated.supersessions.push({
        prior_ref: priorCellRef,
        new_ref: nextRef,
        reason: submission.rationale || "superseded",
      });
      invalidatedRefs.push(priorCellRef);
    }
    for (const [priorBlockKey, priorBlock] of replacedBlocks) {
      if (!priorBlock.cell_keys.includes(cellKey)) continue;
      const priorBlockRef = replacedBlockRefs.get(priorBlockKey);
      if (!priorBlockRef) continue;
      accumulated.supersessions.push({
        prior_ref: priorBlockRef,
        new_ref: nextRef,
        reason: submission.rationale || "superseded",
      });
      invalidatedRefs.push(priorBlockRef);
    }
    accumulated.cell_verdicts[cellKey] = verdict;
    accumulated.verdict_refs[cellKey] = nextRef;
    resolvedInThisSubmission.add(cellKey);
  }

  for (const [blockKey, bVerdict] of Object.entries(blockVerdicts)) {
    const verdict = {
      ...bVerdict,
      block_key: blockKey,
    };
    const nextRef = await store.putJson({
      schema: "relation-block-verdict-v1",
      block_key: blockKey,
      scope_digest: scopeDigest,
      source_vector_digest: relationScope.source_vector_digest,
      submission_digest: submissionDigest,
      verdict,
    }, "ariadne.relations.block-verdict");
    const priorBlockRef = replacedBlockRefs.get(blockKey);
    if (priorBlockRef) {
      accumulated.supersessions.push({
        prior_ref: priorBlockRef,
        new_ref: nextRef,
        reason: submission.rationale || "superseded",
      });
      invalidatedRefs.push(priorBlockRef);
    }
    for (const cKey of verdict.cell_keys) {
      const priorCellRef = accumulated.verdict_refs[cKey];
      if (priorCellRef) {
        accumulated.supersessions.push({
          prior_ref: priorCellRef,
          new_ref: nextRef,
          reason: submission.rationale || "superseded",
        });
        invalidatedRefs.push(priorCellRef);
      }
      delete accumulated.cell_verdicts[cKey];
      delete accumulated.verdict_refs[cKey];
      resolvedInThisSubmission.add(cKey);
    }
    accumulated.block_verdicts[blockKey] = verdict;
    accumulated.verdict_refs[blockKey] = nextRef;
  }

  // Save accumulated relations in CAS
  if (relationScope.source_vector_digest) accumulated.source_vector_digest = relationScope.source_vector_digest;
  if (previousAccumulatedRoot) accumulated.previous_result_ref = previousAccumulatedRoot;
  else delete accumulated.previous_result_ref;
  const accumDigest = await store.putJson(accumulated, "ariadne.relations.accumulated");
  runStatus.stage_roots.S03_accumulated = accumDigest;
  recordResultDependencies(runStatus, accumDigest, [
    "root:S01", "root:S02", "root:S03_scope",
    ...(relationScope.source_vector_digest ? [`source-vector:${relationScope.source_vector_digest}`] : []),
    ...(previousAccumulatedRoot ? [previousAccumulatedRoot] : []),
  ]);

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
