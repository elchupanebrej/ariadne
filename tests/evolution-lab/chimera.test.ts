import { describe, expect, it } from "vitest";
import {
  ChimeraSynthesizer,
  JudgmentRequestSchema,
  ModalSkillManifestSchema,
} from "../../src/evolution-lab/synthesis/chimera.js";
import { analyzeSnapshotFiles } from "../../src/evolution-lab/extraction/decomposition.js";
import { CanonicalIRDocumentSchema } from "../../src/evolution-lab/metamodel/schema.js";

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

describe("Chimera Dialectical Synthesis Engine", () => {
  it("reconciles overlapping equivalence classes into a single Modal Semantic Core with ADR-0031 JudgmentRequest", () => {
    // 1. Matt Pocock TDD skill: emphasizes fast feedback and inline test iteration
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
          "## Contract",
          "Never write production code without a failing unit test.",
          "## Policy: Fast Inline Feedback",
          "For small fixes, execute targeted test runners inline without worktree overhead.",
        ].join("\n"),
      ],
    ]);

    // 2. Superpowers TDD skill: emphasizes strict isolation in worktrees with subagent reviews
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
          "## Contract",
          "All features must begin with a reproducible failing automated test.",
          "## Policy: Strict Isolated Worktree",
          "Every task must run in an isolated git worktree with subagent review before merging.",
        ].join("\n"),
      ],
    ]);

    const { document: docMatt } = analyzeSnapshotFiles({
      framework: mattPocockFramework,
      commitSha: "1111111111111111111111111111111111111111",
      files: mattFiles,
      generatedAt: "2026-10-18T00:00:00.000Z",
    });

    const { document: docSuperpowers } = analyzeSnapshotFiles({
      framework: superpowersFramework,
      commitSha: "2222222222222222222222222222222222222222",
      files: superpowersFiles,
      generatedAt: "2026-10-18T00:00:00.000Z",
    });

    const synthesizer = new ChimeraSynthesizer();
    const result = synthesizer.synthesizeModalCore({
      targetSkillSlug: "tdd",
      targetSkillName: "Test Driven Development",
      sourceDocuments: [docMatt, docSuperpowers],
    });

    // 1. Equivalence class reconciliation merges duplicate intents into a single unified skill
    expect(result.unified_skill_slug).toBe("tdd");
    expect(result.unified_skill_name).toBe("Test Driven Development");

    // 2. Conflicting policies are partitioned into named execution modes with condition predicates
    expect(result.manifest.modes).toHaveLength(3);
    const modeNames = result.manifest.modes.map((m) => m.name);
    expect(modeNames).toContain("standard");
    expect(modeNames).toContain("fast-inline");
    expect(modeNames).toContain("strict-isolated");

    const fastInline = result.manifest.modes.find((m) => m.name === "fast-inline")!;
    expect(fastInline.condition_predicate).toBe("task.scope == 'small' || task.isolated == false");

    const strictIsolated = result.manifest.modes.find((m) => m.name === "strict-isolated")!;
    expect(strictIsolated.condition_predicate).toBe("task.scope == 'large' || task.isolated == true");

    // 3. Reconstructed portable skills include the frontmatter modes array and conditional markdown sections
    const markdown = result.reconstructed_markdown;
    expect(markdown).toContain("name: \"Test Driven Development\"");
    expect(markdown).toContain("modes:");
    expect(markdown).toContain("  - name: \"standard\"");
    expect(markdown).toContain("  - name: \"fast-inline\"");
    expect(markdown).toContain("  - name: \"strict-isolated\"");
    expect(markdown).toContain("## Execution Modes");
    expect(markdown).toContain("### Mode: `fast-inline`");
    expect(markdown).toContain("### Mode: `strict-isolated`");

    // 4. Synthesis emits structured JudgmentRequest for ADR-0031 external agent validation
    const request = result.judgment_request;
    const validatedRequest = JudgmentRequestSchema.parse(request);

    expect(validatedRequest.status).toBe("pending_agent_review");
    expect(validatedRequest.intent).toBe("tdd");
    expect(validatedRequest.source_skills).toHaveLength(2);
    expect(validatedRequest.source_skills.map((s) => s.framework_id)).toContain("fmk:mattpocock-skills");
    expect(validatedRequest.source_skills.map((s) => s.framework_id)).toContain("fmk:obra-superpowers");
    expect(validatedRequest.proposed_modes).toHaveLength(3);
    expect(validatedRequest.evaluation_rubric.criteria.length).toBeGreaterThan(0);
    expect(validatedRequest.evaluation_rubric.non_compensatory_invariants.length).toBeGreaterThan(0);

    // 5. Canonical IR Document integrity
    const validatedDoc = CanonicalIRDocumentSchema.parse(result.canonical_document);
    expect(validatedDoc.skills).toHaveLength(1);
    expect(validatedDoc.skills[0]!.slug).toBe("tdd");
    expect(validatedDoc.component_definitions.length).toBeGreaterThan(0);
  });
});
