import { describe, expect, it } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { analyzeSnapshotFiles } from "../../src/evolution-lab/extraction/decomposition.js";
import type { CanonicalIRDocument, ComponentDefinition } from "../../src/evolution-lab/metamodel/schema.js";
import { runCompareCommand } from "../../src/evolution-lab/cli/compare.js";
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
} from "../../src/evolution-lab/comparison/index.js";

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

const syntheticMarkdown = [
  "---", "name: harness", "description: Synthetic agent harness", "---",
  "# Contract", "The agent MUST preserve the accepted interface.",
  "# Policy", "The agent MUST NOT push directly to main.",
  "# Workflow", "The workflow executes compile then verify.",
  "# Persona", "The agent persona tone remains concise.",
  "# Artifact", "The output report template uses JSON.",
  "# State", "Session memory cache retains only the current run.",
  "# Adapter", "MCP adapter runtime uses the configured protocol.",
  "```bash", "npm run build", "```",
].join("\n");

type ComponentDimension = ComponentDefinition["dimension"];
type ComponentForDimension<D extends ComponentDimension> = Extract<ComponentDefinition, { dimension: D }>;

function updateDimension<D extends ComponentDimension>(
  document: CanonicalIRDocument,
  dimension: D,
  update: (component: ComponentForDimension<D>) => ComponentForDimension<D>,
): CanonicalIRDocument {
  let found = false;
  const componentDefinitions = document.component_definitions.map((component) => {
    if (component.dimension !== dimension || found) return component;
    found = true;
    return update(component as ComponentForDimension<D>);
  });
  if (!found) throw new Error(`Synthetic fixture is missing a ${dimension} component`);
  return { ...document, component_definitions: componentDefinitions };
}

function withPrecedesRelationship(document: CanonicalIRDocument): CanonicalIRDocument {
  const relation = document.relationships[0];
  if (!relation) throw new Error("Synthetic fixture needs a source relationship for workflow tests");
  return { ...document, relationships: [...document.relationships, { ...relation, id: `${relation.id}:branch`, kind: "precedes" }] };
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
    expect(matrices.every((matrix) => matrix.cells.every((cell) => cell.similarity_score >= 0 && cell.similarity_score <= 1))).toBe(true);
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
        data: { matrices: Array<{ matrix_type: string }>; drift: { drift_count: number }; semantic_diffs: unknown[] };
      };
      expect(result.exitCode).toBe(0);
      expect(envelope.status).toBe("success");
      expect(envelope.command).toBe("compare");
      expect(envelope.data.matrices.map((matrix) => matrix.matrix_type)).toEqual(MATRIX_TYPES);
      expect(envelope.data.drift.drift_count).toBeGreaterThan(0);
      expect(envelope.data.semantic_diffs.length).toBeGreaterThan(0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("synthetic drift fixture cases", () => {
  const base = makeDocument("synthetic-harness", commitA, syntheticMarkdown);
  const targetBase = makeDocument("synthetic-harness", commitB, syntheticMarkdown);

  it.each([
    {
      name: "01 phrasing change",
      makePair: () => [base, updateDimension(targetBase, "Contracts", (component) => ({ ...component, description: `${component.description} phrased differently` }))] as const,
      primary: "source-drift",
      expected: ["source-drift"],
    },
    {
      name: "02 modality weakening",
      makePair: () => [base, updateDimension(targetBase, "Contracts", (component) => ({ ...component, normative_statement: component.normative_statement.replace("MUST", "SHOULD") }))] as const,
      primary: "contract-drift",
      expected: ["contract-drift", "policy-drift", "semantic-drift"],
    },
    {
      name: "03 rule relocation",
      makePair: () => [base, updateDimension(targetBase, "Policies", (component) => ({ ...component, provenance: { ...component.provenance, file_path: "policies/safety.md" } }))] as const,
      primary: "structural-drift",
      expected: ["structural-drift", "source-drift"],
    },
    {
      name: "04 skill rename",
      makePair: () => [base, { ...targetBase, skills: targetBase.skills.map((skill) => ({ ...skill, id: "skill:synthetic-harness:scm-assistant", slug: "scm-assistant", name: "SCM Assistant" })) }] as const,
      primary: "structural-drift",
      expected: ["structural-drift", "source-drift"],
    },
    {
      name: "05 skill split with workflow change",
      makePair: () => [base, withPrecedesRelationship({ ...targetBase, skills: [
        { ...targetBase.skills[0]!, id: "skill:synthetic-harness:docker-deploy", slug: "docker-deploy", name: "Docker Deploy" },
        { ...targetBase.skills[0]!, id: "skill:synthetic-harness:k8s-cluster", slug: "k8s-cluster", name: "Kubernetes Cluster" },
      ] })] as const,
      primary: "structural-drift",
      expected: ["structural-drift", "workflow-drift", "source-drift"],
    },
    {
      name: "06 skill merge",
      makePair: () => {
        const left = { ...base.skills[0]!, id: "skill:synthetic-harness:code-format", slug: "code-format", name: "Code Format" };
        const right = { ...base.skills[0]!, id: "skill:synthetic-harness:code-lint", slug: "code-lint", name: "Code Lint" };
        const source = { ...base, skills: [left, right] };
        const target = { ...targetBase, skills: [{ ...targetBase.skills[0]!, id: "skill:synthetic-harness:code-quality", slug: "code-quality", name: "Code Quality" }] };
        return [source, target] as const;
      },
      primary: "structural-drift",
      expected: ["structural-drift", "source-drift"],
    },
    {
      name: "07 workflow operation reordering",
      makePair: () => [base, withPrecedesRelationship(updateDimension(targetBase, "Operations", (component) => ({ ...component, attributes: { ...component.attributes, command_template: "npm run lint && npm run build" } })))] as const,
      primary: "workflow-drift",
      expected: ["workflow-drift", "operation-drift", "source-drift"],
    },
    {
      name: "08 policy precedence change",
      makePair: () => [base, updateDimension(targetBase, "Policies", (component) => ({ ...component, attributes: { ...component.attributes, precedence_rank: 30 } }))] as const,
      primary: "policy-drift",
      expected: ["policy-drift", "semantic-drift", "source-drift"],
    },
    {
      name: "09 alternative workflow branch",
      makePair: () => [base, withPrecedesRelationship(updateDimension(targetBase, "Workflows", (component) => ({ ...component, attributes: { ...component.attributes, transition_edges: ["canary", "fallback"] } })))] as const,
      primary: "workflow-drift",
      expected: ["workflow-drift", "structural-drift", "source-drift"],
    },
    {
      name: "10 shared trait principle change",
      makePair: () => [base, updateDimension(targetBase, "Traits", (component) => ({ ...component, description: "The agent persona tone is comprehensive and evidence-rich.", attributes: { ...component.attributes, heuristics: ["comprehensive answers"] } }))] as const,
      primary: "trait-drift",
      expected: ["trait-drift", "semantic-drift", "source-drift"],
    },
    {
      name: "11 unsupported runtime and dependency",
      makePair: () => [base, {
        ...updateDimension(targetBase, "Adapters", (component) => ({ ...component, attributes: { ...component.attributes, target_platform: "unknown-runtime", external_dependencies: ["unknown-daemon"] } })),
        framework: { ...targetBase.framework, default_adapter: "unknown-daemon" },
      }] as const,
      primary: "runtime-drift",
      expected: ["runtime-drift", "dependency-drift", "source-drift"],
    },
    {
      name: "12 unknown component emergence",
      makePair: () => {
        const prior = targetBase.component_definitions.find((component) => component.dimension === "Traits")!;
        const novel = { ...prior, id: "cmp:synthetic-harness:root:Traits:heartbeat-watcher", name: "Heartbeat Watcher", description: "A novel liveness monitor for a remote daemon." };
        return [base, { ...targetBase, component_definitions: [...targetBase.component_definitions, novel] }] as const;
      },
      primary: "structural-drift",
      expected: ["structural-drift", "source-drift"],
    },
    {
      name: "13 basis version bump",
      makePair: () => {
        const target = { ...targetBase, framework_version: { ...targetBase.framework_version, basis_version: "1.1.0" } };
        Reflect.set(target, "basis_version", "1.1.0");
        return [base, target] as const;
      },
      primary: "basis-drift",
      expected: ["basis-drift"],
    },
    {
      name: "14 analyzer version bump",
      makePair: () => [{ ...base, analyzer_version: "1.0.0" }, { ...targetBase, analyzer_version: "1.0.1", framework_version: { ...targetBase.framework_version, analyzer_version: "1.0.1" } }],
      primary: "analyzer-drift",
      expected: ["analyzer-drift"],
    },
  ])("detects fixture $name", ({ makePair, primary, expected }) => {
    const [source, target] = makePair() as unknown as [CanonicalIRDocument, CanonicalIRDocument];
    const report = classifyCommitDrift(source, target, commitA, commitB);
    expect(report.primary_drift).toBe(primary);
    for (const category of expected) expect(report.drift_vector[category as keyof typeof report.drift_vector]).toBe(true);
  });
});
