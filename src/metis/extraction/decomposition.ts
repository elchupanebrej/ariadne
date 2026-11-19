import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { posix } from "node:path";
import { z } from "zod";
import { FrameworkSourceConfigSchema, type FrameworkSourceConfig } from "../registry/schema.js";
import {
  ANALYZER_VERSION,
  BASIS_VERSION,
  CanonicalIRDocumentSchema,
  ComponentDefinitionSchema,
  METAMODEL_VERSION,
  RELATIONSHIP_CONTRACTS,
  RelationshipSchema,
  SourceReferenceSchema,
  type BasisDimension,
  type CanonicalIRDocument,
  type ComponentDefinition,
  type Relationship,
  type RemainderMetrics,
  type Skill,
  type SkillVersion,
  type SourceReference,
} from "../metamodel/schema.js";
import { SnapshotManifestSchema, type SnapshotFileRecord, type SnapshotManifest } from "../ingestion/manifest.js";
import { verifySnapshotManifest } from "../ingestion/verified-read.js";
import { discoverUnits, type DiscoveredUnitKind, type DiscoveryManifest } from "./discovery.js";
import {
  calculateLosslessRemainderAndMetrics,
  mapToCanonicalComponents,
  mergeIntervals,
  parseMarkdownAST,
  sha256,
  sliceSourceFile,
  type LineCoverageReport,
  type LineInterval,
  type ParsedASTNode,
} from "./pipeline.js";

export interface Tier2Classification {
  remainder_id: string;
  dimension: BasisDimension;
  name: string;
  description: string;
  normative_statement: string;
  attributes: Record<string, unknown>;
  confidence: number;
  rationale: string;
}

export interface Tier2ClassifierInput {
  readonly document: CanonicalIRDocument;
  readonly remainder_slices: CanonicalIRDocument["remainder"]["slices"];
  /** Deterministically ordered structural tokens parsed from every UTF-8 source file. */
  readonly structured_ast_tokens: readonly ParsedASTNode[];
}

/** Host-provided semantic classifier. Ariadne Metis never selects or invokes a model provider itself. */
export interface Tier2Classifier {
  classify(input: Tier2ClassifierInput): readonly Tier2Classification[] | Promise<readonly Tier2Classification[]>;
}

export interface AnalyzeSnapshotFilesInput {
  framework: FrameworkSourceConfig;
  commitSha: string;
  files: ReadonlyMap<string, Buffer | string>;
  snapshotHash?: string;
  generatedAt?: string;
}

export interface SnapshotDecompositionResult {
  document: CanonicalIRDocument;
  discovery: DiscoveryManifest;
  coverageReports: LineCoverageReport[];
  structured_ast_tokens: ParsedASTNode[];
}

export interface AnalyzeSnapshotArchiveInput {
  framework: FrameworkSourceConfig;
  commitSha: string;
  sourceTarPath: string;
  manifest: SnapshotManifest;
  generatedAt?: string;
}

/** Reads and verifies the regular files in a sealed Git archive without decomposing them. */
export async function readSnapshotArchiveFiles(
  sourceTarPath: string,
  inputManifest: SnapshotManifest,
): Promise<Map<string, Buffer>> {
  const manifest = SnapshotManifestSchema.parse(inputManifest);
  if (!manifest.sealed) throw new Error("Snapshot manifest is not sealed");
  return readGitArchive(sourceTarPath, manifest);
}

/** Reads Git's source.tar stream directly; no checkout directory is created. */
export async function analyzeSnapshotArchive(input: AnalyzeSnapshotArchiveInput): Promise<SnapshotDecompositionResult> {
  const framework = FrameworkSourceConfigSchema.parse(input.framework);
  const manifest = verifySnapshotManifest(input.manifest, { frameworkId: framework.framework_id, commitSha: input.commitSha });
  const archivedFiles = await readSnapshotArchiveFiles(input.sourceTarPath, manifest);
  return analyzeSnapshotFiles({ framework, commitSha: input.commitSha, files: archivedFiles, snapshotHash: manifest.overall_sha256, generatedAt: input.generatedAt });
}

/** Performs deterministic eight-unit discovery and decomposes the captured source tree into Canonical IR. */
export function analyzeSnapshotFiles(input: AnalyzeSnapshotFilesInput): SnapshotDecompositionResult {
  const framework = FrameworkSourceConfigSchema.parse(input.framework);
  const generatedAt = input.generatedAt ?? new Date().toISOString();
  const textFiles = new Map<string, string>();
  const sourceBuffers = new Map<string, Buffer>();
  for (const [path, content] of input.files) {
    const bytes = typeof content === "string" ? Buffer.from(content, "utf8") : Buffer.from(content);
    const text = bytes.toString("utf8");
    if (Buffer.from(text, "utf8").equals(bytes)) textFiles.set(path, text);
    sourceBuffers.set(path, bytes);
  }
  const discoveryFiles = new Map<string, string | Buffer>([...sourceBuffers].map(([path, bytes]) => [path, textFiles.get(path) ?? bytes]));
  const discovery = discoverUnits({ frameworkSlug: framework.slug, commitSha: input.commitSha, adapterHint: framework.adapter_type, files: discoveryFiles, discoveredAt: generatedAt });
  const unitByPath = new Map<string, { kind: DiscoveredUnitKind; name: string }>();
  for (const unit of discovery.units) {
    unitByPath.set(unit.primary_path, { kind: unit.kind, name: unit.name });
    for (const path of unit.associated_paths) unitByPath.set(path, { kind: unit.kind, name: unit.name });
  }

  const skillDirs = new Map<string, string>();
  for (const unit of discovery.units) {
    if (unit.kind === "skill") {
      const slug = normalizeIdPart(unit.name);
      const base = posix.basename(unit.primary_path).toLowerCase();
      if (base === "skill.md" || base === "prompt.txt") {
        const dir = posix.dirname(unit.primary_path);
        if (dir && dir !== ".") skillDirs.set(dir, slug);
      }
    }
  }
  const fileSkillSlug = new Map<string, string>();

  const components: ComponentDefinition[] = [];
  const remainders: SnapshotDecompositionResult["document"]["remainder"]["slices"] = [];
  const coverageReports: LineCoverageReport[] = [];
  const structuredAstTokens: ParsedASTNode[] = [];
  let normalizedBytes = 0;
  let remainderBytes = 0;
  let totalSourceBytes = 0;
  const filesSorted = [...sourceBuffers.keys()].sort(comparePath);

  for (const path of filesSorted) {
    const bytes = sourceBuffers.get(path)!;
    const content = textFiles.get(path);
    const skillSlug = deriveSkillSlug(path, unitByPath, skillDirs);
    fileSkillSlug.set(path, skillSlug);

    if (content === undefined) {
      const contentHash = sha256(bytes);
      const provenance = SourceReferenceSchema.parse({
        repository: framework.repository_url,
        commit_sha: input.commitSha,
        file_path: path,
        line_range: { start: 1, end: 1 },
        content_hash: contentHash,
        extraction_method: "deterministic-ast",
        analyzer_version: ANALYZER_VERSION,
        basis_version: BASIS_VERSION,
        confidence: 1,
        rationale: "Binary source retained losslessly as base64 remainder content",
      });
      remainders.push({
        id: `rem:${sha256(`${path}:1:${contentHash}`).slice(0, 16)}`,
        source_reference: provenance,
        raw_content: bytes.toString("base64"),
        content_encoding: "base64",
        context_category: "other",
        reason: "Binary source is retained losslessly as base64 because line-based AST extraction applies to UTF-8 text",
      });
      const totalBytes = bytes.byteLength;
      coverageReports.push({
        file_path: path, total_lines: 1, total_bytes: totalBytes, mapped_intervals: [], remainder_intervals: [{ start: 1, end: 1 }],
        mapped_lines_count: 0, remainder_lines_count: 1, mapped_bytes: 0, remainder_bytes: totalBytes,
        unnormalized_remainder_ratio: totalBytes === 0 ? 0 : 1, normative_coverage_ratio: totalBytes === 0 ? 1 : 0, conservation_verified: true,
      });
      remainderBytes += totalBytes;
      totalSourceBytes += totalBytes;
      continue;
    }
    const ast = parseMarkdownAST(content, path);
    structuredAstTokens.push(...ast.nodes);
    const unit = unitByPath.get(path);
    const mapped = unit?.kind === "skill"
      ? mapToCanonicalComponents(ast, framework.slug, skillSlug, framework.repository_url, input.commitSha)
      : { components: [], relationships: [], claims: [] as [], mappedIntervals: [] as LineInterval[] };
    components.push(...mapped.components);
    const fileComponents = [...mapped.components];
    const intervals = [...mapped.mappedIntervals];

    if (unit && unit.kind !== "skill") {
      const dimension = dimensionForUnit(unit.kind);
      const wholeFile = sliceSourceFile(content, path, 1, ast.total_lines);
      const statement = `${unit.kind.replaceAll("_", " ")} definition from ${path}`;
      const component = makeComponent({
        frameworkSlug: framework.slug, skillSlug, dimension, slice: wholeFile, repository: framework.repository_url,
        commitSha: input.commitSha, statement, rationale: `Deterministic discovery classified '${path}' as ${unit.kind}`,
      });
      fileComponents.push(component);
      intervals.push({ start: 1, end: ast.total_lines });
    } else if (unit?.kind === "skill") {
      for (const node of ast.nodes) {
        let dimension: BasisDimension | undefined;
        let statement = "";
        if (node.node_type === "frontmatter") {
          dimension = "State";
          statement = `Skill metadata defines ${unit.name}.`;
        } else if (node.node_type === "prose_paragraph" || node.node_type === "heading" || node.node_type === "link") {
          dimension = inferDimension(node.slice.raw_text);
          statement = node.slice.raw_text.trim();
        }
        if (!dimension || fileComponents.some((component) => component.provenance.file_path === path && component.provenance.line_range.start === node.slice.line_start && component.provenance.line_range.end === node.slice.line_end)) continue;
        const component = makeComponent({
          frameworkSlug: framework.slug, skillSlug, dimension, slice: node.slice, repository: framework.repository_url,
          commitSha: input.commitSha, statement: statement || `${dimension} evidence from ${path}`,
          rationale: `Deterministic AST classification of ${node.node_type} content`,
        });
        fileComponents.push(component);
        intervals.push({ start: node.slice.line_start, end: node.slice.line_end });
      }
    }

    components.push(...fileComponents.filter((component) => !mapped.components.includes(component)));
    const result = calculateLosslessRemainderAndMetrics(content, path, mergeIntervals(intervals), framework.repository_url, input.commitSha);
    remainders.push(...result.remainderSlices);
    coverageReports.push(result.coverageReport);
    normalizedBytes += result.metrics.normalized_bytes;
    remainderBytes += result.metrics.unnormalized_bytes;
    totalSourceBytes += sourceBuffers.get(path)!.byteLength;
  }

  const metrics: RemainderMetrics = {
    total_source_bytes: totalSourceBytes,
    normalized_bytes: normalizedBytes,
    unnormalized_bytes: remainderBytes,
    unnormalized_remainder_ratio: totalSourceBytes === 0 ? 0 : remainderBytes / totalSourceBytes,
    normative_coverage_ratio: totalSourceBytes === 0 ? 1 : normalizedBytes / totalSourceBytes,
  };
  if (normalizedBytes + remainderBytes !== totalSourceBytes) throw new Error("Snapshot byte conservation failed");

  const relationships = createRelationships(components);
  const frameworkVersionId = `fmk-ver:${framework.slug}:${input.commitSha}`;

  const uniqueSkillSlugs = [...new Set(filesSorted.map((p) => fileSkillSlug.get(p)!))];
  uniqueSkillSlugs.sort((a, b) => {
    if (a === "platform-overlay") return 1;
    if (b === "platform-overlay") return -1;
    return a.localeCompare(b);
  });

  const skills: Skill[] = uniqueSkillSlugs.map((slug) => {
    const isPlatform = slug === "platform-overlay";
    const matchingUnit = discovery.units.find((u) => normalizeIdPart(u.name) === slug);
    const name = isPlatform ? "Platform Overlay" : (matchingUnit?.name ?? slug);
    const description = isPlatform
      ? "Repository platform overlay and global resources"
      : ((matchingUnit?.metadata?.description as string) || (matchingUnit?.metadata?.name as string) || `${framework.name} ${name} skill`);
    return {
      id: `skill:${framework.slug}:${slug}`,
      framework_id: framework.framework_id,
      name,
      slug,
      description,
    };
  });

  const skillVersions: SkillVersion[] = [];
  for (const skill of skills) {
    const skillFiles = filesSorted.filter((p) => fileSkillSlug.get(p) === skill.slug);
    const skillComponentIds = components
      .filter((c) => c.id.includes(`:${normalizeIdPart(skill.slug)}:`))
      .map((c) => c.id);
    const skillFileSet = new Set(skillFiles);
    const skillRemainders = remainders.filter((slice) =>
      skillFileSet.has(slice.source_reference.file_path),
    );

    let skillTotalBytes = 0;
    let skillNormalizedBytes = 0;
    let skillRemainderBytes = 0;
    for (const p of skillFiles) {
      const bytes = sourceBuffers.get(p)!.byteLength;
      const report = coverageReports.find((r) => r.file_path === p);
      const mapped = report?.mapped_bytes ?? 0;
      const rem = report?.remainder_bytes ?? bytes;
      skillTotalBytes += bytes;
      skillNormalizedBytes += mapped;
      skillRemainderBytes += rem;
    }
    if (skillNormalizedBytes + skillRemainderBytes !== skillTotalBytes) {
      throw new Error(`Skill ${skill.slug} byte conservation failed`);
    }

    const skillMetrics: RemainderMetrics = {
      total_source_bytes: skillTotalBytes,
      normalized_bytes: skillNormalizedBytes,
      unnormalized_bytes: skillRemainderBytes,
      unnormalized_remainder_ratio: skillTotalBytes === 0 ? 0 : skillRemainderBytes / skillTotalBytes,
      normative_coverage_ratio: skillTotalBytes === 0 ? 1 : skillNormalizedBytes / skillTotalBytes,
    };

    const primaryUnit = discovery.units.find((u) => normalizeIdPart(u.name) === skill.slug);
    const primaryPath = primaryUnit?.primary_path && skillFileSet.has(primaryUnit.primary_path)
      ? primaryUnit.primary_path
      : (skillFiles.find((p) => textFiles.has(p)) ?? skillFiles[0]);

    let skillProvenance: SourceReference | undefined;
    if (primaryPath !== undefined) {
      const text = textFiles.get(primaryPath);
      if (text !== undefined) {
        const lineCount = text.split("\n").length;
        skillProvenance = makeSourceReference(
          sliceSourceFile(text, primaryPath, 1, Math.max(1, lineCount)),
          framework.repository_url,
          input.commitSha,
          1,
          `Skill version source anchor for ${skill.slug}`,
        );
      } else {
        const bytes = sourceBuffers.get(primaryPath)!;
        skillProvenance = SourceReferenceSchema.parse({
          repository: framework.repository_url,
          commit_sha: input.commitSha,
          file_path: primaryPath,
          line_range: { start: 1, end: 1 },
          content_hash: sha256(bytes),
          extraction_method: "deterministic-ast",
          analyzer_version: ANALYZER_VERSION,
          basis_version: BASIS_VERSION,
          confidence: 1,
          rationale: `Binary source anchor for ${skill.slug}`,
        });
      }
    }

    if (skillProvenance) {
      skillVersions.push({
        id: `skill-ver:${framework.slug}:${skill.slug}:${input.commitSha}`,
        skill_id: skill.id,
        framework_version_id: frameworkVersionId,
        provenance: skillProvenance,
        component_ids: skillComponentIds,
        workflow_ids: [],
        artifact_ids: [],
        remainder: { slices: skillRemainders, metrics: skillMetrics },
      });
    }
  }

  const snapshotHash = input.snapshotHash ?? computeSnapshotHash(sourceBuffers);
  const document = CanonicalIRDocumentSchema.parse({
    metamodel_version: METAMODEL_VERSION,
    basis_version: BASIS_VERSION,
    analyzer_version: ANALYZER_VERSION,
    generated_at: generatedAt,
    framework: {
      id: framework.framework_id,
      name: framework.name,
      slug: framework.slug,
      description: framework.description,
      repository_url: framework.repository_url,
      default_adapter: framework.adapter_type,
      created_at: generatedAt,
    },
    framework_version: {
      id: frameworkVersionId,
      framework_id: framework.framework_id,
      commit_sha: input.commitSha,
      basis_version: BASIS_VERSION,
      analyzer_version: ANALYZER_VERSION,
      snapshot_hash: snapshotHash,
      extracted_at: generatedAt,
      skills_count: skills.length,
      components_count: components.length,
      remainder_metrics: metrics,
    },
    skills,
    skill_versions: skillVersions,
    component_definitions: components,
    component_instances: [],
    relationships,
    artifact_definitions: [],
    workflow_definitions: [],
    extraction_claims: [],
    remainder: { slices: remainders, metrics },
  });

  return { document, discovery, coverageReports, structured_ast_tokens: structuredAstTokens };
}

/** Adds validated Tier 2 classifications while retaining the original lossless remainder and provenance. */
export async function enrichCanonicalIRWithTier2(
  inputDocument: CanonicalIRDocument,
  classifier: Tier2Classifier,
  structuredAstTokens: readonly ParsedASTNode[] = [],
): Promise<CanonicalIRDocument> {
  const document = CanonicalIRDocumentSchema.parse(inputDocument);
  const classifications = await classifier.classify({
    document,
    remainder_slices: document.remainder.slices,
    structured_ast_tokens: structuredAstTokens,
  });
  const remainderById = new Map(document.remainder.slices.map((slice) => [slice.id, slice]));
  const seen = new Set<string>();
  const components: ComponentDefinition[] = [];
  const versionComponentIds = new Map<string, string[]>();

  for (const rawClassification of classifications) {
    const classification = Tier2ClassificationSchema.parse(rawClassification);
    const remainder = remainderById.get(classification.remainder_id);
    if (!remainder) throw new Error(`Tier 2 classifier referenced unknown remainder '${classification.remainder_id}'`);
    if (seen.has(remainder.id)) throw new Error(`Tier 2 classifier returned more than one classification for '${remainder.id}'`);
    seen.add(remainder.id);
    const source = remainder.source_reference;
    const provenance = SourceReferenceSchema.parse({
      ...source,
      extraction_method: "llm-structured",
      confidence: classification.confidence,
      rationale: classification.rationale,
    });
    const suffix = sha256(`${remainder.id}:${classification.name}`).slice(0, 12);

    const ownerVersion = document.skill_versions.find((v) =>
      v.remainder.slices.some((s) => s.id === remainder.id),
    ) ?? document.skill_versions[0];
    const ownerSkill = document.skills.find((s) => s.id === ownerVersion?.skill_id) ?? document.skills[0];
    const skillSlug = ownerSkill?.slug ?? "platform-overlay";

    const idPart = normalizeComponentPart(classification.name);
    const attributes = { ...defaultAttributes(classification.dimension, classification.normative_statement), ...classification.attributes };
    const component = ComponentDefinitionSchema.parse({
      id: `cmp:${normalizeComponentPart(document.framework.slug)}:${normalizeComponentPart(skillSlug)}:${classification.dimension}:${idPart}-${suffix}`,
      dimension: classification.dimension,
      name: classification.name,
      description: classification.description,
      normative_statement: classification.normative_statement,
      attributes,
      provenance,
    });
    components.push(component);

    const targetVersionId = ownerVersion?.id ?? document.skill_versions[0]?.id;
    if (targetVersionId) {
      const current = versionComponentIds.get(targetVersionId) ?? [];
      current.push(component.id);
      versionComponentIds.set(targetVersionId, current);
    }
  }

  return CanonicalIRDocumentSchema.parse({
    ...document,
    component_definitions: [...document.component_definitions, ...components],
    framework_version: {
      ...document.framework_version,
      components_count: document.component_definitions.length + components.length,
    },
    skill_versions: document.skill_versions.map((version) => {
      const added = versionComponentIds.get(version.id);
      return added ? { ...version, component_ids: [...version.component_ids, ...added] } : version;
    }),
  });
}

const Tier2ClassificationSchema = z.object({
  remainder_id: z.string().min(1),
  dimension: z.enum(["Contracts", "Operations", "Workflows", "Traits", "Policies", "Artifacts", "State", "Adapters", "Verification"]),
  name: z.string().min(1),
  description: z.string(),
  normative_statement: z.string().min(1),
  attributes: z.record(z.string(), z.unknown()).default({}),
  confidence: z.number().min(0).max(1),
  rationale: z.string().min(1),
});

function defaultAttributes(dimension: BasisDimension, statement: string): Record<string, unknown> {
  switch (dimension) {
    case "Contracts": return { preconditions: [], postconditions: [], invariants: [], required_capabilities: [] };
    case "Operations": return { execution_type: "command", side_effects: [] };
    case "Workflows": return { workflow_type: "sequential", phases: [statement], terminal_conditions: [], transition_edges: [] };
    case "Traits": return { heuristics: [statement] };
    case "Policies": return { guardrail_type: "policy", enforcement_level: "unspecified", rules: [statement] };
    case "Artifacts": return { artifact_type: "document", persistence_scope: "workspace" };
    case "State": return { state_scope: "session", storage_backend: "unspecified", keys: [] };
    case "Adapters": return { target_platform: "unspecified", connection_config: {} };
    case "Verification": return { oracle_type: "assertion", pass_criteria: [statement], assertion_rules: [], verdict_mapping: {} };
  }
}

function normalizeComponentPart(value: string): string {
  const normalized = value.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!normalized) throw new Error("Tier 2 component name must contain an identifier character");
  return normalized;
}

function dimensionForUnit(kind: DiscoveredUnitKind): BasisDimension {
  switch (kind) {
    case "skill": return "Traits";
    case "command":
    case "script": return "Operations";
    case "agent_definition": return "Traits";
    case "workflow": return "Workflows";
    case "configuration":
    case "dependency": return "Adapters";
    case "policy": return "Policies";
  }
}

function inferDimension(text: string): BasisDimension | undefined {
  if (/\b(test|verify|verification|assert(?:ion)?|oracle|acceptance criteria)\b/i.test(text)) return "Verification";
  if (/\b(persona|tone|verbosity|heuristic|reasoning style|cognitive)\b/i.test(text)) return "Traits";
  if (/\b(artifact|template|report|output file|\.tsv|\.json|\.md)\b/i.test(text)) return "Artifacts";
  if (/\b(session|memory|cache|scratchpad|workspace state)\b/i.test(text)) return "State";
  if (/\b(adapter|runtime|protocol|mcp|cursor|claude-code)\b/i.test(text)) return "Adapters";
  if (/\b(workflow|sequence|phase|router|delegate|execution flow)\b/i.test(text)) return "Workflows";
  if (/\b(policy|guardrail|permission|forbidden|prohibit)\b/i.test(text)) return "Policies";
  return undefined;
}

function makeComponent(input: {
  frameworkSlug: string; skillSlug: string; dimension: BasisDimension; slice: ReturnType<typeof sliceSourceFile>;
  repository: string; commitSha: string; statement: string; rationale: string;
}): ComponentDefinition {
  const { slice, dimension } = input;
  const suffix = sha256(`${slice.file_path}:${slice.line_start}:${slice.content_hash}`).slice(0, 12);
  const name = `${dimension.toLowerCase()}-${suffix}`;
  return ComponentDefinitionSchema.parse({
    id: `cmp:${normalizeIdPart(input.frameworkSlug)}:${normalizeIdPart(input.skillSlug)}:${dimension}:${name}`,
    dimension,
    name,
    description: slice.raw_text.trim(),
    normative_statement: input.statement || `${dimension} evidence extracted from ${slice.file_path}`,
    attributes: attributesFor(dimension, input.statement, slice.raw_text),
    provenance: makeSourceReference(slice, input.repository, input.commitSha, 0.95, input.rationale),
  });
}

function attributesFor(dimension: BasisDimension, statement: string, content: string): Record<string, unknown> {
  switch (dimension) {
    case "Contracts": return { preconditions: [statement], postconditions: [], invariants: [], required_capabilities: [] };
    case "Operations": return { execution_type: "command", command_template: content, side_effects: ["process_execution"], retry_policy: "unspecified" };
    case "Workflows": return { workflow_type: "sequential", phases: [content.trim()], terminal_conditions: [], transition_edges: [] };
    case "Traits": return { persona_role: undefined, cognitive_tone: undefined, verbosity_level: undefined, heuristics: [statement] };
    case "Policies": return { guardrail_type: "rule", enforcement_level: "strict", rules: [statement] };
    case "Artifacts": return { artifact_type: "document", schema_format: "text", persistence_scope: "workspace", uri_pattern: undefined };
    case "State": return { state_scope: "session", retention_policy: "source-defined", storage_backend: "frontmatter", keys: [] };
    case "Adapters": return { target_platform: "unspecified", protocol: "unspecified", connection_config: {}, shim_path: undefined };
    case "Verification": return { oracle_type: "assertion", pass_criteria: [statement], assertion_rules: [statement], verdict_mapping: {} };
  }
}

function makeSourceReference(slice: ReturnType<typeof sliceSourceFile>, repository: string, commitSha: string, confidence: number, rationale: string): SourceReference {
  return SourceReferenceSchema.parse({
    repository, commit_sha: commitSha, file_path: slice.file_path, line_range: { start: slice.line_start, end: slice.line_end }, content_hash: slice.content_hash,
    extraction_method: "deterministic-ast", analyzer_version: ANALYZER_VERSION, basis_version: BASIS_VERSION, confidence, rationale,
  });
}

function createRelationships(components: readonly ComponentDefinition[]): Relationship[] {
  const relationships = new Map<string, Relationship>();
  const add = (kind: Relationship["kind"], source: ComponentDefinition, target: ComponentDefinition): void => {
    const contract = RELATIONSHIP_CONTRACTS[kind];
    if (!contract.valid_sources.includes(source.dimension) || !contract.valid_targets.includes(target.dimension) || source.id === target.id) return;
    const id = `rel:${source.id.toLowerCase()}:${kind}:${target.id.toLowerCase()}`;
    relationships.set(id, RelationshipSchema.parse({ id, kind, source_id: source.id, target_id: target.id, provenance: source.provenance }));
  };
  for (const source of components) {
    for (const target of components) {
      if (source.dimension === "Contracts" || source.dimension === "Policies") {
        if (target.dimension === "Operations" || target.dimension === "Workflows") add("constrains", source, target);
      }
      if (source.dimension === "Workflows" && target.dimension === "Operations") add("invokes", source, target);
      if ((source.dimension === "Operations" || source.dimension === "Workflows") && target.dimension === "Artifacts") add("produces", source, target);
      if (source.dimension === "Verification" && ["Contracts", "Operations", "Workflows", "Artifacts"].includes(target.dimension)) add("verifies", source, target);
    }
  }
  return [...relationships.values()];
}

function computeSnapshotHash(files: ReadonlyMap<string, Buffer>): string {
  const hash = createHash("sha256");
  for (const [path, content] of [...files.entries()].sort(([left], [right]) => comparePath(left, right))) {
    hash.update(path, "utf8"); hash.update(Buffer.from([0])); hash.update(content); hash.update(Buffer.from([0]));
  }
  return hash.digest("hex");
}

function deriveSkillSlug(
  path: string,
  unitByPath: Map<string, { kind: DiscoveredUnitKind; name: string }>,
  skillDirs: Map<string, string>,
): string {
  const unit = unitByPath.get(path);
  if (unit?.kind === "skill" || unit?.kind === "command") {
    return normalizeIdPart(unit.name);
  }
  for (const [dir, slug] of skillDirs) {
    if (path === dir || path.startsWith(`${dir}/`)) {
      return slug;
    }
  }
  const skillMatch = /(?:^|\/)(?:skills|\.agent\/skills|\.agents\/skills)(?:\/[^/]+)*\/([^/]+)\/(?:SKILL\.md|[^/]+)$/i.exec(path);
  if (skillMatch?.[1]) {
    return normalizeIdPart(skillMatch[1]);
  }
  const promptMatch = /(?:^|\/)(?:prompts|playbooks)\/([^/]+)\.(?:md|txt)$/i.exec(path);
  if (promptMatch?.[1]) {
    return normalizeIdPart(promptMatch[1]);
  }
  const commandMatch = /(?:^|\/)(?:commands|\.gemini\/commands)\/([^/]+)(?:\.[^/]+)?$/i.exec(path);
  if (commandMatch?.[1]) {
    return normalizeIdPart(commandMatch[1]);
  }
  return "platform-overlay";
}

function normalizeIdPart(value: string): string {
  const normalized = value.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!normalized) throw new Error("Entity identifier part cannot be empty");
  return normalized;
}
function comparePath(left: string, right: string): number { return left < right ? -1 : left > right ? 1 : 0; }

async function readGitArchive(sourceTarPath: string, manifest: SnapshotManifest): Promise<Map<string, Buffer>> {
  const reader = new TarArchiveReader(createReadStream(sourceTarPath));
  const expected = new Map(manifest.files.map((file) => [file.path, file]));
  const excluded = new Set(manifest.excluded_files.map((file) => file.path));
  const files = new Map<string, Buffer>();
  let paxPath: string | undefined;
  let paxLinkPath: Buffer | undefined;
  let globalPaxPath: string | undefined;
  let globalPaxLinkPath: Buffer | undefined;
  let longPath: string | undefined;
  while (true) {
    const header = await reader.readExactly(512);
    if (!header) break;
    if (header.every((byte) => byte === 0)) break;
    const type = String.fromCharCode(header[156] ?? 0);
    const size = parseTarNumber(header.subarray(124, 136));
    if (type === "x" || type === "g" || type === "L") {
      const metadata = await reader.readExactly(size);
      if (!metadata) throw new Error("Source tar ended inside an extended header");
      if (type === "x" || type === "g") {
        const attributes = parsePaxAttributes(metadata);
        if (type === "g") {
          globalPaxPath = attributes.path ?? globalPaxPath;
          globalPaxLinkPath = attributes.linkpath ?? globalPaxLinkPath;
        } else {
          paxPath = attributes.path ?? paxPath;
          paxLinkPath = attributes.linkpath ?? paxLinkPath;
        }
      }
      if (type === "L") longPath = metadata.toString("utf8").replace(/[\0\n]+$/g, "");
      await reader.skip(tarPadding(size));
      continue;
    }
    const path = archiveEntryPath(header, paxPath ?? longPath ?? globalPaxPath);
    const linkPath = paxLinkPath ?? globalPaxLinkPath;
    paxPath = undefined;
    paxLinkPath = undefined;
    longPath = undefined;
    if (type === "5") {
      await reader.skip(size + tarPadding(size));
      continue;
    }
    const isLink = type === "2";
    const isRegular = type === "0" || type === "\0" || type === "7";
    if (!isLink && !isRegular) throw new Error(`Unsupported Git archive entry type '${type}' for '${path}'`);
    validateTarPath(path);
    if (files.has(path)) throw new Error(`Source tar contains duplicate file '${path}'`);
    const record = expected.get(path);
    if (!record && !excluded.has(path)) throw new Error(`Source tar contains unmanifested file '${path}'`);
    if (record) {
      const manifestIsSymlink = record.git_mode === "120000";
      if (manifestIsSymlink !== isLink || (!manifestIsSymlink && !isRegular)) {
        throw new Error(`Snapshot file type mismatch for '${path}': tar typeflag '${type}' disagrees with manifest git_mode '${record.git_mode}'`);
      }
      if (!manifestIsSymlink) {
        const archiveExecutable = (parseTarNumber(header.subarray(100, 108)) & 0o111) !== 0;
        const manifestExecutable = record.git_mode === "100755";
        if (archiveExecutable !== manifestExecutable) {
          throw new Error(`Snapshot file executable mode mismatch for '${path}': tar mode disagrees with manifest git_mode '${record.git_mode}'`);
        }
      }
    }
    const linkBytes = isLink ? linkPath ?? readTarBytes(header, 157, 100) : undefined;
    if (record) {
      const content = linkBytes ?? await reader.readExactly(size);
      if (!content) throw new Error(`Source tar ended while reading '${path}'`);
      if (isLink) await reader.skip(size + tarPadding(size));
      else await reader.skip(tarPadding(size));
      if (content.byteLength !== record.byte_size || sha256(content) !== record.sha256) throw new Error(`Snapshot content hash mismatch for '${path}'`);
      files.set(path, content);
    } else {
      await reader.skip(size + tarPadding(size));
    }
  }
  for (const path of expected.keys()) if (!files.has(path)) throw new Error(`Source tar is missing manifest file '${path}'`);
  return files;
}

class TarArchiveReader {
  private readonly iterator: AsyncIterator<Buffer>;
  private buffer: Buffer<ArrayBufferLike> = Buffer.alloc(0);
  private ended = false;

  constructor(stream: NodeJS.ReadableStream) { this.iterator = (stream as AsyncIterable<Buffer>)[Symbol.asyncIterator](); }

  async readExactly(size: number): Promise<Buffer | null> {
    if (size === 0) return Buffer.alloc(0);
    while (this.buffer.byteLength < size && !this.ended) {
      const next = await this.iterator.next();
      if (next.done) { this.ended = true; break; }
      this.buffer = this.buffer.byteLength ? Buffer.concat([this.buffer, next.value]) : next.value;
    }
    if (this.buffer.byteLength < size) {
      if (this.buffer.byteLength === 0) return null;
      throw new Error("Source tar ended mid-record");
    }
    const result = this.buffer.subarray(0, size);
    this.buffer = this.buffer.subarray(size);
    return result;
  }

  async skip(size: number): Promise<void> {
    let remaining = size;
    while (remaining > 0) {
      const chunk = await this.readExactly(Math.min(64 * 1024, remaining));
      if (!chunk) throw new Error("Source tar ended while skipping an entry");
      remaining -= chunk.byteLength;
    }
  }
}

function archiveEntryPath(header: Buffer, extendedPath?: string): string {
  if (extendedPath) return extendedPath;
  const name = readTarString(header, 0, 100);
  const prefix = readTarString(header, 345, 155);
  return prefix ? `${prefix}/${name}` : name;
}
function readTarString(header: Buffer, start: number, length: number): string {
  return readTarBytes(header, start, length).toString("utf8");
}
function readTarBytes(header: Buffer, start: number, length: number): Buffer {
  const value = header.subarray(start, start + length);
  const nul = value.indexOf(0);
  return value.subarray(0, nul < 0 ? value.length : nul);
}
function parseTarNumber(field: Buffer): number {
  if (field[0]! & 0x80) {
    let value = BigInt(field[0]! & 0x7f);
    for (const byte of field.subarray(1)) value = (value << 8n) | BigInt(byte);
    const converted = Number(value);
    if (!Number.isSafeInteger(converted)) throw new Error("Source tar contains an unsafe numeric field");
    return converted;
  }
  const text = field.toString("ascii").replace(/\0.*$/s, "").trim();
  if (!text) return 0;
  const value = Number.parseInt(text, 8);
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("Source tar contains an invalid numeric field");
  return value;
}
function parsePaxAttributes(metadata: Buffer): { path?: string; linkpath?: Buffer } {
  let path: string | undefined;
  let linkpath: Buffer | undefined;
  let offset = 0;
  while (offset < metadata.length) {
    const separator = metadata.indexOf(0x20, offset);
    if (separator < 0) throw new Error("Source tar contains a malformed PAX record");
    const lengthText = metadata.subarray(offset, separator).toString("ascii");
    if (!/^\d+$/.test(lengthText)) throw new Error("Source tar contains an invalid PAX record length");
    const length = Number.parseInt(lengthText, 10);
    const recordEnd = offset + length;
    if (!Number.isSafeInteger(length) || length <= 0 || recordEnd > metadata.length || recordEnd <= separator + 1 || metadata[recordEnd - 1] !== 0x0a) {
      throw new Error("Source tar contains an invalid PAX record length");
    }
    const field = metadata.subarray(separator + 1, recordEnd - 1);
    const equals = field.indexOf(0x3d);
    if (equals >= 0) {
      const key = field.subarray(0, equals).toString("ascii");
      const value = field.subarray(equals + 1);
      if (key === "path") path = value.toString("utf8");
      if (key === "linkpath") linkpath = Buffer.from(value);
    }
    offset = recordEnd;
  }
  return { ...(path === undefined ? {} : { path }), ...(linkpath === undefined ? {} : { linkpath }) };
}
function tarPadding(size: number): number { return (512 - (size % 512)) % 512; }
function validateTarPath(path: string): void {
  if (!path || path.startsWith("/") || path.includes("\\") || path.split("/").some((segment) => segment === "" || segment === "." || segment === "..")) {
    throw new Error(`Source tar contains unsafe path '${path}'`);
  }
}
