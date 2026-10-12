import { describe, it, expect } from "vitest";
import {
  DiscoveredUnitSchema,
  DiscoveryManifestSchema,
  SourceSliceSchema,
  NormativeStatementSchema,
  LLMSemanticDecompositionSchema,
  LLMExtractionResultSchema,
  sliceSourceFile,
  verifySourceProvenanceSlice,
  mergeIntervals,
  computeComplementIntervals,
  calculateLosslessRemainderAndMetrics,
  parseMarkdownAST,
  mapToCanonicalComponents,
  sha256,
} from "./04-extraction-pipeline-schemas.js";
import {
  CanonicalIRDocumentSchema,
  LosslessRemainderContainerSchema,
  METAMODEL_VERSION,
  BASIS_VERSION,
  ANALYZER_VERSION,
} from "./02-metamodel-and-basis-schemas.js";

describe("Universal Agent Harness - Extraction Pipeline Schemas & Utilities", () => {
  const sampleSkillMarkdown = `---
name: code-review
description: Review pull requests
---

# Code Review Skill

The agent MUST verify architecture tests before approving any pull request.
The agent SHOULD check documentation freshness.
The agent MUST NOT approve changes that introduce circular dependencies.

## Tool Execution

Run the architecture verification command:
\`\`\`bash
npm run test:arch
\`\`\`

<!-- internal notes on reviewer guidelines -->
Reviewers should prioritize soundness over aesthetics.
`;

  const commitSha = "9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b";
  const repo = "https://github.com/mattpocock/skills.git";
  const filePath = "skills/code-review/SKILL.md";

  it("1. validates discovery units and manifests with normalized paths", () => {
    const validUnit = {
      unit_id: "disc:mattpocock-skills:skill:code-review",
      framework_slug: "mattpocock-skills",
      kind: "skill",
      name: "code-review",
      primary_path: filePath,
      associated_paths: ["skills/code-review/prompt.txt"],
      adapter_hint: "agent-skills",
      content_hashes: {
        [filePath]: sha256(sampleSkillMarkdown),
      },
      metadata: { author: "mattpocock" },
    };

    const parsedUnit = DiscoveredUnitSchema.parse(validUnit);
    expect(parsedUnit.unit_id).toBe("disc:mattpocock-skills:skill:code-review");
    expect(parsedUnit.kind).toBe("skill");

    const manifest = {
      framework_slug: "mattpocock-skills",
      commit_sha: commitSha,
      units: [parsedUnit],
      total_files_scanned: 142,
      unrecognized_files: [],
      discovered_at: new Date().toISOString(),
    };

    const parsedManifest = DiscoveryManifestSchema.parse(manifest);
    expect(parsedManifest.units).toHaveLength(1);
    expect(parsedManifest.total_files_scanned).toBe(142);

    // Rejects path traversal
    expect(() =>
      DiscoveredUnitSchema.parse({
        ...validUnit,
        primary_path: "../secret.txt",
      }),
    ).toThrow();
  });

  it("2. deterministically extracts source slices and hashes lines", () => {
    const slice = sliceSourceFile(sampleSkillMarkdown, filePath, 8, 8);
    expect(slice.file_path).toBe(filePath);
    expect(slice.line_start).toBe(8);
    expect(slice.line_end).toBe(8);
    expect(slice.raw_text).toBe("The agent MUST verify architecture tests before approving any pull request.");
    expect(slice.content_hash).toBe(sha256(slice.raw_text));
    expect(SourceSliceSchema.safeParse(slice).success).toBe(true);
  });

  it("3. verifies cryptographic provenance slice integrity and catches tampering", () => {
    const slice = sliceSourceFile(sampleSkillMarkdown, filePath, 8, 8);
    const sourceRef = {
      repository: repo,
      commit_sha: commitSha,
      file_path: filePath,
      line_range: { start: 8, end: 8 },
      content_hash: slice.content_hash,
    };

    // Valid check
    const validResult = verifySourceProvenanceSlice(sampleSkillMarkdown, sourceRef);
    expect(validResult.valid).toBe(true);
    expect(validResult.actualHash).toBe(slice.content_hash);

    // Tampered source content
    const tamperedContent = sampleSkillMarkdown.replace("MUST verify", "MAY skip");
    const tamperedResult = verifySourceProvenanceSlice(tamperedContent, sourceRef);
    expect(tamperedResult.valid).toBe(false);
    expect(tamperedResult.message).toContain("Cryptographic hash mismatch");

    // Out of bounds line range
    const outOfBoundsRef = {
      ...sourceRef,
      line_range: { start: 500, end: 505 },
    };
    const outOfBoundsResult = verifySourceProvenanceSlice(sampleSkillMarkdown, outOfBoundsRef);
    expect(outOfBoundsResult.valid).toBe(false);
    expect(outOfBoundsResult.message).toContain("out of bounds");
  });

  it("4. merges 1D line intervals and computes complement remainder intervals correctly", () => {
    const intervals = [
      { start: 5, end: 8 },
      { start: 2, end: 4 },
      { start: 7, end: 10 },
      { start: 15, end: 18 },
    ];

    const merged = mergeIntervals(intervals);
    expect(merged).toEqual([
      { start: 2, end: 10 }, // 2..4 merged with adjacent 5..8 and overlapping 7..10
      { start: 15, end: 18 },
    ]);

    const totalLines = 20;
    const complement = computeComplementIntervals(totalLines, merged);
    expect(complement).toEqual([
      { start: 1, end: 1 },
      { start: 11, end: 14 },
      { start: 19, end: 20 },
    ]);
  });

  it("5. validates lossless remainder accounting and conservation law", () => {
    const mappedIntervals = [
      { start: 7, end: 9 },   // Normative statements
      { start: 14, end: 17 }, // Bash code block
    ];

    const result = calculateLosslessRemainderAndMetrics(
      sampleSkillMarkdown,
      filePath,
      mappedIntervals,
      repo,
      commitSha,
    );

    expect(result.coverageReport.conservation_verified).toBe(true);
    expect(result.coverageReport.mapped_lines_count + result.coverageReport.remainder_lines_count).toBe(
      result.coverageReport.total_lines,
    );
    expect(result.remainderSlices.length).toBeGreaterThan(0);
    expect(result.metrics.unnormalized_remainder_ratio).toBeGreaterThan(0);
    expect(result.metrics.unnormalized_remainder_ratio).toBeLessThan(1);
    expect(result.metrics.normative_coverage_ratio).toBeGreaterThan(0);

    const remainderContainer = {
      slices: result.remainderSlices,
      metrics: result.metrics,
    };
    expect(LosslessRemainderContainerSchema.safeParse(remainderContainer).success).toBe(true);
  });

  it("6. parses markdown AST with frontmatter, headings, code blocks, and normative keywords", () => {
    const ast = parseMarkdownAST(sampleSkillMarkdown, filePath);
    expect(ast.file_path).toBe(filePath);
    expect(ast.total_lines).toBe(sampleSkillMarkdown.split("\n").length);

    const fmNodes = ast.nodes.filter((n) => n.node_type === "frontmatter");
    expect(fmNodes).toHaveLength(1);

    const headNodes = ast.nodes.filter((n) => n.node_type === "heading");
    expect(headNodes).toHaveLength(2);

    const codeNodes = ast.nodes.filter((n) => n.node_type === "code_block");
    expect(codeNodes).toHaveLength(1);
    expect(codeNodes[0].code_language).toBe("bash");

    const normNodes = ast.nodes.filter((n) => n.node_type === "normative_statement");
    expect(normNodes).toHaveLength(3);
    expect(normNodes[0].normative?.keyword).toBe("MUST");
    expect(normNodes[0].normative?.modality).toBe("mandatory");
    expect(normNodes[1].normative?.keyword).toBe("SHOULD");
    expect(normNodes[1].normative?.modality).toBe("advisory");
    expect(normNodes[2].normative?.keyword).toBe("MUST NOT");
    expect(normNodes[2].normative?.modality).toBe("prohibitive");
  });

  it("7. validates structured LLM extraction outputs with candidate alternatives and confidence", () => {
    const llmDecomposition = {
      primary_dimension: "Traits" as const,
      primary_confidence: 0.88,
      primary_name: "ThoroughReviewerPersona",
      normative_strength: "advisory" as const,
      attributes: {
        tone: "methodical",
        verbosity: "detailed",
      },
      alternatives: [
        {
          dimension: "Policies" as const,
          confidence: 0.45,
          name: "ReviewPolicyGuardrail",
          attributes: { enforcement: "advisory" },
          rationale: "Could be classified as a guideline policy instead of persona trait",
        },
      ],
      inferred_relationships: [
        {
          kind: "constrains" as const,
          target_name_or_id: "cmp:mattpocock-skills:code-review:Operations:op-verify-arch",
          confidence: 0.82,
          rationale: "Persona mandates thorough verification before approval",
        },
      ],
      rationale: "Text explicitly commands agent posture and review methodology",
    };

    const parsed = LLMSemanticDecompositionSchema.parse(llmDecomposition);
    expect(parsed.primary_dimension).toBe("Traits");
    expect(parsed.alternatives).toHaveLength(1);
    expect(parsed.inferred_relationships).toHaveLength(1);

    const llmResult = {
      request_id: "req-12345",
      unit_id: "disc:mattpocock-skills:skill:code-review",
      decompositions: [parsed],
      model_name: "gemini-2.5-pro",
      duration_ms: 1240,
      prompt_tokens: 450,
      completion_tokens: 180,
      extracted_at: new Date().toISOString(),
    };

    expect(LLMExtractionResultSchema.safeParse(llmResult).success).toBe(true);
  });

  it("8. executes end-to-end extraction and generates valid Canonical IR Document", () => {
    // 1. AST Parsing
    const ast = parseMarkdownAST(sampleSkillMarkdown, filePath);

    // 2. Mock LLM result
    const llmResult = {
      request_id: "req-skill-traits",
      unit_id: "disc:mattpocock-skills:skill:code-review",
      decompositions: [
        {
          primary_dimension: "Traits" as const,
          primary_confidence: 0.91,
          primary_name: "CodeReviewerPersona",
          normative_strength: "mandatory" as const,
          attributes: {},
          alternatives: [
            {
              dimension: "Policies" as const,
              confidence: 0.65,
              name: "ReviewerPolicy",
              attributes: {},
              rationale: "Alternative policy classification",
            },
          ],
          inferred_relationships: [],
          rationale: "Persona guidelines from preamble",
        },
      ],
      model_name: "gemini-2.5-pro",
      duration_ms: 850,
      extracted_at: new Date().toISOString(),
    };

    // 3. Map to Canonical Components
    const { components, relationships, claims, mappedIntervals } = mapToCanonicalComponents(
      ast,
      "mattpocock-skills",
      "code-review",
      repo,
      commitSha,
      [llmResult],
    );

    expect(components.length).toBeGreaterThanOrEqual(4); // 3 normative + 1 operation + 1 trait
    expect(relationships.length).toBeGreaterThanOrEqual(1); // Contracts constrains Operations
    expect(claims.length).toBe(1); // 1 claim with candidate alternatives

    // 4. Calculate Remainder
    const { remainderSlices, metrics } = calculateLosslessRemainderAndMetrics(
      sampleSkillMarkdown,
      filePath,
      mappedIntervals,
      repo,
      commitSha,
    );

    // 5. Build Canonical IR Document
    const canonicalIRDoc = {
      metamodel_version: METAMODEL_VERSION,
      basis_version: BASIS_VERSION,
      analyzer_version: ANALYZER_VERSION,
      generated_at: new Date().toISOString(),
      framework: {
        id: "fmk:mattpocock-skills",
        name: "Matt Pocock Agent Skills",
        slug: "mattpocock-skills",
        description: "Standardized agent skills collection",
        repository_url: repo,
        default_adapter: "agent-skills",
        created_at: new Date().toISOString(),
      },
      framework_version: {
        id: `fmk-ver:mattpocock-skills:${commitSha}`,
        framework_id: "fmk:mattpocock-skills",
        commit_sha: commitSha,
        version_tag: "v1.0.0",
        basis_version: BASIS_VERSION,
        analyzer_version: ANALYZER_VERSION,
        snapshot_hash: sha256(sampleSkillMarkdown),
        extracted_at: new Date().toISOString(),
        skills_count: 1,
        components_count: components.length,
        remainder_metrics: metrics,
      },
      skills: [
        {
          id: "skill:mattpocock-skills:code-review",
          framework_id: "fmk:mattpocock-skills",
          name: "Code Review Skill",
          slug: "code-review",
          description: "Skill for reviewing pull requests",
        },
      ],
      skill_versions: [
        {
          id: `skill-ver:mattpocock-skills:code-review:${commitSha}`,
          skill_id: "skill:mattpocock-skills:code-review",
          framework_version_id: `fmk-ver:mattpocock-skills:${commitSha}`,
          provenance: components[0].provenance,
          component_ids: components.map((c) => c.id),
          workflow_ids: [],
          artifact_ids: [],
          remainder: {
            slices: remainderSlices,
            metrics,
          },
        },
      ],
      component_definitions: components,
      component_instances: [],
      relationships,
      artifact_definitions: [],
      workflow_definitions: [],
      extraction_claims: claims,
      reconstructions: [],
      evaluations: [],
      remainder: {
        slices: remainderSlices,
        metrics,
      },
    };

    const validationResult = CanonicalIRDocumentSchema.safeParse(canonicalIRDoc);
    if (!validationResult.success) {
      console.error(JSON.stringify(validationResult.error.format(), null, 2));
    }
    expect(validationResult.success).toBe(true);
  });
});
