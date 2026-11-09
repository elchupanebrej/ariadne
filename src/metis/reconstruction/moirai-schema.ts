import { z } from "zod";
import {
  ContextFallbackSchema,
  ContextPointerTypeSchema,
} from "../substrate/manifest-schema.js";

export const TRANSITION_CONDITIONS = [
  "ON_SUCCESS",
  "ON_FALSIFICATION",
  "ON_INVARIANT_BREACH",
] as const;
export const TransitionConditionSchema = z.enum(TRANSITION_CONDITIONS);
export type TransitionCondition = z.infer<typeof TransitionConditionSchema>;

export const MASTER_PATH_GATE_KINDS = ["review", "validation"] as const;
export const MasterPathGateKindSchema = z.enum(MASTER_PATH_GATE_KINDS);
export type MasterPathGateKind = z.infer<typeof MasterPathGateKindSchema>;

export const GATE_APPLICABILITY = ["applicable", "not_applicable", "unknown"] as const;
export const GateApplicabilitySchema = z.enum(GATE_APPLICABILITY);
export type GateApplicability = z.infer<typeof GateApplicabilitySchema>;

export const MasterPhaseGateSchema = z.object({
  kind: MasterPathGateKindSchema,
  applicability: GateApplicabilitySchema.default("unknown"),
});
export type MasterPhaseGate = z.infer<typeof MasterPhaseGateSchema>;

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
  context_fallbacks: z.record(z.string(), ContextFallbackSchema).optional(),
  gate: MasterPhaseGateSchema.optional(),
  transitions: z.array(MasterPhaseTransitionRuleSchema),
  invariants: z.array(z.string()).default([]),
  baseline_prompt_tokens: z.number().nonnegative().optional(),
  prompt_tokens: z.number().nonnegative().optional(),
});
export type MasterPhaseDefinition = z.infer<typeof MasterPhaseDefinitionSchema>;

export const MasterPhaseBypassRuleSchema = z.object({
  from_phase: z.string().min(1),
  target_phase: z.string().min(1),
  condition: TransitionConditionSchema,
  required_output_pointers: z.array(ContextPointerTypeSchema),
  bypassed_phase_ids: z.array(z.string().min(1)).min(1),
});
export type MasterPhaseBypassRule = z.infer<typeof MasterPhaseBypassRuleSchema>;

export const PhaseProvenanceDigestSchema = z.object({
  active_skill_id: z.string().min(1),
  canonical_ast_hash: z.string().min(1),
  source_commit_sha: z.string().min(1),
});
export type PhaseProvenanceDigest = z.infer<typeof PhaseProvenanceDigestSchema>;

export const MasterThreadManifestSchema = z.object({
  version: z.string().min(1),
  schema_revision: z.literal("2.0.0"),
  last_reweaved_at: z.string().datetime(),
  entry_phase_id: z.string().min(1),
  phases: z.array(MasterPhaseDefinitionSchema).min(1),
  bypasses: z.array(MasterPhaseBypassRuleSchema).default([]),
  provenance_digests: z.record(z.string(), PhaseProvenanceDigestSchema),
}).superRefine((manifest, context) => {
  const phaseIds = new Set<string>();
  for (const phase of manifest.phases) {
    if (phaseIds.has(phase.id)) {
      context.addIssue({
        code: "custom",
        path: ["phases"],
        message: `Duplicate phase ID "${phase.id}"`,
      });
    }
    phaseIds.add(phase.id);
  }

  if (!phaseIds.has(manifest.entry_phase_id)) {
    context.addIssue({
      code: "custom",
      path: ["entry_phase_id"],
      message: `Entry phase "${manifest.entry_phase_id}" is not declared`,
    });
  }

  for (const [phaseIndex, phase] of manifest.phases.entries()) {
    for (const pointer of Object.keys(phase.context_fallbacks ?? {})) {
      if (!ContextPointerTypeSchema.safeParse(pointer).success) {
        context.addIssue({
          code: "custom",
          path: ["phases", phaseIndex, "context_fallbacks", pointer],
          message: `Unknown context pointer fallback key "${pointer}"`,
        });
      }
    }
    for (const [transitionIndex, transition] of phase.transitions.entries()) {
      if (!phaseIds.has(transition.target_phase)) {
        context.addIssue({
          code: "custom",
          path: ["phases", phaseIndex, "transitions", transitionIndex, "target_phase"],
          message: `Transition target "${transition.target_phase}" is not declared`,
        });
      }
      for (const pointer of transition.required_output_pointers) {
        if (!phase.output_pointers.includes(pointer)) {
          context.addIssue({
            code: "custom",
            path: ["phases", phaseIndex, "transitions", transitionIndex, "required_output_pointers"],
            message: `Phase "${phase.id}" does not declare required output "${pointer}"`,
          });
        }
      }
    }
  }

  for (const [bypassIndex, bypass] of manifest.bypasses.entries()) {
    if (!phaseIds.has(bypass.from_phase)) {
      context.addIssue({
        code: "custom",
        path: ["bypasses", bypassIndex, "from_phase"],
        message: `Bypass source "${bypass.from_phase}" is not declared`,
      });
    }
    if (!phaseIds.has(bypass.target_phase)) {
      context.addIssue({
        code: "custom",
        path: ["bypasses", bypassIndex, "target_phase"],
        message: `Bypass target "${bypass.target_phase}" is not declared`,
      });
    }
    if (bypass.from_phase === bypass.target_phase) {
      context.addIssue({
        code: "custom",
        path: ["bypasses", bypassIndex],
        message: "A bypass must move to a different phase",
      });
    }
    if (new Set(bypass.bypassed_phase_ids).size !== bypass.bypassed_phase_ids.length) {
      context.addIssue({
        code: "custom",
        path: ["bypasses", bypassIndex, "bypassed_phase_ids"],
        message: "A bypass cannot list the same skipped phase more than once",
      });
    }
    for (const skippedPhaseId of bypass.bypassed_phase_ids) {
      if (!phaseIds.has(skippedPhaseId)) {
        context.addIssue({
          code: "custom",
          path: ["bypasses", bypassIndex, "bypassed_phase_ids"],
          message: `Bypassed phase "${skippedPhaseId}" is not declared`,
        });
      }
      if (skippedPhaseId === bypass.from_phase || skippedPhaseId === bypass.target_phase) {
        context.addIssue({
          code: "custom",
          path: ["bypasses", bypassIndex, "bypassed_phase_ids"],
          message: "A bypass cannot list its source or target as skipped",
        });
      }
    }
    const source = manifest.phases.find((phase) => phase.id === bypass.from_phase);
    for (const pointer of bypass.required_output_pointers) {
      if (source && !source.output_pointers.includes(pointer)) {
        context.addIssue({
          code: "custom",
          path: ["bypasses", bypassIndex, "required_output_pointers"],
          message: `Bypass source "${bypass.from_phase}" does not declare required output "${pointer}"`,
        });
      }
    }
  }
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
      context_fallbacks: { DOMAIN_CONTEXT: "PROMPT_USER" },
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
      gate: { kind: "review", applicability: "unknown" },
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
      gate: { kind: "validation", applicability: "unknown" },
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
    version: "2.0.0",
    schema_revision: "2.0.0",
    last_reweaved_at: "2026-10-19T12:00:00.000Z",
    entry_phase_id: "framing",
    phases,
    bypasses: [],
    provenance_digests,
  };
}
