import { computeCanonicalDigest } from "./canonical-serialization.js";
import { recordResultDependencies } from "./invalidation.js";
import type {
  AcceptedSharedCore,
  AccumulatedRelations,
  AnalysisArtifactStore,
  AtomDisposition,
  ComponentDefinitionV2,
  RelationCellVerdict,
  RelationScope,
  RelationVerdictKind,
  RunStatus,
  SharedClassResult,
  SourceIRSet,
  SubmitResult,
  WorkRequest,
  WorkSubmission,
} from "./types.js";

export class SharedCoreError extends Error {
  constructor(
    message: string,
    public code: string,
  ) {
    super(message);
    this.name = "SharedCoreError";
  }
}

interface SharedClassSubmission {
  domain?: string;
  members: string[];
  exemplar_ref: string;
  exemplar_rationale: string;
  disposition_map?: Record<string, "IDENTICAL" | "EXTENSION" | "ALTERNATIVE_MODE">;
  residuals?: SharedClassResult["residuals"];
  canonical_definition?: Partial<Pick<ComponentDefinitionV2, "normative_statement" | "canonical_body">>;
}

export function lookupRelation(
  atomA: string,
  atomB: string,
  accumulated: AccumulatedRelations,
): { relation: RelationVerdictKind; direction?: string; rationale?: string } | null {
  const cellKey1 = `cell:${atomA}::${atomB}`;
  const cellKey2 = `cell:${atomB}::${atomA}`;

  if (accumulated.cell_verdicts[cellKey1]) {
    const v = accumulated.cell_verdicts[cellKey1];
    return { relation: v.relation, direction: v.direction, rationale: v.rationale };
  }
  if (accumulated.cell_verdicts[cellKey2]) {
    const v = accumulated.cell_verdicts[cellKey2];
    let dir = v.direction;
    if (dir === "a_extends_b") dir = "b_extends_a";
    else if (dir === "b_extends_a") dir = "a_extends_b";
    return { relation: v.relation, direction: dir, rationale: v.rationale };
  }

  // Check block verdicts
  for (const b of Object.values(accumulated.block_verdicts || {})) {
    if (b.cell_keys.includes(cellKey1) || b.cell_keys.includes(cellKey2)) {
      return { relation: b.relation, rationale: b.rationale };
    }
  }

  return null;
}

export function detectContradictionTriangles(
  atomRefs: string[],
  accumulated: AccumulatedRelations,
  domainSeparations: Array<{ atoms: string[]; justification: string }> = [],
): Array<{ triplet: [string, string, string]; reason: string }> {
  const separatedPairs = new Set<string>();
  for (const ds of domainSeparations) {
    for (let i = 0; i < ds.atoms.length; i++) {
      for (let j = i + 1; j < ds.atoms.length; j++) {
        separatedPairs.add(`${ds.atoms[i]}::${ds.atoms[j]}`);
        separatedPairs.add(`${ds.atoms[j]}::${ds.atoms[i]}`);
      }
    }
  }

  const triangles: Array<{ triplet: [string, string, string]; reason: string }> = [];

  for (let i = 0; i < atomRefs.length; i++) {
    const a = atomRefs[i];
    for (let j = i + 1; j < atomRefs.length; j++) {
      const b = atomRefs[j];
      const relAB = lookupRelation(a, b, accumulated);
      if (!relAB || relAB.relation !== "IDENTICAL") continue;

      for (let k = j + 1; k < atomRefs.length; k++) {
        const c = atomRefs[k];
        const relBC = lookupRelation(b, c, accumulated);
        if (!relBC || relBC.relation !== "IDENTICAL") continue;

        const relAC = lookupRelation(a, c, accumulated);
        if (relAC && relAC.relation === "CONFLICT") {
          const pairKey = `${a}::${c}`;
          if (!separatedPairs.has(pairKey)) {
            triangles.push({
              triplet: [a, b, c],
              reason: `IDENTICAL(${a},${b}), IDENTICAL(${b},${c}), but CONFLICT(${a},${c}) without domain separation`,
            });
          }
        }
      }
    }
  }

  return triangles;
}

export async function submitSharedCore(
  runStatus: RunStatus,
  submission: WorkSubmission,
  store: AnalysisArtifactStore,
): Promise<SubmitResult> {
  const scopeDigest = runStatus.stage_roots.S03_scope;
  if (!scopeDigest) {
    throw new SharedCoreError("Relation scope must be prepared before accepting shared core", "INVALID_REQUEST");
  }

  const relationScope = await store.getJson<RelationScope>(scopeDigest);
  if (!relationScope) {
    throw new SharedCoreError("Unable to load RelationScope from CAS", "INVALID_REQUEST");
  }

  const accumDigest = runStatus.stage_roots.S03_accumulated;
  const accumulated: AccumulatedRelations = accumDigest
    ? ((await store.getJson<AccumulatedRelations>(accumDigest)) || {
        atom_set_root: relationScope.atom_set_root,
        cell_verdicts: {},
        block_verdicts: {},
        supersessions: [],
      })
    : {
        atom_set_root: relationScope.atom_set_root,
        cell_verdicts: {},
        block_verdicts: {},
        supersessions: [],
      };

  // Verify all cells are resolved
  const allResolvedCells = new Set(Object.keys(accumulated.cell_verdicts));
  for (const b of Object.values(accumulated.block_verdicts)) {
    for (const cKey of b.cell_keys) {
      allResolvedCells.add(cKey);
    }
  }

  const pendingCells = relationScope.cell_keys.filter((k) => !allResolvedCells.has(k));
  if (pendingCells.length > 0) {
    throw new SharedCoreError(
      `Cannot accept shared core: ${pendingCells.length} cells remain unjudged`,
      "PENDING_CELLS",
    );
  }

  const s01Root = runStatus.stage_roots.S01;
  const sourceIRSet = s01Root ? ((await store.getJson(s01Root)) as SourceIRSet | null) : null;
  if (!sourceIRSet) {
    throw new SharedCoreError("Unable to load SourceIRSet from CAS", "INVALID_REQUEST");
  }

  const domainSeparations = (submission.verdicts?.domain_separations as any) || [];

  // Check for contradiction triangles
  const triangles = detectContradictionTriangles(relationScope.sorted_atom_refs, accumulated, domainSeparations);
  if (triangles.length > 0) {
    throw new SharedCoreError(
      `Contradiction triangle rejected: ${triangles[0].reason}`,
      "CONTRADICTION_TRIANGLE",
    );
  }

  // Build classes and dispositions
  const classes: Record<string, SharedClassResult> = {};
  const atomDispositions: Record<string, AtomDisposition> = {};
  const quarantinedAtoms: string[] = [];
  const sourceOnlyAtoms: string[] = [];

  const rawClasses = (submission.verdicts?.classes as Record<string, SharedClassSubmission>) || {};

  // Track atoms grouped into shared classes
  const assignedAtoms = new Set<string>();

  for (const [classKey, classDef] of Object.entries(rawClasses)) {
    if (!classDef.members || !Array.isArray(classDef.members) || classDef.members.length < 2) {
      throw new SharedCoreError(`Shared class '${classKey}' must contain at least 2 member atoms`, "INVALID_CLASS");
    }
    if (new Set(classDef.members).size !== classDef.members.length) {
      throw new SharedCoreError(`Shared class '${classKey}' contains duplicate member atoms`, "INVALID_CLASS");
    }
    for (const m of classDef.members) {
      if (!sourceIRSet.atoms[m]) {
        throw new SharedCoreError(`Member atom '${m}' in class '${classKey}' does not resolve`, "INVALID_CLASS");
      }
    }

    const dispositionMap = { ...(classDef.disposition_map ?? {}) };
    for (const member of classDef.members) dispositionMap[member] ??= "IDENTICAL";

    if (!classDef.exemplar_ref || !classDef.members.includes(classDef.exemplar_ref)) {
      throw new SharedCoreError(
        `Class '${classKey}' exemplar '${classDef.exemplar_ref}' must be an explicit member of the class`,
        "UNRESOLVED_EXEMPLAR",
      );
    }

    validateClassPairDispositions(classKey, classDef.members, dispositionMap, accumulated);

    if (!classDef.exemplar_rationale || classDef.exemplar_rationale.trim().length < 15) {
      throw new SharedCoreError(
        `Class '${classKey}' must provide meaningful exemplar rationale (not an invented rank)`,
        "INVALID_RATIONALE",
      );
    }

    for (const m of classDef.members) {
      assignedAtoms.add(m);

      if (dispositionMap[m] === "EXTENSION") {
        atomDispositions[m] = "delta";
        // Check residual coverage
        if (!classDef.residuals?.[m]?.delta_statement) {
          throw new SharedCoreError(
            `Extension member '${m}' in class '${classKey}' requires explicit residual delta statement`,
            "INVALID_CLASS",
          );
        }
      } else if (dispositionMap[m] === "ALTERNATIVE_MODE") {
        atomDispositions[m] = "mode";
      } else {
        atomDispositions[m] = "shared";
      }
    }

    const exemplarAtom = sourceIRSet.atoms[classDef.exemplar_ref];
    const canonicalDef: ComponentDefinitionV2 = {
      ref: `cmp:shared:${classKey}:core`,
      dimension: exemplarAtom.dimension,
      normative_statement: classDef.canonical_definition?.normative_statement || exemplarAtom.normative_statement,
      origin: "derived",
      source_witnesses: classDef.members.flatMap((m) => sourceIRSet.atoms[m]?.source_witnesses || []),
      spans: classDef.members.flatMap((m) => sourceIRSet.atoms[m]?.spans || []),
      applicability: classDef.domain || "shared",
    };

    classes[classKey] = {
      class_id: classKey,
      domain: classDef.domain || "shared",
      members: classDef.members,
      exemplar_ref: classDef.exemplar_ref,
      exemplar_rationale: classDef.exemplar_rationale,
      canonical_definition: canonicalDef,
      disposition_map: dispositionMap,
      residuals: classDef.residuals,
    };
  }

  // Derive dispositions for remaining unassigned atoms
  for (const atomRef of relationScope.sorted_atom_refs) {
    if (assignedAtoms.has(atomRef)) continue;

    // Check if involved in conflict
    let hasConflict = false;
    for (const otherRef of relationScope.sorted_atom_refs) {
      if (otherRef === atomRef) continue;
      const rel = lookupRelation(atomRef, otherRef, accumulated);
      if (rel?.relation === "CONFLICT") {
        hasConflict = true;
        break;
      }
    }

    if (hasConflict) {
      atomDispositions[atomRef] = "conflict";
      quarantinedAtoms.push(atomRef);
    } else {
      atomDispositions[atomRef] = "source_only";
      sourceOnlyAtoms.push(atomRef);
    }
  }

  const now = new Date().toISOString();
  const submissionDigest = computeCanonicalDigest(submission, "ariadne.work.submission");

  const acceptedCore: AcceptedSharedCore = {
    core_ref: `core:${runStatus.run_id}:${Date.now()}`,
    atom_set_root: relationScope.atom_set_root,
    scope_digest: scopeDigest,
    base_generation: relationScope.base_generation ?? runStatus.base_generation,
    classes,
    atom_dispositions: atomDispositions,
    quarantined_atoms: quarantinedAtoms,
    source_only_atoms: sourceOnlyAtoms,
    created_at: now,
  };

  const coreDigest = await store.putJson(acceptedCore, "ariadne.core.accepted");
  runStatus.stage_roots.S03 = coreDigest;
  recordResultDependencies(runStatus, coreDigest, [
    `root:S03_scope`,
    `root:S03_accumulated`,
    `root:S01`,
    `base:${relationScope.base_generation ?? runStatus.base_generation}`,
    "rubric:shared-core:v1",
  ]);
  runStatus.pending_obligations = runStatus.pending_obligations.map((obligation) =>
    obligation.stage === "S03" && obligation.id.startsWith("ob:s03:set:")
      ? { ...obligation, minimum_evidence: "satisfied_by_accepted_relation_set" }
      : obligation,
  );
  runStatus.stage = "S03";
  runStatus.status = "advanced";

  // Prepare next request for S04 Composition
  const s04Request: WorkRequest = {
    request_id: computeCanonicalDigest(
      {
        run_id: runStatus.run_id,
        stage: "S04",
        kind: "composition",
        core_root: coreDigest,
      },
      "ariadne.work.request",
    ),
    run_id: runStatus.run_id,
    run_revision: `rev-${Date.now()}`,
    stage: "S04",
    kind: "composition",
    scope: Object.keys(classes),
    pending_keys: Object.keys(classes),
    expected_schema: "AcceptedCompositionPlan",
    hard_constraints: [
      "Accept canonical bodies and bundle specs without heuristic arbitration",
      "Explicit mode predicates and complete mode bodies",
      "All source realization recipes account for source obligations",
    ],
    created_at: now,
  };

  runStatus.next_request = s04Request;
  await store.saveRunStatus(runStatus);

  return {
    accepted_submission_ref: submissionDigest,
    resolved_keys: Object.keys(classes),
    pending_keys: [],
    conflicts: [],
    invalidated_refs: [],
    next_requests: [s04Request],
    stage_status: "advanced",
  };
}

function validateClassPairDispositions(
  classKey: string,
  members: string[],
  dispositions: Record<string, "IDENTICAL" | "EXTENSION" | "ALTERNATIVE_MODE">,
  accumulated: AccumulatedRelations,
): void {
  for (const atomRef of Object.keys(dispositions)) {
    if (!members.includes(atomRef)) {
      throw new SharedCoreError(
        `Shared class '${classKey}' has a disposition for non-member atom '${atomRef}'`,
        "RELATION_DISPOSITION_MISMATCH",
      );
    }
    if (!(["IDENTICAL", "EXTENSION", "ALTERNATIVE_MODE"] as const).includes(dispositions[atomRef])) {
      throw new SharedCoreError(
        `Shared class '${classKey}' has an unsupported disposition for member atom '${atomRef}'`,
        "RELATION_DISPOSITION_MISMATCH",
      );
    }
  }

  for (let i = 0; i < members.length; i++) {
    for (let j = i + 1; j < members.length; j++) {
      const left = members[i];
      const right = members[j];
      const pair = lookupRelation(left, right, accumulated);
      if (!pair) {
        throw new SharedCoreError(
          `Shared class '${classKey}' has no accepted pair verdict for '${left}' and '${right}'`,
          "RELATION_DISPOSITION_MISMATCH",
        );
      }
      const leftDisposition = dispositions[left] ?? "IDENTICAL";
      const rightDisposition = dispositions[right] ?? "IDENTICAL";
      if (pair.relation === "INDEPENDENT" || pair.relation === "CONFLICT") {
        throw new SharedCoreError(
          `Shared class '${classKey}' cannot include ${pair.relation} pair '${left}' and '${right}'`,
          "RELATION_DISPOSITION_MISMATCH",
        );
      }
      if (pair.relation === "IDENTICAL" && (leftDisposition !== "IDENTICAL" || rightDisposition !== "IDENTICAL")) {
        throw new SharedCoreError(
          `Shared class '${classKey}' dispositions for IDENTICAL pair '${left}' and '${right}' must both be IDENTICAL`,
          "RELATION_DISPOSITION_MISMATCH",
        );
      }
      if (pair.relation === "EXTENSION") {
        const extensionMember = pair.direction === "a_extends_b"
          ? left
          : pair.direction === "b_extends_a"
          ? right
          : undefined;
        const baseMember = extensionMember === left ? right : extensionMember === right ? left : undefined;
        if (
          !extensionMember ||
          !baseMember ||
          dispositions[extensionMember] !== "EXTENSION" ||
          dispositions[baseMember] === "EXTENSION"
        ) {
          throw new SharedCoreError(
            `Shared class '${classKey}' extension dispositions do not match the directional pair verdict for '${left}' and '${right}'`,
            "RELATION_DISPOSITION_MISMATCH",
          );
        }
      }
      if (
        pair.relation === "CROSS_MODE" &&
        (leftDisposition === "EXTENSION" || rightDisposition === "EXTENSION" ||
          (leftDisposition !== "ALTERNATIVE_MODE" && rightDisposition !== "ALTERNATIVE_MODE"))
      ) {
        throw new SharedCoreError(
          `Shared class '${classKey}' must preserve CROSS_MODE pair '${left}' and '${right}' as an alternative mode`,
          "RELATION_DISPOSITION_MISMATCH",
        );
      }
    }
  }
}
