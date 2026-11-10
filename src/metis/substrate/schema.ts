import { z } from "zod";
import { BasisDimensionSchema, type BasisDimension } from "../metamodel/schema.js";

export const SUBSTRATE_INDEX_SCHEMA_VERSION = "1.0.0" as const;

export const SubstrateSkillModeSchema = z.object({
  name: z.string().min(1),
  description: z.string(),
  default: z.boolean().optional(),
  condition_predicate: z.string().optional(),
});
export type SubstrateSkillMode = z.infer<typeof SubstrateSkillModeSchema>;

export const SubstrateSkillRecordSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  version: z.string(),
  source_frameworks: z.array(z.string()),
  component_ids: z.array(z.string()),
  remainder_slice_ids: z.array(z.string()),
  content_hash: z.string(),
  canonical_basis_dimensions: z.array(BasisDimensionSchema),
  physical_path: z.string(),
  verification_suite_path: z.string(),
  modes: z.array(SubstrateSkillModeSchema).optional(),
  digested_at: z.string(),
});
export type SubstrateSkillRecord = z.infer<typeof SubstrateSkillRecordSchema>;

export const SubstrateComponentRecordSchema = z.object({
  id: z.string().min(1),
  dimension: BasisDimensionSchema,
  name: z.string().min(1),
  description: z.string(),
  normative_statement: z.string().optional(),
  attributes: z.record(z.string(), z.unknown()),
  content_hash: z.string(),
  source_frameworks: z.array(z.string()),
  skill_slugs: z.array(z.string()),
  first_seen_at: z.string(),
  last_seen_at: z.string(),
});
export type SubstrateComponentRecord = z.infer<typeof SubstrateComponentRecordSchema>;

export const SubstrateEquivalenceClassRecordSchema = z.object({
  class_id: z.string(),
  name: z.string(),
  dimension: BasisDimensionSchema,
  description: z.string().optional(),
  canonical_exemplar_id: z.string().optional(),
  member_component_ids: z.array(z.string()),
  source_frameworks: z.array(z.string()),
});
export type SubstrateEquivalenceClassRecord = z.infer<typeof SubstrateEquivalenceClassRecordSchema>;

export const MetisSubstrateStatsSchema = z.object({
  total_skills: z.number().int().min(0),
  total_components: z.number().int().min(0),
  total_deduplicated_components: z.number().int().min(0),
  total_equivalence_classes: z.number().int().min(0),
});
export type MetisSubstrateStats = z.infer<typeof MetisSubstrateStatsSchema>;

export const MetisSubstrateIndexSchema = z.object({
  version: z.literal(SUBSTRATE_INDEX_SCHEMA_VERSION),
  updated_at: z.string(),
  skills: z.record(z.string(), SubstrateSkillRecordSchema),
  components: z.record(z.string(), SubstrateComponentRecordSchema),
  equivalence_classes: z.record(z.string(), SubstrateEquivalenceClassRecordSchema),
  quarantine: z.record(z.string(), z.unknown()).optional(),
  stats: MetisSubstrateStatsSchema,
});
export type MetisSubstrateIndex = z.infer<typeof MetisSubstrateIndexSchema>;
