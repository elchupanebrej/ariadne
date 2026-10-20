export const RECOMMENDATION_CONFORMANCE_V1 = {
  version: "1.0.0",
  cases: {
    gate_failure: {
      approved_skill_ids: ["approved"],
      rejected: [
        ["failed", "gate-failed"],
        ["incomplete", "gate-attestation-incomplete"],
        ["untested", "skill-not-attested"],
      ],
    },
    incomplete_catalog_attestation: { must_fail_closed: true },
    hard_mismatches: {
      recommended_skill_id: "eligible",
      excluded: [
        ["contract-mismatch", "contract-requirement-unsatisfied"],
        ["runtime-mismatch", "required-host-capability-unavailable"],
        ["task-mismatch", "hard-task-mismatch"],
      ],
    },
    soft_differences_and_weak_evidence: {
      eligible_skill_id: "soft",
      partial_task_capabilities: ["bug-fix"],
      missing_contract_preferences: ["input:DOMAIN_CONTEXT"],
      missing_runtime_preferences: ["browser"],
      runtime_listed_as_compatible: false,
      evidence_claim: {
        claim_id: "bug-fix-correctness",
        rung: 3,
        ladder_method: "Example-Based Unit Tests",
      },
    },
    pareto_dominance: {
      frontier_skill_ids: ["dominant"],
      dominant_skill_id: "dominant",
      dominated_skill_ids: ["dominated"],
    },
    incomparable_shortlist: {
      frontier_skill_ids: ["stronger-evidence", "stronger-fit"],
    },
    claim_scoped_evidence: {
      unassessed_claim: { claim_id: "bug-fix-correctness", status: "unassessed" },
    },
    targeted_clarification: {
      changing_question_id: "document-type",
      irrelevant_question_has_no_prompt: true,
    },
  },
} as const;
