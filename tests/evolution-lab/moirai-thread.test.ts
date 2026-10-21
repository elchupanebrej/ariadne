import { describe, it, expect } from "vitest";
import {
  TRANSITION_CONDITIONS,
  TransitionConditionSchema,
  MasterPhaseTransitionRuleSchema,
  MasterPhaseDefinitionSchema,
  PhaseProvenanceDigestSchema,
  MasterThreadManifestSchema,
  CandidatePhaseEvaluationSchema,
  DisplacementDecisionSchema,
  createDefaultMasterThreadManifest,
  evaluateCandidateDisplacement,
  validateContractChainability,
  reweaveMasterThread,
  type MasterPhaseDefinition,
  type MasterThreadManifest,
  type CandidatePhaseEvaluation,
} from "../../src/evolution-lab/reconstruction/index.js";

describe("Moirai Golden Path Schemas", () => {
  it("validates transition conditions enumeration", () => {
    expect(TRANSITION_CONDITIONS).toEqual([
      "ON_SUCCESS",
      "ON_FALSIFICATION",
      "ON_INVARIANT_BREACH",
      "ON_CHECKPOINT_RECOVERY",
    ]);

    for (const cond of TRANSITION_CONDITIONS) {
      expect(TransitionConditionSchema.parse(cond)).toBe(cond);
    }
    expect(() => TransitionConditionSchema.parse("ON_UNKNOWN")).toThrow();
  });

  it("validates MasterPhaseTransitionRuleSchema", () => {
    const validRule = {
      target_phase: "knowledge_diagnosis",
      condition: "ON_SUCCESS",
      required_output_pointers: ["TASK_PROMPT", "DOMAIN_CONTEXT"],
    };

    const parsed = MasterPhaseTransitionRuleSchema.parse(validRule);
    expect(parsed.target_phase).toBe("knowledge_diagnosis");
    expect(parsed.condition).toBe("ON_SUCCESS");
    expect(parsed.required_output_pointers).toEqual(["TASK_PROMPT", "DOMAIN_CONTEXT"]);

    // Fails on invalid pointer type
    expect(() =>
      MasterPhaseTransitionRuleSchema.parse({
        ...validRule,
        required_output_pointers: ["INVALID_POINTER"],
      }),
    ).toThrow();
  });

  it("validates MasterPhaseDefinitionSchema and constraints", () => {
    const validPhase: MasterPhaseDefinition = {
      id: "framing",
      name: "Problem Framing",
      description: "Define system invariants",
      active_micro_skill_id: "ariadne-frame",
      evidentiary_rung: 4,
      input_pointers: ["TASK_PROMPT"],
      output_pointers: ["TASK_PROMPT", "DOMAIN_CONTEXT"],
      transitions: [
        {
          target_phase: "knowledge_diagnosis",
          condition: "ON_SUCCESS",
          required_output_pointers: ["TASK_PROMPT", "DOMAIN_CONTEXT"],
        },
      ],
      invariants: ["Must not specify implementation mechanisms"],
    };

    const parsed = MasterPhaseDefinitionSchema.parse(validPhase);
    expect(parsed.id).toBe("framing");
    expect(parsed.evidentiary_rung).toBe(4);

    // Evidentiary rung must be between 1 and 10
    expect(() =>
      MasterPhaseDefinitionSchema.parse({
        ...validPhase,
        evidentiary_rung: 0,
      }),
    ).toThrow();
    expect(() =>
      MasterPhaseDefinitionSchema.parse({
        ...validPhase,
        evidentiary_rung: 11,
      }),
    ).toThrow();
  });

  it("validates MasterThreadManifestSchema and default helper", () => {
    const defaultManifest = createDefaultMasterThreadManifest();
    const parsed = MasterThreadManifestSchema.parse(defaultManifest);

    expect(parsed.schema_revision).toBe("2.0.0");
    expect(parsed.version).toBe("2.0.0");
    expect(parsed.phases.length).toBeGreaterThanOrEqual(5);

    // Verify provenance digests exist for every phase in default manifest
    for (const phase of parsed.phases) {
      expect(parsed.provenance_digests[phase.id]).toBeDefined();
      expect(parsed.provenance_digests[phase.id].active_skill_id).toBe(phase.active_micro_skill_id);
      expect(parsed.provenance_digests[phase.id].canonical_ast_hash).toBeDefined();
      expect(parsed.provenance_digests[phase.id].source_commit_sha).toBeDefined();
    }
  });
});

describe("Moirai local replacement stability policy", () => {
  const incumbent: MasterPhaseDefinition = {
    id: "implementation",
    name: "Test-Driven Implementation",
    description: "TDD Red-Green-Refactor cycles",
    active_micro_skill_id: "tdd-monolith",
    evidentiary_rung: 3,
    baseline_prompt_tokens: 4000,
    input_pointers: ["TASK_PROMPT", "TARGET_PATHS"],
    output_pointers: ["DIFF_RANGE", "TARGET_PATHS"],
    transitions: [
      {
        target_phase: "review",
        condition: "ON_SUCCESS",
        required_output_pointers: ["DIFF_RANGE"],
      },
    ],
    invariants: ["Tests must fail before implementation"],
  };

  it("does not let a higher declared rung bypass the local token stability threshold", () => {
    const candidate: CandidatePhaseEvaluation = {
      phase_id: "implementation",
      candidate_skill_id: "tdd-formal-verification",
      evidentiary_rung: 7, // 7 > 3
      talos_pass_rate: 1.0,
      prompt_tokens_measured: 5500, // Higher declared rung does not bypass worse local cost.
    };

    const decision = evaluateCandidateDisplacement(candidate, incumbent);
    expect(decision.displaced).toBe(false);
    expect(decision.reason).toBe("INSUFFICIENT_TOKEN_SAVINGS_AFTER_GATES");
    expect(decision.token_delta).toBe(-0.375);
    expect(decision.epistemic_delta).toBe(4);
  });

  it("allows a lower declared rung only when the local token stability threshold is met", () => {
    const candidate: CandidatePhaseEvaluation = {
      phase_id: "implementation",
      candidate_skill_id: "quick-hack",
      evidentiary_rung: 2, // 2 < 3
      talos_pass_rate: 1.0,
      prompt_tokens_measured: 500,
    };

    const decision = evaluateCandidateDisplacement(candidate, incumbent);
    expect(decision.displaced).toBe(true);
    expect(decision.reason).toBe("HYSTERESIS_THRESHOLD_EXCEEDED");
    expect(decision.token_delta).toBe(0.875);
    expect(decision.epistemic_delta).toBe(-1);
  });

  it("does not treat missing comparable token measurements as zero cost", () => {
    const candidate: CandidatePhaseEvaluation = {
      phase_id: "implementation",
      candidate_skill_id: "unmeasured-candidate",
      evidentiary_rung: 10,
      talos_pass_rate: 1,
    };

    const decision = evaluateCandidateDisplacement(candidate, {
      ...incumbent,
      baseline_prompt_tokens: undefined,
      prompt_tokens: undefined,
    });

    expect(decision.displaced).toBe(false);
    expect(decision.reason).toBe("COMPARABLE_TOKEN_EVIDENCE_REQUIRED");
  });

  it("strictly rejects candidate when Talos test suite pass rate is below 1.0", () => {
    const candidateHigherRung: CandidatePhaseEvaluation = {
      phase_id: "implementation",
      candidate_skill_id: "unstable-verifier",
      evidentiary_rung: 8,
      talos_pass_rate: 0.95, // Talos failure
      prompt_tokens_measured: 2000,
    };

    const decision = evaluateCandidateDisplacement(candidateHigherRung, incumbent);
    expect(decision.displaced).toBe(false);
    expect(decision.reason).toBe("TALOS_TEST_SUITE_FAILED");

    const candidateParity: CandidatePhaseEvaluation = {
      phase_id: "implementation",
      candidate_skill_id: "unstable-token-saver",
      evidentiary_rung: 3,
      talos_pass_rate: 0.8,
      prompt_tokens_measured: 2000,
    };

    const decisionParity = evaluateCandidateDisplacement(candidateParity, incumbent);
    expect(decisionParity.displaced).toBe(false);
    expect(decisionParity.reason).toBe("TALOS_TEST_SUITE_FAILED");
  });

  it("displaces a locally comparable candidate when prompt token savings meet the 15% threshold", () => {
    // 4000 -> 3200 = 800 tokens saved = 20% savings (Delta = 0.20 >= 0.15)
    const candidate20Percent: CandidatePhaseEvaluation = {
      phase_id: "implementation",
      candidate_skill_id: "tdd-pointer-flow",
      evidentiary_rung: 3,
      talos_pass_rate: 1.0,
      prompt_tokens_measured: 3200,
    };

    const decision = evaluateCandidateDisplacement(candidate20Percent, incumbent);
    expect(decision.displaced).toBe(true);
    expect(decision.reason).toBe("HYSTERESIS_THRESHOLD_EXCEEDED");
    expect(decision.token_delta).toBe(0.2);

    // Exact 15% boundary: 4000 -> 3400 (Delta = 0.15)
    const candidateExact15: CandidatePhaseEvaluation = {
      phase_id: "implementation",
      candidate_skill_id: "tdd-exact-15",
      evidentiary_rung: 3,
      talos_pass_rate: 1.0,
      prompt_tokens_measured: 3400,
    };

    const decision15 = evaluateCandidateDisplacement(candidateExact15, incumbent);
    expect(decision15.displaced).toBe(true);
    expect(decision15.reason).toBe("HYSTERESIS_THRESHOLD_EXCEEDED");
    expect(decision15.token_delta).toBe(0.15);
  });

  it("rejects a locally comparable candidate when prompt token savings are below 15% threshold", () => {
    // 4000 -> 3700 = 300 tokens saved = 7.5% savings (Delta = 0.075 < 0.15)
    const candidate7Percent: CandidatePhaseEvaluation = {
      phase_id: "implementation",
      candidate_skill_id: "tdd-slight-tune",
      evidentiary_rung: 3,
      talos_pass_rate: 1.0,
      prompt_tokens_measured: 3700,
    };

    const decision = evaluateCandidateDisplacement(candidate7Percent, incumbent);
    expect(decision.displaced).toBe(false);
    expect(decision.reason).toBe("INSUFFICIENT_TOKEN_SAVINGS_AFTER_GATES");
    expect(decision.token_delta).toBe(0.075);

    // Negative savings: 4000 -> 4500 (candidate consumes more tokens)
    const candidateWorse: CandidatePhaseEvaluation = {
      phase_id: "implementation",
      candidate_skill_id: "tdd-bloated",
      evidentiary_rung: 3,
      talos_pass_rate: 1.0,
      prompt_tokens_measured: 4500,
    };

    const decisionWorse = evaluateCandidateDisplacement(candidateWorse, incumbent);
    expect(decisionWorse.displaced).toBe(false);
    expect(decisionWorse.reason).toBe("INSUFFICIENT_TOKEN_SAVINGS_AFTER_GATES");
  });
});

describe("Contract Chainability Invariant Validation", () => {
  it("validates default canonical master thread manifest passes contract chainability", () => {
    const defaultManifest = createDefaultMasterThreadManifest();
    const result = validateContractChainability(defaultManifest.phases);

    expect(result.valid).toBe(true);
    expect(result.violations).toHaveLength(0);
  });

  it("detects missing context pointer requirements between adjacent phases", () => {
    const invalidPhases: MasterPhaseDefinition[] = [
      {
        id: "phase_a",
        name: "Phase A",
        description: "Produces only TASK_PROMPT",
        active_micro_skill_id: "skill-a",
        evidentiary_rung: 4,
        input_pointers: ["TASK_PROMPT"],
        output_pointers: ["TASK_PROMPT"],
        transitions: [
          {
            target_phase: "phase_b",
            condition: "ON_SUCCESS",
            required_output_pointers: ["TASK_PROMPT"],
          },
        ],
        invariants: [],
      },
      {
        id: "phase_b",
        name: "Phase B",
        description: "Requires DIFF_RANGE which was never output by Phase A",
        active_micro_skill_id: "skill-b",
        evidentiary_rung: 5,
        input_pointers: ["DIFF_RANGE"], // Missing!
        output_pointers: ["DIFF_RANGE", "TARGET_PATHS"],
        transitions: [],
        invariants: [],
      },
    ];

    const result = validateContractChainability(invalidPhases);
    expect(result.valid).toBe(false);
    expect(result.violations.some((v) => v.includes("DIFF_RANGE"))).toBe(true);
  });

  it("verifies transitive accumulation of context pointers across pipeline progression", () => {
    const chainedPhases: MasterPhaseDefinition[] = [
      {
        id: "phase_1",
        name: "Phase 1",
        description: "Outputs TASK_PROMPT",
        active_micro_skill_id: "skill-1",
        evidentiary_rung: 2,
        input_pointers: ["TASK_PROMPT"],
        output_pointers: ["TASK_PROMPT", "DOMAIN_CONTEXT"],
        transitions: [
          {
            target_phase: "phase_2",
            condition: "ON_SUCCESS",
            required_output_pointers: ["TASK_PROMPT"],
          },
        ],
        invariants: [],
      },
      {
        id: "phase_2",
        name: "Phase 2",
        description: "Outputs PLAN_POINTER",
        active_micro_skill_id: "skill-2",
        evidentiary_rung: 3,
        input_pointers: ["TASK_PROMPT"],
        output_pointers: ["PLAN_POINTER"],
        transitions: [
          {
            target_phase: "phase_3",
            condition: "ON_SUCCESS",
            required_output_pointers: ["PLAN_POINTER"],
          },
        ],
        invariants: [],
      },
      {
        id: "phase_3",
        name: "Phase 3",
        description: "Requires DOMAIN_CONTEXT (from phase 1) and PLAN_POINTER (from phase 2)",
        active_micro_skill_id: "skill-3",
        evidentiary_rung: 4,
        input_pointers: ["DOMAIN_CONTEXT", "PLAN_POINTER"], // Both transitively available
        output_pointers: ["DIFF_RANGE"],
        transitions: [],
        invariants: [],
      },
    ];

    const result = validateContractChainability(chainedPhases);
    expect(result.valid).toBe(true);
    expect(result.violations).toHaveLength(0);
  });

  it("detects transition to non-existent target phase", () => {
    const brokenTargetPhases: MasterPhaseDefinition[] = [
      {
        id: "phase_1",
        name: "Phase 1",
        description: "Transitions to non-existent phase",
        active_micro_skill_id: "skill-1",
        evidentiary_rung: 2,
        input_pointers: ["TASK_PROMPT"],
        output_pointers: ["TASK_PROMPT"],
        transitions: [
          {
            target_phase: "ghost_phase",
            condition: "ON_SUCCESS",
            required_output_pointers: ["TASK_PROMPT"],
          },
        ],
        invariants: [],
      },
    ];

    const result = validateContractChainability(brokenTargetPhases);
    expect(result.valid).toBe(false);
    expect(result.violations.some((v) => v.includes("ghost_phase"))).toBe(true);
  });

  it("detects topological cycle in forward transitions", () => {
    const cyclicPhases: MasterPhaseDefinition[] = [
      {
        id: "phase_a",
        name: "Phase A",
        description: "A -> B",
        active_micro_skill_id: "skill-a",
        evidentiary_rung: 2,
        input_pointers: ["TASK_PROMPT"],
        output_pointers: ["TASK_PROMPT"],
        transitions: [
          {
            target_phase: "phase_b",
            condition: "ON_SUCCESS",
            required_output_pointers: ["TASK_PROMPT"],
          },
        ],
        invariants: [],
      },
      {
        id: "phase_b",
        name: "Phase B",
        description: "B -> A (Cycle!)",
        active_micro_skill_id: "skill-b",
        evidentiary_rung: 2,
        input_pointers: ["TASK_PROMPT"],
        output_pointers: ["TASK_PROMPT"],
        transitions: [
          {
            target_phase: "phase_a",
            condition: "ON_SUCCESS",
            required_output_pointers: ["TASK_PROMPT"],
          },
        ],
        invariants: [],
      },
    ];

    const result = validateContractChainability(cyclicPhases);
    expect(result.valid).toBe(false);
    expect(result.violations.some((v) => v.toLowerCase().includes("cycle"))).toBe(true);
  });
});

describe("Moirai Dynamic Thread Re-weaving", () => {
  it("re-weaves a higher-rung candidate only when it clears local token hysteresis", () => {
    const manifest = createDefaultMasterThreadManifest();
    const candidate: CandidatePhaseEvaluation = {
      phase_id: "framing",
      candidate_skill_id: "deep-epistemic-frame",
      evidentiary_rung: 8, // higher than default 4
      talos_pass_rate: 1.0,
      prompt_tokens_measured: 1200,
      canonical_ast_hash: "sha256-ast-deep-frame",
      source_commit_sha: "c0ffee123456",
    };

    const result = reweaveMasterThread(manifest, candidate);
    expect(result.success).toBe(true);
    expect(result.reweaved).toBe(true);
    expect(result.reason).toBe("HYSTERESIS_THRESHOLD_EXCEEDED");
    expect(result.manifest.version).toBe("2.0.1");
    expect(result.displaced_skill_id).toBe("ariadne-frame");
    expect(result.promoted_skill_id).toBe("deep-epistemic-frame");

    // Phase definition updated
    const updatedFraming = result.manifest.phases.find((p) => p.id === "framing");
    expect(updatedFraming?.active_micro_skill_id).toBe("deep-epistemic-frame");
    expect(updatedFraming?.evidentiary_rung).toBe(8);

    // Provenance digest updated
    const digest = result.manifest.provenance_digests["framing"];
    expect(digest.active_skill_id).toBe("deep-epistemic-frame");
    expect(digest.canonical_ast_hash).toBe("sha256-ast-deep-frame");
    expect(digest.source_commit_sha).toBe("c0ffee123456");

    // Manifest still valid schema
    expect(MasterThreadManifestSchema.parse(result.manifest)).toBeDefined();
  });

  it("preserves a review gate when a replacement phase omits gate metadata", () => {
    const manifest = createDefaultMasterThreadManifest();
    const review = manifest.phases.find((phase) => phase.id === "review")!;
    const replacement = { ...review };
    delete replacement.gate;
    const result = reweaveMasterThread(manifest, {
      phase_id: "review",
      candidate_skill_id: "stronger-review",
      evidentiary_rung: 10,
      talos_pass_rate: 1,
      prompt_tokens_measured: 2000,
      candidate_phase: {
        ...replacement,
        active_micro_skill_id: "stronger-review",
        evidentiary_rung: 10,
      },
    });

    expect(result.reweaved).toBe(true);
    expect(result.manifest.phases.find((phase) => phase.id === "review")?.gate).toEqual(
      review.gate,
    );
  });

  it("successfully re-weaves master thread at parity when token savings exceed 15%", () => {
    const manifest = createDefaultMasterThreadManifest();
    const incumbentPlanning = manifest.phases.find((p) => p.id === "planning")!;

    const candidate: CandidatePhaseEvaluation = {
      phase_id: "planning",
      candidate_skill_id: "streamlined-planning",
      evidentiary_rung: incumbentPlanning.evidentiary_rung,
      talos_pass_rate: 1.0,
      incumbent_tokens: 3000,
      prompt_tokens_measured: 2400, // 20% savings
      canonical_ast_hash: "sha256-streamlined-plan",
      source_commit_sha: "deadbeef0000",
    };

    const result = reweaveMasterThread(manifest, candidate);
    expect(result.success).toBe(true);
    expect(result.reweaved).toBe(true);
    expect(result.reason).toBe("HYSTERESIS_THRESHOLD_EXCEEDED");
    expect(result.manifest.version).toBe("2.0.1");

    const updated = result.manifest.phases.find((p) => p.id === "planning");
    expect(updated?.active_micro_skill_id).toBe("streamlined-planning");
  });

  it("refuses to mutate master manifest when candidate is rejected by hysteresis", () => {
    const manifest = createDefaultMasterThreadManifest();
    const incumbentPlanning = manifest.phases.find((p) => p.id === "planning")!;

    const candidate: CandidatePhaseEvaluation = {
      phase_id: "planning",
      candidate_skill_id: "marginal-planning",
      evidentiary_rung: incumbentPlanning.evidentiary_rung,
      talos_pass_rate: 1.0,
      incumbent_tokens: 3000,
      prompt_tokens_measured: 2850, // 5% savings (< 15%)
    };

    const result = reweaveMasterThread(manifest, candidate);
    expect(result.success).toBe(false);
    expect(result.reweaved).toBe(false);
    expect(result.reason).toBe("INSUFFICIENT_TOKEN_SAVINGS_AFTER_GATES");
    expect(result.manifest.version).toBe("2.0.0"); // Manifest unmodified
  });

  it("refuses to re-weave when candidate breaks contract chainability", () => {
    const manifest = createDefaultMasterThreadManifest();

    // Candidate proposes replacing framing but strips out DOMAIN_CONTEXT output
    // which is needed downstream
    const candidate: CandidatePhaseEvaluation = {
      phase_id: "framing",
      candidate_skill_id: "defective-frame",
      evidentiary_rung: 9, // Higher rung
      talos_pass_rate: 1.0,
      incumbent_tokens: 1500,
      prompt_tokens_measured: 1200,
      candidate_phase: {
        id: "framing",
        name: "Broken Framing",
        description: "Does not produce DOMAIN_CONTEXT",
        active_micro_skill_id: "defective-frame",
        evidentiary_rung: 9,
        input_pointers: ["TASK_PROMPT"],
        output_pointers: ["TASK_PROMPT"], // Missing DOMAIN_CONTEXT!
        transitions: [
          {
            target_phase: "knowledge_diagnosis",
            condition: "ON_SUCCESS",
            required_output_pointers: ["TASK_PROMPT"],
          },
        ],
        invariants: [],
      },
    };

    const result = reweaveMasterThread(manifest, candidate);
    expect(result.success).toBe(false);
    expect(result.reweaved).toBe(false);
    expect(result.reason).toBe("BROKEN_CONTEXT_CHAIN");
    expect(result.violations && result.violations.length > 0).toBe(true);
    expect(result.manifest.version).toBe("2.0.0"); // Untouched
  });
});
