import { z } from "zod";
import {
  BASIS_DIMENSIONS,
  ComponentDefinitionSchema,
  RELATIONSHIP_CONTRACTS,
  RelationshipSchema,
  type ComponentDefinition,
  type Relationship,
} from "../metamodel/schema.js";
import type { FrameworkSourceConfig } from "../registry/schema.js";
import type { EvidenceBundle, EvidenceManifest } from "./prepare.js";

export const JUDGMENTS_VERSION = "1.0.0" as const;

export const JudgmentVerdictSchema = z.enum(["confident", "uncertain", "negative"]);
export type JudgmentVerdict = z.infer<typeof JudgmentVerdictSchema>;

const HeuristicSignalSchema = z.object({ signal: z.string().min(1) }).passthrough();
export type HeuristicSignal = z.infer<typeof HeuristicSignalSchema>;

export const SubmittedComponentJudgmentSchema = z.object({
  component: ComponentDefinitionSchema,
  evidence_chunk_ids: z.array(z.string().min(1)).min(1),
  rationale: z.string().min(1),
  uncertainty: z.number().min(0).max(1),
  verdict: JudgmentVerdictSchema,
  heuristic_signals: z.array(HeuristicSignalSchema).optional(),
}).strict();

export type SubmittedComponentJudgment = z.infer<typeof SubmittedComponentJudgmentSchema>;

export const SubmittedRelationshipJudgmentSchema = z.object({
  relationship: RelationshipSchema,
  evidence_chunk_ids: z.array(z.string().min(1)).min(1),
  rationale: z.string().min(1),
  uncertainty: z.number().min(0).max(1),
  verdict: JudgmentVerdictSchema,
  heuristic_signals: z.array(HeuristicSignalSchema).optional(),
}).strict();

export type SubmittedRelationshipJudgment = z.infer<typeof SubmittedRelationshipJudgmentSchema>;

export const JudgmentSubmissionFileSchema = z.object({
  judgments_version: z.literal(JUDGMENTS_VERSION),
  framework_id: z.string().min(1),
  commit_sha: z.string().regex(/^[0-9a-f]{40}$/),
  components: z.array(SubmittedComponentJudgmentSchema),
  relationships: z.array(SubmittedRelationshipJudgmentSchema).default([]),
}).strict();

export type JudgmentSubmissionFile = z.infer<typeof JudgmentSubmissionFileSchema>;

export const PersistedJudgmentsSchema = JudgmentSubmissionFileSchema.extend({
  updated_at: z.string().datetime({ offset: true }),
}).strict();

export type PersistedJudgments = z.infer<typeof PersistedJudgmentsSchema>;

export interface DecompositionStatus {
  framework_id: string;
  commit_sha: string;
  complete: boolean;
  chunk_ids: string[];
  judged_chunk_ids: string[];
  missing_chunk_ids: string[];
  component_count: number;
  relationship_count: number;
  uncertain_component_ids: string[];
  negative_component_ids: string[];
  uncertain_relationship_ids: string[];
  negative_relationship_ids: string[];
}

export class JudgmentSubmissionError extends Error {
  readonly issues: string[];
  constructor(issues: string[]) {
    super(issues.join("; ") || "Invalid judgment submission");
    this.name = "JudgmentSubmissionError";
    this.issues = issues;
  }
}

export interface ValidateSubmissionInput {
  submission: unknown;
  framework: FrameworkSourceConfig;
  commitSha: string;
  bundle: EvidenceBundle;
  manifest: EvidenceManifest;
  accumulated?: PersistedJudgments;
}

/**
 * Validates externally judged canonical decomposition against prepared evidence.
 * The external LLM made every semantic decision (atomization, B1–B9 dimension,
 * typed relationships); the CLI only checks identities, revisions, evidence
 * references, schema, provenance, and endpoint contracts. Lexical or structural
 * heuristic signals travel as evidence and never decide acceptance.
 */
export function validateSubmission(input: ValidateSubmissionInput): JudgmentSubmissionFile {
  const parsed = JudgmentSubmissionFileSchema.safeParse(input.submission);
  if (!parsed.success) {
    throw new JudgmentSubmissionError([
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

  const knownChunks = new Set(input.manifest.chunk_ids);
  const seenComponents = new Set<string>();
  for (const entry of submission.components) {
    if (seenComponents.has(entry.component.id)) {
      issues.push(`Duplicate component judgment '${entry.component.id}'`);
    }
    seenComponents.add(entry.component.id);
    const embedded = dimensionEmbeddedInComponentId(entry.component.id);
    if (embedded && embedded !== entry.component.dimension) {
      issues.push(`Component '${entry.component.id}' embeds dimension '${embedded}' but declares '${entry.component.dimension}'`);
    }
    for (const chunkId of entry.evidence_chunk_ids) {
      if (!knownChunks.has(chunkId)) {
        issues.push(`Component '${entry.component.id}' references unknown evidence chunk '${chunkId}'`);
      }
    }
    checkProvenance(issues, `Component '${entry.component.id}'`, entry.component.provenance, input);
  }

  const dimensionByComponent = new Map<string, ComponentDefinition["dimension"]>();
  for (const entry of input.accumulated?.components ?? []) dimensionByComponent.set(entry.component.id, entry.component.dimension);
  for (const entry of submission.components) dimensionByComponent.set(entry.component.id, entry.component.dimension);

  const seenRelationships = new Set<string>();
  for (const entry of submission.relationships) {
    if (seenRelationships.has(entry.relationship.id)) {
      issues.push(`Duplicate relationship judgment '${entry.relationship.id}'`);
    }
    seenRelationships.add(entry.relationship.id);
    for (const chunkId of entry.evidence_chunk_ids) {
      if (!knownChunks.has(chunkId)) {
        issues.push(`Relationship '${entry.relationship.id}' references unknown evidence chunk '${chunkId}'`);
      }
    }
    checkProvenance(issues, `Relationship '${entry.relationship.id}'`, entry.relationship.provenance, input);
    const sourceDimension = dimensionByComponent.get(entry.relationship.source_id);
    const targetDimension = dimensionByComponent.get(entry.relationship.target_id);
    if (!sourceDimension || !targetDimension) {
      issues.push(
        `Relationship '${entry.relationship.id}' connects unknown components '${entry.relationship.source_id}' → '${entry.relationship.target_id}'`,
      );
      continue;
    }
    const contract = RELATIONSHIP_CONTRACTS[entry.relationship.kind];
    if (!contract.valid_sources.includes(sourceDimension)) {
      issues.push(`Relationship '${entry.relationship.id}' of kind '${entry.relationship.kind}' does not permit source dimension '${sourceDimension}'`);
    }
    if (!contract.valid_targets.includes(targetDimension)) {
      issues.push(`Relationship '${entry.relationship.id}' of kind '${entry.relationship.kind}' does not permit target dimension '${targetDimension}'`);
    }
  }

  if (issues.length > 0) throw new JudgmentSubmissionError(issues);
  void input.bundle;
  return submission;
}

export interface MergeSubmissionInput {
  submission: JudgmentSubmissionFile;
  accumulated?: PersistedJudgments;
  frameworkId: string;
  commitSha: string;
  updatedAt?: string;
}

/** Merges an accepted submission into the accumulated judgments, keyed by entity id. Resumable across chunks. */
export function mergeSubmission(input: MergeSubmissionInput): PersistedJudgments {
  const components = new Map<string, SubmittedComponentJudgment>();
  for (const entry of input.accumulated?.components ?? []) components.set(entry.component.id, entry);
  for (const entry of input.submission.components) components.set(entry.component.id, entry);
  const relationships = new Map<string, SubmittedRelationshipJudgment>();
  for (const entry of input.accumulated?.relationships ?? []) relationships.set(entry.relationship.id, entry);
  for (const entry of input.submission.relationships) relationships.set(entry.relationship.id, entry);
  return PersistedJudgmentsSchema.parse({
    judgments_version: JUDGMENTS_VERSION,
    framework_id: input.frameworkId,
    commit_sha: input.commitSha,
    components: [...components.values()],
    relationships: [...relationships.values()],
    updated_at: input.updatedAt ?? new Date().toISOString(),
  });
}

export interface DescribeStatusInput {
  manifest: EvidenceManifest;
  accumulated?: PersistedJudgments;
}

/** Derives chunk accounting from the evidence manifest and accumulated judgments. */
export function describeDecompositionStatus(input: DescribeStatusInput): DecompositionStatus {
  const accounted = new Set<string>();
  const confident = new Set<string>();
  const uncertainComponents: string[] = [];
  const negativeComponents: string[] = [];
  for (const entry of input.accumulated?.components ?? []) {
    for (const chunkId of entry.evidence_chunk_ids) accounted.add(chunkId);
    if (entry.verdict === "confident") {
      for (const chunkId of entry.evidence_chunk_ids) confident.add(chunkId);
    } else if (entry.verdict === "uncertain") {
      uncertainComponents.push(entry.component.id);
    } else {
      negativeComponents.push(entry.component.id);
    }
  }
  const uncertainRelationships: string[] = [];
  const negativeRelationships: string[] = [];
  for (const entry of input.accumulated?.relationships ?? []) {
    if (entry.verdict === "uncertain") uncertainRelationships.push(entry.relationship.id);
    else if (entry.verdict === "negative") negativeRelationships.push(entry.relationship.id);
  }
  const judgedChunkIds = input.manifest.chunk_ids.filter((chunkId) => accounted.has(chunkId));
  const missingChunkIds = input.manifest.chunk_ids.filter((chunkId) => !accounted.has(chunkId));
  const confidentChunkIds = input.manifest.chunk_ids.filter((chunkId) => confident.has(chunkId));
  const complete =
    missingChunkIds.length === 0 &&
    confidentChunkIds.length === input.manifest.chunk_ids.length &&
    uncertainComponents.length === 0 &&
    negativeComponents.length === 0 &&
    uncertainRelationships.length === 0 &&
    negativeRelationships.length === 0 &&
    (input.accumulated?.components.length ?? 0) > 0;
  return {
    framework_id: input.manifest.framework_id,
    commit_sha: input.manifest.commit_sha,
    complete,
    chunk_ids: [...input.manifest.chunk_ids],
    judged_chunk_ids: judgedChunkIds,
    missing_chunk_ids: missingChunkIds,
    component_count: input.accumulated?.components.length ?? 0,
    relationship_count: input.accumulated?.relationships.length ?? 0,
    uncertain_component_ids: uncertainComponents.sort(),
    negative_component_ids: negativeComponents.sort(),
    uncertain_relationship_ids: uncertainRelationships.sort(),
    negative_relationship_ids: negativeRelationships.sort(),
  };
}

function dimensionEmbeddedInComponentId(componentId: string): string | undefined {
  const match = /^cmp:[a-z0-9_-]+:[a-z0-9_-]+:([A-Za-z]+):[a-z0-9_-]+$/.exec(componentId);
  const candidate = match?.[1];
  return (BASIS_DIMENSIONS as readonly string[]).includes(candidate ?? "") ? candidate : undefined;
}

function checkProvenance(
  issues: string[],
  subject: string,
  provenance: ComponentDefinition["provenance"] | Relationship["provenance"],
  input: ValidateSubmissionInput,
): void {
  if (provenance.commit_sha !== input.commitSha) {
    issues.push(`${subject} provenance binds revision '${provenance.commit_sha}' instead of '${input.commitSha}'`);
  }
  if (provenance.repository !== input.framework.repository_url) {
    issues.push(`${subject} provenance binds repository '${provenance.repository}' instead of '${input.framework.repository_url}'`);
  }
}
