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
  "# Evaluator", "The test oracle verifies output AST structure before acceptance.",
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

  const fixtureCases = [
    { name: "fixture:01:contract-drift", makePair: () => [base, updateDimension(targetBase, "Contracts", (component) => ({ ...component, attributes: { ...component.attributes, required_capabilities: ["repository access"] } }))] as const, primary: "contract-drift", expected: ["contract-drift", "source-drift"] },
    { name: "fixture:02:tool-drift", makePair: () => [base, updateDimension(targetBase, "Operations", (component) => ({ ...component, attributes: { ...component.attributes, command_template: "npm run build -- --strict", tool_arguments: { strict: { type: "boolean" } }, package_dependencies: ["typescript"] } }))] as const, primary: "operation-drift", expected: ["operation-drift", "source-drift", "dependency-drift"] },
    { name: "fixture:03:workflow-drift", makePair: () => [base, withPrecedesRelationship(updateDimension(targetBase, "Workflows", (component) => ({ ...component, attributes: { ...component.attributes, phases: [...component.attributes.phases, "approval"], transition_edges: ["execute->approval", "approval->verify"] } })))] as const, primary: "workflow-drift", expected: ["workflow-drift", "source-drift"] },
    { name: "fixture:04:trait-drift", makePair: () => [base, updateDimension(targetBase, "Traits", (component) => ({ ...component, description: "The persona is verbose and explanatory.", attributes: { ...component.attributes, cognitive_tone: "verbose explanatory" } }))] as const, primary: "trait-drift", expected: ["trait-drift", "semantic-drift", "source-drift"] },
    { name: "fixture:05:policy-drift", makePair: () => [base, updateDimension(targetBase, "Policies", (component) => ({ ...component, attributes: { ...component.attributes, enforcement_level: "fail-closed", rules: [...component.attributes.rules, "deny untrusted writes"] } }))] as const, primary: "policy-drift", expected: ["policy-drift", "semantic-drift", "source-drift"] },
    { name: "fixture:06:artifact-drift", makePair: () => [base, updateDimension(targetBase, "Artifacts", (component) => ({ ...component, attributes: { ...component.attributes, schema_format: "JSON Schema", artifact_type: "typed report" } }))] as const, primary: "artifact-drift", expected: ["artifact-drift", "source-drift"] },
    { name: "fixture:07:state-drift", makePair: () => [base, updateDimension(targetBase, "State", (component) => ({ ...component, attributes: { ...component.attributes, state_scope: "session", retention_policy: "TTL 300 seconds", keys: ["current_session"] } }))] as const, primary: "state-drift", expected: ["state-drift", "source-drift"] },
    { name: "fixture:08:adapter-drift", makePair: () => [base, { ...updateDimension(targetBase, "Adapters", (component) => ({ ...component, attributes: { ...component.attributes, protocol: "MCP stdio", connection_config: { transport: "stdio" } } })), framework: { ...targetBase.framework, default_adapter: "mcp-stdio" } }] as const, primary: "runtime-drift", expected: ["runtime-drift", "source-drift"] },
    { name: "fixture:09:evaluator-drift", makePair: () => [base, updateDimension(targetBase, "Verification", (component) => ({ ...component, attributes: { ...component.attributes, oracle_type: "AST structural validation", assertion_rules: ["parse output AST"] } }))] as const, primary: "behavioral-drift", expected: ["behavioral-drift", "source-drift"] },
    { name: "fixture:10:dependency-drift", makePair: () => [base, updateDimension(targetBase, "Adapters", (component) => ({ ...component, attributes: { ...component.attributes, external_dependencies: ["mcp-adapter@2.1"] } }))] as const, primary: "runtime-drift", expected: ["dependency-drift", "runtime-drift", "source-drift"] },
    { name: "fixture:11:prompt-drift", makePair: () => [base, updateDimension(targetBase, "Traits", (component) => ({ ...component, description: "The instructions are reorganized to retain concise operational reasoning." }))] as const, primary: "trait-drift", expected: ["trait-drift", "semantic-drift", "source-drift"] },
    { name: "fixture:12:schema-drift", makePair: () => { const prior = targetBase.component_definitions.find((component) => component.dimension === "Operations")!; const novel = { ...prior, id: "cmp:synthetic-harness:root:Operations:tool-envelope-v2", name: "Tool output envelope v2", description: "Tool output now uses envelope schema version 2.", attributes: { ...prior.attributes, output_envelope_version: 2 } }; return [base, { ...targetBase, component_definitions: [...targetBase.component_definitions, novel] }] as const; }, primary: "structural-drift", expected: ["structural-drift", "operation-drift", "source-drift"] },
    { name: "fixture:13:modality-drift", makePair: () => [base, updateDimension(targetBase, "Contracts", (component) => ({ ...component, normative_statement: component.normative_statement.replace("MUST", "SHOULD") }))] as const, primary: "contract-drift", expected: ["contract-drift", "policy-drift", "semantic-drift", "source-drift"] },
    { name: "fixture:14:analyzer-basis-drift", makePair: () => [{ ...base, basis_version: "1.1.0", analyzer_version: "1.0.1" }, { ...targetBase, basis_version: "1.1.0", analyzer_version: "1.0.1", framework_version: { ...targetBase.framework_version, basis_version: "1.1.0", analyzer_version: "1.0.1" } }] as const, primary: "basis-drift", expected: ["basis-drift", "analyzer-drift"] },
  ] as const;

  it.each(fixtureCases)("detects $name", ({ makePair, primary, expected }) => {
    const [source, target] = makePair() as unknown as [CanonicalIRDocument, CanonicalIRDocument];
    const report = classifyCommitDrift(source, target, commitA, commitB);
    expect(report.primary_drift).toBe(primary);
    for (const category of expected) expect(report.drift_vector[category as keyof typeof report.drift_vector]).toBe(true);
  });

  it("uses the exact catalog to cover all 15 drift categories", () => {
    const covered = new Set(fixtureCases.flatMap((fixture) => [...fixture.expected]));
    expect(fixtureCases.map((fixture) => fixture.name)).toEqual([
      "fixture:01:contract-drift", "fixture:02:tool-drift", "fixture:03:workflow-drift", "fixture:04:trait-drift",
      "fixture:05:policy-drift", "fixture:06:artifact-drift", "fixture:07:state-drift", "fixture:08:adapter-drift",
      "fixture:09:evaluator-drift", "fixture:10:dependency-drift", "fixture:11:prompt-drift", "fixture:12:schema-drift",
      "fixture:13:modality-drift", "fixture:14:analyzer-basis-drift",
    ]);
    expect(covered.size).toBe(DRIFT_CATEGORIES.length);
    expect([...covered].sort()).toEqual([...DRIFT_CATEGORIES].sort());
  });
});
