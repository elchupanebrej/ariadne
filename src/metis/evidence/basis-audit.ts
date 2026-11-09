import { z } from "zod";
import { ComponentDefinitionIdSchema } from "../metamodel/schema.js";
import type { FrameworkSourceConfig } from "../registry/schema.js";
import type { EvidenceManifest } from "./prepare.js";
import { JudgmentVerdictSchema, type PersistedJudgments } from "./submit.js";

export const BASIS_AUDIT_VERSION = "1.0.0" as const;

/**
 * One external-LLM distinctness assessment: whether the referenced Canonical
 * Component contributes meaning not represented by the other components.
 * A `confident` verdict asserts distinctness, `negative` asserts redundancy,
 * and `uncertain` records doubt. The CLI never infers this itself.
 */
export const BasisComponentAssessmentSchema = z.object({
  component_id: ComponentDefinitionIdSchema,
  evidence_chunk_ids: z.array(z.string().min(1)).min(1),
  rationale: z.string().min(1),
  uncertainty: z.number().min(0).max(1),
  verdict: JudgmentVerdictSchema,
}).strict();

export type BasisComponentAssessment = z.infer<typeof BasisComponentAssessmentSchema>;

/**
 * The external-LLM whole-set coverage judgment: whether the complete component
 * set covers the source meaning needed for reconstruction.
 */
export const BasisCoverageJudgmentSchema = z.object({
  evidence_chunk_ids: z.array(z.string().min(1)).min(1),
  rationale: z.string().min(1),
  uncertainty: z.number().min(0).max(1),
  verdict: JudgmentVerdictSchema,
}).strict();

export type BasisCoverageJudgment = z.infer<typeof BasisCoverageJudgmentSchema>;

export const BasisAuditSubmissionFileSchema = z.object({
  judgments_version: z.literal(BASIS_AUDIT_VERSION),
  framework_id: z.string().min(1),
  commit_sha: z.string().regex(/^[0-9a-f]{40}$/),
  assessments: z.array(BasisComponentAssessmentSchema).default([]),
  coverage: BasisCoverageJudgmentSchema.optional(),
}).strict();

export type BasisAuditSubmissionFile = z.infer<typeof BasisAuditSubmissionFileSchema>;

export const PersistedBasisAuditSchema = BasisAuditSubmissionFileSchema.extend({
  updated_at: z.string().datetime({ offset: true }),
}).strict();

export type PersistedBasisAudit = z.infer<typeof PersistedBasisAuditSchema>;

export interface BasisAuditStatus {
  framework_id: string;
  commit_sha: string;
  successful: boolean;
  component_count: number;
  assessed_component_ids: string[];
  unassessed_component_ids: string[];
  redundant_component_ids: string[];
  uncertain_component_ids: string[];
  coverage_verdict: "confident" | "uncertain" | "negative" | null;
  coverage_chunk_ids: string[];
  uncovered_chunk_ids: string[];
}

export class BasisAuditSubmissionError extends Error {
  readonly issues: string[];
  constructor(issues: string[]) {
    super(issues.join("; ") || "Invalid basis audit submission");
    this.name = "BasisAuditSubmissionError";
    this.issues = issues;
  }
}

export interface ValidateBasisAuditInput {
  submission: unknown;
  framework: FrameworkSourceConfig;
  commitSha: string;
  manifest: EvidenceManifest;
  judged: PersistedJudgments;
  accumulated?: PersistedBasisAudit;
}

/**
 * Validates an externally judged semantic-basis audit against prepared
 * evidence and the accepted canonical decomposition. The external LLM made
 * every semantic decision (per-component distinctness, whole-set coverage);
 * the CLI only checks identities, revisions, component and evidence
 * references, and schema. B1–B9 dimensions classify components and never by
 * themselves prove independence (ADR-0032).
 */
export function validateBasisAudit(input: ValidateBasisAuditInput): BasisAuditSubmissionFile {
  const parsed = BasisAuditSubmissionFileSchema.safeParse(input.submission);
  if (!parsed.success) {
    throw new BasisAuditSubmissionError([
      `Submission schema: ${parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")}`,
    ]);
  }
  const submission = parsed.data;
  const issues: string[] = [];
  if (submission.framework_id !== input.framework.framework_id) {
    issues.push(`Submission targets '${submission.framework_id}' but the command selected '${input.framework.framework_id}'`);
  }
  if (submission.commit_sha !== input.commitSha) {
    issues.push(`Submission targets revision '${submission.commit_sha}' but the command selected '${input.commitSha}'`);
  }

  const judgedComponents = new Set(input.judged.components.map((entry) => entry.component.id));
  const knownChunks = new Set(input.manifest.chunk_ids);
  const seenAssessments = new Set<string>();
  for (const assessment of submission.assessments) {
    if (seenAssessments.has(assessment.component_id)) {
      issues.push(`Duplicate basis assessment for '${assessment.component_id}'`);
    }
    seenAssessments.add(assessment.component_id);
    if (!judgedComponents.has(assessment.component_id)) {
      issues.push(`Assessment references unknown judged component '${assessment.component_id}'`);
    }
    for (const chunkId of assessment.evidence_chunk_ids) {
      if (!knownChunks.has(chunkId)) {
        issues.push(`Assessment for '${assessment.component_id}' references unknown evidence chunk '${chunkId}'`);
      }
    }
  }
  if (input.judged.framework_id !== input.framework.framework_id || input.judged.commit_sha !== input.commitSha) {
    issues.push(`Judged decomposition does not match '${input.framework.framework_id}@${input.commitSha}'`);
  }

  if (submission.coverage) {
    for (const chunkId of submission.coverage.evidence_chunk_ids) {
      if (!knownChunks.has(chunkId)) {
        issues.push(`Coverage judgment references unknown evidence chunk '${chunkId}'`);
      }
    }
  }

  void input.accumulated;
  if (issues.length > 0) throw new BasisAuditSubmissionError(issues);
  return submission;
}

export interface MergeBasisAuditInput {
  submission: BasisAuditSubmissionFile;
  accumulated?: PersistedBasisAudit;
  frameworkId: string;
  commitSha: string;
  updatedAt?: string;
}

/** Merges an accepted audit submission: assessments keyed by component id, latest coverage wins. Resumable. */
export function mergeBasisAudit(input: MergeBasisAuditInput): PersistedBasisAudit {
  const assessments = new Map<string, BasisComponentAssessment>();
  for (const entry of input.accumulated?.assessments ?? []) assessments.set(entry.component_id, entry);
  for (const entry of input.submission.assessments) assessments.set(entry.component_id, entry);
  return PersistedBasisAuditSchema.parse({
    judgments_version: BASIS_AUDIT_VERSION,
    framework_id: input.frameworkId,
    commit_sha: input.commitSha,
    assessments: [...assessments.values()],
    ...(input.submission.coverage ? { coverage: input.submission.coverage } : input.accumulated?.coverage ? { coverage: input.accumulated.coverage } : {}),
    updated_at: input.updatedAt ?? new Date().toISOString(),
  });
}

export interface DescribeBasisAuditStatusInput {
  manifest: EvidenceManifest;
  judged?: PersistedJudgments;
  audit?: PersistedBasisAudit;
}

/**
 * Derives basis-audit status from the evidence manifest, the judged
 * decomposition, and accumulated audit judgments. The source has a successful
 * Semantic Basis only when every judged component is assessed confident
 * (distinct), the whole-set coverage judgment is confident over every
 * manifest chunk, and no uncertain or redundant work remains.
 */
export function describeBasisAuditStatus(input: DescribeBasisAuditStatusInput): BasisAuditStatus {
  const componentIds = (input.judged?.components ?? []).map((entry) => entry.component.id).sort();
  const byComponent = new Map<string, BasisComponentAssessment>();
  for (const entry of input.audit?.assessments ?? []) byComponent.set(entry.component_id, entry);
  const assessedIds = componentIds.filter((id) => byComponent.has(id));
  const unassessedIds = componentIds.filter((id) => !byComponent.has(id));
  const redundantIds = assessedIds.filter((id) => byComponent.get(id)!.verdict === "negative").sort();
  const uncertainIds = assessedIds.filter((id) => byComponent.get(id)!.verdict === "uncertain").sort();
  const coverageChunks = [...new Set(input.audit?.coverage?.evidence_chunk_ids ?? [])].sort();
  const covered = new Set(coverageChunks);
  const uncoveredChunks = input.manifest.chunk_ids.filter((chunkId) => !covered.has(chunkId));
  const coverageVerdict = input.audit?.coverage?.verdict ?? null;
  const successful =
    componentIds.length > 0 &&
    unassessedIds.length === 0 &&
    redundantIds.length === 0 &&
    uncertainIds.length === 0 &&
    coverageVerdict === "confident" &&
    uncoveredChunks.length === 0;
  return {
    framework_id: input.manifest.framework_id,
    commit_sha: input.manifest.commit_sha,
    successful,
    component_count: componentIds.length,
    assessed_component_ids: assessedIds,
    unassessed_component_ids: unassessedIds,
    redundant_component_ids: redundantIds,
    uncertain_component_ids: uncertainIds,
    coverage_verdict: coverageVerdict,
    coverage_chunk_ids: coverageChunks,
    uncovered_chunk_ids: uncoveredChunks,
  };
}
