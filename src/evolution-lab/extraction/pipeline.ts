import { createHash } from "node:crypto";
import { z } from "zod";
import {
  ANALYZER_VERSION,
  BASIS_VERSION,
  ComponentDefinitionSchema,
  RELATIONSHIP_CONTRACTS,
  RelationshipSchema,
  SourceReferenceSchema,
  type BasisDimension,
  type ComponentDefinition,
  type Relationship,
  type SourceReference,
} from "../metamodel/schema.js";

export const SourceSliceSchema = z.object({
  file_path: z.string().min(1),
  line_start: z.number().int().min(1),
  line_end: z.number().int().min(1),
  byte_start: z.number().int().min(0),
  byte_end: z.number().int().min(0),
  raw_text: z.string(),
  content_hash: z.string().regex(/^[a-f0-9]{64}$/),
}).refine((slice) => slice.line_end >= slice.line_start && slice.byte_end >= slice.byte_start);
export type SourceSlice = z.infer<typeof SourceSliceSchema>;

export const NORMATIVE_MODALITIES = ["mandatory", "advisory", "optional", "prohibitive"] as const;
export const NormativeModalitySchema = z.enum(NORMATIVE_MODALITIES);
export const AST_NODE_TYPES = ["frontmatter", "heading", "code_block", "normative_statement", "prose_paragraph", "link", "directive"] as const;
export const ParsedASTNodeSchema = z.object({
  node_id: z.string().min(1),
  node_type: z.enum(AST_NODE_TYPES),
  slice: SourceSliceSchema,
  heading_level: z.number().int().min(1).max(6).optional(),
  code_language: z.string().optional(),
  parsed_payload: z.record(z.string(), z.unknown()).default({}),
  normative: z.object({ keyword: z.string().min(1), modality: NormativeModalitySchema, statement_text: z.string().min(1), slice: SourceSliceSchema }).optional(),
});
export type ParsedASTNode = z.infer<typeof ParsedASTNodeSchema>;
export const ParsedDocumentASTSchema = z.object({
  file_path: z.string().min(1),
  content_hash: z.string().regex(/^[a-f0-9]{64}$/),
  total_lines: z.number().int().min(0),
  total_bytes: z.number().int().min(0),
  nodes: z.array(ParsedASTNodeSchema),
});
export type ParsedDocumentAST = z.infer<typeof ParsedDocumentASTSchema>;

export const LineIntervalSchema = z.object({ start: z.number().int().min(1), end: z.number().int().min(1) }).refine((range) => range.end >= range.start);
export type LineInterval = z.infer<typeof LineIntervalSchema>;
export const LineCoverageReportSchema = z.object({
  file_path: z.string().min(1),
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

export function sha256(content: string | Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

/** Returns a one-indexed inclusive source slice and hashes its LF-joined line text. */
export function sliceSourceFile(content: string, filePath: string, startLine: number, endLine: number): SourceSlice {
  const lines = content.split("\n");
  if (!Number.isInteger(startLine) || !Number.isInteger(endLine) || startLine < 1 || endLine < startLine || endLine > lines.length) {
    throw new Error(`Invalid line range [${startLine}, ${endLine}] for ${lines.length}-line source file`);
  }
  let byteOffset = 0;
  let byteStart = 0;
  let byteEnd = 0;
  for (let lineNumber = 1; lineNumber <= lines.length; lineNumber += 1) {
    const lineBytes = Buffer.byteLength(lines[lineNumber - 1]!, "utf8") + (lineNumber < lines.length ? 1 : 0);
    if (lineNumber === startLine) byteStart = byteOffset;
    if (lineNumber === endLine) byteEnd = byteOffset + lineBytes;
    byteOffset += lineBytes;
  }
  const rawText = lines.slice(startLine - 1, endLine).join("\n");
  return SourceSliceSchema.parse({ file_path: filePath, line_start: startLine, line_end: endLine, byte_start: byteStart, byte_end: byteEnd, raw_text: rawText, content_hash: sha256(rawText) });
}

export function verifySourceProvenanceSlice(
  fileContent: string,
  sourceRef: Pick<SourceReference, "line_range" | "content_hash">,
): { valid: boolean; actualHash?: string; message?: string } {
  const lines = fileContent.split("\n");
  const { start, end } = sourceRef.line_range;
  if (start < 1 || end < start || end > lines.length) return { valid: false, message: `Line range [${start}, ${end}] out of bounds for file with ${lines.length} lines` };
  const actualHash = sha256(lines.slice(start - 1, end).join("\n"));
  if (actualHash === sourceRef.content_hash) return { valid: true, actualHash };
  return { valid: false, actualHash, message: `Cryptographic hash mismatch: expected ${sourceRef.content_hash}, computed ${actualHash}` };
}

export function mergeIntervals(intervals: readonly LineInterval[]): LineInterval[] {
  const sorted = intervals.map((range) => LineIntervalSchema.parse(range)).sort((left, right) => left.start - right.start || left.end - right.end);
  const merged: LineInterval[] = [];
  for (const interval of sorted) {
    const previous = merged.at(-1);
    if (previous && interval.start <= previous.end + 1) previous.end = Math.max(previous.end, interval.end);
    else merged.push({ ...interval });
  }
  return merged;
}

export function computeComplementIntervals(totalLines: number, covered: readonly LineInterval[]): LineInterval[] {
  if (!Number.isInteger(totalLines) || totalLines < 0) throw new Error("totalLines must be a non-negative integer");
  const intervals = mergeIntervals(covered);
  if (intervals.some((interval) => interval.end > totalLines)) throw new Error(`Mapped interval exceeds the ${totalLines}-line source file`);
  const complement: LineInterval[] = [];
  let cursor = 1;
  for (const interval of intervals) {
    if (interval.start > cursor) complement.push({ start: cursor, end: interval.start - 1 });
    cursor = interval.end + 1;
  }
  if (cursor <= totalLines) complement.push({ start: cursor, end: totalLines });
  return complement;
}

export function calculateLosslessRemainderAndMetrics(
  fileContent: string,
  filePath: string,
  mappedIntervals: readonly LineInterval[],
  repository: string,
  commitSha: string,
): { remainderSlices: Array<{ id: string; source_reference: SourceReference; raw_content: string; context_category: "frontmatter_unmapped" | "markdown_section_unmapped" | "inline_comment" | "code_comment" | "directive_unmapped" | "trailing_content" | "other" | "prose_unclassified"; reason: string }>; metrics: { total_source_bytes: number; normalized_bytes: number; unnormalized_bytes: number; unnormalized_remainder_ratio: number; normative_coverage_ratio: number }; coverageReport: LineCoverageReport } {
  const lines = fileContent.split("\n");
  const totalLines = lines.length;
  const totalBytes = Buffer.byteLength(fileContent, "utf8");
  const mapped = mergeIntervals(mappedIntervals);
  if (mapped.some((range) => range.end > totalLines)) throw new Error("Mapped interval exceeds source line count");
  const remainder = computeComplementIntervals(totalLines, mapped);
  const byteCount = (range: LineInterval): number => {
    let bytes = 0;
    for (let line = range.start; line <= range.end; line += 1) bytes += Buffer.byteLength(lines[line - 1]!, "utf8") + (line < totalLines ? 1 : 0);
    return bytes;
  };
  const normalizedBytes = mapped.reduce((sum, range) => sum + byteCount(range), 0);
  const unnormalizedBytes = remainder.reduce((sum, range) => sum + byteCount(range), 0);
  const remainderSlices = remainder.map((range) => {
    const slice = sliceSourceFile(fileContent, filePath, range.start, range.end);
    const sourceReference = SourceReferenceSchema.parse({
      repository,
      commit_sha: commitSha,
      file_path: filePath,
      line_range: { start: range.start, end: range.end },
      content_hash: slice.content_hash,
      extraction_method: "deterministic-ast",
      analyzer_version: ANALYZER_VERSION,
      basis_version: BASIS_VERSION,
      confidence: 1,
      rationale: `Preserved unmapped source interval ${range.start}-${range.end}`,
    });
    const category = classifyRemainder(slice.raw_text);
    return { id: `rem:${sha256(`${filePath}:${range.start}:${range.end}:${slice.content_hash}`).slice(0, 16)}`, source_reference: sourceReference, raw_content: slice.raw_text, context_category: category, reason: `Unmapped lines ${range.start}-${range.end} retained for lossless reconstruction` };
  });
  const conservationVerified = normalizedBytes + unnormalizedBytes === totalBytes;
  if (!conservationVerified) throw new Error(`Byte conservation failed for '${filePath}': ${normalizedBytes} normalized + ${unnormalizedBytes} remainder != ${totalBytes} total`);
  const metrics = {
    total_source_bytes: totalBytes,
    normalized_bytes: normalizedBytes,
    unnormalized_bytes: unnormalizedBytes,
    unnormalized_remainder_ratio: totalBytes === 0 ? 0 : unnormalizedBytes / totalBytes,
    normative_coverage_ratio: totalBytes === 0 ? 1 : normalizedBytes / totalBytes,
  };
  const mappedLines = mapped.reduce((sum, range) => sum + range.end - range.start + 1, 0);
  const remainderLines = remainder.reduce((sum, range) => sum + range.end - range.start + 1, 0);
  const coverageReport = LineCoverageReportSchema.parse({
    file_path: filePath, total_lines: totalLines, total_bytes: totalBytes, mapped_intervals: mapped, remainder_intervals: remainder,
    mapped_lines_count: mappedLines, remainder_lines_count: remainderLines, mapped_bytes: normalizedBytes, remainder_bytes: unnormalizedBytes,
    unnormalized_remainder_ratio: metrics.unnormalized_remainder_ratio, normative_coverage_ratio: metrics.normative_coverage_ratio, conservation_verified: conservationVerified,
  });
  return { remainderSlices, metrics, coverageReport };
}

export function parseMarkdownAST(fileContent: string, filePath: string): ParsedDocumentAST {
  const lines = fileContent.split("\n");
  const nodes: ParsedASTNode[] = [];
  let line = 1;
  while (line <= lines.length) {
    const text = lines[line - 1]!;
    const trimmed = text.trim();
    if (!trimmed) { line += 1; continue; }
    if (line === 1 && trimmed === "---") {
      let end = line + 1;
      while (end <= lines.length && lines[end - 1]!.trim() !== "---") end += 1;
      if (end <= lines.length) {
        const slice = sliceSourceFile(fileContent, filePath, line, end);
        nodes.push({ node_id: `ast:fm:${slice.content_hash.slice(0, 12)}`, node_type: "frontmatter", slice, parsed_payload: parseFrontmatter(lines.slice(line, end - 1)) });
        line = end + 1;
        continue;
      }
    }
    const fence = /^\s*(`{3,}|~{3,})(.*)$/.exec(text);
    if (fence) {
      const marker = fence[1]!;
      const language = fence[2]!.trim().split(/\s+/, 1)[0] ?? "text";
      let end = line + 1;
      const code: string[] = [];
      while (end <= lines.length && !new RegExp(`^\\s*${marker[0]}{${marker.length},}\\s*$`).test(lines[end - 1]!)) {
        code.push(lines[end - 1]!);
        end += 1;
      }
      const closed = end <= lines.length;
      const slice = sliceSourceFile(fileContent, filePath, line, closed ? end : lines.length);
      nodes.push({ node_id: `ast:code:${slice.content_hash.slice(0, 12)}`, node_type: "code_block", slice, code_language: language || "text", parsed_payload: { code: code.join("\n") } });
      line = closed ? end + 1 : lines.length + 1;
      continue;
    }
    const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(trimmed);
    if (heading) {
      const slice = sliceSourceFile(fileContent, filePath, line, line);
      nodes.push({ node_id: `ast:head:${slice.content_hash.slice(0, 12)}`, node_type: "heading", slice, heading_level: heading[1]!.length, parsed_payload: { title: heading[2]! } });
      line += 1;
      continue;
    }
    if (trimmed.startsWith("<!--")) {
      const slice = sliceSourceFile(fileContent, filePath, line, line);
      nodes.push({ node_id: `ast:dir:${slice.content_hash.slice(0, 12)}`, node_type: "directive", slice, parsed_payload: { text } });
      line += 1;
      continue;
    }
    const normative = classifyNormativeStatement(text);
    if (normative) {
      const slice = sliceSourceFile(fileContent, filePath, line, line);
      nodes.push({ node_id: `ast:norm:${slice.content_hash.slice(0, 12)}`, node_type: "normative_statement", slice, parsed_payload: {}, normative: { ...normative, slice } });
      line += 1;
      continue;
    }
    const markdownLink = /\[([^\]]+)\]\(([^)]+)\)/.exec(text);
    const slice = sliceSourceFile(fileContent, filePath, line, line);
    if (markdownLink) nodes.push({ node_id: `ast:link:${slice.content_hash.slice(0, 12)}`, node_type: "link", slice, parsed_payload: { label: markdownLink[1], target: markdownLink[2] } });
    else nodes.push({ node_id: `ast:prose:${slice.content_hash.slice(0, 12)}`, node_type: "prose_paragraph", slice, parsed_payload: { text } });
    line += 1;
  }
  return ParsedDocumentASTSchema.parse({ file_path: filePath, content_hash: sha256(fileContent), total_lines: lines.length, total_bytes: Buffer.byteLength(fileContent, "utf8"), nodes });
}

function classifyNormativeStatement(text: string): { keyword: string; modality: "mandatory" | "advisory" | "optional" | "prohibitive"; statement_text: string } | undefined {
  const match = /\b(MUST\s+NOT|SHALL\s+NOT|MUST|REQUIRED|SHALL|SHOULD|RECOMMENDED|MAY|OPTIONAL|NEVER|FORBIDDEN)\b/i.exec(text);
  if (!match) return undefined;
  const keyword = match[1]!.replace(/\s+/g, " ").toUpperCase();
  const modality = ["MUST NOT", "SHALL NOT", "NEVER", "FORBIDDEN"].includes(keyword) ? "prohibitive"
    : ["SHOULD", "RECOMMENDED"].includes(keyword) ? "advisory"
      : ["MAY", "OPTIONAL"].includes(keyword) ? "optional" : "mandatory";
  return { keyword, modality, statement_text: text.trim() };
}

function parseFrontmatter(lines: readonly string[]): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const line of lines) {
    const field = /^([A-Za-z0-9_-]+):\s*(.*?)\s*$/.exec(line);
    if (field) payload[field[1]!] = field[2]!.replace(/^['"]|['"]$/g, "");
  }
  return payload;
}

function classifyRemainder(content: string): "frontmatter_unmapped" | "markdown_section_unmapped" | "inline_comment" | "code_comment" | "directive_unmapped" | "trailing_content" | "other" | "prose_unclassified" {
  const trimmed = content.trim();
  if (!trimmed) return "trailing_content";
  if (trimmed.startsWith("<!--")) return "inline_comment";
  if (trimmed.startsWith("//") || trimmed.startsWith("# ")) return "code_comment";
  if (trimmed.startsWith("---")) return "frontmatter_unmapped";
  if (trimmed.startsWith("#")) return "markdown_section_unmapped";
  return "prose_unclassified";
}

export interface MapToCanonicalComponentsResult { components: ComponentDefinition[]; relationships: Relationship[]; claims: []; mappedIntervals: LineInterval[] }

/** Converts deterministic AST signals into basis-typed components and permitted relationships. */
export function mapToCanonicalComponents(
  ast: ParsedDocumentAST,
  frameworkSlug: string,
  skillSlug: string,
  repository: string,
  commitSha: string,
): MapToCanonicalComponentsResult {
  const components: ComponentDefinition[] = [];
  const mappedIntervals: LineInterval[] = [];
  for (const node of ast.nodes) {
    let dimension: BasisDimension | undefined;
    let statement = "";
    let confidence = 0.98;
    if (node.node_type === "normative_statement" && node.normative) {
      dimension = node.normative.modality === "prohibitive" ? "Policies" : "Contracts";
      statement = node.normative.statement_text;
    } else if (node.node_type === "code_block" && ["bash", "sh", "shell", "python", "ts", "typescript", "js", "javascript", "mjs"].includes((node.code_language ?? "").toLowerCase())) {
      dimension = "Operations";
      statement = `Execute the ${node.code_language} code block.`;
      confidence = 0.95;
    }
    if (!dimension) continue;
    const sourceReference = makeSourceReference(node.slice, repository, commitSha, confidence, `Deterministic AST extraction as ${dimension}`);
    const stableSuffix = sha256(`${node.slice.file_path}:${node.slice.line_start}:${node.slice.content_hash}`).slice(0, 12);
    const slug = `${dimension.toLowerCase()}-${stableSuffix}`;
    const attributes = attributesFor(dimension, statement, node);
    const component = ComponentDefinitionSchema.parse({
      id: `cmp:${normalizeIdPart(frameworkSlug)}:${normalizeIdPart(skillSlug)}:${dimension}:${slug}`,
      dimension, name: slug, description: node.slice.raw_text.trim(), normative_statement: statement, attributes, provenance: sourceReference,
    });
    components.push(component);
    mappedIntervals.push({ start: node.slice.line_start, end: node.slice.line_end });
  }

  const relationships: Relationship[] = [];
  for (const source of components.filter((component) => component.dimension === "Contracts" || component.dimension === "Policies")) {
    for (const target of components.filter((component) => component.dimension === "Operations" || component.dimension === "Workflows")) {
      const kind = "constrains" as const;
      if (!RELATIONSHIP_CONTRACTS[kind].valid_sources.includes(source.dimension) || !RELATIONSHIP_CONTRACTS[kind].valid_targets.includes(target.dimension)) continue;
      relationships.push(RelationshipSchema.parse({
        id: `rel:${source.id.toLowerCase()}:${kind}:${target.id.toLowerCase()}`,
        kind,
        source_id: source.id,
        target_id: target.id,
        provenance: source.provenance,
      }));
    }
  }
  return { components, relationships, claims: [], mappedIntervals: mergeIntervals(mappedIntervals) };
}

function makeSourceReference(slice: SourceSlice, repository: string, commitSha: string, confidence: number, rationale: string): SourceReference {
  return SourceReferenceSchema.parse({
    repository, commit_sha: commitSha, file_path: slice.file_path, line_range: { start: slice.line_start, end: slice.line_end }, content_hash: slice.content_hash,
    extraction_method: "deterministic-ast", analyzer_version: ANALYZER_VERSION, basis_version: BASIS_VERSION, confidence, rationale,
  });
}

function attributesFor(dimension: BasisDimension, statement: string, node: ParsedASTNode): Record<string, unknown> {
  switch (dimension) {
    case "Contracts": return { preconditions: [statement], postconditions: [], invariants: [], required_capabilities: [] };
    case "Operations": return { execution_type: node.code_language ?? "command", command_template: String(node.parsed_payload.code ?? ""), side_effects: ["process_execution"], retry_policy: "none" };
    case "Workflows": return { workflow_type: "sequential", phases: [statement], terminal_conditions: [], transition_edges: [] };
    case "Traits": return { persona_role: undefined, cognitive_tone: undefined, verbosity_level: undefined, heuristics: [statement] };
    case "Policies": return { guardrail_type: "prohibition", enforcement_level: "strict", rules: [statement] };
    case "Artifacts": return { artifact_type: "document", schema_format: "text", persistence_scope: "workspace" };
    case "State": return { state_scope: "session", retention_policy: "unspecified", storage_backend: "source_metadata", keys: [] };
    case "Adapters": return { target_platform: "unspecified", protocol: "unspecified", connection_config: {}, shim_path: undefined };
    case "Verification": return { oracle_type: "assertion", pass_criteria: [statement], assertion_rules: [statement], verdict_mapping: {} };
  }
}

function normalizeIdPart(value: string): string {
  const normalized = value.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!normalized) throw new Error("Entity identifier part cannot be empty");
  return normalized;
}
