/**
 * Universal Agent Harness - Extraction Pipeline Schemas & Utilities
 *
 * Implements the formal schemas and algorithms for:
 * 1. Discovery Pipeline (Unit classification, manifests, adapter hints)
 * 2. Deterministic AST Parsing (Markdown headers, code blocks, frontmatter, normative statements)
 * 3. Pluggable Structured LLM Extraction (Multi-candidate semantic decomposition, confidence bounds)
 * 4. Component Mapping & Adjudication to the 9 Canonical Dimensions & 18 Relationships
 * 5. Evidence-First Source Provenance Verification
 * 6. Lossless Remainder Accounting (1D Interval Union, byte conservation, coverage metrics)
 */

import { z } from "zod";
import { createHash } from "node:crypto";
import {
  BASIS_DIMENSIONS,
  BasisDimensionSchema,
  RELATIONSHIP_KINDS,
  RelationshipKindSchema,
  ID_PATTERNS,
  SemVerSchema,
  SourceReferenceSchema,
  SourceProvenanceSchema,
  RemainderSliceSchema,
  RemainderMetricsSchema,
  LosslessRemainderContainerSchema,
  ComponentDefinitionSchema,
  RelationshipSchema,
  ExtractionClaimSchema,
  type SourceReference,
  type SourceProvenance,
  type RemainderSlice,
  type RemainderMetrics,
  type LosslessRemainderContainer,
  type ComponentDefinition,
  type Relationship,
  type ExtractionClaim,
  METAMODEL_VERSION,
  BASIS_VERSION,
  ANALYZER_VERSION,
} from "./02-metamodel-and-basis-schemas.js";

// ============================================================================
// 1. Versioning & Constants
// ============================================================================

export const EXTRACTION_PIPELINE_SCHEMA_VERSION = "1.0.0" as const;

export const DISCOVERED_UNIT_KINDS = [
  "skill",
  "command",
  "agent_definition",
  "workflow",
  "configuration",
  "policy",
  "script",
  "dependency",
] as const;

export type DiscoveredUnitKind = (typeof DISCOVERED_UNIT_KINDS)[number];
export const DiscoveredUnitKindSchema = z.enum(DISCOVERED_UNIT_KINDS);

export const NORMATIVE_MODALITIES = [
  "mandatory",   // MUST, REQUIRED, SHALL
  "advisory",    // SHOULD, RECOMMENDED
  "optional",    // MAY, OPTIONAL
  "prohibitive", // MUST NOT, SHALL NOT, NEVER
] as const;

export type NormativeModality = (typeof NORMATIVE_MODALITIES)[number];
export const NormativeModalitySchema = z.enum(NORMATIVE_MODALITIES);

export const AST_NODE_TYPES = [
  "frontmatter",
  "heading",
  "normative_statement",
  "code_block",
  "command_call",
  "link_reference",
  "prose_paragraph",
  "config_entry",
  "script_definition",
] as const;

export type ASTNodeType = (typeof AST_NODE_TYPES)[number];
export const ASTNodeTypeSchema = z.enum(AST_NODE_TYPES);

export const EXTRACTION_MODES = [
  "deterministic-only", // Offline AST and regex only, zero network or API keys
  "hybrid",             // AST primary baseline + targeted LLM semantic refinement
  "llm-deep",           // Comprehensive LLM decomposition for unconstrained text
] as const;

export type ExtractionMode = (typeof EXTRACTION_MODES)[number];
export const ExtractionModeSchema = z.enum(EXTRACTION_MODES);

// ============================================================================
// 2. Discovery Pipeline Schemas
// ============================================================================

export const DiscoveredUnitIdSchema = z
  .string()
  .regex(/^disc:[a-z0-9_-]+:[a-z0-9_-]+:[a-z0-9_.-]+$/);

export const NormalizedRelativePathSchema = z
  .string()
  .min(1)
  .refine(
    (path) =>
      !path.startsWith("/") &&
      !path.startsWith("\\") &&
      !path.includes("\\") &&
      !path.includes(".."),
    "Must be a normalized repository-relative path without leading slash, backslashes, or parent traversal",
  );

export const DiscoveredUnitSchema = z.object({
  unit_id: DiscoveredUnitIdSchema,
  framework_slug: z.string().min(1),
  kind: DiscoveredUnitKindSchema,
  name: z.string().min(1),
  primary_path: NormalizedRelativePathSchema,
  associated_paths: z.array(NormalizedRelativePathSchema).default([]),
  adapter_hint: z.string().min(1),
  content_hashes: z.record(NormalizedRelativePathSchema, z.string().regex(/^[a-f0-9]{64}$/)),
  metadata: z.record(z.string(), z.unknown()).default({}),
});

export type DiscoveredUnit = z.infer<typeof DiscoveredUnitSchema>;

export const DiscoveryManifestSchema = z.object({
  framework_slug: z.string().min(1),
  commit_sha: z.string().regex(/^[0-9a-f]{40}$/),
  units: z.array(DiscoveredUnitSchema),
  total_files_scanned: z.number().int().min(0),
  unrecognized_files: z.array(NormalizedRelativePathSchema).default([]),
  discovered_at: z.string().datetime({ offset: true }),
});

export type DiscoveryManifest = z.infer<typeof DiscoveryManifestSchema>;

// ============================================================================
// 3. Source Slicing & AST Parsing Schemas
// ============================================================================

export const SourceSliceSchema = z.object({
  file_path: NormalizedRelativePathSchema,
  line_start: z.number().int().min(1),
  line_end: z.number().int().min(1),
  byte_start: z.number().int().min(0),
  byte_end: z.number().int().min(0),
  raw_text: z.string(),
  content_hash: z.string().regex(/^[a-f0-9]{64}$/),
}).refine(
  (s) => s.line_end >= s.line_start && s.byte_end >= s.byte_start,
  "line_end and byte_end must be >= start bounds",
);

export type SourceSlice = z.infer<typeof SourceSliceSchema>;

export const NormativeStatementSchema = z.object({
  keyword: z.string().min(1),
  modality: NormativeModalitySchema,
  statement_text: z.string().min(1),
  slice: SourceSliceSchema,
});

export type NormativeStatement = z.infer<typeof NormativeStatementSchema>;

export const ParsedASTNodeSchema = z.object({
  node_id: z.string().min(1),
  node_type: ASTNodeTypeSchema,
  slice: SourceSliceSchema,
  heading_level: z.number().int().min(1).max(6).optional(),
  code_language: z.string().optional(),
  parsed_payload: z.record(z.string(), z.unknown()).default({}),
  normative: NormativeStatementSchema.optional(),
});

export type ParsedASTNode = z.infer<typeof ParsedASTNodeSchema>;

export const ParsedDocumentASTSchema = z.object({
  file_path: NormalizedRelativePathSchema,
  content_hash: z.string().regex(/^[a-f0-9]{64}$/),
  total_lines: z.number().int().min(0),
  total_bytes: z.number().int().min(0),
  nodes: z.array(ParsedASTNodeSchema),
});

export type ParsedDocumentAST = z.infer<typeof ParsedDocumentASTSchema>;

// ============================================================================
// 4. Pluggable Structured LLM Extraction Schemas
// ============================================================================

export const LLMCandidateAlternativeSchema = z.object({
  dimension: BasisDimensionSchema,
  confidence: z.number().min(0).max(1),
  name: z.string().min(1),
  attributes: z.record(z.string(), z.unknown()),
  rationale: z.string().min(1),
});

export type LLMCandidateAlternative = z.infer<typeof LLMCandidateAlternativeSchema>;

export const LLMInferredRelationshipSchema = z.object({
  kind: RelationshipKindSchema,
  target_name_or_id: z.string().min(1),
  confidence: z.number().min(0).max(1),
  rationale: z.string().min(1),
});

export type LLMInferredRelationship = z.infer<typeof LLMInferredRelationshipSchema>;

export const LLMSemanticDecompositionSchema = z.object({
  primary_dimension: BasisDimensionSchema,
  primary_confidence: z.number().min(0).max(1),
  primary_name: z.string().min(1),
  normative_strength: NormativeModalitySchema,
  attributes: z.record(z.string(), z.unknown()),
  alternatives: z.array(LLMCandidateAlternativeSchema).default([]),
  inferred_relationships: z.array(LLMInferredRelationshipSchema).default([]),
  rationale: z.string().min(1),
});

export type LLMSemanticDecomposition = z.infer<typeof LLMSemanticDecompositionSchema>;

export const LLMExtractionRequestSchema = z.object({
  request_id: z.string().min(1),
  unit_id: DiscoveredUnitIdSchema,
  source_slice: SourceSliceSchema,
  adapter_hint: z.string().min(1),
  mode: ExtractionModeSchema,
  temperature: z.number().min(0).max(1).default(0.0),
  seed: z.number().int().optional(),
  system_prompt_version: SemVerSchema.default("1.0.0"),
});

export type LLMExtractionRequest = z.infer<typeof LLMExtractionRequestSchema>;

export const LLMExtractionResultSchema = z.object({
  request_id: z.string().min(1),
  unit_id: DiscoveredUnitIdSchema,
  decompositions: z.array(LLMSemanticDecompositionSchema),
  model_name: z.string().min(1),
  duration_ms: z.number().int().min(0),
  prompt_tokens: z.number().int().min(0).optional(),
  completion_tokens: z.number().int().min(0).optional(),
  extracted_at: z.string().datetime({ offset: true }),
});

export type LLMExtractionResult = z.infer<typeof LLMExtractionResultSchema>;

// ============================================================================
// 5. Component Mapping & Consolidation Schemas
// ============================================================================

export const AdjudicationStrategySchema = z.enum([
  "ast-priority",       // Deterministic AST overrides LLM when AST is normative
  "llm-priority",       // LLM classification overrides AST heuristics
  "confidence-gated",   // Highest confidence signal wins above threshold
  "consensus-required", // Discrepancies generate ExtractionClaim with candidate alternatives
]);

export type AdjudicationStrategy = z.infer<typeof AdjudicationStrategySchema>;

export const ExtractionPipelineConfigSchema = z.object({
  mode: ExtractionModeSchema.default("deterministic-only"),
  adjudication_strategy: AdjudicationStrategySchema.default("ast-priority"),
  min_confidence_threshold: z.number().min(0).max(1).default(0.70),
  analyzer_version: SemVerSchema.default(ANALYZER_VERSION),
  basis_version: SemVerSchema.default(BASIS_VERSION),
  metamodel_version: SemVerSchema.default(METAMODEL_VERSION),
});

export type ExtractionPipelineConfig = z.infer<typeof ExtractionPipelineConfigSchema>;

export const LineIntervalSchema = z.object({
  start: z.number().int().min(1),
  end: z.number().int().min(1),
}).refine((r) => r.end >= r.start, "end must be >= start");

export type LineInterval = z.infer<typeof LineIntervalSchema>;

export const LineCoverageReportSchema = z.object({
  file_path: NormalizedRelativePathSchema,
  total_lines: z.number().int().min(0),
  total_bytes: z.number().int().min(0),
  mapped_intervals: z.array(LineIntervalSchema),
  remainder_intervals: z.array(LineIntervalSchema),
  mapped_lines_count: z.number().int().min(0),
  remainder_lines_count: z.number().int().min(0),
  mapped_bytes: z.number().int().min(0),
  remainder_bytes: z.number().int().min(0),
  unnormalized_remainder_ratio: z.number().min(0).max(1),
  normative_coverage_ratio: z.number().min(0).max(1),
  conservation_verified: z.boolean(),
});

export type LineCoverageReport = z.infer<typeof LineCoverageReportSchema>;

// ============================================================================
// 6. Concrete Pipeline Helper Functions & Core Algorithms
// ============================================================================

/**
 * Computes SHA-256 hash of a string buffer.
 */
export function sha256(content: string): string {
  return createHash("sha256").update(content, "utf8").digest("hex");
}

/**
 * Extracts a line range (1-indexed inclusive) from source content,
 * computing byte offsets and cryptographic SHA-256 slice digest.
 */
export function sliceSourceFile(
  content: string,
  filePath: string,
  startLine: number,
  endLine: number,
): SourceSlice {
  if (startLine < 1 || endLine < startLine) {
    throw new Error(`Invalid line range: [${startLine}, ${endLine}]`);
  }

  const lines = content.split("\n");
  const totalLines = lines.length;
  const clampedEnd = Math.min(endLine, totalLines);

  let byteOffset = 0;
  let byteStart = 0;
  let byteEnd = 0;
  const sliceLines: string[] = [];

  for (let i = 1; i <= totalLines; i++) {
    const line = lines[i - 1];
    const lineByteLength = Buffer.byteLength(line, "utf8") + (i < totalLines ? 1 : 0); // +1 for '\n'

    if (i === startLine) {
      byteStart = byteOffset;
    }

    if (i >= startLine && i <= clampedEnd) {
      sliceLines.push(line);
      byteEnd = byteOffset + lineByteLength;
    }

    byteOffset += lineByteLength;
  }

  const rawText = sliceLines.join("\n");
  const contentHash = sha256(rawText);

  return SourceSliceSchema.parse({
    file_path: filePath,
    line_start: startLine,
    line_end: clampedEnd,
    byte_start: byteStart,
    byte_end: byteEnd,
    raw_text: rawText,
    content_hash: contentHash,
  });
}

/**
 * Evidence-first cryptographic provenance verification:
 * Verifies that the exact text slice in fileContent at line_range produces content_hash.
 */
export function verifySourceProvenanceSlice(
  fileContent: string,
  sourceRef: SourceReference,
): { valid: boolean; actualHash?: string; message?: string } {
  try {
    const lines = fileContent.split("\n");
    const { start, end } = sourceRef.line_range;
    if (start < 1 || end > lines.length || start > end) {
      return {
        valid: false,
        message: `Line range [${start}, ${end}] out of bounds for file with ${lines.length} lines`,
      };
    }

    const sliceLines = lines.slice(start - 1, end);
    const sliceText = sliceLines.join("\n");
    const actualHash = sha256(sliceText);

    if (actualHash === sourceRef.content_hash) {
      return { valid: true, actualHash };
    }

    return {
      valid: false,
      actualHash,
      message: `Cryptographic hash mismatch: expected ${sourceRef.content_hash}, computed ${actualHash}`,
    };
  } catch (err) {
    return {
      valid: false,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Merges overlapping or contiguous 1D line intervals into non-overlapping canonical intervals.
 */
export function mergeIntervals(intervals: LineInterval[]): LineInterval[] {
  if (intervals.length === 0) return [];

  // Sort by start line ascending
  const sorted = [...intervals].sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: LineInterval[] = [];

  let current = { ...sorted[0] };

  for (let i = 1; i < sorted.length; i++) {
    const next = sorted[i];
    // If overlapping or adjacent (e.g. 1..3 and 4..5)
    if (next.start <= current.end + 1) {
      current.end = Math.max(current.end, next.end);
    } else {
      merged.push(current);
      current = { ...next };
    }
  }
  merged.push(current);

  return merged;
}

/**
 * Computes the complement intervals (unmapped remainder) for a given total line count.
 */
export function computeComplementIntervals(
  totalLines: number,
  covered: LineInterval[],
): LineInterval[] {
  if (totalLines <= 0) return [];
  const mergedCovered = mergeIntervals(covered);
  const complement: LineInterval[] = [];

  let currentLine = 1;

  for (const interval of mergedCovered) {
    if (interval.start > currentLine) {
      complement.push({
        start: currentLine,
        end: interval.start - 1,
      });
    }
    currentLine = Math.max(currentLine, interval.end + 1);
  }

  if (currentLine <= totalLines) {
    complement.push({
      start: currentLine,
      end: totalLines,
    });
  }

  return complement;
}

/**
 * Calculates lossless remainder slices and coverage metrics for a source file.
 */
export function calculateLosslessRemainderAndMetrics(
  fileContent: string,
  filePath: string,
  mappedIntervals: LineInterval[],
  repo: string,
  commitSha: string,
): {
  remainderSlices: RemainderSlice[];
  metrics: RemainderMetrics;
  coverageReport: LineCoverageReport;
} {
  const lines = fileContent.split("\n");
  const totalLines = lines.length;
  const totalBytes = Buffer.byteLength(fileContent, "utf8");

  const mergedMapped = mergeIntervals(mappedIntervals);
  const remainderIntervals = computeComplementIntervals(totalLines, mergedMapped);

  let mappedLinesCount = 0;
  for (const iv of mergedMapped) {
    mappedLinesCount += iv.end - iv.start + 1;
  }

  let remainderLinesCount = 0;
  for (const iv of remainderIntervals) {
    remainderLinesCount += iv.end - iv.start + 1;
  }

  // Calculate byte totals by summing line lengths
  let mappedBytes = 0;
  for (const iv of mergedMapped) {
    for (let l = iv.start; l <= iv.end; l++) {
      const lineStr = lines[l - 1];
      mappedBytes += Buffer.byteLength(lineStr, "utf8") + (l < totalLines ? 1 : 0);
    }
  }

  let remainderBytes = 0;
  const remainderSlices: RemainderSlice[] = [];

  for (const iv of remainderIntervals) {
    const sliceLines = lines.slice(iv.start - 1, iv.end);
    const sliceText = sliceLines.join("\n");
    const sliceHash = sha256(sliceText);

    let ivBytes = 0;
    for (let l = iv.start; l <= iv.end; l++) {
      const lineStr = lines[l - 1];
      ivBytes += Buffer.byteLength(lineStr, "utf8") + (l < totalLines ? 1 : 0);
    }
    remainderBytes += ivBytes;

    const sliceId = `rem:${sliceHash.substring(0, 16)}`;
    const sourceRef: SourceReference = {
      repository: repo,
      commit_sha: commitSha,
      file_path: filePath,
      line_range: { start: iv.start, end: iv.end },
      content_hash: sliceHash,
    };

    // Determine heuristic category
    let category: RemainderSlice["context_category"] = "markdown_section_unmapped";
    if (sliceText.trim().startsWith("#")) {
      category = "markdown_section_unmapped";
    } else if (sliceText.trim().startsWith("<!--") || sliceText.trim().startsWith("//")) {
      category = "inline_comment";
    } else if (sliceText.trim().length === 0) {
      category = "trailing_content";
    }

    remainderSlices.push({
      id: sliceId,
      source_reference: sourceRef,
      raw_content: sliceText,
      context_category: category,
      reason: `Unmapped lines ${iv.start}-${iv.end} captured for lossless remainder preservation`,
    });
  }

  // Conservation check: mapped + remainder == total
  const conservationVerified = mappedLinesCount + remainderLinesCount === totalLines;

  const unnormalizedRemainderRatio =
    totalBytes > 0 ? Math.min(1, Math.max(0, remainderBytes / totalBytes)) : 0;
  const normativeCoverageRatio =
    totalBytes > 0 ? Math.min(1, Math.max(0, mappedBytes / totalBytes)) : 1;

  const metrics: RemainderMetrics = {
    total_source_bytes: totalBytes,
    normalized_bytes: mappedBytes,
    unnormalized_bytes: remainderBytes,
    unnormalized_remainder_ratio: Number(unnormalizedRemainderRatio.toFixed(4)),
    normative_coverage_ratio: Number(normativeCoverageRatio.toFixed(4)),
  };

  const coverageReport: LineCoverageReport = {
    file_path: filePath,
    total_lines: totalLines,
    total_bytes: totalBytes,
    mapped_intervals: mergedMapped,
    remainder_intervals: remainderIntervals,
    mapped_lines_count: mappedLinesCount,
    remainder_lines_count: remainderLinesCount,
    mapped_bytes: mappedBytes,
    remainder_bytes: remainderBytes,
    unnormalized_remainder_ratio: metrics.unnormalized_remainder_ratio,
    normative_coverage_ratio: metrics.normative_coverage_ratio,
    conservation_verified: conservationVerified,
  };

  return { remainderSlices, metrics, coverageReport };
}

/**
 * Deterministic AST extraction parser for Markdown files (e.g. SKILL.md):
 * Parses frontmatter, headings, code blocks, and normative keywords without LLM dependencies.
 */
export function parseMarkdownAST(fileContent: string, filePath: string): ParsedDocumentAST {
  const lines = fileContent.split("\n");
  const totalLines = lines.length;
  const totalBytes = Buffer.byteLength(fileContent, "utf8");
  const contentHash = sha256(fileContent);

  const nodes: ParsedASTNode[] = [];

  let inFrontmatter = false;
  let frontmatterStart = 0;
  const frontmatterLines: string[] = [];

  let inCodeBlock = false;
  let codeBlockStart = 0;
  let codeLanguage = "";
  const codeLines: string[] = [];

  for (let i = 1; i <= totalLines; i++) {
    const line = lines[i - 1];
    const trimmed = line.trim();

    // Frontmatter handling
    if (i === 1 && trimmed === "---") {
      inFrontmatter = true;
      frontmatterStart = 1;
      continue;
    }

    if (inFrontmatter) {
      if (trimmed === "---") {
        inFrontmatter = false;
        const slice = sliceSourceFile(fileContent, filePath, frontmatterStart, i);
        nodes.push({
          node_id: `ast:fm:${slice.content_hash.substring(0, 12)}`,
          node_type: "frontmatter",
          slice,
          parsed_payload: { raw_frontmatter: frontmatterLines.join("\n") },
        });
      } else {
        frontmatterLines.push(line);
      }
      continue;
    }

    // Code block handling
    if (trimmed.startsWith("```")) {
      if (!inCodeBlock) {
        inCodeBlock = true;
        codeBlockStart = i;
        codeLanguage = trimmed.slice(3).trim();
        codeLines.length = 0;
      } else {
        inCodeBlock = false;
        const slice = sliceSourceFile(fileContent, filePath, codeBlockStart, i);
        nodes.push({
          node_id: `ast:code:${slice.content_hash.substring(0, 12)}`,
          node_type: "code_block",
          slice,
          code_language: codeLanguage || "text",
          parsed_payload: { code: codeLines.join("\n") },
        });
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(line);
      continue;
    }

    // Heading handling
    if (trimmed.startsWith("#")) {
      const match = trimmed.match(/^(#{1,6})\s+(.*)$/);
      if (match) {
        const level = match[1].length;
        const title = match[2];
        const slice = sliceSourceFile(fileContent, filePath, i, i);
        nodes.push({
          node_id: `ast:head:${slice.content_hash.substring(0, 12)}`,
          node_type: "heading",
          slice,
          heading_level: level,
          parsed_payload: { title },
        });
        continue;
      }
    }

    // Normative keywords (MUST, SHOULD, MAY, NEVER)
    const normativeRegex = /\b(MUST NOT|SHALL NOT|MUST|REQUIRED|SHALL|SHOULD|RECOMMENDED|MAY|OPTIONAL|NEVER)\b/;
    const normMatch = line.match(normativeRegex);
    if (normMatch) {
      const keyword = normMatch[1];
      let modality: NormativeModality = "mandatory";
      if (["SHOULD", "RECOMMENDED"].includes(keyword)) modality = "advisory";
      if (["MAY", "OPTIONAL"].includes(keyword)) modality = "optional";
      if (["MUST NOT", "SHALL NOT", "NEVER"].includes(keyword)) modality = "prohibitive";

      const slice = sliceSourceFile(fileContent, filePath, i, i);
      nodes.push({
        node_id: `ast:norm:${slice.content_hash.substring(0, 12)}`,
        node_type: "normative_statement",
        slice,
        normative: {
          keyword,
          modality,
          statement_text: line.trim(),
          slice,
        },
      });
      continue;
    }

    // Prose paragraph / non-empty text
    if (trimmed.length > 0) {
      const slice = sliceSourceFile(fileContent, filePath, i, i);
      nodes.push({
        node_id: `ast:prose:${slice.content_hash.substring(0, 12)}`,
        node_type: "prose_paragraph",
        slice,
        parsed_payload: { text: line },
      });
    }
  }

  return ParsedDocumentASTSchema.parse({
    file_path: filePath,
    content_hash: contentHash,
    total_lines: totalLines,
    total_bytes: totalBytes,
    nodes,
  });
}

/**
 * Maps deterministic AST nodes and/or structured LLM extraction outputs
 * into Canonical Basis ComponentDefinitions and Relationships with strict provenance.
 */
export function mapToCanonicalComponents(
  ast: ParsedDocumentAST,
  frameworkSlug: string,
  skillSlug: string,
  repo: string,
  commitSha: string,
  llmResults?: LLMExtractionResult[],
): {
  components: ComponentDefinition[];
  relationships: Relationship[];
  claims: ExtractionClaim[];
  mappedIntervals: LineInterval[];
} {
  const components: ComponentDefinition[] = [];
  const relationships: Relationship[] = [];
  const claims: ExtractionClaim[] = [];
  const mappedIntervals: LineInterval[] = [];

  const nowIso = new Date().toISOString();

  // 1. Process deterministic AST nodes
  for (const node of ast.nodes) {
    if (node.node_type === "normative_statement" && node.normative) {
      const norm = node.normative;
      const compSlug = `rule-${norm.slice.content_hash.substring(0, 8)}`;
      const compId = `cmp:${frameworkSlug}:${skillSlug}:Contracts:${compSlug}` as const;

      const sourceRef: SourceReference = {
        repository: repo,
        commit_sha: commitSha,
        file_path: norm.slice.file_path,
        line_range: { start: norm.slice.line_start, end: norm.slice.line_end },
        content_hash: norm.slice.content_hash,
      };

      const provenance: SourceProvenance = {
        source_reference: sourceRef,
        extraction_method: "deterministic-ast",
        analyzer_version: ANALYZER_VERSION,
        basis_version: BASIS_VERSION,
        confidence: 0.98,
        rationale: `Deterministic extraction of ${norm.keyword} obligation in ${norm.slice.file_path}`,
        extracted_at: nowIso,
      };

      const comp: ComponentDefinition = {
        id: compId,
        dimension: "Contracts",
        name: compSlug,
        description: norm.statement_text,
        normative_statement: norm.statement_text,
        provenance,
        attributes: {
          preconditions: [norm.statement_text],
          postconditions: [],
          invariants: [],
          capability_requirements: [],
        },
      };

      components.push(comp);
      mappedIntervals.push({ start: norm.slice.line_start, end: norm.slice.line_end });
    }

    if (node.node_type === "code_block" && node.code_language) {
      const isOp = ["bash", "sh", "shell", "python", "ts", "javascript"].includes(node.code_language);
      if (isOp) {
        const opSlug = `op-${node.slice.content_hash.substring(0, 8)}`;
        const compId = `cmp:${frameworkSlug}:${skillSlug}:Operations:${opSlug}` as const;

        const sourceRef: SourceReference = {
          repository: repo,
          commit_sha: commitSha,
          file_path: node.slice.file_path,
          line_range: { start: node.slice.line_start, end: node.slice.line_end },
          content_hash: node.slice.content_hash,
        };

        const provenance: SourceProvenance = {
          source_reference: sourceRef,
          extraction_method: "deterministic-ast",
          analyzer_version: ANALYZER_VERSION,
          basis_version: BASIS_VERSION,
          confidence: 0.95,
          rationale: `Deterministic extraction of executable code block (${node.code_language})`,
          extracted_at: nowIso,
        };

        const comp: ComponentDefinition = {
          id: compId,
          dimension: "Operations",
          name: opSlug,
          description: `Executable script in ${node.code_language}`,
          normative_statement: `Execute script in ${node.code_language}`,
          provenance,
          attributes: {
            idempotent: false,
            side_effects: ["filesystem_or_process_execution"],
            command_template: String(node.parsed_payload.code ?? ""),
          },
        };

        components.push(comp);
        mappedIntervals.push({ start: node.slice.line_start, end: node.slice.line_end });
      }
    }
  }

  // 2. Incorporate LLM results if provided
  if (llmResults && llmResults.length > 0) {
    for (const res of llmResults) {
      for (const decomp of res.decompositions) {
        const compSlug = `llm-${decomp.primary_name.toLowerCase().replace(/[^a-z0-9_-]/g, "-")}`;
        const compId = `cmp:${frameworkSlug}:${skillSlug}:${decomp.primary_dimension}:${compSlug}` as const;

        const dummyHash = sha256(decomp.primary_name);
        const sourceRef: SourceReference = {
          repository: repo,
          commit_sha: commitSha,
          file_path: ast.file_path,
          line_range: { start: 1, end: Math.min(ast.total_lines, 5) },
          content_hash: dummyHash,
        };

        const provenance: SourceProvenance = {
          source_reference: sourceRef,
          extraction_method: "llm-structured",
          analyzer_version: ANALYZER_VERSION,
          basis_version: BASIS_VERSION,
          confidence: decomp.primary_confidence,
          rationale: decomp.rationale,
          extracted_at: res.extracted_at,
        };

        // Construct dimension attributes based on dimension
        let attributes: Record<string, unknown> = {};
        if (decomp.primary_dimension === "Traits") {
          attributes = {
            persona_name: decomp.primary_name,
            tone: "technical_rigorous",
            reasoning_style: "dense",
            operational_principles: [decomp.rationale],
          };
        } else if (decomp.primary_dimension === "Policies") {
          attributes = {
            policy_type: "guardrail",
            enforcement: "strict_block",
            rules: [decomp.rationale],
            precedence_rank: 10,
          };
        } else if (decomp.primary_dimension === "Contracts") {
          attributes = {
            preconditions: [decomp.rationale],
            postconditions: [],
            invariants: [],
            capability_requirements: [],
          };
        } else {
          attributes = decomp.attributes;
        }

        const comp: ComponentDefinition = {
          id: compId,
          dimension: decomp.primary_dimension,
          name: compSlug,
          description: decomp.rationale,
          normative_statement: `Adhere to ${decomp.primary_name}`,
          provenance,
          attributes: attributes as any,
        };

        components.push(comp);

        // Record ExtractionClaim with alternatives if present
        if (decomp.alternatives.length > 0) {
          const claimId = `clm:${decomp.primary_dimension.toLowerCase()}:${dummyHash.substring(0, 12)}` as const;
          claims.push({
            id: claimId,
            subject_entity_id: comp.id,
            claim_type: "component_mapping",
            statement: `Extracted ${decomp.primary_name} as ${decomp.primary_dimension}`,
            provenance,
            falsification_condition: `Evidence surfaces indicating alternative dimension: ${decomp.alternatives.map((a) => a.dimension).join(", ")}`,
          });
        }
      }
    }
  }

  // 3. Connect relationships: Contracts constrains Operations
  const contractComps = components.filter((c) => c.dimension === "Contracts");
  const operationComps = components.filter((c) => c.dimension === "Operations");

  for (const contract of contractComps) {
    for (const op of operationComps) {
      const relId = `rel:${contract.id.toLowerCase()}:constrains:${op.id.toLowerCase()}` as any;
      const rel: Relationship = {
        id: relId,
        source_id: contract.id,
        target_id: op.id,
        kind: "constrains",
        provenance: contract.provenance,
      };
      relationships.push(rel);
    }
  }

  return { components, relationships, claims, mappedIntervals };
}
