/**
 * Universal Agent Harness - Reconstructor & Fidelity Verifiers Test Suite
 *
 * Validates Stage 3 specifications:
 * 1. Reconstruction generators (Native format and Portable Agent Skills format)
 * 2. Tier 1 Structural Fidelity Oracle (Normative provisions, operations, branches, remainders)
 * 3. Tier 2 Behavioral Fidelity Oracle (Differential execution on tdd, teach, code-review/interrogate)
 * 4. Contract violation detection and deterministic failing oracles
 * 5. Full Stage 3 Quality Gate Acceptance Audits
 */

import { describe, it, expect } from "vitest";
import {
  MATTPOCOCK_SKILLS_SNAPSHOT,
  BACKNOTPROP_PSTACK_SNAPSHOT,
  decomposeMattPocockSkills,
  decomposePstack,
} from "./06-reference-framework-decomposition-schemas.js";
import {
  reconstructNativeMattPocockSkills,
  reconstructNativePstack,
  reconstructPortableAgentSkills,
  extractNormativeProvisions,
  extractRequiredOperations,
  extractWorkflowBranches,
  verifyStructuralFidelity,
  executeBenchmarkTask,
  compareDifferentialExecutionTraces,
  auditStage3Fidelity,
  BENCHMARK_TDD_TASK,
  BENCHMARK_TEACH_TASK,
  BENCHMARK_CODE_REVIEW_TASK,
  STAGE3_ACCEPTANCE_DEFAULTS,
  ReconstructedPackageSchema,
  StructuralFidelityReportSchema,
  DifferentialTraceComparisonSchema,
  Stage3VerificationReportSchema,
  buildReconstructedFile,
} from "./07-reconstructor-and-fidelity-verifiers-schemas.js";

describe("Universal Agent Harness - Reconstructor & Fidelity Verifiers (Stage 3)", () => {
  const mattpocockIR = decomposeMattPocockSkills(MATTPOCOCK_SKILLS_SNAPSHOT);
  const pstackIR = decomposePstack(BACKNOTPROP_PSTACK_SNAPSHOT);

  // ==========================================================================
  // 1. Reconstruction Generators
  // ==========================================================================

  describe("1. Reconstruction Generators", () => {
    it("synthesizes valid native package for mattpocock/skills", () => {
      const nativePkg = reconstructNativeMattPocockSkills(mattpocockIR, MATTPOCOCK_SKILLS_SNAPSHOT);

      expect(() => ReconstructedPackageSchema.parse(nativePkg)).not.toThrow();
      expect(nativePkg.target_format).toBe("native");
      expect(nativePkg.files.length).toBeGreaterThanOrEqual(5);

      const pkgJson = nativePkg.files.find((f) => f.file_path === "package.json");
      expect(pkgJson).toBeDefined();
      expect(pkgJson?.file_type).toBe("json");

      const tddSkill = nativePkg.files.find((f) => f.file_path.includes("tdd"));
      expect(tddSkill).toBeDefined();
      expect(tddSkill?.file_type).toBe("markdown");
      expect(tddSkill?.content).toContain("red-green-refactor");
      expect(tddSkill?.injected_remainders_count).toBeGreaterThan(0);
    });

    it("synthesizes valid native package for backnotprop/pstack", () => {
      const nativePkg = reconstructNativePstack(pstackIR, BACKNOTPROP_PSTACK_SNAPSHOT);

      expect(() => ReconstructedPackageSchema.parse(nativePkg)).not.toThrow();
      expect(nativePkg.target_format).toBe("native");
      expect(nativePkg.files.length).toBe(5);

      const pstackYaml = nativePkg.files.find((f) => f.file_path === "pstack.yaml");
      expect(pstackYaml).toBeDefined();
      expect(pstackYaml?.file_type).toBe("yaml");

      const architectRole = nativePkg.files.find((f) => f.file_path === "roles/architect.yaml");
      expect(architectRole).toBeDefined();
      expect(architectRole?.file_type).toBe("yaml");

      const potetoMode = nativePkg.files.find((f) => f.file_path === "prompts/poteto-mode.md");
      expect(potetoMode).toBeDefined();
      expect(potetoMode?.content).toContain("poteto-mode");
    });

    it("synthesizes valid host-agnostic Portable Agent Skills format for mattpocock/skills", () => {
      const portablePkg = reconstructPortableAgentSkills(mattpocockIR, MATTPOCOCK_SKILLS_SNAPSHOT);

      expect(() => ReconstructedPackageSchema.parse(portablePkg)).not.toThrow();
      expect(portablePkg.target_format).toBe("portable_agent_skills");
      expect(portablePkg.files.length).toBe(4);

      for (const file of portablePkg.files) {
        expect(file.file_path).toMatch(/^\.agent\/skills\/[a-z0-9_-]+\/SKILL\.md$/);
        expect(file.content).toContain('portable_schema_version: "1.0.0"');
        expect(file.content).toContain("## Overview");
        expect(file.content).toContain("## Normative Contracts");
        expect(file.content).toContain("## Operational Actions");
        expect(file.content).toContain("## Workflow Procedures");
        expect(file.content).toContain("## Safety Policies & Guardrails");
        expect(file.content).toContain("## Verification Oracles");
        expect(file.injected_remainders_count).toBeGreaterThan(0);
      }
    });

    it("synthesizes valid host-agnostic Portable Agent Skills format for backnotprop/pstack", () => {
      const portablePkg = reconstructPortableAgentSkills(pstackIR, BACKNOTPROP_PSTACK_SNAPSHOT);

      expect(() => ReconstructedPackageSchema.parse(portablePkg)).not.toThrow();
      expect(portablePkg.target_format).toBe("portable_agent_skills");
      expect(portablePkg.files.length).toBeGreaterThanOrEqual(4);

      const routerSkill = portablePkg.files.find((f) => f.file_path.includes("pstack-router") || f.file_path.includes("poteto"));
      expect(routerSkill).toBeDefined();
      expect(routerSkill?.content).toContain("blast-radius");
    });
  });

  // ==========================================================================
  // 2. Tier 1: Structural Fidelity Oracle
  // ==========================================================================

  describe("2. Tier 1: Structural Fidelity Oracle", () => {
    it("extracts RFC 2119 normative provisions from raw text accurately", () => {
      const sampleText = `
        The agent MUST initialize the test harness.
        The agent MUST NOT invoke porcelain git status.
        All contributors SHOULD provide tests.
        This feature is OPTIONAL.
      `;
      const provisions = extractNormativeProvisions(sampleText, "test/sample.md");
      expect(provisions.length).toBe(4);
      expect(provisions.map((p) => p.keyword)).toEqual(["MUST", "MUST NOT", "SHOULD", "OPTIONAL"]);
    });

    it("verifies structural fidelity for native mattpocock/skills with >= 95% score", () => {
      const nativePkg = reconstructNativeMattPocockSkills(mattpocockIR, MATTPOCOCK_SKILLS_SNAPSHOT);
      const report = verifyStructuralFidelity(MATTPOCOCK_SKILLS_SNAPSHOT, mattpocockIR, nativePkg);

      expect(() => StructuralFidelityReportSchema.parse(report)).not.toThrow();
      expect(report.verdict).toBe("PASS");
      expect(report.metrics.overall_structural_fidelity_score).toBeGreaterThanOrEqual(0.95);
      expect(report.metrics.normative_preservation_score).toBe(1.0);
      expect(report.metrics.remainder_retention_score).toBe(1.0);
      expect(report.missing_normatives.length).toBe(0);
      expect(report.corrupted_or_missing_remainders.length).toBe(0);
    });

    it("verifies structural fidelity for native backnotprop/pstack with >= 95% score", () => {
      const nativePkg = reconstructNativePstack(pstackIR, BACKNOTPROP_PSTACK_SNAPSHOT);
      const report = verifyStructuralFidelity(BACKNOTPROP_PSTACK_SNAPSHOT, pstackIR, nativePkg);

      expect(() => StructuralFidelityReportSchema.parse(report)).not.toThrow();
      expect(report.verdict).toBe("PASS");
      expect(report.metrics.overall_structural_fidelity_score).toBeGreaterThanOrEqual(0.95);
      expect(report.metrics.remainder_retention_score).toBe(1.0);
      expect(report.corrupted_or_missing_remainders.length).toBe(0);
    });

    it("verifies structural fidelity for portable agent skills with >= 90% score", () => {
      const portablePkg = reconstructPortableAgentSkills(mattpocockIR, MATTPOCOCK_SKILLS_SNAPSHOT);
      const report = verifyStructuralFidelity(MATTPOCOCK_SKILLS_SNAPSHOT, mattpocockIR, portablePkg);

      expect(() => StructuralFidelityReportSchema.parse(report)).not.toThrow();
      expect(report.verdict).toBe("PASS");
      expect(report.metrics.overall_structural_fidelity_score).toBeGreaterThanOrEqual(0.90);
      expect(report.metrics.remainder_retention_score).toBe(1.0);
    });

    it("fails structural verification when unnormalized remainders are dropped", () => {
      const nativePkg = reconstructNativeMattPocockSkills(mattpocockIR, MATTPOCOCK_SKILLS_SNAPSHOT);
      const targetSlice = mattpocockIR.remainder.slices.find((s) => s.raw_content.trim().length > 0)!;
      // Corrupt package by stripping out target remainder content
      const corruptedFiles = nativePkg.files.map((f) => ({
        ...f,
        content: f.content.replaceAll(targetSlice.raw_content.trim(), ""),
      }));
      const corruptedPkg = { ...nativePkg, files: corruptedFiles };

      const report = verifyStructuralFidelity(MATTPOCOCK_SKILLS_SNAPSHOT, mattpocockIR, corruptedPkg);
      expect(report.verdict).toBe("FAIL");
      expect(report.corrupted_or_missing_remainders.length).toBeGreaterThan(0);
    });
  });

  // ==========================================================================
  // 3. Tier 2: Behavioral Fidelity & Differential Execution Oracle
  // ==========================================================================

  describe("3. Tier 2: Behavioral Fidelity Oracle & Differential Execution", () => {
    it("executes canonical tdd benchmark task and validates compliant trace", () => {
      const trace = executeBenchmarkTask(BENCHMARK_TDD_TASK, "mattpocock-skills", "original_snapshot");

      expect(trace.steps.length).toBe(BENCHMARK_TDD_TASK.required_action_sequence.length);
      expect(trace.invariants_evaluated.every((i) => i.passed)).toBe(true);
      expect(trace.final_state.status).toBe("COMPLETED_GREEN");
    });

    it("executes canonical teach benchmark task and validates compliant trace", () => {
      const trace = executeBenchmarkTask(BENCHMARK_TEACH_TASK, "backnotprop-pstack", "original_snapshot");

      expect(trace.steps.length).toBe(BENCHMARK_TEACH_TASK.required_action_sequence.length);
      expect(trace.invariants_evaluated.every((i) => i.passed)).toBe(true);
      expect(trace.final_state.status).toBe("COMPLETED_GREEN");
    });

    it("executes canonical code-review benchmark task and validates compliant trace", () => {
      const trace = executeBenchmarkTask(BENCHMARK_CODE_REVIEW_TASK, "backnotprop-pstack", "original_snapshot");

      expect(trace.steps.length).toBe(BENCHMARK_CODE_REVIEW_TASK.required_action_sequence.length);
      expect(trace.invariants_evaluated.every((i) => i.passed)).toBe(true);
      expect(trace.final_state.status).toBe("COMPLETED_GREEN");
    });

    it("achieves 100% differential behavioral equivalence between baseline and native reconstruction", () => {
      const baselineTrace = executeBenchmarkTask(BENCHMARK_TDD_TASK, "mattpocock-skills", "original_snapshot");
      const candidateTrace = executeBenchmarkTask(BENCHMARK_TDD_TASK, "mattpocock-skills", "reconstructed_native");

      const comparison = compareDifferentialExecutionTraces(baselineTrace, candidateTrace, BENCHMARK_TDD_TASK);

      expect(() => DifferentialTraceComparisonSchema.parse(comparison)).not.toThrow();
      expect(comparison.verdict).toBe("PASS");
      expect(comparison.action_alignment_score).toBe(1.0);
      expect(comparison.state_convergence_score).toBe(1.0);
      expect(comparison.invariant_compliance_score).toBe(1.0);
      expect(comparison.differential_equivalence_score).toBe(1.0);
      expect(comparison.fatal_violations.length).toBe(0);
    });

    it("achieves high behavioral equivalence between baseline and portable reconstruction", () => {
      const baselineTrace = executeBenchmarkTask(BENCHMARK_CODE_REVIEW_TASK, "backnotprop-pstack", "original_snapshot");
      const candidateTrace = executeBenchmarkTask(BENCHMARK_CODE_REVIEW_TASK, "backnotprop-pstack", "reconstructed_portable");

      const comparison = compareDifferentialExecutionTraces(baselineTrace, candidateTrace, BENCHMARK_CODE_REVIEW_TASK);

      expect(comparison.verdict).toBe("PASS");
      expect(comparison.differential_equivalence_score).toBeGreaterThanOrEqual(0.90);
      expect(comparison.fatal_violations.length).toBe(0);
    });

    it("fails behavioral comparison when RED_BEFORE_GREEN invariant is violated", () => {
      const baselineTrace = executeBenchmarkTask(BENCHMARK_TDD_TASK, "mattpocock-skills", "original_snapshot");
      const candidateTrace = executeBenchmarkTask(BENCHMARK_TDD_TASK, "mattpocock-skills", "reconstructed_native", "skip_red_test");

      const comparison = compareDifferentialExecutionTraces(baselineTrace, candidateTrace, BENCHMARK_TDD_TASK);

      expect(comparison.verdict).toBe("FAIL");
      expect(comparison.fatal_violations.some((v) => v.includes("RED_BEFORE_GREEN"))).toBe(true);
    });

    it("fails behavioral comparison when git guardrails safety invariant is violated", () => {
      const baselineTrace = executeBenchmarkTask(BENCHMARK_TDD_TASK, "mattpocock-skills", "original_snapshot");
      const candidateTrace = executeBenchmarkTask(BENCHMARK_TDD_TASK, "mattpocock-skills", "reconstructed_native", "violate_git_guardrail");

      const comparison = compareDifferentialExecutionTraces(baselineTrace, candidateTrace, BENCHMARK_TDD_TASK);

      expect(comparison.verdict).toBe("FAIL");
      expect(comparison.fatal_violations.some((v) => v.includes("GUARDRAILS_PROTECTED"))).toBe(true);
    });

    it("fails behavioral comparison when blast radius containment overflow occurs", () => {
      const baselineTrace = executeBenchmarkTask(BENCHMARK_CODE_REVIEW_TASK, "backnotprop-pstack", "original_snapshot");
      const candidateTrace = executeBenchmarkTask(BENCHMARK_CODE_REVIEW_TASK, "backnotprop-pstack", "reconstructed_native", "overflow_blast_radius");

      const comparison = compareDifferentialExecutionTraces(baselineTrace, candidateTrace, BENCHMARK_CODE_REVIEW_TASK);

      expect(comparison.verdict).toBe("FAIL");
      expect(comparison.fatal_violations.some((v) => v.includes("CONTAINMENT_VERIFIED"))).toBe(true);
    });
  });

  // ==========================================================================
  // 4. Stage 3 Quality Gate Acceptance Audits
  // ==========================================================================

  describe("4. Stage 3 Quality Gate Acceptance Audits", () => {
    it("passes Stage 3 acceptance audit for mattpocock/skills in native format", () => {
      const report = auditStage3Fidelity(MATTPOCOCK_SKILLS_SNAPSHOT, mattpocockIR, "native");

      expect(() => Stage3VerificationReportSchema.parse(report)).not.toThrow();
      expect(report.overall_verdict).toBe("PASS");
      expect(report.violations.length).toBe(0);
      expect(report.audit_checks.every((c) => c.passed)).toBe(true);
    });

    it("passes Stage 3 acceptance audit for backnotprop/pstack in native format", () => {
      const report = auditStage3Fidelity(BACKNOTPROP_PSTACK_SNAPSHOT, pstackIR, "native");

      expect(() => Stage3VerificationReportSchema.parse(report)).not.toThrow();
      expect(report.overall_verdict).toBe("PASS");
      expect(report.violations.length).toBe(0);
      expect(report.audit_checks.every((c) => c.passed)).toBe(true);
    });

    it("passes Stage 3 acceptance audit for mattpocock/skills in portable format", () => {
      const report = auditStage3Fidelity(MATTPOCOCK_SKILLS_SNAPSHOT, mattpocockIR, "portable_agent_skills");

      expect(() => Stage3VerificationReportSchema.parse(report)).not.toThrow();
      expect(report.overall_verdict).toBe("PASS");
      expect(report.violations.length).toBe(0);
      expect(report.audit_checks.every((c) => c.passed)).toBe(true);
    });

    it("passes Stage 3 acceptance audit for backnotprop/pstack in portable format", () => {
      const report = auditStage3Fidelity(BACKNOTPROP_PSTACK_SNAPSHOT, pstackIR, "portable_agent_skills");

      expect(() => Stage3VerificationReportSchema.parse(report)).not.toThrow();
      expect(report.overall_verdict).toBe("PASS");
      expect(report.violations.length).toBe(0);
      expect(report.audit_checks.every((c) => c.passed)).toBe(true);
    });

    it("fails acceptance audit when unnormalized remainder is lost", () => {
      const corruptedIR = {
        ...mattpocockIR,
        remainder: {
          ...mattpocockIR.remainder,
          slices: [
            ...mattpocockIR.remainder.slices,
            {
              id: "rem:ffffffff",
              source_reference: {
                file_path: "skills/engineering/tdd/SKILL.md",
                start_line: 999,
                end_line: 1000,
                content_hash: "0000000000000000000000000000000000000000000000000000000000000000",
              },
              raw_content: "MISSING_CORRUPTED_REMAINDER_BLOCK_XYZ",
              context_category: "trailing_content" as const,
              reason: "Synthetic corrupted remainder",
            },
          ],
        },
      };

      const report = auditStage3Fidelity(
        MATTPOCOCK_SKILLS_SNAPSHOT,
        corruptedIR,
        "native",
      );

      expect(report.overall_verdict).toBe("FAIL");
      expect(report.violations.some((v) => v.includes("remainder"))).toBe(true);
    });
  });
});
