import { describe, it, expect } from "vitest";
import {
  BASIS_DIMENSIONS,
  RELATIONSHIP_KINDS,
  METAMODEL_VERSION,
  BASIS_VERSION,
  ANALYZER_VERSION,
  CanonicalIRDocumentSchema,
  ComponentDefinitionSchema,
  RelationshipSchema,
  SourceProvenanceSchema,
  LosslessRemainderContainerSchema,
  ID_PATTERNS,
  RELATIONSHIP_CONTRACTS,
} from "./02-metamodel-and-basis-schemas.js";

describe("Universal Agent Harness Metamodel & Basis Schemas", () => {
  it("verifies basis dimension and relationship enumerations", () => {
    expect(BASIS_DIMENSIONS).toHaveLength(9);
    expect(RELATIONSHIP_KINDS).toHaveLength(18);
    expect(Object.keys(RELATIONSHIP_CONTRACTS)).toHaveLength(18);
    expect(METAMODEL_VERSION).toBe("1.0.0");
    expect(BASIS_VERSION).toBe("1.0.0");
    expect(ANALYZER_VERSION).toBe("1.0.0");
  });

  it("validates regex patterns for stable entity IDs", () => {
    expect(ID_PATTERNS.Framework.test("fmk:mattpocock-skills")).toBe(true);
    expect(ID_PATTERNS.FrameworkVersion.test("fmk-ver:mattpocock-skills:abcdef0123456789abcdef0123456789abcdef01")).toBe(true);
    expect(ID_PATTERNS.Skill.test("skill:mattpocock-skills:tdd")).toBe(true);
    expect(ID_PATTERNS.SkillVersion.test("skill-ver:mattpocock-skills:tdd:abcdef0123456789abcdef0123456789abcdef01")).toBe(true);
    expect(ID_PATTERNS.ComponentDefinition.test("cmp:mattpocock-skills:tdd:Contracts:precondition-clean-tree")).toBe(true);
    expect(ID_PATTERNS.Relationship.test("rel:cmp:1:invokes:cmp:2")).toBe(true);
  });

  it("validates a full canonical IR document with 15 entities and lossless remainder", () => {
    const sampleProvenance = {
      source_reference: {
        repository: "github.com/mattpocock/skills",
        commit_sha: "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2",
        file_path: "skills/tdd/SKILL.md",
        line_range: { start: 1, end: 45 },
        content_hash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      },
      extraction_method: "deterministic-ast" as const,
      analyzer_version: "1.0.0",
      basis_version: "1.0.0",
      confidence: 1.0,
      rationale: "Extracted from markdown AST YAML frontmatter and normative section headers",
      extracted_at: "2026-10-12T00:00:00Z",
    };

    const sampleDoc = {
      metamodel_version: "1.0.0" as const,
      basis_version: "1.0.0" as const,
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
          normalized_bytes: 1100,
          unnormalized_bytes: 100,
          unnormalized_remainder_ratio: 0.0833,
          normative_coverage_ratio: 0.9167,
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
            slices: [
              {
                id: "rem:1234abcd",
                source_reference: sampleProvenance.source_reference,
                raw_content: "<!-- developer note: keep test runner fast -->",
                context_category: "inline_comment" as const,
                reason: "Developer comment not bound to normative requirement",
              },
            ],
            metrics: {
              total_source_bytes: 1200,
              normalized_bytes: 1100,
              unnormalized_bytes: 100,
              unnormalized_remainder_ratio: 0.0833,
              normative_coverage_ratio: 0.9167,
            },
          },
        },
      ],
      component_definitions: [
        {
          id: "cmp:mattpocock-skills:tdd:Contracts:precondition-clean-tree",
          dimension: "Contracts" as const,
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
      relationships: [
        {
          id: "rel:skill:tdd:depends_on:cmp:clean-tree",
          kind: "depends_on" as const,
          source_id: "skill:mattpocock-skills:tdd",
          target_id: "cmp:mattpocock-skills:tdd:Contracts:precondition-clean-tree",
          provenance: sampleProvenance,
        },
      ],
      artifact_definitions: [
        {
          id: "art:mattpocock-skills:test-report",
          name: "Test Report",
          role: "output" as const,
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
          claim_type: "component_mapping" as const,
          statement: "The section 'Preconditions' specifies a normative contract",
          provenance: sampleProvenance,
        },
      ],
      remainder: {
        slices: [],
        metrics: {
          total_source_bytes: 1200,
          normalized_bytes: 1100,
          unnormalized_bytes: 100,
          unnormalized_remainder_ratio: 0.0833,
          normative_coverage_ratio: 0.9167,
        },
      },
    };

    const parsed = CanonicalIRDocumentSchema.safeParse(sampleDoc);
    if (!parsed.success) {
      console.error(JSON.stringify(parsed.error.issues, null, 2));
    }
    expect(parsed.success).toBe(true);
  });

  it("rejects self-referential relationships", () => {
    const invalidRel = {
      id: "rel:cmp:self:invokes:cmp:self",
      kind: "invokes" as const,
      source_id: "cmp:item:1",
      target_id: "cmp:item:1",
      provenance: {
        source_reference: {
          repository: "repo",
          commit_sha: "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2",
          file_path: "file.md",
          line_range: { start: 1, end: 2 },
          content_hash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
        },
        extraction_method: "deterministic-ast" as const,
        analyzer_version: "1.0.0",
        basis_version: "1.0.0",
        confidence: 1.0,
        rationale: "test",
        extracted_at: "2026-10-12T00:00:00Z",
      },
    };

    const result = RelationshipSchema.safeParse(invalidRel);
    expect(result.success).toBe(false);
  });
});
