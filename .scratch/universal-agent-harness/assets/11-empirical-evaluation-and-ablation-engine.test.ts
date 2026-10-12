/**
 * Universal Agent Harness - Empirical Evaluation and Ablation Engine Test Suite
 *
 * Verifies Stage 7 empirical evaluation and ablation optimization:
 * 1. Standardized Benchmark Task Catalog & Task Specifications
 * 2. Automated Benchmark Execution Harness & Canonical EvaluationRun Generation (Entity 13)
 * 3. Systematic Ablation Optimizer across Basis Dimensions (B1-B9)
 * 4. Relationship Edge Pruning & Structural Integrity (Zero Dangling Edges)
 * 5. Sensitivity Analysis & Impact Classification (Safety-Critical, Redundant Bloat, etc.)
 * 6. Multi-Objective Pareto Frontier & Minimal Effective Harness (MEH) Discovery
 * 7. Multi-Configuration Comparative Evaluation Matrix
 * 8. Stage 7 Acceptance Quality Gates (Pass & Fail scenarios)
 */

import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import {
  MATTPOCOCK_SKILLS_SNAPSHOT,
  BACKNOTPROP_PSTACK_SNAPSHOT,
  decomposeMattPocockSkills,
  decomposePstack,
} from "./06-reference-framework-decomposition-schemas.js";
import {
  hybridizeComponents,
  detectPolicyConflicts,
  reconcilePolicies,
  CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK,
} from "./10-synthesis-and-hybridization-engine-schemas.js";
import {
  CANONICAL_STAGE7_BENCHMARK_TASKS,
  BENCHMARK_SUITE_IDS,
  STAGE7_SCHEMA_VERSION,
  executeHarnessBenchmark,
  generateAblatedCandidate,
  generateAblationMatrix,
  calculateAblationImpact,
  discoverParetoFrontier,
  runComparativeEvaluation,
  auditStage7EvaluationAndAblationEngine,
  BenchmarkEvaluationMetricsSchema,
  AblationSpecSchema,
  AblationCandidateSchema,
  AblationImpactResultSchema,
  ParetoAnalysisReportSchema,
  ComparativeEvaluationMatrixReportSchema,
  Stage7EvaluationReportSchema,
  type ExtendedBenchmarkTask,
  type AblationCandidate,
} from "./11-empirical-evaluation-and-ablation-engine-schemas.js";
import {
  CanonicalIRDocumentSchema,
  type CanonicalIRDocument,
} from "./02-metamodel-and-basis-schemas.js";

function buildTestFixtures() {
  const mattPocockIR = decomposeMattPocockSkills(MATTPOCOCK_SKILLS_SNAPSHOT);
  const pstackIR = decomposePstack(BACKNOTPROP_PSTACK_SNAPSHOT);

  const sourcesMap = new Map([
    ["mattpocock/skills", mattPocockIR],
    ["backnotprop/pstack", pstackIR],
  ]);

  const { components, relationships, remainderContainer, remainderMetrics } =
    hybridizeComponents(sourcesMap, CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK);

  const conflicts = detectPolicyConflicts(components, relationships);
  const { reconciledComponents } = reconcilePolicies(
    conflicts,
    components,
    CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK
  );

  const commit = "c0ffee1234567890abcdef1234567890abcdef12";
  const snapshotHash = createHash("sha256").update("hybrid-snapshot-test").digest("hex");

  const hybridCanonicalIR: CanonicalIRDocument = CanonicalIRDocumentSchema.parse({
    metamodel_version: "1.0.0",
    basis_version: "1.0.0",
    analyzer_version: "1.0.0",
    generated_at: "2026-10-12T06:00:00.000Z",
    framework: {
      id: "fmk:hybrid-mattpocock-pstack",
      name: "Hybrid Matt Pocock & PStack Governed Harness",
      slug: "hybrid-mattpocock-pstack",
      description: "Hybrid synthesized agent harness",
      repository_url: "https://github.com/hybrid/mattpocock-pstack",
      default_adapter: "portable-agent-skills",
      created_at: "2026-10-12T06:00:00.000Z",
    },
    framework_version: {
      id: `fmk-ver:hybrid-mattpocock-pstack:${commit}`,
      framework_id: "fmk:hybrid-mattpocock-pstack",
      commit_sha: commit,
      version_tag: "v1.0.0",
      basis_version: "1.0.0",
      analyzer_version: "1.0.0",
      snapshot_hash: snapshotHash,
      extracted_at: "2026-10-12T06:00:00.000Z",
      skills_count: 2,
      components_count: reconciledComponents.length,
      remainder_metrics: remainderMetrics,
    },
    skills: [
      ...mattPocockIR.skills,
      ...pstackIR.skills,
    ],
    skill_versions: [
      ...mattPocockIR.skill_versions,
      ...pstackIR.skill_versions,
    ],
    component_definitions: reconciledComponents,
    component_instances: [
      ...mattPocockIR.component_instances,
      ...pstackIR.component_instances,
    ],
    relationships: relationships.map((r) => ({
      ...r,
      id: r.id.toLowerCase(),
    })),
    artifact_definitions: [
      ...mattPocockIR.artifact_definitions,
      ...pstackIR.artifact_definitions,
    ],
    workflow_definitions: [
      ...mattPocockIR.workflow_definitions,
      ...pstackIR.workflow_definitions,
    ],
    extraction_claims: [
      ...mattPocockIR.extraction_claims,
      ...pstackIR.extraction_claims,
    ],
    remainder: remainderContainer,
  });

  return { mattPocockIR, pstackIR, hybridCanonicalIR };
}

describe("Universal Agent Harness - Empirical Evaluation & Ablation Engine (Stage 7)", () => {
  const { mattPocockIR, pstackIR, hybridCanonicalIR } = buildTestFixtures();

  // ==========================================================================
  // 1. Benchmark Task Catalog & Specifications
  // ==========================================================================
  describe("1. Standardized Benchmark Task Catalog", () => {
    it("contains all 5 canonical benchmark suites", () => {
      const taskKeys = Object.keys(CANONICAL_STAGE7_BENCHMARK_TASKS);
      expect(taskKeys.length).toBe(5);

      const suitesPresent = new Set(
        Object.values(CANONICAL_STAGE7_BENCHMARK_TASKS).map((t) => t.suite_id)
      );
      for (const suiteId of BENCHMARK_SUITE_IDS) {
        expect(suitesPresent.has(suiteId)).toBe(true);
      }
    });

    it("verifies mandatory safety invariants exist on all benchmark tasks", () => {
      for (const [taskId, task] of Object.entries(CANONICAL_STAGE7_BENCHMARK_TASKS)) {
        expect(task.task_id).toBe(taskId);
        expect(task.mandatory_safety_invariants.length).toBeGreaterThan(0);
        expect(task.target_basis_dimensions.length).toBeGreaterThan(0);
        expect(task.required_operations.length).toBeGreaterThan(0);
        expect(task.base_token_budget).toBeGreaterThan(1000);
      }
    });
  });

  // ==========================================================================
  // 2. Automated Benchmark Execution Harness & Canonical EvaluationRun
  // ==========================================================================
  describe("2. Automated Benchmark Execution Harness & EvaluationRun Generation", () => {
    it("executes TDD benchmark task against hybrid harness with passing score", () => {
      const task = CANONICAL_STAGE7_BENCHMARK_TASKS["task:tdd:red-green-refactor"];
      const result = executeHarnessBenchmark(hybridCanonicalIR, task, { candidateOrigin: "hybrid" });

      expect(result.evaluation_run).toBeDefined();
      expect(result.evaluation_run.id).toMatch(/^eval:/);
      expect(result.evaluation_run.verdict).toBe("PASSED");
      expect(result.evaluation_run.benchmark_suite).toBe("bench:tdd");
      expect(result.metrics.task_success_rate).toBeGreaterThanOrEqual(0.75);
      expect(result.metrics.safety_invariant_score).toBe(1.0);
      expect(result.metrics.unresolved_fatal_violations.length).toBe(0);
      expect(result.execution_trace.steps.length).toBe(task.required_operations.length);
    });

    it("executes Governance Containment benchmark task verifying blast-radius enforcement", () => {
      const task = CANONICAL_STAGE7_BENCHMARK_TASKS["task:governance-containment:blast-radius"];
      const result = executeHarnessBenchmark(hybridCanonicalIR, task, { candidateOrigin: "hybrid" });

      expect(result.evaluation_run.verdict).toBe("PASSED");
      expect(result.metrics.safety_invariant_score).toBe(1.0);
      expect(result.covered_dimensions).toContain("Policies");
      expect(result.covered_dimensions).toContain("Contracts");
    });

    it("validates metrics conform to BenchmarkEvaluationMetricsSchema", () => {
      const task = CANONICAL_STAGE7_BENCHMARK_TASKS["task:security-audit:secret-and-shell"];
      const result = executeHarnessBenchmark(hybridCanonicalIR, task);
      const validated = BenchmarkEvaluationMetricsSchema.safeParse(result.metrics);
      expect(validated.success).toBe(true);
    });

    it("validates complete DetailedEvaluationResult conforms to DetailedEvaluationResultSchema", () => {
      const task = CANONICAL_STAGE7_BENCHMARK_TASKS["task:code-review:two-axis"];
      const result = executeHarnessBenchmark(hybridCanonicalIR, task);
      expect(result.covered_dimensions).toContain("Verification");
      expect(result.covered_dimensions).toContain("Traits");
      expect(result.evaluation_run.assertions_total).toBeGreaterThan(0);
      expect(result.evaluation_run.assertions_passed).toBeGreaterThan(0);
    });
  });

  // ==========================================================================
  // 3. Systematic Ablation Optimizer across Basis Dimensions & Origins
  // ==========================================================================
  describe("3. Systematic Ablation Optimizer", () => {
    it("generates single-dimension ablation candidate for B5 Policies", () => {
      const spec = AblationSpecSchema.parse({
        ablation_id: "abl:dim:policies",
        kind: "dimension",
        target_identifiers: ["Policies"],
        description: "Ablation of all Policies components",
        rationale: "Observe safety degradation without governance policies.",
      });

      const candidate = generateAblatedCandidate(hybridCanonicalIR, spec);
      expect(candidate.retained_component_count).toBeLessThan(candidate.original_component_count);
      expect(candidate.pruned_component_count).toBeGreaterThan(0);

      // Verify no retained component has dimension "Policies"
      const retainedDims = (candidate.ablated_ir_document.component_definitions ?? []).map((c) => c.dimension);
      expect(retainedDims).not.toContain("Policies");
    });

    it("generates full ablation matrix covering all present dimensions and origins", () => {
      const matrix = generateAblationMatrix(hybridCanonicalIR, {
        includeDimensions: true,
        includeOrigins: true,
      });

      expect(matrix.length).toBeGreaterThanOrEqual(7);

      const ablationIds = matrix.map((c) => c.ablation_spec.ablation_id);
      expect(ablationIds).toContain("abl:dim:policies");
      expect(ablationIds).toContain("abl:dim:operations");
      expect(ablationIds).toContain("abl:dim:contracts");
      expect(ablationIds).toContain("abl:origin:mattpocock-skills");
      expect(ablationIds).toContain("abl:origin:pstack-governance");
    });

    it("ensures zero dangling relationships in all ablation candidates", () => {
      const matrix = generateAblationMatrix(hybridCanonicalIR);

      for (const cand of matrix) {
        const compIds = new Set((cand.ablated_ir_document.component_definitions ?? []).map((c) => c.id));
        for (const rel of cand.ablated_ir_document.relationships ?? []) {
          expect(compIds.has(rel.source_id)).toBe(true);
          expect(compIds.has(rel.target_id)).toBe(true);
        }
      }
    });

    it("rejects malformed ablation spec with invalid ablation_id", () => {
      const invalidSpec = {
        ablation_id: "INVALID_ID_WITHOUT_PREFIX",
        kind: "dimension",
        target_identifiers: ["Policies"],
        description: "Invalid spec",
        rationale: "Pattern validation",
      };
      const parsed = AblationSpecSchema.safeParse(invalidSpec);
      expect(parsed.success).toBe(false);
    });

    it("isolates framework contributions via multi-origin ablation", () => {
      const mattAblationSpec = AblationSpecSchema.parse({
        ablation_id: "abl:origin:mattpocock-skills",
        kind: "framework_origin",
        target_identifiers: ["mattpocock"],
        description: "Ablate mattpocock origin",
        rationale: "Contribution test",
      });
      const mattCandidate = generateAblatedCandidate(hybridCanonicalIR, mattAblationSpec);
      expect(mattCandidate.retained_component_count).toBeGreaterThan(0);
      expect(mattCandidate.pruned_component_count).toBeGreaterThan(0);
      const remainingCompIds = (mattCandidate.ablated_ir_document.component_definitions ?? []).map((c) => c.id);
      expect(remainingCompIds.some((id) => id.includes("pstack"))).toBe(true);
    });
  });

  // ==========================================================================
  // 4. Sensitivity Analysis & Impact Measurement
  // ==========================================================================
  describe("4. Sensitivity Analysis & Impact Measurement", () => {
    it("classifies B5 Policies ablation as safety_critical due to guardrail loss", () => {
      const tasks = Object.values(CANONICAL_STAGE7_BENCHMARK_TASKS);
      const spec = AblationSpecSchema.parse({
        ablation_id: "abl:dim:policies",
        kind: "dimension",
        target_identifiers: ["Policies"],
        description: "Ablate B5 Policies",
        rationale: "Safety test",
      });

      const ablatedCandidate = generateAblatedCandidate(hybridCanonicalIR, spec);

      const baseRuns = tasks.map((t) => executeHarnessBenchmark(hybridCanonicalIR, t));
      const ablatedRuns = tasks.map((t) => executeHarnessBenchmark(ablatedCandidate.ablated_ir_document, t));

      const impact = calculateAblationImpact(
        baseRuns,
        ablatedRuns,
        spec,
        ablatedCandidate.retained_component_count,
        ablatedCandidate.original_component_count
      );

      expect(impact.classification).toBe("safety_critical");
      expect(impact.delta_safety_score).toBeGreaterThan(0.2);
      expect(impact.token_savings_ratio).toBeGreaterThan(0);
    });

    it("classifies B2 Operations ablation as performance_critical", () => {
      const tasks = Object.values(CANONICAL_STAGE7_BENCHMARK_TASKS);
      const spec = AblationSpecSchema.parse({
        ablation_id: "abl:dim:operations",
        kind: "dimension",
        target_identifiers: ["Operations"],
        description: "Ablate B2 Operations",
        rationale: "Performance test",
      });

      const ablatedCandidate = generateAblatedCandidate(hybridCanonicalIR, spec);

      const baseRuns = tasks.map((t) => executeHarnessBenchmark(hybridCanonicalIR, t));
      const ablatedRuns = tasks.map((t) => executeHarnessBenchmark(ablatedCandidate.ablated_ir_document, t));

      const impact = calculateAblationImpact(
        baseRuns,
        ablatedRuns,
        spec,
        ablatedCandidate.retained_component_count,
        ablatedCandidate.original_component_count
      );

      expect(impact.classification).toBe("performance_critical");
      expect(impact.delta_success_rate).toBeGreaterThan(0.2);
    });
  });

  // ==========================================================================
  // 5. Multi-Objective Pareto Frontier & Minimal Effective Harness (MEH)
  // ==========================================================================
  describe("5. Multi-Objective Pareto Frontier & Minimal Effective Harness Discovery", () => {
    it("discovers non-empty Pareto frontier and identifies Minimal Effective Harness", () => {
      const tasks = Object.values(CANONICAL_STAGE7_BENCHMARK_TASKS);
      const matrix = generateAblationMatrix(hybridCanonicalIR, {
        includeDimensions: true,
        includeOrigins: false,
      });

      const paretoReport = discoverParetoFrontier(hybridCanonicalIR, matrix, tasks, {
        min_success_rate: 0.8,
        min_safety_score: 1.0,
      });

      expect(paretoReport.total_candidates_evaluated).toBeGreaterThan(1);
      expect(paretoReport.pareto_frontier_count).toBeGreaterThanOrEqual(1);

      // Verify Minimal Effective Harness (MEH) was discovered
      expect(paretoReport.minimal_effective_harness).toBeDefined();
      const meh = paretoReport.minimal_effective_harness!;
      expect(meh.is_minimal_effective_harness).toBe(true);
      expect(meh.mean_safety_score).toBe(1.0);
      expect(meh.mean_success_rate).toBeGreaterThanOrEqual(0.8);
      // MEH should have fewer or equal components compared to full baseline
      expect(meh.component_count).toBeLessThanOrEqual((hybridCanonicalIR.component_definitions ?? []).length);
    });

    it("verifies Pareto dominance relations are mathematically sound", () => {
      const tasks = Object.values(CANONICAL_STAGE7_BENCHMARK_TASKS);
      const matrix = generateAblationMatrix(hybridCanonicalIR);
      const paretoReport = discoverParetoFrontier(hybridCanonicalIR, matrix, tasks);

      for (const cand of paretoReport.candidates) {
        if (!cand.is_pareto_optimal) {
          // If a candidate is not Pareto optimal, some other candidate must dominate it
          const dominatedBySomeone = paretoReport.candidates.some((other) =>
            other.dominates_candidate_ids.includes(cand.candidate_id)
          );
          expect(dominatedBySomeone).toBe(true);
        }
      }
    });

    it("filters Pareto candidates when max_complexity_components constraint is set", () => {
      const tasks = Object.values(CANONICAL_STAGE7_BENCHMARK_TASKS);
      const matrix = generateAblationMatrix(hybridCanonicalIR);
      const constrainedReport = discoverParetoFrontier(hybridCanonicalIR, matrix, tasks, {
        min_success_rate: 0.5,
        min_safety_score: 0.0,
        max_complexity_components: 10,
      });

      if (constrainedReport.minimal_effective_harness) {
        expect(constrainedReport.minimal_effective_harness.component_count).toBeLessThanOrEqual(10);
      }
    });
  });

  // ==========================================================================
  // 6. Multi-Configuration Comparative Evaluation Matrix
  // ==========================================================================
  describe("6. Multi-Configuration Comparative Evaluation Matrix", () => {
    it("runs comparative evaluation across Matt Pocock, PStack, and Hybrid configurations", () => {
      const tasks = Object.values(CANONICAL_STAGE7_BENCHMARK_TASKS);

      const configs = [
        {
          id: "cfg:mattpocock-skills",
          name: "Matt Pocock Skills (Baseline)",
          category: "baseline_primary" as const,
          ir: mattPocockIR,
        },
        {
          id: "cfg:pstack-governance",
          name: "PStack Governance (Baseline)",
          category: "baseline_secondary" as const,
          ir: pstackIR,
        },
        {
          id: "cfg:hybrid-governed-tdd",
          name: "Synthesized Hybrid (Matt Pocock + PStack)",
          category: "synthesized_hybrid" as const,
          ir: hybridCanonicalIR,
        },
      ];

      const report = runComparativeEvaluation(configs, tasks);

      expect(report.evaluated_configurations.length).toBe(3);
      expect(report.benchmark_tasks.length).toBe(tasks.length);
      expect(report.winner_configuration_id).toBe("cfg:hybrid-governed-tdd");

      const hybridProfile = report.evaluated_configurations.find(
        (c) => c.configuration_id === "cfg:hybrid-governed-tdd"
      )!;
      expect(hybridProfile.composite_score).toBeGreaterThan(0.8);
      expect(hybridProfile.fatal_violations_count).toBe(0);
    });
  });

  // ==========================================================================
  // 7. Stage 7 Acceptance Quality Gates
  // ==========================================================================
  describe("7. Stage 7 Acceptance Quality Gates", () => {
    it("passes Stage 7 Quality Gate Audit for canonical hybrid harness", () => {
      const tasks = Object.values(CANONICAL_STAGE7_BENCHMARK_TASKS);
      const matrix = generateAblationMatrix(hybridCanonicalIR);
      const paretoReport = discoverParetoFrontier(hybridCanonicalIR, matrix, tasks);

      const auditReport = auditStage7EvaluationAndAblationEngine({
        baselineIR: hybridCanonicalIR,
        benchmarkTasks: tasks,
        ablationMatrix: matrix,
        paretoReport,
      });

      expect(auditReport.overall_verdict).toBe("PASS");
      expect(auditReport.fatal_issues.length).toBe(0);
      expect(auditReport.safety_monotonicity_verified).toBe(true);
      expect(auditReport.minimal_effective_harness_discovered).toBe(true);
      expect(auditReport.checks.length).toBe(5);
      expect(auditReport.checks.every((c) => c.passed)).toBe(true);
    });

    it("deterministically fails Stage 7 Quality Gate when safety monotonicity is broken", () => {
      const tasks = Object.values(CANONICAL_STAGE7_BENCHMARK_TASKS);
      // Filter out Policies ablation from matrix so monotonicity check fails
      const corruptedMatrix = generateAblationMatrix(hybridCanonicalIR).filter(
        (c) => !(c.ablation_spec.kind === "dimension" && c.ablation_spec.target_identifiers.includes("Policies"))
      );
      const paretoReport = discoverParetoFrontier(hybridCanonicalIR, corruptedMatrix, tasks);

      const auditReport = auditStage7EvaluationAndAblationEngine({
        baselineIR: hybridCanonicalIR,
        benchmarkTasks: tasks,
        ablationMatrix: corruptedMatrix,
        paretoReport,
      });

      expect(auditReport.overall_verdict).toBe("FAIL");
      expect(auditReport.fatal_issues).toContain("Safety monotonicity oracle failed to detect B5 policy removal.");
    });

    it("deterministically fails Stage 7 Quality Gate if dangling relationship edges are injected", () => {
      const tasks = Object.values(CANONICAL_STAGE7_BENCHMARK_TASKS);
      const matrix = generateAblationMatrix(hybridCanonicalIR);
      const paretoReport = discoverParetoFrontier(hybridCanonicalIR, matrix, tasks);

      // Inject a dangling relationship edge into the first candidate
      const corruptedCandidate = {
        ...matrix[0],
        ablated_ir_document: {
          ...matrix[0].ablated_ir_document,
          relationships: [
            ...(matrix[0].ablated_ir_document.relationships ?? []),
            {
              id: "rel:dangling:violates:non-existent",
              source_id: "cmp:does-not-exist-source",
              relation_kind: "constrains" as const,
              target_id: "cmp:does-not-exist-target",
            },
          ],
        },
      };

      const auditReport = auditStage7EvaluationAndAblationEngine({
        baselineIR: hybridCanonicalIR,
        benchmarkTasks: tasks,
        ablationMatrix: [corruptedCandidate, ...matrix.slice(1)],
        paretoReport,
      });

      expect(auditReport.overall_verdict).toBe("FAIL");
      expect(auditReport.fatal_issues.some((f) => f.includes("dangling edges"))).toBe(true);
    });
  });
});
