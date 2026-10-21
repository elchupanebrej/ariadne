import { z } from "zod";
import {
  ContextFallbackSchema,
  ContextPointerTypeSchema,
} from "../substrate/manifest-schema.js";

export const TRANSITION_CONDITIONS = [
  "ON_SUCCESS",
  "ON_FALSIFICATION",
  "ON_INVARIANT_BREACH",
  "ON_CHECKPOINT_RECOVERY",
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

const ThreadObjectRefSchema = z.object({
  kind: z.string().min(1),
  id: z.string().min(1),
  revision: z.string().regex(/^[a-f0-9]{64}$/, "Expected a lowercase SHA-256 revision"),
});

const ThreadPredicateNodeSchema: z.ZodType<unknown> = z.lazy(() => z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("constant"), value: z.boolean() }),
  z.object({ kind: z.literal("field_exists"), field: z.string().min(1) }),
  z.object({ kind: z.literal("equals"), field: z.string().min(1), value: z.unknown() }),
  z.object({ kind: z.literal("in"), field: z.string().min(1), values: z.array(z.unknown()) }),
  z.object({ kind: z.literal("and"), children: z.array(z.lazy(() => ThreadPredicateNodeSchema)).min(1) }),
  z.object({ kind: z.literal("or"), children: z.array(z.lazy(() => ThreadPredicateNodeSchema)).min(1) }),
  z.object({ kind: z.literal("not"), child: z.lazy(() => ThreadPredicateNodeSchema) }),
])) as z.ZodType<unknown>;

export const ThreadV3PhaseModeBindingSchema = z.object({
  mode_ref: ThreadObjectRefSchema,
  bundle_guard: ThreadPredicateNodeSchema,
  selection_guard: ThreadPredicateNodeSchema.optional(),
  typed_parameters: z.record(z.string(), z.string()),
});
export type ThreadV3PhaseModeBinding = z.infer<typeof ThreadV3PhaseModeBindingSchema>;

export const ThreadV3PhaseSchema = z.object({
  phase_id: z.string().min(1),
  instance_ref: ThreadObjectRefSchema,
  name: z.string().min(1),
  description: z.string(),
  bundle_ref: ThreadObjectRefSchema,
  definition_refs: z.array(ThreadObjectRefSchema).min(1),
  mode_bindings: z.array(ThreadV3PhaseModeBindingSchema).min(1),
  input_pointers: z.array(z.string().min(1)),
  output_pointers: z.array(z.string().min(1)),
  context_fallbacks: z.partialRecord(ContextPointerTypeSchema, ContextFallbackSchema).optional(),
  gate: z.object({ kind: MasterPathGateKindSchema, mandatory: z.boolean() }).optional(),
  claim_refs: z.array(z.string().min(1)),
});
export type ThreadV3Phase = z.infer<typeof ThreadV3PhaseSchema>;

export const ThreadV3TransitionSchema = z.object({
  from_phase: z.string().min(1),
  target_phase: z.string().min(1),
  condition: z.enum(["ON_SUCCESS", "ON_FALSIFICATION", "ON_INVARIANT_BREACH", "ON_CHECKPOINT_RECOVERY"]),
  guard_predicate: ThreadPredicateNodeSchema.optional(),
  required_output_pointers: z.array(z.string().min(1)),
});

export const ThreadV3BypassSchema = z.object({
  from_phase: z.string().min(1),
  target_phase: z.string().min(1),
  condition: z.enum(["ON_SUCCESS", "ON_FALSIFICATION", "ON_INVARIANT_BREACH", "ON_CHECKPOINT_RECOVERY"]),
  guard_predicate: ThreadPredicateNodeSchema,
  required_output_pointers: z.array(z.string().min(1)),
  bypassed_phase_ids: z.array(z.string().min(1)).min(1),
});

export const ThreadV3RecoverySchema = z.object({
  recovery_id: z.string().min(1),
  from_phase: z.string().min(1),
  target_phase: z.string().min(1),
  max_iterations: z.number().int().positive(),
  progress_condition: z.string().min(1),
  checkpoint_required: z.boolean(),
});

export const ThreadV3EvidenceSchema = z.object({
  scope: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("whole-workflow") }),
    z.object({ kind: z.literal("phase"), phase_id: z.string().min(1) }),
  ]),
  claim_ref: z.string().min(1),
  status: z.enum(["supported", "inconclusive"]),
  method: z.literal("universal-quality-trial"),
  trial_plan_refs: z.array(ThreadObjectRefSchema).min(1),
  receipt_refs: z.array(ThreadObjectRefSchema).min(1),
});

export const ThreadV3AlternativeSchema = z.object({
  candidate_ref: ThreadObjectRefSchema,
  name: z.string().min(1),
  relation_to_default: z.enum(["pareto-incomparable", "dominated-by-default", "pending"]),
  rationale: z.string().min(1),
});

export const MasterThreadManifestV3Schema = z.object({
  schema_revision: z.literal("3.0.0"),
  version: z.string().min(1),
  thread_ref: ThreadObjectRefSchema,
  selection_ref: ThreadObjectRefSchema,
  selected_candidate_ref: ThreadObjectRefSchema,
  task_domain: z.object({ id: z.string().min(1), description: z.string().min(1) }),
  source_revision_vector: z.array(z.object({ framework_id: z.string().min(1), revision: z.string().min(1) })).min(2),
  evidence_vector: z.array(ThreadV3EvidenceSchema).min(1),
  entry_phase_id: z.string().min(1),
  terminal_phase_ids: z.array(z.string().min(1)).min(1),
  phases: z.array(ThreadV3PhaseSchema).min(1),
  transitions: z.array(ThreadV3TransitionSchema),
  bypasses: z.array(ThreadV3BypassSchema),
  recovery_loops: z.array(ThreadV3RecoverySchema),
  retained_alternatives: z.array(ThreadV3AlternativeSchema),
}).superRefine((thread, context) => {
  const phaseIds = new Set<string>();
  for (const [index, phase] of thread.phases.entries()) {
    if (phaseIds.has(phase.phase_id)) {
      context.addIssue({ code: "custom", path: ["phases", index, "phase_id"], message: `Duplicate phase ID '${phase.phase_id}'` });
    }
    phaseIds.add(phase.phase_id);
  }
  if (!phaseIds.has(thread.entry_phase_id)) {
    context.addIssue({ code: "custom", path: ["entry_phase_id"], message: "Entry phase is not declared" });
  }
  if (new Set(thread.terminal_phase_ids).size !== thread.terminal_phase_ids.length) {
    context.addIssue({ code: "custom", path: ["terminal_phase_ids"], message: "Terminal phase IDs must be unique" });
  }
  for (const [index, terminalId] of thread.terminal_phase_ids.entries()) {
    if (!phaseIds.has(terminalId)) {
      context.addIssue({ code: "custom", path: ["terminal_phase_ids", index], message: `Unknown terminal phase '${terminalId}'` });
    }
  }
  for (const [collectionKey, collection] of [
    ["transitions", thread.transitions],
    ["bypasses", thread.bypasses],
    ["recovery_loops", thread.recovery_loops],
  ] as const) {
    for (const [index, edge] of collection.entries()) {
      if (!phaseIds.has(edge.from_phase)) {
        context.addIssue({ code: "custom", path: [collectionKey, index, "from_phase"], message: `Unknown source phase '${edge.from_phase}'` });
      }
      if (!phaseIds.has(edge.target_phase)) {
        context.addIssue({ code: "custom", path: [collectionKey, index, "target_phase"], message: `Unknown target phase '${edge.target_phase}'` });
      }
    }
  }
  for (const [index, bypass] of thread.bypasses.entries()) {
    for (const [skippedIndex, skipped] of bypass.bypassed_phase_ids.entries()) {
      if (!phaseIds.has(skipped)) {
        context.addIssue({ code: "custom", path: ["bypasses", index, "bypassed_phase_ids", skippedIndex], message: `Unknown bypassed phase '${skipped}'` });
      }
    }
  }
  for (const [index, evidence] of thread.evidence_vector.entries()) {
    if (evidence.scope.kind === "phase" && !phaseIds.has(evidence.scope.phase_id)) {
      context.addIssue({ code: "custom", path: ["evidence_vector", index, "scope", "phase_id"], message: `Unknown evidence phase '${evidence.scope.phase_id}'` });
    }
  }
});
export type MasterThreadManifestV3 = z.infer<typeof MasterThreadManifestV3Schema>;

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
