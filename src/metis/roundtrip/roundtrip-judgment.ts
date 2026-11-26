import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { NormalizedRelativePathSchema } from "../ingestion/manifest.js";
import { type FrameworkSourceConfig } from "../registry/schema.js";
import { JudgmentVerdictSchema, type PersistedJudgments } from "../evidence/submit.js";
import {
  SnapshotReconstructionManifestSchema,
  type SnapshotReconstructionManifest,
} from "../reconstruction/snapshot-reconstruction.js";
import { type DiscoveryManifest, type DiscoveredUnit } from "../extraction/discovery.js";

export const ROUNDTRIP_JUDGMENTS_VERSION = "1.0.0" as const;

export const SkillAspectEquivalenceSchema = z.object({
  meaning_equivalent: z.boolean(),
  behavior_equivalent: z.boolean(),
  constraints_equivalent: z.boolean(),
}).strict();

export type SkillAspectEquivalence = z.infer<typeof SkillAspectEquivalenceSchema>;

export const SkillRoundtripJudgmentSchema = z.object({
  skill_unit_id: z.string().min(1),
  skill_name: z.string().min(1),
  framework_id: z.string().min(1),
  original_commit_sha: z.string().regex(/^[0-9a-f]{40}$/),
  evidence_chunk_ids: z.array(z.string().min(1)).min(1),
  rationale: z.string().min(1),
  uncertainty: z.number().min(0).max(1),
  verdict: JudgmentVerdictSchema,
  aspects: SkillAspectEquivalenceSchema.optional(),
}).strict();

export type SkillRoundtripJudgment = z.infer<typeof SkillRoundtripJudgmentSchema>;

export const SkillRoundtripEvidenceChunkSchema = z.object({
  evidence_chunk_id: z.string().min(1),
  skill_unit_id: z.string().min(1),
  skill_name: z.string().min(1),
  framework_id: z.string().min(1),
  framework_slug: z.string().min(1),
  commit_sha: z.string().regex(/^[0-9a-f]{40}$/),
  primary_path: NormalizedRelativePathSchema,
  associated_paths: z.array(NormalizedRelativePathSchema).default([]),
  original_files: z.record(
    NormalizedRelativePathSchema,
    z.object({
      byte_size: z.number().int().nonnegative(),
      content_hash: z.string().regex(/^[0-9a-f]{64}$/),
      content_encoding: z.enum(["utf8", "base64"]),
      content: z.string(),
    }),
  ),
  reconstructed_files: z.record(
    NormalizedRelativePathSchema,
    z.object({
      byte_size: z.number().int().nonnegative(),
      content_hash: z.string().regex(/^[0-9a-f]{64}$/),
      content_encoding: z.enum(["utf8", "base64"]),
      content: z.string(),
    }),
  ),
  reconstruction_mode: z.literal("from-semantic-core-and-extensions"),
  associated_core_component_ids: z.array(z.string().min(1)).default([]),
  associated_extension_component_ids: z.array(z.string().min(1)).default([]),
  associated_remainder_slice_ids: z.array(z.string().min(1)).default([]),
  behavior_context: z.array(
    z.object({
      component_id: z.string().min(1),
      dimension: z.string().min(1),
      name: z.string().min(1),
      normative_statement: z.string().min(1),
      description: z.string(),
    }),
  ).default([]),
  policy_context: z.array(
    z.object({
      component_id: z.string().min(1),
      name: z.string().min(1),
      policy_statement: z.string().min(1),
      description: z.string(),
    }),
  ).default([]),
}).strict();

export type SkillRoundtripEvidenceChunk = z.infer<typeof SkillRoundtripEvidenceChunkSchema>;

export const RoundtripEvidenceManifestSchema = z.object({
  manifest_version: z.literal(ROUNDTRIP_JUDGMENTS_VERSION),
  base_framework_id: z.string().min(1),
  base_commit_sha: z.string().regex(/^[0-9a-f]{40}$/),
  target_framework_id: z.string().min(1),
  target_commit_sha: z.string().regex(/^[0-9a-f]{40}$/),
  reconstruction_dir: z.string().min(1),
  evidence_chunks: z.array(SkillRoundtripEvidenceChunkSchema),
  total_skills: z.number().int().nonnegative(),
  generated_at: z.string().datetime({ offset: true }),
}).strict();

export type RoundtripEvidenceManifest = z.infer<typeof RoundtripEvidenceManifestSchema>;

export const RoundtripSubmissionFileSchema = z.object({
  judgments_version: z.literal(ROUNDTRIP_JUDGMENTS_VERSION),
  base_framework_id: z.string().min(1),
  base_commit_sha: z.string().regex(/^[0-9a-f]{40}$/),
  target_framework_id: z.string().min(1),
  target_commit_sha: z.string().regex(/^[0-9a-f]{40}$/),
  judgments: z.array(SkillRoundtripJudgmentSchema).default([]),
}).strict();

export type RoundtripSubmissionFile = z.infer<typeof RoundtripSubmissionFileSchema>;

export const PersistedRoundtripJudgmentsSchema = RoundtripSubmissionFileSchema.extend({
  updated_at: z.string().datetime({ offset: true }),
}).strict();

export type PersistedRoundtripJudgments = z.infer<typeof PersistedRoundtripJudgmentsSchema>;

export interface FrameworkSkillStatus {
  framework_id: string;
  total_skills: number;
  equivalent_skills: number;
  unresolved_skills: string[];
  uncertain_skills: SkillRoundtripJudgment[];
  negative_skills: SkillRoundtripJudgment[];
  confident_skills: SkillRoundtripJudgment[];
  complete: boolean;
  successful: boolean;
}

export interface RoundtripStatus {
  base_framework_id: string;
  base_commit_sha: string;
  target_framework_id: string;
  target_commit_sha: string;
  complete: boolean;
  successful: boolean;
  base: FrameworkSkillStatus;
  target: FrameworkSkillStatus;
  total_skills: number;
  total_equivalent: number;
  total_unresolved: number;
  total_uncertain: number;
  total_negative: number;
}

export class RoundtripSubmissionError extends Error {
  readonly issues: string[];
  constructor(issues: string[]) {
    super(issues.join("; ") || "Invalid round-trip submission");
    this.name = "RoundtripSubmissionError";
    this.issues = issues;
  }
}

export interface PrepareRoundtripEvidenceInput {
  baseFramework: FrameworkSourceConfig;
  baseCommitSha: string;
  baseOriginalFiles: ReadonlyMap<string, Buffer>;
  baseDiscoveryManifest: DiscoveryManifest;
  baseDecompositionJudgments: PersistedJudgments;
  baseReconstructionManifest: SnapshotReconstructionManifest;
  baseReconstructedFilesDir: string;

  targetFramework: FrameworkSourceConfig;
  targetCommitSha: string;
  targetOriginalFiles: ReadonlyMap<string, Buffer>;
  targetDiscoveryManifest: DiscoveryManifest;
  targetDecompositionJudgments: PersistedJudgments;
  targetReconstructionManifest: SnapshotReconstructionManifest;
  targetReconstructedFilesDir: string;

  reconstructionRoot: string;
}

/**
 * Prepares complete original-and-reconstructed skill comparison evidence for external LLM judging.
 * Strictly deterministic: maps all original skills without making local semantic assertions.
 */
export async function prepareRoundtripEvidence(
  input: PrepareRoundtripEvidenceInput,
): Promise<RoundtripEvidenceManifest> {
  const baseChunks = await extractSkillChunks({
    framework: input.baseFramework,
    commitSha: input.baseCommitSha,
    originalFiles: input.baseOriginalFiles,
    discoveryManifest: input.baseDiscoveryManifest,
    decompositionJudgments: input.baseDecompositionJudgments,
    reconstructionManifest: input.baseReconstructionManifest,
    reconstructedFilesDir: input.baseReconstructedFilesDir,
  });

  const targetChunks = await extractSkillChunks({
    framework: input.targetFramework,
    commitSha: input.targetCommitSha,
    originalFiles: input.targetOriginalFiles,
    discoveryManifest: input.targetDiscoveryManifest,
    decompositionJudgments: input.targetDecompositionJudgments,
    reconstructionManifest: input.targetReconstructionManifest,
    reconstructedFilesDir: input.targetReconstructedFilesDir,
  });

  const allChunks = [...baseChunks, ...targetChunks].sort((a, b) =>
    a.evidence_chunk_id.localeCompare(b.evidence_chunk_id),
  );

  return RoundtripEvidenceManifestSchema.parse({
    manifest_version: ROUNDTRIP_JUDGMENTS_VERSION,
    base_framework_id: input.baseFramework.framework_id,
    base_commit_sha: input.baseCommitSha,
    target_framework_id: input.targetFramework.framework_id,
    target_commit_sha: input.targetCommitSha,
    reconstruction_dir: input.reconstructionRoot,
    evidence_chunks: allChunks,
    total_skills: allChunks.length,
    generated_at: new Date().toISOString(),
  });
}

interface ExtractSkillChunksInput {
  framework: FrameworkSourceConfig;
  commitSha: string;
  originalFiles: ReadonlyMap<string, Buffer>;
  discoveryManifest: DiscoveryManifest;
  decompositionJudgments: PersistedJudgments;
  reconstructionManifest: SnapshotReconstructionManifest;
  reconstructedFilesDir: string;
}

async function extractSkillChunks(
  input: ExtractSkillChunksInput,
): Promise<SkillRoundtripEvidenceChunk[]> {
  const {
    framework,
    commitSha,
    originalFiles,
    discoveryManifest,
    decompositionJudgments,
    reconstructionManifest,
    reconstructedFilesDir,
  } = input;

  const coreComponentSet = new Set(reconstructionManifest.core_component_ids);
  const extensionComponentSet = new Set(reconstructionManifest.extension_component_ids);

  // Group components by file path
  const componentsByPath = new Map<string, typeof decompositionJudgments.components>();
  for (const entry of decompositionJudgments.components) {
    const path = entry.component.provenance.file_path;
    const existing = componentsByPath.get(path) ?? [];
    existing.push(entry);
    componentsByPath.set(path, existing);
  }

  // All policy components in the framework
  const allPolicyComponents = decompositionJudgments.components.filter(
    (c) => c.component.dimension === "Policies",
  );

  // Remainder slices by path
  const remaindersByPath = new Map<string, string[]>();
  for (const file of reconstructionManifest.files) {
    remaindersByPath.set(file.path, file.remainder_slice_ids);
  }

  // A standalone skill is a SKILL.md definition. Prompt fragments, reference
  // material, and test fixtures discovered beneath a skill tree are evidence
  // for that skill, not independent skills for round-trip judgment.
  const skillUnits = discoveryManifest.units.filter(
    (u) => u.kind === "skill" && (u.primary_path === "SKILL.md" || u.primary_path.endsWith("/SKILL.md")),
  );
  const unitsToProcess = skillUnits.length > 0 ? skillUnits : discoveryManifest.units;

  const chunks: SkillRoundtripEvidenceChunk[] = [];

  for (const unit of unitsToProcess) {
    const unitPaths = [unit.primary_path, ...unit.associated_paths];
    const chunkId = `rt-chunk:${framework.slug}:${unit.name}`;

    const originalRecord: Record<string, { byte_size: number; content_hash: string; content_encoding: "utf8" | "base64"; content: string }> = {};
    const reconstructedRecord: Record<string, { byte_size: number; content_hash: string; content_encoding: "utf8" | "base64"; content: string }> = {};

    for (const p of unitPaths) {
      const origBytes = originalFiles.get(p) ?? Buffer.alloc(0);
      const isOrigUtf8 = isUtf8Bytes(origBytes);
      originalRecord[p] = {
        byte_size: origBytes.byteLength,
        content_hash: sha256Bytes(origBytes),
        content_encoding: isOrigUtf8 ? "utf8" : "base64",
        content: isOrigUtf8 ? origBytes.toString("utf8") : origBytes.toString("base64"),
      };

      const reconFile = join(reconstructedFilesDir, p);
      let reconBytes = Buffer.alloc(0);
      try {
        reconBytes = await readFile(reconFile);
      } catch {
        // file missing in reconstruction
      }
      const isReconUtf8 = isUtf8Bytes(reconBytes);
      reconstructedRecord[p] = {
        byte_size: reconBytes.byteLength,
        content_hash: sha256Bytes(reconBytes),
        content_encoding: isReconUtf8 ? "utf8" : "base64",
        content: isReconUtf8 ? reconBytes.toString("utf8") : reconBytes.toString("base64"),
      };
    }

    // Collect components in this skill
    const skillComponents = unitPaths.flatMap((p) => componentsByPath.get(p) ?? []);
    const coreCompIds = skillComponents
      .map((c) => c.component.id)
      .filter((id) => coreComponentSet.has(id));
    const extCompIds = skillComponents
      .map((c) => c.component.id)
      .filter((id) => extensionComponentSet.has(id));

    // Behavior context from operations and components
    const behaviorContext = skillComponents.map((c) => ({
      component_id: c.component.id,
      dimension: c.component.dimension,
      name: c.component.name,
      normative_statement: c.component.normative_statement,
      description: c.component.description,
    }));

    // Policy context: policies within this skill or matching unit path
    const policyContext = allPolicyComponents
      .filter((p) => unitPaths.includes(p.component.provenance.file_path) || p.component.name.toLowerCase().includes(unit.name.toLowerCase()))
      .map((p) => ({
        component_id: p.component.id,
        name: p.component.name,
        policy_statement: p.component.normative_statement,
        description: p.component.description,
      }));

    // Remainder slices
    const remainderIds = [...new Set(unitPaths.flatMap((p) => remaindersByPath.get(p) ?? []))].sort();

    chunks.push(
      SkillRoundtripEvidenceChunkSchema.parse({
        evidence_chunk_id: chunkId,
        skill_unit_id: unit.unit_id,
        skill_name: unit.name,
        framework_id: framework.framework_id,
        framework_slug: framework.slug,
        commit_sha: commitSha,
        primary_path: unit.primary_path,
        associated_paths: unit.associated_paths,
        original_files: originalRecord,
        reconstructed_files: reconstructedRecord,
        reconstruction_mode: "from-semantic-core-and-extensions",
        associated_core_component_ids: [...new Set(coreCompIds)].sort(),
        associated_extension_component_ids: [...new Set(extCompIds)].sort(),
        associated_remainder_slice_ids: remainderIds,
        behavior_context: behaviorContext,
        policy_context: policyContext,
      }),
    );
  }

  return chunks;
}

export interface ValidateRoundtripSubmissionInput {
  submission: unknown;
  baseFramework: FrameworkSourceConfig;
  baseCommitSha: string;
  targetFramework: FrameworkSourceConfig;
  targetCommitSha: string;
  evidence: RoundtripEvidenceManifest;
}

/**
 * Validates a submitted external LLM round-trip judgment payload.
 * Verifies skill references, uncertainty bounds, evidence bindings, and aspect consistency.
 */
export function validateRoundtripSubmission(
  input: ValidateRoundtripSubmissionInput,
): PersistedRoundtripJudgments {
  const issues: string[] = [];

  let parsed: RoundtripSubmissionFile;
  try {
    parsed = RoundtripSubmissionFileSchema.parse(input.submission);
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new RoundtripSubmissionError(
        error.issues.map((i) => `${i.path.join(".") || "root"}: ${i.message}`),
      );
    }
    throw error;
  }

  if (parsed.base_framework_id !== input.baseFramework.framework_id) {
    issues.push(`base_framework_id '${parsed.base_framework_id}' does not match expected '${input.baseFramework.framework_id}'`);
  }
  if (parsed.base_commit_sha !== input.baseCommitSha) {
    issues.push(`base_commit_sha '${parsed.base_commit_sha}' does not match expected '${input.baseCommitSha}'`);
  }
  if (parsed.target_framework_id !== input.targetFramework.framework_id) {
    issues.push(`target_framework_id '${parsed.target_framework_id}' does not match expected '${input.targetFramework.framework_id}'`);
  }
  if (parsed.target_commit_sha !== input.targetCommitSha) {
    issues.push(`target_commit_sha '${parsed.target_commit_sha}' does not match expected '${input.targetCommitSha}'`);
  }

  const validSkills = new Map<string, SkillRoundtripEvidenceChunk>();
  for (const chunk of input.evidence.evidence_chunks) {
    validSkills.set(chunk.skill_unit_id, chunk);
  }

  const seenSkills = new Set<string>();
  for (const [idx, j] of parsed.judgments.entries()) {
    if (seenSkills.has(j.skill_unit_id)) {
      issues.push(`judgments[${idx}]: Duplicate judgment for skill '${j.skill_unit_id}'`);
    }
    seenSkills.add(j.skill_unit_id);

    const chunk = validSkills.get(j.skill_unit_id);
    if (!chunk) {
      issues.push(`judgments[${idx}]: Skill '${j.skill_unit_id}' is not in the round-trip evidence manifest`);
      continue;
    }

    if (j.framework_id !== chunk.framework_id) {
      issues.push(`judgments[${idx}]: framework_id '${j.framework_id}' does not match skill's framework '${chunk.framework_id}'`);
    }

    if (j.original_commit_sha !== chunk.commit_sha) {
      issues.push(`judgments[${idx}]: original_commit_sha '${j.original_commit_sha}' does not match skill's commit '${chunk.commit_sha}'`);
    }

    if (!j.evidence_chunk_ids.includes(chunk.evidence_chunk_id)) {
      issues.push(`judgments[${idx}]: evidence_chunk_ids must include the skill's primary evidence chunk '${chunk.evidence_chunk_id}'`);
    }

    if (j.verdict === "confident") {
      if (j.uncertainty > 0.5) {
        issues.push(`judgments[${idx}]: Confident judgment for '${j.skill_unit_id}' cannot have uncertainty > 0.5 (got ${j.uncertainty})`);
      }
      if (j.aspects) {
        if (!j.aspects.meaning_equivalent || !j.aspects.behavior_equivalent || !j.aspects.constraints_equivalent) {
          issues.push(`judgments[${idx}]: Confident verdict requires all aspects (meaning, behavior, constraints) to be equivalent`);
        }
      }
    }
  }

  if (issues.length > 0) {
    throw new RoundtripSubmissionError(issues);
  }

  return PersistedRoundtripJudgmentsSchema.parse({
    ...parsed,
    updated_at: new Date().toISOString(),
  });
}

/**
 * Merges a newly validated submission into previously accumulated roundtrip judgments.
 */
export function mergeRoundtripJudgments(
  existing: PersistedRoundtripJudgments | null | undefined,
  incoming: PersistedRoundtripJudgments,
): PersistedRoundtripJudgments {
  if (!existing) return incoming;

  const judgmentMap = new Map<string, SkillRoundtripJudgment>();
  for (const j of existing.judgments) {
    judgmentMap.set(j.skill_unit_id, j);
  }
  for (const j of incoming.judgments) {
    judgmentMap.set(j.skill_unit_id, j);
  }

  const mergedList = [...judgmentMap.values()].sort((a, b) =>
    a.skill_unit_id.localeCompare(b.skill_unit_id),
  );

  return PersistedRoundtripJudgmentsSchema.parse({
    judgments_version: ROUNDTRIP_JUDGMENTS_VERSION,
    base_framework_id: incoming.base_framework_id,
    base_commit_sha: incoming.base_commit_sha,
    target_framework_id: incoming.target_framework_id,
    target_commit_sha: incoming.target_commit_sha,
    judgments: mergedList,
    updated_at: new Date().toISOString(),
  });
}

export interface DescribeRoundtripStatusInput {
  evidence: RoundtripEvidenceManifest;
  accumulated: PersistedRoundtripJudgments | null | undefined;
}

/**
 * Computes coverage, unresolved skills, and round-trip completion status.
 * Round-trip is complete and successful if and only if EVERY original skill has
 * an affirmative ('confident') equivalence judgment.
 */
export function describeRoundtripStatus(input: DescribeRoundtripStatusInput): RoundtripStatus {
  const { evidence, accumulated } = input;

  const baseChunks = evidence.evidence_chunks.filter((c) => c.framework_id === evidence.base_framework_id);
  const targetChunks = evidence.evidence_chunks.filter((c) => c.framework_id === evidence.target_framework_id);

  const baseStatus = evaluateFrameworkSkills(evidence.base_framework_id, baseChunks, accumulated?.judgments ?? []);
  const targetStatus = evaluateFrameworkSkills(evidence.target_framework_id, targetChunks, accumulated?.judgments ?? []);

  const complete = baseStatus.complete && targetStatus.complete;

  return {
    base_framework_id: evidence.base_framework_id,
    base_commit_sha: evidence.base_commit_sha,
    target_framework_id: evidence.target_framework_id,
    target_commit_sha: evidence.target_commit_sha,
    complete,
    successful: complete,
    base: baseStatus,
    target: targetStatus,
    total_skills: baseStatus.total_skills + targetStatus.total_skills,
    total_equivalent: baseStatus.equivalent_skills + targetStatus.equivalent_skills,
    total_unresolved: baseStatus.unresolved_skills.length + targetStatus.unresolved_skills.length,
    total_uncertain: baseStatus.uncertain_skills.length + targetStatus.uncertain_skills.length,
    total_negative: baseStatus.negative_skills.length + targetStatus.negative_skills.length,
  };
}

function evaluateFrameworkSkills(
  frameworkId: string,
  chunks: SkillRoundtripEvidenceChunk[],
  judgments: SkillRoundtripJudgment[],
): FrameworkSkillStatus {
  const judgmentMap = new Map<string, SkillRoundtripJudgment>();
  for (const j of judgments) {
    if (j.framework_id === frameworkId) {
      judgmentMap.set(j.skill_unit_id, j);
    }
  }

  const confidentSkills: SkillRoundtripJudgment[] = [];
  const uncertainSkills: SkillRoundtripJudgment[] = [];
  const negativeSkills: SkillRoundtripJudgment[] = [];
  const unresolvedSkills: string[] = [];

  for (const chunk of chunks) {
    const j = judgmentMap.get(chunk.skill_unit_id);
    if (!j) {
      unresolvedSkills.push(chunk.skill_unit_id);
      continue;
    }
    if (j.verdict === "confident") {
      confidentSkills.push(j);
    } else if (j.verdict === "uncertain") {
      uncertainSkills.push(j);
    } else {
      negativeSkills.push(j);
    }
  }

  unresolvedSkills.sort();
  confidentSkills.sort((a, b) => a.skill_unit_id.localeCompare(b.skill_unit_id));
  uncertainSkills.sort((a, b) => a.skill_unit_id.localeCompare(b.skill_unit_id));
  negativeSkills.sort((a, b) => a.skill_unit_id.localeCompare(b.skill_unit_id));

  const total = chunks.length;
  const complete =
    total > 0 &&
    unresolvedSkills.length === 0 &&
    uncertainSkills.length === 0 &&
    negativeSkills.length === 0 &&
    confidentSkills.length === total;

  return {
    framework_id: frameworkId,
    total_skills: total,
    equivalent_skills: confidentSkills.length,
    unresolved_skills: unresolvedSkills,
    uncertain_skills: uncertainSkills,
    negative_skills: negativeSkills,
    confident_skills: confidentSkills,
    complete,
    successful: complete,
  };
}

function isUtf8Bytes(buffer: Buffer): boolean {
  const text = buffer.toString("utf8");
  return Buffer.from(text, "utf8").equals(buffer);
}

function sha256Bytes(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}
