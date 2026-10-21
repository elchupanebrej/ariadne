import { randomUUID } from "node:crypto";
import { computeCanonicalDigest } from "./canonical-serialization.js";
import { invalidateResultClosure, invalidateRootAndDependents, recordResultDependencies } from "./invalidation.js";
import { buildSourceInventory } from "./inventory.js";
import {
  continueAtomization,
  prepareAtomizationRequest,
  showAtomizationRequest,
  submitAtomization,
} from "./atomization.js";
import {
  continueBasisAudit,
  prepareBasisAuditRequest,
  showBasisAuditRequest,
  submitBasisAudit,
} from "./basis-audit.js";
import {
  prepareRelationScopeRequest,
  showRelationScopeRequest,
  submitRelations,
} from "./relations.js";
import { submitSharedCore } from "./shared-core.js";
import {
  prepareCompositionPlanRequest,
  showCompositionPlanRequest,
  submitCompositionPlan,
} from "./composition-plan.js";
import { compileSharedBundles } from "./bundle-compilation.js";
import {
  compilePortableSourceRealizations,
  CandidateSkillLoader,
} from "./source-realizations.js";
import {
  buildCommandClosures,
  invokeSourceCommand,
  restoreSourceArchive,
  compileNativeExecutionProjection,
} from "./command-closures.js";
import {
  freezeTrialPlan,
  deriveTrialRequests,
  validateExecutionReceipt,
  validateQualitativeReceipt,
  aggregateTrialResults,
  createStoreArtifactResolver,
  computeHostConfigDigest,
  type TrialPlan,
  type ExecutionReceipt,
  type QualitativeReceipt,
  type ComparisonResult,
  type TrustPolicy,
  type ValidationOutcome,
} from "./trial-receipts.js";
import type {
  AnalysisArtifactStore,
  CompletionReport,
  ComposeRequest,
  InvalidatedResult,
  AccumulatedRelations,
  PendingObligation,
  RelationScope,
  RunStatus,
  SourceInventory,
  SourceIRSet,
  SourceRegistration,
  SourceRevision,
  StageId,
  SubmitResult,
  WorkRequest,
  WorkRequestSet,
  WorkSubmission,
  InvalidationPlan,
} from "./types.js";
import {
  sealApprovedGeneration as sealGenerationCandidate,
  type GenerationSealRequestWithBytes,
  type GenerationSealResult,
} from "./generation.js";
import { WorkSubmissionSchema } from "./types.js";

export async function startComposition(
  request: ComposeRequest,
  store: AnalysisArtifactStore,
  options: { storageRoot?: string } = {},
): Promise<RunStatus> {
  if (!request.sources || request.sources.length === 0) {
    throw new Error("ComposeRequest requires at least one source registration");
  }

  const storageRoot = options.storageRoot || ".harness-lab";
  const sources: SourceRevision[] = [];
  const inventories: Record<string, SourceInventory> = {};
  const stageRoots: Record<string, string> = {};

  for (const src of request.sources) {
    const { revision, inventory } = await buildSourceInventory(src, storageRoot);
    sources.push(revision);
    inventories[revision.framework_id] = inventory;
  }

  // S00 Stage Root is the canonical hash of all source inventories
  const s00Payload = {
    sources,
    inventories,
    base_generation: request.base_generation || "empty",
  };
  const s00Root = await store.putJson(s00Payload, "ariadne.stage.S00");
  stageRoots.S00 = s00Root;

  // Derive run ID
  const runDigest = computeCanonicalDigest({
    sources: sources.map((s) => ({ framework_id: s.framework_id, commit_sha: s.commit_sha })),
    base_generation: request.base_generation || "empty",
  }, "ariadne.composition.run");
  const runId = `run-${runDigest.slice(0, 16)}`;
  const now = new Date().toISOString();

  // Create pending obligations for S01 Atomization
  const pendingObligations: PendingObligation[] = [];
  const atomizationScope: string[] = [];

  for (const src of sources) {
    const inv = inventories[src.framework_id];
    for (const skill of inv.skills) {
      atomizationScope.push(skill.skill_id);
      pendingObligations.push({
        id: `ob:s01:${skill.skill_id}`,
        stage: "S01",
        scope_key: skill.skill_id,
        requirement_ids: ["R02"],
        claim_ref: `clm:atomization:${skill.skill_id}`,
        required_method: "external-llm-judgment",
        minimum_evidence: "source-span-witnesses",
        reason: `Requires external atomic semantic decomposition and responsibility specification for ${skill.name}`,
      });
    }
  }

  const nextRequest: WorkRequest = {
    request_id: computeCanonicalDigest({
      run_id: runId,
      stage: "S01",
      kind: "atomization",
      scope: atomizationScope,
    }, "ariadne.work.request"),
    run_id: runId,
    run_revision: "rev-001",
    stage: "S01",
    kind: "atomization",
    scope: atomizationScope,
    pending_keys: atomizationScope,
    expected_schema: "SourceIRSetProposal",
    hard_constraints: [
      "No category assignment alone as proof of atomicity",
      "Conserve all source spans and text",
      "Explicit responsibility and dependency boundaries",
    ],
    created_at: now,
  };

  const initialStatus: RunStatus = {
    run_id: runId,
    run_revision: "rev-001",
    stage: "S00",
    status: "awaiting_judgment",
    run_complete: false,
    approval_state: "unapproved",
    activation_state: "inactive",
    base_generation: request.base_generation || "empty",
    sources,
    inventories,
    pending_obligations: pendingObligations,
    next_request: nextRequest,
    stage_roots: stageRoots,
    created_at: now,
    updated_at: now,
  };

  await store.saveRunStatus(initialStatus);
  return initialStatus;
}

export async function getCompositionStatus(
  runId: string,
  store: AnalysisArtifactStore,
): Promise<RunStatus> {
  const status = await store.loadRunStatus(runId);
  if (!status) {
    throw new Error(`Composition run '${runId}' not found`);
  }
  return status;
}

function nextRunRevision(current: string): string {
  const parsed = /^rev-(\d+)$/.exec(current);
  const next = parsed ? Number(parsed[1]) + 1 : 2;
  return `rev-${String(next).padStart(3, "0")}`;
}

/**
 * Pins a run to a new immutable base and reopens every accepted result that depends on
 * the previous base. Existing CAS objects and invalidation receipts remain immutable.
 */
export async function rebaseComposition(
  runRef: RunStatus | string,
  baseGeneration: string,
  store: AnalysisArtifactStore,
): Promise<InvalidationPlan> {
  const requestedBase = baseGeneration.trim();
  if (!requestedBase || requestedBase === "empty") {
    throw new Error("Rebase requires a non-empty pinned generation reference");
  }

  const runId = typeof runRef === "string" ? runRef : runRef.run_id;
  const persisted = await store.loadRunStatus(runId);
  if (!persisted) throw new Error(`Composition run '${runId}' not found`);
  if (typeof runRef !== "string" && runRef.run_revision !== persisted.run_revision) {
    const error = new Error(
      `Run '${runId}' changed from ${runRef.run_revision} to ${persisted.run_revision}; reload before rebasing`,
    ) as Error & { code?: string };
    error.code = "RUN_CHANGED";
    throw error;
  }
  if (persisted.base_generation === requestedBase) {
    throw new Error(`Run '${runId}' is already pinned to generation '${requestedBase}'`);
  }

  const status: RunStatus = {
    ...persisted,
    stage_roots: { ...persisted.stage_roots },
    pending_obligations: [...persisted.pending_obligations],
    result_dependencies: { ...(persisted.result_dependencies ?? {}) },
    invalidated_results: [...(persisted.invalidated_results ?? [])],
  };
  const previousBase = status.base_generation;
  const nextRevision = nextRunRevision(status.run_revision);
  const invalidation = invalidateResultClosure(status, [`base:${previousBase}`], nextRevision);

  status.base_generation = requestedBase;
  status.run_revision = nextRevision;
  status.run_complete = false;
  status.approval_state = "unapproved";
  status.activation_state = "inactive";
  status.status = "awaiting_judgment";

  const s00Root = await store.putJson({
    sources: status.sources,
    inventories: status.inventories,
    base_generation: requestedBase,
  }, "ariadne.stage.S00");
  status.stage_roots.S00 = s00Root;
  recordResultDependencies(status, s00Root, [
    `base:${requestedBase}`,
    ...status.sources.map((source) => `source:${source.framework_id}:${source.commit_sha}:${source.snapshot_digest}`),
  ]);

  let preparedRequest: WorkRequest | undefined;
  let reopenedObligations: PendingObligation[] = [];
  if (status.stage_roots.S02) {
    status.stage = "S02";
    const workSet = await prepareRelationScopeRequest(status, store);
    preparedRequest = workSet.request;
    reopenedObligations = status.pending_obligations.filter(
      (obligation) => obligation.stage === "S03" && obligation.minimum_evidence !== "satisfied_by_accepted_relation_set",
    );
  } else if (status.next_request && ["S03", "S04", "S05", "S06", "S07", "S08", "S09", "S10", "S11", "S12"].includes(status.next_request.stage)) {
    status.next_request = undefined;
    status.stage = status.stage_roots.S02 ? "S02" : "S01";
  }

  status.updated_at = new Date().toISOString();
  await store.saveRunStatus(status);

  return {
    run_id: status.run_id,
    previous_base_generation: previousBase,
    base_generation: requestedBase,
    invalidated_results: invalidation.invalidated_results,
    preserved_root_keys: invalidation.preserved_root_keys.filter((key) => status.stage_roots[key] !== undefined),
    reopened_obligations: reopenedObligations,
    prepared_request: preparedRequest,
    status,
  };
}

export interface SourceInventoryChange {
  framework_id: string;
  path: string;
  change: "added" | "removed" | "changed";
  previous_sha256?: string;
  next_sha256?: string;
}

export interface SourceVectorUpdateReport {
  run_id: string;
  previous_run_revision: string;
  run_revision: string;
  previous_source_vector_digest: string;
  source_vector_digest: string;
  added_framework_ids: string[];
  removed_framework_ids: string[];
  changed_framework_ids: string[];
  added_skill_ids: string[];
  revised_skill_ids: string[];
  removed_skill_ids: string[];
  source_inventory_changes: SourceInventoryChange[];
  invalidated_results: InvalidatedResult[];
  invalidated_root_keys: string[];
  preserved_skill_verdict_refs: Record<string, string>;
  preserved_relation_cell_keys: string[];
  reopened_obligations: PendingObligation[];
  status: RunStatus;
}

/**
 * Pins a run to a newly inventoried source vector and reopens only work whose
 * immutable source subjects changed. Accepted verdict CAS objects for unchanged
 * skills remain reachable and reusable; stage aggregates are rebuilt against the
 * new vector before the run can continue.
 */
export async function updateCompositionSources(
  runRef: RunStatus | string,
  registrations: SourceRegistration[],
  store: AnalysisArtifactStore,
  options: { storageRoot?: string } = {},
): Promise<SourceVectorUpdateReport> {
  if (!Array.isArray(registrations) || registrations.length === 0) {
    throw new Error("Source-vector update requires at least one registered source");
  }
  const registrationIds = registrations.map((registration) => registration.framework_id);
  if (registrationIds.some((frameworkId) => !frameworkId?.trim())) {
    throw new Error("Source-vector update requires a framework ID for every source");
  }
  if (new Set(registrationIds).size !== registrationIds.length) {
    throw new Error("Source-vector update cannot contain duplicate framework IDs");
  }

  const runId = typeof runRef === "string" ? runRef : runRef.run_id;
  const persisted = await store.loadRunStatus(runId);
  if (!persisted) throw new Error(`Composition run '${runId}' not found`);
  if (typeof runRef !== "string" && runRef.run_revision !== persisted.run_revision) {
    const error = new Error(
      `Run '${runId}' changed from ${runRef.run_revision} to ${persisted.run_revision}; reload before updating sources`,
    ) as Error & { code?: string };
    error.code = "RUN_CHANGED";
    throw error;
  }

  const storageRoot = options.storageRoot || ".harness-lab";
  const pinned = await Promise.all(registrations.map(async (registration) => {
    const result = await buildSourceInventory(registration, storageRoot);
    if (registration.framework_slug && registration.framework_slug !== result.revision.framework_slug) {
      throw new Error(
        `Registered slug '${registration.framework_slug}' does not match snapshot slug '${result.revision.framework_slug}' for '${registration.framework_id}'`,
      );
    }
    return result;
  }));
  const nextSources = pinned.map(({ revision }) => revision).sort(compareSourceRevisions);
  const nextInventories = Object.fromEntries(pinned.map(({ revision, inventory }) => [revision.framework_id, inventory]));
  const previousSources = [...persisted.sources].sort(compareSourceRevisions);
  const previousInventories = persisted.inventories;
  const previousSourceVectorDigest = sourceVectorDigest(previousSources, previousInventories);
  const nextSourceVectorDigest = sourceVectorDigest(nextSources, nextInventories);
  if (nextSourceVectorDigest === previousSourceVectorDigest) {
    throw new Error(`Source vector for run '${runId}' is unchanged`);
  }

  const previousById = new Map(previousSources.map((source) => [source.framework_id, source]));
  const nextById = new Map(nextSources.map((source) => [source.framework_id, source]));
  const previousIds = new Set(previousById.keys());
  const nextIds = new Set(nextById.keys());
  const addedFrameworkIds = [...nextIds].filter((id) => !previousIds.has(id)).sort();
  const removedFrameworkIds = [...previousIds].filter((id) => !nextIds.has(id)).sort();
  const changedFrameworkIds = [...previousIds].filter((id) => {
    const oldSource = previousById.get(id)!;
    const newSource = nextById.get(id);
    return Boolean(newSource && sourceRevisionDigest(oldSource) !== sourceRevisionDigest(newSource));
  }).sort();
  const revisedFrameworkIds = new Set(changedFrameworkIds);
  const changedFrameworkSet = new Set([...removedFrameworkIds, ...changedFrameworkIds]);

  const previousSkills = indexInventorySkills(previousInventories);
  const nextSkills = indexInventorySkills(nextInventories);
  const addedSkillIds: string[] = [];
  const revisedSkillIds: string[] = [];
  const removedSkillIds: string[] = [];
  const staleSkillIds = new Set<string>();
  const pendingSkillIds = new Set<string>();
  for (const [skillId, nextSkill] of nextSkills) {
    const oldSkill = previousSkills.get(skillId);
    if (!oldSkill) {
      addedSkillIds.push(skillId);
      pendingSkillIds.add(skillId);
      continue;
    }
    const changed = oldSkill.framework_id !== nextSkill.framework_id ||
      revisedFrameworkIds.has(nextSkill.framework_id) ||
      oldSkill.skill.sha256 !== nextSkill.skill.sha256 ||
      oldSkill.skill.primary_path !== nextSkill.skill.primary_path ||
      oldSkill.skill.byte_size !== nextSkill.skill.byte_size;
    if (changed) {
      revisedSkillIds.push(skillId);
      staleSkillIds.add(skillId);
      pendingSkillIds.add(skillId);
    }
  }
  for (const [skillId, oldSkill] of previousSkills) {
    if (!nextSkills.has(skillId)) {
      removedSkillIds.push(skillId);
      staleSkillIds.add(skillId);
      continue;
    }
    if (changedFrameworkSet.has(oldSkill.framework_id) && !pendingSkillIds.has(skillId)) {
      // A revision identity change rebinds source spans even when file bytes happen
      // to match. Re-review those skill witnesses under the new immutable revision.
      revisedSkillIds.push(skillId);
      staleSkillIds.add(skillId);
      pendingSkillIds.add(skillId);
    }
  }
  addedSkillIds.sort();
  revisedSkillIds.sort();
  removedSkillIds.sort();

  const sourceInventoryChanges = compareSourceInventories(previousInventories, nextInventories);
  const previousIRRoot = persisted.stage_roots.S01_accumulated || persisted.stage_roots.S01;
  const previousIR = previousIRRoot ? await store.getJson<SourceIRSet>(previousIRRoot) : null;
  const previousRelationScope = persisted.stage_roots.S03_scope
    ? await store.getJson<RelationScope>(persisted.stage_roots.S03_scope)
    : null;
  const previousRelations = persisted.stage_roots.S03_accumulated
    ? await store.getJson<AccumulatedRelations>(persisted.stage_roots.S03_accumulated)
    : null;

  const status: RunStatus = {
    ...persisted,
    sources: previousSources,
    inventories: { ...previousInventories },
    stage_roots: { ...persisted.stage_roots },
    pending_obligations: [...persisted.pending_obligations],
    result_dependencies: { ...(persisted.result_dependencies ?? {}) },
    invalidated_results: [...(persisted.invalidated_results ?? [])],
    accepted_submissions: [...(persisted.accepted_submissions ?? [])],
  };
  const previousRunRevision = status.run_revision;
  const updatedRevision = nextRunRevision(status.run_revision);
  const invalidationBatches = [
    invalidateRootAndDependents(status, "S00", `source-vector:${nextSourceVectorDigest}`, updatedRevision),
    invalidateRootAndDependents(status, "S01", `source-vector:${nextSourceVectorDigest}`, updatedRevision),
    invalidateResultClosure(
      status,
      [
        ...[...changedFrameworkSet].flatMap((frameworkId) => {
          const source = previousById.get(frameworkId);
          return source ? [`source:${source.framework_id}:${source.commit_sha}:${source.snapshot_digest}`] : [];
        }),
        ...[...staleSkillIds].flatMap((skillId) => [`atomization:${skillId}`, `source-skill:${skillId}`]),
        `source-vector:${previousSourceVectorDigest}`,
      ],
      updatedRevision,
    ),
  ];
  const invalidatedResults = mergeInvalidatedResults(invalidationBatches.flatMap((batch) => batch.invalidated_results));
  const invalidatedRootKeys = [...new Set(invalidationBatches.flatMap((batch) => batch.invalidated_root_keys))].sort();

  status.sources = nextSources;
  status.inventories = nextInventories;
  status.run_revision = updatedRevision;
  status.run_complete = false;
  status.approval_state = "unapproved";
  status.activation_state = "inactive";
  status.status = "awaiting_judgment";
  status.next_request = undefined;
  status.accepted_submissions = [];

  let updatedIR: SourceIRSet | null = previousIR;
  if (previousIR) {
    const survivingSkills = Object.fromEntries(
      Object.entries(previousIR.skills).filter(([skillId]) => !staleSkillIds.has(skillId) && nextSkills.has(skillId)),
    );
    const retainedAtoms = new Set(Object.values(survivingSkills).flatMap((verdict) => verdict.atoms.map((atom) => atom.ref)));
    const retainedObligations = new Set(Object.values(survivingSkills).flatMap((verdict) => verdict.obligations.map((obligation) => obligation.ref)));
    updatedIR = {
      ...previousIR,
      skills: survivingSkills,
      atoms: Object.fromEntries(Object.entries(previousIR.atoms).filter(([atomRef]) => retainedAtoms.has(atomRef))),
      obligations: Object.fromEntries(Object.entries(previousIR.obligations).filter(([obligationRef]) => retainedObligations.has(obligationRef))),
      source_vector_digest: nextSourceVectorDigest,
      ...(previousIR.verdict_refs
        ? { verdict_refs: Object.fromEntries(Object.entries(previousIR.verdict_refs).filter(([skillId]) => skillId in survivingSkills)) }
        : {}),
    };
    const accumulatedDigest = await store.putJson(updatedIR, "ariadne.ir.source_set");
    status.stage_roots.S01_accumulated = accumulatedDigest;
    recordResultDependencies(status, accumulatedDigest, [
      `source-vector:${nextSourceVectorDigest}`,
      ...Object.entries(updatedIR.verdict_refs ?? {}).flatMap(([skillId, verdictRef]) => [verdictRef, `atomization:${skillId}`]),
    ]);
  }

  const preservedSkillVerdictRefs = Object.fromEntries(
    Object.entries(updatedIR?.verdict_refs ?? {}).filter(([skillId]) => !staleSkillIds.has(skillId)),
  );
  const activeAtomRefs = new Set(Object.keys(updatedIR?.atoms ?? {}));
  const preservedRelationCellKeys: string[] = [];
  if (previousRelations) {
    const validScopeCells = new Set((previousRelationScope?.cell_keys ?? Object.keys(previousRelations.cell_verdicts)).filter((cellKey) => {
      const pair = parseRelationCellKey(cellKey);
      return pair !== undefined && activeAtomRefs.has(pair[0]) && activeAtomRefs.has(pair[1]);
    }));
    const cellVerdicts = Object.fromEntries(Object.entries(previousRelations.cell_verdicts).filter(([cellKey]) => {
      const pair = parseRelationCellKey(cellKey);
      const keep = validScopeCells.has(cellKey) && pair !== undefined && activeAtomRefs.has(pair[0]) && activeAtomRefs.has(pair[1]);
      if (keep) preservedRelationCellKeys.push(cellKey);
      return keep;
    }));
    const blockVerdicts = Object.fromEntries(Object.entries(previousRelations.block_verdicts).flatMap(([blockKey, block]) => {
      const cellKeys = block.cell_keys.filter((cellKey) => validScopeCells.has(cellKey));
      if (cellKeys.length === 0) return [];
      preservedRelationCellKeys.push(...cellKeys);
      return [[blockKey, { ...block, cell_keys: cellKeys }]];
    }));
    const atomSetRoot = computeCanonicalDigest([...activeAtomRefs].sort(), "ariadne.relations.atom_set");
    const relationDigest = await store.putJson({
      ...previousRelations,
      atom_set_root: atomSetRoot,
      source_vector_digest: nextSourceVectorDigest,
      cell_verdicts: cellVerdicts,
      block_verdicts: blockVerdicts,
    }, "ariadne.relations.accumulated");
    status.stage_roots.S03_accumulated = relationDigest;
    recordResultDependencies(status, relationDigest, [
      `source-vector:${nextSourceVectorDigest}`,
      ...Object.keys(cellVerdicts).map((cellKey) => `relation-cell:${cellKey}`),
      ...Object.keys(blockVerdicts).map((blockKey) => `relation-block:${blockKey}`),
    ]);
  }

  const invalidatedStages = new Set([
    ...invalidatedRootKeys.map((rootKey) => /^S\d\d/.exec(rootKey)?.[0]).filter(Boolean),
    ...status.pending_obligations.map((obligation) => obligation.stage),
  ]);
  const reopenedObligations: PendingObligation[] = [];
  const obligationBySkill = new Map(status.pending_obligations.filter((obligation) => obligation.stage === "S01").map((obligation) => [obligation.scope_key, obligation]));
  status.pending_obligations = status.pending_obligations
    .filter((obligation) => {
      if (obligation.stage === "S01") return !staleSkillIds.has(obligation.scope_key) && nextSkills.has(obligation.scope_key);
      if (!updatedIR) return true;
      if (obligation.stage === "S02") return activeAtomRefs.has(obligation.scope_key);
      if (obligation.stage === "S03" && obligation.id.startsWith("ob:s03:cell:")) {
        const pair = parseRelationCellKey(obligation.scope_key);
        return !pair || (activeAtomRefs.has(pair[0]) && activeAtomRefs.has(pair[1]));
      }
      return true;
    })
    .map((obligation) => {
      if (obligation.stage === "S01") return obligation;
      if (!invalidatedStages.has(obligation.stage)) return obligation;
      if (obligation.stage === "S03" && obligation.id.startsWith("ob:s03:cell:") && preservedRelationCellKeys.includes(obligation.scope_key)) {
        return { ...obligation, minimum_evidence: "satisfied_by_accepted_relation" };
      }
      const reopened = { ...obligation, minimum_evidence: initialEvidenceForObligation(obligation) };
      reopenedObligations.push(reopened);
      return reopened;
    });
  for (const skillId of [...pendingSkillIds].sort()) {
    const prior = obligationBySkill.get(skillId);
    const obligation: PendingObligation = prior
      ? { ...prior, minimum_evidence: "source-span-witnesses" }
      : {
          id: `ob:s01:${skillId}`,
          stage: "S01",
          scope_key: skillId,
          requirement_ids: ["R02"],
          claim_ref: `clm:atomization:${skillId}`,
          required_method: "external-llm-judgment",
          minimum_evidence: "source-span-witnesses",
          reason: `Requires external atomic semantic decomposition and responsibility specification for ${nextSkills.get(skillId)?.skill.name ?? skillId}`,
        };
    status.pending_obligations.push(obligation);
    reopenedObligations.push(obligation);
  }

  if (updatedIR && [...nextSkills.keys()].every((skillId) => skillId in updatedIR!.skills) && pendingSkillIds.size === 0) {
    const s01Digest = await store.putJson(updatedIR, "ariadne.stage.S01");
    status.stage_roots.S01 = s01Digest;
    recordResultDependencies(status, s01Digest, [
      "root:S01_accumulated",
      `source-vector:${nextSourceVectorDigest}`,
      ...Object.entries(updatedIR.verdict_refs ?? {}).flatMap(([skillId, verdictRef]) => [verdictRef, `atomization:${skillId}`]),
    ]);
    status.stage = "S01";
  } else {
    delete status.stage_roots.S01;
    status.stage = "S00";
  }
  const s00Digest = await store.putJson({
    sources: status.sources,
    inventories: status.inventories,
    base_generation: status.base_generation,
    source_vector_digest: nextSourceVectorDigest,
  }, "ariadne.stage.S00");
  status.stage_roots.S00 = s00Digest;
  recordResultDependencies(status, s00Digest, [
    `base:${status.base_generation}`,
    `source-vector:${nextSourceVectorDigest}`,
    ...status.sources.map((source) => `source:${source.framework_id}:${source.commit_sha}:${source.snapshot_digest}`),
  ]);
  status.updated_at = new Date().toISOString();
  await store.saveRunStatus(status);

  return {
    run_id: status.run_id,
    previous_run_revision: previousRunRevision,
    run_revision: updatedRevision,
    previous_source_vector_digest: previousSourceVectorDigest,
    source_vector_digest: nextSourceVectorDigest,
    added_framework_ids: addedFrameworkIds,
    removed_framework_ids: removedFrameworkIds,
    changed_framework_ids: changedFrameworkIds,
    added_skill_ids: addedSkillIds,
    revised_skill_ids: [...new Set(revisedSkillIds)].sort(),
    removed_skill_ids: removedSkillIds,
    source_inventory_changes: sourceInventoryChanges,
    invalidated_results: invalidatedResults,
    invalidated_root_keys: invalidatedRootKeys,
    preserved_skill_verdict_refs: preservedSkillVerdictRefs,
    preserved_relation_cell_keys: [...new Set(preservedRelationCellKeys)].sort(),
    reopened_obligations: reopenedObligations,
    status,
  };
}

function compareSourceRevisions(left: SourceRevision, right: SourceRevision): number {
  return left.framework_id.localeCompare(right.framework_id);
}

function sourceRevisionDigest(source: SourceRevision): string {
  return computeCanonicalDigest(source, "ariadne.composition.source-revision");
}

function sourceVectorDigest(sources: SourceRevision[], inventories: Record<string, SourceInventory>): string {
  return computeCanonicalDigest(
    sources.slice().sort(compareSourceRevisions).map((source) => ({
      ...source,
      snapshot_inventory_root: inventories[source.framework_id]?.snapshot_inventory_root,
    })),
    "ariadne.composition.source-vector",
  );
}

function indexInventorySkills(inventories: Record<string, SourceInventory>): Map<string, { framework_id: string; skill: SourceInventory["skills"][number] }> {
  const indexed = new Map<string, { framework_id: string; skill: SourceInventory["skills"][number] }>();
  for (const [framework_id, inventory] of Object.entries(inventories)) {
    for (const skill of inventory.skills) {
      if (indexed.has(skill.skill_id)) throw new Error(`Source vector contains duplicate skill ID '${skill.skill_id}'`);
      indexed.set(skill.skill_id, { framework_id, skill });
    }
  }
  return indexed;
}

function compareSourceInventories(
  previous: Record<string, SourceInventory>,
  next: Record<string, SourceInventory>,
): SourceInventoryChange[] {
  const changes: SourceInventoryChange[] = [];
  for (const frameworkId of [...new Set([...Object.keys(previous), ...Object.keys(next)])].sort()) {
    const oldFiles = new Map((previous[frameworkId]?.files ?? []).map((file) => [file.path, file]));
    const newFiles = new Map((next[frameworkId]?.files ?? []).map((file) => [file.path, file]));
    for (const path of [...new Set([...oldFiles.keys(), ...newFiles.keys()])].sort()) {
      const oldFile = oldFiles.get(path);
      const newFile = newFiles.get(path);
      if (!oldFile && newFile) {
        changes.push({ framework_id: frameworkId, path, change: "added", next_sha256: newFile.sha256 });
      } else if (oldFile && !newFile) {
        changes.push({ framework_id: frameworkId, path, change: "removed", previous_sha256: oldFile.sha256 });
      } else if (oldFile && newFile && (oldFile.sha256 !== newFile.sha256 || oldFile.git_mode !== newFile.git_mode || oldFile.kind !== newFile.kind)) {
        changes.push({ framework_id: frameworkId, path, change: "changed", previous_sha256: oldFile.sha256, next_sha256: newFile.sha256 });
      }
    }
  }
  return changes;
}

function mergeInvalidatedResults(results: InvalidatedResult[]): InvalidatedResult[] {
  const merged = new Map<string, InvalidatedResult>();
  for (const result of results) {
    const prior = merged.get(result.result_ref);
    if (!prior) {
      merged.set(result.result_ref, result);
      continue;
    }
    merged.set(result.result_ref, {
      ...prior,
      root_keys: [...new Set([...prior.root_keys, ...result.root_keys])].sort(),
      invalidated_by: [...new Set([...prior.invalidated_by, ...result.invalidated_by])].sort(),
    });
  }
  return [...merged.values()];
}

function parseRelationCellKey(cellKey: string): [string, string] | undefined {
  if (!cellKey.startsWith("cell:")) return undefined;
  const remainder = cellKey.slice("cell:".length);
  const separator = remainder.indexOf("::");
  if (separator <= 0 || separator + 2 >= remainder.length) return undefined;
  return [remainder.slice(0, separator), remainder.slice(separator + 2)];
}

function initialEvidenceForObligation(obligation: PendingObligation): string {
  if (obligation.stage === "S02") return "responsibility_non_redundancy_witness";
  if (obligation.stage === "S03") {
    if (obligation.id.includes(":set:") || obligation.scope_key.startsWith("set:")) return "all_cells_and_complete_set_audit";
    if (obligation.id === "ob:s03:complete_scope") return "complete_triangular_matrix";
    return "accepted_relation_verdict";
  }
  if (obligation.stage === "S04") return "accepted-composition-plan";
  if (obligation.stage === "S05") return "compiled-artifact-closure";
  if (obligation.stage === "S06") return "source-fidelity-receipt";
  if (obligation.stage === "S07") return "whole-graph-workflow-proposal";
  if (obligation.stage === "S08") return "paired-host-execution-and-qualitative-receipts";
  if (obligation.stage === "S09") return "justified-default-and-pareto-review";
  if (obligation.stage === "S10") return "navigation-conformance";
  if (obligation.stage === "S11") return "candidate-readiness-gate";
  return "activation-receipt";
}

export async function prepareStage(
  runRef: RunStatus | string,
  stage: StageId,
  store: AnalysisArtifactStore,
  options: { storageRoot?: string } = {},
): Promise<WorkRequestSet> {
  const status = typeof runRef === "string" ? await getCompositionStatus(runRef, store) : runRef;
  if (stage === "S01") {
    return prepareAtomizationRequest(status, store, options);
  }
  if (stage === "S02") {
    return prepareBasisAuditRequest(status, store, options);
  }
  if (stage === "S03") {
    return prepareRelationScopeRequest(status, store);
  }
  if (stage === "S04") {
    return prepareCompositionPlanRequest(status, store);
  }
  throw new Error(`Stage preparation for '${stage}' is not yet supported`);
}

export async function showWorkRequest(
  requestId: string,
  store: AnalysisArtifactStore,
  page = 1,
  pageSize = 10,
) {
  const runIds = await store.listRuns();
  for (const rId of runIds) {
    const status = await store.loadRunStatus(rId);
    if (status && status.next_request?.request_id === requestId) {
      if (status.next_request.stage === "S04" || status.next_request.kind === "composition") {
        return showCompositionPlanRequest(requestId, store, page, pageSize);
      }
      if (status.next_request.stage === "S03" || status.next_request.kind === "relations") {
        return showRelationScopeRequest(requestId, store, page, pageSize);
      }
      if (status.next_request.stage === "S02" || status.next_request.kind === "basis-audit") {
        return showBasisAuditRequest(requestId, store, page, pageSize);
      }
      return showAtomizationRequest(requestId, store, page, pageSize);
    }
  }
  return showAtomizationRequest(requestId, store, page, pageSize);
}

export async function submitStage(
  runRef: RunStatus | string,
  submission: WorkSubmission,
  store: AnalysisArtifactStore,
): Promise<SubmitResult> {
  const parsedSubmission = WorkSubmissionSchema.safeParse(submission);
  if (!parsedSubmission.success) {
    const issues = parsedSubmission.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid work submission: ${issues}`);
  }
  const validatedSubmission = parsedSubmission.data;
  const status = typeof runRef === "string" ? await getCompositionStatus(runRef, store) : runRef;
  if (validatedSubmission.kind === "composition") {
    return submitCompositionPlan(status, validatedSubmission, store);
  }
  if (validatedSubmission.kind === "shared-core") {
    return submitSharedCore(status, validatedSubmission, store);
  }
  if (validatedSubmission.kind === "relations") {
    return submitRelations(status, validatedSubmission, store);
  }
  if (validatedSubmission.kind === "basis-audit") {
    return submitBasisAudit(status, validatedSubmission, store);
  }
  if (validatedSubmission.kind === "atomization") {
    return submitAtomization(status, validatedSubmission, store);
  }
  if (status.stage === "S02" || (status.stage === "S01" && status.next_request?.kind === "basis-audit")) {
    return submitBasisAudit(status, validatedSubmission, store);
  }
  if (status.stage === "S00" || status.stage === "S01") {
    return submitAtomization(status, validatedSubmission, store);
  }
  throw new Error(`Submission for stage '${status.stage}' and kind '${validatedSubmission.kind}' is not supported`);
}

export async function continueComposition(
  runRef: RunStatus | string,
  store: AnalysisArtifactStore,
): Promise<RunStatus> {
  const status = typeof runRef === "string" ? await getCompositionStatus(runRef, store) : runRef;
  if (status.stage_roots.S04 && !status.stage_roots.S05_bundles) {
    const { updatedStatus } = await compileSharedBundles(status, store);
    return updatedStatus;
  }
  if (status.stage_roots.S05_bundles && !status.stage_roots.S05_realizations) {
    const { updatedStatus } = await compilePortableSourceRealizations(status, store);
    return updatedStatus;
  }
  if (status.stage === "S02" || (status.stage === "S01" && status.stage_roots.S02_accumulated)) {
    return continueBasisAudit(status, store);
  }
  if (status.stage === "S00" || status.stage === "S01") {
    return continueAtomization(status, store);
  }
  return status;
}

/** Seal the exact current S00–S10 closure into an approved, inactive CAS generation. */
export async function sealGeneration(
  runRef: RunStatus | string,
  request: GenerationSealRequestWithBytes,
  store: AnalysisArtifactStore,
): Promise<GenerationSealResult> {
  return sealGenerationCandidate(runRef, request, store);
}

export {
  compileSharedBundles,
  compilePortableSourceRealizations,
  CandidateSkillLoader,
  buildCommandClosures,
  invokeSourceCommand,
  restoreSourceArchive,
  compileNativeExecutionProjection,
};

export async function describeCompletion(
  runRef: RunStatus | string,
  store: AnalysisArtifactStore,
): Promise<CompletionReport> {
  const status = typeof runRef === "string" ? await getCompositionStatus(runRef, store) : runRef;
  const isComplete = status.run_complete && status.approval_state === "approved";

  const missingObligations = status.pending_obligations.map((o) => o.id);

  return {
    run_id: status.run_id,
    run_complete: status.run_complete,
    approval_state: status.approval_state,
    activation_state: status.activation_state,
    requirements: {
      R01: {
        satisfied: status.sources.length > 0 && status.stage_roots.S00 !== undefined,
        observable_receipt: status.stage_roots.S00,
        missing_obligations: [],
      },
      R02: {
        satisfied: status.stage_roots.S02 !== undefined,
        missing_obligations: missingObligations.filter((id) => id.includes(":s01:") || id.includes(":s02:")),
      },
      R03: {
        satisfied: status.stage_roots.S03 !== undefined,
        missing_obligations: missingObligations.filter((id) => id.includes(":s03:")),
      },
      R04: {
        satisfied: status.stage_roots.S05 !== undefined,
        missing_obligations: missingObligations.filter((id) => id.includes(":s04:") || id.includes(":s05:")),
      },
      R05: {
        satisfied: status.stage_roots.S06 !== undefined,
        missing_obligations: missingObligations.filter((id) => id.includes(":s06:")),
      },
      R06: {
        satisfied: status.stage_roots.S09 !== undefined,
        missing_obligations: missingObligations.filter((id) => id.includes(":s07:") || id.includes(":s09:")),
      },
      R07: {
        satisfied: status.stage_roots.S08 !== undefined,
        missing_obligations: missingObligations.filter((id) => id.includes(":s08:")),
      },
      R08: {
        satisfied: status.stage_roots.S10 !== undefined,
        missing_obligations: missingObligations.filter((id) => id.includes(":s10:")),
      },
      R09: {
        satisfied: status.activation_state === "active",
        missing_obligations: missingObligations.filter((id) => id.includes(":s11:") || id.includes(":s12:")),
      },
      R10: {
        satisfied: isComplete,
        missing_obligations: missingObligations,
      },
    },
  };
}

export async function submitTrialReceipts(
  runId: string,
  plan: TrialPlan,
  executions: ExecutionReceipt[],
  store: AnalysisArtifactStore,
  options: {
    qualitative?: QualitativeReceipt[];
    trustPolicy?: TrustPolicy;
    rubricDigest?: string;
  } = {},
): Promise<{
  validationResults: Record<string, ValidationOutcome>;
  qualitativeValidationResults?: Record<string, ValidationOutcome>;
  comparisonResult?: ComparisonResult;
  stageRoot?: string;
}> {
  const status = await store.loadRunStatus(runId);
  if (!status) {
    throw new Error(`Run ${runId} not found`);
  }

  const resolver = createStoreArtifactResolver(store);
  const requests = deriveTrialRequests(plan, {
    host_id: "coordinator",
    model: "coordinator",
    provider: "coordinator",
    configuration: {},
    config_digest: plan.host_config_digest,
  });
  const requestMap = new Map(requests.map((r) => [r.trial_id, r]));

  const validationResults: Record<string, ValidationOutcome> = {};
  for (const exec of executions) {
    const req = requestMap.get(exec.trial_id);
    if (!req) {
      validationResults[exec.trial_id] = {
        valid: false,
        errors: [`UNPLANNED_TRIAL: Trial ${exec.trial_id} is not part of plan ${plan.plan_id}`],
        receipt_id: exec.receipt_id,
        trial_id: exec.trial_id,
      };
      continue;
    }
    validationResults[exec.trial_id] = await validateExecutionReceipt(req, exec, resolver, options.trustPolicy);
  }

  const qualitativeValidationResults: Record<string, ValidationOutcome> = {};
  if (options.qualitative) {
    for (const qual of options.qualitative) {
      const req = requestMap.get(qual.trial_id);
      if (!req) {
        qualitativeValidationResults[qual.trial_id] = {
          valid: false,
          errors: [`UNPLANNED_TRIAL: Qualitative trial ${qual.trial_id} is not part of plan ${plan.plan_id}`],
          receipt_id: qual.receipt_id,
          trial_id: qual.trial_id,
        };
        continue;
      }
      qualitativeValidationResults[qual.trial_id] = await validateQualitativeReceipt(
        req,
        qual,
        options.rubricDigest || plan.tasks.find((t) => t.task_id === req.task_id)?.rubric_digest || "",
        resolver,
      );
    }
  }

  const allExecsValid = Object.values(validationResults).every((v) => v.valid);
  const allQualValid = Object.values(qualitativeValidationResults).every((v) => v.valid);

  let comparisonResult: ComparisonResult | undefined;
  let stageRoot: string | undefined;

  if (allExecsValid && allQualValid) {
    comparisonResult = aggregateTrialResults(plan, executions, options.qualitative);
    stageRoot = await store.putJson(comparisonResult, "ariadne.stage.S06");
    status.stage_roots.S06 = stageRoot;
    const planRef = await store.putJson(plan, "ariadne.trial.plan", plan.schema_version);
    const executionReceiptRefs = await Promise.all(executions.map((receipt) =>
      store.putJson(receipt, "ariadne.execution.receipt", receipt.schema_version),
    ));
    const qualitativeReceiptRefs = await Promise.all((options.qualitative ?? []).map((receipt) =>
      store.putJson(receipt, "ariadne.qualitative.receipt", receipt.schema_version),
    ));
    recordResultDependencies(status, stageRoot, [
      "root:S05_realizations",
      `trial-plan:${planRef}`,
      `host-config:${plan.host_config_digest}`,
      `trust:${computeCanonicalDigest(options.trustPolicy ?? {}, "ariadne.trust.policy")}`,
      ...plan.tasks.flatMap((task) => [
        `task:${task.task_id}:${task.task_digest}`,
        `task-fixture:${task.task_id}:${task.fixture_digest}`,
        `task-checker:${task.task_id}:${task.checker_digest}`,
        `rubric:${task.task_id}:${task.rubric_digest}`,
      ]),
      ...executionReceiptRefs.map((receiptRef) => `execution-receipt:${receiptRef}`),
      ...qualitativeReceiptRefs.map((receiptRef) => `qualitative-receipt:${receiptRef}`),
    ]);
    await store.saveRunStatus(status);
  }

  return {
    validationResults,
    qualitativeValidationResults,
    comparisonResult,
    stageRoot,
  };
}

export {
  freezeTrialPlan,
  deriveTrialRequests,
  validateExecutionReceipt,
  validateQualitativeReceipt,
  aggregateTrialResults,
  createStoreArtifactResolver,
  computeHostConfigDigest,
};

export {
  prepareSemanticFidelityRequest,
  validateSemanticFidelitySubmission,
  evaluateDifferentialFidelity,
  buildFidelityVerificationReport,
  probeInstructionMutation,
} from "./fidelity-verification.js";

export {
  compileWorkflowProposal,
  validateWorkflowProposal,
  evaluateBypassCondition,
  compileWorkflowCandidateArtifact,
  prepareWorkflowProposalRequest,
  validateCandidateSetOptions,
} from "./workflow-proposals.js";



