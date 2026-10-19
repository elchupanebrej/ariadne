import { z } from "zod";
import { ContextPointerTypeSchema } from "../substrate/manifest-schema.js";

export const TRANSITION_CONDITIONS = [
  "ON_SUCCESS",
  "ON_FALSIFICATION",
  "ON_INVARIANT_BREACH",
] as const;
export const TransitionConditionSchema = z.enum(TRANSITION_CONDITIONS);
export type TransitionCondition = z.infer<typeof TransitionConditionSchema>;

export const MasterPhaseTransitionRuleSchema = z.object({
  target_phase: z.string().min(1),
  condition: TransitionConditionSchema,
  required_output_pointers: z.array(ContextPointerTypeSchema),
});
export type MasterPhaseTransitionRule = z.infer<typeof MasterPhaseTransitionRuleSchema>;

export const MasterPhaseDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().default(""),
  active_micro_skill_id: z.string().min(1),
  evidentiary_rung: z.number().int().min(1).max(10),
  input_pointers: z.array(ContextPointerTypeSchema),
  output_pointers: z.array(ContextPointerTypeSchema),
  transitions: z.array(MasterPhaseTransitionRuleSchema),
  invariants: z.array(z.string()).default([]),
  baseline_prompt_tokens: z.number().nonnegative().optional(),
  prompt_tokens: z.number().nonnegative().optional(),
});
export type MasterPhaseDefinition = z.infer<typeof MasterPhaseDefinitionSchema>;

export const PhaseProvenanceDigestSchema = z.object({
  active_skill_id: z.string().min(1),
  canonical_ast_hash: z.string().min(1),
  source_commit_sha: z.string().min(1),
});
export type PhaseProvenanceDigest = z.infer<typeof PhaseProvenanceDigestSchema>;

export const MasterThreadManifestSchema = z.object({
  version: z.string().min(1),
  schema_revision: z.literal("1.0.0"),
  last_reweaved_at: z.string().datetime(),
  phases: z.array(MasterPhaseDefinitionSchema).min(1),
  provenance_digests: z.record(z.string(), PhaseProvenanceDigestSchema),
});
export type MasterThreadManifest = z.infer<typeof MasterThreadManifestSchema>;

export const CandidatePhaseEvaluationSchema = z.object({
  phase_id: z.string().min(1),
  candidate_skill_id: z.string().min(1),
  evidentiary_rung: z.number().int().min(1).max(10),
  talos_pass_rate: z.number().min(0).max(1),
  prompt_tokens_measured: z.number().nonnegative().optional(),
  prompt_tokens: z.number().nonnegative().optional(),
  incumbent_tokens: z.number().nonnegative().optional(),
  canonical_ast_hash: z.string().optional(),
  source_commit_sha: z.string().optional(),
  candidate_phase: MasterPhaseDefinitionSchema.optional(),
  phase_definition: MasterPhaseDefinitionSchema.partial().optional(),
});
export type CandidatePhaseEvaluation = z.infer<typeof CandidatePhaseEvaluationSchema>;

export const DisplacementDecisionSchema = z.object({
  displaced: z.boolean(),
  reason: z.string(),
  token_delta: z.number().optional(),
  epistemic_delta: z.number().optional(),
  candidate_rung: z.number().optional(),
  incumbent_rung: z.number().optional(),
});
export type DisplacementDecision = z.infer<typeof DisplacementDecisionSchema>;

export const ReweaveThreadResultSchema = z.object({
  success: z.boolean(),
  reweaved: z.boolean(),
  reason: z.string(),
  manifest: MasterThreadManifestSchema,
  decision: DisplacementDecisionSchema,
  displaced_skill_id: z.string().optional(),
  promoted_skill_id: z.string().optional(),
  violations: z.array(z.string()).optional(),
});
export type ReweaveThreadResult = z.infer<typeof ReweaveThreadResultSchema>;

/**
 * Creates the default canonical Golden Path ("Ariadne's Thread") manifest.
 */
export function createDefaultMasterThreadManifest(): MasterThreadManifest {
  const phases: MasterPhaseDefinition[] = [
    {
      id: "framing",
      name: "Problem Framing & System Invariants",
      description:
        "Strips premature technical implementation nouns, separates requirements from mechanisms, and defines system invariants.",
      active_micro_skill_id: "ariadne-frame",
      evidentiary_rung: 4,
      baseline_prompt_tokens: 1500,
      input_pointers: ["TASK_PROMPT", "DOMAIN_CONTEXT"],
      output_pointers: ["TASK_PROMPT", "DOMAIN_CONTEXT"],
      transitions: [
        {
          target_phase: "knowledge_diagnosis",
          condition: "ON_SUCCESS",
          required_output_pointers: ["TASK_PROMPT", "DOMAIN_CONTEXT"],
        },
      ],
      invariants: ["Requirements must not specify implementation mechanisms"],
    },
    {
      id: "knowledge_diagnosis",
      name: "Epistemic Knowledge & Causal Diagnosis",
      description:
        "Gathers discriminating empirical facts, designs minimal spikes, and builds causal hypothesis DAGs.",
      active_micro_skill_id: "ariadne-diagnose",
      evidentiary_rung: 5,
      baseline_prompt_tokens: 2200,
      input_pointers: ["TASK_PROMPT", "DOMAIN_CONTEXT"],
      output_pointers: ["TASK_PROMPT", "DOMAIN_CONTEXT", "WORKTREE_ROOT"],
      transitions: [
        {
          target_phase: "exploration",
          condition: "ON_SUCCESS",
          required_output_pointers: ["TASK_PROMPT", "DOMAIN_CONTEXT", "WORKTREE_ROOT"],
        },
      ],
      invariants: ["Causal mechanisms must have falsification predicates"],
    },
    {
      id: "exploration",
      name: "Architectural Exploration & Morphological Analysis",
      description:
        "Expands solution sets across separation principles and evaluates structural candidates.",
      active_micro_skill_id: "ariadne-explore",
      evidentiary_rung: 5,
      baseline_prompt_tokens: 2800,
      input_pointers: ["TASK_PROMPT", "DOMAIN_CONTEXT", "WORKTREE_ROOT"],
      output_pointers: ["TASK_PROMPT", "DOMAIN_CONTEXT", "WORKTREE_ROOT", "PLAN_POINTER"],
      transitions: [
        {
          target_phase: "planning",
          condition: "ON_SUCCESS",
          required_output_pointers: [
            "TASK_PROMPT",
            "DOMAIN_CONTEXT",
            "WORKTREE_ROOT",
            "PLAN_POINTER",
          ],
        },
      ],
      invariants: ["Exploration must generate structurally distinct alternatives"],
    },
    {
      id: "planning",
      name: "Contract & Transition Planning",
      description:
        "Plans implementation waves, contract interfaces, and dependency chains.",
      active_micro_skill_id: "codebase-design",
      evidentiary_rung: 6,
      baseline_prompt_tokens: 3000,
      input_pointers: ["TASK_PROMPT", "DOMAIN_CONTEXT", "WORKTREE_ROOT", "PLAN_POINTER"],
      output_pointers: [
        "TASK_PROMPT",
        "DOMAIN_CONTEXT",
        "WORKTREE_ROOT",
        "PLAN_POINTER",
        "TARGET_PATHS",
      ],
      transitions: [
        {
          target_phase: "implementation",
          condition: "ON_SUCCESS",
          required_output_pointers: [
            "TASK_PROMPT",
            "DOMAIN_CONTEXT",
            "WORKTREE_ROOT",
            "PLAN_POINTER",
            "TARGET_PATHS",
          ],
        },
      ],
      invariants: ["Module seams must be deep and narrow"],
    },
    {
      id: "implementation",
      name: "Test-Driven Implementation",
      description: "Executes red-green-refactor cycles under strict isolation.",
      active_micro_skill_id: "tdd",
      evidentiary_rung: 7,
      baseline_prompt_tokens: 4000,
      input_pointers: [
        "TASK_PROMPT",
        "DOMAIN_CONTEXT",
        "WORKTREE_ROOT",
        "PLAN_POINTER",
        "TARGET_PATHS",
      ],
      output_pointers: [
        "TASK_PROMPT",
        "DOMAIN_CONTEXT",
        "WORKTREE_ROOT",
        "PLAN_POINTER",
        "TARGET_PATHS",
        "DIFF_RANGE",
      ],
      transitions: [
        {
          target_phase: "review",
          condition: "ON_SUCCESS",
          required_output_pointers: ["DIFF_RANGE", "TARGET_PATHS"],
        },
      ],
      invariants: ["All production changes must be accompanied by failing tests first"],
    },
    {
      id: "review",
      name: "Standards & Spec Code Review",
      description: "Performs parallel standards and specification conformance review.",
      active_micro_skill_id: "code-review",
      evidentiary_rung: 8,
      baseline_prompt_tokens: 2500,
      input_pointers: ["DIFF_RANGE", "TARGET_PATHS"],
      output_pointers: ["DIFF_RANGE", "TARGET_PATHS", "WORKTREE_ROOT"],
      transitions: [
        {
          target_phase: "validation",
          condition: "ON_SUCCESS",
          required_output_pointers: ["DIFF_RANGE", "TARGET_PATHS", "WORKTREE_ROOT"],
        },
        {
          target_phase: "implementation",
          condition: "ON_FALSIFICATION",
          required_output_pointers: ["DIFF_RANGE"],
        },
      ],
      invariants: ["Review must verify both spec conformance and code standards"],
    },
    {
      id: "validation",
      name: "Empirical Validation & Architectural Oracles",
      description: "Runs full test suites and architectural boundary oracles before landing.",
      active_micro_skill_id: "ariadne-validate",
      evidentiary_rung: 9,
      baseline_prompt_tokens: 1800,
      input_pointers: ["DIFF_RANGE", "TARGET_PATHS", "WORKTREE_ROOT"],
      output_pointers: ["DIFF_RANGE", "WORKTREE_ROOT"],
      transitions: [
        {
          target_phase: "implementation",
          condition: "ON_INVARIANT_BREACH",
          required_output_pointers: ["DIFF_RANGE"],
        },
      ],
      invariants: ["npm run test:arch must pass with zero violations"],
    },
  ];

  const provenance_digests: Record<string, PhaseProvenanceDigest> = {
    framing: {
      active_skill_id: "ariadne-frame",
      canonical_ast_hash: "sha256-default-framing-ast-v1",
      source_commit_sha: "head",
    },
    knowledge_diagnosis: {
      active_skill_id: "ariadne-diagnose",
      canonical_ast_hash: "sha256-default-diagnose-ast-v1",
      source_commit_sha: "head",
    },
    exploration: {
      active_skill_id: "ariadne-explore",
      canonical_ast_hash: "sha256-default-explore-ast-v1",
      source_commit_sha: "head",
    },
    planning: {
      active_skill_id: "codebase-design",
      canonical_ast_hash: "sha256-default-planning-ast-v1",
      source_commit_sha: "head",
    },
    implementation: {
      active_skill_id: "tdd",
      canonical_ast_hash: "sha256-default-implementation-ast-v1",
      source_commit_sha: "head",
    },
    review: {
      active_skill_id: "code-review",
      canonical_ast_hash: "sha256-default-review-ast-v1",
      source_commit_sha: "head",
    },
    validation: {
      active_skill_id: "ariadne-validate",
      canonical_ast_hash: "sha256-default-validation-ast-v1",
      source_commit_sha: "head",
    },
  };

  return {
    version: "1.0.0",
    schema_revision: "1.0.0",
    last_reweaved_at: "2026-10-19T12:00:00.000Z",
    phases,
    provenance_digests,
  };
}
