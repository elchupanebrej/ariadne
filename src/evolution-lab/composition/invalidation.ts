import type { Digest, InvalidatedResult, RunStatus } from "./types.js";

const INPUT_PREFIXES = ["base:", "source:", "source-context:", "source-span:", "atomization:", "basis:", "task:", "task-fixture:", "task-checker:", "rubric:", "mode:", "asset:", "compiler:", "profile:", "policy:", "trust:", "approval-policy:", "renderer:", "trial-plan:", "realization-recipe:", "host-config:", "execution-receipt:", "qualitative-receipt:"];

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
  if (rootKey === "S06") return [root("S05_realizations"), "rubric:source-fidelity:v1", "trust:source-fidelity:v1"];
  if (rootKey === "S07") return [root("S04"), root("S06"), "rubric:workflow-proposals:v1"];
  if (rootKey === "S08") return [root("S07"), "task:universal-quality:v1", "rubric:universal-quality:v1", "trust:execution:v1"];
  if (rootKey === "S09") return [root("S07"), root("S08"), "approval-policy:selection:v1"];
  if (rootKey === "S10") return [root("S09"), "renderer:navigation:v1"];
  if (rootKey === "S11") return [root("S10"), "approval-policy:generation:v1", "trust:approval:v1"];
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
  status.result_dependencies ??= {};
  status.result_dependencies[resultRef] = [...new Set([
    ...(status.result_dependencies[resultRef] ?? []),
    ...inputRefs,
  ])].sort();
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
  const downstream = invalidateResultClosure(status, [`root:${rootKey}`, causeRef], invalidatedAtRevision);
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
