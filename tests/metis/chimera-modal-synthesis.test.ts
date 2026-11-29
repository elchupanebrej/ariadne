import { describe, expect, it } from "vitest";
import {
  ChimeraSynthesizer,
  ModalSkillManifestSchema,
  renderModalSkillMarkdown,
  resolveActiveSkillMode,
  registerModalSkillInSubstrate,
  synthesizeModalSemanticCore,
  type ModalCoreSynthesisInput,
  type ModalSkillManifest,
} from "../../src/metis/synthesis/chimera.js";
import {
  parseMicroSkillFrontmatter,
  type MetisSubstrateIndex,
  type SubstrateSkillMode,
  type SubstrateSkillRecord,
  SUBSTRATE_INDEX_SCHEMA_VERSION,
  MetisSubstrateIndexSchema,
} from "../../src/metis/substrate/index.js";
import { analyzeSnapshotFiles } from "../../src/metis/extraction/decomposition.js";
import type { ComponentDefinition } from "../../src/metis/metamodel/schema.js";

const fixtureProvenance: ComponentDefinition["provenance"] = {
  repository: "chimera://test-fixture",
  commit_sha: "0".repeat(40),
  file_path: "skills/tdd/SKILL.md",
  line_range: { start: 1, end: 1 },
  content_hash: "0".repeat(64),
  extraction_method: "deterministic-ast",
  analyzer_version: "1.0.0",
  basis_version: "1.0.0",
  confidence: 1,
  rationale: "Deterministic test fixture component.",
};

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

function createSampleSubstrateIndex(): MetisSubstrateIndex {
  return {
    version: SUBSTRATE_INDEX_SCHEMA_VERSION,
    updated_at: "2026-10-18T00:00:00.000Z",
    skills: {},
    components: {},
    equivalence_classes: {},
    stats: {
      total_skills: 0,
      total_components: 0,
      total_deduplicated_components: 0,
      total_equivalence_classes: 0,
    },
  };
}

describe("Chimera Modal Semantic Core Synthesis & Execution Modes", () => {
  describe("synthesizeModalSemanticCore", () => {
    it("synthesizes competing policies (inline-fast vs isolated-worktree) into a single modal skill with shared core", () => {
      const sharedContract: ComponentDefinition = {
        id: "comp:contract:tdd-red-green",
        dimension: "Contracts",
        name: "Red-Green-Refactor Cycle",
        description: "Always write a failing test before writing production code.",
        normative_statement: "Never commit production code without a failing test.",
        attributes: {
          preconditions: [],
          postconditions: [],
          invariants: ["Never commit production code without a failing test."],
          required_capabilities: [],
        },
        provenance: fixtureProvenance,
      };

      const fastPolicy: ComponentDefinition = {
        id: "comp:policy:tdd-fast-inline",
        dimension: "Policies",
        name: "Fast Inline Policy",
        description: "For small fixes, execute targeted test runners inline without worktree overhead.",
        normative_statement: "Execute test runners directly in local process for small scope tasks.",
        attributes: {
          guardrail_type: "execution",
          enforcement_level: "advisory",
          rules: ["Execute test runners directly in local process for small scope tasks."],
        },
        provenance: fixtureProvenance,
      };

      const isolatedPolicy: ComponentDefinition = {
        id: "comp:policy:tdd-strict-isolated",
        dimension: "Policies",
        name: "Strict Isolated Worktree Policy",
        description: "Every task must run in an isolated git worktree with subagent review before merging.",
        normative_statement: "Must use an isolated worktree and run subagent review for large scope changes.",
        attributes: {
          guardrail_type: "execution",
          enforcement_level: "mandatory",
          rules: ["Must use an isolated worktree and run subagent review for large scope changes."],
        },
        provenance: fixtureProvenance,
      };

      const input: ModalCoreSynthesisInput = {
        skillSlug: "tdd",
        skillName: "Test Driven Development",
        description: "Modal semantic core for test driven development across fast and isolated workflows.",
        sharedComponents: [sharedContract],
        modeComponents: {
          "fast-inline": [fastPolicy],
          "strict-isolated": [isolatedPolicy],
        },
        modes: [
          {
            name: "standard",
            description: "Balanced standard workflow with automated test verification.",
            default: true,
          },
          {
            name: "fast-inline",
            description: "Lightweight single-process loop for targeted bugfixes without worktree overhead.",
            condition_predicate: "task.scope == 'small' || task.isolated == false",
          },
          {
            name: "strict-isolated",
            description: "Quarantined git worktree with subagent review for cross-module changes.",
            condition_predicate: "task.scope == 'large' || task.isolated == true",
          },
        ],
      };

      const result = synthesizeModalSemanticCore(input);

      expect(result.unified_skill_slug).toBe("tdd");
      expect(result.unified_skill_name).toBe("Test Driven Development");
      expect(result.modes).toHaveLength(3);
      expect(result.shared_components).toHaveLength(1);
      expect(result.shared_components[0].id).toBe("comp:contract:tdd-red-green");

      // Verify mode assignments
      expect(result.mode_assignments["fast-inline"]).toContain("comp:policy:tdd-fast-inline");
      expect(result.mode_assignments["strict-isolated"]).toContain("comp:policy:tdd-strict-isolated");

      // Verify physical SKILL.md markdown was generated
      expect(result.physical_skill_markdown).toBeDefined();
      expect(typeof result.physical_skill_markdown).toBe("string");
      expect(result.physical_skill_markdown).toContain("---");
      expect(result.physical_skill_markdown).toContain("name: \"Test Driven Development\"");
      expect(result.physical_skill_markdown).toContain("### Mode: `fast-inline`");
      expect(result.physical_skill_markdown).toContain("### Mode: `strict-isolated`");
    });

    it("synthesizes from multiple CanonicalIRDocument sources", () => {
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

      const result = synthesizeModalSemanticCore({
        targetSkillSlug: "tdd",
        targetSkillName: "Test Driven Development",
        sourceDocuments: [docMatt, docSuperpowers],
        equivalenceClassId: "eq:tdd-discipline",
        sharedComponents: [],
        modeComponents: {},
        modes: [
          { name: "standard", description: "Balanced standard workflow.", default: true },
          { name: "fast-inline", description: "Lightweight single-process loop." },
          { name: "strict-isolated", description: "Quarantined git worktree." },
        ],
      });

      expect(result.unified_skill_slug).toBe("tdd");
      expect(result.modes.map((m) => m.name)).toEqual(
        expect.arrayContaining(["standard", "fast-inline", "strict-isolated"]),
      );
      expect(result.judgment_request.status).toBe("pending_agent_review");
      expect(result.judgment_request.source_skills).toHaveLength(2);
    });
  });

  describe("renderModalSkillMarkdown & round-trip frontmatter parsing", () => {
    it("renders valid SKILL.md compliant with MicroSkillFrontmatterSchema and parses back cleanly", () => {
      const manifest: ModalSkillManifest = {
        name: "code-review",
        description: "Unified modal code review skill supporting standards and spec audits.",
        version: "1.0.0",
        tools: ["shell"],
        compatibility: ["claude-code", "gemini-cli", "opencode"],
        canonical_basis_dimensions: ["Contracts", "Policies", "Workflows"],
        modes: [
          {
            name: "standard",
            description: "Balanced review checking both style and correctness.",
            default: true,
          },
          {
            name: "fast-inline",
            description: "Quick lint and diff check without subagent spawning.",
            condition_predicate: "diff.lines < 50",
          },
          {
            name: "strict-isolated",
            description: "Comprehensive dual-axis review running standards and spec in parallel subagents.",
            condition_predicate: "diff.lines >= 50 || task.risk == 'high'",
          },
        ],
      };

      const coreBody = [
        "# Code Review",
        "",
        "Reviews changes against repository standards and specifications.",
        "",
        "## Contracts",
        "- All code reviews must produce actionable findings.",
      ].join("\n");

      const modeBlocks = {
        "fast-inline": "Run quick local regex and AST linter checks inline directly in the current terminal.",
        "strict-isolated": "Spawn parallel subagents for standards review and spec compliance review.",
      };

      const markdown = renderModalSkillMarkdown(manifest, coreBody, modeBlocks);

      // Verify structure of rendered markdown
      expect(markdown).toContain("---");
      expect(markdown).toContain("name: \"code-review\"");
      expect(markdown).toContain("modes:");
      expect(markdown).toContain("## Execution Modes");
      expect(markdown).toContain("### Mode: `standard` (default)");
      expect(markdown).toContain("### Mode: `fast-inline`");
      expect(markdown).toContain("### Mode: `strict-isolated`");
      expect(markdown).toContain("Run quick local regex and AST linter checks inline directly");
      expect(markdown).toContain("Spawn parallel subagents for standards review");

      // Verify round-trip parsing via parseMicroSkillFrontmatter
      const parsed = parseMicroSkillFrontmatter(markdown);
      expect(parsed.frontmatter.name).toBe("code-review");
      expect(parsed.frontmatter.description).toBe("Unified modal code review skill supporting standards and spec audits.");
      expect(parsed.frontmatter.version).toBe("1.0.0");
      expect(parsed.frontmatter.tools).toEqual(["shell"]);
      expect(parsed.frontmatter.compatibility).toEqual(["claude-code", "gemini-cli", "opencode"]);
      expect(parsed.frontmatter.canonical_basis_dimensions).toEqual(["Contracts", "Policies", "Workflows"]);

      // Verify parsed modes
      expect(parsed.frontmatter.modes).toBeDefined();
      expect(parsed.frontmatter.modes).toHaveLength(3);
      const parsedModes = parsed.frontmatter.modes!;
      expect(parsedModes[0]).toEqual({
        name: "standard",
        description: "Balanced review checking both style and correctness.",
        default: true,
      });
      expect(parsedModes[1]).toEqual({
        name: "fast-inline",
        description: "Quick lint and diff check without subagent spawning.",
        condition_predicate: "diff.lines < 50",
      });
      expect(parsedModes[2]).toEqual({
        name: "strict-isolated",
        description: "Comprehensive dual-axis review running standards and spec in parallel subagents.",
        condition_predicate: "diff.lines >= 50 || task.risk == 'high'",
      });

      // Verify body retains core and mode sections
      expect(parsed.body).toContain("# Code Review");
      expect(parsed.body).toContain("## Execution Modes");
      expect(parsed.body).toContain("### Mode: `fast-inline`");
    });
  });

  describe("resolveActiveSkillMode", () => {
    const modes: SubstrateSkillMode[] = [
      {
        name: "standard",
        description: "Standard mode",
        default: true,
      },
      {
        name: "fast-inline",
        description: "Fast inline mode",
        condition_predicate: "task.scope == 'small'",
      },
      {
        name: "strict-isolated",
        description: "Strict isolated mode",
        condition_predicate: "task.scope == 'large'",
      },
    ];

    it("selects explicitly requested mode when matched", () => {
      const selected = resolveActiveSkillMode(modes, "fast-inline");
      expect(selected.name).toBe("fast-inline");
      expect(selected.condition_predicate).toBe("task.scope == 'small'");

      const selectedIsolated = resolveActiveSkillMode(modes, "strict-isolated");
      expect(selectedIsolated.name).toBe("strict-isolated");
    });

    it("falls back to default mode when requested mode is omitted", () => {
      const selected = resolveActiveSkillMode(modes, undefined);
      expect(selected.name).toBe("standard");
      expect(selected.default).toBe(true);
    });

    it("falls back to default mode when requested mode is unrecognized", () => {
      const selected = resolveActiveSkillMode(modes, "non-existent-mode");
      expect(selected.name).toBe("standard");
      expect(selected.default).toBe(true);
    });

    it("falls back to first mode when no default is declared", () => {
      const modesWithoutDefault: SubstrateSkillMode[] = [
        { name: "alpha", description: "Alpha mode" },
        { name: "beta", description: "Beta mode" },
      ];
      const selected = resolveActiveSkillMode(modesWithoutDefault, undefined);
      expect(selected.name).toBe("alpha");

      const selectedUnknown = resolveActiveSkillMode(modesWithoutDefault, "gamma");
      expect(selectedUnknown.name).toBe("alpha");
    });

    it("throws an error when modes list is empty", () => {
      expect(() => resolveActiveSkillMode([], "standard")).toThrow(/No modes available/i);
    });
  });

  describe("registerModalSkillInSubstrate", () => {
    it("registers modal skill record in Substrate index with mode metadata and updates stats", () => {
      const initialIndex = createSampleSubstrateIndex();

      const skillRecord: SubstrateSkillRecord = {
        slug: "tdd",
        name: "Test Driven Development",
        description: "Modal semantic core for TDD",
        version: "1.0.0",
        source_frameworks: ["fmk:mattpocock-skills", "fmk:obra-superpowers"],
        component_ids: ["comp:contract:tdd-red-green", "comp:policy:tdd-fast-inline"],
        remainder_slice_ids: [],
        content_hash: "a".repeat(64),
        canonical_basis_dimensions: ["Contracts", "Policies"],
        physical_path: "skills/tdd",
        verification_suite_path: "skills/tdd/tests/verify.test.ts",
        modes: [
          { name: "standard", description: "Balanced standard workflow", default: true },
          { name: "fast-inline", description: "Lightweight single-process loop" },
          { name: "strict-isolated", description: "Quarantined git worktree" },
        ],
        digested_at: "2026-10-18T12:00:00.000Z",
      };

      const updatedIndex = registerModalSkillInSubstrate(initialIndex, skillRecord);

      // Verify the returned index is valid against MetisSubstrateIndexSchema
      MetisSubstrateIndexSchema.parse(updatedIndex);

      expect(updatedIndex.skills["tdd"]).toBeDefined();
      expect(updatedIndex.skills["tdd"].slug).toBe("tdd");
      expect(updatedIndex.skills["tdd"].modes).toHaveLength(3);
      expect(updatedIndex.skills["tdd"].modes![0].name).toBe("standard");
      expect(updatedIndex.skills["tdd"].modes![0].default).toBe(true);

      // Verify stats and timestamp
      expect(updatedIndex.stats.total_skills).toBe(1);
      expect(new Date(updatedIndex.updated_at).getTime()).toBeGreaterThanOrEqual(
        new Date(initialIndex.updated_at).getTime(),
      );
    });
  });
});
