import { randomUUID } from "node:crypto";
import { computeCanonicalDigest } from "./canonical-serialization.js";
import { invalidateResultClosure, recordResultDependencies } from "./invalidation.js";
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
  PendingObligation,
  RunStatus,
  SourceInventory,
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



