import { z } from "zod";
import { DEFAULT_METIS_STORAGE_DIR } from "../ingestion/storage.js";
import { computeCanonicalDigest } from "./canonical-serialization.js";
import { GenerationApprovalPolicySchema } from "./generation-policy.js";
import {
  captureStageRootDependencies,
  compositionRequestSemantics,
  invalidateResultClosure,
  invalidateRootAndDependents,
  planCompositionInvalidation,
  recordResultDependencies,
  replaceStageRoot,
  initialEvidenceForObligation,
  reopenInvalidatedResults,
} from "./invalidation.js";
import { buildSourceInventory, isAtomizationSourceUnit, sourceUnitRef } from "./inventory.js";
import {
  continueAtomization,
  prepareAtomizationRequest,
  rebuildSourceIRComponentsFromVerdicts,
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
  TrustPolicySchema,
  type TrialPlan,
  type ExecutionReceipt,
  type QualitativeReceipt,
  type ComparisonResult,
  type TrustPolicy,
  type ValidationOutcome,
} from "./trial-receipts.js";
import { validateBundleNavigationEvidenceBindings, type BundleNavigationEvidence } from "./navigation-evidence.js";
import {
  compileAcceptedThreadNavigationProjection,
  computePassthroughSkillSlugsDigest,
  AcceptedNavigationGenerationManifestSchema,
  NAVIGATION_PROJECTION_PATHS,
  type AcceptedThreadNavigationProjection,
} from "../navigation/accepted-thread-projection.js";
import {
  prepareWorkflowProposalRequest,
  showWorkflowProposalRequest,
  submitWorkflowProposals,
  type WorkflowCandidateSet,
} from "./workflow-proposals.js";
import {
  prepareWorkflowSelection,
  prepareWorkflowTrials,
  showWorkflowStageRequest,
  submitWorkflowSelection,
  submitWorkflowTrialPlans,
  submitWorkflowTrialReceipts,
  type AcceptedSelectionAndThread,
  type QualityComparisonSet,
  type WorkflowThreadV3,
} from "./workflow-selection.js";
import type {
  AtomizationEvidenceChunk,
  AcceptedComposition,
  AcceptedSharedCore,
  AcceptedBasis,
  AnalysisArtifactStore,
  BundleArtifactSet,
  CompletionReport,
  ComposeRequest,
  InvalidatedResult,
  AccumulatedRelations,
  PendingObligation,
  RelationScope,
  RunStatus,
  SourceRealizationArtifactSet,
  SourceInventory,
  SourceIRSet,
  SourceRegistration,
  SourceRevision,
  StageId,
  SubmitResult,
  WorkRequest,
  WorkRequestSet,
  WorkSubmission,
} from "./types.js";
import { CompositionAcceptanceSchema, WorkSubmissionSchema } from "./types.js";
import { STAGE_IDS } from "./types.js";

async function withRunMutationLock<T>(
  store: AnalysisArtifactStore,
  runId: string,
  operation: () => Promise<T>,
): Promise<T> {
  if (!store.withRunLock) {
    throw runError("Composition mutations require the shared run lock", "RUN_LOCK_UNAVAILABLE");
  }
  return store.withRunLock(runId, operation);
}

function runError(message: string, code: string): Error & { code: string } {
  return Object.assign(new Error(message), { code });
}

export async function startComposition(
  request: ComposeRequest,
  store: AnalysisArtifactStore,
  options: { storageRoot?: string } = {},
): Promise<RunStatus> {
  if (!request.sources || request.sources.length === 0) {
    throw new Error("ComposeRequest requires at least one source registration");
  }
  const frameworkIds = request.sources.map((source) => source.framework_id);
  if (frameworkIds.some((frameworkId) => !frameworkId?.trim())) {
    throw new Error("ComposeRequest requires a framework ID for every source registration");
  }
  if (new Set(frameworkIds).size !== frameworkIds.length) {
    throw new Error("ComposeRequest cannot contain duplicate framework IDs");
  }

  const storageRoot = options.storageRoot || DEFAULT_METIS_STORAGE_DIR;
  const sources: SourceRevision[] = [];
  const inventories: Record<string, SourceInventory> = {};
  const stageRoots: Record<string, string> = {};

  for (const src of request.sources) {
    const { revision, inventory } = await buildSourceInventory(src, storageRoot);
    sources.push(revision);
    inventories[revision.framework_id] = inventory;
  }

  sources.sort(compareSourceRevisions);
  const sourceVector = sourceVectorDigest(sources, inventories);
  // S00 is the canonical inventory pinned to an immutable base and source vector.
  const s00Payload = {
    sources,
    inventories,
    base_generation: request.base_generation || "empty",
    source_vector_digest: sourceVector,
  };
  const s00Root = await store.putJson(s00Payload, "ariadne.stage.S00");
  stageRoots.S00 = s00Root;

  const requestRef = await store.putJson(request, "ariadne.composition.request");
  const runDigest = computeCanonicalDigest({
    request: compositionRequestSemantics(request),
    source_vector_digest: sourceVector,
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
    for (const file of inv.files.filter(isAtomizationSourceUnit)) {
      const unitRef = sourceUnitRef(src.framework_id, file.path);
      atomizationScope.push(unitRef);
      pendingObligations.push({
        id: `ob:s01:${unitRef}`,
        stage: "S01",
        scope_key: unitRef,
        requirement_ids: ["R02"],
        claim_ref: `clm:atomization:${unitRef}`,
        required_method: "external-llm-judgment",
        minimum_evidence: "source-unit-byte-bound-verdict",
        reason: `Requires semantic atomization or an explicit non-normative rationale for ${file.kind} source unit ${file.path}`,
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
    expected_schema: "SourceIRAtomizationProposal",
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
    compose_request_ref: requestRef,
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
  recordResultDependencies(initialStatus, s00Root, [
    `base:${initialStatus.base_generation}`,
    `source-vector:${sourceVector}`,
    ...sources.map((source) => `source:${source.framework_id}:${source.commit_sha}:${source.snapshot_digest}`),
  ]);
  captureStageRootDependencies(initialStatus);

  return withRunMutationLock(store, runId, async () => {
    const existing = await store.loadRunStatus(runId);
    if (existing) {
      const existingRequest = existing.compose_request_ref
        ? await store.getJson<ComposeRequest>(existing.compose_request_ref)
        : null;
      const sameSemantics = existingRequest !== null &&
        computeCanonicalDigest(compositionRequestSemantics(existingRequest), "ariadne.composition.request.semantics") ===
        computeCanonicalDigest(compositionRequestSemantics(request), "ariadne.composition.request.semantics");
      if (sameSemantics && existing.stage_roots.S00 === s00Root) return existing;
      throw runError(`Composition run ID '${runId}' already belongs to a different pinned request`, "RUN_CHANGED");
    }
    await store.saveRunStatus(initialStatus);
    return initialStatus;
  });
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

export interface RebaseCompositionOptions {
  expected_run_revision: string;
  base_generation: string;
  request?: ComposeRequest;
  storageRoot?: string;
}

/** Creates a new run pinned to the requested generation and supersedes the old run. */
export async function rebaseComposition(
  runRef: RunStatus | string,
  options: RebaseCompositionOptions,
  store: AnalysisArtifactStore,
): Promise<RunStatus> {
  const runId = typeof runRef === "string" ? runRef : runRef.run_id;
  const expectedRevision = typeof runRef === "string" ? options.expected_run_revision : runRef.run_revision;
  if (typeof runRef !== "string" && options.expected_run_revision !== runRef.run_revision) {
    throw runError("Rebase revision does not match the supplied run snapshot", "RUN_CHANGED");
  }
  const requestedBase = options.base_generation.trim();
  if (!requestedBase) throw new Error("Rebase requires a pinned generation reference");

  return withRunMutationLock(store, runId, async () => {
    const persisted = await store.loadRunStatus(runId);
    if (!persisted) throw new Error(`Composition run '${runId}' not found`);
    if (persisted.superseded_by) {
      throw runError(`Composition run '${runId}' is superseded by '${persisted.superseded_by}'`, "RUN_SUPERSEDED");
    }
    if (!expectedRevision || expectedRevision !== persisted.run_revision) {
      throw runError(
        `Run '${runId}' changed from expected ${expectedRevision || "<missing>"} to ${persisted.run_revision}; reload before rebasing`,
        "RUN_CHANGED",
      );
    }
    const priorRequest = persisted.compose_request_ref
      ? await store.getJson<ComposeRequest>(persisted.compose_request_ref)
      : null;
    if (!options.request && !priorRequest) {
      throw runError(
        `Run '${runId}' has no immutable ComposeRequest; provide --request to rebase this legacy run`,
        "MISSING_COMPOSE_REQUEST",
      );
    }
    const targetRequest: ComposeRequest = {
      ...(options.request ?? priorRequest!),
      base_generation: requestedBase,
    };
    if (persisted.base_generation === requestedBase && priorRequest &&
      computeCanonicalDigest(compositionRequestSemantics(priorRequest), "ariadne.composition.request.semantics") ===
      computeCanonicalDigest(compositionRequestSemantics(targetRequest), "ariadne.composition.request.semantics")) {
      throw new Error(`Run '${runId}' is already pinned to generation '${requestedBase}' with unchanged request semantics`);
    }
    const targetStatus = await startComposition(targetRequest, store, { storageRoot: options.storageRoot });
    if (targetStatus.run_id === runId) {
      throw runError("Rebase did not produce a distinct run identity", "RUN_CHANGED");
    }

    const hasRequestProvenance = priorRequest !== null;
    const requestPlan = hasRequestProvenance
      ? planCompositionInvalidation(priorRequest!, targetRequest, persisted)
      : {
          earliest_invalid_stage: "S00" as StageId,
          causes: ["missing_compose_request_provenance"],
          invalidated_root_keys: Object.keys(persisted.stage_roots).sort(),
          invalidated_refs: [...new Set(Object.values(persisted.stage_roots))].sort(),
          reusable_root_keys: [],
          reusable_refs: [],
        };
    const invalidationStatus: RunStatus = {
      ...persisted,
      stage_roots: { ...persisted.stage_roots },
      pending_obligations: [...persisted.pending_obligations],
      result_dependencies: { ...(persisted.result_dependencies ?? {}) },
      invalidated_results: [...(persisted.invalidated_results ?? [])],
    };
    const nextRevision = nextRunRevision(persisted.run_revision);
    const invalidationBatches = [];
    const unknownProvenanceResults: InvalidatedResult[] = [];
    if (!hasRequestProvenance) {
      const aliasesByDigest = new Map<string, string[]>();
      for (const [rootKey, resultRef] of Object.entries(invalidationStatus.stage_roots)) {
        const aliases = aliasesByDigest.get(resultRef) ?? [];
        aliases.push(rootKey);
        aliasesByDigest.set(resultRef, aliases);
        delete invalidationStatus.stage_roots[rootKey];
      }
      for (const [resultRef, rootKeys] of aliasesByDigest) {
        const prior = invalidationStatus.invalidated_results?.find((entry) => entry.result_ref === resultRef);
        const record: InvalidatedResult = prior ?? {
          result_ref: resultRef,
          root_keys: rootKeys.sort(),
          invalidated_by: ["request:missing_compose_request_provenance"],
          invalidated_at_revision: nextRevision,
        };
        if (!prior) (invalidationStatus.invalidated_results ??= []).push(record);
        unknownProvenanceResults.push(record);
      }
    }
    for (const cause of requestPlan.causes) {
      if (cause === "base_generation_changed") {
        invalidationBatches.push(invalidateResultClosure(
          invalidationStatus,
          [`base:${persisted.base_generation}`],
          nextRevision,
        ));
      } else if (cause === "source_revision_vector_changed") {
        const priorVector = sourceVectorDigest(persisted.sources, persisted.inventories);
        invalidationBatches.push(invalidateResultClosure(
          invalidationStatus,
          [
            `source-vector:${priorVector}`,
            ...persisted.sources.map((source) => `source:${source.framework_id}:${source.commit_sha}:${source.snapshot_digest}`),
          ],
          nextRevision,
        ));
        invalidationBatches.push(invalidateRootAndDependents(
          invalidationStatus,
          "S01",
          `source-vector:${priorVector}`,
          nextRevision,
        ));
      } else if (cause === "discovery_policy_changed" || cause === "hard_invariants_changed") {
        invalidationBatches.push(invalidateRootAndDependents(invalidationStatus, "S01", `request:${cause}`, nextRevision));
      } else if (cause === "task_domain_policy_changed") {
        invalidationBatches.push(invalidateRootAndDependents(invalidationStatus, "S04", `request:${cause}`, nextRevision));
      } else if (cause === "evaluation_policy_changed") {
        invalidationBatches.push(invalidateRootAndDependents(invalidationStatus, "S06", `request:${cause}`, nextRevision));
      } else if (cause === "host_policy_changed") {
        invalidationBatches.push(invalidateRootAndDependents(invalidationStatus, "S06", `request:${cause}`, nextRevision));
      } else if (cause === "compiler_version_changed") {
        invalidationBatches.push(invalidateRootAndDependents(invalidationStatus, "S05_bundles", `request:${cause}`, nextRevision));
      } else if (cause === "policy_version_changed") {
        invalidationBatches.push(invalidateRootAndDependents(invalidationStatus, "S09", `request:${cause}`, nextRevision));
      }
    }
    // The request-level plan identifies every old root that cannot be reused.
    // Seed those exact aliases as well as the domain input causes above so that
    // run-bound requests and intermediate result roots receive invalidation
    // receipts even when they are not direct consumers of the changed input.
    const earliestInvalidIndex = requestPlan.earliest_invalid_stage === null
      ? Number.POSITIVE_INFINITY
      : STAGE_IDS.indexOf(requestPlan.earliest_invalid_stage);
    const stalePlannedRootKeys = requestPlan.invalidated_root_keys.filter((rootKey) => {
      const stage = STAGE_IDS.find((candidate) => rootKey === candidate || rootKey.startsWith(`${candidate}_`));
      return stage !== undefined && STAGE_IDS.indexOf(stage) >= earliestInvalidIndex;
    });
    if (stalePlannedRootKeys.length > 0) {
      for (const rootKey of stalePlannedRootKeys) {
        invalidationBatches.push(invalidateRootAndDependents(
          invalidationStatus,
          rootKey,
          `request:rebase:${requestPlan.earliest_invalid_stage}`,
          nextRevision,
        ));
      }
    }
    const preservedRoots = requestPlan.reusable_root_keys
      .filter((rootKey) => rootKey !== "S00" && !rootKey.endsWith("_request"))
      .filter((rootKey) => persisted.stage_roots[rootKey] !== undefined)
      .sort();
    const preservedResultRefs = new Set<string>();
    for (const rootKey of preservedRoots) {
      const resultRef = persisted.stage_roots[rootKey];
      if (!resultRef) continue;
      if (persisted.invalidated_results?.some((entry) => entry.result_ref === resultRef)) {
        throw runError(`Reusable root '${rootKey}' is already marked invalidated`, "INVALIDATED_REUSABLE_ROOT");
      }
      preservedResultRefs.add(resultRef);
      // Request-stage reuse is authoritative for roots before the earliest changed
      // stage. A downstream closure must not retire unrelated earlier evidence.
      invalidationStatus.stage_roots[rootKey] = resultRef;
      targetStatus.stage_roots[rootKey] = resultRef;
      const inputs = persisted.result_dependencies?.[resultRef] ?? invalidationStatus.result_dependencies?.[resultRef];
      if (inputs) (targetStatus.result_dependencies ??= {})[resultRef] = [...inputs];
    }

    const invalidatedResults = mergeInvalidatedResults([
      ...unknownProvenanceResults,
      ...invalidationBatches.flatMap((batch) => batch.invalidated_results),
    ]).filter((entry) => !preservedResultRefs.has(entry.result_ref));
    invalidationStatus.invalidated_results = (invalidationStatus.invalidated_results ?? [])
      .filter((entry) => !preservedResultRefs.has(entry.result_ref));

    const reusedRefs = preservedRoots.map((key) => invalidationStatus.stage_roots[key]);
    const earliestIndex = requestPlan.earliest_invalid_stage === null
      ? Number.POSITIVE_INFINITY
      : STAGE_IDS.indexOf(requestPlan.earliest_invalid_stage);
    const reopenedObligations = (hasRequestProvenance ? persisted.pending_obligations : [])
      .filter((obligation) => STAGE_IDS.indexOf(obligation.stage) >= earliestIndex)
      .map((obligation) => ({ ...obligation, minimum_evidence: initialEvidenceForObligation(obligation) }));
    const retainedObligations = (hasRequestProvenance ? persisted.pending_obligations : [])
      .filter((obligation) => STAGE_IDS.indexOf(obligation.stage) < earliestIndex);
    const targetHasS01 = targetStatus.stage_roots.S01 !== undefined;
    targetStatus.pending_obligations = [
      ...(targetHasS01 ? retainedObligations : targetStatus.pending_obligations),
      ...reopenedObligations,
    ];
    if (requestPlan.earliest_invalid_stage === "S03" &&
        !targetStatus.pending_obligations.some((obligation) => obligation.id === "ob:s03:complete_scope")) {
      targetStatus.pending_obligations.push({
        id: "ob:s03:complete_scope",
        stage: "S03",
        scope_key: "comparison_scope",
        requirement_ids: ["R03"],
        claim_ref: "clm:relations:complete_scope",
        required_method: "external-relation-judgment",
        minimum_evidence: "complete_triangular_matrix",
        reason: `Reconcile the complete relation set against pinned generation '${requestedBase}'`,
      });
    }

    targetStatus.rebase = {
      from_run_id: runId,
      from_run_revision: persisted.run_revision,
      to_base_generation: requestedBase,
      invalidated_refs: invalidatedResults.map((entry) => entry.result_ref).sort(),
      reused_refs: [...new Set(reusedRefs)].sort(),
      requires_revision_binding: true,
    };
    targetStatus.run_complete = false;
    targetStatus.approval_state = "unapproved";
    targetStatus.activation_state = "inactive";
    targetStatus.status = "awaiting_judgment";
    targetStatus.accepted_submissions = [];
    targetStatus.accepted_submission_results = {};

    if (requestPlan.earliest_invalid_stage === "S03" && targetStatus.stage_roots.S02) {
      targetStatus.stage = "S02";
      const relationWorkSet = await prepareRelationScopeRequest(targetStatus, store);
      targetStatus.next_request = relationWorkSet.request;
      if (relationWorkSet.request.pending_keys.length === 0) {
        const request: WorkRequest = {
          ...relationWorkSet.request,
          request_id: computeCanonicalDigest({
            run_id: targetStatus.run_id,
            stage: "S03",
            kind: "shared-core",
            scope_digest: targetStatus.stage_roots.S03_scope,
            relation_set_digest: targetStatus.stage_roots.S03_accumulated,
            base_generation: targetStatus.base_generation,
          }, "ariadne.work.request"),
          kind: "shared-core",
          scope: ["complete_scope"],
          pending_keys: ["complete_scope"],
          base_generation: targetStatus.base_generation,
          run_revision: targetStatus.run_revision,
        };
        targetStatus.next_request = request;
        const existingSet = await store.getJson<WorkRequestSet>(targetStatus.stage_roots.S03_request!);
        if (existingSet) {
          targetStatus.stage_roots.S03_request = await store.putJson({ ...existingSet, request }, "ariadne.work.set");
        }
      }
    } else if (requestPlan.earliest_invalid_stage === "S04" && targetStatus.stage_roots.S03) {
      targetStatus.stage = "S03";
      const workSet = await prepareCompositionPlanRequest(targetStatus, store);
      targetStatus.next_request = workSet.request;
    } else if (requestPlan.earliest_invalid_stage && requestPlan.earliest_invalid_stage !== "S01") {
      targetStatus.stage = requestPlan.earliest_invalid_stage;
      targetStatus.next_request = undefined;
    }
    captureStageRootDependencies(targetStatus);
    targetStatus.updated_at = new Date().toISOString();
    await store.saveRunStatus(targetStatus);

    const superseded: RunStatus = {
      ...persisted,
      run_revision: nextRevision,
      superseded_by: targetStatus.run_id,
      stage_roots: invalidationStatus.stage_roots,
      result_dependencies: invalidationStatus.result_dependencies,
      invalidated_results: invalidationStatus.invalidated_results,
      next_request: undefined,
      updated_at: new Date().toISOString(),
    };
    await store.saveRunStatus(superseded);
    return targetStatus;
  });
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
  added_source_unit_refs: string[];
  revised_source_unit_refs: string[];
  removed_source_unit_refs: string[];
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
  options: { expected_run_revision?: string; storageRoot?: string } = {},
): Promise<SourceVectorUpdateReport> {
  const runId = typeof runRef === "string" ? runRef : runRef.run_id;
  const expectedRevision = typeof runRef === "string" ? options.expected_run_revision : runRef.run_revision;
  if (typeof runRef !== "string" && options.expected_run_revision && options.expected_run_revision !== runRef.run_revision) {
    throw runError("Source update revision does not match the supplied run snapshot", "RUN_CHANGED");
  }
  if (!expectedRevision) throw runError("Source update requires the current run revision", "RUN_CHANGED");
  return withRunMutationLock(store, runId, async () => {
    const current = await store.loadRunStatus(runId);
    if (!current) throw new Error(`Composition run '${runId}' not found`);
    if (current.superseded_by) {
      throw runError(`Composition run '${runId}' is superseded by '${current.superseded_by}'`, "RUN_SUPERSEDED");
    }
    if (current.run_revision !== expectedRevision) {
      throw runError(
        `Run '${runId}' changed from expected ${expectedRevision} to ${current.run_revision}; reload before updating sources`,
        "RUN_CHANGED",
      );
    }
    return updateCompositionSourcesLocked(current, registrations, store, options);
  });
}

async function updateCompositionSourcesLocked(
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

  const storageRoot = options.storageRoot || DEFAULT_METIS_STORAGE_DIR;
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
  const previousSourceUnits = indexInventorySourceUnits(previousInventories);
  const nextSourceUnits = indexInventorySourceUnits(nextInventories);
  const addedSkillIds: string[] = [];
  const revisedSkillIds: string[] = [];
  const removedSkillIds: string[] = [];
  const staleSkillIds = new Set<string>();
  const pendingSkillIds = new Set<string>();
  const addedSourceUnitRefs: string[] = [];
  const revisedSourceUnitRefs: string[] = [];
  const removedSourceUnitRefs: string[] = [];
  const staleSourceUnitRefs = new Set<string>();
  const pendingSourceUnitRefs = new Set<string>();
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
  for (const [unitRef, nextUnit] of nextSourceUnits) {
    const oldUnit = previousSourceUnits.get(unitRef);
    if (!oldUnit) {
      addedSourceUnitRefs.push(unitRef);
      pendingSourceUnitRefs.add(unitRef);
      continue;
    }
    const changed = oldUnit.framework_id !== nextUnit.framework_id ||
      revisedFrameworkIds.has(nextUnit.framework_id) ||
      oldUnit.file.sha256 !== nextUnit.file.sha256 ||
      oldUnit.file.byte_size !== nextUnit.file.byte_size ||
      oldUnit.file.git_mode !== nextUnit.file.git_mode ||
      oldUnit.file.kind !== nextUnit.file.kind;
    if (changed) {
      revisedSourceUnitRefs.push(unitRef);
      staleSourceUnitRefs.add(unitRef);
      pendingSourceUnitRefs.add(unitRef);
    }
  }
  for (const [unitRef, oldUnit] of previousSourceUnits) {
    if (!nextSourceUnits.has(unitRef)) {
      removedSourceUnitRefs.push(unitRef);
      staleSourceUnitRefs.add(unitRef);
      continue;
    }
    if (changedFrameworkSet.has(oldUnit.framework_id) && !pendingSourceUnitRefs.has(unitRef)) {
      revisedSourceUnitRefs.push(unitRef);
      staleSourceUnitRefs.add(unitRef);
      pendingSourceUnitRefs.add(unitRef);
    }
  }
  addedSkillIds.sort();
  revisedSkillIds.sort();
  removedSkillIds.sort();
  addedSourceUnitRefs.sort();
  revisedSourceUnitRefs.sort();
  removedSourceUnitRefs.sort();

  const sourceInventoryChanges = compareSourceInventories(previousInventories, nextInventories);
  const previousIRRoot = persisted.stage_roots.S01_accumulated || persisted.stage_roots.S01;
  const previousIR = previousIRRoot ? await store.getJson<SourceIRSet>(previousIRRoot) : null;
  for (const unitRef of nextSourceUnits.keys()) {
    if (!previousIR?.source_unit_verdicts?.[unitRef]) pendingSourceUnitRefs.add(unitRef);
  }
  for (const [unitRef, verdict] of Object.entries(previousIR?.source_unit_verdicts ?? {})) {
    if ((verdict.source_bound_refs ?? []).some((boundRef) => staleSkillIds.has(boundRef.skill_id) || !nextSkills.has(boundRef.skill_id))) {
      staleSourceUnitRefs.add(unitRef);
      pendingSourceUnitRefs.add(unitRef);
      if (!revisedSourceUnitRefs.includes(unitRef)) revisedSourceUnitRefs.push(unitRef);
    }
  }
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
  const priorComposeRequest = persisted.compose_request_ref
    ? await store.getJson<ComposeRequest>(persisted.compose_request_ref)
    : null;
  if (!priorComposeRequest) {
    throw runError(
      `Run '${runId}' has no immutable ComposeRequest; source updates require a run created with request provenance`,
      "MISSING_COMPOSE_REQUEST",
    );
  }
  status.compose_request_ref = await store.putJson({
    ...priorComposeRequest,
    sources: [...registrations].sort((left, right) => left.framework_id.localeCompare(right.framework_id)),
  }, "ariadne.composition.request");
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
        ...[...staleSourceUnitRefs].map((unitRef) => `source-unit-atomization:${unitRef}`),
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
  status.accepted_submission_results = {};

  let updatedIR: SourceIRSet | null = previousIR;
  if (previousIR) {
    const survivingSkills = Object.fromEntries(
      Object.entries(previousIR.skills).filter(([skillId]) => !staleSkillIds.has(skillId) && nextSkills.has(skillId)),
    );
    const survivingSourceUnitVerdicts = Object.fromEntries(
      Object.entries(previousIR.source_unit_verdicts ?? {})
        .filter(([unitRef]) => !staleSourceUnitRefs.has(unitRef) && nextSourceUnits.has(unitRef)),
    );
    const retainedAtoms = new Set([
      ...Object.values(survivingSkills).flatMap((verdict) => verdict.atoms.map((atom) => atom.ref)),
      ...Object.values(survivingSourceUnitVerdicts).flatMap((verdict) => verdict.atoms.map((atom) => atom.ref)),
    ]);
    const retainedObligations = new Set([
      ...Object.values(survivingSkills).flatMap((verdict) => verdict.obligations.map((obligation) => obligation.ref)),
      ...Object.values(survivingSourceUnitVerdicts).flatMap((verdict) => verdict.obligations.map((obligation) => obligation.ref)),
    ]);
    updatedIR = {
      ...previousIR,
      skills: survivingSkills,
      source_unit_verdicts: survivingSourceUnitVerdicts,
      atoms: Object.fromEntries(Object.entries(previousIR.atoms).filter(([atomRef]) => retainedAtoms.has(atomRef))),
      obligations: Object.fromEntries(Object.entries(previousIR.obligations).filter(([obligationRef]) => retainedObligations.has(obligationRef))),
      source_vector_digest: nextSourceVectorDigest,
      ...(previousIR.verdict_refs
        ? {
          verdict_refs: Object.fromEntries(Object.entries(previousIR.verdict_refs)
            .filter(([scopeKey]) => scopeKey in survivingSkills || scopeKey in survivingSourceUnitVerdicts)),
        }
        : {}),
    };
    rebuildSourceIRComponentsFromVerdicts(updatedIR);
    const accumulatedDigest = await store.putJson(updatedIR, "ariadne.ir.source_set");
    status.stage_roots.S01_accumulated = accumulatedDigest;
    recordResultDependencies(status, accumulatedDigest, [
      `source-vector:${nextSourceVectorDigest}`,
      ...(previousIRRoot ? [previousIRRoot] : []),
      ...Object.entries(updatedIR.verdict_refs ?? {}).flatMap(([scopeKey, verdictRef]) => [verdictRef, atomizationDependency(scopeKey)]),
    ]);
  }

  const preservedSkillVerdictRefs = Object.fromEntries(
    Object.entries(updatedIR?.verdict_refs ?? {}).filter(([skillId]) => nextSkills.has(skillId) && !staleSkillIds.has(skillId)),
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
      reused_from_result_ref: persisted.stage_roots.S03_accumulated,
      cell_verdicts: cellVerdicts,
      block_verdicts: blockVerdicts,
    }, "ariadne.relations.accumulated");
    status.stage_roots.S03_accumulated = relationDigest;
    recordResultDependencies(status, relationDigest, [
      `source-vector:${nextSourceVectorDigest}`,
      ...(persisted.stage_roots.S03_accumulated ? [persisted.stage_roots.S03_accumulated] : []),
      ...Object.keys(cellVerdicts).map((cellKey) => `relation-cell:${cellKey}`),
      ...Object.keys(blockVerdicts).map((blockKey) => `relation-block:${blockKey}`),
    ]);
  }

  const invalidatedStages = new Set([
    ...invalidatedRootKeys.map((rootKey) => /^S\d\d/.exec(rootKey)?.[0]).filter(Boolean),
    ...status.pending_obligations.map((obligation) => obligation.stage),
  ]);
  const reopenedObligations: PendingObligation[] = [];
  const obligationByScopeKey = new Map(status.pending_obligations.filter((obligation) => obligation.stage === "S01").map((obligation) => [obligation.scope_key, obligation]));
  status.pending_obligations = status.pending_obligations
    .filter((obligation) => {
      if (obligation.stage === "S01") {
        return (nextSkills.has(obligation.scope_key) && !staleSkillIds.has(obligation.scope_key)) ||
          (nextSourceUnits.has(obligation.scope_key) && !staleSourceUnitRefs.has(obligation.scope_key));
      }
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
    const prior = obligationByScopeKey.get(skillId);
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
  for (const unitRef of [...pendingSourceUnitRefs].sort()) {
    const prior = obligationByScopeKey.get(unitRef);
    const unit = nextSourceUnits.get(unitRef);
    const obligation: PendingObligation = prior
      ? { ...prior, minimum_evidence: "source-unit-byte-bound-verdict" }
      : {
          id: `ob:s01:${unitRef}`,
          stage: "S01",
          scope_key: unitRef,
          requirement_ids: ["R02"],
          claim_ref: `clm:atomization:${unitRef}`,
          required_method: "external-llm-judgment",
          minimum_evidence: "source-unit-byte-bound-verdict",
          reason: `Requires semantic atomization or an explicit non-normative rationale for ${unit?.file.kind ?? "source"} unit ${unit?.file.path ?? unitRef}`,
        };
    status.pending_obligations.push(obligation);
    reopenedObligations.push(obligation);
  }

  const allSkillsAccounted = updatedIR && [...nextSkills.keys()].every((skillId) => skillId in updatedIR.skills);
  const allSourceUnitsAccounted = updatedIR && [...nextSourceUnits.keys()].every((unitRef) => unitRef in (updatedIR.source_unit_verdicts ?? {}));
  if (updatedIR && allSkillsAccounted && allSourceUnitsAccounted && pendingSkillIds.size === 0 && pendingSourceUnitRefs.size === 0) {
    const s01Digest = await store.putJson(updatedIR, "ariadne.stage.S01");
    status.stage_roots.S01 = s01Digest;
    recordResultDependencies(status, s01Digest, [
      "root:S01_accumulated",
      `source-vector:${nextSourceVectorDigest}`,
      ...Object.entries(updatedIR.verdict_refs ?? {}).flatMap(([scopeKey, verdictRef]) => [verdictRef, atomizationDependency(scopeKey)]),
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
  if (!updatedIR || pendingSkillIds.size > 0 || pendingSourceUnitRefs.size > 0) {
    await prepareAtomizationRequest(status, store, { storageRoot });
  } else if (allSkillsAccounted && allSourceUnitsAccounted) {
    await prepareBasisAuditRequest(status, store, { storageRoot });
  }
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
    added_source_unit_refs: addedSourceUnitRefs,
    revised_source_unit_refs: [...new Set(revisedSourceUnitRefs)].sort(),
    removed_source_unit_refs: removedSourceUnitRefs,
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

function atomizationDependency(scopeKey: string): string {
  return scopeKey.startsWith("source_unit:")
    ? `source-unit-atomization:${scopeKey}`
    : `atomization:${scopeKey}`;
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

function indexInventorySourceUnits(inventories: Record<string, SourceInventory>): Map<string, {
  framework_id: string;
  file: SourceInventory["files"][number];
}> {
  const indexed = new Map<string, { framework_id: string; file: SourceInventory["files"][number] }>();
  for (const [frameworkId, inventory] of Object.entries(inventories)) {
    for (const file of inventory.files.filter(isAtomizationSourceUnit)) {
      const unitRef = sourceUnitRef(frameworkId, file.path);
      if (indexed.has(unitRef)) throw new Error(`Source vector contains duplicate source-unit ref '${unitRef}'`);
      indexed.set(unitRef, { framework_id: frameworkId, file });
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

export function prepareStage(
  runRef: RunStatus | string,
  stage: "S01",
  store: AnalysisArtifactStore,
  options?: { storageRoot?: string },
): Promise<WorkRequestSet<AtomizationEvidenceChunk>>;
export function prepareStage(
  runRef: RunStatus | string,
  stage: StageId,
  store: AnalysisArtifactStore,
  options?: { storageRoot?: string },
): Promise<WorkRequestSet>;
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
  if (stage === "S07") {
    return prepareWorkflowProposalRequest(status, store);
  }
  if (stage === "S08") {
    return prepareWorkflowTrials(status, store);
  }
  if (stage === "S09") {
    return prepareWorkflowSelection(status, store);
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
      if (status.next_request.stage === "S07") {
        return showWorkflowProposalRequest(requestId, store, page, pageSize);
      }
      if (status.next_request.stage === "S08" || status.next_request.stage === "S09") {
        const result = await showWorkflowStageRequest(requestId, store, page, pageSize);
        return { ...result, items: result.request.scope.map((key) => ({ key })) };
      }
      return showAtomizationRequest(requestId, store, page, pageSize);
    }
  }
  return showAtomizationRequest(requestId, store, page, pageSize);
}

const persistedRequestDomains: Partial<Record<StageId, string>> = {
  S01: "ariadne.work.request_set",
  S02: "ariadne.work.set",
  S03: "ariadne.work.set",
  S04: "ariadne.work.set",
  S07: "ariadne.work.set",
  S08: "ariadne.work.request-set",
  S09: "ariadne.work.request-set",
};

async function refreshPersistedRequestRevision(
  status: RunStatus,
  store: AnalysisArtifactStore,
): Promise<void> {
  const request = status.next_request;
  if (!request) return;
  request.run_revision = status.run_revision;
// S02's request root is the immutable source-bound identity for accumulated basis
// judgments. Its pending keys are a live progress view and must stay only in
// `next_request`; rewriting the persisted set here would detach prior judgments.
if (request.stage === "S02") return;
  const requestRoot = `${request.stage}_request`;
  const priorRef = status.stage_roots[requestRoot];
  if (!priorRef) return;
  const domain = persistedRequestDomains[request.stage];
  if (!domain) {
    throw runError(`No persisted request domain is defined for '${request.stage}'`, "INVALID_DEPENDENCY_ROOT");
  }
  const priorSet = await store.getJson<WorkRequestSet>(priorRef);
  if (!priorSet) return;
  if (computeCanonicalDigest(priorSet, domain) !== priorRef) {
    throw runError(`${requestRoot} does not resolve to its exact accepted root`, "INVALID_ACCEPTED_ROOT");
  }
  const nextRef = await store.putJson({ ...priorSet, request }, domain);
  status.stage_roots[requestRoot] = nextRef;
  const priorDependencies = status.result_dependencies?.[priorRef];
  if (priorDependencies) recordResultDependencies(status, nextRef, priorDependencies);
  for (const obligation of status.pending_obligations) {
    if (obligation.stage === request.stage && obligation.prepared_request_ref === priorRef) {
      obligation.prepared_request_ref = nextRef;
    }
  }
}

async function dispatchWorkSubmission(
  status: RunStatus,
  submission: WorkSubmission,
  store: AnalysisArtifactStore,
): Promise<SubmitResult> {
  if (submission.kind === "composition") return submitCompositionPlan(status, submission, store);
  if (submission.kind === "shared-core") return submitSharedCore(status, submission, store);
  if (submission.kind === "relations") return submitRelations(status, submission, store);
  if (submission.kind === "basis-audit") return submitBasisAudit(status, submission, store);
  if (submission.kind === "atomization") return submitAtomization(status, submission, store);
  if (status.stage === "S02" || (status.stage === "S01" && status.next_request?.kind === "basis-audit")) {
    return submitBasisAudit(status, submission, store);
  }
  if (status.stage === "S00" || status.stage === "S01") {
    return submitAtomization(status, submission, store);
  }
  throw new Error(`Submission for stage '${status.stage}' and kind '${submission.kind}' is not supported`);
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
  const runId = typeof runRef === "string" ? runRef : runRef.run_id;
  if (validatedSubmission.kind === "workflow-proposals") {
    const status = typeof runRef === "string" ? await getCompositionStatus(runId, store) : runRef;
    return submitWorkflowProposals(status, validatedSubmission, store);
  }
  if (validatedSubmission.kind === "workflow-trial-plans") {
    const status = typeof runRef === "string" ? await getCompositionStatus(runId, store) : runRef;
    return submitWorkflowTrialPlans(status, validatedSubmission, store);
  }
  if (validatedSubmission.kind === "workflow-trial-receipts") {
    const status = typeof runRef === "string" ? await getCompositionStatus(runId, store) : runRef;
    return submitWorkflowTrialReceipts(status, validatedSubmission, store);
  }
  if (validatedSubmission.kind === "workflow-selection") {
    const status = typeof runRef === "string" ? await getCompositionStatus(runId, store) : runRef;
    return submitWorkflowSelection(status, validatedSubmission, store);
  }
  return withRunMutationLock(store, runId, async () => {
    const status = await store.loadRunStatus(runId);
    if (!status) throw new Error(`Composition run '${runId}' not found`);
    if (status.superseded_by) {
      throw runError(`Composition run '${runId}' is superseded by '${status.superseded_by}'`, "RUN_SUPERSEDED");
    }
    if (validatedSubmission.run_id !== runId) {
      throw runError(`Submission run_id '${validatedSubmission.run_id}' does not match '${runId}'`, "RUN_CHANGED");
    }

    const submissionKey = computeCanonicalDigest(validatedSubmission, "ariadne.coordinator.accepted-submission");
    const previousResult = status.accepted_submission_results?.[submissionKey];
    if (previousResult) {
      if (typeof runRef !== "string") Object.assign(runRef, status);
      return previousResult;
    }
    if (typeof runRef !== "string" && runRef.run_revision !== status.run_revision) {
      throw runError(
        `Run '${runId}' changed from caller snapshot ${runRef.run_revision} to ${status.run_revision}; reload before submitting`,
        "RUN_CHANGED",
      );
    }
    if (validatedSubmission.run_revision !== status.run_revision) {
      throw runError(
        `Submission revision ${validatedSubmission.run_revision} is stale; current run revision is ${status.run_revision}`,
        "RUN_CHANGED",
      );
    }
    if (!status.next_request || status.next_request.request_id !== validatedSubmission.request_id) {
      throw runError(
        `Submission request_id '${validatedSubmission.request_id}' does not match the current request '${status.next_request?.request_id ?? "<none>"}'`,
        "REQUEST_CHANGED",
      );
    }

    const result = await dispatchWorkSubmission(status, validatedSubmission, store);
    status.run_revision = nextRunRevision(status.run_revision);
    await refreshPersistedRequestRevision(status, store);
    result.next_requests = result.next_requests.map((request) =>
      status.next_request?.request_id === request.request_id ? status.next_request : request,
    );
    status.accepted_submissions ??= [];
    if (!status.accepted_submissions.includes(submissionKey)) status.accepted_submissions.push(submissionKey);
    status.accepted_submission_results ??= {};
    status.accepted_submission_results[submissionKey] = result;
    status.updated_at = new Date().toISOString();
    await store.saveRunStatus(status);
    if (typeof runRef !== "string") Object.assign(runRef, status);
    return result;
  });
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

export interface AcceptedNavigationCandidateProvenance {
  run_id: string;
  run_revision: string;
  accepted_roots: Record<string, string>;
  dependency_roots: Record<string, string>;
  projection_input_roots: Record<string, string>;
  result_dependencies: Record<string, string[]>;
}

export type AcceptedNavigationCandidate = AcceptedThreadNavigationProjection & {
  provenance: AcceptedNavigationCandidateProvenance;
};

function requireAcceptedRoot(status: RunStatus, rootKey: string): string {
  const root = status.stage_roots[rootKey];
  if (!root) throw runError(`Accepted navigation requires current root '${rootKey}'`, "MISSING_ACCEPTED_ROOT");
  if (status.invalidated_results?.some((result) => result.result_ref === root)) {
    throw runError(`Accepted navigation root '${rootKey}' appears in invalidation history`, "INVALIDATED_ACCEPTED_ROOT");
  }
  return root;
}

async function loadAcceptedNavigationRoot<T>(
  store: AnalysisArtifactStore,
  root: string,
  domain: string,
  label: string,
  schemaVersion = "1.0.0",
): Promise<T> {
  const payload = await store.getJson<T>(root);
  if (!payload || computeCanonicalDigest(payload, domain, schemaVersion) !== root) {
    throw runError(`${label} does not resolve to its exact accepted root`, "INVALID_ACCEPTED_ROOT");
  }
  return payload;
}

function navigationValuesEqual(left: unknown, right: unknown): boolean {
  return computeCanonicalDigest(left, "ariadne.navigation.accepted-input") ===
    computeCanonicalDigest(right, "ariadne.navigation.accepted-input");
}

function requireEqualNavigationValue(left: unknown, right: unknown, label: string): void {
  if (!navigationValuesEqual(left, right)) {
    throw runError(`${label} does not match the current accepted run roots`, "STALE_ACCEPTED_ROOT");
  }
}

const CompositionReplayRequestSchema = z.object({
  request_id: z.string().min(1).optional(),
  sources: z.array(z.object({
    framework_id: z.string().min(1),
    framework_slug: z.string().min(1).optional(),
    repository_locator: z.string().min(1).optional(),
    commit_sha: z.string().min(1),
    discovery_adapter: z.string().min(1).optional(),
    registered_aliases: z.array(z.string().min(1)).optional(),
  }).passthrough()).min(1),
  base_generation: z.string().optional(),
  hard_invariants: z.array(z.string()).optional(),
  task_domain_policy: z.string().optional(),
  host_policy: z.string().refine((value) => value.trim().length > 0, "Must not be empty").optional(),
  discovery_policy: z.record(z.string(), z.unknown()).optional(),
  evaluation_policy: z.record(z.string(), z.unknown()).optional(),
  out_dir: z.string().min(1),
  compiler_version: z.string().optional(),
  policy_version: z.string().optional(),
}).passthrough();

const ReplaySourceRevisionSchema = z.object({
  framework_id: z.string().min(1),
  framework_slug: z.string().min(1),
  commit_sha: z.string().min(1),
  tree_hash: z.string().min(1),
  snapshot_digest: z.string().regex(/^[a-f0-9]{64}$/),
  manifest_digest: z.string().regex(/^[a-f0-9]{64}$/),
  archive_digest: z.string().regex(/^[a-f0-9]{64}$/),
  discovery_config_version: z.string().min(1),
  repository_locator: z.string().min(1),
  registered_aliases: z.array(z.string()).optional(),
}).passthrough();

const ReplaySourceInventorySchema = z.object({
  framework_id: z.string().min(1),
  commit_sha: z.string().min(1),
  snapshot_inventory_root: z.string().regex(/^[a-f0-9]{64}$/),
}).passthrough();

const ReplayRunStatusSchema = z.object({
  run_id: z.string().min(1),
  run_revision: z.string().regex(/^rev-[0-9]+$/),
  compose_request_ref: z.string().regex(/^[a-f0-9]{64}$/),
  superseded_by: z.string().min(1).optional(),
  base_generation: z.string(),
  sources: z.array(ReplaySourceRevisionSchema).min(1),
  inventories: z.record(z.string(), ReplaySourceInventorySchema),
  stage_roots: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)),
  result_dependencies: z.record(z.string(), z.array(z.string())).optional(),
  invalidated_results: z.array(z.object({ result_ref: z.string() }).passthrough()).optional(),
}).passthrough();

const ReplayTrialPlanSetSchema = z.object({
  run_id: z.string().min(1),
  input_roots: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)),
  plans: z.array(z.object({ plan_digest: z.string().regex(/^[a-f0-9]{64}$/) }).passthrough()).min(1),
  plan_request_ref: z.string().regex(/^[a-f0-9]{64}$/),
  accepted_submission_ref: z.string().regex(/^[a-f0-9]{64}$/),
}).passthrough();

const ReplayWorkRequestSetSchema = z.object({
  request: z.object({
    request_id: z.string().min(1),
    run_id: z.string().min(1),
    run_revision: z.string().min(1),
    stage: z.string().min(1),
    kind: z.string().min(1),
  }).passthrough(),
  evidence_chunks: z.record(z.string(), z.unknown()),
}).passthrough();
const ReplayWorkSubmissionSchema = z.object({
  request_id: z.string().min(1),
  run_id: z.string().min(1),
  run_revision: z.string().min(1),
  kind: z.string().min(1),
  submitter_id: z.string().min(1),
  verdicts: z.record(z.string(), z.unknown()),
  rationale: z.string().min(1),
}).passthrough();

const ReplayReceiptStateSchema = z.object({
  schema_version: z.literal("1.0.0"),
  plan_set_ref: z.string().regex(/^[a-f0-9]{64}$/),
  submissions: z.array(z.object({
    digest: z.string().regex(/^[a-f0-9]{64}$/),
    ref: z.string().regex(/^[a-f0-9]{64}$/),
    request_ref: z.string().regex(/^[a-f0-9]{64}$/),
  }).passthrough()),
  executions: z.array(z.object({
    receipt_id: z.string().min(1),
    trial_id: z.string().min(1),
    plan_digest: z.string().regex(/^[a-f0-9]{64}$/),
    host_identity: z.object({ host_id: z.string().min(1) }).passthrough(),
    environment: z.object({ env_fingerprint: z.string().min(1) }).passthrough(),
    run_handle: z.string().min(1),
    execution_timestamp: z.string().min(1),
    evidence_provenance: z.unknown(),
  }).passthrough()),
  qualitative: z.array(z.object({
    receipt_id: z.string().min(1),
    trial_id: z.string().min(1),
    plan_digest: z.string().regex(/^[a-f0-9]{64}$/),
    judge_identity: z.object({ judge_id: z.string().min(1) }).passthrough(),
  }).passthrough()),
  bundle_navigation_evidence: z.array(z.unknown()).optional(),
}).passthrough();

const ReplayManifestSchema = z.object({
  schema_version: z.literal("1.0.0"),
  kind: z.literal("ariadne.composition.replay-manifest"),
  status: z.literal("replayed"),
  evidence_reused: z.literal(true),
  replayed_at: z.string().datetime(),
  request: z.object({
    supplied_digest: z.string().regex(/^[a-f0-9]{64}$/),
    accepted_root: z.string().regex(/^[a-f0-9]{64}$/),
    request_id: z.string().optional(),
  }).strict(),
  run: z.object({
    run_id: z.string().min(1),
    run_revision: z.string().min(1),
    status_digest: z.string().regex(/^[a-f0-9]{64}$/),
  }).strict(),
  source_revision_vector: z.array(ReplaySourceRevisionSchema),
  accepted_roots: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)),
  evidence: z.object({
    semantic: z.array(z.object({ stage: z.string().min(1), root: z.string().regex(/^[a-f0-9]{64}$/), disposition: z.literal("reused") }).strict()),
    host_executions: z.array(z.object({
      receipt_id: z.string().min(1),
      trial_id: z.string().min(1),
      plan_digest: z.string().regex(/^[a-f0-9]{64}$/),
      host_id: z.string().min(1),
      host_identity: z.unknown(),
      execution_timestamp: z.string().min(1),
      run_handle: z.string().min(1),
      environment_fingerprint: z.string().min(1),
      environment: z.unknown(),
      evidence_provenance: z.unknown(),
      receipt: z.unknown(),
      disposition: z.literal("reused"),
    }).strict()),
    qualitative_judgments: z.array(z.object({
      receipt_id: z.string().min(1),
      trial_id: z.string().min(1),
      plan_digest: z.string().regex(/^[a-f0-9]{64}$/),
      judge_id: z.string().min(1),
      judge_identity: z.unknown(),
      receipt: z.unknown(),
      disposition: z.literal("reused"),
    }).strict()),
  }).strict(),
  execution_claims: z.object({
    model_run: z.literal("not_performed"),
    host_run: z.literal("not_performed"),
    semantic_judgment: z.literal("not_performed"),
  }).strict(),
}).strict();

export type CompositionReplayManifest = z.infer<typeof ReplayManifestSchema>;

const ACCEPTED_REPLAY_ROOT_DOMAINS: Readonly<Record<string, string>> = {
  S00: "ariadne.stage.S00",
  S01: "ariadne.stage.S01",
  S02: "ariadne.basis.accepted",
  S03: "ariadne.core.accepted",
  S04: "ariadne.composition.accepted",
  S05: "ariadne.composition.json",
  S05_bundles: "ariadne.composition.json",
  S05_realizations: "ariadne.composition.json",
  S06: "ariadne.stage.S06",
  S07: "ariadne.workflow.candidate-set",
  S07_candidates: "ariadne.workflow.candidate-set",
  S08: "ariadne.stage.S08",
  S08_plans: "ariadne.workflow.trial-plan-set",
  S08_receipt_batches: "ariadne.workflow.trial-receipt-batches",
  S09: "ariadne.stage.S09",
  S09_selection: "ariadne.workflow.selection-decision",
  S09_thread: "ariadne.thread.v3",
  S10: "ariadne.stage.S10",
};

const ACCEPTED_REPLAY_DEPENDENCY_ROOT_DOMAINS: Readonly<Record<string, string>> = {
  S01_request: "ariadne.work.request_set",
  S01_accumulated: "ariadne.ir.source_set",
  S02_request: "ariadne.work.set",
  S02_accumulated: "ariadne.basis.accumulated",
  S03_scope: "ariadne.relations.scope",
  S03_request: "ariadne.work.set",
  S03_accumulated: "ariadne.relations.accumulated",
  S04_request: "ariadne.work.set",
  S04_plan: "ariadne.composition.plan",
  S04_submission: "ariadne.work.submission",
  S04_acceptance: "ariadne.composition.acceptance",
  S06_plan: "ariadne.trial.plan",
  S06_inputs: "ariadne.composition.evaluation-inputs",
  S07_request: "ariadne.work.set",
  S07_submission: "ariadne.work.submission",
  S08_request: "ariadne.work.request-set",
  S08_plan_submission: "ariadne.work.submission",
  S08_receipt_request: "ariadne.work.request-set",
  S09_request: "ariadne.work.request-set",
  S09_submission: "ariadne.work.submission",
};

const ACCEPTED_REPLAY_ROOT_KEYS_FOR_S10 = [
  "S00", "S01", "S02", "S03", "S04", "S05_bundles", "S05_realizations",
  "S06", "S07", "S07_candidates", "S08", "S08_plans", "S08_receipt_batches",
  "S09", "S09_selection", "S09_thread",
] as const;

const ACCEPTED_REPLAY_SEMANTIC_DEPENDENCY_KEYS = [
  "S01_accumulated", "S02_accumulated", "S03_scope", "S03_accumulated",
] as const;

function requireReplayAcceptedRoot(
  status: z.infer<typeof ReplayRunStatusSchema>,
  rootKey: string,
): string {
  const root = status.stage_roots[rootKey];
  if (!root) throw runError(`Accepted replay requires current root '${rootKey}'`, "MISSING_ACCEPTED_ROOT");
  if (status.invalidated_results?.some((result) => result.result_ref === root)) {
    throw runError(`Accepted replay root '${rootKey}' appears in invalidation history`, "INVALIDATED_ACCEPTED_ROOT");
  }
  return root;
}

function assertCompositionPlanMatchesSubmission(planValue: unknown, submission: WorkSubmission, coreRef: string): void {
  const submittedPlan = z.record(z.string(), z.unknown()).parse(submission.verdicts?.plan ?? submission.verdicts ?? {});
  const acceptedPlan = z.record(z.string(), z.unknown()).parse(planValue);
  const fields = (plan: Record<string, unknown>) => ({
    bundle_specs: plan.bundle_specs ?? {},
    modes: plan.modes ?? {},
    source_realizations: plan.source_realizations ?? {},
    practice_dispositions: plan.practice_dispositions ?? {},
    conflict_resolutions: plan.conflict_resolutions ?? {},
    capability_contracts: plan.capability_contracts ?? {},
  });
  if (acceptedPlan.core_ref !== coreRef ||
    computeCanonicalDigest(fields(submittedPlan), "ariadne.composition.submitted-plan") !==
    computeCanonicalDigest(fields(acceptedPlan), "ariadne.composition.submitted-plan")) {
    throw runError("S04 accepted plan does not derive from its bound submission and current shared core", "STALE_S04_ROOT");
  }
}

function requireExactReplayDependencies(
  status: { result_dependencies?: Record<string, string[]> },
  resultRef: string,
  rootKey: string,
  expectedValues: readonly string[],
): void {
  const actual = status.result_dependencies?.[resultRef];
  if (!actual) {
    throw runError(`Accepted replay root '${rootKey}' has no immutable dependency record`, "MISSING_REPLAY_DEPENDENCIES");
  }
  if (new Set(actual).size !== actual.length) {
    throw runError(`Accepted replay root '${rootKey}' has duplicate immutable dependencies`, "INVALID_REPLAY_DEPENDENCIES");
  }
  const expected = [...new Set(expectedValues)].sort();
  const actualSorted = [...actual].sort();
  const missing = expected.filter((dependency) => !actual.includes(dependency));
  const unexpected = actual.filter((dependency) => !expected.includes(dependency));
  if (missing.length > 0) {
    throw runError(
      `Accepted replay root '${rootKey}' is missing exact dependency '${missing[0]}'`,
      "MISSING_REPLAY_DEPENDENCY",
    );
  }
  if (unexpected.length > 0 || actualSorted.length !== expected.length) {
    throw runError(
      `Accepted replay root '${rootKey}' has stale or unexpected dependency '${unexpected[0] ?? "<duplicate>"}'`,
      "STALE_REPLAY_DEPENDENCY",
    );
  }
}

function replaySourceVectorDigest(
  sources: z.infer<typeof ReplaySourceRevisionSchema>[],
  inventories: Record<string, z.infer<typeof ReplaySourceInventorySchema>>,
): string {
  return computeCanonicalDigest(
    sources.slice().sort(compareSourceRevisions).map((source) => ({
      ...source,
      snapshot_inventory_root: inventories[source.framework_id]?.snapshot_inventory_root,
    })),
    "ariadne.composition.source-vector",
  );
}

/**
 * Verifies an accepted S00-S10 receipt closure without invoking semantic or host execution.
 * The request and receipt store are read-only inputs; callers may persist the returned
 * manifest only into a separate isolated output directory.
 */
export async function replayAcceptedComposition(
  requestValue: unknown,
  store: AnalysisArtifactStore,
): Promise<CompositionReplayManifest> {
  const request = CompositionReplayRequestSchema.parse(requestValue);
  const suppliedRequestRoot = computeCanonicalDigest(request, "ariadne.composition.request");
  const matchingRuns: Array<{
    runId: string;
    status: z.infer<typeof ReplayRunStatusSchema>;
    acceptedRequestRoot: string;
  }> = [];

  for (const runId of (await store.listRuns()).slice().sort()) {
    const rawStatus = await store.loadRunStatus(runId);
    if (!rawStatus) continue;
    const header = z.object({ compose_request_ref: z.string().regex(/^[a-f0-9]{64}$/) }).passthrough().safeParse(rawStatus);
    if (!header.success) continue;

    const acceptedRequestRoot = header.data.compose_request_ref;
    if (acceptedRequestRoot !== suppliedRequestRoot) continue;
    const storedRequestValue = await store.getJson<unknown>(acceptedRequestRoot);
    if (!storedRequestValue) continue;
    const storedRequestResult = CompositionReplayRequestSchema.safeParse(storedRequestValue);
    if (!storedRequestResult.success) continue;
    const storedRequest = storedRequestResult.data;
    if (computeCanonicalDigest(storedRequest, "ariadne.composition.request") !== acceptedRequestRoot ||
      acceptedRequestRoot !== suppliedRequestRoot) {
      throw runError(`Stored ComposeRequest for '${runId}' does not match its immutable root`, "INVALID_COMPOSE_REQUEST_ROOT");
    }
    const statusResult = ReplayRunStatusSchema.safeParse(rawStatus);
    if (!statusResult.success) {
      throw runError(
        `Run '${runId}' has an invalid replay status snapshot: ${statusResult.error.issues.map((issue) => issue.message).join("; ")}`,
        "INVALID_REPLAY_RUN_STATUS",
      );
    }
    if (statusResult.data.run_id !== runId || statusResult.data.compose_request_ref !== acceptedRequestRoot) {
      throw runError(`Run '${runId}' status does not bind its immutable ComposeRequest`, "INVALID_COMPOSE_REQUEST_BINDING");
    }
    matchingRuns.push({ runId, status: statusResult.data, acceptedRequestRoot });
  }

  const currentMatches = matchingRuns.filter(({ status }) => !status.superseded_by);
  if (currentMatches.length === 0 && matchingRuns.length > 0) {
    throw runError("The ComposeRequest only matches superseded runs; replay requires a current accepted receipt closure", "RUN_SUPERSEDED");
  }
  if (currentMatches.length !== 1) {
    throw runError(
      currentMatches.length === 0
        ? "No current accepted receipt closure matches the supplied ComposeRequest"
        : "The ComposeRequest matches multiple current runs; the receipt closure is ambiguous",
      currentMatches.length === 0 ? "RECEIPT_CLOSURE_NOT_FOUND" : "AMBIGUOUS_RECEIPT_CLOSURE",
    );
  }

  const match = currentMatches[0]!;
  const { runId, status, acceptedRequestRoot } = match;
  const initialStatusDigest = computeCanonicalDigest(status, "ariadne.composition.replay.status-snapshot");
  if (status.base_generation !== (request.base_generation || "empty")) {
    throw runError("ComposeRequest base generation does not match the accepted run", "STALE_COMPOSE_REQUEST");
  }

  const requestSources = request.sources.slice().sort((left, right) => left.framework_id.localeCompare(right.framework_id));
  const statusSources = status.sources.slice().sort(compareSourceRevisions);
  if (requestSources.length !== statusSources.length || requestSources.some((source, index) => {
    const accepted = statusSources[index];
    return !accepted || source.framework_id !== accepted.framework_id || source.commit_sha !== accepted.commit_sha ||
      (source.framework_slug !== undefined && source.framework_slug !== accepted.framework_slug) ||
      (source.repository_locator !== undefined && source.repository_locator !== accepted.repository_locator) ||
      (source.registered_aliases !== undefined && !navigationValuesEqual(source.registered_aliases, accepted.registered_aliases ?? []));
  })) {
    throw runError("ComposeRequest source registrations do not match the accepted source revision vector", "STALE_COMPOSE_REQUEST");
  }

  const roots: Record<string, string> = {};
  for (const rootKey of ["S00", "S01"] as const) {
    const domain = ACCEPTED_REPLAY_ROOT_DOMAINS[rootKey];
    const root = requireReplayAcceptedRoot(status, rootKey);
    await loadAcceptedNavigationRoot<unknown>(store, root, domain, `${rootKey} replay root`);
    roots[rootKey] = root;
  }
  roots.S01_accumulated = requireReplayAcceptedRoot(status, "S01_accumulated");
  await loadAcceptedNavigationRoot<unknown>(store, roots.S01_accumulated, "ariadne.ir.source_set", "S01 accumulated replay dependency");

  const sourceInventory = z.object({
    sources: z.array(ReplaySourceRevisionSchema),
    inventories: z.record(z.string(), ReplaySourceInventorySchema),
    base_generation: z.string(),
    source_vector_digest: z.string().regex(/^[a-f0-9]{64}$/),
  }).passthrough().parse(await loadAcceptedNavigationRoot<unknown>(store, roots.S00!, "ariadne.stage.S00", "S00 inventory"));
  if (sourceInventory.base_generation !== status.base_generation ||
    sourceInventory.source_vector_digest !== replaySourceVectorDigest(status.sources, status.inventories)) {
    throw runError("S00 inventory does not match the accepted base and source vector", "STALE_S00_ROOT");
  }
  requireEqualNavigationValue(sourceInventory.sources, status.sources, "S00 source revisions");
  requireEqualNavigationValue(sourceInventory.inventories, status.inventories, "S00 source inventories");
  requireExactReplayDependencies(status, roots.S00!, "S00", [
    `base:${status.base_generation}`,
    `source-vector:${sourceInventory.source_vector_digest}`,
    ...status.sources.map((source) => `source:${source.framework_id}:${source.commit_sha}:${source.snapshot_digest}`),
  ]);

  const sourceIR = z.object({
    source_vector_digest: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    verdict_refs: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)).optional(),
  }).passthrough()
    .parse(await loadAcceptedNavigationRoot<unknown>(store, roots.S01!, "ariadne.stage.S01", "S01 source IR"));
  if (!sourceIR.source_vector_digest || sourceIR.source_vector_digest !== sourceInventory.source_vector_digest) {
    throw runError("S01 source IR does not match the current source vector", "STALE_S01_ROOT");
  }
  const s01Accumulated = z.object({
    source_vector_digest: z.string().regex(/^[a-f0-9]{64}$/),
    verdict_refs: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)).optional(),
  }).passthrough().parse(
    await loadAcceptedNavigationRoot<unknown>(store, roots.S01_accumulated!, "ariadne.ir.source_set", "S01 accumulated source IR"),
  );
  if (s01Accumulated.source_vector_digest !== sourceInventory.source_vector_digest) {
    throw runError("S01 accumulation is stale for the accepted source vector", "STALE_S01_ROOT");
  }
  requireEqualNavigationValue(s01Accumulated, sourceIR, "S01 accumulated source IR");
  const sourceRevisionDependencies = status.sources.map((source) =>
    `source:${source.framework_id}:${source.commit_sha}:${source.snapshot_digest}`,
  );
  const atomizationDependencies = Object.entries(s01Accumulated.verdict_refs ?? {}).flatMap(([skillId, verdictRef]) => [
    verdictRef,
    atomizationDependency(skillId),
  ]);
  const accumulatedDependencies = status.result_dependencies?.[roots.S01_accumulated!];
  const currentSourceVectorDependency = `source-vector:${sourceInventory.source_vector_digest}`;
  const sourceRemovalPredecessors = (accumulatedDependencies ?? []).filter((dependency) =>
    /^[a-f0-9]{64}$/.test(dependency) && !Object.values(s01Accumulated.verdict_refs ?? {}).includes(dependency),
  );
  const sourceRemovalLineage = sourceRemovalPredecessors.length === 1;
  if (sourceRemovalLineage) {
    const previousIRRoot = sourceRemovalPredecessors[0]!;
    const previousIR = await store.getJson<unknown>(previousIRRoot);
    if (!previousIR || !status.invalidated_results?.some((result) => result.result_ref === previousIRRoot) ||
      (computeCanonicalDigest(previousIR, "ariadne.ir.source_set") !== previousIRRoot &&
        computeCanonicalDigest(previousIR, "ariadne.stage.S01") !== previousIRRoot)) {
      throw runError("S01 accumulated source-removal lineage does not name a prior invalidated IR root", "STALE_REPLAY_DEPENDENCY");
    }
    const previousSourceVectorDigest = z.object({
      source_vector_digest: z.string().regex(/^[a-f0-9]{64}$/),
    }).passthrough().parse(previousIR).source_vector_digest;
    if (previousSourceVectorDigest === sourceInventory.source_vector_digest) {
      throw runError("S01 source-removal lineage still binds the current source vector", "STALE_REPLAY_DEPENDENCY");
    }
    requireExactReplayDependencies(status, roots.S01_accumulated!, "S01_accumulated", [
      currentSourceVectorDependency,
      previousIRRoot,
      ...atomizationDependencies,
    ]);
  } else {
    requireExactReplayDependencies(status, roots.S01_accumulated!, "S01_accumulated", [
      "root:S00",
      currentSourceVectorDependency,
      ...sourceRevisionDependencies,
      ...atomizationDependencies,
      "rubric:atomization:v1",
    ]);
  }
  const s01RequestRoot = status.stage_roots.S01_request;
  if (!s01RequestRoot && !sourceRemovalLineage) {
    throw runError("Accepted replay requires current root 'S01_request'", "MISSING_ACCEPTED_ROOT");
  }
  if (s01RequestRoot) {
    roots.S01_request = requireReplayAcceptedRoot(status, "S01_request");
    const s01Request = z.object({
      request: z.object({
        run_id: z.string(),
        stage: z.literal("S01"),
        kind: z.literal("atomization"),
      }).passthrough(),
    }).passthrough().parse(await loadAcceptedNavigationRoot<unknown>(
      store, roots.S01_request, "ariadne.work.request_set", "S01 atomization request",
    ));
    if (s01Request.request.run_id !== runId) {
      throw runError("S01 request is stale for the accepted run", "STALE_S01_ROOT");
    }
    requireExactReplayDependencies(status, roots.S01_request, "S01_request", [
      "root:S00",
      currentSourceVectorDependency,
      ...sourceRevisionDependencies,
      "rubric:atomization:v1",
    ]);
  }
  const s01Dependencies = status.result_dependencies?.[roots.S01!];
  const expectedS01SourceVector = `source-vector:${sourceInventory.source_vector_digest}`;
  const recordedS01SourceVectors = (s01Dependencies ?? []).filter((dependency) => dependency.startsWith("source-vector:"));
  if (recordedS01SourceVectors.some((dependency) => dependency !== expectedS01SourceVector)) {
    throw runError("S01 dependency record names a stale source vector", "STALE_REPLAY_DEPENDENCY");
  }
  requireExactReplayDependencies(status, roots.S01!, "S01", sourceRemovalLineage
    ? ["root:S01_accumulated", expectedS01SourceVector, ...atomizationDependencies]
    : [
      "root:S01_accumulated",
      ...(roots.S00 ? ["root:S00"] : []),
      expectedS01SourceVector,
      ...sourceRevisionDependencies,
      "rubric:atomization:v1",
    ]);

  for (const [rootKey, domain] of Object.entries(ACCEPTED_REPLAY_ROOT_DOMAINS)) {
    if (roots[rootKey]) continue;
    const root = requireReplayAcceptedRoot(status, rootKey);
    await loadAcceptedNavigationRoot<unknown>(store, root, domain, `${rootKey} replay root`);
    roots[rootKey] = root;
  }
  for (const [rootKey, domain] of Object.entries(ACCEPTED_REPLAY_DEPENDENCY_ROOT_DOMAINS)) {
    if (roots[rootKey] || (rootKey === "S01_request" && sourceRemovalLineage)) continue;
    const root = requireReplayAcceptedRoot(status, rootKey);
    await loadAcceptedNavigationRoot<unknown>(
      store,
      root,
      domain,
      `${rootKey} replay dependency`,
      rootKey === "S06_plan" ? "2.0.0" : "1.0.0",
    );
    roots[rootKey] = root;
  }
  if (roots.S05 !== roots.S05_realizations || roots.S07_candidates !== roots.S07) {
    throw runError("Accepted replay aliases do not identify their canonical S05/S07 roots", "BROKEN_REPLAY_ROOT_ALIAS");
  }

  const projectionInputRoots = {
    S00: roots.S00!,
    S01: roots.S01!,
    S03: roots.S03!,
    S04: roots.S04!,
    S05_bundles: roots.S05_bundles!,
    S05_realizations: roots.S05_realizations!,
    S06: roots.S06!,
    S07: roots.S07!,
    S08: roots.S08!,
  };

  const acceptedBasis = z.object({ atom_audits: z.record(z.string(), z.unknown()) }).passthrough()
    .parse(await loadAcceptedNavigationRoot<unknown>(store, roots.S02!, "ariadne.basis.accepted", "S02 accepted basis"));
  const s02Request = z.object({
    request: z.object({
      run_id: z.string(),
      stage: z.literal("S02"),
      kind: z.literal("basis-audit"),
    }).passthrough(),
  }).passthrough().parse(
    await loadAcceptedNavigationRoot<unknown>(store, roots.S02_request!, "ariadne.work.set", "S02 basis request"),
  );
  const s02Accumulated = z.object({
    source_ir_root: z.string().regex(/^[a-f0-9]{64}$/),
    request_root: z.string().regex(/^[a-f0-9]{64}$/),
    verdict_refs: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)).optional(),
  }).passthrough().parse(
    await loadAcceptedNavigationRoot<unknown>(store, roots.S02_accumulated!, "ariadne.basis.accumulated", "S02 accumulated basis"),
  );
  if (s02Request.request.run_id !== runId || s02Accumulated.source_ir_root !== roots.S01 ||
    s02Accumulated.request_root !== roots.S02_request) {
    throw runError("S02 request or accumulation does not bind the accepted source IR and request", "STALE_S02_ROOT");
  }
  requireExactReplayDependencies(status, roots.S02_request!, "S02_request", [
    roots.S01!,
    "root:S00",
    "rubric:basis-audit:v1",
  ]);
  requireExactReplayDependencies(status, roots.S02_accumulated!, "S02_accumulated", [
    roots.S01!,
    "root:S02_request",
    "root:S00",
    ...Object.values(s02Accumulated.verdict_refs ?? {}),
    "rubric:basis-audit:v1",
  ]);
  requireExactReplayDependencies(status, roots.S02!, "S02", [
    roots.S01!,
    "root:S02_request",
    "root:S02_accumulated",
    ...(roots.S00 ? ["root:S00"] : []),
    "rubric:basis-audit:v1",
  ]);
  const acceptedCore = z.object({
    core_ref: z.string().min(1),
    base_generation: z.string().optional(),
    scope_digest: z.string(),
    atom_set_root: z.string(),
  }).passthrough().parse(await loadAcceptedNavigationRoot<unknown>(store, roots.S03!, "ariadne.core.accepted", "S03 accepted shared core"));
  const relationScope = z.object({
    base_generation: z.string(),
    atom_set_root: z.string().regex(/^[a-f0-9]{64}$/),
    source_vector_digest: z.string().regex(/^[a-f0-9]{64}$/),
    source_ir_root: z.string().regex(/^[a-f0-9]{64}$/),
    accepted_basis_root: z.string().regex(/^[a-f0-9]{64}$/),
    total_cells: z.number().int().nonnegative(),
  }).passthrough()
    .parse(await loadAcceptedNavigationRoot<unknown>(store, roots.S03_scope!, "ariadne.relations.scope", "S03 relation scope"));
  const accumulatedRelations = z.object({
    atom_set_root: z.string().regex(/^[a-f0-9]{64}$/),
    source_vector_digest: z.string().regex(/^[a-f0-9]{64}$/),
    previous_result_ref: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  }).passthrough()
    .parse(await loadAcceptedNavigationRoot<unknown>(store, roots.S03_accumulated!, "ariadne.relations.accumulated", "S03 accumulated relations"));
  const expectedRelationAtomSetRoot = computeCanonicalDigest(Object.keys(acceptedBasis.atom_audits).sort(), "ariadne.relations.atom_set");
  if ((acceptedCore.base_generation !== undefined && acceptedCore.base_generation !== status.base_generation) ||
    relationScope.base_generation !== status.base_generation || relationScope.atom_set_root !== expectedRelationAtomSetRoot ||
    relationScope.source_vector_digest !== sourceInventory.source_vector_digest ||
    relationScope.source_ir_root !== roots.S01 || relationScope.accepted_basis_root !== roots.S02 ||
    accumulatedRelations.atom_set_root !== relationScope.atom_set_root || acceptedCore.scope_digest !== roots.S03_scope ||
    accumulatedRelations.source_vector_digest !== sourceInventory.source_vector_digest ||
    acceptedCore.atom_set_root !== relationScope.atom_set_root) {
    throw runError("S03 shared core does not bind the accepted S02 basis and relation-scope closure", "STALE_S03_ROOT");
  }
  const s03Request = z.object({
    request: z.object({ request_id: z.string(), run_id: z.string(), stage: z.literal("S03"), kind: z.literal("relations") }).passthrough(),
  }).passthrough().parse(
    await loadAcceptedNavigationRoot<unknown>(store, roots.S03_request!, "ariadne.work.set", "S03 relation request"),
  );
  const expectedS03RequestId = computeCanonicalDigest({
    run_id: runId,
    stage: "S03",
    kind: "relations",
    atom_set_root: relationScope.atom_set_root,
    total_cells: relationScope.total_cells,
    scope_digest: roots.S03_scope,
  }, "ariadne.work.request");
  if (s03Request.request.run_id !== runId || s03Request.request.request_id !== expectedS03RequestId) {
    throw runError("S03 relation request does not bind the current accepted scope", "STALE_S03_ROOT");
  }
  requireExactReplayDependencies(status, roots.S03_scope!, "S03_scope", [
    "root:S01",
    "root:S02",
    `base:${status.base_generation}`,
    "rubric:relations:v1",
  ]);
  requireExactReplayDependencies(status, roots.S03_request!, "S03_request", [
    "root:S01",
    "root:S02",
    "root:S03_scope",
    `base:${status.base_generation}`,
    "rubric:relations:v1",
  ]);
  requireExactReplayDependencies(status, roots.S03!, "S03", [
    "root:S03_scope",
    "root:S03_accumulated",
    "root:S01",
    "rubric:shared-core:v1",
  ]);
  requireExactReplayDependencies(status, roots.S03_accumulated!, "S03_accumulated", [
    "root:S01",
    "root:S02",
    "root:S03_scope",
    `source-vector:${sourceInventory.source_vector_digest}`,
    ...(accumulatedRelations.previous_result_ref ? [accumulatedRelations.previous_result_ref] : []),
  ]);

  const acceptedComposition = z.object({
    plan_root: z.string().regex(/^[a-f0-9]{64}$/),
    plan: z.unknown(),
  }).passthrough().parse(
    await loadAcceptedNavigationRoot<unknown>(store, roots.S04!, "ariadne.composition.accepted", "S04 accepted composition"),
  );
  const s04Acceptance = CompositionAcceptanceSchema.parse(
    await loadAcceptedNavigationRoot<unknown>(store, roots.S04_acceptance!, "ariadne.composition.acceptance", "S04 acceptance lineage"),
  );
  if (s04Acceptance.composition_root !== roots.S04 ||
    s04Acceptance.request_ref !== roots.S04_request ||
    s04Acceptance.submission_ref !== roots.S04_submission ||
    s04Acceptance.plan_root !== roots.S04_plan ||
    acceptedComposition.plan_root !== roots.S04_plan ||
    computeCanonicalDigest(acceptedComposition.plan, "ariadne.composition.plan") !== roots.S04_plan) {
    throw runError("S04 accepted composition does not bind its current request, submission, and plan roots", "STALE_S04_ROOT");
  }
  const s04Request = z.object({
    request: z.object({ run_id: z.string(), run_revision: z.string().min(1), request_id: z.string(), stage: z.literal("S04"), kind: z.literal("composition") }).passthrough(),
  }).passthrough().parse(
    await loadAcceptedNavigationRoot<unknown>(store, roots.S04_request!, "ariadne.work.set", "S04 composition request"),
  );
  const s04Submission = WorkSubmissionSchema.parse(
    await loadAcceptedNavigationRoot<unknown>(store, roots.S04_submission!, "ariadne.work.submission", "S04 submission"),
  );
  if (s04Request.request.run_id !== runId || s04Submission.run_id !== runId ||
    s04Submission.request_id !== s04Request.request.request_id || s04Submission.run_revision !== s04Request.request.run_revision ||
    s04Submission.kind !== "composition") {
    throw runError("S04 request, submission, and accepted composition do not bind the same plan transaction", "STALE_S04_ROOT");
  }
  assertCompositionPlanMatchesSubmission(acceptedComposition.plan, s04Submission, acceptedCore.core_ref);
  requireExactReplayDependencies(status, roots.S04_request!, "S04_request", [
    roots.S03!,
    roots.S01!,
    "rubric:composition:v1",
  ]);
  requireExactReplayDependencies(status, roots.S04!, "S04", [
    "root:S04_request",
    "root:S03",
    "root:S01",
    "root:S04_plan",
    "root:S04_submission",
    "rubric:composition:v1",
  ]);
  requireExactReplayDependencies(status, roots.S04_plan!, "S04_plan", [
    "root:S04_request",
    "root:S03",
    "root:S01",
    "rubric:composition:v1",
  ]);
  requireExactReplayDependencies(status, roots.S04_submission!, "S04_submission", ["root:S04_request"]);
  requireExactReplayDependencies(status, roots.S04_acceptance!, "S04_acceptance", [
    "root:S04", "root:S04_plan", "root:S04_request", "root:S04_submission",
  ]);

  const localizedAssetSchema = z.object({
    asset_ref: z.string(),
    relative_path: z.string(),
    asset_kind: z.string(),
    git_mode: z.string(),
    byte_length: z.number().int().nonnegative(),
    content_digest: z.string().regex(/^[a-f0-9]{64}$/),
  }).passthrough();
  const bundleSet = z.object({
    stage_input_root: z.string(),
    generator_version: z.string().min(1),
    bundles: z.record(z.string(), z.object({ localized_assets: z.array(localizedAssetSchema) }).passthrough()),
  }).passthrough().parse(
    await loadAcceptedNavigationRoot<unknown>(store, roots.S05_bundles!, "ariadne.composition.json", "S05 bundle artifact set"),
  );
  const realizationSet = z.object({
    artifact_set_ref: z.string().min(1),
    stage_input_root: z.string(),
    bundle_set_root: z.string(),
    generator_version: z.string().min(1),
    realizations: z.record(z.string(), z.object({ target_profile: z.string().min(1) }).passthrough()),
  }).passthrough().parse(
    await loadAcceptedNavigationRoot<unknown>(store, roots.S05_realizations!, "ariadne.composition.json", "S05 realization artifact set"),
  );
  if (bundleSet.stage_input_root !== roots.S04 || realizationSet.stage_input_root !== roots.S04 ||
    realizationSet.bundle_set_root !== roots.S05_bundles) {
    throw runError("S05 artifact sets do not bind the accepted S04 and bundle roots", "STALE_S05_ROOTS");
  }
  const localizedAssetsByRef = new Map<string, z.infer<typeof localizedAssetSchema>>();
  for (const asset of Object.values(bundleSet.bundles).flatMap((bundle) => bundle.localized_assets)) {
    const existing = localizedAssetsByRef.get(asset.asset_ref);
    if (existing && !navigationValuesEqual(existing, asset)) {
      throw runError(`S05 asset '${asset.asset_ref}' has conflicting localized bytes`, "STALE_S05_ASSET");
    }
    localizedAssetsByRef.set(asset.asset_ref, asset);
  }
  const referencedAssetRefs = [...localizedAssetsByRef.keys()].sort();
  const assetManifestEntries = referencedAssetRefs.map((assetRef) => localizedAssetsByRef.get(assetRef)!);
  const s05AssetDependencies = referencedAssetRefs.length > 0
    ? [
      `asset:manifest:${computeCanonicalDigest(assetManifestEntries.map((asset) => ({
        asset_ref: asset.asset_ref,
        relative_path: asset.relative_path,
        asset_kind: asset.asset_kind,
        git_mode: asset.git_mode,
        byte_length: asset.byte_length,
        content_digest: asset.content_digest,
      })), "ariadne.composition.asset_manifest", "1.0.0")}`,
      ...referencedAssetRefs.flatMap((assetRef) => [
        `asset:${assetRef}`,
        `asset:${assetRef}:${localizedAssetsByRef.get(assetRef)!.content_digest}`,
      ]),
    ]
    : [];
  requireExactReplayDependencies(status, roots.S05_bundles!, "S05_bundles", [
    "root:S04",
    `compiler:shared-bundles:${bundleSet.generator_version}`,
    ...s05AssetDependencies,
  ]);
  requireExactReplayDependencies(status, roots.S05_realizations!, "S05_realizations", [
    "root:S04",
    "root:S05_bundles",
    `compiler:source-realizations:${realizationSet.generator_version}`,
    ...[...new Set(Object.values(realizationSet.realizations).map((realization) => realization.target_profile))]
      .map((profile) => `profile:${profile}`),
  ]);

  const sourceFidelity = z.object({
    track: z.literal("source-fidelity"),
    plan_digest: z.string().regex(/^[a-f0-9]{64}$/),
    candidate_ref: z.object({ kind: z.string(), id: z.string(), revision: z.string() }).passthrough(),
    baseline_ref: z.object({ kind: z.string(), id: z.string(), revision: z.string() }).passthrough(),
    cell_results: z.array(z.object({
      execution_receipt: z.object({
        schema_version: z.string().min(1),
        receipt_id: z.string().min(1),
        trial_id: z.string().min(1),
        plan_digest: z.string().regex(/^[a-f0-9]{64}$/),
        host_identity: z.object({ host_id: z.string().min(1) }).passthrough(),
        environment: z.object({ env_fingerprint: z.string().min(1) }).passthrough(),
        run_handle: z.string().min(1),
        execution_timestamp: z.string().min(1),
        evidence_provenance: z.unknown(),
      }).passthrough().optional(),
      qualitative_receipt: z.object({
        schema_version: z.string().min(1),
        receipt_id: z.string().min(1),
        trial_id: z.string().min(1),
        plan_digest: z.string().regex(/^[a-f0-9]{64}$/),
        judge_identity: z.object({ judge_id: z.string().min(1) }).passthrough(),
      }).passthrough().optional(),
    }).passthrough()),
    bundle_navigation_evidence: z.array(z.unknown()).optional(),
  }).passthrough().parse(
    await loadAcceptedNavigationRoot<unknown>(store, roots.S06!, "ariadne.stage.S06", "S06 source-fidelity result"),
  );
  const replayTrialPlanSchema = z.object({
    schema_version: z.literal("2.0.0"),
    plan_id: z.string().min(1),
    plan_digest: z.string().regex(/^[a-f0-9]{64}$/),
    track: z.literal("source-fidelity"),
    candidate_artifact_set_ref: z.object({ kind: z.string(), id: z.string(), revision: z.string() }).passthrough(),
    baseline_artifact_set_ref: z.object({ kind: z.string(), id: z.string(), revision: z.string() }).passthrough(),
    host_config_digest: z.string().regex(/^[a-f0-9]{64}$/),
    tasks: z.array(z.object({
      task_id: z.string().min(1),
      task_digest: z.string().regex(/^[a-f0-9]{64}$/),
      fixture_digest: z.string().regex(/^[a-f0-9]{64}$/),
      checker_digest: z.string().regex(/^[a-f0-9]{64}$/),
      rubric_digest: z.string().regex(/^[a-f0-9]{64}$/),
    }).passthrough()),
  }).passthrough();
  const s06Plan = replayTrialPlanSchema.parse(
    await loadAcceptedNavigationRoot<unknown>(store, roots.S06_plan!, "ariadne.trial.plan", "S06 trial plan", "2.0.0"),
  );
  const s06Inputs = z.object({
    plan: replayTrialPlanSchema,
    trust_policy: z.record(z.string(), z.unknown()),
    rubric_digest: z.string().optional(),
  }).passthrough().parse(
    await loadAcceptedNavigationRoot<unknown>(store, roots.S06_inputs!, "ariadne.composition.evaluation-inputs", "S06 evaluation inputs"),
  );
  if (sourceFidelity.plan_digest !== s06Plan.plan_digest ||
    s06Plan.candidate_artifact_set_ref.id !== realizationSet.artifact_set_ref ||
    s06Plan.candidate_artifact_set_ref.revision !== roots.S05_realizations ||
    s06Plan.baseline_artifact_set_ref.kind !== sourceFidelity.baseline_ref.kind ||
    s06Plan.baseline_artifact_set_ref.id !== sourceFidelity.baseline_ref.id ||
    s06Plan.baseline_artifact_set_ref.revision !== sourceFidelity.baseline_ref.revision) {
    throw runError("S06 result does not bind its exact plan and accepted S05 realization set", "STALE_S06_PLAN");
  }
  requireEqualNavigationValue(sourceFidelity.candidate_ref, s06Plan.candidate_artifact_set_ref, "S06 candidate artifact set");
  requireEqualNavigationValue(s06Inputs.plan, s06Plan, "S06 evaluation plan");
  const s06TaskDependencies = s06Plan.tasks.flatMap((task) => [
    `task:${task.task_id}:${task.task_digest}`,
    `task-fixture:${task.task_id}:${task.fixture_digest}`,
    `task-checker:${task.task_id}:${task.checker_digest}`,
  ]);
  const s06RubricDependencies = s06Plan.tasks.map((task) =>
    `rubric:${task.task_id}:${s06Inputs.rubric_digest ?? task.rubric_digest}`,
  );
  requireExactReplayDependencies(status, roots.S06_plan!, "S06_plan", [
    "root:S05_realizations",
    `host-config:${s06Plan.host_config_digest}`,
    ...s06TaskDependencies,
    ...s06Plan.tasks.map((task) => `rubric:${task.task_id}:${task.rubric_digest}`),
  ]);
  requireExactReplayDependencies(status, roots.S06_inputs!, "S06_inputs", [
    "root:S05_realizations",
    "root:S06_plan",
    `trial-plan:${roots.S06_plan}`,
    `trust:${computeCanonicalDigest(s06Inputs.trust_policy, "ariadne.trust.policy")}`,
    ...s06TaskDependencies,
    ...s06RubricDependencies,
  ]);
  const s06ExecutionReceiptRefs = await Promise.all(sourceFidelity.cell_results.map(async (cell) => {
    const receipt = cell.execution_receipt;
    if (!receipt) return [];
    const ref = computeCanonicalDigest(receipt, "ariadne.execution.receipt", receipt.schema_version);
    await loadAcceptedNavigationRoot<unknown>(store, ref, "ariadne.execution.receipt", "S06 execution receipt", receipt.schema_version);
    return [`execution-receipt:${ref}`];
  }));
  const s06QualitativeReceiptRefs = await Promise.all(sourceFidelity.cell_results.map(async (cell) => {
    const receipt = cell.qualitative_receipt;
    if (!receipt) return [];
    const ref = computeCanonicalDigest(receipt, "ariadne.qualitative.receipt", receipt.schema_version);
    await loadAcceptedNavigationRoot<unknown>(store, ref, "ariadne.qualitative.receipt", "S06 qualitative receipt", receipt.schema_version);
    return [`qualitative-receipt:${ref}`];
  }));
  const s06ExecutionReceipts = sourceFidelity.cell_results.flatMap((cell) => cell.execution_receipt ? [cell.execution_receipt] : []);
  const s06QualitativeReceipts = sourceFidelity.cell_results.flatMap((cell) => cell.qualitative_receipt ? [cell.qualitative_receipt] : []);
  for (const [index, receipt] of s06ExecutionReceipts.entries()) {
    roots[`S06_execution_receipt_${index}`] = computeCanonicalDigest(
      receipt,
      "ariadne.execution.receipt",
      receipt.schema_version,
    );
  }
  for (const [index, receipt] of s06QualitativeReceipts.entries()) {
    roots[`S06_qualitative_receipt_${index}`] = computeCanonicalDigest(
      receipt,
      "ariadne.qualitative.receipt",
      receipt.schema_version,
    );
  }
  requireExactReplayDependencies(status, roots.S06!, "S06", [
    "root:S05_realizations",
    "root:S06_plan",
    "root:S06_inputs",
    ...((sourceFidelity.bundle_navigation_evidence?.length ?? 0) > 0 ? ["root:S05_bundles"] : []),
    `trial-plan:${roots.S06_plan}`,
    `host-config:${s06Plan.host_config_digest}`,
    `trust:${computeCanonicalDigest(s06Inputs.trust_policy, "ariadne.trust.policy")}`,
    ...s06TaskDependencies,
    ...s06RubricDependencies,
    ...s06ExecutionReceiptRefs.flat(),
    ...s06QualitativeReceiptRefs.flat(),
  ]);

  const candidateSet = z.object({
    structural_validation: z.literal("passed"),
    input_roots: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)),
    submitted_by: z.string().min(1),
    submission_ref: z.string().regex(/^[a-f0-9]{64}$/),
  }).passthrough().parse(await loadAcceptedNavigationRoot<unknown>(store, roots.S07!, "ariadne.workflow.candidate-set", "S07 workflow candidate set"));
  const s07Request = z.object({
    request: z.object({
      request_id: z.string().min(1),
      run_id: z.string().min(1),
      stage: z.literal("S07"),
      kind: z.literal("workflow-proposals"),
    }).passthrough(),
    evidence_chunks: z.object({
      input_roots: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)),
    }).passthrough(),
  }).passthrough().parse(
    await loadAcceptedNavigationRoot<unknown>(store, roots.S07_request!, "ariadne.work.set", "S07 workflow request"),
  );
  const s07Submission = WorkSubmissionSchema.parse(
    await loadAcceptedNavigationRoot<unknown>(store, roots.S07_submission!, "ariadne.work.submission", "S07 workflow submission"),
  );
  if (candidateSet.submission_ref !== roots.S07_submission ||
    s07Submission.kind !== "workflow-proposals" || s07Submission.request_id !== s07Request.request.request_id ||
    s07Request.request.run_id !== runId || s07Submission.run_id !== runId ||
    candidateSet.submitted_by !== s07Submission.submitter_id) {
    throw runError("S07 candidate set does not bind its accepted workflow submission", "STALE_S07_SUBMISSION");
  }
  requireEqualNavigationValue(s07Request.evidence_chunks.input_roots, candidateSet.input_roots, "S07 request input roots");
  requireEqualNavigationValue(candidateSet.input_roots, {
    S00: projectionInputRoots.S00,
    S01: projectionInputRoots.S01,
    S03: projectionInputRoots.S03,
    S04: projectionInputRoots.S04,
    S05_bundles: projectionInputRoots.S05_bundles,
    S05_realizations: projectionInputRoots.S05_realizations,
    S06: projectionInputRoots.S06,
  }, "S07 input roots");
  if (!Object.values(candidateSet.input_roots).every((inputRoot) => s07Submission.evidence_refs.includes(inputRoot))) {
    throw runError("S07 workflow submission does not cite every accepted input root", "STALE_S07_SUBMISSION");
  }
  requireExactReplayDependencies(status, roots.S07_request!, "S07_request", [
    ...Object.keys(s07Request.evidence_chunks.input_roots).sort().map((rootKey) => `root:${rootKey}`),
    "rubric:workflow-proposals:v1",
  ]);
  requireExactReplayDependencies(status, roots.S07_submission!, "S07_submission", [
    ...Object.values(candidateSet.input_roots),
    "root:S07_request",
    "rubric:workflow-proposals:v1",
  ]);
  requireExactReplayDependencies(status, roots.S07!, "S07", [
    ...Object.keys(candidateSet.input_roots).sort().map((rootKey) => `root:${rootKey}`),
    "root:S07_request",
    "root:S07_submission",
    "rubric:workflow-proposals:v1",
  ]);

  const acceptedS08 = z.object({
    run_id: z.string(),
    input_roots: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)),
    source_revision_vector: z.array(ReplaySourceRevisionSchema),
    candidate_set_ref: z.string(),
    source_fidelity_ref: z.string(),
    plan_set_ref: z.string(),
    receipt_set_ref: z.string(),
  }).passthrough().parse(await loadAcceptedNavigationRoot<unknown>(store, roots.S08!, "ariadne.stage.S08", "S08 accepted comparison"));
  const planSet = ReplayTrialPlanSetSchema.parse(await loadAcceptedNavigationRoot<unknown>(store, roots.S08_plans!, "ariadne.workflow.trial-plan-set", "S08 trial plan set"));
  const receiptState = ReplayReceiptStateSchema.parse(await loadAcceptedNavigationRoot<unknown>(store, roots.S08_receipt_batches!, "ariadne.workflow.trial-receipt-batches", "S08 receipt state"));
  const planRequestSet = ReplayWorkRequestSetSchema.parse(await loadAcceptedNavigationRoot<unknown>(store, roots.S08_request!, "ariadne.work.request-set", "S08 plan request"));
  const planSubmission = ReplayWorkSubmissionSchema.parse(await loadAcceptedNavigationRoot<unknown>(store, roots.S08_plan_submission!, "ariadne.work.submission", "S08 plan submission"));
  const receiptRequestSet = ReplayWorkRequestSetSchema.parse(await loadAcceptedNavigationRoot<unknown>(store, roots.S08_receipt_request!, "ariadne.work.request-set", "S08 receipt request"));
  const planRequestInputRoots = z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)).parse(planRequestSet.evidence_chunks.input_roots);
  const planRequestSources = z.array(ReplaySourceRevisionSchema).parse(planRequestSet.evidence_chunks.source_revision_vector);
  const receiptRequestInputRoots = z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)).parse(receiptRequestSet.evidence_chunks.input_roots);
  if (planSet.plan_request_ref !== roots.S08_request || planSet.accepted_submission_ref !== roots.S08_plan_submission ||
    planRequestSet.request.stage !== "S08" || planRequestSet.request.kind !== "workflow-trial-plans" ||
    planRequestSet.request.run_id !== runId || planSubmission.request_id !== planRequestSet.request.request_id ||
    planSubmission.run_id !== runId || planSubmission.run_revision !== planRequestSet.request.run_revision ||
    planSubmission.kind !== "workflow-trial-plans" ||
    receiptRequestSet.request.stage !== "S08" || receiptRequestSet.request.kind !== "workflow-trial-receipts" ||
    receiptRequestSet.request.run_id !== runId || receiptRequestSet.evidence_chunks.plan_set_ref !== roots.S08_plans ||
    receiptState.submissions.length === 0 ||
    receiptState.submissions[receiptState.submissions.length - 1]?.request_ref !== roots.S08_receipt_request) {
    throw runError("S08 plan and receipt requests/submissions do not resolve to current accepted support roots", "BROKEN_S08_SUPPORT_ROOTS");
  }
  requireEqualNavigationValue(planRequestInputRoots, planSet.input_roots, "S08 plan request input roots");
  requireEqualNavigationValue(planRequestSources, status.sources, "S08 plan request source revision vector");
  requireEqualNavigationValue(receiptRequestInputRoots, planSet.input_roots, "S08 receipt request input roots");
  requireExactReplayDependencies(status, roots.S08_request!, "S08_request", [
    ...Object.keys(planRequestInputRoots).sort().map((rootKey) => `root:${rootKey}`),
  ]);
  requireExactReplayDependencies(status, roots.S08_plan_submission!, "S08_plan_submission", [
    ...Object.values(planSet.input_roots),
    "root:S08_request",
  ]);
  requireExactReplayDependencies(status, roots.S08_plans!, "S08_plans", [
    ...Object.keys(planSet.input_roots).sort().map((rootKey) => `root:${rootKey}`),
    planSet.plan_request_ref,
    planSet.accepted_submission_ref,
  ]);
  requireExactReplayDependencies(status, roots.S08_receipt_request!, "S08_receipt_request", [
    ...Object.keys(receiptRequestInputRoots).sort().map((rootKey) => `root:${rootKey}`),
    "root:S08_plans",
  ]);
  const receiptSubmissionDigests = new Set<string>();
  const receiptSubmissionRoots = new Set<string>();
  const receiptRequestRoots = new Set<string>();
  const submittedExecutionReceipts: unknown[] = [];
  const submittedQualitativeReceipts: unknown[] = [];
  for (const [index, entry] of receiptState.submissions.entries()) {
    if (receiptSubmissionDigests.has(entry.digest) || receiptSubmissionRoots.has(entry.ref) || receiptRequestRoots.has(entry.request_ref)) {
      throw runError("S08 receipt submission closure has duplicate submission or request roots", "INVALID_S08_SUPPORT_ROOTS");
    }
    receiptSubmissionDigests.add(entry.digest);
    receiptSubmissionRoots.add(entry.ref);
    receiptRequestRoots.add(entry.request_ref);
    const requestSet = ReplayWorkRequestSetSchema.parse(await loadAcceptedNavigationRoot<unknown>(
      store, entry.request_ref, "ariadne.work.request-set", `S08 receipt request ${index}`,
    ));
    const requestInputRoots = z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)).parse(requestSet.evidence_chunks.input_roots);
    if (requestSet.request.stage !== "S08" || requestSet.request.kind !== "workflow-trial-receipts" ||
      requestSet.request.run_id !== runId || requestSet.evidence_chunks.plan_set_ref !== roots.S08_plans) {
      throw runError(`S08 receipt request ${index} does not bind the current run and plan set`, "BROKEN_S08_SUPPORT_ROOTS");
    }
    requireEqualNavigationValue(requestInputRoots, planSet.input_roots, `S08 receipt request ${index} input roots`);
    requireExactReplayDependencies(status, entry.request_ref, `S08 receipt request ${index}`, [
      ...Object.keys(requestInputRoots).sort().map((rootKey) => `root:${rootKey}`),
      "root:S08_plans",
    ]);
    const submission = ReplayWorkSubmissionSchema.parse(await loadAcceptedNavigationRoot<unknown>(
      store, entry.ref, "ariadne.work.submission", `S08 receipt submission ${index}`,
    ));
    if (computeCanonicalDigest(submission, "ariadne.work.submission") !== entry.digest ||
      submission.request_id !== requestSet.request.request_id || submission.run_id !== runId ||
      submission.run_revision !== requestSet.request.run_revision || submission.kind !== "workflow-trial-receipts") {
      throw runError(`S08 receipt submission ${index} does not bind its immutable request root`, "BROKEN_S08_SUPPORT_ROOTS");
    }
    const submittedReceipts = z.object({
      executions: z.array(z.unknown()),
      qualitative_receipts: z.array(z.unknown()),
    }).passthrough().parse(submission.verdicts.trial_receipts);
    submittedExecutionReceipts.push(...submittedReceipts.executions);
    submittedQualitativeReceipts.push(...submittedReceipts.qualitative_receipts);
    requireExactReplayDependencies(status, entry.ref, `S08 receipt submission ${index}`, [
      "root:S08_plans",
      entry.request_ref,
    ]);
    roots[`S08_receipt_request_${index}`] = entry.request_ref;
    roots[`S08_receipt_submission_${index}`] = entry.ref;
  }
  if (receiptState.submissions[receiptState.submissions.length - 1]?.request_ref !== roots.S08_receipt_request) {
    throw runError("S08 current receipt request is not the last request in accepted receipt history", "BROKEN_S08_SUPPORT_ROOTS");
  }
  const receiptStateDependencies = status.result_dependencies?.[roots.S08_receipt_batches!] ?? [];
  const executionReceiptRefs = receiptStateDependencies
    .filter((dependency) => dependency.startsWith("execution-receipt:"))
    .map((dependency) => dependency.slice("execution-receipt:".length));
  const qualitativeReceiptRefs = receiptStateDependencies
    .filter((dependency) => dependency.startsWith("qualitative-receipt:"))
    .map((dependency) => dependency.slice("qualitative-receipt:".length));
  if (executionReceiptRefs.length !== receiptState.executions.length || qualitativeReceiptRefs.length !== receiptState.qualitative.length ||
    executionReceiptRefs.some((ref) => !/^[a-f0-9]{64}$/.test(ref)) || qualitativeReceiptRefs.some((ref) => !/^[a-f0-9]{64}$/.test(ref)) ||
    new Set(executionReceiptRefs).size !== executionReceiptRefs.length || new Set(qualitativeReceiptRefs).size !== qualitativeReceiptRefs.length) {
    throw runError("S08 receipt state does not reference every unique typed execution and qualitative receipt", "BROKEN_S08_RECEIPT_DEPENDENCIES");
  }
  const receiptIdentityOrder = (left: unknown, right: unknown): number => {
    const leftId = z.object({ receipt_id: z.string() }).passthrough().parse(left).receipt_id;
    const rightId = z.object({ receipt_id: z.string() }).passthrough().parse(right).receipt_id;
    return leftId.localeCompare(rightId);
  };
  requireEqualNavigationValue(
    submittedExecutionReceipts.sort(receiptIdentityOrder),
    [...receiptState.executions].sort(receiptIdentityOrder),
    "S08 submitted execution receipts",
  );
  requireEqualNavigationValue(
    submittedQualitativeReceipts.sort(receiptIdentityOrder),
    [...receiptState.qualitative].sort(receiptIdentityOrder),
    "S08 submitted qualitative receipts",
  );
  const matchedExecutionReceiptIds = new Set<string>();
  for (const [index, ref] of executionReceiptRefs.entries()) {
    const persistedReceipt = await store.getJson<unknown>(ref);
    const receiptId = z.object({ receipt_id: z.string().min(1), schema_version: z.string().min(1) }).passthrough().parse(persistedReceipt);
    const receipt = receiptState.executions.find((candidate) => candidate.receipt_id === receiptId.receipt_id);
    if (!receipt || matchedExecutionReceiptIds.has(receiptId.receipt_id)) {
      throw runError(`S08 execution receipt ${index} is absent from or duplicated in the accepted receipt state`, "BROKEN_S08_RECEIPT_DEPENDENCIES");
    }
    matchedExecutionReceiptIds.add(receiptId.receipt_id);
    const version = receiptId.schema_version;
    const exactReceipt = await loadAcceptedNavigationRoot<unknown>(store, ref, "ariadne.execution.receipt", `S08 execution receipt ${index}`, version);
    requireEqualNavigationValue(exactReceipt, receipt, `S08 execution receipt ${index} payload`);
    roots[`S08_execution_receipt_${index}`] = ref;
  }
  const matchedQualitativeReceiptIds = new Set<string>();
  for (const [index, ref] of qualitativeReceiptRefs.entries()) {
    const persistedReceipt = await store.getJson<unknown>(ref);
    const receiptId = z.object({ receipt_id: z.string().min(1), schema_version: z.string().min(1) }).passthrough().parse(persistedReceipt);
    const receipt = receiptState.qualitative.find((candidate) => candidate.receipt_id === receiptId.receipt_id);
    if (!receipt || matchedQualitativeReceiptIds.has(receiptId.receipt_id)) {
      throw runError(`S08 qualitative receipt ${index} is absent from or duplicated in the accepted receipt state`, "BROKEN_S08_RECEIPT_DEPENDENCIES");
    }
    matchedQualitativeReceiptIds.add(receiptId.receipt_id);
    const exactReceipt = await loadAcceptedNavigationRoot<unknown>(store, ref, "ariadne.qualitative.receipt", `S08 qualitative receipt ${index}`, receiptId.schema_version);
    requireEqualNavigationValue(exactReceipt, receipt, `S08 qualitative receipt ${index} payload`);
    roots[`S08_qualitative_receipt_${index}`] = ref;
  }
  requireExactReplayDependencies(status, roots.S08_receipt_batches!, "S08_receipt_batches", [
    "root:S08_plans",
    ...receiptState.submissions.flatMap((entry) => [entry.ref, entry.request_ref]),
    ...executionReceiptRefs.map((ref) => `execution-receipt:${ref}`),
    ...qualitativeReceiptRefs.map((ref) => `qualitative-receipt:${ref}`),
    ...(receiptState.bundle_navigation_evidence?.length ? ["root:S05_bundles"] : []),
  ]);
  if (acceptedS08.run_id !== runId || planSet.run_id !== runId ||
    acceptedS08.candidate_set_ref !== roots.S07 || acceptedS08.source_fidelity_ref !== roots.S06 ||
    acceptedS08.plan_set_ref !== roots.S08_plans || acceptedS08.receipt_set_ref !== roots.S08_receipt_batches ||
    receiptState.plan_set_ref !== roots.S08_plans) {
    throw runError("S08 comparisons do not resolve to the current accepted plans, receipts, S06, and S07 roots", "BROKEN_S08_CLOSURE");
  }
  requireEqualNavigationValue(acceptedS08.input_roots, {
    S00: projectionInputRoots.S00,
    S01: projectionInputRoots.S01,
    S03: projectionInputRoots.S03,
    S04: projectionInputRoots.S04,
    S05_bundles: projectionInputRoots.S05_bundles,
    S05_realizations: projectionInputRoots.S05_realizations,
    S06: projectionInputRoots.S06,
    S07: projectionInputRoots.S07,
  }, "S08 input roots");
  requireExactReplayDependencies(status, roots.S08!, "S08", [
    ...Object.keys(acceptedS08.input_roots).sort().map((rootKey) => `root:${rootKey}`),
    "root:S08_plans",
    "root:S08_receipt_batches",
    "task:universal-quality:v1",
    "rubric:universal-quality:v1",
    "trust:execution:v1",
  ]);
  requireEqualNavigationValue(planSet.input_roots, acceptedS08.input_roots, "S08 plan-set input roots");
  requireEqualNavigationValue(acceptedS08.source_revision_vector, status.sources, "S08 source revision vector");

  const planDigests = new Set(planSet.plans.map((plan) => plan.plan_digest));
  const executionKeys = new Set<string>();
  for (const receipt of receiptState.executions) {
    const receiptKey = `${receipt.trial_id}:${receipt.plan_digest}`;
    if (!planDigests.has(receipt.plan_digest) || executionKeys.has(receiptKey) || !Number.isFinite(Date.parse(receipt.execution_timestamp))) {
      throw runError(`S08 execution receipt '${receipt.receipt_id}' is stale, duplicated, or foreign to the accepted plan set`, "INVALID_REPLAY_EXECUTION_RECEIPT");
    }
    executionKeys.add(receiptKey);
  }
  const qualitativeKeys = new Set<string>();
  for (const receipt of receiptState.qualitative) {
    const receiptKey = `${receipt.trial_id}:${receipt.plan_digest}`;
    if (!planDigests.has(receipt.plan_digest) || qualitativeKeys.has(receiptKey)) {
      throw runError(`S08 qualitative receipt '${receipt.receipt_id}' is duplicated or foreign to the accepted plan set`, "INVALID_REPLAY_QUALITATIVE_RECEIPT");
    }
    qualitativeKeys.add(receiptKey);
  }
  if (executionKeys.size === 0 || qualitativeKeys.size === 0 ||
    [...executionKeys].some((key) => !qualitativeKeys.has(key)) || [...qualitativeKeys].some((key) => !executionKeys.has(key))) {
    throw runError("S08 accepted receipt closure is missing a matching host execution or qualitative judgment", "INCOMPLETE_REPLAY_RECEIPTS");
  }

  const selection = z.object({
    run_id: z.string(),
    input_roots: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)),
    source_revision_vector: z.array(ReplaySourceRevisionSchema),
    selection_ref: z.string(),
    thread_ref: z.string(),
  }).passthrough().parse(await loadAcceptedNavigationRoot<unknown>(store, roots.S09!, "ariadne.stage.S09", "S09 accepted selection"));
  const decision = z.object({
    candidate_digest: z.string(),
    comparison_set_ref: z.string(),
    input_roots: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)),
    source_revision_vector: z.array(ReplaySourceRevisionSchema),
  }).passthrough().parse(await loadAcceptedNavigationRoot<unknown>(store, roots.S09_selection!, "ariadne.workflow.selection-decision", "S09 selection decision"));
  const s09RequestSet = ReplayWorkRequestSetSchema.parse(await loadAcceptedNavigationRoot<unknown>(
    store, roots.S09_request!, "ariadne.work.request-set", "S09 selection request",
  ));
  const s09Submission = ReplayWorkSubmissionSchema.parse(await loadAcceptedNavigationRoot<unknown>(
    store, roots.S09_submission!, "ariadne.work.submission", "S09 selection submission",
  ));
  const s09RequestInputRoots = z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)).parse(s09RequestSet.evidence_chunks.input_roots);
  const s09RequestSources = z.array(ReplaySourceRevisionSchema).parse(s09RequestSet.evidence_chunks.source_revision_vector);
  const s09SubmissionEvidenceRefs = z.array(z.string().min(1)).parse(s09Submission.evidence_refs);
  const thread = z.object({
    input_roots: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)),
    evaluated_candidate_digest: z.string(),
    thread_digest: z.string().regex(/^[a-f0-9]{64}$/),
  }).passthrough().parse(await loadAcceptedNavigationRoot<unknown>(store, roots.S09_thread!, "ariadne.thread.v3", "S09 Thread v3"));
  if (selection.run_id !== runId || selection.selection_ref !== roots.S09_selection || selection.thread_ref !== roots.S09_thread ||
    decision.candidate_digest !== thread.evaluated_candidate_digest || decision.comparison_set_ref !== roots.S08) {
    throw runError("S09 selection does not bind the accepted Thread, decision, and comparison roots", "BROKEN_S09_CLOSURE");
  }
  if (s09RequestSet.request.stage !== "S09" || s09RequestSet.request.kind !== "workflow-selection" ||
    s09RequestSet.request.run_id !== runId || s09Submission.request_id !== s09RequestSet.request.request_id ||
    s09Submission.run_id !== runId || s09Submission.run_revision !== s09RequestSet.request.run_revision ||
    s09Submission.kind !== "workflow-selection" ||
    !Object.values(selection.input_roots).every((root) => s09SubmissionEvidenceRefs.includes(root))) {
    throw runError("S09 request and submission do not bind the accepted run, revision, and input evidence", "BROKEN_S09_SUPPORT_ROOTS");
  }
  requireEqualNavigationValue(s09RequestInputRoots, selection.input_roots, "S09 request input roots");
  requireEqualNavigationValue(s09RequestSources, status.sources, "S09 request source revision vector");
  requireEqualNavigationValue(selection.input_roots, projectionInputRoots, "S09 input roots");
  requireEqualNavigationValue(decision.input_roots, projectionInputRoots, "S09 decision input roots");
  requireEqualNavigationValue(thread.input_roots, projectionInputRoots, "Thread input roots");
  requireEqualNavigationValue(selection.source_revision_vector, status.sources, "S09 source revision vector");
  requireEqualNavigationValue(decision.source_revision_vector, status.sources, "S09 decision source revision vector");
  requireExactReplayDependencies(status, roots.S09_request!, "S09_request", [
    ...Object.keys(s09RequestInputRoots).sort().map((rootKey) => `root:${rootKey}`),
  ]);
  requireExactReplayDependencies(status, roots.S09_submission!, "S09_submission", [
    ...Object.values(s09RequestInputRoots),
    "root:S09_request",
  ]);
  requireExactReplayDependencies(status, roots.S09_selection!, "S09_selection", [
    ...Object.keys(decision.input_roots).sort().map((rootKey) => `root:${rootKey}`),
    "root:S09_request",
    "root:S09_submission",
  ]);
  requireExactReplayDependencies(status, roots.S09_thread!, "S09_thread", [
    ...Object.keys(thread.input_roots).sort().map((rootKey) => `root:${rootKey}`),
    "root:S09_selection",
  ]);
  requireExactReplayDependencies(status, roots.S09!, "S09", [
    ...Object.keys(selection.input_roots).sort().map((rootKey) => `root:${rootKey}`),
    "root:S09_selection",
    "root:S09_thread",
    "root:S09_request",
    "root:S09_submission",
    "approval-policy:selection:v1",
  ]);

  const s10 = AcceptedNavigationGenerationManifestSchema.parse(
    await loadAcceptedNavigationRoot<unknown>(store, roots.S10!, "ariadne.stage.S10", "S10 navigation manifest"),
  );
  const s10InputRoots = { ...projectionInputRoots, S09: roots.S09 };
  if (s10.accepted_s09_root !== roots.S09 || s10.thread_ref !== roots.S09_thread ||
    s10.thread_digest !== thread.thread_digest || s10.candidate_digest !== thread.evaluated_candidate_digest) {
    throw runError("S10 manifest does not bind the current accepted S09 selection and Thread", "BROKEN_S10_CLOSURE");
  }
  requireEqualNavigationValue(s10.input_roots, s10InputRoots, "S10 input roots");
  requireEqualNavigationValue(s10.source_revision_vector, status.sources, "S10 source revision vector");
  const expectedS10Dependencies = [...new Set([
    ...ACCEPTED_REPLAY_ROOT_KEYS_FOR_S10.map((key) => roots[key]!),
    ...ACCEPTED_REPLAY_SEMANTIC_DEPENDENCY_KEYS.map((key) => roots[key]!),
    "root:S04_acceptance",
    ...s10.asset_manifest_dependencies,
    `renderer:navigation:${s10.renderer_version}`,
    `navigation-output:${s10.artifact_set_root}`,
    `profile:overlay:${computeCanonicalDigest(s10.overlay, "ariadne.navigation.overlay")}`,
  ])].sort();
  const actualS10Dependencies = status.result_dependencies?.[roots.S10!];
  if (!actualS10Dependencies) throw runError("S10 result has no immutable dependency closure", "MISSING_REPLAY_DEPENDENCIES");
  const missingS10Dependencies = expectedS10Dependencies.filter((dependency) => !actualS10Dependencies.includes(dependency));
  if (missingS10Dependencies.length > 0) {
    throw runError(`S10 immutable dependency closure is missing '${missingS10Dependencies[0]}'`, "MISSING_REPLAY_DEPENDENCY");
  }
  requireEqualNavigationValue(actualS10Dependencies, expectedS10Dependencies, "S10 immutable dependencies");

  const acceptedRootDigests = new Set(Object.values(roots));
  for (const [resultRoot, dependencies] of Object.entries(status.result_dependencies ?? {})) {
    if (!acceptedRootDigests.has(resultRoot)) continue;
    for (const dependency of dependencies) {
      if (dependency.startsWith("root:")) {
        const dependencyKey = dependency.slice("root:".length);
        if (!status.stage_roots[dependencyKey] || dependencyKey === "S11" || dependencyKey === "S12") {
          throw runError(`Accepted result '${resultRoot}' has a missing or out-of-closure dependency '${dependency}'`, "MISSING_REPLAY_DEPENDENCY");
        }
        if (status.invalidated_results?.some((result) => result.result_ref === status.stage_roots[dependencyKey])) {
          throw runError(`Accepted result '${resultRoot}' depends on invalidated root '${dependencyKey}'`, "STALE_REPLAY_DEPENDENCY");
        }
      } else if (/^[a-f0-9]{64}$/.test(dependency) && !acceptedRootDigests.has(dependency)) {
        const artifact = await store.getArtifact(dependency);
        if (!artifact) throw runError(`Accepted result '${resultRoot}' depends on missing CAS object '${dependency}'`, "MISSING_REPLAY_DEPENDENCY");
      }
    }
  }

  const finalStatus = await store.loadRunStatus(runId);
  if (!finalStatus || computeCanonicalDigest(finalStatus, "ariadne.composition.replay.status-snapshot") !== initialStatusDigest) {
    throw runError(`Run '${runId}' changed while its accepted closure was being replayed`, "RUN_CHANGED");
  }

  return ReplayManifestSchema.parse({
    schema_version: "1.0.0",
    kind: "ariadne.composition.replay-manifest",
    status: "replayed",
    evidence_reused: true,
    replayed_at: new Date().toISOString(),
    request: {
      supplied_digest: computeCanonicalDigest(request, "ariadne.composition.request"),
      accepted_root: acceptedRequestRoot,
      ...(request.request_id ? { request_id: request.request_id } : {}),
    },
    run: {
      run_id: runId,
      run_revision: status.run_revision,
      status_digest: initialStatusDigest,
    },
    source_revision_vector: status.sources,
    accepted_roots: roots,
    evidence: {
      semantic: ["S01", "S02", "S03", "S04", "S07", "S09"].map((stage) => ({
        stage,
        root: roots[stage]!,
        disposition: "reused" as const,
      })),
      host_executions: [...s06ExecutionReceipts, ...receiptState.executions].map((receipt) => ({
        receipt_id: receipt.receipt_id,
        trial_id: receipt.trial_id,
        plan_digest: receipt.plan_digest,
        host_id: receipt.host_identity.host_id,
        host_identity: receipt.host_identity,
        execution_timestamp: receipt.execution_timestamp,
        run_handle: receipt.run_handle,
        environment_fingerprint: receipt.environment.env_fingerprint,
        environment: receipt.environment,
        evidence_provenance: receipt.evidence_provenance,
        receipt,
        disposition: "reused" as const,
      })),
      qualitative_judgments: [...s06QualitativeReceipts, ...receiptState.qualitative].map((receipt) => ({
        receipt_id: receipt.receipt_id,
        trial_id: receipt.trial_id,
        plan_digest: receipt.plan_digest,
        judge_id: receipt.judge_identity.judge_id,
        judge_identity: receipt.judge_identity,
        receipt,
        disposition: "reused" as const,
      })),
    },
    execution_claims: {
      model_run: "not_performed",
      host_run: "not_performed",
      semantic_judgment: "not_performed",
    },
  });
}

/**
 * Compiles S10 only from artifacts that the current run status accepts. The run lock
 * makes the root snapshot and provenance revision one consistent read.
 */
export async function compileAcceptedNavigationCandidate(
  runId: string,
  store: AnalysisArtifactStore,
  options: {
    overlay: { overlay_id: string; namespace: string; passthrough_membership_digest: string };
    existing_skill_slugs: string[];
  },
): Promise<AcceptedNavigationCandidate> {
  return withRunMutationLock(store, runId, async () => {
    const status = await store.loadRunStatus(runId);
    if (!status) throw runError(`Composition run '${runId}' not found`, "RUN_NOT_FOUND");
    if (status.superseded_by) {
      throw runError(`Composition run '${runId}' is superseded by '${status.superseded_by}'`, "RUN_SUPERSEDED");
    }
    const hostNamespaceDigest = computePassthroughSkillSlugsDigest(options.existing_skill_slugs);
    if (hostNamespaceDigest !== options.overlay.passthrough_membership_digest) {
      throw runError("Host skill namespace inventory does not match the accepted overlay passthrough membership digest", "MISMATCHED_HOST_NAMESPACE");
    }

    const acceptedRoots = Object.fromEntries([
      "S00", "S01", "S02", "S03", "S04", "S05_bundles", "S05_realizations",
      "S06", "S07", "S07_candidates", "S08", "S08_plans", "S08_receipt_batches",
      "S09", "S09_selection", "S09_thread",
    ].map((key) => [key, requireAcceptedRoot(status, key)]));
    const dependencyRoots = Object.fromEntries([
      "S01_request", "S01_accumulated", "S02_request", "S02_accumulated",
      "S03_scope", "S03_request", "S03_accumulated", "S04_request", "S04_plan", "S04_submission", "S04_acceptance",
    ].map((key) => [key, requireAcceptedRoot(status, key)]));
    const requestAndClosureRootDomains: Record<string, string> = {
      S01_request: "ariadne.work.request_set",
      S01_accumulated: "ariadne.ir.source_set",
      S02_request: "ariadne.work.set",
      S02_accumulated: "ariadne.basis.accumulated",
      S03_scope: "ariadne.relations.scope",
      S03_request: "ariadne.work.set",
      S03_accumulated: "ariadne.relations.accumulated",
      S04_request: "ariadne.work.set",
      S04_plan: "ariadne.composition.plan",
      S04_submission: "ariadne.work.submission",
      S04_acceptance: "ariadne.composition.acceptance",
    };
    for (const [rootKey, root] of Object.entries(dependencyRoots)) {
      const domain = requestAndClosureRootDomains[rootKey];
      if (!domain) throw runError(`No accepted-navigation verifier is defined for '${rootKey}'`, "INVALID_DEPENDENCY_ROOT");
      await loadAcceptedNavigationRoot<unknown>(store, root, domain, `${rootKey} dependency`);
    }
    const projectionInputRoots = {
      S00: acceptedRoots.S00,
      S01: acceptedRoots.S01,
      S03: acceptedRoots.S03,
      S04: acceptedRoots.S04,
      S05_bundles: acceptedRoots.S05_bundles,
      S05_realizations: acceptedRoots.S05_realizations,
      S06: acceptedRoots.S06,
      S07: acceptedRoots.S07,
      S08: acceptedRoots.S08,
    };

    const s00 = await loadAcceptedNavigationRoot<{
      sources: SourceRevision[];
      inventories: Record<string, SourceInventory>;
      base_generation: string | "empty";
      source_vector_digest: string;
    }>(store, acceptedRoots.S00, "ariadne.stage.S00", "S00 inventory");
    if (s00.base_generation !== status.base_generation ||
      s00.source_vector_digest !== sourceVectorDigest(status.sources, status.inventories)) {
      throw runError("S00 inventory does not match the current base and source vector", "STALE_S00_ROOT");
    }
    requireEqualNavigationValue(s00.sources, status.sources, "S00 source revisions");
    requireEqualNavigationValue(s00.inventories, status.inventories, "S00 source inventories");

    const sourceIR = await loadAcceptedNavigationRoot<SourceIRSet>(
      store, acceptedRoots.S01, "ariadne.stage.S01", "S01 source IR",
    );
    if (sourceIR.source_vector_digest && sourceIR.source_vector_digest !== s00.source_vector_digest) {
      throw runError("S01 source IR does not match the current S00 source vector", "STALE_S01_ROOT");
    }
    const acceptedBasis = await loadAcceptedNavigationRoot<AcceptedBasis>(
      store, acceptedRoots.S02, "ariadne.basis.accepted", "S02 accepted basis",
    );
    if (acceptedBasis.atom_set_root !== computeCanonicalDigest(sourceIR.atoms, "ariadne.basis.atom_set")) {
      throw runError("S02 accepted basis does not match the accepted S01 atom set", "STALE_S02_ROOT");
    }
    const acceptedCore = await loadAcceptedNavigationRoot<AcceptedSharedCore>(
      store, acceptedRoots.S03, "ariadne.core.accepted", "S03 accepted shared core",
    );
    const relationScope = await loadAcceptedNavigationRoot<RelationScope>(
      store, dependencyRoots.S03_scope, "ariadne.relations.scope", "S03 relation scope",
    );
    const accumulatedRelations = await loadAcceptedNavigationRoot<AccumulatedRelations>(
      store, dependencyRoots.S03_accumulated, "ariadne.relations.accumulated", "S03 accumulated relations",
    );
    const expectedRelationAtomSetRoot = computeCanonicalDigest(
      Object.keys(acceptedBasis.atom_audits).sort(),
      "ariadne.relations.atom_set",
    );
    if ((acceptedCore.base_generation !== undefined && acceptedCore.base_generation !== status.base_generation) ||
      relationScope.base_generation !== status.base_generation ||
      relationScope.atom_set_root !== expectedRelationAtomSetRoot ||
      accumulatedRelations.atom_set_root !== relationScope.atom_set_root ||
      acceptedCore.scope_digest !== dependencyRoots.S03_scope ||
      acceptedCore.atom_set_root !== relationScope.atom_set_root) {
      throw runError("S03 shared core does not bind the current S02 basis and relation-scope closure", "STALE_S03_ROOT");
    }
    const acceptedComposition = await loadAcceptedNavigationRoot<AcceptedComposition>(
      store, acceptedRoots.S04, "ariadne.composition.accepted", "S04 accepted composition",
    );
    const s04Acceptance = CompositionAcceptanceSchema.parse(
      await store.getJson(dependencyRoots.S04_acceptance),
    );
    if (s04Acceptance.composition_root !== acceptedRoots.S04 ||
      s04Acceptance.request_ref !== dependencyRoots.S04_request ||
      s04Acceptance.submission_ref !== dependencyRoots.S04_submission ||
      s04Acceptance.plan_root !== dependencyRoots.S04_plan ||
      acceptedComposition.plan_root !== dependencyRoots.S04_plan ||
      computeCanonicalDigest(acceptedComposition.plan, "ariadne.composition.plan") !== dependencyRoots.S04_plan) {
      throw runError(
        "S04 accepted composition does not bind its current request, submission, and plan roots",
        "STALE_S04_ROOT",
      );
    }
    requireExactReplayDependencies(status, dependencyRoots.S04_acceptance, "S04_acceptance", [
      "root:S04", "root:S04_plan", "root:S04_request", "root:S04_submission",
    ]);
    const s04Request = z.object({
      request: z.object({
        run_id: z.string(),
        run_revision: z.string().min(1),
        request_id: z.string(),
        stage: z.literal("S04"),
        kind: z.literal("composition"),
      }).passthrough(),
    }).passthrough().parse(await store.getJson(dependencyRoots.S04_request));
    const s04Submission = WorkSubmissionSchema.parse(
      await store.getJson(dependencyRoots.S04_submission),
    );
    if (s04Request.request.run_id !== runId || s04Submission.run_id !== runId ||
      s04Submission.request_id !== s04Request.request.request_id || s04Submission.run_revision !== s04Request.request.run_revision ||
      s04Submission.kind !== "composition") {
      throw runError(
        "S04 request, submission, and accepted composition do not bind the same plan transaction",
        "STALE_S04_ROOT",
      );
    }
    assertCompositionPlanMatchesSubmission(acceptedComposition.plan, s04Submission, acceptedCore.core_ref);
    const bundleArtifactSet = await loadAcceptedNavigationRoot<BundleArtifactSet>(
      store, acceptedRoots.S05_bundles, "ariadne.composition.json", "S05 bundle artifact set",
    );
    const realizationArtifactSet = await loadAcceptedNavigationRoot<SourceRealizationArtifactSet>(
      store, acceptedRoots.S05_realizations, "ariadne.composition.json", "S05 realization artifact set",
    );
    if (bundleArtifactSet.stage_input_root !== acceptedRoots.S04 ||
      realizationArtifactSet.stage_input_root !== acceptedRoots.S04 ||
      realizationArtifactSet.bundle_set_root !== acceptedRoots.S05_bundles) {
      throw runError("S05 artifact sets do not bind the current S04 and bundle roots", "STALE_S05_ROOTS");
    }

    const sourceFidelity = await loadAcceptedNavigationRoot<ComparisonResult>(
      store, acceptedRoots.S06, "ariadne.stage.S06", "S06 source-fidelity result",
    );
    const s06Dependencies = status.result_dependencies?.[acceptedRoots.S06] ?? [];
    if (sourceFidelity.track !== "source-fidelity" ||
      !s06Dependencies.includes("root:S05_realizations") ||
      ((sourceFidelity.bundle_navigation_evidence?.length ?? 0) > 0 && !s06Dependencies.includes("root:S05_bundles"))) {
      throw runError("S06 result does not bind the accepted S05 dependency closure", "BROKEN_S06_CLOSURE");
    }

    const candidateSet = await loadAcceptedNavigationRoot<WorkflowCandidateSet>(
      store, acceptedRoots.S07, "ariadne.workflow.candidate-set", "S07 workflow candidate set",
    );
    if (acceptedRoots.S07_candidates !== acceptedRoots.S07 || candidateSet.structural_validation !== "passed") {
      throw runError("S07 candidate aliases do not identify the same structurally accepted set", "BROKEN_S07_ROOT");
    }
    const acceptedS08 = await loadAcceptedNavigationRoot<QualityComparisonSet>(
      store, acceptedRoots.S08, "ariadne.stage.S08", "S08 quality comparison set",
    );
    const planSet = await loadAcceptedNavigationRoot<{ run_id: string; input_roots: Record<string, string> }>(
      store, acceptedRoots.S08_plans, "ariadne.workflow.trial-plan-set", "S08 frozen trial plan set",
    );
    const receiptSet = await loadAcceptedNavigationRoot<{ plan_set_ref: string }>(
      store, acceptedRoots.S08_receipt_batches, "ariadne.workflow.trial-receipt-batches", "S08 receipt set",
    );
    if (acceptedS08.run_id !== runId || planSet.run_id !== runId ||
      acceptedS08.candidate_set_ref !== acceptedRoots.S07 ||
      acceptedS08.source_fidelity_ref !== acceptedRoots.S06 ||
      acceptedS08.plan_set_ref !== acceptedRoots.S08_plans ||
      acceptedS08.receipt_set_ref !== acceptedRoots.S08_receipt_batches ||
      receiptSet.plan_set_ref !== acceptedRoots.S08_plans) {
      throw runError("S08 comparisons do not resolve to the current accepted plans, receipts, S06, and S07 roots", "BROKEN_S08_CLOSURE");
    }

    const acceptedSelection = await loadAcceptedNavigationRoot<AcceptedSelectionAndThread>(
      store, acceptedRoots.S09, "ariadne.stage.S09", "S09 accepted selection",
    );
    const selectionDecision = await loadAcceptedNavigationRoot<Record<string, unknown>>(
      store, acceptedRoots.S09_selection, "ariadne.workflow.selection-decision", "S09 selection decision",
    );
    const thread = await loadAcceptedNavigationRoot<WorkflowThreadV3>(
      store, acceptedRoots.S09_thread, "ariadne.thread.v3", "S09 Thread v3",
    );
    if (acceptedSelection.run_id !== runId || acceptedSelection.thread_ref !== acceptedRoots.S09_thread ||
      acceptedSelection.selection_ref !== acceptedRoots.S09_selection ||
      selectionDecision.candidate_digest !== thread.evaluated_candidate_digest ||
      selectionDecision.comparison_set_ref !== acceptedRoots.S08) {
      throw runError("S09 selection does not bind the accepted Thread and comparison roots", "BROKEN_S09_CLOSURE");
    }
    requireEqualNavigationValue(thread.input_roots, projectionInputRoots, "Thread input roots");
    requireEqualNavigationValue(acceptedSelection.input_roots, projectionInputRoots, "S09 input roots");
    requireEqualNavigationValue(acceptedSelection.source_revision_vector, status.sources, "S09 source revision vector");
    requireEqualNavigationValue(acceptedS08.input_roots, {
      S00: projectionInputRoots.S00,
      S01: projectionInputRoots.S01,
      S03: projectionInputRoots.S03,
      S04: projectionInputRoots.S04,
      S05_bundles: projectionInputRoots.S05_bundles,
      S05_realizations: projectionInputRoots.S05_realizations,
      S06: projectionInputRoots.S06,
      S07: projectionInputRoots.S07,
    }, "S08 input roots");
    requireEqualNavigationValue(planSet.input_roots, acceptedS08.input_roots, "S08 plan-set input roots");
    requireEqualNavigationValue(acceptedS08.source_revision_vector, status.sources, "S08 source revision vector");
    requireEqualNavigationValue(selectionDecision.input_roots, projectionInputRoots, "S09 decision input roots");
    requireEqualNavigationValue(selectionDecision.source_revision_vector, status.sources, "S09 decision source revision vector");
    requireEqualNavigationValue(candidateSet.input_roots, {
      S00: projectionInputRoots.S00,
      S01: projectionInputRoots.S01,
      S03: projectionInputRoots.S03,
      S04: projectionInputRoots.S04,
      S05_bundles: projectionInputRoots.S05_bundles,
      S05_realizations: projectionInputRoots.S05_realizations,
      S06: projectionInputRoots.S06,
    }, "S07 input roots");

    const selectedCandidate = candidateSet.candidates.find((candidate) =>
      navigationValuesEqual(candidate.artifact_ref, acceptedSelection.selected_candidate_ref),
    );
    if (!selectedCandidate ||
      selectedCandidate.candidate_digest !== thread.evaluated_candidate_digest ||
      !navigationValuesEqual(selectedCandidate.proposal, thread.workflow_graph) ||
      !navigationValuesEqual(selectionDecision.selected_candidate_ref, selectedCandidate.artifact_ref)) {
      throw runError("S09 selected Thread does not resolve to the exact accepted S07 candidate artifact", "BROKEN_SELECTED_CANDIDATE");
    }

    const projection = compileAcceptedThreadNavigationProjection({
      accepted_s09_root: acceptedRoots.S09,
      accepted_s00_source_vector_digest: s00.source_vector_digest,
      accepted_selection: acceptedSelection,
      thread,
      source_ir: sourceIR,
      accepted_core: acceptedCore,
      accepted_composition: acceptedComposition,
      bundle_artifact_set: bundleArtifactSet,
      realization_artifact_set: realizationArtifactSet,
      accepted_s06_result: sourceFidelity,
      accepted_s08_result: acceptedS08,
      overlay: options.overlay,
      existing_skill_slugs: options.existing_skill_slugs,
    });

    const resultDependencies = Object.fromEntries([
      acceptedRoots.S00,
      acceptedRoots.S01,
      acceptedRoots.S02,
      acceptedRoots.S03,
      acceptedRoots.S04,
      acceptedRoots.S05_bundles,
      acceptedRoots.S05_realizations,
      acceptedRoots.S06,
      acceptedRoots.S07,
      acceptedRoots.S08,
      acceptedRoots.S09,
      acceptedRoots.S09_thread,
    ].map((root) => [root, [...(status.result_dependencies?.[root] ?? [])].sort()]));
    return {
      ...projection,
      provenance: {
        run_id: status.run_id,
        run_revision: status.run_revision,
        accepted_roots: { ...acceptedRoots },
        dependency_roots: { ...dependencyRoots },
        projection_input_roots: { ...projectionInputRoots, S09: acceptedRoots.S09 },
        result_dependencies: resultDependencies,
      },
    };
  });
}

/** Publishes the exact current renderer output after its caller has persisted and verified the files. */
export async function publishAcceptedNavigationCandidate(
  runId: string,
  expectedRunRevision: string,
  manifestValue: unknown,
  store: AnalysisArtifactStore,
  options: { existing_skill_slugs: string[] },
): Promise<{ stage_root: string; status: RunStatus }> {
  const manifest = AcceptedNavigationGenerationManifestSchema.parse(manifestValue);
  const compiled = await compileAcceptedNavigationCandidate(runId, store, {
    overlay: manifest.overlay, existing_skill_slugs: options.existing_skill_slugs,
  });
  if (compiled.provenance.run_revision !== expectedRunRevision) throw runError("Navigation publication uses a stale run revision", "RUN_CHANGED");
  const expectedFile = compiled.outputs.find((output) => output.path === NAVIGATION_PROJECTION_PATHS.generationManifest);
  if (!expectedFile?.content) throw runError("Current renderer did not produce its manifest", "INVALID_NAVIGATION_RESULT");
  requireEqualNavigationValue(manifest, AcceptedNavigationGenerationManifestSchema.parse(JSON.parse(expectedFile.content)), "Published navigation manifest");
  return withRunMutationLock(store, runId, async () => {
    const status = await getCompositionStatus(runId, store);
    if (status.superseded_by) throw runError(`Run '${runId}' is superseded`, "RUN_SUPERSEDED");
    if (status.run_revision !== expectedRunRevision) throw runError("Run changed while navigation outputs were persisted", "RUN_CHANGED");
    for (const [key, root] of Object.entries({ ...compiled.provenance.accepted_roots, ...compiled.provenance.dependency_roots })) {
      if (requireAcceptedRoot(status, key) !== root) throw runError(`Navigation input '${key}' changed`, "RUN_CHANGED");
    }
    const semanticDependencyRefs = navigationSemanticDependencyRefs(compiled.provenance.dependency_roots);
    const stageRoot = await store.putJson(manifest, "ariadne.stage.S10");
    if (status.stage_roots.S10 === stageRoot) return { stage_root: stageRoot, status };
    replaceStageRoot(status, "S10", stageRoot);
    recordResultDependencies(status, stageRoot, [
      ...Object.values(compiled.provenance.accepted_roots),
      ...semanticDependencyRefs,
      ...manifest.asset_manifest_dependencies,
      `renderer:navigation:${manifest.renderer_version}`,
      `navigation-output:${manifest.artifact_set_root}`,
      `profile:overlay:${computeCanonicalDigest(manifest.overlay, "ariadne.navigation.overlay")}`,
    ]);
    status.run_revision = nextRunRevision(status.run_revision);
    status.stage = "S10";
    status.status = "advanced";
    status.pending_obligations = status.pending_obligations.filter((obligation) =>
      obligation.id !== "ob:s10:navigation-projection",
    );
    status.run_complete = false;
    status.approval_state = "unapproved";
    status.activation_state = "inactive";
    await refreshPersistedRequestRevision(status, store);
    status.updated_at = new Date().toISOString();
    await store.saveRunStatus(status);
    return { stage_root: stageRoot, status };
  });
}

const NAVIGATION_REQUEST_STATE_ROOT_KEYS = [
  "S01_request", "S02_request", "S03_request", "S04_request",
] as const;
const NAVIGATION_TRANSACTION_ROOT_KEYS = ["S04_plan", "S04_submission", "S04_acceptance"] as const;
const NAVIGATION_SEMANTIC_DEPENDENCY_ROOT_KEYS = [
  "S01_accumulated", "S02_accumulated", "S03_scope", "S03_accumulated",
] as const;
const NAVIGATION_DEPENDENCY_ROOT_KEYS = new Set<string>([
  ...NAVIGATION_REQUEST_STATE_ROOT_KEYS,
  ...NAVIGATION_TRANSACTION_ROOT_KEYS,
  ...NAVIGATION_SEMANTIC_DEPENDENCY_ROOT_KEYS,
]);

/** Request and S04 transaction roots prove current lineage; S04 itself binds their semantics. */
export function navigationSemanticDependencyRefs(dependencyRoots: Readonly<Record<string, string>>): string[] {
  const keys = Object.keys(dependencyRoots);
  const unknownKeys = keys.filter((rootKey) => !NAVIGATION_DEPENDENCY_ROOT_KEYS.has(rootKey));
  const missingKeys = [...NAVIGATION_DEPENDENCY_ROOT_KEYS].filter((rootKey) => !(rootKey in dependencyRoots));
  if (unknownKeys.length > 0 || missingKeys.length > 0) {
    throw runError(
      `S10 dependency roots must contain exactly the declared request and semantic roots; unknown: ${unknownKeys.join(", ") || "none"}; missing: ${missingKeys.join(", ") || "none"}`,
      "INVALID_DEPENDENCY_ROOT",
    );
  }
  return [...NAVIGATION_SEMANTIC_DEPENDENCY_ROOT_KEYS.map((rootKey) => dependencyRoots[rootKey]), "root:S04_acceptance"];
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
  const runId = typeof runRef === "string" ? runRef : runRef.run_id;
  const status = await getCompositionStatus(runId, store);
  const isSuperseded = status.superseded_by !== undefined;
  const isComplete = !isSuperseded && status.run_complete && status.approval_state === "approved";

  const resolvedBasisObligationEvidence = new Set([
    "satisfied_by_accepted_verdict",
    "satisfied_by_accepted_basis",
  ]);
  const missingObligations = status.pending_obligations
    .filter((obligation) => !resolvedBasisObligationEvidence.has(obligation.minimum_evidence))
    .map((obligation) => obligation.id);

  return {
    run_id: status.run_id,
    run_complete: isComplete,
    approval_state: isSuperseded ? "unapproved" : status.approval_state,
    activation_state: isSuperseded ? "inactive" : status.activation_state,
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
        satisfied: !isSuperseded && status.activation_state === "active",
        missing_obligations: missingObligations.filter((id) => id.includes(":s11:") || id.includes(":s12:")),
      },
      R10: {
        satisfied: isComplete,
        missing_obligations: missingObligations,
      },
    },
  };
}

async function validateTrialPlanRunBindings(
  status: RunStatus,
  plan: TrialPlan,
  store: AnalysisArtifactStore,
  allowPlanReplacement = false,
): Promise<BundleArtifactSet> {
  const frozenPlan = freezeTrialPlan(plan);
  if (frozenPlan.plan_digest !== plan.plan_digest || frozenPlan.plan_id !== plan.plan_id) {
    throw runError("TrialPlan digest does not match its canonical contents", "INVALID_TRIAL_PLAN");
  }

  const s04Root = status.stage_roots.S04;
  const bundleSetRoot = status.stage_roots.S05_bundles;
  const realizationSetRoot = status.stage_roots.S05_realizations;
  if (!s04Root || !bundleSetRoot || !realizationSetRoot) {
    throw runError("S06 receipts require the current accepted S04 and both S05 roots", "MISSING_S05_ROOTS");
  }

  const bundleArtifactSet = await store.getJson<BundleArtifactSet>(bundleSetRoot);
  if (!bundleArtifactSet || bundleArtifactSet.stage !== "S05" ||
    bundleArtifactSet.stage_input_root !== s04Root ||
    computeCanonicalDigest(bundleArtifactSet, "ariadne.composition.json") !== bundleSetRoot) {
    throw runError("Current S05 bundle root does not resolve to the accepted S04 input", "INVALID_S05_ROOTS");
  }
  const { artifact_set_ref: bundleArtifactSetRef, ...preBundleArtifactSet } = bundleArtifactSet;
  const expectedBundleArtifactSetRef = `artifact-set:bundles:${computeCanonicalDigest(
    preBundleArtifactSet,
    "ariadne.bundle.artifact_set",
    bundleArtifactSet.generator_version,
  )}`;
  if (bundleArtifactSetRef !== expectedBundleArtifactSetRef) {
    throw runError("Current S05 bundle artifact-set reference is not canonical", "INVALID_S05_ROOTS");
  }

  const realizationArtifactSet = await store.getJson<SourceRealizationArtifactSet>(realizationSetRoot);
  if (!realizationArtifactSet || realizationArtifactSet.stage !== "S05" ||
    realizationArtifactSet.stage_input_root !== s04Root ||
    realizationArtifactSet.bundle_set_root !== bundleSetRoot ||
    computeCanonicalDigest(realizationArtifactSet, "ariadne.composition.json") !== realizationSetRoot) {
    throw runError("Current S05 realization root does not bind the accepted S04 and bundle roots", "INVALID_S05_ROOTS");
  }
  const { artifact_set_ref: realizationArtifactSetRef, ...preRealizationArtifactSet } = realizationArtifactSet;
  const realizationDigest = computeCanonicalDigest(
    preRealizationArtifactSet,
    "ariadne.realization.artifact_set",
    realizationArtifactSet.generator_version,
  );
  if (realizationArtifactSetRef !== `artifact-set:realizations:${realizationDigest}` ||
    plan.candidate_artifact_set_ref.kind !== "ArtifactSet" ||
    plan.candidate_artifact_set_ref.id !== realizationArtifactSetRef ||
    plan.candidate_artifact_set_ref.revision !== realizationSetRoot) {
    throw runError("TrialPlan candidate does not identify the current accepted S05 realization set", "S06_PLAN_SUBJECT_MISMATCH");
  }

  const acceptedS06Root = status.stage_roots.S06;
  if (acceptedS06Root && !allowPlanReplacement) {
    if (status.invalidated_results?.some((result) => result.result_ref === acceptedS06Root)) {
      throw runError("Current S06 root is present in invalidation history", "INVALID_S06_ROOT");
    }
    const acceptedComparison = await store.getJson<ComparisonResult>(acceptedS06Root);
    const dependencies = status.result_dependencies?.[acceptedS06Root] ?? [];
    if (!acceptedComparison ||
      computeCanonicalDigest(acceptedComparison, "ariadne.stage.S06") !== acceptedS06Root ||
      acceptedComparison.plan_digest !== plan.plan_digest ||
      acceptedComparison.candidate_ref.kind !== plan.candidate_artifact_set_ref.kind ||
      acceptedComparison.candidate_ref.id !== plan.candidate_artifact_set_ref.id ||
      acceptedComparison.candidate_ref.revision !== plan.candidate_artifact_set_ref.revision ||
      acceptedComparison.baseline_ref.kind !== plan.baseline_artifact_set_ref.kind ||
      acceptedComparison.baseline_ref.id !== plan.baseline_artifact_set_ref.id ||
      acceptedComparison.baseline_ref.revision !== plan.baseline_artifact_set_ref.revision ||
      !dependencies.includes("root:S05_realizations") ||
      (acceptedComparison.bundle_navigation_evidence?.length && !dependencies.includes("root:S05_bundles"))) {
      throw runError("TrialPlan does not match the current accepted S06 result and its S05 dependencies", "S06_PLAN_CONFLICT");
    }
  }

  return bundleArtifactSet;
}

export interface CompositionEvaluationInputs {
  plan: TrialPlan;
  trust_policy: TrustPolicy;
  rubric_digest?: string;
}

async function applyEvaluationInputs(
  status: RunStatus,
  inputs: CompositionEvaluationInputs,
  store: AnalysisArtifactStore,
): Promise<{ inputs_ref: string; changed: boolean }> {
  const planRef = await store.putJson(inputs.plan, "ariadne.trial.plan", inputs.plan.schema_version);
  replaceStageRoot(status, "S06_plan", planRef);
  recordResultDependencies(status, planRef, [
    "root:S05_realizations", `host-config:${inputs.plan.host_config_digest}`,
    ...inputs.plan.tasks.flatMap((task) => [
      `task:${task.task_id}:${task.task_digest}`, `task-fixture:${task.task_id}:${task.fixture_digest}`,
      `task-checker:${task.task_id}:${task.checker_digest}`, `rubric:${task.task_id}:${task.rubric_digest}`,
    ]),
  ]);
  const inputsRef = await store.putJson(inputs, "ariadne.composition.evaluation-inputs");
  const priorRef = status.stage_roots.S06_inputs;
  if (priorRef === inputsRef) return { inputs_ref: inputsRef, changed: false };
  if (!priorRef && status.stage_roots.S06) {
    reopenInvalidatedResults(status, invalidateRootAndDependents(status, "S06", `evaluation-inputs:${inputsRef}`));
  }
  replaceStageRoot(status, "S06_inputs", inputsRef);
  recordResultDependencies(status, inputsRef, [
    "root:S05_realizations", "root:S06_plan", `trial-plan:${planRef}`,
    `trust:${computeCanonicalDigest(inputs.trust_policy, "ariadne.trust.policy")}`,
    ...inputs.plan.tasks.flatMap((task) => [
      `task:${task.task_id}:${task.task_digest}`, `task-fixture:${task.task_id}:${task.fixture_digest}`,
      `task-checker:${task.task_id}:${task.checker_digest}`,
      `rubric:${task.task_id}:${inputs.rubric_digest ?? task.rubric_digest}`,
    ]),
  ]);
  return { inputs_ref: inputsRef, changed: true };
}

/** Pins real validation inputs and retires evidence evaluated under the previous policy. */
export async function updateCompositionEvaluationInputs(
  runId: string,
  inputs: CompositionEvaluationInputs,
  store: AnalysisArtifactStore,
  options: { expected_run_revision: string },
): Promise<RunStatus> {
  return withRunMutationLock(store, runId, async () => {
    const status = await getCompositionStatus(runId, store);
    if (status.superseded_by) throw runError(`Run '${runId}' is superseded`, "RUN_SUPERSEDED");
    if (status.run_revision !== options.expected_run_revision) throw runError("Evaluation update uses a stale run revision", "RUN_CHANGED");
    await validateTrialPlanRunBindings(status, inputs.plan, store, true);
    const normalized: CompositionEvaluationInputs = {
      plan: inputs.plan,
      trust_policy: TrustPolicySchema.parse(inputs.trust_policy),
      ...(inputs.rubric_digest !== undefined ? { rubric_digest: inputs.rubric_digest } : {}),
    };
    if (normalized.rubric_digest !== undefined && !normalized.rubric_digest.trim()) throw new Error("Evaluation rubric digest must not be empty");
    const update = await applyEvaluationInputs(status, normalized, store);
    if (!update.changed) return status;
    status.run_revision = nextRunRevision(status.run_revision);
    status.stage = "S05";
    status.status = "awaiting_judgment";
    status.next_request = {
      request_id: computeCanonicalDigest({ run_id: runId, inputs_ref: update.inputs_ref }, "ariadne.evaluation.request"),
      run_id: runId, run_revision: status.run_revision, stage: "S06", kind: "trial-receipts",
      scope: [...inputs.plan.claim_refs], pending_keys: inputs.plan.tasks.map((task) => task.task_id),
      expected_schema: "HostTrialReceipts", hard_constraints: [...inputs.plan.hard_constraints],
      created_at: new Date().toISOString(),
    };
    status.updated_at = new Date().toISOString();
    await store.saveRunStatus(status);
    return status;
  });
}

/** Changes the actual mandatory approval policy without changing accepted source semantics. */
export async function updateCompositionApprovalPolicy(
  runId: string,
  policyValue: unknown,
  store: AnalysisArtifactStore,
  options: { expected_run_revision: string },
): Promise<RunStatus> {
  const parsed = GenerationApprovalPolicySchema.parse(policyValue);
  const policy = { ...parsed, trusted_hosts: [...new Set(parsed.trusted_hosts)].sort() };
  return withRunMutationLock(store, runId, async () => {
    const status = await getCompositionStatus(runId, store);
    if (status.superseded_by) throw runError(`Run '${runId}' is superseded`, "RUN_SUPERSEDED");
    if (status.run_revision !== options.expected_run_revision) throw runError("Approval policy update uses a stale run revision", "RUN_CHANGED");
    const policyRef = await store.putJson(policy, "ariadne.generation.approval-policy");
    if (status.stage_roots.S11_policy === policyRef) return status;
    replaceStageRoot(status, "S11_policy", policyRef);
    recordResultDependencies(status, policyRef, [`approval-policy:${policy.policy_version}:${policyRef}`]);
    status.run_revision = nextRunRevision(status.run_revision);
    status.run_complete = false;
    status.approval_state = "unapproved";
    status.activation_state = "inactive";
    if (status.stage_roots.S10) status.stage = "S10";
    status.status = "awaiting_judgment";
    await refreshPersistedRequestRevision(status, store);
    status.updated_at = new Date().toISOString();
    await store.saveRunStatus(status);
    return status;
  });
}

export async function submitTrialReceipts(
  runId: string,
  plan: TrialPlan,
  executions: ExecutionReceipt[],
  store: AnalysisArtifactStore,
  options: {
    expected_run_revision: string;
    qualitative?: QualitativeReceipt[];
    trustPolicy?: TrustPolicy;
    rubricDigest?: string;
    bundleNavigationEvidence?: BundleNavigationEvidence[];
  },
): Promise<{
  validationResults: Record<string, ValidationOutcome>;
  qualitativeValidationResults?: Record<string, ValidationOutcome>;
  comparisonResult?: ComparisonResult;
  stageRoot?: string;
  previous_run_revision: string;
  run_revision: string;
}> {
  return withRunMutationLock(store, runId, async () => {
    const status = await store.loadRunStatus(runId);
    if (!status) throw new Error(`Run ${runId} not found`);
    if (status.superseded_by) {
      throw runError(`Composition run '${runId}' is superseded by '${status.superseded_by}'`, "RUN_SUPERSEDED");
    }
    if (options.expected_run_revision !== status.run_revision) {
      throw runError(
        `Run '${runId}' changed from expected ${options.expected_run_revision} to ${status.run_revision}; reload before submitting trial receipts`,
        "RUN_CHANGED",
      );
    }
    const previousRunRevision = status.run_revision;
    const bundleArtifactSetRevision = status.stage_roots.S05_bundles;
    if (!bundleArtifactSetRevision) throw runError("S06 navigation evidence requires the current S05 bundle root", "MISSING_S05_ROOTS");
    const bundleArtifactSet = await validateTrialPlanRunBindings(status, plan, store);
    const configuredInputs = status.stage_roots.S06_inputs
      ? await store.getJson<CompositionEvaluationInputs>(status.stage_roots.S06_inputs)
      : null;
    const effectiveRubricDigest = options.rubricDigest ?? configuredInputs?.rubric_digest;
    const effectiveTrustPolicy = TrustPolicySchema.parse(options.trustPolicy ?? configuredInputs?.trust_policy ?? {});
    const evaluationUpdate = await applyEvaluationInputs(status, {
      plan, trust_policy: effectiveTrustPolicy,
      ...(effectiveRubricDigest !== undefined ? { rubric_digest: effectiveRubricDigest } : {}),
    }, store);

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
      validationResults[exec.trial_id] = await validateExecutionReceipt(req, exec, resolver, effectiveTrustPolicy);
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
          effectiveRubricDigest ?? plan.tasks.find((t) => t.task_id === req.task_id)?.rubric_digest ?? "",
          resolver,
        );
      }
    }

    const allExecsValid = Object.values(validationResults).every((v) => v.valid);
    const allQualValid = Object.values(qualitativeValidationResults).every((v) => v.valid);

    let comparisonResult: ComparisonResult | undefined;
    let stageRoot: string | undefined;

    if (allExecsValid && allQualValid) {
      comparisonResult = {
        ...aggregateTrialResults(plan, executions, options.qualitative),
        evaluation_inputs_ref: evaluationUpdate.inputs_ref,
      };
      if (options.bundleNavigationEvidence?.length) {
        const bundleRefs = options.bundleNavigationEvidence.map((evidence) => evidence.bundle_ref);
        if (new Set(bundleRefs).size !== bundleRefs.length) {
          throw new Error("DUPLICATE_NAVIGATION_EVIDENCE: S06 accepts at most one bundle evidence payload per S05 bundle");
        }
        for (const evidence of options.bundleNavigationEvidence) {
          const bundle = bundleArtifactSet.bundles[evidence.bundle_ref];
          if (!bundle || evidence.artifact_set_ref !== bundleArtifactSet.artifact_set_ref || evidence.content_hash !== bundle.content_hash) {
            throw new Error(`INVALID_NAVIGATION_EVIDENCE: Bundle evidence for '${evidence.bundle_ref}' does not bind the exact accepted S05 bundle bytes`);
          }
          const errors = validateBundleNavigationEvidenceBindings(evidence, {
            source_stage: "S06",
            plan_digest: plan.plan_digest,
            artifact_set_ref: bundleArtifactSet.artifact_set_ref,
            bundle_artifact_set_revision: bundleArtifactSetRevision,
            candidate_ref: plan.candidate_artifact_set_ref,
            plan_claim_refs: plan.claim_refs,
            plan_hard_constraints: plan.hard_constraints,
            plan_qualitative_keys: [],
            cells: comparisonResult.cell_results,
          });
          if (errors.length > 0) throw new Error(`INVALID_NAVIGATION_EVIDENCE: ${errors.join("; ")}`);
        }
        comparisonResult = {
          ...comparisonResult,
          bundle_navigation_evidence: options.bundleNavigationEvidence,
          navigation_plan_scope: {
            plan_digest: plan.plan_digest,
            claim_refs: [...plan.claim_refs],
            hard_constraints: [...plan.hard_constraints],
          },
        };
      }
      stageRoot = await store.putJson(comparisonResult, "ariadne.stage.S06");
      replaceStageRoot(status, "S06", stageRoot);
      const planRef = await store.putJson(plan, "ariadne.trial.plan", plan.schema_version);
      const executionReceiptRefs = await Promise.all(executions.map((receipt) =>
        store.putJson(receipt, "ariadne.execution.receipt", receipt.schema_version),
      ));
      const qualitativeReceiptRefs = await Promise.all((options.qualitative ?? []).map((receipt) =>
        store.putJson(receipt, "ariadne.qualitative.receipt", receipt.schema_version),
      ));
      recordResultDependencies(status, stageRoot, [
        "root:S05_realizations",
        "root:S06_plan",
        "root:S06_inputs",
        ...(options.bundleNavigationEvidence?.length ? ["root:S05_bundles"] : []),
        `trial-plan:${planRef}`,
        `host-config:${plan.host_config_digest}`,
        `trust:${computeCanonicalDigest(effectiveTrustPolicy, "ariadne.trust.policy")}`,
        ...plan.tasks.flatMap((task) => [
          `task:${task.task_id}:${task.task_digest}`,
          `task-fixture:${task.task_id}:${task.fixture_digest}`,
          `task-checker:${task.task_id}:${task.checker_digest}`,
          `rubric:${task.task_id}:${effectiveRubricDigest ?? task.rubric_digest}`,
        ]),
        ...executionReceiptRefs.map((receiptRef) => `execution-receipt:${receiptRef}`),
        ...qualitativeReceiptRefs.map((receiptRef) => `qualitative-receipt:${receiptRef}`),
      ]);
      status.run_revision = nextRunRevision(status.run_revision);
      await refreshPersistedRequestRevision(status, store);
      status.updated_at = new Date().toISOString();
      await store.saveRunStatus(status);
    } else if (evaluationUpdate.changed) {
      status.run_revision = nextRunRevision(status.run_revision);
      status.stage = "S05";
      status.status = "awaiting_judgment";
      await refreshPersistedRequestRevision(status, store);
      status.updated_at = new Date().toISOString();
      await store.saveRunStatus(status);
    }

    return {
      validationResults,
      qualitativeValidationResults,
      comparisonResult,
      stageRoot,
      previous_run_revision: previousRunRevision,
      run_revision: status.run_revision,
    };
  });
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



