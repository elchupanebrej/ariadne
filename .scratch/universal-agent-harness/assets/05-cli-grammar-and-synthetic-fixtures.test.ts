import { describe, it, expect } from "vitest";
import {
  CLI_COMMANDS,
  CLI_EXIT_CODES,
  DRIFT_CATEGORIES,
  ENTITY_LINEAGE_TYPES,
  SYNTHETIC_FIXTURE_IDS,
  SYNTHETIC_FIXTURES,
  SyncCommandOptionsSchema,
  DiscoverCommandOptionsSchema,
  AnalyzeCommandOptionsSchema,
  ValidateCommandOptionsSchema,
  CliExecutionEnvelopeSchema,
  SyntheticFixtureDefinitionSchema,
  validateCanonicalIRDocument,
  evaluateSyntheticFixtureDiff,
  executeCliCommand,
  sha256Hex,
} from "./05-cli-grammar-and-synthetic-fixtures-schemas.js";
import {
  METAMODEL_VERSION,
  BASIS_VERSION,
  ANALYZER_VERSION,
  type CanonicalIRDocument,
} from "./02-metamodel-and-basis-schemas.js";

describe("Universal Agent Harness - Foundational CLI Grammar & Synthetic Fixtures (Stage 1)", () => {
  // ==========================================================================
  // 1. CLI Grammar & Command Envelopes
  // ==========================================================================

  describe("1. CLI Grammar Options & Schema Envelopes", () => {
    it("validates sync command options and execution envelope", () => {
      const options = {
        framework: "mattpocock/skills",
        all: false,
        store: ".harness-lab",
        force: true,
        json: true,
      };

      const parsedOptions = SyncCommandOptionsSchema.parse(options);
      expect(parsedOptions.framework).toBe("mattpocock/skills");
      expect(parsedOptions.force).toBe(true);

      const envelope = executeCliCommand("sync", options);
      expect(envelope.command).toBe("sync");
      expect(envelope.exit_code).toBe(CLI_EXIT_CODES.SUCCESS);
      expect(envelope.data.command).toBe("sync");

      const validatedEnvelope = CliExecutionEnvelopeSchema.parse(envelope);
      expect(validatedEnvelope.command).toBe("sync");
    });

    it("validates discover command options and execution envelope", () => {
      const options = {
        framework: "mattpocock/skills",
        store: ".harness-lab",
        json: true,
      };

      const parsedOptions = DiscoverCommandOptionsSchema.parse(options);
      expect(parsedOptions.framework).toBe("mattpocock/skills");

      const envelope = executeCliCommand("discover", options);
      expect(envelope.command).toBe("discover");
      expect(envelope.exit_code).toBe(CLI_EXIT_CODES.SUCCESS);
      expect(envelope.data.command).toBe("discover");

      const validatedEnvelope = CliExecutionEnvelopeSchema.parse(envelope);
      expect(validatedEnvelope.command).toBe("discover");
    });

    it("validates analyze command options and execution envelope", () => {
      const options = {
        framework: "mattpocock/skills",
        deterministic_only: true,
        metamodel_version: "1.0.0",
        basis_version: "1.0.0",
        analyzer_version: "1.0.0",
        json: true,
      };

      const parsedOptions = AnalyzeCommandOptionsSchema.parse(options);
      expect(parsedOptions.deterministic_only).toBe(true);

      const envelope = executeCliCommand("analyze", options);
      expect(envelope.command).toBe("analyze");
      expect(envelope.exit_code).toBe(CLI_EXIT_CODES.SUCCESS);
      expect(envelope.data.command).toBe("analyze");

      const validatedEnvelope = CliExecutionEnvelopeSchema.parse(envelope);
      expect(validatedEnvelope.command).toBe("analyze");
    });

    it("validates validate command options and execution envelope with failure", () => {
      const validEnvelope = executeCliCommand("validate", {
        framework: "mattpocock/skills",
        strict: false,
      });
      expect(validEnvelope.exit_code).toBe(CLI_EXIT_CODES.SUCCESS);

      const errorEnvelope = executeCliCommand("validate", {
        framework: "unsupported-custom-runtime",
        strict: true,
      });
      expect(errorEnvelope.exit_code).toBe(CLI_EXIT_CODES.VALIDATION_ERROR);
      if (errorEnvelope.data.command === "validate") {
        expect(errorEnvelope.data.valid).toBe(false);
        expect(errorEnvelope.data.errors.length).toBeGreaterThan(0);
      }
    });
  });

  // ==========================================================================
  // 2. Synthetic Drift Fixtures Suite (All 14 Fixtures)
  // ==========================================================================

  describe("2. Synthetic Drift Fixtures Data Definitions (14 Fixtures)", () => {
    it("verifies all 14 synthetic fixture definitions adhere strictly to schema", () => {
      expect(SYNTHETIC_FIXTURE_IDS.length).toBe(14);

      for (let i = 1; i <= 14; i++) {
        const fixtureId = SYNTHETIC_FIXTURE_IDS[i - 1]!;
        const fixture = SYNTHETIC_FIXTURES[fixtureId];

        expect(fixture).toBeDefined();
        expect(fixture.fixture_number).toBe(i);

        // Schema parse check
        const parsed = SyntheticFixtureDefinitionSchema.parse(fixture);
        expect(parsed.id).toBe(fixtureId);
        expect(parsed.v1_state.files.length).toBeGreaterThan(0);
        expect(parsed.v2_state.files.length).toBeGreaterThan(0);
      }
    });

    it("verifies Fixture 01: Phrasing change without semantic change", () => {
      const fix = SYNTHETIC_FIXTURES["fix-01-phrasing-change"];
      const diff = evaluateSyntheticFixtureDiff(fix);

      expect(diff.source_drift_detected).toBe(true);
      expect(diff.semantic_drift_detected).toBe(false);
      expect(diff.detected_drifts).toContain("source-drift");
      expect(diff.detected_drifts).not.toContain("contract-drift");
      expect(diff.matches_expected).toBe(true);
      expect(fix.expected_diff.stable_id_continuous).toBe(true);
    });

    it("verifies Fixture 02: Modality change from must to should", () => {
      const fix = SYNTHETIC_FIXTURES["fix-02-modality-change"];
      const diff = evaluateSyntheticFixtureDiff(fix);

      expect(diff.source_drift_detected).toBe(true);
      expect(diff.semantic_drift_detected).toBe(true);
      expect(diff.detected_drifts).toContain("contract-drift");
      expect(diff.detected_drifts).toContain("policy-drift");
      expect(fix.expected_diff.affected_dimensions).toEqual(["Contracts", "Policies"]);
      expect(diff.matches_expected).toBe(true);
    });

    it("verifies Fixture 03: Relocating a rule between files (moved lineage)", () => {
      const fix = SYNTHETIC_FIXTURES["fix-03-rule-relocation"];
      const diff = evaluateSyntheticFixtureDiff(fix);

      expect(diff.detected_drifts).toContain("structural-drift");
      expect(diff.semantic_drift_detected).toBe(false);
      expect(fix.expected_diff.entity_lineage_events[0]?.event_type).toBe("moved");
      expect(diff.matches_expected).toBe(true);
    });

    it("verifies Fixture 04: Renaming a skill (renamed lineage)", () => {
      const fix = SYNTHETIC_FIXTURES["fix-04-skill-rename"];
      const diff = evaluateSyntheticFixtureDiff(fix);

      expect(diff.detected_drifts).toContain("structural-drift");
      expect(fix.expected_diff.entity_lineage_events[0]?.event_type).toBe("renamed");
      expect(fix.expected_diff.entity_lineage_events[0]?.source_ids[0]).toBe("skl:fmk:git-helper");
      expect(fix.expected_diff.entity_lineage_events[0]?.target_ids[0]).toBe("skl:fmk:scm-assistant");
      expect(diff.matches_expected).toBe(true);
    });

    it("verifies Fixture 05: Splitting one skill into two (split lineage)", () => {
      const fix = SYNTHETIC_FIXTURES["fix-05-skill-split"];
      const diff = evaluateSyntheticFixtureDiff(fix);

      expect(diff.detected_drifts).toContain("structural-drift");
      expect(fix.expected_diff.entity_lineage_events[0]?.event_type).toBe("split");
      expect(fix.expected_diff.entity_lineage_events[0]?.source_ids.length).toBe(1);
      expect(fix.expected_diff.entity_lineage_events[0]?.target_ids.length).toBe(2);
      expect(diff.matches_expected).toBe(true);
    });

    it("verifies Fixture 06: Merging two skills into one (merged lineage)", () => {
      const fix = SYNTHETIC_FIXTURES["fix-06-skill-merge"];
      const diff = evaluateSyntheticFixtureDiff(fix);

      expect(diff.detected_drifts).toContain("structural-drift");
      expect(fix.expected_diff.entity_lineage_events[0]?.event_type).toBe("merged");
      expect(fix.expected_diff.entity_lineage_events[0]?.source_ids.length).toBe(2);
      expect(fix.expected_diff.entity_lineage_events[0]?.target_ids.length).toBe(1);
      expect(diff.matches_expected).toBe(true);
    });

    it("verifies Fixtures 07 & 09: Workflow reordering and branching (workflow-drift)", () => {
      const fix7 = SYNTHETIC_FIXTURES["fix-07-reorder-workflow-operations"];
      const diff7 = evaluateSyntheticFixtureDiff(fix7);
      expect(diff7.detected_drifts).toContain("workflow-drift");
      expect(diff7.detected_drifts).toContain("operation-drift");
      expect(diff7.matches_expected).toBe(true);

      const fix9 = SYNTHETIC_FIXTURES["fix-09-add-alternative-workflow-branch"];
      const diff9 = evaluateSyntheticFixtureDiff(fix9);
      expect(diff9.detected_drifts).toContain("workflow-drift");
      expect(diff9.detected_drifts).toContain("structural-drift");
      expect(diff9.matches_expected).toBe(true);
    });

    it("verifies Fixture 08: Changing policy precedence (policy-drift)", () => {
      const fix = SYNTHETIC_FIXTURES["fix-08-change-policy-precedence"];
      const diff = evaluateSyntheticFixtureDiff(fix);
      expect(diff.detected_drifts).toContain("policy-drift");
      expect(diff.semantic_drift_detected).toBe(true);
      expect(diff.matches_expected).toBe(true);
    });

    it("verifies Fixture 10: Changing shared principle across skills (trait-drift)", () => {
      const fix = SYNTHETIC_FIXTURES["fix-10-change-shared-principle-across-skills"];
      const diff = evaluateSyntheticFixtureDiff(fix);
      expect(diff.detected_drifts).toContain("trait-drift");
      expect(diff.semantic_drift_detected).toBe(true);
      expect(fix.expected_diff.affected_dimensions).toContain("Traits");
      expect(diff.matches_expected).toBe(true);
    });

    it("verifies Fixture 11: Missing supported environment adapter (runtime-drift)", () => {
      const fix = SYNTHETIC_FIXTURES["fix-11-missing-adapter"];
      const diff = evaluateSyntheticFixtureDiff(fix);
      expect(diff.detected_drifts).toContain("runtime-drift");
      expect(diff.detected_drifts).toContain("dependency-drift");
      expect(fix.expected_diff.expected_validation_status).toBe("invalid");
      expect(fix.expected_diff.expected_error_code).toBe("UNSUPPORTED_ADAPTER_ERROR");
      expect(diff.matches_expected).toBe(true);
    });

    it("verifies Fixture 12: Emergence of a previously unknown component (created lineage)", () => {
      const fix = SYNTHETIC_FIXTURES["fix-12-unknown-component-emergence"];
      const diff = evaluateSyntheticFixtureDiff(fix);
      expect(diff.detected_drifts).toContain("structural-drift");
      expect(fix.expected_diff.entity_lineage_events[0]?.event_type).toBe("created");
      expect(fix.expected_diff.entity_lineage_events[0]?.source_ids.length).toBe(0);
      expect(diff.matches_expected).toBe(true);
    });

    it("verifies Fixture 13: Basis version bump with unchanged source (basis-drift without source-drift)", () => {
      const fix = SYNTHETIC_FIXTURES["fix-13-basis-version-bump"];
      const diff = evaluateSyntheticFixtureDiff(fix);

      expect(diff.source_drift_detected).toBe(false);
      expect(diff.semantic_drift_detected).toBe(false);
      expect(diff.detected_drifts).toContain("basis-drift");
      expect(diff.detected_drifts).not.toContain("source-drift");
      expect(diff.matches_expected).toBe(true);
    });

    it("verifies Fixture 14: Analyzer version bump with unchanged source (analyzer-drift without source-drift)", () => {
      const fix = SYNTHETIC_FIXTURES["fix-14-analyzer-version-bump"];
      const diff = evaluateSyntheticFixtureDiff(fix);

      expect(diff.source_drift_detected).toBe(false);
      expect(diff.semantic_drift_detected).toBe(false);
      expect(diff.detected_drifts).toContain("analyzer-drift");
      expect(diff.detected_drifts).not.toContain("source-drift");
      expect(diff.matches_expected).toBe(true);
    });
  });

  // ==========================================================================
  // 3. Validation Oracles & Invariants
  // ==========================================================================

  describe("3. Validation Oracles & Invariant Checks", () => {
    const sampleProvenance = {
      source_reference: {
        repository: "https://github.com/mattpocock/skills",
        commit_sha: "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2",
        file_path: "skills/tdd/SKILL.md",
        line_range: { start: 1, end: 45 },
        content_hash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      },
      extraction_method: "deterministic-ast" as const,
      analyzer_version: "1.0.0",
      basis_version: "1.0.0",
      confidence: 1.0,
      rationale: "Extracted from markdown AST YAML frontmatter",
      extracted_at: "2026-10-12T00:00:00Z",
    };

    function buildBaseValidDoc(): CanonicalIRDocument {
      return {
        metamodel_version: "1.0.0",
        basis_version: "1.0.0",
        analyzer_version: "1.0.0",
        generated_at: "2026-10-12T00:00:00Z",
        framework: {
          id: "fmk:mattpocock-skills",
          name: "Matt Pocock Agent Skills",
          slug: "mattpocock-skills",
          description: "Standardized agent skills collection",
          repository_url: "https://github.com/mattpocock/skills",
          default_adapter: "agent-skills-runtime",
          created_at: "2026-10-12T00:00:00Z",
        },
        framework_version: {
          id: "fmk-ver:mattpocock-skills:a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2",
          framework_id: "fmk:mattpocock-skills",
          commit_sha: "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2",
          version_tag: "v1.2.0",
          basis_version: "1.0.0",
          analyzer_version: "1.0.0",
          snapshot_hash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
          extracted_at: "2026-10-12T00:00:00Z",
          skills_count: 1,
          components_count: 1,
          remainder_metrics: {
            total_source_bytes: 1200,
            normalized_bytes: 1200,
            unnormalized_bytes: 0,
            unnormalized_remainder_ratio: 0.0,
            normative_coverage_ratio: 1.0,
          },
        },
        skills: [
          {
            id: "skill:mattpocock-skills:tdd",
            framework_id: "fmk:mattpocock-skills",
            name: "Test Driven Development",
            slug: "tdd",
            description: "Strict red-green-refactor loop",
          },
        ],
        skill_versions: [
          {
            id: "skill-ver:mattpocock-skills:tdd:a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2",
            skill_id: "skill:mattpocock-skills:tdd",
            framework_version_id: "fmk-ver:mattpocock-skills:a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2",
            provenance: sampleProvenance,
            component_ids: ["cmp:mattpocock-skills:tdd:Contracts:precondition-clean-tree"],
            workflow_ids: ["wf:mattpocock-skills:tdd:red-green-loop"],
            artifact_ids: ["art:mattpocock-skills:test-report"],
            remainder: {
              slices: [],
              metrics: {
                total_source_bytes: 1200,
                normalized_bytes: 1200,
                unnormalized_bytes: 0,
                unnormalized_remainder_ratio: 0.0,
                normative_coverage_ratio: 1.0,
              },
            },
          },
        ],
        component_definitions: [
          {
            id: "cmp:mattpocock-skills:tdd:Contracts:precondition-clean-tree",
            dimension: "Contracts",
            name: "Clean Git Tree Precondition",
            description: "Ensures the working tree is pristine before beginning test-driven loop",
            normative_statement: "The agent MUST verify git working directory status is clean before creating new tests",
            attributes: {
              preconditions: ["git status is clean"],
              postconditions: ["all new changes committed"],
              invariants: ["existing tests stay green"],
              capability_requirements: ["git-cli", "test-runner"],
            },
            provenance: sampleProvenance,
          },
        ],
        component_instances: [
          {
            id: "inst:skill-ver:mattpocock-skills:tdd:inst-precondition",
            definition_id: "cmp:mattpocock-skills:tdd:Contracts:precondition-clean-tree",
            skill_version_id: "skill-ver:mattpocock-skills:tdd:a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2",
            provenance: sampleProvenance,
          },
        ],
        relationships: [],
        artifact_definitions: [
          {
            id: "art:mattpocock-skills:test-report",
            name: "Test Report",
            role: "output",
            format: "json",
            provenance: sampleProvenance,
          },
        ],
        workflow_definitions: [
          {
            id: "wf:mattpocock-skills:tdd:red-green-loop",
            skill_id: "skill:mattpocock-skills:tdd",
            name: "Red Green Loop",
            entry_step_id: "step-1",
            steps: [
              {
                step_id: "step-1",
                operation_id: "cmp:mattpocock-skills:tdd:Contracts:precondition-clean-tree",
                next_step_ids: [],
              },
            ],
            provenance: sampleProvenance,
          },
        ],
        extraction_claims: [
          {
            id: "clm:analyzer-v1:1234abcd",
            subject_entity_id: "cmp:mattpocock-skills:tdd:Contracts:precondition-clean-tree",
            claim_type: "component_mapping",
            statement: "The section 'Preconditions' specifies a normative contract",
            provenance: sampleProvenance,
          },
        ],
        remainder: {
          slices: [],
          metrics: {
            total_source_bytes: 1200,
            normalized_bytes: 1200,
            unnormalized_bytes: 0,
            unnormalized_remainder_ratio: 0.0,
            normative_coverage_ratio: 1.0,
          },
        },
      };
    }

    it("validates a compliant Canonical IR document", () => {
      const validDoc = buildBaseValidDoc();
      const result = validateCanonicalIRDocument(validDoc, { strict: true });
      expect(result.valid).toBe(true);
      expect(result.errors.length).toBe(0);
    });

    it("rejects reflexive relationships in validation oracle", () => {
      const invalidDoc = buildBaseValidDoc();
      invalidDoc.relationships = [
        {
          id: "rel:cmp:self:invokes:cmp:self",
          kind: "invokes",
          source_id: "cmp:mattpocock-skills:tdd:Contracts:precondition-clean-tree",
          target_id: "cmp:mattpocock-skills:tdd:Contracts:precondition-clean-tree", // Reflexive!
          provenance: sampleProvenance,
        },
      ];

      const result = validateCanonicalIRDocument(invalidDoc);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.rule === "NON_REFLEXIVE_RELATIONSHIP")).toBe(true);
    });

    it("rejects dangling relationship target in validation oracle", () => {
      const invalidDoc = buildBaseValidDoc();
      invalidDoc.relationships = [
        {
          id: "rel:cmp:test:invokes:dangling",
          kind: "invokes",
          source_id: "cmp:mattpocock-skills:tdd:Contracts:precondition-clean-tree",
          target_id: "cmp:mattpocock-skills:tdd:Contracts:non-existent", // Dangling!
          provenance: sampleProvenance,
        },
      ];

      const result = validateCanonicalIRDocument(invalidDoc);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.rule === "DANGLING_RELATIONSHIP_TARGET")).toBe(true);
    });

    it("fails strict mode when unnormalized remainder is non-zero", () => {
      const docWithRemainder = buildBaseValidDoc();
      docWithRemainder.remainder = {
        slices: [
          {
            id: "rem:1234abcd",
            source_reference: sampleProvenance.source_reference,
            raw_content: "<!-- unmapped comment -->",
            context_category: "inline_comment",
            reason: "Developer comment not bound to normative requirement",
          },
        ],
        metrics: {
          total_source_bytes: 1200,
          normalized_bytes: 600,
          unnormalized_bytes: 600,
          unnormalized_remainder_ratio: 0.5,
          normative_coverage_ratio: 0.5,
        },
      };

      const laxResult = validateCanonicalIRDocument(docWithRemainder, { strict: false });
      expect(laxResult.valid).toBe(true);

      const strictResult = validateCanonicalIRDocument(docWithRemainder, { strict: true });
      expect(strictResult.valid).toBe(false);
      expect(strictResult.errors.some((e) => e.rule === "STRICT_ZERO_REMAINDER")).toBe(true);
    });
  });
});
