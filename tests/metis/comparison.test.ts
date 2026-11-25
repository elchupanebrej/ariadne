import { describe, expect, it } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { analyzeSnapshotFiles } from "../../src/metis/extraction/decomposition.js";
import { runCompareCommand } from "../../src/metis/cli/compare.js";
import {
  computeSemanticDiff,
  extractNormativeProvisions,
  classifyCommitDrift,
  DRIFT_CATEGORIES,
  detectEntityLineageEvents,
  ENTITY_LINEAGE_TYPES,
  MATRIX_TYPES,
  generateFrameworkComponentMatrix,
  generateFrameworkFrameworkMatrix,
  generateFrameworkVersionComponentMatrix,
  generateFrameworkVersionFrameworkVersionMatrix,
  generateSkillComponentMatrix,
  generateSkillSkillMatrix,
} from "../../src/metis/comparison/index.js";
import {
  createSyntheticDriftFixtureCatalog,
  SYNTHETIC_DRIFT_FIXTURE_MARKDOWN,
} from "../../src/metis/comparison/synthetic-fixtures.js";

const commitA = "1".repeat(40);
const commitB = "2".repeat(40);

function makeDocument(slug: string, commitSha: string, markdown: string) {
  return analyzeSnapshotFiles({
    framework: {
      framework_id: `fmk:${slug}`,
      name: slug,
      slug,
      description: "Agent harness fixture",
      repository_url: `https://example.test/${slug}.git`,
      default_ref: "main",
      adapter_type: "agent-skills",
      discovery_patterns: ["skills/**/SKILL.md"],
      exclude_patterns: [],
      max_file_size_bytes: 100_000,
      tags: [],
      enabled: true,
      reference_role: "primary" as const,
    },
    commitSha,
    files: new Map([["skills/check/SKILL.md", markdown]]),
    generatedAt: "2026-10-13T00:00:00.000Z",
  }).document;
}

describe("comparison matrix API", () => {
  const base = makeDocument("base-harness", commitA, "---\nname: check\ndescription: Verify changes\n---\n# Check\nThe agent MUST verify each change.\n");
  const target = makeDocument("target-harness", commitB, "---\nname: check\ndescription: Verify changes\n---\n# Check\nThe agent MUST verify each change.\n");

  it("generates schema-valid matrices for all six comparison permutations", () => {
    const matrices = [
      generateSkillSkillMatrix(base, target),
      generateSkillComponentMatrix(base, target),
      generateFrameworkComponentMatrix(base, target),
      generateFrameworkFrameworkMatrix(base, target),
      generateFrameworkVersionComponentMatrix(base, target),
      generateFrameworkVersionFrameworkVersionMatrix(base, target),
    ];

    expect(matrices.map((matrix) => matrix.matrix_type)).toEqual([
      "skill_x_skill",
      "skill_x_component",
      "framework_x_component",
      "framework_x_framework",
      "framework_version_x_component",
      "framework_version_x_framework_version",
    ]);
    expect(matrices.every((matrix) => matrix.cells.length > 0)).toBe(true);
    expect(matrices.every((matrix) => matrix.cells.every((cell) => cell.diagnostic_overlap >= 0 && cell.diagnostic_overlap <= 1))).toBe(true);
  });
});

describe("normative comparison API", () => {
  it("extracts RFC 2119 modalities and separates phrasing from requirement changes", () => {
    expect(extractNormativeProvisions("The agent MUST verify tests. The agent MUST NOT push to main. The agent SHOULD NOT skip review. The agent MAY use a cache."))
      .toMatchObject([{ modality: "MUST" }, { modality: "MUST NOT" }, { modality: "SHOULD NOT" }, { modality: "MAY" }]);

    const phrasing = computeSemanticDiff(
      "The agent MUST verify tests before shipping.",
      "Before shipping, the agent MUST verify tests.",
      "verification-policy",
    );
    expect(phrasing.textual_variance_only).toBe(true);
    expect(phrasing.normative_delta_count).toBe(0);
    expect(phrasing.associated_drifts).toContain("source-drift");

    const weakened = computeSemanticDiff(
      "The agent MUST NOT push directly to main.",
      "The agent SHOULD NOT push directly to main.",
      "git-guardrail",
    );
    expect(weakened.normative_deltas[0]?.change_type).toBe("weakened");
    expect(weakened.associated_drifts).toContain("policy-drift");
  });
});

describe("historical drift API", () => {
  it("classifies a weakened safety guardrail as breaking policy drift", () => {
    const base = makeDocument("guardrail-harness", commitA, "---\nname: guardrails\ndescription: Safety policy\n---\n# Policies\nThe agent MUST NOT push directly to main.\n");
    const target = {
      ...base,
      component_definitions: base.component_definitions.map((component) => ({
        ...component,
        normative_statement: component.normative_statement.replace("MUST NOT", "SHOULD NOT"),
        description: component.description.replace("MUST NOT", "SHOULD NOT"),
      })),
    };

    const report = classifyCommitDrift(base, target, commitA, commitB);
    expect(DRIFT_CATEGORIES).toHaveLength(15);
    expect(report.drift_vector["policy-drift"]).toBe(true);
    expect(report.is_breaking).toBe(true);
    expect(report.detected_drifts.find((drift) => drift.drift_category === "policy-drift")?.severity).toBe("breaking");
  });
});

describe("entity lineage API", () => {
  it("tracks all ten entity lifecycle event types through its exported API", () => {
    const base = makeDocument("lineage-harness", commitA, "---\nname: check\ndescription: Verify all changes\n---\n# Check\nThe agent MUST verify each change.\n");
    const component = base.component_definitions[0]!;
    const empty = { ...base, skills: [], skill_versions: [], component_definitions: [], relationships: [] };
    const modified = {
      ...base,
      component_definitions: base.component_definitions.map((item) => item.id === component.id ? { ...item, description: `${item.description} updated` } : item),
    };
    const moved = {
      ...base,
      component_definitions: base.component_definitions.map((item) => item.id === component.id ? { ...item, provenance: { ...item.provenance, file_path: "moved/SKILL.md" } } : item),
    };
    const deprecated = {
      ...base,
      component_definitions: base.component_definitions.map((item) => item.id === component.id ? { ...item, description: "@deprecated use the replacement" } : item),
    };
    const originalSkill = base.skills[0]!;
    const renamed = {
      ...base,
      skills: [{ ...originalSkill, id: "skill:lineage-harness:scm-assistant", slug: "scm-assistant", name: "SCM Assistant" }],
    };
    const split = {
      ...base,
      skills: [
        { ...originalSkill, id: "skill:lineage-harness:docker-deploy", slug: "docker-deploy", name: "Docker Deploy" },
        { ...originalSkill, id: "skill:lineage-harness:k8s-cluster", slug: "k8s-cluster", name: "Kubernetes Cluster" },
      ],
    };
    const mergeSource = {
      ...base,
      skills: [
        { ...originalSkill, id: "skill:lineage-harness:code-format", slug: "code-format", name: "Code Format" },
        { ...originalSkill, id: "skill:lineage-harness:code-lint", slug: "code-lint", name: "Code Lint" },
      ],
    };
    const mergeTarget = {
      ...base,
      skills: [{ ...originalSkill, id: "skill:lineage-harness:code-quality", slug: "code-quality", name: "Code Quality" }],
    };
    const generalSkill = { ...originalSkill, description: "Supports repository work with testing and implementation." };
    const specializedSkill = {
      ...generalSkill,
      id: "skill:lineage-harness:strict-helper",
      slug: "strict-helper",
      name: "Strict Helper",
      description: "Supports repository work with testing and implementation in strict mode.",
    };
    const specialized = { ...base, skills: [specializedSkill] };
    const general = { ...base, skills: [generalSkill] };

    expect(ENTITY_LINEAGE_TYPES).toHaveLength(10);
    expect(detectEntityLineageEvents(empty, base).events.some((event) => event.event_type === "created")).toBe(true);
    expect(detectEntityLineageEvents(base, empty).events.some((event) => event.event_type === "removed")).toBe(true);
    expect(detectEntityLineageEvents(base, modified).events.some((event) => event.event_type === "modified")).toBe(true);
    expect(detectEntityLineageEvents(base, moved).events.some((event) => event.event_type === "moved")).toBe(true);
    expect(detectEntityLineageEvents(base, deprecated).events.some((event) => event.event_type === "deprecated")).toBe(true);
    expect(detectEntityLineageEvents(empty, base, commitB, new Set([component.id])).events.some((event) => event.event_type === "reintroduced")).toBe(true);
    expect(detectEntityLineageEvents(base, renamed).events.some((event) => event.event_type === "renamed")).toBe(true);
    expect(detectEntityLineageEvents(base, split).events.some((event) => event.event_type === "split")).toBe(true);
    expect(detectEntityLineageEvents(mergeSource, mergeTarget).events.some((event) => event.event_type === "merged")).toBe(true);
    expect(detectEntityLineageEvents(general, specialized).events.some((event) => event.event_type === "specialized")).toBe(true);
  });
});

describe("compare command handler", () => {
  it("loads two canonical IR files and returns matrix and drift details for the requested flags", async () => {
    const root = await mkdtemp(join(tmpdir(), "uah-compare-cli-"));
    try {
      const base = makeDocument("cli-base", commitA, "---\nname: check\ndescription: Verify changes\n---\n# Check\nThe agent MUST verify each change.\n");
      const target = makeDocument("cli-target", commitB, "---\nname: check\ndescription: Verify changes\n---\n# Check\nThe agent SHOULD verify each change.\n");
      const basePath = join(root, "base.json");
      const targetPath = join(root, "target.json");
      await writeFile(basePath, JSON.stringify(base));
      await writeFile(targetPath, JSON.stringify(target));

      const result = await runCompareCommand(["--base", basePath, "--target", targetPath, "--matrix", "--diff", "--json"], { cwd: root });
      const envelope = JSON.parse(result.stdout) as {
        status: string;
        command: string;
        data: { matrices: Array<{ matrix_type: string }>; drift: { drift_count: number }; normative_token_diffs: unknown[] };
      };
      expect(result.exitCode).toBe(0);
      expect(envelope.status).toBe("success");
      expect(envelope.command).toBe("compare");
      expect(envelope.data.matrices.map((matrix) => matrix.matrix_type)).toEqual(MATRIX_TYPES);
      expect(envelope.data.drift.drift_count).toBeGreaterThan(0);
      expect(envelope.data.normative_token_diffs.length).toBeGreaterThan(0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("LLM-mediated comparison tool loop (ticket 23)", () => {
  it("returns deterministic diagnostics with a pending external judgment and no semantic labels", async () => {
    const root = await mkdtemp(join(tmpdir(), "uah-compare-tool-loop-"));
    try {
      const base = makeDocument("loop-base", commitA, "---\nname: check\ndescription: Verify changes\n---\n# Check\nThe agent MUST verify each change.\n");
      const target = makeDocument("loop-target", commitB, "---\nname: review\ndescription: Review changes\n---\n# Review\nThe agent MUST NOT ship unverified changes.\n");
      const basePath = join(root, "base.json");
      const targetPath = join(root, "target.json");
      await writeFile(basePath, JSON.stringify(base));
      await writeFile(targetPath, JSON.stringify(target));

      const result = await runCompareCommand(["--base", basePath, "--target", targetPath, "--matrix", "--diff", "--json"], { cwd: root });
      expect(result.exitCode).toBe(0);
      const envelope = JSON.parse(result.stdout) as {
        data: {
          semantic_judgment: string;
          matrices: Array<{
            judgment_state: string;
            mean_overlap: number;
            cells: Array<Record<string, unknown>>;
          }>;
          normative_token_diffs: unknown[];
        };
      };

      // Control returns to the calling agent: every matrix is evidence only and
      // carries no semantic alignment label or similarity verdict.
      expect(envelope.data.semantic_judgment).toBe("pending-external-llm");
      expect(envelope.data.matrices.length).toBe(MATRIX_TYPES.length);
      for (const matrix of envelope.data.matrices) {
        expect(matrix.judgment_state).toBe("pending-external-llm");
        expect(matrix.mean_overlap).toBeGreaterThanOrEqual(0);
        for (const cell of matrix.cells) {
          expect(cell).toHaveProperty("diagnostic_overlap");
          expect(cell).not.toHaveProperty("similarity_score");
          expect(cell).not.toHaveProperty("alignment_type");
        }
      }
      expect(result.stdout).not.toContain("similarity_score");
      expect(result.stdout).not.toContain("alignment_type");
      expect(Array.isArray(envelope.data.normative_token_diffs)).toBe(true);

      // No model path exists on the comparison seam.
      const modelFlag = await runCompareCommand(["--base", basePath, "--target", targetPath, "--enable-llm", "--json"], { cwd: root });
      expect(modelFlag.exitCode).toBe(2);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("synthetic drift fixture cases", () => {
  const base = makeDocument("synthetic-harness", commitA, SYNTHETIC_DRIFT_FIXTURE_MARKDOWN);
  const targetBase = makeDocument("synthetic-harness", commitB, SYNTHETIC_DRIFT_FIXTURE_MARKDOWN);
  const fixtureCases = createSyntheticDriftFixtureCatalog(base, targetBase);

  it("uses the exact named fixture catalog shared with the quality audit", () => {
    expect(fixtureCases.map((fixture) => fixture.fixture_id)).toEqual([
      "fixture:01:contract-drift", "fixture:02:tool-drift", "fixture:03:workflow-drift", "fixture:04:trait-drift",
      "fixture:05:policy-drift", "fixture:06:artifact-drift", "fixture:07:state-drift", "fixture:08:adapter-drift",
      "fixture:09:evaluator-drift", "fixture:10:dependency-drift", "fixture:11:prompt-drift", "fixture:12:schema-drift",
      "fixture:13:modality-drift", "fixture:14:analyzer-basis-drift",
    ]);
    const covered = new Set(fixtureCases.flatMap((fixture) => fixture.expected_categories));
    expect(covered.size).toBe(DRIFT_CATEGORIES.length);
    expect([...covered].sort()).toEqual([...DRIFT_CATEGORIES].sort());
  });

  it.each(fixtureCases)("detects $fixture_id", ({ createPair, expected_categories, primary }) => {
    const [source, target] = createPair();
    const report = classifyCommitDrift(source, target, commitA, commitB);
    expect(report.primary_drift).toBe(primary);
    for (const category of expected_categories) expect(report.drift_vector[category]).toBe(true);
  });
});
