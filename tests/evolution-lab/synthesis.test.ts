import { describe, expect, it } from "vitest";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseHybridizationRecipe, type HybridizationRecipe } from "../../src/evolution-lab/synthesis/schemas.js";
import { synthesizeHybridHarness, UnresolvedSynthesisConflictError } from "../../src/evolution-lab/synthesis/engine.js";
import { runSynthesizeCommand } from "../../src/evolution-lab/cli/synthesize.js";
import { HybridCanonicalIRDocumentSchema } from "../../src/evolution-lab/synthesis/schemas.js";
import { createHash } from "node:crypto";
import type { BasisDimension, CanonicalIRDocument, ComponentDefinition, Relationship } from "../../src/evolution-lab/metamodel/schema.js";

const timestamp = "2026-01-01T00:00:00.000Z";
const emptyRemainder = {
  slices: [],
  metrics: {
    total_source_bytes: 0,
    normalized_bytes: 0,
    unnormalized_bytes: 0,
    unnormalized_remainder_ratio: 0,
    normative_coverage_ratio: 1,
  },
};

function sha256(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function attributesFor(dimension: BasisDimension): Record<string, unknown> {
  switch (dimension) {
    case "Contracts": return { preconditions: [], postconditions: [], invariants: [], required_capabilities: [] };
    case "Operations": return { execution_type: "command", side_effects: [] };
    case "Workflows": return { workflow_type: "sequence", phases: [], terminal_conditions: [], transition_edges: [] };
    case "Traits": return { heuristics: [] };
    case "Policies": return { guardrail_type: "policy", enforcement_level: "strict", rules: [] };
    case "Artifacts": return { artifact_type: "document", persistence_scope: "repository" };
    case "State": return { state_scope: "session", storage_backend: "file", keys: [] };
    case "Adapters": return { target_platform: "test", connection_config: {} };
    case "Verification": return { oracle_type: "assertion", pass_criteria: [], assertion_rules: [], verdict_mapping: {} };
  }
}

function makeSourceDocument(slug: string, commit: string, components: Array<{
  dimension: BasisDimension;
  slug: string;
  name: string;
  description: string;
  attributes?: Record<string, unknown>;
}>, options: { relationships?: Relationship[]; remainderSlices?: CanonicalIRDocument["remainder"]["slices"] } = {}): CanonicalIRDocument {
  const frameworkId = `fmk:${slug}`;
  const frameworkVersionId = `fmk-ver:${slug}:${commit}`;
  const skillId = `skill:${slug}:root`;
  const skillVersionId = `skill-ver:${slug}:root:${commit}`;
  const componentDefinitions: ComponentDefinition[] = components.map((component, index) => {
    const content = `${component.name}\n${component.description}`;
    return {
      id: `cmp:${slug}:root:${component.dimension}:${component.slug}`,
      dimension: component.dimension,
      name: component.name,
      description: component.description,
      normative_statement: component.description,
      attributes: { ...attributesFor(component.dimension), ...component.attributes } as never,
      provenance: {
        repository: `https://example.test/${slug}`,
        commit_sha: commit,
        file_path: `skills/root/${component.slug}.md`,
        line_range: { start: 1, end: 2 },
        content_hash: sha256(content),
        extraction_method: "manual-curation",
        analyzer_version: "1.0.0",
        basis_version: "1.0.0",
        confidence: 1,
        rationale: "synthesis fixture",
      },
    } as ComponentDefinition;
  });
  const remainderSlices = options.remainderSlices ?? [];
  const unnormalizedBytes = remainderSlices.reduce((total, slice) => total + (slice.content_encoding === "base64"
    ? Buffer.from(slice.raw_content, "base64").byteLength
    : Buffer.byteLength(slice.raw_content, "utf8")), 0);
  const remainder = {
    slices: remainderSlices,
    metrics: {
      total_source_bytes: unnormalizedBytes,
      normalized_bytes: 0,
      unnormalized_bytes: unnormalizedBytes,
      unnormalized_remainder_ratio: unnormalizedBytes === 0 ? 0 : 1,
      normative_coverage_ratio: unnormalizedBytes === 0 ? 1 : 0,
    },
  };
  return {
    metamodel_version: "1.0.0",
    basis_version: "1.0.0",
    analyzer_version: "1.0.0",
    generated_at: timestamp,
    framework: {
      id: frameworkId,
      name: slug,
      slug,
      description: `${slug} test framework`,
      repository_url: `https://example.test/${slug}`,
      default_adapter: "test",
      created_at: timestamp,
    },
    framework_version: {
      id: frameworkVersionId,
      framework_id: frameworkId,
      commit_sha: commit,
      basis_version: "1.0.0",
      analyzer_version: "1.0.0",
      snapshot_hash: sha256(slug),
      extracted_at: timestamp,
      skills_count: 1,
      components_count: componentDefinitions.length,
      remainder_metrics: remainder.metrics,
    },
    skills: [{ id: skillId, framework_id: frameworkId, name: "Root", slug: "root", description: "Root skill" }],
    skill_versions: [{
      id: skillVersionId,
      skill_id: skillId,
      framework_version_id: frameworkVersionId,
      provenance: {
        repository: `https://example.test/${slug}`,
        commit_sha: commit,
        file_path: "skills/root/SKILL.md",
        line_range: { start: 1, end: 1 },
        content_hash: sha256(slug),
        extraction_method: "manual-curation",
        analyzer_version: "1.0.0",
        basis_version: "1.0.0",
        confidence: 1,
        rationale: "synthesis fixture",
      },
      component_ids: componentDefinitions.map((component) => component.id),
      workflow_ids: [],
      artifact_ids: [],
      remainder,
    }],
    component_definitions: componentDefinitions,
    component_instances: [],
    relationships: options.relationships ?? [],
    artifact_definitions: [],
    workflow_definitions: [],
    extraction_claims: [],
    remainder,
  } as CanonicalIRDocument;
}

function makeRecipe(input: {
  arbitration_strategy?: "strict-precedence" | "conservative-most-restrictive" | "explicit-override" | "synthesis-union" | "fail-closed";
  target_format?: "native" | "portable-skills";
} = {}): HybridizationRecipe {
  return parseHybridizationRecipe({
    recipe_id: "synth:recipe:test-hybrid",
    name: "Test Hybrid",
    description: "A test hybrid harness",
    target_format: input.target_format ?? "portable-skills",
    objective: "safety-first",
    arbitration_strategy: input.arbitration_strategy ?? "conservative-most-restrictive",
    sources: [
      { framework_id: "fmk:alpha", commit_sha: "a".repeat(40), namespace_prefix: "alpha", priority_rank: 2 },
      { framework_id: "fmk:beta", commit_sha: "b".repeat(40), namespace_prefix: "beta", priority_rank: 1 },
    ],
    dimension_overrides: [],
    explicit_rules: [],
    rewiring_rules: [],
  });
}

function makeRemainder(slug: string, commit: string, rawContent: string, encoding?: "utf8" | "base64") {
  const bytes = encoding === "base64" ? Buffer.from(rawContent, "base64") : Buffer.from(rawContent, "utf8");
  return {
    id: `rem:${sha256(`${slug}:${rawContent}`).slice(0, 16)}`,
    source_reference: {
      repository: `https://example.test/${slug}`,
      commit_sha: commit,
      file_path: `skills/root/remainder-${slug}.md`,
      line_range: { start: 1, end: Math.max(1, rawContent.split("\n").length) },
      content_hash: sha256(bytes),
      extraction_method: "manual-curation" as const,
      analyzer_version: "1.0.0",
      basis_version: "1.0.0",
      confidence: 1,
      rationale: "unmapped source text fixture",
    },
    raw_content: rawContent,
    ...(encoding ? { content_encoding: encoding } : {}),
    context_category: "markdown_section_unmapped" as const,
    reason: "Preserve source text that has not been normalized",
  };
}

function makeRelationship(slug: string, kind: Relationship["kind"], sourceId: string, targetId: string): Relationship {
  return {
    id: `rel:${slug}:${kind}:${sha256(`${sourceId}->${targetId}`).slice(0, 12)}`,
    kind,
    source_id: sourceId,
    target_id: targetId,
    provenance: {
      repository: `https://example.test/${slug}`,
      commit_sha: `${slug === "alpha" ? "a" : "b"}`.repeat(40),
      file_path: "skills/root/SKILL.md",
      line_range: { start: 1, end: 2 },
      content_hash: sha256(`${sourceId}->${targetId}`),
      extraction_method: "manual-curation",
      analyzer_version: "1.0.0",
      basis_version: "1.0.0",
      confidence: 1,
      rationale: "source graph fixture",
    },
  };
}

describe("hybridization recipe parsing", () => {
  it("parses declared sources, selection filters, dimension overrides, and arbitration", () => {
    const recipe = parseHybridizationRecipe({
      recipe_id: "synth:recipe:governed-tdd",
      name: "Governed TDD",
      description: "TDD workflow with governance policies",
      target_format: "portable-skills",
      objective: "safety-first",
      arbitration_strategy: "conservative-most-restrictive",
      sources: [
        {
          framework_id: "fmk:tests",
          commit_sha: "a".repeat(40),
          namespace_prefix: "tests",
          priority_rank: 1,
          include_dimensions: ["Operations", "Workflows"],
        },
      ],
      dimension_overrides: [
        { source_namespace: "tests", source_component_id: "cmp:tests:root:Operations:run-tests", dimension: "Policies" },
      ],
    });

    expect(recipe.sources[0]?.include_dimensions).toEqual(["Operations", "Workflows"]);
    expect(recipe.dimension_overrides[0]?.dimension).toBe("Policies");
    expect(recipe.arbitration_strategy).toBe("conservative-most-restrictive");
  });
});

describe("hybrid harness synthesis", () => {
  it("applies component selection and a declared basis dimension override", () => {
    const alpha = makeSourceDocument("alpha", "a".repeat(40), [
      { dimension: "Operations", slug: "run-tests", name: "Run tests", description: "Run the project test suite." },
      { dimension: "Traits", slug: "tone", name: "Tone", description: "Be concise." },
    ]);
    const beta = makeSourceDocument("beta", "b".repeat(40), []);
    const recipe = makeRecipe();
    recipe.sources[0]!.include_component_ids = ["cmp:alpha:root:Operations:run-tests"];
    recipe.dimension_overrides = [{
      source_namespace: "alpha",
      source_component_id: "cmp:alpha:root:Operations:run-tests",
      dimension: "Policies",
    }];

    const result = synthesizeHybridHarness(new Map([
      [alpha.framework.id, alpha],
      [beta.framework.id, beta],
    ]), recipe);

    expect(result.document.component_definitions).toHaveLength(1);
    expect(result.document.component_definitions[0]?.dimension).toBe("Policies");
    expect(result.document.component_definitions[0]?.attributes).toMatchObject({
      guardrail_type: "policy",
      synthesis_source_dimension: "Operations",
    });
  });

  it("arbitrates collisions with strict precedence, conservative policy, explicit rules, and scoped union", () => {
    const alpha = makeSourceDocument("alpha", "a".repeat(40), [
      { dimension: "Operations", slug: "commit", name: "Commit", description: "The agent MUST commit changes immediately." },
    ]);
    const beta = makeSourceDocument("beta", "b".repeat(40), [
      { dimension: "Policies", slug: "approval", name: "Approval", description: "The agent MUST NOT commit changes without confirmation." },
    ]);
    const sourceMap = new Map([
      [alpha.framework.id, alpha],
      [beta.framework.id, beta],
    ]);

    const conservative = synthesizeHybridHarness(sourceMap, makeRecipe());
    expect(conservative.document.component_definitions.map((component) => component.hybrid_sources[0]?.source_namespace)).toEqual(["beta"]);
    expect(conservative.document.synthesis.resolutions[0]).toMatchObject({
      status: "resolved",
      winning_source_prefix: "beta",
      strategy_applied: "conservative-most-restrictive",
    });

    const strict = synthesizeHybridHarness(sourceMap, makeRecipe({ arbitration_strategy: "strict-precedence" }));
    expect(strict.document.component_definitions.map((component) => component.hybrid_sources[0]?.source_namespace)).toEqual(["beta"]);

    const explicitRecipe = makeRecipe({ arbitration_strategy: "explicit-override" }) as HybridizationRecipe;
    explicitRecipe.explicit_rules = [{
      rule_id: "rule:allow-commit-workflow",
      target_component_pattern: "commit",
      winning_source_prefix: "alpha",
      action: "override_text",
      custom_text: "The agent MUST run tests before requesting approval to commit.",
      justification: "The recipe explicitly selects the test-gated operation.",
    }];
    const explicit = synthesizeHybridHarness(sourceMap, explicitRecipe);
    expect(explicit.document.component_definitions).toHaveLength(1);
    expect(explicit.document.component_definitions[0]?.description).toContain("MUST run tests");
    expect(explicit.document.synthesis.resolutions[0]?.strategy_applied).toBe("explicit-override");

    const union = synthesizeHybridHarness(sourceMap, makeRecipe({ arbitration_strategy: "synthesis-union" }));
    expect(union.document.component_definitions).toHaveLength(2);
    expect(union.document.component_definitions.every((component) => component.normative_statement.startsWith("Within "))).toBe(true);
    expect(union.document.synthesis.resolutions[0]?.status).toBe("resolved");
  });

  it("detects invariant, precedence, resource-state, and execution-path collisions", () => {
    const cases: Array<{
      category: string;
      alpha: { dimension: BasisDimension; slug: string; name: string; description: string; attributes?: Record<string, unknown> };
      beta: { dimension: BasisDimension; slug: string; name: string; description: string; attributes?: Record<string, unknown> };
    }> = [
      {
        category: "GUARDRAIL_COLLISION",
        alpha: { dimension: "Operations", slug: "commit", name: "Commit", description: "The agent MUST commit changes immediately." },
        beta: { dimension: "Policies", slug: "approval", name: "Approval", description: "The agent MUST NOT commit changes without confirmation." },
      },
      {
        category: "PRECEDENCE_COLLISION",
        alpha: { dimension: "Operations", slug: "shell", name: "Shell", description: "Allows arbitrary command execution with unrestricted shell access." },
        beta: { dimension: "Policies", slug: "sandbox", name: "Sandbox", description: "Enforces an isolated execution sandbox with allowlist only tools." },
      },
      {
        category: "RESOURCE_COLLISION",
        alpha: { dimension: "State", slug: "audit-a", name: "Audit state", description: "Writes the audit log as JSON lines.", attributes: { keys: ["audit-log"], storage_backend: "jsonl" } },
        beta: { dimension: "State", slug: "audit-b", name: "Audit state", description: "Stores the audit log in SQLite.", attributes: { keys: ["audit-log"], storage_backend: "sqlite" } },
      },
      {
        category: "LIFECYCLE_COLLISION",
        alpha: { dimension: "Workflows", slug: "retry-a", name: "Retry loop", description: "Runs an unbounded retry loop until tests pass." },
        beta: { dimension: "Workflows", slug: "retry-b", name: "Retry loop", description: "Uses bounded retry with max iterations 3, then fail fast." },
      },
    ];

    for (const conflictCase of cases) {
      const alpha = makeSourceDocument("alpha", "a".repeat(40), [conflictCase.alpha]);
      const beta = makeSourceDocument("beta", "b".repeat(40), [conflictCase.beta]);
      const recipe = { ...makeRecipe({ arbitration_strategy: "synthesis-union" }), name: `Union ${conflictCase.category}` };
      const result = synthesizeHybridHarness(new Map([
        [alpha.framework.id, alpha],
        [beta.framework.id, beta],
      ]), recipe);

      expect(result.document.synthesis.detected_conflicts.map((conflict) => conflict.category)).toContain(conflictCase.category);
    }
  });

  it("fails closed on warning-level authority conflicts unless an explicit rule resolves them", () => {
    const alpha = makeSourceDocument("alpha", "a".repeat(40), [
      { dimension: "Operations", slug: "shell", name: "Shell", description: "Allows arbitrary command execution with unrestricted shell access." },
    ]);
    const beta = makeSourceDocument("beta", "b".repeat(40), [
      { dimension: "Policies", slug: "sandbox", name: "Sandbox", description: "Enforces an isolated execution sandbox with allowlist only tools." },
    ]);
    const sources = new Map([[alpha.framework.id, alpha], [beta.framework.id, beta]]);
    const failClosedRecipe = makeRecipe({ arbitration_strategy: "fail-closed" });

    expect(() => synthesizeHybridHarness(sources, failClosedRecipe)).toThrow(UnresolvedSynthesisConflictError);

    const resolved = synthesizeHybridHarness(sources, {
      ...failClosedRecipe,
      explicit_rules: [{
        rule_id: "rule:prefer-sandbox",
        conflict_category: "PRECEDENCE_COLLISION",
        target_component_pattern: "shell|sandbox|unrestricted|allowlist",
        winning_source_prefix: "beta",
        action: "select_winner",
        justification: "Keep the restrictive sandbox boundary.",
      }],
    });
    expect(resolved.document.synthesis.resolutions.every((resolution) => resolution.status === "resolved")).toBe(true);
  });

  it("validates the composed IR, retains source provenance, and invokes the portable reconstructor", () => {
    const alpha = makeSourceDocument("alpha", "a".repeat(40), [
      { dimension: "Operations", slug: "run-tests", name: "Run tests", description: "Run the project test suite." },
    ]);
    const beta = makeSourceDocument("beta", "b".repeat(40), [
      { dimension: "Policies", slug: "safe-writes", name: "Safe writes", description: "Changes MUST be reviewed before commit." },
    ]);

    const result = synthesizeHybridHarness(new Map([
      [alpha.framework.id, alpha],
      [beta.framework.id, beta],
    ]), makeRecipe());

    expect(result.document.component_definitions).toHaveLength(2);
    expect(result.document.component_definitions.every((component) => component.hybrid_sources.length === 1)).toBe(true);
    expect(result.document.synthesis.sources.map((source) => source.framework_id)).toEqual(["fmk:alpha", "fmk:beta"]);
    expect(result.reconstruction.target_format).toBe("portable-skills");
    expect(result.reconstruction.files.some((file) => file.path.endsWith("/SKILL.md"))).toBe(true);
  });

  it("rewires selected relationships, prunes excluded endpoints, and adds recipe edges", () => {
    const alpha = makeSourceDocument("alpha", "a".repeat(40), [
      { dimension: "Operations", slug: "run-tests", name: "Run tests", description: "Run tests." },
      { dimension: "Operations", slug: "lint", name: "Lint", description: "Lint source." },
      { dimension: "Operations", slug: "legacy", name: "Legacy", description: "Legacy command." },
    ]);
    const alphaRun = alpha.component_definitions[0]!.id;
    const alphaLint = alpha.component_definitions[1]!.id;
    const alphaLegacy = alpha.component_definitions[2]!.id;
    alpha.relationships.push(
      makeRelationship("alpha", "precedes", alphaRun, alphaLint),
      makeRelationship("alpha", "invokes", alphaRun, alphaLegacy),
    );
    const beta = makeSourceDocument("beta", "b".repeat(40), [
      { dimension: "Policies", slug: "approval", name: "Approval", description: "Writes require approval." },
    ]);
    const recipe = makeRecipe();
    recipe.sources[0]!.exclude_component_ids = [alphaLegacy];
    recipe.rewiring_rules = [{
      rule_id: "rule:govern-tests",
      kind: "constrains",
      source_id: `beta::${beta.component_definitions[0]!.id}`,
      target_id: `alpha::${alphaRun}`,
      description: "The approval policy governs the test operation.",
    }];

    const result = synthesizeHybridHarness(new Map([
      [alpha.framework.id, alpha],
      [beta.framework.id, beta],
    ]), recipe);

    expect(result.document.relationships).toHaveLength(2);
    expect(result.document.relationships.map((relationship) => relationship.kind)).toEqual(["precedes", "constrains"]);
    expect(result.document.relationships.every((relationship) =>
      result.document.component_definitions.some((component) => component.id === relationship.source_id) &&
      result.document.component_definitions.some((component) => component.id === relationship.target_id),
    )).toBe(true);
    expect(result.document.synthesis.pruned_relationship_ids).toContain(alpha.relationships[1]?.id);
    expect(result.document.relationships.find((relationship) => relationship.kind === "constrains")?.provenance.rationale)
      .toContain("rule:govern-tests");
  });

  it("preserves remainder bytes and source provenance for portable and native reconstruction", () => {
    const rawContent = "## Unmapped operational notes\nKeep the original text exactly.\n";
    const alphaRemainder = makeRemainder("alpha", "a".repeat(40), rawContent);
    const alpha = makeSourceDocument("alpha", "a".repeat(40), [
      { dimension: "Operations", slug: "run-tests", name: "Run tests", description: "Run tests." },
    ], { remainderSlices: [alphaRemainder] });
    const beta = makeSourceDocument("beta", "b".repeat(40), []);

    for (const targetFormat of ["portable-skills", "native"] as const) {
      const result = synthesizeHybridHarness(new Map([
        [alpha.framework.id, alpha],
        [beta.framework.id, beta],
      ]), makeRecipe({ target_format: targetFormat }));
      const synthesizedRemainder = result.document.remainder.slices[0]!;
      const remainderFile = result.reconstruction.files.find((file) => file.remainder_slice_ids.includes(synthesizedRemainder.id));

      expect(synthesizedRemainder.raw_content).toBe(rawContent);
      expect(result.document.synthesis.remainder_sources[synthesizedRemainder.id]).toMatchObject({
        source_namespace: "alpha",
        framework_id: "fmk:alpha",
        commit_sha: "a".repeat(40),
        source_remainder_id: alphaRemainder.id,
        provenance: alphaRemainder.source_reference,
      });
      expect(remainderFile).toBeDefined();
      expect(result.document.remainder.metrics.normalized_bytes + result.document.remainder.metrics.unnormalized_bytes)
        .toBe(result.document.remainder.metrics.total_source_bytes);
      if (targetFormat === "portable-skills") expect(remainderFile?.content).toContain(rawContent.trim());
      else expect(remainderFile?.content).toBe(rawContent);
    }
  });

  it("reads a declarative recipe from disk and writes validated hybrid IR and package files", async () => {
    const root = await mkdtemp(join(tmpdir(), "uah-synthesis-cli-"));
    try {
      const storageRoot = join(root, "storage");
      const sourceDocs = [
        makeSourceDocument("alpha", "a".repeat(40), [
          { dimension: "Operations", slug: "run-tests", name: "Run tests", description: "Run tests." },
        ]),
        makeSourceDocument("beta", "b".repeat(40), [
          { dimension: "Policies", slug: "safe-writes", name: "Safe writes", description: "Review changes before commit." },
        ]),
      ];
      for (const document of sourceDocs) {
        const sourceDirectory = join(storageRoot, "ir", document.framework.id, document.framework_version.commit_sha);
        await mkdir(sourceDirectory, { recursive: true });
        await writeFile(join(sourceDirectory, "canonical.json"), JSON.stringify(document), "utf8");
      }
      const recipePath = join(root, "recipe.json");
      const outputDirectory = join(root, "package");
      await writeFile(recipePath, JSON.stringify(makeRecipe()), "utf8");

      const result = await runSynthesizeCommand(["--recipe", recipePath, "--out", outputDirectory, "--json"], {
        cwd: root,
        storageRoot,
      });

      expect(result.exitCode).toBe(0);
      const envelope = JSON.parse(result.stdout) as { status: string; data: { canonical_ir_path: string; output_directory: string; artifact_role: string; proposal_only: boolean; selection_authority: string; pending_acceptance_stages: string[] } };
      expect(envelope.status).toBe("success");
      expect(envelope.data.output_directory).toBe(outputDirectory);
      expect(envelope.data.artifact_role).toBe("synthesis-proposal");
      expect(envelope.data.proposal_only).toBe(true);
      expect(envelope.data.selection_authority).toBe("legacy-recipe-heuristic");
      expect(envelope.data.pending_acceptance_stages).toContain("S11");
      const hybridIR = HybridCanonicalIRDocumentSchema.parse(JSON.parse(await readFile(envelope.data.canonical_ir_path, "utf8")) as unknown);
      expect(hybridIR.component_definitions.length).toBeGreaterThan(0);
      const reconstructionManifest = JSON.parse(await readFile(join(outputDirectory, "reconstruction-manifest.json"), "utf8")) as {
        target_format: string;
        files: Array<{ path: string }>;
      };
      const skillPath = reconstructionManifest.files.find((file) => file.path.endsWith("/SKILL.md"))?.path;
      expect(skillPath).toMatch(/^\.agents\/skills\/.+\/SKILL\.md$/);
      const packageSkill = await readFile(join(outputDirectory, skillPath!), "utf8");
      expect(packageSkill).toMatch(/^---[\s\S]*^# .+$/m);
      expect(reconstructionManifest).toMatchObject({
        framework_id: hybridIR.framework.id,
        target_format: "portable-skills",
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
