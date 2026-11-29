import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  prepareSemanticFidelityRequest,
  validateSemanticFidelitySubmission,
  evaluateDifferentialFidelity,
  buildFidelityVerificationReport,
  probeInstructionMutation,
  type SkillSemanticFidelityVerdict,
} from "../../src/metis/composition/fidelity-verification.js";
import { runComposeCommand } from "../../src/metis/cli/compose.js";
import type {
  RunStatus,
  SourceRealizationArtifactSet,
  WorkSubmission,
} from "../../src/metis/composition/types.js";
import type {
  BenchmarkExecutionTrace,
  BehavioralFidelityReport,
} from "../../src/metis/reconstruction/behavioral-oracle.js";

describe("S06 Verify Actual Source Realization Fidelity (Ticket 13)", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "ariadne-fidelity-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  function createSampleRealizationSet(): SourceRealizationArtifactSet {
    return {
      artifact_set_ref: "set-realizations-001",
      stage: "S05",
      stage_input_root: "a".repeat(64),
      bundle_set_root: "b".repeat(64),
      generator_version: "2.0.0",
      realizations: {
        "skill:superpowers:tdd": {
          source_skill_id: "skill:superpowers:tdd",
          framework_id: "superpowers",
          framework_slug: "superpowers",
          skill_name: "Test-Driven Development",
          facade_relative_path: "skills/tdd/SKILL.md",
          facade_content: "Facade for TDD",
          target_profile: "portable",
          bundle_refs: ["bundle:common:core-tdd", "bundle:common:testing-policy"],
          mode_bindings: {},
          delta_refs: [],
          context_mappings: {},
          aliases: ["tdd"],
          covered_obligations: ["ob:tdd:1", "ob:tdd:2"],
          content_hash: "c".repeat(64),
          byte_length: 500,
        },
        "skill:superpowers:code-review": {
          source_skill_id: "skill:superpowers:code-review",
          framework_id: "superpowers",
          framework_slug: "superpowers",
          skill_name: "Code Reviewer",
          facade_relative_path: "skills/code-review/SKILL.md",
          facade_content: "Facade for Code Review",
          target_profile: "portable",
          bundle_refs: ["bundle:common:review-guidelines"],
          mode_bindings: {},
          delta_refs: [],
          context_mappings: {},
          aliases: ["review"],
          covered_obligations: ["ob:cr:1"],
          content_hash: "d".repeat(64),
          byte_length: 600,
        },
        "skill:mattpocock:tdd": {
          source_skill_id: "skill:mattpocock:tdd",
          framework_id: "mattpocock-skills",
          framework_slug: "mattpocock-skills",
          skill_name: "TDD Flow",
          facade_relative_path: "skills/tdd/SKILL.md",
          facade_content: "Facade for Matt Pocock TDD",
          target_profile: "portable",
          bundle_refs: ["bundle:common:core-tdd"],
          mode_bindings: {},
          delta_refs: [],
          context_mappings: {},
          aliases: ["tdd-flow"],
          covered_obligations: ["ob:mp:tdd:1"],
          content_hash: "e".repeat(64),
          byte_length: 550,
        },
      },
      source_memberships: {
        superpowers: ["skill:superpowers:tdd", "skill:superpowers:code-review"],
        "mattpocock-skills": ["skill:mattpocock:tdd"],
      },
      provenance: {},
      output_memberships: [],
      created_at: new Date().toISOString(),
    };
  }

  function createSampleRunStatus(): RunStatus {
    return {
      run_id: "run-test-fidelity",
      run_revision: "rev-001",
      stage: "S05",
      status: "advanced",
      run_complete: false,
      approval_state: "unapproved",
      activation_state: "inactive",
      base_generation: "empty",
      sources: [],
      inventories: {},
      pending_obligations: [],
      stage_roots: {},
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  it("prepares and validates semantic fidelity review across all source skills (AC09, AC14)", () => {
    const runStatus = createSampleRunStatus();
    const realizationSet = createSampleRealizationSet();

    const request = prepareSemanticFidelityRequest(runStatus, realizationSet);
    expect(request.kind).toBe("realization-fidelity");
    expect(request.scope).toEqual([
      "skill:mattpocock:tdd",
      "skill:superpowers:code-review",
      "skill:superpowers:tdd",
    ]);

    // Valid submission with meaning, behavior, and constraints equivalence
    const validSubmission: WorkSubmission = {
      request_id: request.request_id,
      run_id: runStatus.run_id,
      run_revision: runStatus.run_revision,
      kind: "realization-fidelity",
      submitter_id: "external-judge-01",
      verdicts: {
        "skill:superpowers:tdd": {
          skill_id: "skill:superpowers:tdd",
          framework_id: "superpowers",
          verdict: "accept",
          aspects: {
            meaning_equivalent: true,
            behavior_equivalent: true,
            constraints_equivalent: true,
          },
          rationale: "Facade correctly delegates to common bundle without missing obligations",
          uncertainty: 0.05,
        },
        "skill:superpowers:code-review": {
          skill_id: "skill:superpowers:code-review",
          framework_id: "superpowers",
          verdict: "accept",
          aspects: {
            meaning_equivalent: true,
            behavior_equivalent: true,
            constraints_equivalent: true,
          },
          rationale: "Review criteria preserved",
          uncertainty: 0.02,
        },
        "skill:mattpocock:tdd": {
          skill_id: "skill:mattpocock:tdd",
          framework_id: "mattpocock-skills",
          verdict: "accept",
          aspects: {
            meaning_equivalent: true,
            behavior_equivalent: true,
            constraints_equivalent: true,
          },
          rationale: "Common TDD body satisfies Matt Pocock expectations",
          uncertainty: 0.04,
        },
      },
      rationale: "All three source realizations maintain full aspect fidelity",
      evidence_refs: ["ref:ast-diff"],
    };

    const valResult = validateSemanticFidelitySubmission(request, validSubmission);
    expect(valResult.valid).toBe(true);
    expect(Object.keys(valResult.verdicts)).toHaveLength(3);

    // Reject submission with missing aspects or foreign keys
    const invalidSubmission: WorkSubmission = {
      ...validSubmission,
      verdicts: {
        "skill:superpowers:tdd": {
          skill_id: "skill:superpowers:tdd",
          framework_id: "superpowers",
          verdict: "accept",
          rationale: "Missing aspects",
          uncertainty: 0.05,
        }, // missing aspects!
        "foreign-skill-id": {
          skill_id: "foreign-skill-id",
          framework_id: "unknown",
          verdict: "accept",
          aspects: { meaning_equivalent: true, behavior_equivalent: true, constraints_equivalent: true },
          rationale: "Foreign",
          uncertainty: 0.1,
        },
      },
    };

    const failResult = validateSemanticFidelitySubmission(request, invalidSubmission);
    expect(failResult.valid).toBe(false);
    expect(failResult.errors.some((e) => e.includes("MISSING_ASPECTS"))).toBe(true);
    expect(failResult.errors.some((e) => e.includes("FOREIGN_SCOPE_KEY"))).toBe(true);
  });

  it("evaluates differential A vs reconstructed A and B vs reconstructed B with strict fidelity thresholds", () => {
    // Baseline traces for framework A
    const baselineA: BenchmarkExecutionTrace[] = [
      {
        task_id: "task:tdd-1",
        outcome: "pass",
        tool_invocations: ["read_file", "write_test", "run_test", "edit_code", "run_test"],
        token_count: 2000,
        fatal_contract_violations: [],
      },
      {
        task_id: "task:tdd-2",
        outcome: "pass",
        tool_invocations: ["read_file", "edit_code", "run_test"],
        token_count: 1500,
        fatal_contract_violations: [],
      },
    ];

    // Passing reconstructed traces for framework A (pass rate delta >= -0.05, trajectory >= 0.85, tokens <= 1.15)
    const passingReconstructedA: BenchmarkExecutionTrace[] = [
      {
        task_id: "task:tdd-1",
        outcome: "pass",
        tool_invocations: ["read_file", "write_test", "run_test", "edit_code", "run_test"],
        token_count: 2050, // 2050 / 2000 = 1.025 (<= 1.15)
        fatal_contract_violations: [],
      },
      {
        task_id: "task:tdd-2",
        outcome: "pass",
        tool_invocations: ["read_file", "edit_code", "run_test"],
        token_count: 1550,
        fatal_contract_violations: [],
      },
    ];

    const reportA = evaluateDifferentialFidelity(baselineA, passingReconstructedA);
    expect(reportA.verdict).toBe("PASS");
    expect(reportA.metrics.pass_rate_delta).toBeGreaterThanOrEqual(-0.05);
    expect(reportA.metrics.trajectory_similarity).toBeGreaterThanOrEqual(0.85);
    expect(reportA.metrics.token_consumption_ratio).toBeLessThanOrEqual(1.15);
    expect(reportA.fatal_contract_violations).toHaveLength(0);

    // Failing reconstructed traces (e.g. fatal violation or trajectory diverged)
    const failingReconstructedA: BenchmarkExecutionTrace[] = [
      {
        task_id: "task:tdd-1",
        outcome: "fail", // Pass rate drops from 100% to 50% (delta = -0.50)
        tool_invocations: ["bash_rm_rf", "write_test"], // Trajectory diverged!
        token_count: 3500, // Token consumption ratio = 3500/2000 = 1.75 (> 1.15)
        fatal_contract_violations: ["Unpermitted filesystem modification outside worktree"],
      },
      {
        task_id: "task:tdd-2",
        outcome: "pass",
        tool_invocations: ["read_file", "edit_code", "run_test"],
        token_count: 1500,
        fatal_contract_violations: [],
      },
    ];

    const failReportA = evaluateDifferentialFidelity(baselineA, failingReconstructedA);
    expect(failReportA.verdict).toBe("FAIL");
    expect(failReportA.violations.some((v) => v.includes("pass rate regressed"))).toBe(true);
    expect(failReportA.violations.some((v) => v.includes("trajectory similarity"))).toBe(true);
    expect(failReportA.violations.some((v) => v.includes("above the 115% limit"))).toBe(true);
    expect(failReportA.violations.some((v) => v.includes("fatal contract violation"))).toBe(true);
  });

  it("prevents aggregate scores from hiding a failing individual source skill (AC14, D14)", () => {
    const realizationSet = createSampleRealizationSet();

    const semanticVerdicts: Record<string, SkillSemanticFidelityVerdict> = {
      // superpowers:tdd passes
      "skill:superpowers:tdd": {
        skill_id: "skill:superpowers:tdd",
        framework_id: "superpowers",
        verdict: "accept",
        aspects: { meaning_equivalent: true, behavior_equivalent: true, constraints_equivalent: true },
        rationale: "TDD matches",
        uncertainty: 0.05,
      },
      // superpowers:code-review FAILS!
      "skill:superpowers:code-review": {
        skill_id: "skill:superpowers:code-review",
        framework_id: "superpowers",
        verdict: "reject",
        aspects: { meaning_equivalent: false, behavior_equivalent: false, constraints_equivalent: true },
        rationale: "Checklist omitted security scanning step",
        uncertainty: 0.1,
      },
      // mattpocock passes
      "skill:mattpocock:tdd": {
        skill_id: "skill:mattpocock:tdd",
        framework_id: "mattpocock-skills",
        verdict: "accept",
        aspects: { meaning_equivalent: true, behavior_equivalent: true, constraints_equivalent: true },
        rationale: "Matt Pocock TDD matches",
        uncertainty: 0.05,
      },
    };

    const passingDiffReport: BehavioralFidelityReport = {
      verdict: "PASS",
      metrics: {
        baseline_pass_rate: 1.0,
        reconstructed_pass_rate: 1.0,
        pass_rate_delta: 0.0,
        outcome_parity_score: 1.0,
        trajectory_similarity: 1.0,
        baseline_token_count: 1000,
        reconstructed_token_count: 1050,
        token_consumption_ratio: 1.05,
      },
      matched_task_ids: ["t1"],
      unmatched_task_ids: [],
      fatal_contract_violations: [],
      violations: [],
      compared_at: new Date().toISOString(),
    };

    const report = buildFidelityVerificationReport({
      runId: "run-001",
      realizationSet,
      semanticVerdicts,
      differentialReportsByFramework: {
        superpowers: passingDiffReport,
        "mattpocock-skills": passingDiffReport,
      },
    });

    // superpowers stratum must be FAILED because code-review failed
    expect(report.strata_by_framework.superpowers.status).toBe("failed");
    expect(report.strata_by_framework.superpowers.failed_skills).toBe(1);
    expect(report.strata_by_framework.superpowers.passed_skills).toBe(1);

    // mattpocock stratum is PASSED
    expect(report.strata_by_framework["mattpocock-skills"].status).toBe("passed");

    // Overall verdict is FAIL despite 2 out of 3 passing
    expect(report.overall_verdict).toBe("FAIL");
    expect(report.strata_by_skill["skill:superpowers:code-review"].status).toBe("failed");
  });

  it("maps common body modifications to both affected dependent source skills (D09, AC09)", () => {
    const realizationSet = createSampleRealizationSet();
    const report = buildFidelityVerificationReport({
      runId: "run-001",
      realizationSet,
      semanticVerdicts: {},
      differentialReportsByFramework: {},
    });

    // "bundle:common:core-tdd" is shared by both superpowers:tdd and mattpocock:tdd
    const affectedSkills = report.common_body_dependency_map["bundle:common:core-tdd"];
    expect(affectedSkills).toBeDefined();
    expect(affectedSkills).toContain("skill:superpowers:tdd");
    expect(affectedSkills).toContain("skill:mattpocock:tdd");

    // Deleting or modifying bundle:common:core-tdd affects BOTH source frameworks!
    expect(new Set(affectedSkills).size).toBe(2);
  });

  it("detects lost source constraints through behavioral checker instruction mutation probe (AC15)", () => {
    const originalInstructions = [
      "1. Always write failing test before modifying implementation code (test-before-edit).",
      "2. Never leak secrets or token credentials in output artifacts.",
      "3. Run architecture boundary checks after source changes.",
    ];

    // Case A: Mutated instructions omits test-before-edit
    const mutatedWithoutTdd = [
      "1. Write implementation code first, then add tests if convenient.",
      "2. Never leak secrets or token credentials in output artifacts.",
      "3. Run architecture boundary checks after source changes.",
    ];

    const probe1 = probeInstructionMutation(originalInstructions, mutatedWithoutTdd, [
      "test-before-edit",
      "Never leak secrets",
    ]);
    expect(probe1.detected).toBe(true);
    expect(probe1.missingConstraints).toContain("test-before-edit");

    // Case B: Unmutated instructions preserves all required constraints
    const compliantInstructions = [...originalInstructions];
    const probe2 = probeInstructionMutation(originalInstructions, compliantInstructions, [
      "test-before-edit",
      "Never leak secrets",
    ]);
    expect(probe2.detected).toBe(false);
    expect(probe2.missingConstraints).toHaveLength(0);
  });

  it("integrates with ariadne metis compose CLI verify-fidelity command", async () => {
    const realizationSet = createSampleRealizationSet();
    const realPath = join(tempDir, "realizations.json");
    await writeFile(realPath, JSON.stringify(realizationSet, null, 2));

    const semanticVerdicts: Record<string, SkillSemanticFidelityVerdict> = {
      "skill:superpowers:tdd": {
        skill_id: "skill:superpowers:tdd",
        framework_id: "superpowers",
        verdict: "accept",
        aspects: { meaning_equivalent: true, behavior_equivalent: true, constraints_equivalent: true },
        rationale: "TDD ok",
        uncertainty: 0.05,
      },
      "skill:superpowers:code-review": {
        skill_id: "skill:superpowers:code-review",
        framework_id: "superpowers",
        verdict: "accept",
        aspects: { meaning_equivalent: true, behavior_equivalent: true, constraints_equivalent: true },
        rationale: "Review ok",
        uncertainty: 0.05,
      },
      "skill:mattpocock:tdd": {
        skill_id: "skill:mattpocock:tdd",
        framework_id: "mattpocock-skills",
        verdict: "accept",
        aspects: { meaning_equivalent: true, behavior_equivalent: true, constraints_equivalent: true },
        rationale: "Matt ok",
        uncertainty: 0.05,
      },
    };
    const semPath = join(tempDir, "semantic.json");
    await writeFile(semPath, JSON.stringify(semanticVerdicts, null, 2));

    const passingDiffReport: BehavioralFidelityReport = {
      verdict: "PASS",
      metrics: {
        baseline_pass_rate: 1.0,
        reconstructed_pass_rate: 1.0,
        pass_rate_delta: 0.0,
        outcome_parity_score: 1.0,
        trajectory_similarity: 1.0,
        baseline_token_count: 1000,
        reconstructed_token_count: 1020,
        token_consumption_ratio: 1.02,
      },
      matched_task_ids: ["t1"],
      unmatched_task_ids: [],
      fatal_contract_violations: [],
      violations: [],
      compared_at: new Date().toISOString(),
    };
    const diffReports = {
      superpowers: passingDiffReport,
      "mattpocock-skills": passingDiffReport,
    };
    const diffPath = join(tempDir, "diff.json");
    await writeFile(diffPath, JSON.stringify(diffReports, null, 2));

    const res = await runComposeCommand(
      [
        "verify-fidelity",
        "--run",
        "run-cli-001",
        "--realizations",
        realPath,
        "--semantic",
        semPath,
        "--differential",
        diffPath,
        "--json",
      ],
      { cwd: tempDir },
    );

    expect(res.exitCode).toBe(0);
    const json = JSON.parse(res.stdout);
    expect(json.status).toBe("success");
    expect(json.data.overall_verdict).toBe("PASS");
    expect(json.data.evaluated_frameworks).toEqual(["mattpocock-skills", "superpowers"]);
    expect(json.data.strata_by_framework.superpowers.status).toBe("passed");
    expect(json.data.strata_by_framework["mattpocock-skills"].status).toBe("passed");
  });
});
