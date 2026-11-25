// Downstream navigation regression: consumes a prepared Thread; this cannot count as empty-state synthesis acceptance.
import { describe, expect, it } from "vitest";
import {
  buildSkillCatalog,
  type SkillCatalogCandidateInput,
} from "../../src/metis/navigation/candidate-catalog.js";
import { recommendSkill } from "../../src/metis/navigation/recommendation.js";
import { RECOMMENDATION_CONFORMANCE_V1 } from "../fixtures/skill-navigation/recommendation-conformance-v1.js";

const GATE_NAMES = [
  "SCHEMA_AND_AST_GATE",
  "KAHN_DAG_CHAINABILITY_GATE",
  "B7_AUTONOMOUS_TESTS_GATE",
  "ARCHITECTURE_ORACLE_AND_BENCHMARK_GATE",
] as const;

function candidate(
  id: string,
  overrides: Partial<SkillCatalogCandidateInput> = {},
): SkillCatalogCandidateInput {
  return {
    manifest: {
      name: id,
      description: `Skill for ${id}`,
      version: "1.0.0",
      tools: ["shell"],
      compatibility: ["codex"],
      canonical_basis_dimensions: [],
      context_in: [],
      context_out: [],
      dependencies: [],
      scripts: [],
      references: [],
      provenance: {
        canonical_ast_hash: `hash-${id}`,
        primary_source: `fixture:${id}`,
        lineage_sources: [],
      },
    },
    gate_attestation: {
      attestation_id: "11111111-1111-4111-8111-111111111111",
      session_id: "22222222-2222-4222-8222-222222222222",
      evaluated_at: "2026-10-20T12:00:00.000Z",
      all_gates_passed: true,
      gates: GATE_NAMES.map((gate_name) => ({
        gate_name,
        passed: true,
        duration_ms: 1,
        assertions_evaluated: 1,
        violations: [],
      })),
      tested_skills: [id],
      thread_evidentiary_rung: 7,
      hysteresis_delta: null,
    },
    task_capabilities: ["bug-fix"],
    preferred_host_capabilities: [],
    verification_evidence: [],
    ...overrides,
  };
}

function task(overrides: Record<string, unknown> = {}) {
  return {
    task_capabilities: [{ id: "bug-fix", importance: "required" as const }],
    required_context_inputs: [],
    required_context_outputs: [],
    required_dependencies: [],
    required_modes: [],
    preferred_context_inputs: [],
    preferred_context_outputs: [],
    preferred_dependencies: [],
    preferred_modes: [],
    verification_claims: [],
    host: { runtime_id: "codex", capabilities: ["shell"] },
    clarifications: [],
    ...overrides,
  };
}

describe("skill recommendation conformance v1", () => {
  it("uses a versioned fixed conformance set", () => {
    expect(RECOMMENDATION_CONFORMANCE_V1.version).toBe("1.0.0");
    expect(Object.keys(RECOMMENDATION_CONFORMANCE_V1.cases)).toHaveLength(8);
  });

  it("keeps only gate-passed, skill-attested candidates in the catalog", () => {
    const failed = candidate("failed", {
      gate_attestation: {
        ...candidate("failed").gate_attestation,
        all_gates_passed: false,
        gates: candidate("failed").gate_attestation.gates.map((gate) => ({
          ...gate,
          passed: gate.gate_name !== "B7_AUTONOMOUS_TESTS_GATE",
        })),
      },
    });
    const untested = candidate("untested", {
      gate_attestation: {
        ...candidate("untested").gate_attestation,
        tested_skills: [],
      },
    });
    const incomplete = candidate("incomplete", {
      gate_attestation: {
        ...candidate("incomplete").gate_attestation,
        gates: candidate("incomplete").gate_attestation.gates.slice(0, -1),
      },
    });
    const catalog = buildSkillCatalog([candidate("approved"), failed, untested, incomplete]);

    expect(catalog.skills.map((skill) => skill.skill_id)).toEqual(
      RECOMMENDATION_CONFORMANCE_V1.cases.gate_failure.approved_skill_ids,
    );
    expect(catalog.rejected.map((item) => [item.skill_id, item.reason])).toEqual([
      ...RECOMMENDATION_CONFORMANCE_V1.cases.gate_failure.rejected,
    ]);
  });

  it("fails closed when a caller supplies a catalog without the complete gate attestation", () => {
    const catalog = buildSkillCatalog([candidate("approved")]);
    const invalidCatalog = {
      ...catalog,
      skills: catalog.skills.map((skill) => ({
        ...skill,
        gate_state: { ...skill.gate_state, gates: { SCHEMA_AND_AST_GATE: true as const } },
      })),
    };

    if (RECOMMENDATION_CONFORMANCE_V1.cases.incomplete_catalog_attestation.must_fail_closed) {
      expect(() => recommendSkill(invalidCatalog, task())).toThrow();
    }
  });

  it("excludes hard task, explicit contract, and unavailable runtime mismatches", () => {
    const catalog = buildSkillCatalog([
      candidate("task-mismatch", { task_capabilities: ["docs"] }),
      candidate("contract-mismatch", {
        manifest: {
          ...candidate("contract-mismatch").manifest,
          context_in: [],
        },
      }),
      candidate("runtime-mismatch", {
        manifest: {
          ...candidate("runtime-mismatch").manifest,
          tools: ["shell", "browser"],
          context_in: [{ type: "DOMAIN_CONTEXT", required: true }],
        },
      }),
      candidate("eligible", {
        manifest: {
          ...candidate("eligible").manifest,
          context_in: [{ type: "DOMAIN_CONTEXT", required: true }],
        },
      }),
    ]);
    const result = recommendSkill(catalog, task({
      required_context_inputs: ["DOMAIN_CONTEXT"],
      host: { runtime_id: "codex", capabilities: ["shell"] },
    }));

    expect(result.recommendation?.skill_id).toBe(
      RECOMMENDATION_CONFORMANCE_V1.cases.hard_mismatches.recommended_skill_id,
    );
    expect(result.excluded.map((item) => [item.skill_id, item.reason])).toEqual([
      ...RECOMMENDATION_CONFORMANCE_V1.cases.hard_mismatches.excluded,
    ]);
  });

  it("keeps partial fit, soft contract/runtime differences, and weak evidence eligible", () => {
    const soft = candidate("soft", {
      task_capabilities: ["bug-fix"],
      manifest: {
        ...candidate("soft").manifest,
        compatibility: ["claude-code"],
        context_in: [],
      },
      preferred_host_capabilities: ["browser"],
      verification_evidence: [
        {
          claim_id: "bug-fix-correctness",
          rung: 3,
          evidence_refs: ["tests/bug-fix.test.ts"],
        },
      ],
    });
    const catalog = buildSkillCatalog([soft]);
    const result = recommendSkill(catalog, task({
      task_capabilities: [
        { id: "bug-fix", importance: "desired" },
        { id: "write-tests", importance: "desired" },
      ],
      preferred_context_inputs: ["DOMAIN_CONTEXT"],
      verification_claims: ["bug-fix-correctness"],
      host: { runtime_id: "codex", capabilities: ["shell"] },
    }));

    expect(result.outcome).toBe("recommend");
    expect(result.recommendation?.skill_id).toBe(
      RECOMMENDATION_CONFORMANCE_V1.cases.soft_differences_and_weak_evidence.eligible_skill_id,
    );
    expect(result.candidates[0]?.criteria.task_fit.covered).toEqual(
      RECOMMENDATION_CONFORMANCE_V1.cases.soft_differences_and_weak_evidence.partial_task_capabilities,
    );
    expect(result.candidates[0]?.criteria.contract_compatibility.missing_preferences).toEqual([
      ...RECOMMENDATION_CONFORMANCE_V1.cases.soft_differences_and_weak_evidence.missing_contract_preferences,
    ]);
    expect(result.candidates[0]?.criteria.runtime_compatibility.missing_preferences).toEqual([
      ...RECOMMENDATION_CONFORMANCE_V1.cases.soft_differences_and_weak_evidence.missing_runtime_preferences,
    ]);
    expect(result.candidates[0]?.criteria.runtime_compatibility.runtime_listed_as_compatible).toBe(
      RECOMMENDATION_CONFORMANCE_V1.cases.soft_differences_and_weak_evidence.runtime_listed_as_compatible,
    );
    expect(result.candidates[0]?.criteria.verification_evidence.claims[0]).toMatchObject(
      RECOMMENDATION_CONFORMANCE_V1.cases.soft_differences_and_weak_evidence.evidence_claim,
    );
  });

  it("uses Pareto dominance without a scalar or lexicographic score", () => {
    const dominant = candidate("dominant", {
      task_capabilities: ["bug-fix", "write-tests"],
      preferred_host_capabilities: ["git"],
      verification_evidence: [
        { claim_id: "quality", rung: 6, evidence_refs: ["contract.test.ts"] },
      ],
    });
    const dominated = candidate("dominated", {
      task_capabilities: ["bug-fix"],
      preferred_host_capabilities: [],
      verification_evidence: [
        { claim_id: "quality", rung: 3, evidence_refs: ["unit.test.ts"] },
      ],
    });
    const catalog = buildSkillCatalog([dominated, dominant]);
    const result = recommendSkill(catalog, task({
      task_capabilities: [
        { id: "bug-fix", importance: "required" },
        { id: "write-tests", importance: "desired" },
      ],
      verification_claims: ["quality"],
      host: { runtime_id: "codex", capabilities: ["shell", "git"] },
    }));

    expect(result.frontier_skill_ids).toEqual(
      RECOMMENDATION_CONFORMANCE_V1.cases.pareto_dominance.frontier_skill_ids,
    );
    expect(result.candidates.find((item) => item.skill_id === "dominant")?.dominates).toEqual([
      ...RECOMMENDATION_CONFORMANCE_V1.cases.pareto_dominance.dominated_skill_ids,
    ]);
  });

  it("returns a shortlist for incomparable candidates", () => {
    const strongerFit = candidate("stronger-fit", {
      task_capabilities: ["bug-fix", "write-tests"],
      verification_evidence: [
        { claim_id: "quality", rung: 3, evidence_refs: ["unit.test.ts"] },
      ],
    });
    const strongerEvidence = candidate("stronger-evidence", {
      task_capabilities: ["bug-fix"],
      verification_evidence: [
        { claim_id: "quality", rung: 6, evidence_refs: ["contract.test.ts"] },
      ],
    });
    const result = recommendSkill(
      buildSkillCatalog([strongerFit, strongerEvidence]),
      task({
        task_capabilities: [
          { id: "bug-fix", importance: "required" },
          { id: "write-tests", importance: "desired" },
        ],
        verification_claims: ["quality"],
        host: { runtime_id: "codex", capabilities: ["shell"] },
      }),
    );

    expect(result.outcome).toBe("shortlist");
    expect(result.frontier_skill_ids).toEqual(
      RECOMMENDATION_CONFORMANCE_V1.cases.incomparable_shortlist.frontier_skill_ids,
    );
    expect(result.recommendation).toBeUndefined();
  });

  it("describes only explicit claim-scoped ladder rungs and leaves missing evidence unassessed", () => {
    const candidateWithNoLadderEvidence = candidate("unassessed", {
      verification_evidence: [],
    });
    const result = recommendSkill(
      buildSkillCatalog([candidateWithNoLadderEvidence]),
      task({
        verification_claims: ["bug-fix-correctness"],
        host: { runtime_id: "codex", capabilities: ["shell"] },
      }),
    );

    expect(result.outcome).toBe("recommend");
    expect(result.candidates[0]?.criteria.verification_evidence.claims).toEqual([
      RECOMMENDATION_CONFORMANCE_V1.cases.claim_scoped_evidence.unassessed_claim,
    ]);
  });

  it("asks only when alternative answers can change the Pareto frontier", () => {
    const skillA = candidate("skill-a", { task_capabilities: ["base", "api-docs"] });
    const skillB = candidate("skill-b", { task_capabilities: ["base", "user-guide"] });
    const catalog = buildSkillCatalog([skillA, skillB]);
    const question = {
      question_id: "document-type",
      question: "Which documentation output do you need?",
      options: [
        { option_id: "api", label: "API reference", add_task_capabilities: ["api-docs"] },
        { option_id: "guide", label: "User guide", add_task_capabilities: ["user-guide"] },
      ],
    };
    const result = recommendSkill(catalog, task({
      task_capabilities: [{ id: "base", importance: "required" }],
      clarifications: [question],
      host: { runtime_id: "codex", capabilities: ["shell"] },
    }));
    const irrelevant = recommendSkill(catalog, task({
      task_capabilities: [{ id: "base", importance: "required" }],
      clarifications: [{
        ...question,
        options: [
          { option_id: "same-a", label: "Option A", add_task_capabilities: ["api-docs"] },
          { option_id: "same-b", label: "Option B", add_task_capabilities: ["api-docs"] },
        ],
      }],
      host: { runtime_id: "codex", capabilities: ["shell"] },
    }));

    expect(result.clarification?.question_id).toBe(
      RECOMMENDATION_CONFORMANCE_V1.cases.targeted_clarification.changing_question_id,
    );
    expect(irrelevant.clarification === undefined).toBe(
      RECOMMENDATION_CONFORMANCE_V1.cases.targeted_clarification.irrelevant_question_has_no_prompt,
    );
  });
});
