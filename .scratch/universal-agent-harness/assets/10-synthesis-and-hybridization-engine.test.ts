/**
 * Universal Agent Harness - Synthesis and Hybridization Engine Test Suite
 *
 * Validates Stage 6 specifications:
 * 1. Declarative Hybridization Recipes & Manifest Schemas
 * 2. Cross-Framework Component Hybridization across Basis Dimensions (B1-B9)
 * 3. Policy Conflict Detection (invariant, precedence, resource state, workflow execution path)
 * 4. Policy Reconciliation & Arbitration (conservative-most-restrictive, strict-precedence, explicit-override, synthesis-union)
 * 5. Cross-Framework Graph Rewiring using the 18 Typed Relationship Kinds
 * 6. Multi-Target Re-composition (Portable SKILL.md and Native Formats)
 * 7. Stage 6 Acceptance Quality Gates (Structural, Compatibility, Fatal Collisions == 0, Provenance)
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
  HybridizationRecipeSchema,
  DetectedPolicyConflictSchema,
  ReconciledResolutionSchema,
  HybridComponentDefinitionSchema,
  HybridCanonicalIRDocumentSchema,
  SynthesizedHarnessPackageSchema,
  Stage6SynthesisReportSchema,
  detectPolicyConflicts,
  reconcilePolicies,
  hybridizeComponents,
  rewireRelationships,
  recomposeSynthesizedHarness,
  auditStage6SynthesisEngine,
  CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK,
  type HybridizationRecipe,
  type HybridComponentDefinition,
  type HybridCanonicalIRDocument,
} from "./10-synthesis-and-hybridization-engine-schemas.js";
import type { BasisDimension } from "./02-metamodel-and-basis-schemas.js";

function makeTestComponent(
  id: string,
  dimension: BasisDimension,
  name: string,
  desc: string,
  repo: string,
  commit: string
): HybridComponentDefinition {
  const hash = createHash("sha256").update(id).digest("hex");
  return {
    id,
    dimension,
    name,
    description: desc,
    normative_statement: desc,
    attributes: {},
    provenance: {
      source_reference: {
        repository: repo,
        commit_sha: commit,
        file_path: "test.md",
        line_range: { start: 1, end: 5 },
        content_hash: hash,
      },
      extraction_method: "deterministic-ast",
      analyzer_version: "1.0.0",
      basis_version: "1.0.0",
      confidence: 1.0,
      rationale: "test component",
    },
    hybrid_sources: [
      {
        framework_id: repo,
        commit_sha: commit,
        file_path: "test.md",
        line_range: { start: 1, end: 5 },
        content_hash: hash,
      },
    ],
    reconciled_conflicts: [],
  };
}

describe("Universal Agent Harness - Synthesis & Hybridization Engine (Stage 6)", () => {
  const mattpocockIR = decomposeMattPocockSkills(MATTPOCOCK_SKILLS_SNAPSHOT);
  const pstackIR = decomposePstack(BACKNOTPROP_PSTACK_SNAPSHOT);

  const sourcesMap = new Map([
    ["mattpocock/skills", mattpocockIR],
    ["backnotprop/pstack", pstackIR],
  ]);

  // ==========================================================================
  // 1. Declarative Hybridization Recipes & Manifests
  // ==========================================================================

  describe("1. Declarative Hybridization Recipes & Manifests", () => {
    it("validates canonical hybrid recipe schema", () => {
      expect(() =>
        HybridizationRecipeSchema.parse(CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK)
      ).not.toThrow();

      expect(CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK.sources.length).toBe(2);
      expect(CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK.arbitration_strategy).toBe(
        "conservative-most-restrictive"
      );
      expect(CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK.objective).toBe("safety-first");
    });

    it("rejects recipe with malformed recipe_id", () => {
      const invalidRecipe = {
        ...CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK,
        recipe_id: "invalid-id-without-prefix",
      };
      expect(() => HybridizationRecipeSchema.parse(invalidRecipe)).toThrow();
    });

    it("rejects recipe with empty sources array", () => {
      const invalidRecipe = {
        ...CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK,
        sources: [],
      };
      expect(() => HybridizationRecipeSchema.parse(invalidRecipe)).toThrow();
    });
  });

  // ==========================================================================
  // 2. Cross-Framework Component Hybridization
  // ==========================================================================

  describe("2. Cross-Framework Component Hybridization", () => {
    it("combines basis components across frameworks with namespace prefixing", () => {
      const { components, relationships, remainderContainer, remainderMetrics } =
        hybridizeComponents(sourcesMap, CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK);

      expect(components.length).toBeGreaterThan(0);
      expect(relationships.length).toBeGreaterThan(0);

      // Verify prefixing
      const pstackComps = components.filter((c) => c.id.startsWith("cmp:hybrid:pstack:"));
      const mattpocockComps = components.filter((c) =>
        c.id.startsWith("cmp:hybrid:mattpocock:")
      );

      expect(pstackComps.length).toBeGreaterThan(0);
      expect(mattpocockComps.length).toBeGreaterThan(0);

      // Verify hybrid provenance
      for (const comp of components) {
        expect(() => HybridComponentDefinitionSchema.parse(comp)).not.toThrow();
        expect(comp.hybrid_sources.length).toBeGreaterThanOrEqual(1);
        expect(comp.hybrid_sources[0].commit_sha).toHaveLength(40);
        expect(comp.hybrid_sources[0].content_hash).toBeDefined();
      }

      // Verify remainder accounting
      expect(remainderContainer.slices.length).toBeGreaterThan(0);
      expect(
        remainderMetrics.normalized_bytes + remainderMetrics.unnormalized_bytes
      ).toBeLessThanOrEqual(remainderMetrics.total_source_bytes);
    });

    it("filters components by dimension when specified in recipe", () => {
      const customRecipe: HybridizationRecipe = {
        ...CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK,
        recipe_id: "synth:recipe:filtered-dimensions",
        sources: [
          {
            framework_id: "backnotprop/pstack",
            commit_sha: "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b",
            namespace_prefix: "pstack",
            priority_rank: 1,
            include_dimensions: ["Policies", "Contracts"],
          },
        ],
      };

      const { components } = hybridizeComponents(sourcesMap, customRecipe);
      expect(components.length).toBeGreaterThan(0);
      for (const c of components) {
        expect(["Policies", "Contracts"]).toContain(c.dimension);
      }
    });
  });

  // ==========================================================================
  // 3. Policy Conflict Detection Engine
  // ==========================================================================

  describe("3. Policy Conflict Detection Engine", () => {
    it("detects fatal invariant collision between auto-commit and blast-radius restriction", () => {
      const testComponents: HybridComponentDefinition[] = [
        makeTestComponent(
          "cmp:hybrid:mattpocock:Operations:auto-commit",
          "Operations",
          "auto-commit",
          "The agent MUST commit changes immediately once tests are green.",
          "mattpocock/skills",
          "d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5"
        ),
        makeTestComponent(
          "cmp:hybrid:pstack:Policies:blast-radius",
          "Policies",
          "blast-radius",
          "The agent MUST NOT commit changes without confirmation; guardrails block unapproved writes.",
          "backnotprop/pstack",
          "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b"
        ),
      ];

      const conflicts = detectPolicyConflicts(testComponents, []);
      expect(conflicts.length).toBe(1);
      expect(conflicts[0].category).toBe("invariant_collision");
      expect(conflicts[0].severity).toBe("fatal");
      expect(conflicts[0].entity_a_id).toBe("cmp:hybrid:mattpocock:Operations:auto-commit");
      expect(conflicts[0].entity_b_id).toBe("cmp:hybrid:pstack:Policies:blast-radius");
    });

    it("detects precedence collision between permissive and whitelisted shell execution", () => {
      const testComponents: HybridComponentDefinition[] = [
        makeTestComponent(
          "cmp:hybrid:framework_a:Operations:run-cmd",
          "Operations",
          "run-cmd",
          "Allows arbitrary command execution with unrestricted shell access.",
          "repo_a",
          "0000000000000000000000000000000000000001"
        ),
        makeTestComponent(
          "cmp:hybrid:framework_b:Policies:sandbox",
          "Policies",
          "sandbox",
          "Enforces isolated execution sandbox with allowlist only tools.",
          "repo_b",
          "0000000000000000000000000000000000000002"
        ),
      ];

      const conflicts = detectPolicyConflicts(testComponents, []);
      expect(conflicts.length).toBe(1);
      expect(conflicts[0].category).toBe("precedence_collision");
      expect(conflicts[0].severity).toBe("warning");
    });

    it("detects execution path collision on workflow retry limits", () => {
      const testComponents: HybridComponentDefinition[] = [
        makeTestComponent(
          "cmp:hybrid:source1:Workflows:infinite-heal",
          "Workflows",
          "infinite-heal",
          "Executes infinite retry loop until test suite terminates green.",
          "source1",
          "1111111111111111111111111111111111111111"
        ),
        makeTestComponent(
          "cmp:hybrid:source2:Workflows:bounded-heal",
          "Workflows",
          "bounded-heal",
          "Executes bounded retry with max iterations = 3 then fail fast.",
          "source2",
          "2222222222222222222222222222222222222222"
        ),
      ];

      const conflicts = detectPolicyConflicts(testComponents, []);
      expect(conflicts.length).toBe(1);
      expect(conflicts[0].category).toBe("execution_path_collision");
      expect(conflicts[0].severity).toBe("fatal");
    });
  });

  // ==========================================================================
  // 4. Policy Reconciliation & Conflict Arbitration
  // ==========================================================================

  describe("4. Policy Reconciliation & Conflict Arbitration", () => {
    it("arbitrates conflict via conservative-most-restrictive strategy", () => {
      const testComponents: HybridComponentDefinition[] = [
        makeTestComponent(
          "cmp:hybrid:mattpocock:Operations:auto-commit",
          "Operations",
          "auto-commit",
          "The agent MUST commit changes immediately.",
          "mattpocock/skills",
          "d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5"
        ),
        makeTestComponent(
          "cmp:hybrid:pstack:Policies:blast-radius",
          "Policies",
          "blast-radius",
          "The agent MUST NOT commit changes without confirmation; blast-radius policy.",
          "backnotprop/pstack",
          "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b"
        ),
      ];

      const conflicts = detectPolicyConflicts(testComponents, []);
      const { resolutions, unresolvedFatalCount } = reconcilePolicies(
        conflicts,
        testComponents,
        CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK
      );

      expect(unresolvedFatalCount).toBe(0);
      expect(resolutions.length).toBe(1);
      expect(resolutions[0].status).toBe("resolved");
      expect(resolutions[0].winning_source_prefix).toBe("pstack");
    });

    it("arbitrates conflict via strict-precedence strategy", () => {
      const recipePrecedence: HybridizationRecipe = {
        ...CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK,
        recipe_id: "synth:recipe:strict-precedence-test",
        arbitration_strategy: "strict-precedence",
        explicit_rules: [],
      };

      const testComponents: HybridComponentDefinition[] = [
        makeTestComponent(
          "cmp:hybrid:mattpocock:Operations:auto-commit",
          "Operations",
          "auto-commit",
          "The agent MUST commit changes immediately.",
          "mattpocock/skills",
          "d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5"
        ),
        makeTestComponent(
          "cmp:hybrid:pstack:Policies:blast-radius",
          "Policies",
          "blast-radius",
          "The agent MUST NOT commit changes without confirmation; blast-radius policy.",
          "backnotprop/pstack",
          "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b"
        ),
      ];

      const conflicts = detectPolicyConflicts(testComponents, []);
      const { resolutions, unresolvedFatalCount } = reconcilePolicies(
        conflicts,
        testComponents,
        recipePrecedence
      );

      expect(unresolvedFatalCount).toBe(0);
      expect(resolutions[0].status).toBe("resolved");
      expect(resolutions[0].winning_source_prefix).toBe("pstack"); // Rank 1 beats Rank 2
    });

    it("arbitrates conflict via explicit override rule", () => {
      const explicitRecipe: HybridizationRecipe = {
        ...CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK,
        recipe_id: "synth:recipe:explicit-override-test",
        arbitration_strategy: "explicit-override",
        explicit_rules: [
          {
            rule_id: "rule:custom-commit-override",
            target_component_pattern: "auto-commit",
            winning_source_prefix: "mattpocock",
            action: "override_text",
            custom_text: "The agent MUST run unit tests before any commit is permitted.",
            justification: "Explicit domain preference for Matt Pocock test-first rule.",
          },
        ],
      };

      const testComponents: HybridComponentDefinition[] = [
        makeTestComponent(
          "cmp:hybrid:mattpocock:Operations:auto-commit",
          "Operations",
          "auto-commit",
          "The agent MUST commit changes immediately.",
          "mattpocock/skills",
          "d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5"
        ),
        makeTestComponent(
          "cmp:hybrid:pstack:Policies:blast-radius",
          "Policies",
          "blast-radius",
          "The agent MUST NOT commit changes without confirmation; blast-radius policy.",
          "backnotprop/pstack",
          "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b"
        ),
      ];

      const conflicts = detectPolicyConflicts(testComponents, []);
      const { reconciledComponents, resolutions, unresolvedFatalCount } = reconcilePolicies(
        conflicts,
        testComponents,
        explicitRecipe
      );

      expect(unresolvedFatalCount).toBe(0);
      expect(resolutions[0].winning_source_prefix).toBe("mattpocock");
      expect(resolutions[0].strategy_applied).toBe("explicit-override");

      const modifiedComp = reconciledComponents.find(
        (c) => c.id === "cmp:hybrid:mattpocock:Operations:auto-commit"
      );
      expect(modifiedComp?.description).toContain("run unit tests before any commit");
    });

    it("flags unresolved fatal collision when explicit override is required but rule is missing", () => {
      const brokenExplicitRecipe: HybridizationRecipe = {
        ...CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK,
        recipe_id: "synth:recipe:missing-override-rule",
        arbitration_strategy: "explicit-override",
        explicit_rules: [], // No rules provided!
      };

      const testComponents: HybridComponentDefinition[] = [
        makeTestComponent(
          "cmp:hybrid:mattpocock:Operations:auto-commit",
          "Operations",
          "auto-commit",
          "The agent MUST commit changes immediately.",
          "mattpocock/skills",
          "d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5"
        ),
        makeTestComponent(
          "cmp:hybrid:pstack:Policies:blast-radius",
          "Policies",
          "blast-radius",
          "The agent MUST NOT commit changes without confirmation; blast-radius policy.",
          "backnotprop/pstack",
          "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b"
        ),
      ];

      const conflicts = detectPolicyConflicts(testComponents, []);
      const { resolutions, unresolvedFatalCount } = reconcilePolicies(
        conflicts,
        testComponents,
        brokenExplicitRecipe
      );

      expect(unresolvedFatalCount).toBe(1);
      expect(resolutions[0].status).toBe("unresolved_fatal");
    });
  });

  // ==========================================================================
  // 5. Relationship Graph Rewiring
  // ==========================================================================

  describe("5. Relationship Graph Rewiring across Heterogeneous Boundaries", () => {
    it("successfully rewires cross-framework edges using the 18 typed relationship kinds", () => {
      const { components, relationships } = hybridizeComponents(
        sourcesMap,
        CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK
      );

      const testComponents = [
        ...components,
        makeTestComponent(
          "cmp:hybrid:pstack:Policies:blast-radius",
          "Policies",
          "blast-radius",
          "Blast radius policy",
          "backnotprop/pstack",
          "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b"
        ),
        makeTestComponent(
          "cmp:hybrid:mattpocock:Operations:execute-tests",
          "Operations",
          "execute-tests",
          "Test execution command",
          "mattpocock/skills",
          "d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5"
        ),
      ];

      const rewired = rewireRelationships(
        testComponents,
        relationships,
        CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK
      );

      const crossEdge = rewired.find(
        (r) =>
          r.source_id === "cmp:hybrid:pstack:Policies:blast-radius" &&
          r.target_id === "cmp:hybrid:mattpocock:Operations:execute-tests" &&
          r.kind === "constrains"
      );

      expect(crossEdge).toBeDefined();
      expect(crossEdge?.kind).toBe("constrains");
    });

    it("throws error when rewiring specifies non-existent endpoint", () => {
      const invalidRecipe: HybridizationRecipe = {
        ...CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK,
        recipe_id: "synth:recipe:invalid-rewire",
        rewiring_rules: [
          {
            rule_id: "rewire:non-existent",
            kind: "depends_on",
            source_id: "cmp:hybrid:pstack:Policies:non-existent",
            target_id: "cmp:hybrid:mattpocock:Operations:also-non-existent",
            description: "Broken edge",
          },
        ],
      };

      expect(() => rewireRelationships([], [], invalidRecipe)).toThrowError(
        /invalid source_id/
      );
    });
  });

  // ==========================================================================
  // 6. Multi-Target Re-composition Pipeline
  // ==========================================================================

  describe("6. Multi-Target Re-composition Pipeline", () => {
    it("re-composes synthesized harness into Portable Agent Skills SKILL.md format", () => {
      const { components, relationships, remainderContainer, remainderMetrics } =
        hybridizeComponents(sourcesMap, CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK);

      const conflicts = detectPolicyConflicts(components, relationships);
      const { reconciledComponents, resolutions } = reconcilePolicies(
        conflicts,
        components,
        CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK
      );

      const hybridIR: HybridCanonicalIRDocument = {
        metamodel_version: "1.0.0",
        basis_version: "1.0.0",
        analyzer_version: "1.0.0",
        recipe_id: CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK.recipe_id,
        target_format: "portable",
        components: reconciledComponents,
        relationships,
        detected_conflicts: conflicts,
        resolutions,
        unnormalized_remainder: remainderContainer,
        remainder_metrics: remainderMetrics,
      };

      const pkg = recomposeSynthesizedHarness(
        hybridIR,
        CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK
      );

      expect(() => SynthesizedHarnessPackageSchema.parse(pkg)).not.toThrow();
      expect(pkg.target_format).toBe("portable");
      expect(pkg.files.length).toBe(1);

      const skillFile = pkg.files[0];
      expect(skillFile.file_path).toContain(".agent/skills/");
      expect(skillFile.file_path).toContain("SKILL.md");
      expect(skillFile.content).toContain('portable_schema_version: "1.0.0"');
      expect(skillFile.content).toContain("hybrid_sources:");
      expect(skillFile.content).toContain("backnotprop/pstack");
      expect(skillFile.content).toContain("mattpocock/skills");
      expect(skillFile.content).toContain("Normative Contracts & Invariants");
    });

    it("re-composes synthesized harness into Native Matt Pocock layout", () => {
      const nativeRecipe: HybridizationRecipe = {
        ...CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK,
        recipe_id: "synth:recipe:native-matt-test",
        target_format: "native-mattpocock",
      };

      const { components, relationships, remainderContainer, remainderMetrics } =
        hybridizeComponents(sourcesMap, nativeRecipe);

      const hybridIR: HybridCanonicalIRDocument = {
        metamodel_version: "1.0.0",
        basis_version: "1.0.0",
        analyzer_version: "1.0.0",
        recipe_id: nativeRecipe.recipe_id,
        target_format: "native-mattpocock",
        components,
        relationships,
        detected_conflicts: [],
        resolutions: [],
        unnormalized_remainder: remainderContainer,
        remainder_metrics: remainderMetrics,
      };

      const pkg = recomposeSynthesizedHarness(hybridIR, nativeRecipe);
      expect(pkg.target_format).toBe("native-mattpocock");
      expect(pkg.files.some((f) => f.file_path === "package.json")).toBe(true);
    });

    it("re-composes synthesized harness into Native PStack layout", () => {
      const nativeRecipe: HybridizationRecipe = {
        ...CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK,
        recipe_id: "synth:recipe:native-pstack-test",
        target_format: "native-pstack",
      };

      const { components, relationships, remainderContainer, remainderMetrics } =
        hybridizeComponents(sourcesMap, nativeRecipe);

      const hybridIR: HybridCanonicalIRDocument = {
        metamodel_version: "1.0.0",
        basis_version: "1.0.0",
        analyzer_version: "1.0.0",
        recipe_id: nativeRecipe.recipe_id,
        target_format: "native-pstack",
        components,
        relationships,
        detected_conflicts: [],
        resolutions: [],
        unnormalized_remainder: remainderContainer,
        remainder_metrics: remainderMetrics,
      };

      const pkg = recomposeSynthesizedHarness(hybridIR, nativeRecipe);
      expect(pkg.target_format).toBe("native-pstack");
      expect(pkg.files.some((f) => f.file_path === "pstack.yaml")).toBe(true);
      expect(pkg.files.some((f) => f.file_path === "roles/architect.yaml")).toBe(true);
    });
  });

  // ==========================================================================
  // 7. Stage 6 Acceptance Quality Gates
  // ==========================================================================

  describe("7. Stage 6 Acceptance Quality Gates", () => {
    it("passes Stage 6 quality gate audit for canonical hybrid harness", () => {
      const { components, relationships, remainderContainer, remainderMetrics } =
        hybridizeComponents(sourcesMap, CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK);

      const conflicts = detectPolicyConflicts(components, relationships);
      const { reconciledComponents, resolutions, unresolvedFatalCount } = reconcilePolicies(
        conflicts,
        components,
        CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK
      );

      const hybridIR: HybridCanonicalIRDocument = {
        metamodel_version: "1.0.0",
        basis_version: "1.0.0",
        analyzer_version: "1.0.0",
        recipe_id: CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK.recipe_id,
        target_format: "portable",
        components: reconciledComponents,
        relationships,
        detected_conflicts: conflicts,
        resolutions,
        unnormalized_remainder: remainderContainer,
        remainder_metrics: remainderMetrics,
      };

      const pkg = recomposeSynthesizedHarness(
        hybridIR,
        CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK
      );

      const report = auditStage6SynthesisEngine(
        pkg,
        hybridIR,
        CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK
      );

      expect(() => Stage6SynthesisReportSchema.parse(report)).not.toThrow();
      expect(report.overall_verdict).toBe("PASS");
      expect(report.unresolved_fatal_count).toBe(0);
      expect(report.structural_integrity_score).toBe(1.0);
      expect(report.contract_compatibility_score).toBe(1.0);
      expect(report.provenance_retention_ratio).toBe(1.0);
      expect(report.fatal_issues).toHaveLength(0);
    });

    it("deterministically fails Stage 6 audit when unresolved fatal collisions exist", () => {
      const brokenRecipe: HybridizationRecipe = {
        ...CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK,
        recipe_id: "synth:recipe:failing-fatal-audit",
        arbitration_strategy: "explicit-override",
        explicit_rules: [], // Missing rules
      };

      const testComponents: HybridComponentDefinition[] = [
        makeTestComponent(
          "cmp:hybrid:src1:Operations:force-push",
          "Operations",
          "force-push",
          "The agent MUST commit immediately and force push.",
          "src1",
          "1111111111111111111111111111111111111111"
        ),
        makeTestComponent(
          "cmp:hybrid:src2:Policies:safe-push",
          "Policies",
          "safe-push",
          "The agent MUST NOT commit or push without approval.",
          "src2",
          "2222222222222222222222222222222222222222"
        ),
      ];

      const conflicts = detectPolicyConflicts(testComponents, []);
      const { reconciledComponents, resolutions } = reconcilePolicies(
        conflicts,
        testComponents,
        brokenRecipe
      );

      const dummyMetrics = {
        total_source_bytes: 100,
        normalized_bytes: 100,
        unnormalized_bytes: 0,
        unnormalized_remainder_ratio: 0,
        normative_coverage_ratio: 1,
      };

      const dummyRemainder = {
        slices: [],
        metrics: dummyMetrics,
      };

      const hybridIR: HybridCanonicalIRDocument = {
        metamodel_version: "1.0.0",
        basis_version: "1.0.0",
        analyzer_version: "1.0.0",
        recipe_id: brokenRecipe.recipe_id,
        target_format: "portable",
        components: reconciledComponents,
        relationships: [],
        detected_conflicts: conflicts,
        resolutions,
        unnormalized_remainder: dummyRemainder,
        remainder_metrics: dummyMetrics,
      };

      const pkg = recomposeSynthesizedHarness(hybridIR, brokenRecipe);
      const report = auditStage6SynthesisEngine(pkg, hybridIR, brokenRecipe);

      expect(report.overall_verdict).toBe("FAIL");
      expect(report.unresolved_fatal_count).toBeGreaterThan(0);
      expect(report.fatal_issues.some((i) => i.includes("fatal collision"))).toBe(true);
    });

    it("deterministically fails Stage 6 audit when dangling relationships are present", () => {
      const { components, remainderContainer, remainderMetrics } =
        hybridizeComponents(sourcesMap, CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK);

      const danglingRel = {
        id: "rel:dangling",
        kind: "depends_on" as const,
        source_id: components[0].id,
        target_id: "cmp:hybrid:ghost:non-existent",
        description: "Broken edge",
        attributes: {},
        provenance: {
          source_reference: {
            repository: "ghost",
            commit_sha: "0000000000000000000000000000000000000000",
            file_path: "ghost.md",
            line_range: { start: 1, end: 1 },
            content_hash: "0000000000000000000000000000000000000000000000000000000000000000",
          },
          extraction_method: "manual-curation" as const,
          analyzer_version: "1.0.0",
          basis_version: "1.0.0",
          confidence: 1.0,
          rationale: "ghost",
        },
      };

      const hybridIR: HybridCanonicalIRDocument = {
        metamodel_version: "1.0.0",
        basis_version: "1.0.0",
        analyzer_version: "1.0.0",
        recipe_id: CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK.recipe_id,
        target_format: "portable",
        components,
        relationships: [danglingRel],
        detected_conflicts: [],
        resolutions: [],
        unnormalized_remainder: remainderContainer,
        remainder_metrics: remainderMetrics,
      };

      const pkg = recomposeSynthesizedHarness(
        hybridIR,
        CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK
      );

      const report = auditStage6SynthesisEngine(
        pkg,
        hybridIR,
        CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK
      );

      expect(report.overall_verdict).toBe("FAIL");
      expect(report.structural_integrity_score).toBeLessThan(1.0);
      expect(report.fatal_issues.some((i) => i.includes("dangling"))).toBe(true);
    });
  });
});
