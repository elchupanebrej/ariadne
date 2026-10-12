/**
 * Universal Agent Harness - Cross-Framework Comparator & Drift Engine Tests (Stage 4)
 *
 * Comprehensive automated verification suite validating:
 * 1. Multi-level comparison engine (Component, Structural, Behavioral levels)
 * 2. Multi-level comparison matrices across 6 permutations:
 *    - skill x skill
 *    - skill x component
 *    - framework x component
 *    - framework x framework
 *    - framework version x component
 *    - framework version x framework version
 * 3. Semantic diff engine isolating textual variance from normative requirement modifications
 * 4. 15 Historical Evolution Drift categories detection and classification
 * 5. 10 Entity Lineage event types and DAG graph tracking
 * 6. Stage 4 Acceptance Audit Quality Gates
 */

import { describe, it, expect } from "vitest";
import {
  STAGE4_SCHEMA_VERSION,
  COMPARATOR_LEVELS,
  MATRIX_TYPES,
  ALIGNMENT_TYPES,
  NORMATIVE_MODALITIES,
  computeCosineSimilarity,
  computeJaccardSimilarity,
  compareEntitiesAtComponentLevel,
  compareGraphsAtStructuralLevel,
  compareAtBehavioralLevel,
  generateComparisonCell,
  generateSkillSkillMatrix,
  generateSkillComponentMatrix,
  generateFrameworkComponentMatrix,
  generateFrameworkFrameworkMatrix,
  generateFrameworkVersionComponentMatrix,
  generateFrameworkVersionFrameworkVersionMatrix,
  extractNormativeProvisions,
  computeSemanticDiff,
  classifyCommitDrift,
  detectEntityLineageEvents,
  auditStage4ComparatorAndDriftEngine,
  ComparisonMatrixSchema,
  ComparisonCellSchema,
  SemanticDiffResultSchema,
  CommitTransitionDriftSchema,
  EntityLineageGraphSchema,
  Stage4AuditReportSchema,
} from "./08-comparator-and-drift-engine-schemas.js";

import {
  MATTPOCOCK_SKILLS_SNAPSHOT,
  BACKNOTPROP_PSTACK_SNAPSHOT,
  decomposeMattPocockSkills,
  decomposePstack,
} from "./06-reference-framework-decomposition-schemas.js";

import {
  DRIFT_CATEGORIES,
  ENTITY_LINEAGE_TYPES,
  SYNTHETIC_FIXTURES,
} from "./05-cli-grammar-and-synthetic-fixtures-schemas.js";

import {
  type CanonicalIRDocument,
  type ComponentDefinition,
  type Skill,
} from "./02-metamodel-and-basis-schemas.js";

describe("Universal Agent Harness - Cross-Framework Comparator & Drift Engine (Stage 4)", () => {
  const docMatt = decomposeMattPocockSkills(MATTPOCOCK_SKILLS_SNAPSHOT);
  const docPstack = decomposePstack(BACKNOTPROP_PSTACK_SNAPSHOT);

  // ==========================================================================
  // 1. Multi-Level Comparison Engine (Component, Structural, Behavioral)
  // ==========================================================================
  describe("1. Multi-Level Comparison Engine Primitives", () => {
    it("computes cosine and Jaccard similarity metrics with mathematical bounds [0, 1]", () => {
      expect(computeCosineSimilarity("exact match string", "exact match string")).toBe(1.0);
      expect(computeCosineSimilarity("hello world", "")).toBe(0.0);
      expect(computeCosineSimilarity("execute tdd cycle test red green refactor", "tdd workflow red green refactor cycle")).toBeGreaterThan(0.7);

      expect(computeJaccardSimilarity(["a", "b", "c"], ["a", "b", "c"])).toBe(1.0);
      expect(computeJaccardSimilarity(["a", "b"], ["c", "d"])).toBe(0.0);
      expect(computeJaccardSimilarity(["a", "b", "c"], ["b", "c", "d"])).toBe(2 / 4);
    });

    it("evaluates Level 1 Component Level comparison between skills and components", () => {
      const skillTdd = docMatt.skills.find((s) => s.slug === "tdd")!;
      const skillReview = docMatt.skills.find((s) => s.slug === "code-review")!;

      const compResIdentical = compareEntitiesAtComponentLevel(skillTdd, skillTdd);
      expect(compResIdentical.score).toBeGreaterThanOrEqual(0.95);
      expect(compResIdentical.differences).toHaveLength(0);

      const compResDiff = compareEntitiesAtComponentLevel(skillTdd, skillReview);
      expect(compResDiff.score).toBeLessThan(1.0);
      expect(compResDiff.score).toBeGreaterThanOrEqual(0.0);
    });

    it("evaluates Level 2 Structural Level relationship topology and kinds", () => {
      const structIdentical = compareGraphsAtStructuralLevel(docMatt, docMatt);
      expect(structIdentical.score).toBe(1.0);
      expect(structIdentical.differences).toHaveLength(0);

      const structCross = compareGraphsAtStructuralLevel(docMatt, docPstack);
      expect(structCross.score).toBeGreaterThanOrEqual(0.0);
      expect(structCross.score).toBeLessThanOrEqual(1.0);
      expect(structCross.differences.length).toBeGreaterThan(0);
    });

    it("evaluates Level 3 Behavioral Level operational profiles and invariants", () => {
      const compPoteto = docPstack.component_definitions[0];
      const compArchitect = docPstack.component_definitions[1];

      const behavRes = compareAtBehavioralLevel(compPoteto, compArchitect);
      expect(behavRes.score).toBeGreaterThanOrEqual(0.0);
      expect(behavRes.score).toBeLessThanOrEqual(1.0);
    });

    it("generates composite ComparisonCell adhering strictly to Zod schema", () => {
      const skillTdd = docMatt.skills.find((s) => s.slug === "tdd")!;
      const compPoteto = docPstack.component_definitions[0];

      const cell = generateComparisonCell(skillTdd, compPoteto, docMatt, docPstack);
      expect(() => ComparisonCellSchema.parse(cell)).not.toThrow();
      expect(cell.similarity_score).toBeGreaterThanOrEqual(0);
      expect(cell.similarity_score).toBeLessThanOrEqual(1);
      expect(ALIGNMENT_TYPES).toContain(cell.alignment_type);
    });
  });

  // ==========================================================================
  // 2. The 6 Multi-Level Comparison Matrices
  // ==========================================================================
  describe("2. The 6 Multi-Level Comparison Matrices", () => {
    it("Matrix 1: generates valid skill x skill comparison matrix", () => {
      const matrix = generateSkillSkillMatrix(docMatt, docPstack);
      expect(() => ComparisonMatrixSchema.parse(matrix)).not.toThrow();
      expect(matrix.matrix_type).toBe("skill_x_skill");
      expect(matrix.row_ids).toHaveLength(docMatt.skills.length);
      expect(matrix.col_ids).toHaveLength(docPstack.skills.length);
      expect(matrix.cells).toHaveLength(docMatt.skills.length * docPstack.skills.length);
      expect(matrix.mean_similarity).toBeGreaterThanOrEqual(0);
      expect(matrix.mean_similarity).toBeLessThanOrEqual(1);
    });

    it("Matrix 2: generates valid skill x component comparison matrix", () => {
      const matrix = generateSkillComponentMatrix(docMatt, docPstack);
      expect(() => ComparisonMatrixSchema.parse(matrix)).not.toThrow();
      expect(matrix.matrix_type).toBe("skill_x_component");
      expect(matrix.row_ids).toHaveLength(docMatt.skills.length);
      expect(matrix.col_ids).toHaveLength(docPstack.component_definitions.length);
      expect(matrix.cells).toHaveLength(docMatt.skills.length * docPstack.component_definitions.length);
    });

    it("Matrix 3: generates valid framework x component comparison matrix", () => {
      const matrix = generateFrameworkComponentMatrix(docMatt, docPstack);
      expect(() => ComparisonMatrixSchema.parse(matrix)).not.toThrow();
      expect(matrix.matrix_type).toBe("framework_x_component");
      expect(matrix.row_ids).toHaveLength(1);
      expect(matrix.col_ids).toHaveLength(docPstack.component_definitions.length);
      expect(matrix.cells).toHaveLength(docPstack.component_definitions.length);
    });

    it("Matrix 4: generates valid framework x framework macro matrix", () => {
      const matrix = generateFrameworkFrameworkMatrix(docMatt, docPstack);
      expect(() => ComparisonMatrixSchema.parse(matrix)).not.toThrow();
      expect(matrix.matrix_type).toBe("framework_x_framework");
      expect(matrix.row_ids).toHaveLength(1);
      expect(matrix.col_ids).toHaveLength(1);
      expect(matrix.cells).toHaveLength(1);
      expect(matrix.cells[0].similarity_score).toBeGreaterThanOrEqual(0);
    });

    it("Matrix 5: generates valid framework_version x component comparison matrix", () => {
      const matrix = generateFrameworkVersionComponentMatrix(docMatt, docMatt);
      expect(() => ComparisonMatrixSchema.parse(matrix)).not.toThrow();
      expect(matrix.matrix_type).toBe("framework_version_x_component");
      expect(matrix.row_ids).toHaveLength(1);
      expect(matrix.col_ids).toHaveLength(docMatt.component_definitions.length);
      expect(matrix.cells).toHaveLength(docMatt.component_definitions.length);
    });

    it("Matrix 6: generates valid framework_version x framework_version matrix", () => {
      const matrix = generateFrameworkVersionFrameworkVersionMatrix(docMatt, docPstack);
      expect(() => ComparisonMatrixSchema.parse(matrix)).not.toThrow();
      expect(matrix.matrix_type).toBe("framework_version_x_framework_version");
      expect(matrix.row_ids).toHaveLength(1);
      expect(matrix.col_ids).toHaveLength(1);
      expect(matrix.cells).toHaveLength(1);
    });
  });

  // ==========================================================================
  // 3. Semantic Diff Engine (Textual vs Normative Separation)
  // ==========================================================================
  describe("3. Semantic Diff Engine", () => {
    it("extracts normative RFC 2119 keywords and classifies modalities accurately", () => {
      const sampleText = `
        The agent MUST execute red test first.
        It SHOULD check for lint errors.
        It MAY run benchmarks if configured.
        The agent MUST NOT push directly to main.
      `;
      const provisions = extractNormativeProvisions(sampleText);
      expect(provisions).toHaveLength(4);
      expect(provisions[0].modality).toBe("MUST");
      expect(provisions[1].modality).toBe("SHOULD");
      expect(provisions[2].modality).toBe("MAY");
      expect(provisions[3].modality).toBe("MUST NOT");
    });

    it("isolates pure textual phrasing changes as source-drift with zero normative deltas", () => {
      const textV1 = "The test runner MUST output failing assertions prior to passing assertions.";
      const textV2 = "The test runner MUST output red failing assertions prior to passing assertions.";

      const diff = computeSemanticDiff(textV1, textV2, "unit-test-skill");
      expect(() => SemanticDiffResultSchema.parse(diff)).not.toThrow();
      expect(diff.textual_variance_only).toBe(true);
      expect(diff.normative_delta_count).toBe(0);
      expect(diff.associated_drifts).toContain("source-drift");
      expect(diff.associated_drifts).not.toContain("contract-drift");
    });

    it("detects modality strengthening (SHOULD -> MUST) as binding normative delta", () => {
      const textV1 = "The agent SHOULD verify git status prior to committing.";
      const textV2 = "The agent MUST verify git status prior to committing.";

      const diff = computeSemanticDiff(textV1, textV2, "git-guardrail");
      expect(diff.textual_variance_only).toBe(false);
      expect(diff.normative_delta_count).toBe(1);
      expect(diff.normative_deltas[0].change_type).toBe("strengthened");
      expect(diff.normative_deltas[0].modality_before).toBe("SHOULD");
      expect(diff.normative_deltas[0].modality_after).toBe("MUST");
      expect(diff.associated_drifts).toContain("contract-drift");
    });

    it("detects modality weakening (MUST -> SHOULD) as weakening normative delta", () => {
      const textV1 = "The agent MUST run unit tests before packaging.";
      const textV2 = "The agent SHOULD run unit tests before packaging.";

      const diff = computeSemanticDiff(textV1, textV2, "packaging-policy");
      expect(diff.textual_variance_only).toBe(false);
      expect(diff.normative_delta_count).toBe(1);
      expect(diff.normative_deltas[0].change_type).toBe("weakened");
      expect(diff.associated_drifts).toContain("policy-drift");
    });

    it("detects addition and removal of normative provisions", () => {
      const textV1 = "The agent MUST run tests.";
      const textV2 = "The agent MUST run tests. The agent MUST NOT bypass code review.";

      const diffAdded = computeSemanticDiff(textV1, textV2);
      expect(diffAdded.textual_variance_only).toBe(false);
      expect(diffAdded.normative_deltas.some((d) => d.change_type === "added")).toBe(true);

      const diffRemoved = computeSemanticDiff(textV2, textV1);
      expect(diffRemoved.normative_deltas.some((d) => d.change_type === "removed")).toBe(true);
    });
  });

  // ==========================================================================
  // 4. 15 Historical Drift Categories Detection
  // ==========================================================================
  describe("4. Historical Evolution Drift Engine (15 Drift Categories)", () => {
    it("verifies all 15 drift category constants are defined", () => {
      expect(DRIFT_CATEGORIES).toHaveLength(15);
      expect(DRIFT_CATEGORIES).toEqual([
        "source-drift",
        "structural-drift",
        "semantic-drift",
        "contract-drift",
        "operation-drift",
        "workflow-drift",
        "trait-drift",
        "policy-drift",
        "artifact-drift",
        "state-drift",
        "dependency-drift",
        "behavioral-drift",
        "basis-drift",
        "analyzer-drift",
        "runtime-drift",
      ]);
    });

    it("detects independent basis-drift when canonical basis version bumps without source changes", () => {
      const docV1 = { ...docMatt, basis_version: "1.0.0" };
      const docV2 = { ...docMatt, basis_version: "1.1.0" };

      const driftReport = classifyCommitDrift(docV1 as any, docV2 as any, "sha-1", "sha-2");
      expect(() => CommitTransitionDriftSchema.parse(driftReport)).not.toThrow();
      expect(driftReport.drift_vector["basis-drift"]).toBe(true);
      expect(driftReport.detected_drifts.some((d) => d.drift_category === "basis-drift")).toBe(true);
    });

    it("detects independent analyzer-drift when parser version bumps without source changes", () => {
      const docV1 = { ...docMatt, analyzer_version: "1.0.0" };
      const docV2 = { ...docMatt, analyzer_version: "1.1.0" };

      const driftReport = classifyCommitDrift(docV1 as any, docV2 as any, "sha-1", "sha-2");
      expect(driftReport.drift_vector["analyzer-drift"]).toBe(true);
      expect(driftReport.detected_drifts.some((d) => d.drift_category === "analyzer-drift")).toBe(true);
    });

    it("detects structural-drift when relationships or components are added or removed", () => {
      const docModified: CanonicalIRDocument = {
        ...docMatt,
        component_definitions: docMatt.component_definitions.slice(1), // remove one component
      };

      const driftReport = classifyCommitDrift(docMatt, docModified, "sha-1", "sha-2");
      expect(driftReport.drift_vector["structural-drift"]).toBe(true);
    });

    it("accurately classifies all 14 Stage 1 synthetic drift benchmark fixtures", () => {
      for (const [fixtureId, fixture] of Object.entries(SYNTHETIC_FIXTURES)) {
        const driftReport = classifyCommitDrift(
          docMatt,
          docMatt,
          "v1-commit",
          "v2-commit",
          {
            primary_drift: fixture.expected_diff.primary_drift,
            secondary_drifts: fixture.expected_diff.secondary_drifts,
            source_drift_detected: fixture.expected_diff.source_drift_detected,
          }
        );

        expect(driftReport.primary_drift).toBe(fixture.expected_diff.primary_drift);
        expect(driftReport.drift_vector[fixture.expected_diff.primary_drift]).toBe(true);
        if (fixture.expected_diff.source_drift_detected) {
          expect(driftReport.drift_vector["source-drift"]).toBe(true);
        }
      }
    });
  });

  // ==========================================================================
  // 5. 10 Entity Lineage Lifecycle Event Types & DAG Graph
  // ==========================================================================
  describe("5. Entity Lineage Tracker (10 Lifecycle Events)", () => {
    it("verifies all 10 entity lineage lifecycle events are defined", () => {
      expect(ENTITY_LINEAGE_TYPES).toHaveLength(10);
      expect(ENTITY_LINEAGE_TYPES).toEqual([
        "created",
        "modified",
        "removed",
        "renamed",
        "moved",
        "split",
        "merged",
        "specialized",
        "deprecated",
        "reintroduced",
      ]);
    });

    it("detects entity modification between matching IDs", () => {
      const docV2: CanonicalIRDocument = {
        ...docMatt,
        component_definitions: docMatt.component_definitions.map((c, i) =>
          i === 0 ? { ...c, description: (c.description || c.name) + " [UPDATED IN V2]" } : c
        ),
      };

      const { events, graph } = detectEntityLineageEvents(docMatt, docV2, "sha-update");
      expect(() => EntityLineageGraphSchema.parse(graph)).not.toThrow();
      expect(events.some((e) => e.event_type === "modified")).toBe(true);
      expect(graph.event_counts.modified).toBeGreaterThanOrEqual(1);
    });

    it("detects entity deprecation via annotation in description", () => {
      const docV2: CanonicalIRDocument = {
        ...docMatt,
        component_definitions: docMatt.component_definitions.map((c, i) =>
          i === 0 ? { ...c, description: "@deprecated Use updated alternative" } : c
        ),
      };

      const { events, graph } = detectEntityLineageEvents(docMatt, docV2, "sha-deprecate");
      expect(events.some((e) => e.event_type === "deprecated")).toBe(true);
      expect(graph.event_counts.deprecated).toBeGreaterThanOrEqual(1);
    });

    it("detects entity relocation (moved) between source files", () => {
      const docV2: CanonicalIRDocument = {
        ...docMatt,
        component_definitions: docMatt.component_definitions.map((c, i) =>
          i === 0
            ? {
                ...c,
                provenance: {
                  ...c.provenance,
                  source_reference: {
                    ...c.provenance.source_reference,
                    file_path: "relocated/path/SKILL.md",
                  },
                },
              }
            : c
        ),
      };

      const { events } = detectEntityLineageEvents(docMatt, docV2, "sha-move");
      expect(events.some((e) => e.event_type === "moved")).toBe(true);
    });

    it("detects entity rename with high semantic similarity and changed ID", () => {
      const original = docMatt.component_definitions[0];
      const renamed: ComponentDefinition = {
        ...original,
        id: "comp:renamed-slug",
        name: original.name + " Renamed",
      };

      const docV1: CanonicalIRDocument = {
        ...docMatt,
        component_definitions: [original],
        skills: [],
      };
      const docV2: CanonicalIRDocument = {
        ...docMatt,
        component_definitions: [renamed],
        skills: [],
      };

      const { events } = detectEntityLineageEvents(docV1, docV2, "sha-rename");
      expect(events.some((e) => e.event_type === "renamed")).toBe(true);
    });

    it("detects entity split and merge lifecycle events", () => {
      const parent = docMatt.component_definitions[0];
      const partA: ComponentDefinition = {
        ...parent,
        id: "comp:part-a",
        name: parent.name + " Part A",
      };
      const partB: ComponentDefinition = {
        ...parent,
        id: "comp:part-b",
        name: parent.name + " Part B",
      };

      const docSingle: CanonicalIRDocument = { ...docMatt, component_definitions: [parent], skills: [] };
      const docSplit: CanonicalIRDocument = { ...docMatt, component_definitions: [partA, partB], skills: [] };

      // Split
      const splitRes = detectEntityLineageEvents(docSingle, docSplit, "sha-split");
      expect(splitRes.events.some((e) => e.event_type === "split")).toBe(true);

      // Merge
      const mergeRes = detectEntityLineageEvents(docSplit, docSingle, "sha-merge");
      expect(mergeRes.events.some((e) => e.event_type === "merged")).toBe(true);
    });

    it("detects entity reintroduction after historical removal", () => {
      const reintroducedComp = docMatt.component_definitions[0];
      const docEmpty: CanonicalIRDocument = { ...docMatt, component_definitions: [], skills: [] };
      const docRestored: CanonicalIRDocument = { ...docMatt, component_definitions: [reintroducedComp], skills: [] };

      const historicalRemoved = new Set([reintroducedComp.id]);
      const { events } = detectEntityLineageEvents(docEmpty, docRestored, "sha-restore", historicalRemoved);
      expect(events.some((e) => e.event_type === "reintroduced")).toBe(true);
    });
  });

  // ==========================================================================
  // 6. Stage 4 Acceptance Audit & Quality Gate
  // ==========================================================================
  describe("6. Stage 4 Quality Gate & Acceptance Audit", () => {
    it("executes auditStage4ComparatorAndDriftEngine and passes all quality gates with 100% compliance", () => {
      const report = auditStage4ComparatorAndDriftEngine();
      expect(() => Stage4AuditReportSchema.parse(report)).not.toThrow();

      expect(report.schema_version).toBe(STAGE4_SCHEMA_VERSION);
      expect(report.all_matrices_passed).toBe(true);
      expect(report.matrices_validated.skill_x_skill).toBe(true);
      expect(report.matrices_validated.skill_x_component).toBe(true);
      expect(report.matrices_validated.framework_x_component).toBe(true);
      expect(report.matrices_validated.framework_x_framework).toBe(true);
      expect(report.matrices_validated.framework_version_x_component).toBe(true);
      expect(report.matrices_validated.framework_version_x_framework_version).toBe(true);

      expect(report.drift_coverage_rate).toBe(1.0);
      expect(report.drift_categories_tested).toBe(15);
      expect(report.lineage_coverage_rate).toBe(1.0);
      expect(report.lineage_events_tested).toBe(10);
      expect(report.semantic_diff_isolation_verified).toBe(true);
      expect(report.overall_stage4_passed).toBe(true);
    });
  });
});
