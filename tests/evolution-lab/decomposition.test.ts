import { describe, expect, it } from "vitest";
import { discoverUnits } from "../../src/evolution-lab/extraction/discovery.js";
import { analyzeSnapshotFiles, enrichCanonicalIRWithTier2 } from "../../src/evolution-lab/extraction/decomposition.js";
import { parseMarkdownAST, tokenizeBashSyntax } from "../../src/evolution-lab/index.js";
import {
  calculateLosslessRemainderAndMetrics,
  mergeIntervals,
  sha256,
  sliceSourceFile,
  verifySourceProvenanceSlice,
} from "../../src/evolution-lab/extraction/pipeline.js";
import {
  BASIS_DIMENSIONS,
  CanonicalIRDocumentSchema,
  RELATIONSHIP_KINDS,
  SourceReferenceSchema,
} from "../../src/evolution-lab/metamodel/schema.js";

const sourceReference = {
  repository: "https://example.test/agent.git",
  commit_sha: "0123456789abcdef0123456789abcdef01234567",
  file_path: "skills/example/SKILL.md",
  line_range: { start: 1, end: 1 },
  content_hash: "a".repeat(64),
  extraction_method: "deterministic-ast" as const,
  analyzer_version: "1.0.0",
  basis_version: "1.0.0",
  confidence: 1,
  rationale: "Deterministically extracted source evidence.",
};

type TestMdastNode = {
  type: string;
  children?: TestMdastNode[];
  position?: {
    start: { line: number; offset?: number };
    end: { line: number; offset?: number };
  };
  [field: string]: unknown;
};

describe("deterministic discovery API", () => {
  it("classifies the eight canonical unit kinds with stable paths and content hashes", () => {
    const files = new Map([
      ["skills/engineering/tdd/SKILL.md", "---\nname: tdd\n---\nUse a red-green loop."],
      ["commands/review.json", "{\"name\":\"review\"}"],
      ["roles/architect.yaml", "name: architect"],
      ["workflows/release.yaml", "steps: []"],
      ["settings/config.json", "{}"],
      ["policies/git-guardrails.md", "Never force push."],
      ["scripts/check.sh", "#!/bin/sh\ntrue"],
      ["package.json", "{\"name\":\"fixture\"}"],
      ["README.md", "Unrecognized prose."],
    ] as const);

    const manifest = discoverUnits({
      frameworkSlug: "example-harness",
      commitSha: "0123456789abcdef0123456789abcdef01234567",
      adapterHint: "generic",
      files,
      discoveredAt: "2026-10-13T00:00:00.000Z",
    });

    expect(manifest.units.map((unit) => [unit.kind, unit.primary_path])).toEqual([
      ["command", "commands/review.json"],
      ["dependency", "package.json"],
      ["policy", "policies/git-guardrails.md"],
      ["agent_definition", "roles/architect.yaml"],
      ["script", "scripts/check.sh"],
      ["configuration", "settings/config.json"],
      ["skill", "skills/engineering/tdd/SKILL.md"],
      ["workflow", "workflows/release.yaml"],
    ]);
    expect(manifest.unrecognized_files).toEqual(["README.md"]);
    expect(manifest.total_files_scanned).toBe(files.size);
    expect(manifest.units.find((unit) => unit.kind === "skill")?.content_hashes["skills/engineering/tdd/SKILL.md"]).toMatch(/^[a-f0-9]{64}$/);
  });

  it("rejects unsafe file names instead of recording them in a manifest", () => {
    expect(() =>
      discoverUnits({
        frameworkSlug: "example-harness",
        commitSha: "0123456789abcdef0123456789abcdef01234567",
        adapterHint: "generic",
        files: new Map([["../secret.md", "unsafe"]]),
        discoveredAt: "2026-10-13T00:00:00.000Z",
      }),
    ).toThrow(/normalized|path/i);
  });
});

describe("canonical metamodel validation", () => {
  it("exposes the nine dimensions, eighteen relationship kinds, and ten-field provenance tuple", () => {
    expect(BASIS_DIMENSIONS).toHaveLength(9);
    expect(RELATIONSHIP_KINDS).toHaveLength(18);
    expect(SourceReferenceSchema.parse(sourceReference)).toEqual(sourceReference);
    expect(() => SourceReferenceSchema.parse({ ...sourceReference, rationale: undefined })).toThrow();
  });

  it("rejects a relationship whose endpoint dimensions violate its contract", () => {
    const document = {
      metamodel_version: "1.0.0",
      basis_version: "1.0.0",
      analyzer_version: "1.0.0",
      generated_at: "2026-10-13T00:00:00.000Z",
      framework: {
        id: "fmk:example",
        name: "Example",
        slug: "example",
        description: "Fixture",
        repository_url: "https://example.test/agent.git",
        default_adapter: "generic",
        created_at: "2026-10-13T00:00:00.000Z",
      },
      framework_version: {
        id: `fmk-ver:example:${sourceReference.commit_sha}`,
        framework_id: "fmk:example",
        commit_sha: sourceReference.commit_sha,
        basis_version: "1.0.0",
        analyzer_version: "1.0.0",
        snapshot_hash: "b".repeat(64),
        extracted_at: "2026-10-13T00:00:00.000Z",
        skills_count: 0,
        components_count: 2,
        remainder_metrics: {
          total_source_bytes: 0,
          normalized_bytes: 0,
          unnormalized_bytes: 0,
          unnormalized_remainder_ratio: 0,
          normative_coverage_ratio: 1,
        },
      },
      skills: [],
      skill_versions: [],
      component_definitions: [
        {
          id: "cmp:example:root:Contracts:require-review",
          dimension: "Contracts",
          name: "require-review",
          description: "The agent must review.",
          normative_statement: "The agent MUST review.",
          attributes: { preconditions: [], postconditions: [], invariants: [], required_capabilities: [] },
          provenance: sourceReference,
        },
        {
          id: "cmp:example:root:Verification:review-check",
          dimension: "Verification",
          name: "review-check",
          description: "Check review behavior.",
          normative_statement: "Check review behavior.",
          attributes: { oracle_type: "assertion", pass_criteria: [], assertion_rules: [], verdict_mapping: {} },
          provenance: sourceReference,
        },
      ],
      component_instances: [],
      relationships: [{
        id: "rel:cmp:example:root:contracts:require-review:constrains:cmp:example:root:verification:review-check",
        kind: "constrains",
        source_id: "cmp:example:root:Contracts:require-review",
        target_id: "cmp:example:root:Verification:review-check",
        provenance: sourceReference,
      }],
      artifact_definitions: [],
      workflow_definitions: [],
      extraction_claims: [],
      remainder: { slices: [], metrics: { total_source_bytes: 0, normalized_bytes: 0, unnormalized_bytes: 0, unnormalized_remainder_ratio: 0, normative_coverage_ratio: 1 } },
    };

    expect(CanonicalIRDocumentSchema.safeParse(document).success).toBe(false);
  });
});

describe("Tier 2 classifier API", () => {
  it("enriches only returned lossless remainder slices with classifier provenance", async () => {
    const result = analyzeSnapshotFiles({
      framework: {
        framework_id: "fmk:tier-two-api",
        name: "Tier Two API",
        slug: "tier-two-api",
        description: "Classifier API fixture",
        repository_url: "https://example.test/tier-two-api.git",
        default_ref: "main",
        adapter_type: "agent-skills",
        discovery_patterns: ["skills/**/SKILL.md"],
        exclude_patterns: [],
        max_file_size_bytes: 100_000,
        tags: [],
        enabled: true,
        reference_role: "primary",
      },
      commitSha: sourceReference.commit_sha,
      files: new Map([["README.md", "Unclassified note: preserve review context.\n"]]),
      generatedAt: "2026-10-13T00:00:00.000Z",
    });
    const { document } = result;
    let receivedSliceCount = 0;
    let receivedTokenCount = 0;
    const enriched = await enrichCanonicalIRWithTier2(document, {
      classify({ remainder_slices, structured_ast_tokens }) {
        receivedSliceCount = remainder_slices.length;
        receivedTokenCount = structured_ast_tokens.length;
        const slice = remainder_slices[0]!;
        return [{
          remainder_id: slice.id,
          dimension: "Traits",
          name: "review-context",
          description: "Preserve reviewer context.",
          normative_statement: "Preserve reviewer context.",
          attributes: { heuristics: ["retain context"] },
          confidence: 0.87,
          rationale: "The prose describes a recurring preference.",
        }];
      },
    }, result.structured_ast_tokens);

    expect(receivedSliceCount).toBeGreaterThan(0);
    expect(receivedTokenCount).toBeGreaterThan(0);
    expect(enriched.remainder.slices).toEqual(document.remainder.slices);
    expect(enriched.component_definitions.at(-1)).toMatchObject({
      dimension: "Traits",
      provenance: { extraction_method: "llm-structured", confidence: 0.87 },
    });
    expect(enriched.framework_version.components_count).toBe(enriched.component_definitions.length);
    expect(enriched.skill_versions[0]?.component_ids).toContain(enriched.component_definitions.at(-1)?.id);
  });
});

describe("deterministic extraction primitives", () => {
  const markdown = [
    "---",
    "name: check",
    "description: Verifies the agent flow",
    "---",
    "# Check",
    "The agent MUST verify every change.",
    "",
    "## Run",
    "```bash",
    "npm run test:arch",
    "```",
    "Reviewer notes stay available.",
  ].join("\n");

  it("extracts frontmatter, headings, executable blocks, and normative statements with hashed slices", () => {
    const ast = parseMarkdownAST(markdown, "skills/check/SKILL.md");
    expect(ast.nodes.map((node) => node.node_type)).toEqual([
      "frontmatter", "heading", "normative_statement", "heading", "code_block", "prose_paragraph",
    ]);
    expect(ast.nodes.find((node) => node.node_type === "normative_statement")?.normative?.keyword).toBe("MUST");
    const line = sliceSourceFile(markdown, "skills/check/SKILL.md", 6, 6);
    expect(line.raw_text).toBe("The agent MUST verify every change.");
    expect(line.content_hash).toBe(sha256(line.raw_text));
    expect(verifySourceProvenanceSlice(markdown, { ...sourceReference, line_range: { start: 6, end: 6 }, content_hash: line.content_hash }).valid).toBe(true);
  });

  it("tokenizes nested Markdown blocks and Bash syntax without losing source spans", () => {
    const source = [
      "Quality",
      "=======",
      "",
      "> The agent MUST preserve this invariant.",
      "",
      "- first item",
      "- second item",
      "",
      "This paragraph spans",
      "two lines and links to [the guide](https://example.test/guide).",
      "",
      "```bash",
      "set -euo pipefail",
      "for file in \"$@\"; do",
      "  grep -E 'TODO|FIXME' \"$file\" | tee -a \"$REPORT\" > \"$REPORT_OUTPUT\"",
      "done",
      "```",
      "",
      "<!--",
      "multi-line directive",
      "-->",
    ].join("\n");
    const ast = parseMarkdownAST(source, "skills/quality/SKILL.md");
    const heading = ast.nodes.find((node) => node.node_type === "heading");
    const paragraph = ast.nodes.find((node) => node.node_type === "prose_paragraph" && node.parsed_payload.block_kind === "paragraph");
    const code = ast.nodes.find((node) => node.node_type === "code_block");
    const directive = ast.nodes.find((node) => node.node_type === "directive");

    expect(heading).toMatchObject({ heading_level: 1, parsed_payload: { title: "Quality", heading_style: "setext" }, slice: { line_start: 1, line_end: 2 } });
    expect(ast.nodes.filter((node) => node.node_type === "prose_paragraph").map((node) => node.parsed_payload.block_kind)).toContain("blockquote");
    expect(ast.nodes.filter((node) => node.node_type === "prose_paragraph").map((node) => node.parsed_payload.block_kind)).toContain("list_item");
    expect(paragraph?.slice.raw_text).toContain("This paragraph spans\ntwo lines");
    expect(ast.nodes.some((node) => node.node_type === "link" && node.parsed_payload.target === "https://example.test/guide")).toBe(true);
    expect(directive?.slice.line_start).toBe(19);
    expect(directive?.slice.line_end).toBe(21);
    const bashTokens = code?.parsed_payload.bash_tokens as Array<{ kind: string; value: string }> | undefined;
    expect(bashTokens?.some((token) => token.kind === "keyword" && token.value === "for")).toBe(true);
    expect(bashTokens?.some((token) => token.kind === "variable" && token.value === "$@" )).toBe(true);
    expect(bashTokens?.some((token) => token.kind === "operator" && token.value === "|" )).toBe(true);
    expect(bashTokens?.some((token) => token.kind === "quoted" && token.value === "'TODO|FIXME'" )).toBe(true);
    const bashAst = code?.parsed_payload.bash_ast as {
      complete: boolean;
      nodes: Array<{
        node_type: string;
        construct?: string;
        commands?: Array<{ node_type: string; redirects?: Array<{ operator: string; target: string }> }>;
        children?: Array<{ node_type: string; commands?: Array<{ node_type: string; redirects?: Array<{ operator: string; target: string }> }> }>;
      }>;
    } | undefined;
    expect(bashAst?.complete).toBe(true);
    expect(bashAst?.nodes.some((node) => node.node_type === "compound_command" && node.construct === "for")).toBe(true);
    const loop = bashAst?.nodes.find((node) => node.node_type === "compound_command" && node.construct === "for");
    expect(loop?.children?.some((child) => child.node_type === "pipeline")).toBe(true);
    expect(loop?.children?.flatMap((child) => child.commands ?? []).flatMap((command) => command.redirects ?? [])).toContainEqual(expect.objectContaining({ operator: ">", target: "\"$REPORT_OUTPUT\"" }));
    expect(tokenizeBashSyntax("if test \"$HOME\"; then echo ready; fi").map((token) => token.kind)).toContain("keyword");

    const unsupportedAst = parseMarkdownAST("```bash\n[[ -n \"$HOME\" ]]\n```", "skills/unsupported/SKILL.md");
    const unsupportedBash = unsupportedAst.nodes.find((node) => node.node_type === "code_block")?.parsed_payload.bash_ast as {
      complete: boolean;
      unsupported_constructs: string[];
    } | undefined;
    expect(unsupportedBash?.complete).toBe(false);
    expect(unsupportedBash?.unsupported_constructs).toContain("conditional expression [[ ]]");
  });

  it("parses CommonMark and YAML frontmatter into a positioned Remark MDAST tree", () => {
    const source = [
      "# Heading",
      "A paragraph with [a link](https://example.test).",
      "",
      "- first item",
      "- second item",
      "",
      "> quoted text",
      "",
      "```text",
      "code body",
      "```",
    ].join("\n");
    const ast = parseMarkdownAST(source, "skills/tree/SKILL.md");
    type PositionedNode = {
      type: string;
      children?: PositionedNode[];
      position?: {
        start: { line: number; column: number; offset: number };
        end: { line: number; column: number; offset: number };
      };
    };
    const tree = (ast as unknown as { mdast?: { type: string; children: PositionedNode[] } }).mdast;

    expect(tree?.type).toBe("root");
    expect(tree?.children.map((node) => node.type)).toEqual(expect.arrayContaining([
      "heading", "paragraph", "list", "blockquote", "code",
    ]));
    expect(tree?.children.flatMap((node) => node.children ?? []).map((node) => node.type)).toContain("link");
    expect(tree?.children.every((node) => node.position && node.position.start.line > 0 && node.position.end.offset >= node.position.start.offset)).toBe(true);
    expect(tree?.children.find((node) => node.type === "heading")?.position).toMatchObject({
      start: { line: 1, column: 1, offset: 0 },
      end: { line: 1, column: 10, offset: 9 },
    });
  });

  it("preserves nested list and inline MDAST constructs that the former subset parser missed", () => {
    const source = [
      "---",
      "title: Nested syntax",
      "---",
      "",
      "1. outer **strong**",
      "   - nested [link](https://example.test/guide \"guide title\")",
      "     - deepest with `inline code` and *emphasis*",
      "",
      "> quoted plain text",
    ].join("\n");
    const ast = parseMarkdownAST(source, "skills/nested/SKILL.md");
    const tree = ast.mdast as unknown as TestMdastNode;
    const children = tree.children ?? [];
    const flattened = flattenMdast(children);
    const nodeOf = (type: string) => flattened.find((node) => node.type === type);
    const rootList = children.find((node) => node.type === "list");

    expect(tree.type).toBe("root");
    expect(children[0]).toMatchObject({ type: "yaml", value: "title: Nested syntax" });
    expect(rootList).toMatchObject({ type: "list", ordered: true, start: 1 });
    expect(flattened.filter((node) => node.type === "list")).toHaveLength(3);
    expect(nodeOf("strong")).toBeDefined();
    expect(nodeOf("link")).toMatchObject({ title: "guide title", url: "https://example.test/guide" });
    expect(nodeOf("inlineCode")).toMatchObject({ value: "inline code" });
    expect(nodeOf("emphasis")).toBeDefined();
    expect(flattened.every((node) => {
      const position = node.position;
      return position !== undefined
        && position.start.line > 0
        && typeof position.start.offset === "number"
        && typeof position.end.offset === "number"
        && position.end.offset >= position.start.offset;
    })).toBe(true);
  });

  it("merges mapped line intervals and accounts for every source byte in the complement", () => {
    expect(mergeIntervals([{ start: 5, end: 6 }, { start: 1, end: 2 }, { start: 3, end: 4 }])).toEqual([{ start: 1, end: 6 }]);
    const result = calculateLosslessRemainderAndMetrics(
      markdown,
      "skills/check/SKILL.md",
      [{ start: 1, end: 4 }, { start: 6, end: 6 }, { start: 9, end: 11 }],
      sourceReference.repository,
      sourceReference.commit_sha,
    );
    expect(result.coverageReport.conservation_verified).toBe(true);
    expect(result.metrics.normalized_bytes + result.metrics.unnormalized_bytes).toBe(Buffer.byteLength(markdown));
    expect(result.remainderSlices.map((slice) => slice.source_reference.line_range)).toEqual([{ start: 5, end: 5 }, { start: 7, end: 8 }, { start: 12, end: 12 }]);
  });
});

function flattenMdast(nodes: TestMdastNode[]): TestMdastNode[] {
  return nodes.flatMap((node) => [node, ...flattenMdast(node.children ?? [])]);
}

describe("snapshot decomposition API", () => {
  it("creates validated Canonical IR with provenance, typed relationships, and exact remainder accounting", () => {
    const content = [
      "---",
      "name: check",
      "description: Verify agent changes",
      "---",
      "# Check",
      "The agent MUST verify every change.",
      "Reviewer notes stay available.",
      "## Run",
      "```bash",
      "npm run test:arch",
      "```",
    ].join("\n");
    const framework = {
      framework_id: "fmk:example-harness",
      name: "Example Harness",
      slug: "example-harness",
      description: "Test harness",
      repository_url: "https://example.test/agent.git",
      default_ref: "main",
      adapter_type: "agent-skills",
      discovery_patterns: ["skills/**/SKILL.md"],
      exclude_patterns: [],
      max_file_size_bytes: 100_000,
      tags: [],
      enabled: true,
      reference_role: "primary" as const,
    };
    const result = analyzeSnapshotFiles({
      framework,
      commitSha: sourceReference.commit_sha,
      files: new Map([["skills/check/SKILL.md", Buffer.from(content)]]),
      snapshotHash: "c".repeat(64),
      generatedAt: "2026-10-13T00:00:00.000Z",
    });

    expect(result.document.component_definitions.map((component) => component.dimension)).toEqual(expect.arrayContaining(["Contracts", "Operations", "State"]));
    expect(result.document.relationships).toHaveLength(1);
    expect(result.document.component_definitions.every((component) => Object.keys(component.provenance).length === 10)).toBe(true);
    expect(result.document.remainder.metrics.normalized_bytes + result.document.remainder.metrics.unnormalized_bytes).toBe(Buffer.byteLength(content));
    expect(result.discovery.units[0]?.kind).toBe("skill");
  });

  it("retains non-UTF-8 files as reversible binary remainder slices", () => {
    const binary = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff, 0x01]);
    const framework = {
      framework_id: "fmk:example-harness", name: "Example Harness", slug: "example-harness", description: "Test harness",
      repository_url: "https://example.test/agent.git", default_ref: "main", adapter_type: "generic", discovery_patterns: ["**/*"],
      exclude_patterns: [], max_file_size_bytes: 100_000, tags: [], enabled: true, reference_role: "primary" as const,
    };
    const result = analyzeSnapshotFiles({ framework, commitSha: sourceReference.commit_sha, files: new Map([["assets/icon.png", binary]]) });
    expect(result.document.remainder.slices).toHaveLength(1);
    expect(result.document.remainder.slices[0]?.content_encoding).toBe("base64");
    expect(Buffer.from(result.document.remainder.slices[0]!.raw_content, "base64")).toEqual(binary);
    expect(result.document.remainder.metrics.unnormalized_bytes).toBe(binary.byteLength);
  });

  it.each([
    {
      label: "mattpocock/skills",
      framework: { framework_id: "fmk:mattpocock-skills", name: "Matt Pocock Skills", slug: "mattpocock-skills", description: "Reference skill library", repository_url: "https://github.com/mattpocock/skills.git", default_ref: "main", adapter_type: "agent-skills", discovery_patterns: ["skills/**/SKILL.md"], exclude_patterns: [], max_file_size_bytes: 100_000, tags: [], enabled: true, reference_role: "primary" as const },
      files: new Map([
        ["package.json", Buffer.from('{"name":"skills","version":"1.0.0"}')],
        ["skills/engineering/tdd/SKILL.md", Buffer.from("---\nname: tdd\ndescription: Test-driven development\n---\n# TDD\nTests MUST use pre-agreed seams.\nRefactoring MUST wait until review.\n```bash\nnpm run test:arch\n```\n")],
        ["skills/engineering/code-review/SKILL.md", Buffer.from("---\nname: code-review\ndescription: Review along Standards and Spec\n---\n# Code Review\nAll tests MUST pass before sign-off.\nPreserve documentation integrity.\n")],
      ]),
      expectedKinds: ["dependency", "skill"],
    },
    {
      label: "backnotprop/pstack",
      framework: { framework_id: "fmk:backnotprop-pstack", name: "Pstack", slug: "backnotprop-pstack", description: "Reference orchestration harness", repository_url: "https://github.com/backnotprop/pstack.git", default_ref: "main", adapter_type: "pstack", discovery_patterns: ["pstack.yaml", "prompts/**/*.md", "roles/**/*.yaml"], exclude_patterns: [], max_file_size_bytes: 100_000, tags: [], enabled: true, reference_role: "primary" as const },
      files: new Map([
        ["pstack.yaml", Buffer.from('version: "1.0.0"\nrouter: poteto-mode\nplaybooks:\n  - poteto-mode\nroles:\n  - architect\nadapters:\n  - cursor\n')],
        ["roles/architect.yaml", Buffer.from('role: architect\npersona: Lead Systems Architect\ntone: rigorous verification first\n')],
        ["prompts/poteto-mode.md", Buffer.from("---\nplaybook: poteto-mode\n---\n# Poteto Mode\nDelegate tasks to specialized agents.\nAgents MUST log every decision.\n")],
        ["prompts/blast-radius.md", Buffer.from("# Blast Radius\nVerification MUST analyze direct and transitive imports.\nExecute unit and architecture regression tests.\n")],
      ]),
      expectedKinds: ["workflow", "agent_definition", "skill"],
    },
  ])("decomposes the $label reference snapshot with valid provenance and zero byte loss", ({ framework, files, expectedKinds }) => {
    const result = analyzeSnapshotFiles({ framework, commitSha: sourceReference.commit_sha, files, generatedAt: "2026-10-13T00:00:00.000Z" });
    expect(result.discovery.total_files_scanned).toBe(files.size);
    expect(result.discovery.units.map((unit) => unit.kind)).toEqual(expect.arrayContaining(expectedKinds));
    expect(result.coverageReports.every((report) => report.conservation_verified)).toBe(true);
    expect(result.document.remainder.metrics.total_source_bytes).toBe([...files.values()].reduce((sum, bytes) => sum + bytes.byteLength, 0));
    expect(result.document.remainder.metrics.normalized_bytes + result.document.remainder.metrics.unnormalized_bytes).toBe(result.document.remainder.metrics.total_source_bytes);
    const provenance = [
      ...result.document.component_definitions.map((component) => component.provenance),
      ...result.document.remainder.slices.map((slice) => slice.source_reference),
    ];
    for (const reference of provenance) {
      const content = files.get(reference.file_path)?.toString("utf8");
      expect(content).toBeDefined();
      expect(verifySourceProvenanceSlice(content!, reference).valid).toBe(true);
    }
  });

  it("discovers and populates discrete skill units for multi-skill snapshots without collapsing into root", () => {
    const framework = {
      framework_id: "fmk:multi-skill-test", name: "Multi Skill Test", slug: "multi-skill-test", description: "Fixture",
      repository_url: "https://example.test/multi.git", default_ref: "main", adapter_type: "agent-skills", discovery_patterns: ["skills/**/SKILL.md"],
      exclude_patterns: [], max_file_size_bytes: 100_000, tags: [], enabled: true, reference_role: "primary" as const,
    };
    const files = new Map([
      ["skills/engineering/tdd/SKILL.md", Buffer.from("---\nname: tdd\n---\n# TDD\nThe agent MUST write a test.\n")],
      ["skills/engineering/code-review/SKILL.md", Buffer.from("---\nname: code-review\n---\n# Review\nThe agent MUST review.\n")],
      ["README.md", Buffer.from("Global documentation.\n")],
    ]);
    const result = analyzeSnapshotFiles({ framework, commitSha: sourceReference.commit_sha, files });
    const slugs = result.document.skills.map((s) => s.slug);
    expect(slugs).toContain("tdd");
    expect(slugs).toContain("code-review");
    expect(result.document.framework_version.skills_count).toBe(result.document.skills.length);
    expect(result.document.skill_versions.length).toBeGreaterThanOrEqual(2);
  });
});
