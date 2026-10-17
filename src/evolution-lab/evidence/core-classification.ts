import { z } from "zod";
import { ComponentDefinitionIdSchema, type ComponentDefinition } from "../metamodel/schema.js";
import type { FrameworkSourceConfig } from "../registry/schema.js";
import type { EvidenceManifest } from "./prepare.js";
import { JudgmentVerdictSchema, type PersistedJudgments } from "./submit.js";

export const CORE_CLASSIFICATION_VERSION = "1.0.0" as const;

export const CoreEquivalenceJudgmentSchema = z.object({
  base_component_id: ComponentDefinitionIdSchema,
  target_component_id: ComponentDefinitionIdSchema,
  evidence_chunk_ids: z.array(z.string().min(1)).min(1),
  rationale: z.string().min(1),
  uncertainty: z.number().min(0).max(1),
  verdict: JudgmentVerdictSchema,
}).strict();

export type CoreEquivalenceJudgment = z.infer<typeof CoreEquivalenceJudgmentSchema>;

export const SourceExtensionJudgmentSchema = z.object({
  component_id: ComponentDefinitionIdSchema,
  framework_id: z.string().min(1),
  evidence_chunk_ids: z.array(z.string().min(1)).min(1),
  rationale: z.string().min(1),
  uncertainty: z.number().min(0).max(1),
  verdict: JudgmentVerdictSchema,
}).strict();

export type SourceExtensionJudgment = z.infer<typeof SourceExtensionJudgmentSchema>;

export const CoreClassificationSubmissionFileSchema = z.object({
  judgments_version: z.literal(CORE_CLASSIFICATION_VERSION),
  base_framework_id: z.string().min(1),
  base_commit_sha: z.string().regex(/^[0-9a-f]{40}$/),
  target_framework_id: z.string().min(1),
  target_commit_sha: z.string().regex(/^[0-9a-f]{40}$/),
  equivalences: z.array(CoreEquivalenceJudgmentSchema).default([]),
  extensions: z.array(SourceExtensionJudgmentSchema).default([]),
}).strict();

export type CoreClassificationSubmissionFile = z.infer<typeof CoreClassificationSubmissionFileSchema>;

export const PersistedCoreClassificationSchema = CoreClassificationSubmissionFileSchema.extend({
  updated_at: z.string().datetime({ offset: true }),
}).strict();

export type PersistedCoreClassification = z.infer<typeof PersistedCoreClassificationSchema>;

export interface CoreComponentEntry {
  core_id: string;
  base_component_id: string;
  target_component_id: string;
  dimension: ComponentDefinition["dimension"];
  rationale: string;
  uncertainty: number;
}

export interface SourceExtensionEntry {
  component_id: string;
  framework_id: string;
  dimension: ComponentDefinition["dimension"];
  rationale: string;
  uncertainty: number;
}

export interface CoreClassificationStatus {
  base_framework_id: string;
  base_commit_sha: string;
  target_framework_id: string;
  target_commit_sha: string;
  complete: boolean;
  successful: boolean;
  base_component_count: number;
  target_component_count: number;
  core_components: CoreComponentEntry[];
  base_extensions: SourceExtensionEntry[];
  target_extensions: SourceExtensionEntry[];
  unresolved_base_component_ids: string[];
  unresolved_target_component_ids: string[];
  uncertain_equivalences: CoreEquivalenceJudgment[];
  negative_equivalences: CoreEquivalenceJudgment[];
  uncertain_extensions: SourceExtensionJudgment[];
  negative_extensions: SourceExtensionJudgment[];
}

export class CoreClassificationSubmissionError extends Error {
  readonly issues: string[];
  constructor(issues: string[]) {
    super(issues.join("; ") || "Invalid core classification submission");
    this.name = "CoreClassificationSubmissionError";
    this.issues = issues;
  }
}

export interface ValidateCoreClassificationInput {
  submission: unknown;
  baseFramework: FrameworkSourceConfig;
  baseCommitSha: string;
  baseManifest: EvidenceManifest;
  baseJudged: PersistedJudgments;
  targetFramework: FrameworkSourceConfig;
  targetCommitSha: string;
  targetManifest: EvidenceManifest;
  targetJudged: PersistedJudgments;
  accumulated?: PersistedCoreClassification;
}

/**
 * Validates external LLM core and extension judgments. The external LLM made
 * every semantic decision (cross-source equivalence, extension classification);
 * the CLI only checks identities, revisions, component and evidence references,
 * and schema. Lexical or structural overlap cannot decide or silently exclude candidates.
 */
export function validateCoreClassification(input: ValidateCoreClassificationInput): CoreClassificationSubmissionFile {
  const parsed = CoreClassificationSubmissionFileSchema.safeParse(input.submission);
  if (!parsed.success) {
    throw new CoreClassificationSubmissionError([
      `Submission schema: ${parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")}`,
    ]);
  }
  const submission = parsed.data;
  const issues: string[] = [];

  if (submission.base_framework_id !== input.baseFramework.framework_id) {
    issues.push(`Submission base targets '${submission.base_framework_id}' but command selected '${input.baseFramework.framework_id}'`);
  }
  if (submission.base_commit_sha !== input.baseCommitSha) {
    issues.push(`Submission base revision '${submission.base_commit_sha}' but command selected '${input.baseCommitSha}'`);
  }
  if (submission.target_framework_id !== input.targetFramework.framework_id) {
    issues.push(`Submission target targets '${submission.target_framework_id}' but command selected '${input.targetFramework.framework_id}'`);
  }
  if (submission.target_commit_sha !== input.targetCommitSha) {
    issues.push(`Submission target revision '${submission.target_commit_sha}' but command selected '${input.targetCommitSha}'`);
  }

  const baseComponents = new Map(input.baseJudged.components.map((entry) => [entry.component.id, entry.component]));
  const targetComponents = new Map(input.targetJudged.components.map((entry) => [entry.component.id, entry.component]));
  const baseChunks = new Set(input.baseManifest.chunk_ids);
  const targetChunks = new Set(input.targetManifest.chunk_ids);

  const seenEquivalences = new Set<string>();
  for (const eq of submission.equivalences) {
    const pairKey = `${eq.base_component_id}<=>${eq.target_component_id}`;
    if (seenEquivalences.has(pairKey)) {
      issues.push(`Duplicate equivalence judgment for '${pairKey}'`);
    }
    seenEquivalences.add(pairKey);

    const baseCmp = baseComponents.get(eq.base_component_id);
    if (!baseCmp) {
      issues.push(`Equivalence references unknown base component '${eq.base_component_id}'`);
    }
    const targetCmp = targetComponents.get(eq.target_component_id);
    if (!targetCmp) {
      issues.push(`Equivalence references unknown target component '${eq.target_component_id}'`);
    }
    if (baseCmp && targetCmp && baseCmp.dimension !== targetCmp.dimension) {
      issues.push(
        `Equivalence links mismatched dimensions: base '${eq.base_component_id}' (${baseCmp.dimension}) vs target '${eq.target_component_id}' (${targetCmp.dimension})`,
      );
    }
    for (const chunkId of eq.evidence_chunk_ids) {
      if (!baseChunks.has(chunkId) && !targetChunks.has(chunkId)) {
        issues.push(`Equivalence for '${pairKey}' references unknown evidence chunk '${chunkId}'`);
      }
    }
  }

  const seenExtensions = new Set<string>();
  for (const ext of submission.extensions) {
    if (seenExtensions.has(ext.component_id)) {
      issues.push(`Duplicate extension judgment for '${ext.component_id}'`);
    }
    seenExtensions.add(ext.component_id);

    if (ext.framework_id === input.baseFramework.framework_id) {
      if (!baseComponents.has(ext.component_id)) {
        issues.push(`Extension references unknown base component '${ext.component_id}'`);
      }
      for (const chunkId of ext.evidence_chunk_ids) {
        if (!baseChunks.has(chunkId)) {
          issues.push(`Base extension '${ext.component_id}' references unknown base chunk '${chunkId}'`);
        }
      }
    } else if (ext.framework_id === input.targetFramework.framework_id) {
      if (!targetComponents.has(ext.component_id)) {
        issues.push(`Extension references unknown target component '${ext.component_id}'`);
      }
      for (const chunkId of ext.evidence_chunk_ids) {
        if (!targetChunks.has(chunkId)) {
          issues.push(`Target extension '${ext.component_id}' references unknown target chunk '${chunkId}'`);
        }
      }
    } else {
      issues.push(`Extension '${ext.component_id}' references unknown framework '${ext.framework_id}'`);
    }
  }

  if (issues.length > 0) throw new CoreClassificationSubmissionError(issues);
  return submission;
}

export interface MergeCoreClassificationInput {
  submission: CoreClassificationSubmissionFile;
  accumulated?: PersistedCoreClassification;
  baseFrameworkId: string;
  baseCommitSha: string;
  targetFrameworkId: string;
  targetCommitSha: string;
  updatedAt?: string;
}

/** Merges an accepted core classification submission into accumulated judgments. Resumable. */
export function mergeCoreClassification(input: MergeCoreClassificationInput): PersistedCoreClassification {
  const equivalences = new Map<string, CoreEquivalenceJudgment>();
  for (const eq of input.accumulated?.equivalences ?? []) {
    equivalences.set(`${eq.base_component_id}<=>${eq.target_component_id}`, eq);
  }
  for (const eq of input.submission.equivalences) {
    equivalences.set(`${eq.base_component_id}<=>${eq.target_component_id}`, eq);
  }

  const extensions = new Map<string, SourceExtensionJudgment>();
  for (const ext of input.accumulated?.extensions ?? []) {
    extensions.set(ext.component_id, ext);
  }
  for (const ext of input.submission.extensions) {
    extensions.set(ext.component_id, ext);
  }

  return PersistedCoreClassificationSchema.parse({
    judgments_version: CORE_CLASSIFICATION_VERSION,
    base_framework_id: input.baseFrameworkId,
    base_commit_sha: input.baseCommitSha,
    target_framework_id: input.targetFrameworkId,
    target_commit_sha: input.targetCommitSha,
    equivalences: [...equivalences.values()],
    extensions: [...extensions.values()],
    updated_at: input.updatedAt ?? new Date().toISOString(),
  });
}

export interface DescribeCoreClassificationStatusInput {
  baseJudged: PersistedJudgments;
  targetJudged: PersistedJudgments;
  classification?: PersistedCoreClassification;
}

/**
 * Derives Semantic Core and Extension status from both judged component sets
 * and accumulated core classification judgments. Only confident equivalents
 * enter the Semantic Core; classified non-core components remain attributed
 * to their source in the shared Extension pool.
 */
export function describeCoreClassificationStatus(input: DescribeCoreClassificationStatusInput): CoreClassificationStatus {
  const baseComponents = new Map(input.baseJudged.components.map((entry) => [entry.component.id, entry.component]));
  const targetComponents = new Map(input.targetJudged.components.map((entry) => [entry.component.id, entry.component]));

  const baseInCore = new Set<string>();
  const targetInCore = new Set<string>();
  const coreComponents: CoreComponentEntry[] = [];
  const uncertainEquivalences: CoreEquivalenceJudgment[] = [];
  const negativeEquivalences: CoreEquivalenceJudgment[] = [];

  for (const eq of input.classification?.equivalences ?? []) {
    if (eq.verdict === "confident") {
      baseInCore.add(eq.base_component_id);
      targetInCore.add(eq.target_component_id);
      const baseCmp = baseComponents.get(eq.base_component_id);
      const dimension = baseCmp?.dimension ?? "Operations";
      coreComponents.push({
        core_id: `core:${eq.base_component_id.replace(/^cmp:/, "")}--${eq.target_component_id.replace(/^cmp:/, "")}`,
        base_component_id: eq.base_component_id,
        target_component_id: eq.target_component_id,
        dimension,
        rationale: eq.rationale,
        uncertainty: eq.uncertainty,
      });
    } else if (eq.verdict === "uncertain") {
      uncertainEquivalences.push(eq);
    } else {
      negativeEquivalences.push(eq);
    }
  }

  const baseExtensions: SourceExtensionEntry[] = [];
  const targetExtensions: SourceExtensionEntry[] = [];
  const uncertainExtensions: SourceExtensionJudgment[] = [];
  const negativeExtensions: SourceExtensionJudgment[] = [];
  const classifiedExtensions = new Set<string>();

  for (const ext of input.classification?.extensions ?? []) {
    if (ext.verdict === "confident") {
      classifiedExtensions.add(ext.component_id);
      if (baseComponents.has(ext.component_id)) {
        const cmp = baseComponents.get(ext.component_id)!;
        baseExtensions.push({
          component_id: ext.component_id,
          framework_id: ext.framework_id,
          dimension: cmp.dimension,
          rationale: ext.rationale,
          uncertainty: ext.uncertainty,
        });
      } else if (targetComponents.has(ext.component_id)) {
        const cmp = targetComponents.get(ext.component_id)!;
        targetExtensions.push({
          component_id: ext.component_id,
          framework_id: ext.framework_id,
          dimension: cmp.dimension,
          rationale: ext.rationale,
          uncertainty: ext.uncertainty,
        });
      }
    } else if (ext.verdict === "uncertain") {
      uncertainExtensions.push(ext);
    } else {
      negativeExtensions.push(ext);
    }
  }

  const unresolvedBase = [...baseComponents.keys()].filter(
    (id) => !baseInCore.has(id) && !classifiedExtensions.has(id),
  ).sort();
  const unresolvedTarget = [...targetComponents.keys()].filter(
    (id) => !targetInCore.has(id) && !classifiedExtensions.has(id),
  ).sort();

  const complete =
    baseComponents.size > 0 &&
    targetComponents.size > 0 &&
    unresolvedBase.length === 0 &&
    unresolvedTarget.length === 0 &&
    uncertainEquivalences.length === 0 &&
    uncertainExtensions.length === 0;

  return {
    base_framework_id: input.baseJudged.framework_id,
    base_commit_sha: input.baseJudged.commit_sha,
    target_framework_id: input.targetJudged.framework_id,
    target_commit_sha: input.targetJudged.commit_sha,
    complete,
    successful: complete,
    base_component_count: baseComponents.size,
    target_component_count: targetComponents.size,
    core_components: coreComponents.sort((a, b) => a.core_id.localeCompare(b.core_id)),
    base_extensions: baseExtensions.sort((a, b) => a.component_id.localeCompare(b.component_id)),
    target_extensions: targetExtensions.sort((a, b) => a.component_id.localeCompare(b.component_id)),
    unresolved_base_component_ids: unresolvedBase,
    unresolved_target_component_ids: unresolvedTarget,
    uncertain_equivalences: uncertainEquivalences,
    negative_equivalences: negativeEquivalences,
    uncertain_extensions: uncertainExtensions,
    negative_extensions: negativeExtensions,
  };
}
