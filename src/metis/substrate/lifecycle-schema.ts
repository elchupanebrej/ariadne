import { z } from "zod";

export const ASSIMILATION_STATES = [
  "IDLE",
  "DETECTED",
  "DIGESTING",
  "DIFFING",
  "AWAITING_ADJUDICATION",
  "RE_WEAVING",
  "VERIFYING",
  "COMMITTED",
  "ROLLED_BACK",
] as const;

export const AssimilationStateSchema = z.enum(ASSIMILATION_STATES);
export type AssimilationState = z.infer<typeof AssimilationStateSchema>;

export const ALLOWED_STATE_TRANSITIONS: Record<
  AssimilationState,
  ReadonlyArray<AssimilationState>
> = {
  IDLE: ["DETECTED", "ROLLED_BACK"],
  DETECTED: ["DIGESTING", "ROLLED_BACK"],
  DIGESTING: ["DIFFING", "ROLLED_BACK"],
  DIFFING: ["RE_WEAVING", "AWAITING_ADJUDICATION", "ROLLED_BACK"],
  AWAITING_ADJUDICATION: ["RE_WEAVING", "ROLLED_BACK"],
  RE_WEAVING: ["VERIFYING", "ROLLED_BACK"],
  VERIFYING: ["COMMITTED", "ROLLED_BACK"],
  COMMITTED: ["IDLE"],
  ROLLED_BACK: ["IDLE"],
};

export const SessionLockInfoSchema = z.object({
  pid: z.number().int().positive(),
  hostname: z.string().min(1),
  started_at: z.string().datetime({ offset: true }),
  last_heartbeat: z.string().datetime({ offset: true }),
  ttl_seconds: z.number().int().positive().default(300),
});
export type SessionLockInfo = z.infer<typeof SessionLockInfoSchema>;

export const AssimilationSourceTargetSchema = z.object({
  repo_url: z.string().min(1),
  target_branch: z.string().min(1),
  old_commit_sha: z.string().regex(/^[a-f0-9]{40}$/).nullable(),
  new_commit_sha: z.string().regex(/^[a-f0-9]{40}$/),
});
export type AssimilationSourceTarget = z.infer<typeof AssimilationSourceTargetSchema>;

export const AssimilationStagedPathsSchema = z.object({
  staging_root: z.string().min(1),
  skills_dir: z.string().min(1),
  thread_manifest: z.string().min(1),
  projections_file: z.string().min(1),
  provenance_file: z.string().min(1),
});
export type AssimilationStagedPaths = z.infer<typeof AssimilationStagedPathsSchema>;

export const AssimilationSessionManifestSchema = z.object({
  session_id: z.string().uuid(),
  state: AssimilationStateSchema,
  framework_slug: z.string().regex(/^[a-z0-9_-]+$/),
  source_target: AssimilationSourceTargetSchema,
  lock_info: SessionLockInfoSchema,
  staged_paths: AssimilationStagedPathsSchema,
  quarantined_atoms_count: z.number().int().nonnegative().default(0),
  error_details: z.string().nullable().default(null),
});
export type AssimilationSessionManifest = z.infer<typeof AssimilationSessionManifestSchema>;

export const LINEAGE_RELATIONS = [
  "IDENTICAL",
  "EXTENSION",
  "ALTERNATIVE_MODE",
  "CONTRADICTION",
  "NOVEL",
] as const;

export const LineageRelationSchema = z.enum(LINEAGE_RELATIONS);
export type LineageRelation = z.infer<typeof LineageRelationSchema>;

export const ComponentPrimarySourceSchema = z.object({
  framework_id: z.string().min(1),
  framework_slug: z.string().min(1),
  commit_sha: z.string().regex(/^[a-f0-9]{40}$/),
  source_path: z.string().min(1),
  line_range: z.tuple([z.number().int().positive(), z.number().int().positive()]),
});
export type ComponentPrimarySource = z.infer<typeof ComponentPrimarySourceSchema>;

export const ComponentLineageSourceSchema = z.object({
  framework_id: z.string().min(1),
  commit_sha: z.string().regex(/^[a-f0-9]{40}$/),
  relation: LineageRelationSchema,
  discovered_at: z.string().datetime({ offset: true }),
});
export type ComponentLineageSource = z.infer<typeof ComponentLineageSourceSchema>;

export const ComponentProvenanceRecordSchema = z.object({
  component_id: z.string().min(1),
  dimension: z.string().min(1),
  canonical_ast_hash: z.string().regex(/^([a-f0-9]{64}|sha256:[a-f0-9]{64})$/),
  primary_source: ComponentPrimarySourceSchema,
  lineage_sources: z.array(ComponentLineageSourceSchema).default([]),
});
export type ComponentProvenanceRecord = z.infer<typeof ComponentProvenanceRecordSchema>;

export const FrameworkRevisionRecordSchema = z.object({
  repo_url: z.string().min(1),
  last_assimilated_commit: z.string().regex(/^[a-f0-9]{40}$/),
  assimilated_at: z.string().datetime({ offset: true }),
  total_components_extracted: z.number().int().nonnegative(),
});
export type FrameworkRevisionRecord = z.infer<typeof FrameworkRevisionRecordSchema>;

export const ProvenanceIndexSchema = z.object({
  schema_version: z.literal("1.0.0"),
  updated_at: z.string().datetime({ offset: true }),
  framework_revisions: z.record(z.string(), FrameworkRevisionRecordSchema),
  components: z.record(z.string(), ComponentProvenanceRecordSchema),
});
export type ProvenanceIndex = z.infer<typeof ProvenanceIndexSchema>;

export function createDefaultProvenanceIndex(
  overrides?: Partial<ProvenanceIndex>,
): ProvenanceIndex {
  return {
    schema_version: "1.0.0",
    updated_at: new Date().toISOString(),
    framework_revisions: {},
    components: {},
    ...overrides,
  };
}
