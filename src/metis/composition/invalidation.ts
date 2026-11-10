import type { ComposeRequest, Digest, InvalidatedResult, PendingObligation, RunStatus, StageId } from "./types.js";
import { computeCanonicalDigest } from "./canonical-serialization.js";

const INPUT_PREFIXES = ["base:", "source:", "source-context:", "source-span:", "atomization:", "source-unit-atomization:", "basis:", "task:", "task-fixture:", "task-checker:", "rubric:", "mode:", "asset:", "compiler:", "profile:", "policy:", "trust:", "approval-policy:", "renderer:", "trial-plan:", "realization-recipe:", "host-config:", "execution-receipt:", "qualitative-receipt:"];

function sourceInputRefs(status: RunStatus): string[] {
  return status.sources.map((source) =>
    `source:${source.framework_id}:${source.commit_sha}:${source.snapshot_digest}`,
  );
}

function inferredDependencies(rootKey: string, status: RunStatus): string[] {
  const root = (key: string): string => `root:${key}`;
  const base = `base:${status.base_generation}`;
  const sources = sourceInputRefs(status);

  if (rootKey === "S00") return [...sources, base];
  if (rootKey === "S01_request") return sources;
  if (rootKey === "S01_accumulated") return [root("S01_request"), ...sources];
  if (rootKey === "S01") return [root("S01_accumulated"), ...sources];
  if (rootKey === "S02_request") return [root("S01"), "rubric:basis-audit:v1"];
  if (rootKey === "S02_accumulated") return [root("S01"), root("S02_request"), "rubric:basis-audit:v1"];
  if (rootKey === "S02") return [root("S01"), root("S02_accumulated"), "rubric:basis-audit:v1"];
  if (rootKey === "S03_scope") return [root("S02"), base, "rubric:relations:v1"];
  if (rootKey === "S03_request" || rootKey === "S03_accumulated") return [root("S03_scope"), "rubric:relations:v1"];
  if (rootKey === "S03") return [root("S03_scope"), root("S03_accumulated"), root("S01"), "rubric:shared-core:v1"];
  if (rootKey === "S04_request" || rootKey === "S04") return [root("S03"), root("S01"), "rubric:composition:v1"];
  if (rootKey === "S05_bundles") return [root("S04"), "compiler:shared-bundles:v1"];
  if (rootKey === "S05_realizations") return [root("S04"), root("S05_bundles"), "compiler:source-realizations:v1", "profile:portable:v1"];
  if (rootKey === "S06") return [root("S05_realizations"), root("S06_plan"), root("S06_inputs"), "rubric:source-fidelity:v1", "trust:source-fidelity:v1"];
  if (rootKey === "S07") return [root("S04"), root("S06"), "rubric:workflow-proposals:v1"];
  if (rootKey === "S08") return [root("S07"), "task:universal-quality:v1", "rubric:universal-quality:v1", "trust:execution:v1"];
  if (rootKey === "S09") return [root("S07"), root("S08"), "approval-policy:selection:v1"];
  if (rootKey === "S10") return [root("S09"), "renderer:navigation:v1"];
  if (rootKey === "S11") return [root("S10"), root("S11_policy"), "approval-policy:generation:v1", "trust:approval:v1"];
  if (rootKey === "S12") return [root("S11"), "approval-policy:activation:v1"];

  const prefix = rootKey.split("_")[0];
  if (prefix === "S00") return [...sources, base];
  if (prefix === "S01") return [root("S01_request"), ...sources];
  if (prefix === "S02") return [root("S01"), root("S02_request"), "rubric:basis-audit:v1"];
  if (prefix === "S03") return [root("S02"), root("S03_scope"), base, "rubric:relations:v1"];
  if (prefix === "S04") return [root("S03"), root("S01"), "rubric:composition:v1"];
  if (prefix === "S05") return [root("S04"), root("S05_bundles"), "compiler:source-realizations:v1", "profile:portable:v1"];
  if (prefix === "S06") return [root("S05_realizations"), "rubric:source-fidelity:v1", "trust:source-fidelity:v1"];
  if (prefix === "S07") return [root("S04"), root("S06"), "rubric:workflow-proposals:v1"];
  if (prefix === "S08") return [root("S07"), "task:universal-quality:v1", "rubric:universal-quality:v1", "trust:execution:v1"];
  if (prefix === "S09") return [root("S07"), root("S08"), "approval-policy:selection:v1"];
  if (prefix === "S10") return [root("S09"), "renderer:navigation:v1"];
  if (prefix === "S11") return [root("S10"), "approval-policy:generation:v1", "trust:approval:v1"];
  if (prefix === "S12") return [root("S11"), "approval-policy:activation:v1"];
  return [];
}

/** Records the immutable direct inputs for a result digest. Existing records are never rebound. */
export function recordResultDependencies(
  status: RunStatus,
  resultRef: Digest,
  inputRefs: readonly string[],
): void {
  if (status.invalidated_results?.some((entry) => entry.result_ref === resultRef)) {
    throw new Error(`Invalidated result '${resultRef}' cannot be reattached to a current run`);
  }
  const next = [...new Set(inputRefs)].sort();
  const existing = status.result_dependencies?.[resultRef];
  if (existing) {
    const recorded = [...new Set(existing)].sort();
    if (recorded.length !== next.length || recorded.some((inputRef, index) => inputRef !== next[index])) {
      throw new Error(`Immutable dependency record for '${resultRef}' cannot be rebound`);
    }
    return;
  }
  status.result_dependencies ??= {};
  status.result_dependencies[resultRef] = next;
}

/** Captures dependencies for newly visible stage roots at the status persistence boundary. */
export function captureStageRootDependencies(status: RunStatus): void {
  for (const [rootKey, resultRef] of Object.entries(status.stage_roots)) {
    if (!status.result_dependencies?.[resultRef]) {
      recordResultDependencies(status, resultRef, inferredDependencies(rootKey, status));
    }
  }
}

export interface InvalidationResult {
  invalidated_results: InvalidatedResult[];
  invalidated_root_keys: string[];
  preserved_root_keys: string[];
}

export function initialEvidenceForObligation(obligation: PendingObligation): string {
  if (obligation.stage === "S02") return "responsibility_non_redundancy_witness";
  if (obligation.stage === "S03") {
    if (obligation.id.includes(":set:") || obligation.scope_key.startsWith("set:")) return "all_cells_and_complete_set_audit";
    if (obligation.id === "ob:s03:complete_scope") return "complete_triangular_matrix";
    return "accepted_relation_verdict";
  }
  const methods: Partial<Record<StageId, string>> = {
    S04: "accepted-composition-plan", S05: "compiled-artifact-closure",
    S06: "source-fidelity-receipt", S07: "whole-graph-workflow-proposal",
    S08: "paired-host-execution-and-qualitative-receipts",
    S09: "justified-default-and-pareto-review", S10: "navigation-conformance",
    S11: "candidate-readiness-gate", S12: "activation-receipt",
  };
  return methods[obligation.stage] ?? "source-span-witnesses";
}

export function reopenInvalidatedResults(status: RunStatus, invalidation: InvalidationResult): void {
  if (invalidation.invalidated_root_keys.length === 0) return;
  const stages = new Set(invalidation.invalidated_root_keys.map((key) => key.slice(0, 3)));
  status.pending_obligations = status.pending_obligations.map((obligation) => stages.has(obligation.stage)
    ? { ...obligation, minimum_evidence: initialEvidenceForObligation(obligation) }
    : obligation);
  status.run_complete = false;
  status.approval_state = "unapproved";
  status.activation_state = "inactive";
  status.next_request = undefined;
  status.accepted_submissions = [];
  status.accepted_submission_results = {};
}

/** Publishes an actual replacement result, retiring only the old result's consumers. */
export function replaceStageRoot(
  status: RunStatus,
  rootKey: string,
  resultRef: Digest,
): InvalidationResult {
  const previous = status.stage_roots[rootKey];
  if (status.invalidated_results?.some((entry) => entry.result_ref === resultRef)) {
    throw new Error(`Invalidated result '${resultRef}' cannot be republished as '${rootKey}'`);
  }
  if (previous === resultRef) {
    return { invalidated_results: [], invalidated_root_keys: [], preserved_root_keys: Object.keys(status.stage_roots).sort() };
  }
  const invalidation = previous
    ? invalidateRootAndDependents(status, rootKey, `replacement:${rootKey}:${resultRef}`)
    : { invalidated_results: [], invalidated_root_keys: [], preserved_root_keys: Object.keys(status.stage_roots).sort() };
  status.stage_roots[rootKey] = resultRef;
  if (previous) {
    reopenInvalidatedResults(status, invalidation);
  }
  return invalidation;
}

/**
 * Removes only current aliases in the transitive dependency closure. Immutable CAS objects,
 * dependency records, and prior invalidation receipts remain available for audit and replay.
 */
export function invalidateResultClosure(
  status: RunStatus,
  changedInputRefs: readonly string[],
  invalidatedAtRevision = status.run_revision,
): InvalidationResult {
  const frontier = new Set(changedInputRefs);
  const invalidatedByDigest = new Map<string, Set<string>>();
  const invalidatedRootKeys = new Set<string>();
  const active = new Map(Object.entries(status.stage_roots));
  const dependencies = new Map<string, Set<string>>();
  for (const [resultRef, inputRefs] of Object.entries(status.result_dependencies ?? {})) {
    dependencies.set(resultRef, new Set(inputRefs));
  }
  for (const [rootKey, resultRef] of active) {
    const directInputs = dependencies.get(resultRef) ?? new Set<string>();
    if (!status.result_dependencies?.[resultRef]) {
      for (const inputRef of inferredDependencies(rootKey, status)) directInputs.add(inputRef);
    }
    dependencies.set(resultRef, directInputs);
  }

  let madeProgress = true;

  while (madeProgress) {
    madeProgress = false;
    for (const [resultRef, directInputs] of dependencies) {
      if (invalidatedByDigest.has(resultRef)) continue;
      const causes = [...directInputs].filter((input) => frontier.has(input));
      if (causes.length === 0) continue;

      const priorCauses = invalidatedByDigest.get(resultRef) ?? new Set<string>();
      causes.forEach((cause) => priorCauses.add(cause));
      invalidatedByDigest.set(resultRef, priorCauses);
      madeProgress = true;

      frontier.add(resultRef);
      for (const [alias, digest] of active) {
        if (digest !== resultRef) continue;
        invalidatedRootKeys.add(alias);
        frontier.add(`root:${alias}`);
      }
    }
  }

  const invalidatedRecords: InvalidatedResult[] = [];
  for (const [resultRef, causes] of invalidatedByDigest) {
    const rootKeys = [...invalidatedRootKeys].filter((key) => active.get(key) === resultRef).sort();
    for (const rootKey of rootKeys) delete status.stage_roots[rootKey];
    const prior = status.invalidated_results?.find((entry) => entry.result_ref === resultRef);
    if (prior) {
      invalidatedRecords.push(prior);
      continue;
    }
    const record: InvalidatedResult = {
      result_ref: resultRef,
      root_keys: rootKeys,
      invalidated_by: [...causes].sort(),
      invalidated_at_revision: invalidatedAtRevision,
    };
    (status.invalidated_results ??= []).push(record);
    invalidatedRecords.push(record);
  }

  return {
    invalidated_results: invalidatedRecords,
    invalidated_root_keys: [...invalidatedRootKeys].sort(),
    preserved_root_keys: Object.keys(status.stage_roots).sort(),
  };
}

/** Invalidates a changed root itself and the exact active results that consume it. */
export function invalidateRootAndDependents(
  status: RunStatus,
  rootKey: string,
  causeRef: string,
  invalidatedAtRevision = status.run_revision,
): InvalidationResult {
  const currentRef = status.stage_roots[rootKey];
  const downstream = invalidateResultClosure(status, [`root:${rootKey}`, ...(currentRef ? [currentRef] : []), causeRef], invalidatedAtRevision);
  if (!currentRef || !status.stage_roots[rootKey]) return downstream;

  const aliases = Object.entries(status.stage_roots)
    .filter(([, resultRef]) => resultRef === currentRef)
    .map(([key]) => key)
    .sort();
  aliases.forEach((alias) => delete status.stage_roots[alias]);
  const prior = status.invalidated_results?.find((entry) => entry.result_ref === currentRef);
  const record: InvalidatedResult = prior ?? {
    result_ref: currentRef,
    root_keys: aliases,
    invalidated_by: [causeRef, `root:${rootKey}`].sort(),
    invalidated_at_revision: invalidatedAtRevision,
  };
  if (!prior) (status.invalidated_results ??= []).push(record);
  return {
    invalidated_results: [...downstream.invalidated_results, ...(prior ? [] : [record])],
    invalidated_root_keys: [...new Set([...downstream.invalidated_root_keys, ...aliases])].sort(),
    preserved_root_keys: Object.keys(status.stage_roots).sort(),
  };
}

/** True for recognized versioned inputs that can be used as invalidation seeds. */
export function isImmutableInputRef(value: string): boolean {
  return INPUT_PREFIXES.some((prefix) => value.startsWith(prefix));
}

const STAGE_ORDER: readonly StageId[] = [
  "S00", "S01", "S02", "S03", "S04", "S05", "S06",
  "S07", "S08", "S09", "S10", "S11", "S12",
];

export interface CompositionInvalidationPlan {
  earliest_invalid_stage: StageId | null;
  causes: string[];
  invalidated_root_keys: string[];
  invalidated_refs: string[];
  reusable_root_keys: string[];
  reusable_refs: string[];
}

function requestDigest(value: unknown, domain: string): string {
  return computeCanonicalDigest(value, domain);
}

function sortedRequestSources(request: ComposeRequest): ComposeRequest["sources"] {
  return [...request.sources].sort((a, b) => a.framework_id.localeCompare(b.framework_id));
}

function earliestRequestChange(previous: ComposeRequest, next: ComposeRequest): {
  stage: StageId | null;
  causes: string[];
} {
  const candidates: StageId[] = [];
  const causes: string[] = [];
  const changed = (key: keyof ComposeRequest, domain: string) =>
    requestDigest(previous[key], domain) !== requestDigest(next[key], domain);

  if (requestDigest(sortedRequestSources(previous), "ariadne.rebase.sources") !==
      requestDigest(sortedRequestSources(next), "ariadne.rebase.sources")) {
    candidates.push("S01");
    causes.push("source_revision_vector_changed");
  }
  if (changed("discovery_policy", "ariadne.rebase.discovery")) {
    candidates.push("S01");
    causes.push("discovery_policy_changed");
  }
  if (changed("hard_invariants", "ariadne.rebase.invariants")) {
    candidates.push("S01");
    causes.push("hard_invariants_changed");
  }
  if ((previous.base_generation || "empty") !== (next.base_generation || "empty")) {
    candidates.push("S03");
    causes.push("base_generation_changed");
  }
  if (changed("task_domain_policy", "ariadne.rebase.task_policy")) {
    candidates.push("S04");
    causes.push("task_domain_policy_changed");
  }
  if (changed("evaluation_policy", "ariadne.rebase.evaluation_policy")) {
    candidates.push("S06");
    causes.push("evaluation_policy_changed");
  }
  if (changed("host_policy", "ariadne.rebase.host_policy")) {
    candidates.push("S06");
    causes.push("host_policy_changed");
  }
  if (previous.compiler_version !== next.compiler_version) {
    candidates.push("S05");
    causes.push("compiler_version_changed");
  }
  if (previous.policy_version !== next.policy_version) {
    candidates.push("S09");
    causes.push("policy_version_changed");
  }

  const stage = candidates.reduce<StageId | null>((earliest, candidate) =>
    earliest === null || STAGE_ORDER.indexOf(candidate) < STAGE_ORDER.indexOf(earliest)
      ? candidate
      : earliest,
  null);
  return { stage, causes };
}

function stageForRoot(rootKey: string): StageId | null {
  const stage = /^(S(?:0[0-9]|1[0-2]))(?:_|$)/.exec(rootKey)?.[1];
  return stage && STAGE_ORDER.includes(stage as StageId) ? stage as StageId : null;
}

function isRequestRoot(rootKey: string): boolean {
  return rootKey.endsWith("_request");
}

/** Compares immutable request semantics and returns the earliest affected stage closure. */
export function planCompositionInvalidation(
  previousRequest: ComposeRequest,
  nextRequest: ComposeRequest,
  previousStatus: RunStatus,
): CompositionInvalidationPlan {
  const { stage, causes } = earliestRequestChange(previousRequest, nextRequest);
  const invalidatedRootKeys: string[] = [];
  const invalidatedRefs: string[] = [];
  const reusableRootKeys: string[] = [];
  const reusableRefs: string[] = [];

  for (const [key, ref] of Object.entries(previousStatus.stage_roots)) {
    const stageForKey = stageForRoot(key);
    const reusable = !isRequestRoot(key) &&
      (stage === null || (stageForKey !== null && STAGE_ORDER.indexOf(stageForKey) < STAGE_ORDER.indexOf(stage)));
    if (reusable) {
      reusableRootKeys.push(key);
      reusableRefs.push(ref);
    } else {
      invalidatedRootKeys.push(key);
      invalidatedRefs.push(ref);
    }
  }

  return {
    earliest_invalid_stage: stage,
    causes,
    invalidated_root_keys: invalidatedRootKeys.sort(),
    invalidated_refs: [...new Set(invalidatedRefs)].sort(),
    reusable_root_keys: reusableRootKeys.sort(),
    reusable_refs: [...new Set(reusableRefs)].sort(),
  };
}

/** Omits caller identity and output location from stable run identity. */
export function compositionRequestSemantics(request: ComposeRequest): unknown {
  const { request_id: _requestId, out_dir: _outDir, ...semantics } = request;
  return {
    ...semantics,
    sources: sortedRequestSources(request),
    base_generation: request.base_generation || "empty",
  };
}
