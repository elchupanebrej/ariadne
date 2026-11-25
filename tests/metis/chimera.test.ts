import { describe, expect, it } from "vitest";
import {
  ChimeraSynthesizer,
  JudgmentRequestSchema,
  synthesizeModalSemanticCore,
} from "../../src/metis/synthesis/chimera.js";
import { analyzeSnapshotFiles } from "../../src/metis/extraction/decomposition.js";
import { CanonicalIRDocumentSchema, type ComponentDefinition } from "../../src/metis/metamodel/schema.js";

const mattPocockFramework = {
  framework_id: "fmk:mattpocock-skills",
  name: "Matt Pocock Skills",
  slug: "mattpocock-skills",
  description: "Matt Pocock agent skills library",
  repository_url: "https://example.test/mattpocock.git",
  default_ref: "main",
  adapter_type: "agent-skills",
  discovery_patterns: ["**/*"],
  exclude_patterns: [],
  max_file_size_bytes: 100_000,
  tags: [],
  enabled: true,
  reference_role: "primary" as const,
};

const superpowersFramework = {
  framework_id: "fmk:obra-superpowers",
  name: "Superpowers Harness",
  slug: "obra-superpowers",
  description: "Obra Superpowers agent harness",
  repository_url: "https://example.test/superpowers.git",
  default_ref: "main",
  adapter_type: "agent-skills",
  discovery_patterns: ["**/*"],
  exclude_patterns: [],
  max_file_size_bytes: 100_000,
  tags: [],
  enabled: true,
  reference_role: "primary" as const,
};

function sourceDocuments() {
  const mattFiles = new Map([
    [
      "skills/tdd/SKILL.md",
      [
        "---",
        "name: tdd",
        "description: Test driven development fast loop",
        "---",
        "# TDD",
        "Always write a failing test before implementation.",
        "## Policy: Fast Inline Feedback",
        "For small fixes, execute targeted test runners inline without worktree overhead.",
      ].join("\n"),
    ],
  ]);
  const superpowersFiles = new Map([
    [
      "skills/test-driven-development/SKILL.md",
      [
        "---",
        "name: test-driven-development",
        "description: Strict isolated test driven development",
        "---",
        "# Test Driven Development",
        "Red-Green-Refactor cycle with architectural verification.",
        "## Policy: Strict Isolated Worktree",
        "Every task must run in an isolated git worktree with subagent review before merging.",
      ].join("\n"),
    ],
  ]);
  const matt = analyzeSnapshotFiles({
    framework: mattPocockFramework,
    commitSha: "1111111111111111111111111111111111111111",
    files: mattFiles,
    generatedAt: "2026-10-18T00:00:00.000Z",
  }).document;
  const superpowers = analyzeSnapshotFiles({
    framework: superpowersFramework,
    commitSha: "2222222222222222222222222222222222222222",
    files: superpowersFiles,
    generatedAt: "2026-10-18T00:00:00.000Z",
  }).document;
  return [matt, superpowers];
}

const sharedContract: ComponentDefinition = {
  id: "comp:contract:tdd-red-green",
  dimension: "Contracts",
  name: "Red-Green-Refactor Cycle",
  description: "Always write a failing test before writing production code.",
  normative_statement: "Never commit production code without a failing test.",
} as unknown as ComponentDefinition;

const fastPolicy: ComponentDefinition = {
  id: "comp:policy:tdd-fast-inline",
  dimension: "Policies",
  name: "Fast Inline Policy",
  description: "Run targeted test runners inline for small fixes.",
  normative_statement: "Execute test runners in the local process for small scope tasks.",
} as unknown as ComponentDefinition;

describe("Chimera explicit synthesis input", () => {
  it("rejects source-document derivation without explicit grouping", () => {
    const synthesizer = new ChimeraSynthesizer();
    const documents = sourceDocuments();

    expect(() => synthesizer.synthesizeModalCore({
      targetSkillSlug: "tdd",
      sourceDocuments: documents,
    })).toThrow(/requires explicit sharedComponents, modeComponents or divergentComponents, equivalenceClassId/);

    expect(() => synthesizeModalSemanticCore({
      targetSkillSlug: "tdd",
      sourceDocuments: documents,
      sharedComponents: [sharedContract],
      modeComponents: { "fast-inline": [fastPolicy] },
    })).toThrow(/equivalenceClassId/);
  });

  it("uses only explicit shared and per-mode components and keeps the judgment pending", () => {
    const documents = sourceDocuments();
    const result = synthesizeModalSemanticCore({
      targetSkillSlug: "tdd",
      targetSkillName: "Test Driven Development",
      sourceDocuments: documents,
      equivalenceClassId: "eq:tdd-discipline",
      sharedComponents: [sharedContract],
      modeComponents: { "fast-inline": [fastPolicy] },
      modes: [
        {
          name: "standard",
          description: "Balanced standard workflow with automated test verification.",
          default: true,
        },
        {
          name: "fast-inline",
          description: "Lightweight single-process loop for targeted bugfixes.",
          condition_predicate: "task.scope == 'small'",
        },
        {
          name: "strict-isolated",
          description: "Quarantined git worktree with subagent review.",
          condition_predicate: "task.scope == 'large'",
        },
      ],
    });

    expect(result.shared_components.map((component) => component.id)).toEqual([sharedContract.id]);
    expect(result.mode_assignments["fast-inline"]).toEqual([fastPolicy.id]);
    expect(result.mode_assignments["strict-isolated"]).toEqual([]);
    expect(result.manifest.modes.map((mode) => mode.name)).toEqual([
      "standard",
      "fast-inline",
      "strict-isolated",
    ]);

    const request = JudgmentRequestSchema.parse(result.judgment_request);
    expect(request.status).toBe("pending_agent_review");
    expect(request.judgment).toBeUndefined();
    expect(request.equivalence_class_id).toBe("eq:tdd-discipline");
    expect(request.source_skills).toHaveLength(2);
    expect(request.proposed_modes.find((mode) => mode.name === "fast-inline")?.policy_assignments)
      .toEqual([fastPolicy.id]);

    const validatedDoc = CanonicalIRDocumentSchema.parse(result.canonical_document);
    expect(validatedDoc.component_definitions.map((component) => component.name)).toEqual([
      "Red-Green-Refactor Cycle",
      "Fast Inline Policy",
    ]);
  });

  it("does not deduplicate explicit components by normalized name", () => {
    const first: ComponentDefinition = {
      ...sharedContract,
      id: "comp:contract:first",
      name: "Test Discipline",
      normative_statement: "Write the failing test first.",
    };
    const second: ComponentDefinition = {
      ...sharedContract,
      id: "comp:contract:second",
      name: "test-discipline!",
      normative_statement: "Write the failing test first.",
    };

    const result = synthesizeModalSemanticCore({
      targetSkillSlug: "tdd",
      sharedComponents: [first, second],
      modeComponents: {},
      equivalenceClassId: "eq:tdd",
    });

    expect(result.shared_components.map((component) => component.id)).toEqual([
      "comp:contract:first",
      "comp:contract:second",
    ]);
  });
});
