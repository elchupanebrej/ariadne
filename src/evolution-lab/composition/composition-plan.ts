import { computeCanonicalDigest } from "./canonical-serialization.js";
import { recordResultDependencies, replaceStageRoot } from "./invalidation.js";
import type {
  AcceptedComposition,
  CompositionAcceptance,
  AcceptedSharedCore,
  AnalysisArtifactStore,
  BundleDefinition,
  CompositionPlan,
  ModeDefinition,
  PredicateNode,
  RunStatus,
  SourceIRSet,
  SourceRealizationRecipe,
  SubmitResult,
  WorkRequest,
  WorkRequestSet,
  WorkSubmission,
} from "./types.js";

export class CompositionPlanError extends Error {
  constructor(
    message: string,
    public code: string,
  ) {
    super(message);
    this.name = "CompositionPlanError";
  }
}

const ALLOWED_PREDICATE_KINDS = new Set([
  "constant",
  "field_exists",
  "equals",
  "in",
  "and",
  "or",
  "not",
]);

const ALLOWED_DEPENDENCY_KINDS = new Set([
  "setup",
  "policy",
  "subskill",
  "verification",
]);

export function validatePredicateAST(node: any): void {
  if (!node || typeof node !== "object" || !ALLOWED_PREDICATE_KINDS.has(node.kind)) {
    throw new CompositionPlanError(
      `Invalid or unsupported predicate node: ${node?.kind || "unknown"}. Only constant, field_exists, equals, in, and, or, not are allowed.`,
      "INVALID_PREDICATE",
    );
  }

  if (node.kind === "constant") {
    if (typeof node.value !== "boolean") {
      throw new CompositionPlanError("Constant predicate node requires boolean value", "INVALID_PREDICATE");
    }
  } else if (node.kind === "field_exists") {
    if (typeof node.field !== "string" || !node.field) {
      throw new CompositionPlanError("field_exists predicate node requires string field", "INVALID_PREDICATE");
    }
  } else if (node.kind === "equals") {
    if (typeof node.field !== "string" || node.value === undefined) {
      throw new CompositionPlanError("equals predicate node requires field and value", "INVALID_PREDICATE");
    }
  } else if (node.kind === "in") {
    if (typeof node.field !== "string" || !Array.isArray(node.values)) {
      throw new CompositionPlanError("in predicate node requires field and array of values", "INVALID_PREDICATE");
    }
  } else if (node.kind === "and" || node.kind === "or") {
    if (!Array.isArray(node.children) || node.children.length === 0) {
      throw new CompositionPlanError(`${node.kind} predicate node requires non-empty children`, "INVALID_PREDICATE");
    }
    for (const child of node.children) {
      validatePredicateAST(child);
    }
  } else if (node.kind === "not") {
    if (!node.child) {
      throw new CompositionPlanError("not predicate node requires child node", "INVALID_PREDICATE");
    }
    validatePredicateAST(node.child);
  }
}

export function evaluatePredicate(
  node: PredicateNode,
  context: Record<string, unknown>,
): boolean | "unknown" {
  switch (node.kind) {
    case "constant":
      return node.value;
    case "field_exists":
      return node.field in context;
    case "equals": {
      if (!(node.field in context)) return "unknown";
      return context[node.field] === node.value;
    }
    case "in": {
      if (!(node.field in context)) return "unknown";
      return node.values.includes(context[node.field]);
    }
    case "and": {
      let hasUnknown = false;
      for (const child of node.children) {
        const res = evaluatePredicate(child, context);
        if (res === false) return false;
        if (res === "unknown") hasUnknown = true;
      }
      return hasUnknown ? "unknown" : true;
    }
    case "or": {
      let hasUnknown = false;
      for (const child of node.children) {
        const res = evaluatePredicate(child, context);
        if (res === true) return true;
        if (res === "unknown") hasUnknown = true;
      }
      return hasUnknown ? "unknown" : false;
    }
    case "not": {
      const res = evaluatePredicate(node.child, context);
      if (res === "unknown") return "unknown";
      return !res;
    }
    default:
      throw new CompositionPlanError("Unsupported predicate node kind", "INVALID_PREDICATE");
  }
}

export function checkAcyclicDependencies(bundles: Record<string, BundleDefinition>): void {
  const visited = new Set<string>();
  const inStack = new Set<string>();

  function dfs(bundleRef: string): void {
    if (inStack.has(bundleRef)) {
      throw new CompositionPlanError(
        `Cycle detected in bundle dependencies involving '${bundleRef}'`,
        "DEPENDENCY_CYCLE",
      );
    }
    if (visited.has(bundleRef)) return;

    visited.add(bundleRef);
    inStack.add(bundleRef);

    const b = bundles[bundleRef];
    if (b && b.dependencies) {
      for (const dep of b.dependencies) {
        if (!ALLOWED_DEPENDENCY_KINDS.has(dep.kind)) {
          throw new CompositionPlanError(
            `Invalid dependency kind '${dep.kind}' in bundle '${bundleRef}'`,
            "INVALID_DEPENDENCY",
          );
        }
        dfs(dep.target_bundle_ref);
      }
    }

    inStack.delete(bundleRef);
  }

  for (const bRef of Object.keys(bundles)) {
    dfs(bRef);
  }
}

export async function prepareCompositionPlanRequest(
  runStatus: RunStatus,
  store: AnalysisArtifactStore,
): Promise<WorkRequestSet> {
  const s03Root = runStatus.stage_roots.S03;
  if (!s03Root) {
    throw new CompositionPlanError(
      "Stage S03 (AcceptedSharedCore) must be completed before preparing S04 CompositionPlan",
      "INVALID_REQUEST",
    );
  }

  const acceptedCore = (await store.getJson(s03Root)) as AcceptedSharedCore | null;
  if (!acceptedCore) {
    throw new CompositionPlanError(`Unable to load AcceptedSharedCore from root: ${s03Root}`, "INVALID_REQUEST");
  }

  const s01Root = runStatus.stage_roots.S01;
  const sourceIRSet = s01Root ? ((await store.getJson(s01Root)) as SourceIRSet | null) : null;
  const allSkills = Object.keys(sourceIRSet?.skills || {});
  const allClasses = Object.keys(acceptedCore.classes || {});

  const scope = [...allClasses, ...allSkills];
  const now = new Date().toISOString();

  const request: WorkRequest = {
    request_id: computeCanonicalDigest(
      {
        run_id: runStatus.run_id,
        stage: "S04",
        kind: "composition",
        core_root: s03Root,
      },
      "ariadne.work.request",
    ),
    run_id: runStatus.run_id,
    run_revision: runStatus.run_revision || "rev-001",
    stage: "S04",
    kind: "composition",
    scope,
    pending_keys: scope,
    expected_schema: "CompositionPlan",
    hard_constraints: [
      "Accept canonical bodies and bundle specs without heuristic arbitration",
      "Single responsibility bundle boundaries with acyclic dependencies",
      "Complete mode bodies and typed parameters (no mode-label list alone)",
      "Predicate AST restricted to constant, field_exists, equals, in, and, or, not (unknown cannot waive gates)",
      "Full source realization recipe for every source skill with covered obligations",
      "Accepted rationale for each practice disposition (no priority or keyword heuristics)",
    ],
    created_at: now,
  };

  const evidenceChunks: Record<string, unknown> = {
    classes: acceptedCore.classes,
    atom_dispositions: acceptedCore.atom_dispositions,
    quarantined_atoms: acceptedCore.quarantined_atoms,
    source_only_atoms: acceptedCore.source_only_atoms,
  };

  const workSet: WorkRequestSet = {
    request,
    evidence_chunks: evidenceChunks,
  };

  const setDigest = await store.putJson(workSet, "ariadne.work.set");
  runStatus.stage_roots.S04_request = setDigest;
  recordResultDependencies(runStatus, setDigest, [
    s03Root,
    ...(s01Root ? [s01Root] : []),
    "rubric:composition:v1",
  ]);
  runStatus.next_request = request;

  await store.saveRunStatus(runStatus);

  return workSet;
}

export async function showCompositionPlanRequest(
  requestId: string,
  store: AnalysisArtifactStore,
  page = 1,
  pageSize = 20,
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
    throw new CompositionPlanError(`Work request '${requestId}' not found`, "INVALID_REQUEST");
  }

  const totalItems = foundRequest.scope.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const currentPage = Math.max(1, Math.min(page, totalPages));

  const startIdx = (currentPage - 1) * pageSize;
  const endIdx = Math.min(startIdx + pageSize, totalItems);
  const items = foundRequest.scope.slice(startIdx, endIdx).map((k) => ({ key: k }));

  return {
    request: foundRequest,
    page: currentPage,
    page_size: pageSize,
    total_pages: totalPages,
    total_items: totalItems,
    items,
  };
}

export async function submitCompositionPlan(
  runStatus: RunStatus,
  submission: WorkSubmission,
  store: AnalysisArtifactStore,
): Promise<SubmitResult> {
  if (submission.kind !== "composition") {
    throw new CompositionPlanError(`Expected kind 'composition', got '${submission.kind}'`, "INVALID_REQUEST");
  }

  const s03Root = runStatus.stage_roots.S03;
  if (!s03Root) {
    throw new CompositionPlanError(
      "Stage S03 (AcceptedSharedCore) must be completed before submitting CompositionPlan",
      "INVALID_REQUEST",
    );
  }

  const acceptedCore = (await store.getJson(s03Root)) as AcceptedSharedCore | null;
  if (!acceptedCore) {
    throw new CompositionPlanError("Unable to load AcceptedSharedCore from CAS", "INVALID_REQUEST");
  }

  const requestRoot = runStatus.stage_roots.S04_request;
  if (!requestRoot) {
    throw new CompositionPlanError("Current S04 request root is unavailable", "INVALID_REQUEST");
  }

  const s01Root = runStatus.stage_roots.S01;
  const sourceIRSet = s01Root ? ((await store.getJson(s01Root)) as SourceIRSet | null) : null;
  if (!sourceIRSet) {
    throw new CompositionPlanError("Unable to load SourceIRSet from CAS", "INVALID_REQUEST");
  }

  const planPayload = (submission.verdicts?.plan as CompositionPlan) || (submission.verdicts as any);
  if (!planPayload) {
    throw new CompositionPlanError("Missing CompositionPlan payload in submission", "INVALID_REQUEST");
  }

  const bundles = planPayload.bundle_specs || {};
  const modes = planPayload.modes || {};
  const realizations = planPayload.source_realizations || {};
  const practices = planPayload.practice_dispositions || {};

  // 1. Validate bundle specs
  for (const [bRef, bDef] of Object.entries(bundles)) {
    if (!bDef.single_responsibility_claim || bDef.single_responsibility_claim.trim().length < 15) {
      throw new CompositionPlanError(
        `Bundle '${bRef}' requires meaningful single-responsibility claim`,
        "INVALID_BUNDLE",
      );
    }
    if (!bDef.entry_operation || bDef.entry_operation.trim().length === 0) {
      throw new CompositionPlanError(`Bundle '${bRef}' requires entry_operation`, "INVALID_BUNDLE");
    }
  }

  // Check acyclicity of bundle dependencies
  checkAcyclicDependencies(bundles);

  // 2. Validate modes
  for (const [mRef, mDef] of Object.entries(modes)) {
    if (!mDef.mode_name) {
      throw new CompositionPlanError(`Mode '${mRef}' missing mode_name`, "INVALID_MODE");
    }
    if (!mDef.body || mDef.body.trim().length < 20) {
      throw new CompositionPlanError(
        `Invalid mode definition '${mRef}': complete mode body required, mode label list alone is rejected`,
        "INVALID_MODE",
      );
    }
    if (!mDef.predicate) {
      throw new CompositionPlanError(`Mode '${mRef}' requires predicate AST`, "INVALID_PREDICATE");
    }
    validatePredicateAST(mDef.predicate);
  }

  // 3. Validate source realizations for every source skill
  const allSkills = Object.keys(sourceIRSet.skills);
  for (const skillId of allSkills) {
    const real = realizations[skillId];
    if (!real) {
      throw new CompositionPlanError(
        `Missing source realization recipe for skill '${skillId}'`,
        "MISSING_REALIZATION",
      );
    }

    // Verify covered obligations
    const skillObj = sourceIRSet.skills[skillId];
    const coveredSet = new Set(real.covered_obligations || []);
    for (const ob of skillObj.obligations) {
      if (ob.strength === "mandatory" && !coveredSet.has(ob.ref)) {
        throw new CompositionPlanError(
          `Unmapped mandatory source obligation '${ob.ref}' in skill '${skillId}' blocks realization acceptance`,
          "UNSUPPORTED_OBLIGATION",
        );
      }
    }
  }

  // 4. Validate practice dispositions
  for (const [pKey, pDisp] of Object.entries(practices)) {
    if (!pDisp.rationale || pDisp.rationale.trim().length < 15) {
      throw new CompositionPlanError(
        `Practice disposition '${pKey}' requires accepted rationale without heuristic priority`,
        "INVALID_RATIONALE",
      );
    }
  }

  const now = new Date().toISOString();
  const submissionDigest = computeCanonicalDigest(submission, "ariadne.work.submission");

  const compositionPlan: CompositionPlan = {
    plan_ref: `plan:${runStatus.run_id}:${Date.now()}`,
    core_ref: acceptedCore.core_ref,
    bundle_specs: bundles,
    modes,
    source_realizations: realizations,
    practice_dispositions: practices,
    capability_contracts: planPayload.capability_contracts || {},
    created_at: now,
  };

  const planDigest = await store.putJson(compositionPlan, "ariadne.composition.plan");
  const submissionRef = await store.putJson(submission, "ariadne.work.submission");
  const acceptedComposition: AcceptedComposition = {
    composition_ref: `comp:${runStatus.run_id}:${Date.now()}`,
    plan_root: planDigest,
    plan: compositionPlan,
    created_at: now,
  };

  const compDigest = await store.putJson(acceptedComposition, "ariadne.composition.accepted");
  const acceptance: CompositionAcceptance = {
    schema_version: "1.0.0",
    composition_root: compDigest,
    plan_root: planDigest,
    request_ref: requestRoot,
    submission_ref: submissionRef,
  };
  const acceptanceDigest = await store.putJson(acceptance, "ariadne.composition.acceptance");
  replaceStageRoot(runStatus, "S04", compDigest);
  runStatus.stage_roots.S04_plan = planDigest;
  runStatus.stage_roots.S04_submission = submissionRef;
  replaceStageRoot(runStatus, "S04_acceptance", acceptanceDigest);
  recordResultDependencies(runStatus, compDigest, [
    "root:S04_request",
    "root:S03",
    "root:S01",
    "root:S04_plan",
    "root:S04_submission",
    "rubric:composition:v1",
  ]);
  recordResultDependencies(runStatus, planDigest, [
    "root:S04_request",
    "root:S03",
    "root:S01",
    "rubric:composition:v1",
  ]);
  recordResultDependencies(runStatus, submissionRef, ["root:S04_request"]);
  recordResultDependencies(runStatus, acceptanceDigest, [
    "root:S04", "root:S04_plan", "root:S04_request", "root:S04_submission",
  ]);
  runStatus.stage = "S04";
  runStatus.status = "advanced";

  // Prepare next request for S05 Compilation
  const s05Request: WorkRequest = {
    request_id: computeCanonicalDigest(
      {
        run_id: runStatus.run_id,
        stage: "S05",
        kind: "compilation",
        composition_root: compDigest,
      },
      "ariadne.work.request",
    ),
    run_id: runStatus.run_id,
    run_revision: `rev-${Date.now()}`,
    stage: "S05",
    kind: "compilation",
    scope: Object.keys(bundles),
    pending_keys: Object.keys(bundles),
    expected_schema: "BundleAndRealizationArtifactSet",
    hard_constraints: [
      "Pure deterministic compilation",
      "All 53 source skill versions represented",
      "Hermetic dependency and asset closures",
    ],
    created_at: now,
  };

  runStatus.next_request = s05Request;
  await store.saveRunStatus(runStatus);

  return {
    accepted_submission_ref: submissionDigest,
    resolved_keys: Object.keys(realizations),
    pending_keys: [],
    conflicts: [],
    invalidated_refs: [],
    next_requests: [s05Request],
    stage_status: "advanced",
  };
}
