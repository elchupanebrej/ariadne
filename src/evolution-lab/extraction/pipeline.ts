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

export interface MarkdownPosition {
  start: { line: number; column: number; offset: number };
  end: { line: number; column: number; offset: number };
}

/** Dependency-free MDAST-shaped subset; it does not claim full CommonMark or Remark parity. */
export interface MarkdownAstNode {
  type: string;
  position: MarkdownPosition;
  children?: MarkdownAstNode[];
  value?: string;
  depth?: number;
  lang?: string;
  meta?: string;
  ordered?: boolean;
  start?: number;
  url?: string;
  title?: string | null;
  spread?: boolean;
}

const MarkdownPositionSchema = z.object({
  start: z.object({ line: z.number().int().min(1), column: z.number().int().min(1), offset: z.number().int().min(0) }),
  end: z.object({ line: z.number().int().min(1), column: z.number().int().min(1), offset: z.number().int().min(0) }),
});
const MarkdownAstNodeSchema: z.ZodType<MarkdownAstNode> = z.lazy(() => z.object({
  type: z.string().min(1),
  position: MarkdownPositionSchema,
  children: z.array(MarkdownAstNodeSchema).optional(),
  value: z.string().optional(),
  depth: z.number().int().min(1).max(6).optional(),
  lang: z.string().optional(),
  meta: z.string().optional(),
  ordered: z.boolean().optional(),
  start: z.number().int().optional(),
  url: z.string().optional(),
  title: z.string().nullable().optional(),
  spread: z.boolean().optional(),
}));

export const ParsedDocumentASTSchema = z.object({
  file_path: z.string().min(1),
  content_hash: z.string().regex(/^[a-f0-9]{64}$/),
  total_lines: z.number().int().min(0),
  total_bytes: z.number().int().min(0),
  nodes: z.array(ParsedASTNodeSchema),
  mdast: MarkdownAstNodeSchema,
});
export type ParsedDocumentAST = z.infer<typeof ParsedDocumentASTSchema>;

export interface BashSyntaxToken {
  kind: "word" | "assignment" | "keyword" | "quoted" | "variable" | "operator" | "redirect" | "comment" | "substitution";
  value: string;
  start_offset: number;
  end_offset: number;
}

export interface BashSyntaxRedirect {
  operator: string;
  target: string;
  start_offset: number;
  end_offset: number;
}

export interface BashSyntaxSimpleCommand {
  node_type: "simple_command";
  words: string[];
  redirects: BashSyntaxRedirect[];
  start_offset: number;
  end_offset: number;
}

export interface BashSyntaxBranch {
  condition_tokens: string[];
  children: BashSyntaxNode[];
}

export interface BashSyntaxCompoundCommand {
  node_type: "compound_command";
  construct: "if" | "for" | "select" | "while" | "until" | "case" | "function" | "brace_group" | "subshell" | "and_or";
  header_tokens: string[];
  operators?: string[];
  branches?: BashSyntaxBranch[];
  children: BashSyntaxNode[];
  else_children?: BashSyntaxNode[];
  start_offset: number;
  end_offset: number;
}

export interface BashSyntaxPipeline {
  node_type: "pipeline";
  commands: BashSyntaxSimpleCommand[];
  operators: string[];
  start_offset: number;
  end_offset: number;
}

export type BashSyntaxNode = BashSyntaxSimpleCommand | BashSyntaxCompoundCommand | BashSyntaxPipeline;

export interface BashSyntaxAST {
  parser: "bash-subset-v1";
  complete: boolean;
  unsupported_constructs: string[];
  nodes: BashSyntaxNode[];
}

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
  const emit = (nodeType: ParsedASTNode["node_type"], start: number, end: number, payload: Record<string, unknown>, extra: Partial<ParsedASTNode> = {}): void => {
    const slice = sliceSourceFile(fileContent, filePath, start, end);
    const prefix = nodeType === "frontmatter" ? "fm" : nodeType === "heading" ? "head" : nodeType === "code_block" ? "code" : nodeType === "normative_statement" ? "norm" : nodeType === "directive" ? "dir" : nodeType === "link" ? "link" : "prose";
    nodes.push({ node_id: `ast:${prefix}:${slice.content_hash.slice(0, 12)}`, node_type: nodeType, slice, parsed_payload: payload, ...extra });
  };

  while (line <= lines.length) {
    const text = lines[line - 1]!;
    if (!text.trim()) { line += 1; continue; }

    if (line === 1 && text.trim() === "---") {
      let end = line + 1;
      while (end <= lines.length && !/^\s*(?:---|\.\.\.)\s*$/.test(lines[end - 1]!)) end += 1;
      if (end <= lines.length) {
        emit("frontmatter", line, end, parseFrontmatter(lines.slice(line, end - 1)));
        line = end + 1;
        continue;
      }
    }

    const fence = markdownFence(text);
    if (fence) {
      let end = line + 1;
      const code: string[] = [];
      while (end <= lines.length && !isClosingFence(lines[end - 1]!, fence.marker)) {
        code.push(lines[end - 1]!);
        end += 1;
      }
      const closed = end <= lines.length;
      const endLine = closed ? end : lines.length;
      const language = fence.info.trim().split(/\s+/, 1)[0] || "text";
      const codeContent = code.join("\n");
      const payload: Record<string, unknown> = { code: codeContent, fence: fence.marker[0], fence_length: fence.marker.length, closed };
      if (/^(bash|sh|shell)$/i.test(language)) {
        payload.bash_tokens = tokenizeBashSyntax(codeContent);
        payload.bash_ast = parseBashSyntaxAST(codeContent);
      }
      emit("code_block", line, endLine, payload, { code_language: language });
      line = closed ? end + 1 : lines.length + 1;
      continue;
    }

    const atx = /^ {0,3}(#{1,6})(?:[ \t]+(.+?)\s*#*\s*|[ \t]*)$/.exec(text);
    if (atx) {
      const title = (atx[2] ?? "").replace(/\s+#+\s*$/, "").trim();
      emit("heading", line, line, { title, heading_style: "atx" }, { heading_level: atx[1]!.length });
      line += 1;
      continue;
    }

    if (line < lines.length && isSetextUnderline(lines[line]!)) {
      const underline = /^ {0,3}(=+|-+)\s*$/.exec(lines[line]!);
      const level = underline?.[1]?.startsWith("=") ? 1 : 2;
      emit("heading", line, line + 1, { title: text.trim(), heading_style: "setext" }, { heading_level: level });
      line += 2;
      continue;
    }

    if (/^ {0,3}<!--/.test(text)) {
      let end = line;
      while (end <= lines.length && !lines[end - 1]!.includes("-->")) end += 1;
      emit("directive", line, Math.min(end, lines.length), { text: lines.slice(line - 1, Math.min(end, lines.length)).join("\n"), closed: end <= lines.length });
      line = end <= lines.length ? end + 1 : lines.length + 1;
      continue;
    }

    if (/^ {0,3}>/.test(text)) {
      let end = line;
      while (end < lines.length && /^ {0,3}>/.test(lines[end]!)) end += 1;
      const raw = lines.slice(line - 1, end).join("\n");
      emit("prose_paragraph", line, end, { text: raw, block_kind: "blockquote", inline_links: extractMarkdownLinks(raw) });
      const normative = classifyNormativeStatement(raw);
      if (normative) emit("normative_statement", line, end, { block_kind: "blockquote" }, { normative: { ...normative, slice: sliceSourceFile(fileContent, filePath, line, end) } });
      line = end + 1;
      continue;
    }

    if (isListMarker(text)) {
      let end = line;
      while (end < lines.length && isListMarker(lines[end]!)) end += 1;
      for (let itemLine = line; itemLine < end; itemLine += 1) {
        const itemText = lines[itemLine - 1]!;
        emit("prose_paragraph", itemLine, itemLine, { text: itemText, block_kind: "list_item", inline_links: extractMarkdownLinks(itemText) });
        const normative = classifyNormativeStatement(itemText);
        if (normative) emit("normative_statement", itemLine, itemLine, { block_kind: "list_item" }, { normative: { ...normative, slice: sliceSourceFile(fileContent, filePath, itemLine, itemLine) } });
      }
      line = end + 1;
      continue;
    }

    if (isThematicBreak(text)) {
      emit("prose_paragraph", line, line, { text, block_kind: "thematic_break" });
      line += 1;
      continue;
    }

    let end = line;
    while (end < lines.length && lines[end]!.trim() && !startsMarkdownBlock(lines, end + 1)) end += 1;
    const paragraph = lines.slice(line - 1, end).join("\n");
    const links = extractMarkdownLinks(paragraph);
    const normative = classifyNormativeStatement(paragraph);
    if (normative) emit("normative_statement", line, end, { block_kind: "paragraph", inline_links: links }, { normative: { ...normative, slice: sliceSourceFile(fileContent, filePath, line, end) } });
    for (const link of links) emit("link", line, end, { text: paragraph, ...link });
    if (!normative) emit("prose_paragraph", line, end, { text: paragraph, block_kind: "paragraph", inline_links: links });
    line = end + 1;
  }
  return ParsedDocumentASTSchema.parse({ file_path: filePath, content_hash: sha256(fileContent), total_lines: lines.length, total_bytes: Buffer.byteLength(fileContent, "utf8"), nodes, mdast: parseMarkdownAstSubset(fileContent) });
}

const BASH_KEYWORDS = new Set(["if", "then", "elif", "else", "fi", "case", "esac", "for", "select", "while", "until", "do", "done", "in", "function", "time", "coproc", "return", "break", "continue", "exit", "local", "export", "readonly", "declare", "typeset", "set", "unset", "shift", "trap"]);
const BASH_OPERATORS = [";;&", "<<<", "<<-", "&&", "||", ";;", ";&", "|&", "&>>", ">>&", "<&", ">&", "<<", ">>", "&>", "|", ";", "&", "(", ")", "{", "}", "<", ">"] as const;

/** Tokenizes shell syntax without executing it; offsets are UTF-16 positions within the fenced block. */
export function tokenizeBashSyntax(source: string): BashSyntaxToken[] {
  const tokens: BashSyntaxToken[] = [];
  let index = 0;
  const add = (kind: BashSyntaxToken["kind"], start: number, end: number): void => {
    tokens.push({ kind, value: source.slice(start, end), start_offset: start, end_offset: end });
  };
  while (index < source.length) {
    const char = source[index]!;
    if (char === " " || char === "\t" || char === "\r") { index += 1; continue; }
    if (char === "\n") { add("operator", index, index + 1); index += 1; continue; }
    if (char === "#" && (index === 0 || /[\s;|&(){}]/.test(source[index - 1]!))) {
      let end = index + 1;
      while (end < source.length && source[end] !== "\n") end += 1;
      add("comment", index, end);
      index = end;
      continue;
    }
    if (char === "'" || char === "\"") {
      const quote = char;
      const start = index++;
      while (index < source.length) {
        if (quote === "\"" && source[index] === "\\") { index = Math.min(source.length, index + 2); continue; }
        if (source[index] === quote) { index += 1; break; }
        index += 1;
      }
      add("quoted", start, index);
      if (quote === "\"") {
        const bodyStart = start + 1;
        const bodyEnd = source[index - 1] === quote ? index - 1 : index;
        for (const [offset, length] of shellVariableSpans(source.slice(bodyStart, bodyEnd))) add("variable", bodyStart + offset, bodyStart + offset + length);
      }
      continue;
    }
    if (char === "$") {
      const end = shellExpansionEnd(source, index);
      if (end > index) {
        const kind = source[index + 1] === "(" ? "substitution" : "variable";
        add(kind, index, end);
        index = end;
        continue;
      }
    }
    const operator = BASH_OPERATORS.find((candidate) => source.startsWith(candidate, index));
    if (operator) {
      const kind = /^(?:<|>|&>|<<|>>)/.test(operator) ? "redirect" : "operator";
      add(kind, index, index + operator.length);
      index += operator.length;
      continue;
    }
    if (char === "\\" && index + 1 < source.length) {
      const start = index;
      index += 2;
      while (index < source.length && !/[\s;|&(){}<>]/.test(source[index]!)) index += 1;
      add("word", start, index);
      continue;
    }
    const start = index;
    while (index < source.length && !/[\s;|&(){}<>"']/ .test(source[index]!)) {
      if (source[index] === "\\" && index + 1 < source.length) index += 2;
      else if (source[index] === "$" && shellExpansionEnd(source, index) > index) break;
      else index += 1;
    }
    if (index === start && source[index] === "$") continue;
    const value = source.slice(start, index);
    const assignment = /^[A-Za-z_][A-Za-z0-9_]*=/.test(value);
    const kind: BashSyntaxToken["kind"] = assignment ? "assignment" : BASH_KEYWORDS.has(value) ? "keyword" : "word";
    add(kind, start, index);
  }
  return tokens;
}

/** Parses a non-executing subset of Bash into command, compound-command, pipeline, and redirection nodes. */
export function parseBashSyntaxAST(source: string): BashSyntaxAST {
  class Parser {
    private readonly tokens = tokenizeBashSyntax(source).filter((token) => token.kind !== "comment");
    private index = 0;
    private readonly unsupported = new Set<string>();

    parse(): BashSyntaxAST {
      const nodes = this.parseList(new Set());
      if (this.index < this.tokens.length) {
        this.unsupported.add(`unparsed token ${JSON.stringify(this.current()?.value)}`);
      }
      for (const pattern of [
        { expression: /\[\[|\]\]/, name: "conditional expression [[ ]]" },
        { expression: /(^|[;\n])\s*\(\(/, name: "arithmetic command (( ))" },
        { expression: /`[^`]*`/, name: "backtick command substitution" },
        { expression: /\$\(/, name: "command substitution $( )" },
        { expression: /(?:^|\s)(?:<<<|<<-?)(?:\s|$)/, name: "here-document or here-string body" },
      ]) {
        if (pattern.expression.test(source)) this.unsupported.add(pattern.name);
      }
      return {
        parser: "bash-subset-v1",
        complete: this.unsupported.size === 0,
        unsupported_constructs: [...this.unsupported],
        nodes,
      };
    }

    private current(): BashSyntaxToken | undefined { return this.tokens[this.index]; }
    private at(value: string): boolean { return this.current()?.value === value; }
    private take(): BashSyntaxToken | undefined { return this.tokens[this.index++]; }

    private parseList(stops: ReadonlySet<string>): BashSyntaxNode[] {
      const nodes: BashSyntaxNode[] = [];
      this.skipSeparators();
      while (this.current()) {
        const value = this.current()!.value;
        if (stops.has(value)) break;
        if (value === "}" || value === ")" || value === "fi" || value === "done" || value === "esac") {
          this.unsupported.add(`unexpected closing token ${value}`);
          break;
        }
        const before = this.index;
        const node = this.parseCommand();
        if (node) nodes.push(node);
        if (this.index === before) {
          this.unsupported.add(`could not parse token ${JSON.stringify(value)}`);
          this.take();
        }
        this.skipSeparators();
      }
      return nodes;
    }

    private parseCommand(): BashSyntaxNode | undefined {
      const token = this.current();
      if (!token) return undefined;
      if (token.value === "if") return this.parseIf();
      if (token.value === "for" || token.value === "select" || token.value === "while" || token.value === "until") return this.parseLoop();
      if (token.value === "case") return this.parseCase();
      if (token.value === "{") return this.parseGroup("brace_group", "}");
      if (token.value === "(") return this.parseGroup("subshell", ")");
      if (token.value === "function") return this.parseFunction();
      if (this.looksLikeFunctionDefinition()) return this.parseNamedFunction();
      return this.parseAndOr();
    }

    private parseIf(): BashSyntaxCompoundCommand {
      const start = this.take()!;
      const branches: BashSyntaxBranch[] = [];
      let condition = this.consumeHeader("then");
      let children = this.parseList(new Set(["elif", "else", "fi"]));
      branches.push({ condition_tokens: condition, children });
      while (this.at("elif")) {
        this.take();
        condition = this.consumeHeader("then");
        children = this.parseList(new Set(["elif", "else", "fi"]));
        branches.push({ condition_tokens: condition, children });
      }
      let elseChildren: BashSyntaxNode[] | undefined;
      if (this.at("else")) {
        this.take();
        elseChildren = this.parseList(new Set(["fi"]));
      }
      if (this.at("fi")) this.take();
      else this.unsupported.add("if block missing fi");
      return this.compound("if", [], branches.flatMap((branch) => branch.children), start, this.tokens[this.index - 1], {
        branches,
        ...(elseChildren ? { else_children: elseChildren } : {}),
      });
    }

    private parseLoop(): BashSyntaxCompoundCommand {
      const start = this.take()!;
      const construct = start.value as "for" | "select" | "while" | "until";
      const header = this.consumeHeader("do");
      const children = this.parseList(new Set(["done"]));
      if (this.at("done")) this.take();
      else this.unsupported.add(`${construct} block missing done`);
      return this.compound(construct, header, children, start, this.tokens[this.index - 1]);
    }

    private parseCase(): BashSyntaxCompoundCommand {
      const start = this.take()!;
      const header = this.consumeHeader("in");
      const branches: BashSyntaxBranch[] = [];
      while (this.current() && !this.at("esac")) {
        this.skipSeparators();
        if (this.at("esac") || !this.current()) break;
        const pattern: string[] = [];
        while (this.current() && !this.at(")") && !this.at("esac")) pattern.push(this.take()!.value);
        if (this.at(")")) this.take();
        else {
          this.unsupported.add("case branch missing )");
          break;
        }
        const children = this.parseList(new Set([";;", ";&", ";;&", "esac"]));
        branches.push({ condition_tokens: pattern, children });
        if (this.at(";;") || this.at(";&") || this.at(";;&")) this.take();
      }
      if (this.at("esac")) this.take();
      else this.unsupported.add("case block missing esac");
      return this.compound("case", header, branches.flatMap((branch) => branch.children), start, this.tokens[this.index - 1], { branches });
    }

    private parseGroup(construct: "brace_group" | "subshell", close: "}" | ")"): BashSyntaxCompoundCommand {
      const start = this.take()!;
      const children = this.parseList(new Set([close]));
      if (this.at(close)) this.take();
      else this.unsupported.add(`${construct} missing ${close}`);
      return this.compound(construct, [], children, start, this.tokens[this.index - 1]);
    }

    private parseFunction(): BashSyntaxCompoundCommand {
      const start = this.take()!;
      const header: string[] = [];
      while (this.current() && !this.at("{") && !this.at("(")) header.push(this.take()!.value);
      let children: BashSyntaxNode[] = [];
      if (this.at("(")) {
        this.take();
        if (this.at(")")) this.take();
      }
      if (this.at("{")) children = this.parseGroup("brace_group", "}").children;
      else this.unsupported.add("function body is not a brace group");
      return this.compound("function", header, children, start, this.tokens[this.index - 1]);
    }

    private looksLikeFunctionDefinition(): boolean {
      return Boolean(this.tokens[this.index]?.kind === "word" && this.tokens[this.index + 1]?.value === "(" && this.tokens[this.index + 2]?.value === ")" && (this.tokens[this.index + 3]?.value === "{" || this.tokens[this.index + 4]?.value === "{"));
    }

    private parseNamedFunction(): BashSyntaxCompoundCommand {
      const name = this.take()!;
      this.take();
      this.take();
      const header = [name.value];
      while (this.current() && !this.at("{")) this.take();
      const group = this.at("{") ? this.parseGroup("brace_group", "}") : undefined;
      if (!group) this.unsupported.add("named function body is not a brace group");
      return this.compound("function", header, group?.children ?? [], name, this.tokens[this.index - 1]);
    }

    private parseAndOr(): BashSyntaxNode {
      const first = this.parsePipeline();
      if (!first) return this.emptyCommand();
      const children: BashSyntaxNode[] = [first];
      const operators: string[] = [];
      while (this.at("&&") || this.at("||")) {
        operators.push(this.take()!.value);
        const next = this.parsePipeline();
        if (next) children.push(next);
        else this.unsupported.add("and/or list missing command");
      }
      if (children.length === 1) return first;
      return this.compound("and_or", [], children, children[0]!, children.at(-1), { operators });
    }

    private parsePipeline(): BashSyntaxNode | undefined {
      const commands: BashSyntaxSimpleCommand[] = [];
      const operators: string[] = [];
      const first = this.parseSimpleCommand();
      if (first) commands.push(first);
      while (this.at("|") || this.at("|&")) {
        operators.push(this.take()!.value);
        const next = this.parseSimpleCommand();
        if (next) commands.push(next);
        else this.unsupported.add("pipeline missing command");
      }
      if (commands.length === 0) return undefined;
      if (commands.length === 1) return commands[0];
      return {
        node_type: "pipeline",
        commands,
        operators,
        start_offset: commands[0]!.start_offset,
        end_offset: commands.at(-1)!.end_offset,
      };
    }

    private parseSimpleCommand(): BashSyntaxSimpleCommand | undefined {
      const words: string[] = [];
      const redirects: BashSyntaxRedirect[] = [];
      let start: number | undefined;
      let end: number | undefined;
      while (this.current() && !this.isCommandBoundary(this.current()!.value)) {
        const token = this.take()!;
        if (start === undefined) start = token.start_offset;
        end = token.end_offset;
        if (token.kind === "redirect") {
          let operator = token.value;
          const previousWord = words.at(-1);
          if (previousWord && /^\d+$/.test(previousWord)) {
            words.pop();
            operator = `${previousWord}${operator}`;
          }
          const target = this.take();
          if (!target || this.isCommandBoundary(target.value)) {
            this.unsupported.add(`redirection ${operator} missing target`);
            continue;
          }
          end = target.end_offset;
          redirects.push({ operator, target: target.value, start_offset: token.start_offset, end_offset: target.end_offset });
        } else {
          words.push(token.value);
        }
      }
      if (start === undefined || end === undefined) return undefined;
      return { node_type: "simple_command", words, redirects, start_offset: start, end_offset: end };
    }

    private consumeHeader(stop: string): string[] {
      const values: string[] = [];
      while (this.current() && !this.at(stop)) {
        if (this.current()!.value !== ";" && this.current()!.value !== "\n") values.push(this.take()!.value);
        else this.take();
      }
      if (this.at(stop)) this.take();
      else this.unsupported.add(`compound command missing ${stop}`);
      return values;
    }

    private skipSeparators(): void {
      while (this.current() && (this.current()!.value === ";" || this.current()!.value === "\n" || this.current()!.value === "&")) this.take();
    }

    private isCommandBoundary(value: string): boolean {
      return ["\n", ";", "&", "&&", "||", "|", "|&", ")", "}", ";;", ";&", ";;&", "then", "do", "elif", "else", "fi", "done", "esac"].includes(value);
    }

    private emptyCommand(): BashSyntaxSimpleCommand {
      const offset = this.current()?.start_offset ?? source.length;
      this.unsupported.add("empty command");
      return { node_type: "simple_command", words: [], redirects: [], start_offset: offset, end_offset: offset };
    }

    private compound(
      construct: BashSyntaxCompoundCommand["construct"],
      headerTokens: string[],
      children: BashSyntaxNode[],
      start: BashSyntaxToken | BashSyntaxNode,
      end: BashSyntaxToken | BashSyntaxNode | undefined,
      extra: Pick<BashSyntaxCompoundCommand, "branches" | "else_children" | "operators"> = {},
    ): BashSyntaxCompoundCommand {
      return {
        node_type: "compound_command",
        construct,
        header_tokens: headerTokens,
        children,
        start_offset: start.start_offset,
        end_offset: end?.end_offset ?? start.end_offset,
        ...extra,
      };
    }
  }

  return new Parser().parse();
}

function markdownFence(line: string): { marker: string; info: string } | undefined {
  const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
  if (!match) return undefined;
  if (match[1]![0] === "`" && match[2]!.includes("`")) return undefined;
  return { marker: match[1]!, info: match[2]! };
}

function isClosingFence(line: string, marker: string): boolean {
  const match = /^ {0,3}(`+|~+)\s*$/.exec(line);
  return Boolean(match && match[1]![0] === marker[0] && match[1]!.length >= marker.length);
}

function isSetextUnderline(line: string): boolean { return /^ {0,3}(?:=+|-+)\s*$/.test(line); }
function isListMarker(line: string): boolean { return /^ {0,3}(?:[-+*]|\d+[.)])[ \t]+/.test(line); }
function isThematicBreak(line: string): boolean { return /^ {0,3}(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,})$/.test(line); }

function startsMarkdownBlock(lines: readonly string[], oneIndexedLine: number): boolean {
  const line = lines[oneIndexedLine - 1] ?? "";
  return markdownFence(line) !== undefined || /^ {0,3}#{1,6}(?:\s|$)/.test(line) ||
    /^ {0,3}>/.test(line) || isListMarker(line) || isThematicBreak(line) || /^ {0,3}<!--/.test(line) ||
    isSetextUnderline(line);
}

function extractMarkdownLinks(text: string): Array<{ label: string; target: string }> {
  const links: Array<{ label: string; target: string }> = [];
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] !== "[") continue;
    let labelEnd = index + 1;
    let depth = 1;
    while (labelEnd < text.length && depth > 0) {
      if (text[labelEnd] === "\\") { labelEnd += 2; continue; }
      if (text[labelEnd] === "[") depth += 1;
      else if (text[labelEnd] === "]") depth -= 1;
      labelEnd += 1;
    }
    if (depth !== 0 || text[labelEnd] !== "(") continue;
    let targetEnd = labelEnd + 1;
    let parentheses = 1;
    let quote: string | undefined;
    while (targetEnd < text.length && parentheses > 0) {
      const char = text[targetEnd]!;
      if (quote) { if (char === quote && text[targetEnd - 1] !== "\\") quote = undefined; }
      else if (char === "\"" || char === "'") quote = char;
      else if (char === "\\") targetEnd += 1;
      else if (char === "(") parentheses += 1;
      else if (char === ")") parentheses -= 1;
      targetEnd += 1;
    }
    if (parentheses !== 0) continue;
    const label = text.slice(index + 1, labelEnd - 1);
    const destination = text.slice(labelEnd + 1, targetEnd - 1).trim().replace(/\s+["'][^"']*["']\s*$/, "").replace(/^<(.+)>$/, "$1");
    links.push({ label, target: destination });
    index = targetEnd - 1;
  }
  return links;
}

/** Builds the exposed MDAST-shaped subset separately from the lossless normalized nodes. */
function parseMarkdownAstSubset(source: string): MarkdownAstNode {
  const lines = source.split("\n");
  const lineStarts: number[] = [];
  let sourceOffset = 0;
  for (const line of lines) {
    lineStarts.push(sourceOffset);
    sourceOffset += line.length + 1;
  }
  const point = (offset: number): MarkdownPosition["start"] => {
    let lineIndex = 0;
    while (lineIndex + 1 < lineStarts.length && lineStarts[lineIndex + 1]! <= offset) lineIndex += 1;
    return { line: lineIndex + 1, column: offset - lineStarts[lineIndex]! + 1, offset };
  };
  const position = (start: number, end: number): MarkdownPosition => ({ start: point(start), end: point(end) });
  const node = (type: string, start: number, end: number, values: Omit<MarkdownAstNode, "type" | "position"> = {}): MarkdownAstNode => ({ type, position: position(start, end), ...values });
  const makeInlineChildren = (text: string, baseOffset: number): MarkdownAstNode[] => {
    const children: MarkdownAstNode[] = [];
    const linkPattern = /\[([^\]]+)\]\(([^)]+)\)/g;
    let cursor = 0;
    for (const match of text.matchAll(linkPattern)) {
      const start = match.index ?? 0;
      const full = match[0];
      const label = match[1]!;
      const target = match[2]!.trim().replace(/^<(.+)>$/, "$1");
      if (start > cursor) children.push(node("text", baseOffset + cursor, baseOffset + start, { value: text.slice(cursor, start) }));
      const labelStart = start + 1;
      children.push(node("link", baseOffset + start, baseOffset + start + full.length, {
        url: target,
        title: null,
        children: [node("text", baseOffset + labelStart, baseOffset + labelStart + label.length, { value: label })],
      }));
      cursor = start + full.length;
    }
    if (cursor < text.length || children.length === 0) children.push(node("text", baseOffset + cursor, baseOffset + text.length, { value: text.slice(cursor) }));
    return children;
  };
  const blockChildren: MarkdownAstNode[] = [];
  let line = 0;
  while (line < lines.length) {
    const text = lines[line]!;
    if (!text.trim()) { line += 1; continue; }
    const startOffset = lineStarts[line]!;

    if (line === 0 && text.trim() === "---") {
      let endLine = line + 1;
      while (endLine < lines.length && !/^\s*(?:---|\.\.\.)\s*$/.test(lines[endLine]!)) endLine += 1;
      if (endLine < lines.length) {
        const value = lines.slice(line + 1, endLine).join("\n");
        blockChildren.push(node("yaml", startOffset, lineStarts[endLine]! + lines[endLine]!.length, { value }));
        line = endLine + 1;
        continue;
      }
    }

    const fence = markdownFence(text);
    if (fence) {
      let endLine = line + 1;
      while (endLine < lines.length && !isClosingFence(lines[endLine]!, fence.marker)) endLine += 1;
      const closed = endLine < lines.length;
      const lastLine = closed ? endLine : lines.length - 1;
      const info = fence.info.trim();
      const [lang, ...metaParts] = info.split(/\s+/).filter(Boolean);
      const codeLines = lines.slice(line + 1, closed ? endLine : lines.length);
      blockChildren.push(node("code", startOffset, lineStarts[lastLine]! + lines[lastLine]!.length, {
        value: codeLines.join("\n"),
        ...(lang ? { lang } : {}),
        ...(metaParts.length > 0 ? { meta: metaParts.join(" ") } : {}),
      }));
      line = closed ? endLine + 1 : lines.length;
      continue;
    }

    const atx = /^ {0,3}(#{1,6})(?:[ \t]+(.+?)\s*#*\s*|[ \t]*)$/.exec(text);
    if (atx) {
      const rawTitle = (atx[2] ?? "").replace(/\s+#+\s*$/, "").trim();
      const headingStartInLine = rawTitle ? text.indexOf(rawTitle, atx[1]!.length) : text.length;
      blockChildren.push(node("heading", startOffset, startOffset + text.length, {
        depth: atx[1]!.length,
        children: makeInlineChildren(rawTitle, startOffset + Math.max(0, headingStartInLine)),
      }));
      line += 1;
      continue;
    }

    if (line + 1 < lines.length && isSetextUnderline(lines[line + 1]!)) {
      const underline = /^ {0,3}(=+|-+)\s*$/.exec(lines[line + 1]!);
      const endOffset = lineStarts[line + 1]! + lines[line + 1]!.length;
      blockChildren.push(node("heading", startOffset, endOffset, {
        depth: underline?.[1]?.startsWith("=") ? 1 : 2,
        children: makeInlineChildren(text.trim(), startOffset + text.indexOf(text.trim())),
      }));
      line += 2;
      continue;
    }

    if (/^ {0,3}<!--/.test(text)) {
      let endLine = line;
      while (endLine < lines.length && !lines[endLine]!.includes("-->")) endLine += 1;
      const lastLine = Math.min(endLine, lines.length - 1);
      blockChildren.push(node("html", startOffset, lineStarts[lastLine]! + lines[lastLine]!.length, { value: lines.slice(line, lastLine + 1).join("\n") }));
      line = lastLine + 1;
      continue;
    }

    if (/^ {0,3}>/.test(text)) {
      let endLine = line;
      while (endLine + 1 < lines.length && /^ {0,3}>/.test(lines[endLine + 1]!)) endLine += 1;
      const rawLines = lines.slice(line, endLine + 1);
      const contentLines = rawLines.map((raw) => raw.replace(/^ {0,3}> ?/, ""));
      const innerText = contentLines.join("\n");
      const endOffset = lineStarts[endLine]! + lines[endLine]!.length;
      blockChildren.push(node("blockquote", startOffset, endOffset, {
        children: [node("paragraph", startOffset, endOffset, { children: makeInlineChildren(innerText, startOffset) })],
      }));
      line = endLine + 1;
      continue;
    }

    if (isListMarker(text)) {
      const marker = /^ {0,3}(\d+)?([.)]|[-+*])[ \t]+/.exec(text)!;
      const ordered = Boolean(marker[1]);
      const listItems: MarkdownAstNode[] = [];
      let endLine = line;
      while (endLine < lines.length && isListMarker(lines[endLine]!)) {
        const itemText = lines[endLine]!;
        const itemMarker = /^ {0,3}(?:\d+[.)]|[-+*])[ \t]+/.exec(itemText)!;
        const value = itemText.slice(itemMarker[0].length);
        const itemStart = lineStarts[endLine]!;
        const itemEnd = itemStart + itemText.length;
        listItems.push(node("listItem", itemStart, itemEnd, {
          spread: false,
          children: [node("paragraph", itemStart + itemMarker[0].length, itemEnd, { children: makeInlineChildren(value, itemStart + itemMarker[0].length) })],
        }));
        endLine += 1;
      }
      const endOffset = lineStarts[endLine - 1]! + lines[endLine - 1]!.length;
      blockChildren.push(node("list", startOffset, endOffset, {
        ordered,
        ...(ordered ? { start: Number(marker[1]) } : {}),
        spread: false,
        children: listItems,
      }));
      line = endLine;
      continue;
    }

    if (isThematicBreak(text)) {
      blockChildren.push(node("thematicBreak", startOffset, startOffset + text.length));
      line += 1;
      continue;
    }

    let endLine = line;
    while (endLine + 1 < lines.length && lines[endLine + 1]!.trim() && !startsMarkdownBlock(lines, endLine + 2)
      && !isSetextUnderline(lines[endLine + 1]!)) endLine += 1;
    const paragraph = lines.slice(line, endLine + 1).join("\n");
    const endOffset = lineStarts[endLine]! + lines[endLine]!.length;
    blockChildren.push(node("paragraph", startOffset, endOffset, { children: makeInlineChildren(paragraph, startOffset) }));
    line = endLine + 1;
  }

  return node("root", 0, source.length, { children: blockChildren });
}

function shellExpansionEnd(source: string, start: number): number {
  if (source[start] !== "$" || start + 1 >= source.length) return start;
  const next = source[start + 1]!;
  if (next === "{") {
    let depth = 1;
    let index = start + 2;
    while (index < source.length && depth > 0) {
      if (source[index] === "{") depth += 1;
      else if (source[index] === "}") depth -= 1;
      index += 1;
    }
    return depth === 0 ? index : source.length;
  }
  if (next === "(") {
    let depth = 1;
    let index = start + 2;
    while (index < source.length && depth > 0) {
      if (source[index] === "(") depth += 1;
      else if (source[index] === ")") depth -= 1;
      index += 1;
    }
    return depth === 0 ? index : source.length;
  }
  if (/[A-Za-z_]/.test(next)) {
    let index = start + 2;
    while (index < source.length && /[A-Za-z0-9_]/.test(source[index]!)) index += 1;
    return index;
  }
  return /[0-9@*#?$!-]/.test(next) ? start + 2 : start;
}

function shellVariableSpans(text: string): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] !== "$" || text[index - 1] === "\\") continue;
    const end = shellExpansionEnd(text, index);
    if (end > index) { spans.push([index, end - index]); index = end - 1; }
  }
  return spans;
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
