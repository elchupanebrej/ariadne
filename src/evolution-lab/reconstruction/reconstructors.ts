import { createHash } from "node:crypto";
import { z } from "zod";
import { NormalizedRelativePathSchema } from "../ingestion/manifest.js";
import { CanonicalIRDocumentSchema, type CanonicalIRDocument } from "../metamodel/schema.js";
import { sliceSourceFile } from "../extraction/pipeline.js";

export const RECONSTRUCTOR_VERSION = "1.0.0" as const;

export type ReconstructionTargetFormat = "native" | "portable-skills";
export type ReconstructedContentEncoding = "utf8" | "base64";

export interface ReconstructedFile {
  path: string;
  content: string;
  content_encoding: ReconstructedContentEncoding;
  content_hash: string;
  byte_length: number;
  component_ids: string[];
  remainder_slice_ids: string[];
  executable?: boolean;
  git_mode?: "100644" | "100755" | "120000";
}

export interface ReconstructionPackage {
  framework_id: string;
  commit_sha: string;
  target_format: ReconstructionTargetFormat;
  generator_version: typeof RECONSTRUCTOR_VERSION;
  files: ReconstructedFile[];
  total_bytes: number;
  generated_at: string;
}

export const ReconstructedFileSchema = z.object({
  path: NormalizedRelativePathSchema,
  content: z.string(),
  content_encoding: z.enum(["utf8", "base64"]),
  content_hash: z.string().regex(/^[a-f0-9]{64}$/),
  byte_length: z.number().int().nonnegative(),
  component_ids: z.array(z.string()),
  remainder_slice_ids: z.array(z.string()),
  executable: z.boolean().optional(),
  git_mode: z.enum(["100644", "100755", "120000"]).optional(),
}).strict();

export const ReconstructionPackageSchema = z.object({
  framework_id: z.string().min(1),
  commit_sha: z.string().regex(/^[a-f0-9]{40}$/),
  target_format: z.enum(["native", "portable-skills"]),
  generator_version: z.literal(RECONSTRUCTOR_VERSION),
  files: z.array(ReconstructedFileSchema).min(1),
  total_bytes: z.number().int().nonnegative(),
  generated_at: z.string().datetime({ offset: true }),
}).strict();

/** Restores a native source tree from its pinned source snapshot without normalizing bytes. */
export class NativeReconstructor {
  reconstruct(
    inputDocument: CanonicalIRDocument,
    sourceFiles: ReadonlyMap<string, string | Buffer>,
    sourceModes: ReadonlyMap<string, "100644" | "100755" | "120000"> = new Map(),
  ): ReconstructionPackage {
    const document = CanonicalIRDocumentSchema.parse(inputDocument);
    const componentIdsByPath = groupIdsByPath(
      document.component_definitions.map((component) => [component.provenance.file_path, component.id]),
    );
    const remainderIdsByPath = groupIdsByPath(
      document.remainder.slices.map((slice) => [slice.source_reference.file_path, slice.id]),
    );
    const normalizedFiles = [...sourceFiles.entries()].map(([path, content]) => {
      const safePath = NormalizedRelativePathSchema.parse(path);
      const bytes = Buffer.isBuffer(content) ? Buffer.from(content) : Buffer.from(content, "utf8");
      const decoded = bytes.toString("utf8");
      const contentEncoding: ReconstructedContentEncoding = Buffer.from(decoded, "utf8").equals(bytes)
        ? "utf8"
        : "base64";
      const reconstructedContent = contentEncoding === "utf8" ? decoded : bytes.toString("base64");
      return {
        path: safePath,
        content: reconstructedContent,
        content_encoding: contentEncoding,
        content_hash: sha256(bytes),
        byte_length: bytes.byteLength,
        component_ids: componentIdsByPath.get(safePath) ?? [],
        remainder_slice_ids: remainderIdsByPath.get(safePath) ?? [],
        ...(sourceModes.has(safePath) ? { git_mode: sourceModes.get(safePath)! } : {}),
        bytes,
      };
    });
    normalizedFiles.sort((left, right) => comparePath(left.path, right.path));
    if (normalizedFiles.length === 0) throw new Error("Native reconstruction requires at least one source file");

    const sourcePaths = new Set(normalizedFiles.map((file) => file.path));
    for (const component of document.component_definitions) {
      if (!sourcePaths.has(component.provenance.file_path)) {
        throw new Error(`Native reconstruction is missing source file '${component.provenance.file_path}' for component '${component.id}'`);
      }
      const source = normalizedFiles.find((file) => file.path === component.provenance.file_path)!;
      const sourceBytes = source.bytes;
      const sourceText = sourceBytes.toString("utf8");
      if (!Buffer.from(sourceText, "utf8").equals(sourceBytes)) {
        throw new Error(`Component '${component.id}' references binary content that cannot be reconstructed as a source declaration`);
      }
      const { start, end } = component.provenance.line_range;
      if (sliceSourceFile(sourceText, source.path, start, end).content_hash !== component.provenance.content_hash) {
        throw new Error(`Component '${component.id}' provenance does not match source file '${source.path}'`);
      }
    }
    for (const slice of document.remainder.slices) {
      const file = normalizedFiles.find((candidate) => candidate.path === slice.source_reference.file_path);
      if (!file) {
        throw new Error(`Native reconstruction is missing source file '${slice.source_reference.file_path}' for remainder '${slice.id}'`);
      }
      verifyRemainderSourceSlice(slice, file.bytes);
    }

    const files: ReconstructedFile[] = normalizedFiles.map(({ bytes: _bytes, ...file }) => file);
    return {
      framework_id: document.framework.id,
      commit_sha: document.framework_version.commit_sha,
      target_format: "native",
      generator_version: RECONSTRUCTOR_VERSION,
      files,
      total_bytes: normalizedFiles.reduce((total, file) => total + file.byte_length, 0),
      generated_at: new Date().toISOString(),
    };
  }
}

/** Compiles IR components and exact remainder slices into portable Agent Skills files. */
export class PortableSkillsReconstructor {
  reconstruct(inputDocument: CanonicalIRDocument): ReconstructionPackage {
    const document = CanonicalIRDocumentSchema.parse(inputDocument);
    let skills = document.skills.length > 0
      ? [...document.skills]
      : [{ id: `skill:${document.framework.slug}:root`, framework_id: document.framework.id, name: document.framework.name, slug: "root", description: document.framework.description }];

    const pathSlugs = new Set<string>();
    for (const component of document.component_definitions) {
      const slug = skillSlugFromPath(component.provenance.file_path);
      if (slug) pathSlugs.add(slug);
    }
    for (const slice of document.remainder.slices) {
      const slug = skillSlugFromPath(slice.source_reference.file_path);
      if (slug) pathSlugs.add(slug);
    }

    const hadSingleGenericSkill = skills.length <= 1 && (skills[0]?.slug === "root" || skills[0]?.slug === "hybrid");
    if (pathSlugs.size > 1 && hadSingleGenericSkill) {
      const frameworkSlug = document.framework.slug;
      skills = [...pathSlugs].sort().map((slug) => ({
        id: `skill:${frameworkSlug}:${slug}`,
        framework_id: document.framework.id,
        name: slug,
        slug,
        description: `Modular capability: ${slug}`,
      }));
    }

    const ownerByComponentId = new Map<string, string>();
    for (const version of document.skill_versions) {
      for (const componentId of version.component_ids) {
        if (!hadSingleGenericSkill || pathSlugs.size <= 1) {
          ownerByComponentId.set(componentId, version.skill_id);
        }
      }
    }
    for (const component of document.component_definitions) {
      if (ownerByComponentId.has(component.id)) continue;
      const pathSlug = skillSlugFromPath(component.provenance.file_path);
      const pathOwner = pathSlug ? skills.find((skill) => skill.slug.toLowerCase() === pathSlug) : undefined;
      ownerByComponentId.set(component.id, pathOwner?.id ?? skills[0]!.id);
    }
    const files: ReconstructedFile[] = [];
    const assignedRemainders = new Set<string>();

    for (const skill of skills) {
      const components = document.component_definitions.filter((component) => ownerByComponentId.get(component.id) === skill.id);
      const slug = safeSlug(skill.slug || skill.name);
      const skillRemainders = document.remainder.slices.filter((slice) => {
        if (assignedRemainders.has(slice.id)) return false;
        const sourceSlug = skillSlugFromPath(slice.source_reference.file_path);
        return sourceSlug === undefined ? (skills.length === 1 || skill === skills[0]) : (sourceSlug === slug);
      });
      if (components.length === 0 && skillRemainders.length === 0) continue;
      for (const slice of skillRemainders) assignedRemainders.add(slice.id);
      const remainderIds = skillRemainders.map((slice) => slice.id);
      const skillPath = `.agents/skills/${slug}/SKILL.md`;
      const skillContent = renderPortableSkill({
        name: slug,
        description: skill.description || `Portable execution guide derived from ${skill.name}.`,
        frameworkName: document.framework.name,
        components,
        remainders: skillRemainders,
      });
      files.push(makeFile(skillPath, skillContent, components.map((component) => component.id), remainderIds));

      for (const component of components) {
        if (component.dimension !== "Operations") continue;
        const attributes = component.attributes as { command_template?: string; tool_name?: string };
        const scriptBody = operationScriptBody(attributes);
        if (scriptBody === undefined) continue;
        const scriptName = safeSlug(component.name || component.id.split(":").at(-1) || "operation");
        const scriptPath = `.agents/skills/${slug}/scripts/${scriptName}.sh`;
        files.push(makeFile(scriptPath, scriptBody, [component.id], [], true));
      }
    }

    // Remainder slices can exist at repository scope without a specific SkillVersion.
    const unassignedRemainders = document.remainder.slices.filter((slice) => !assignedRemainders.has(slice.id));
    if (unassignedRemainders.length > 0) {
      const target = files.find((file) => file.path.endsWith("/SKILL.md"));
      if (!target) throw new Error("Portable reconstruction could not place repository-level remainder content");
      const suffix = renderPreservedRemainders(unassignedRemainders);
      target.content += suffix;
      target.content_hash = sha256(target.content);
      target.byte_length = Buffer.byteLength(target.content, "utf8");
      target.remainder_slice_ids.push(...unassignedRemainders.map((slice) => slice.id));
    }

    const uniquePaths = new Set<string>();
    for (const file of files) {
      NormalizedRelativePathSchema.parse(file.path);
      if (uniquePaths.has(file.path)) throw new Error(`Portable reconstruction generated duplicate path '${file.path}'`);
      uniquePaths.add(file.path);
    }
    files.sort((left, right) => comparePath(left.path, right.path));
    for (const component of document.component_definitions) {
      if (!files.some((file) => file.component_ids.includes(component.id))) {
        throw new Error(`Portable reconstruction could not assign component '${component.id}' to a skill`);
      }
    }

    return {
      framework_id: document.framework.id,
      commit_sha: document.framework_version.commit_sha,
      target_format: "portable-skills",
      generator_version: RECONSTRUCTOR_VERSION,
      files,
      total_bytes: files.reduce((total, file) => total + file.byte_length, 0),
      generated_at: new Date().toISOString(),
    };
  }
}

export interface RenderPortableSkillInput {
  name: string;
  description: string;
  frameworkName: string;
  components: CanonicalIRDocument["component_definitions"];
  remainders: CanonicalIRDocument["remainder"]["slices"];
  modes?: Array<{
    name: string;
    description: string;
    default?: boolean;
    condition_predicate?: string;
  }>;
}

export function renderPortableSkill(input: RenderPortableSkillInput): string {
  const dimensions = [...new Set(input.components.map((component) => component.dimension))];
  const tools = [...new Set(input.components.flatMap((component) => {
    if (component.dimension !== "Operations") return [];
    const attributes = component.attributes as { tool_name?: string };
    return attributes.tool_name ? [attributes.tool_name] : [];
  }))];
  const frontmatter = [
    "---",
    `name: ${yamlString(input.name)}`,
    `description: ${yamlString(input.description || `Portable execution guide from ${input.frameworkName}.`)}`,
    'version: "1.0.0"',
    ...(input.modes && input.modes.length > 0
      ? [
          "modes:",
          ...input.modes.flatMap((mode) => [
            `  - name: ${yamlString(mode.name)}`,
            `    description: ${yamlString(mode.description)}`,
            ...(mode.default !== undefined ? [`    default: ${mode.default}`] : []),
            ...(mode.condition_predicate ? [`    condition_predicate: ${yamlString(mode.condition_predicate)}`] : []),
          ]),
        ]
      : []),
    "tools:",
    ...(tools.length > 0 ? tools.map((tool) => `  - ${yamlString(tool)}`) : ["  - \"shell\""]),
    "compatibility:",
    "  - claude-code",
    "  - gemini-cli",
    "  - opencode",
    `source_framework: ${yamlString(input.frameworkName)}`,
    "canonical_basis_dimensions:",
    ...(dimensions.length > 0 ? dimensions.map((dimension) => `  - ${dimension}`) : ["  - Contracts"]),
    'portable_schema_version: "1.0.0"',
    "---",
  ].join("\n");
  const byDimension = (dimension: string) => input.components.filter((component) => component.dimension === dimension);
  const normative = [...byDimension("Contracts"), ...byDimension("Policies")]
    .map((component) => component.normative_statement || component.description)
    .filter(Boolean);
  const operations = byDimension("Operations").map((component) => {
    const attributes = component.attributes as { command_template?: string; tool_name?: string };
    return attributes.command_template?.trim() || attributes.tool_name || component.description || component.name;
  });
  const workflows = [...byDimension("Workflows"), ...byDimension("Traits"), ...byDimension("State")]
    .map((component) => component.description || component.normative_statement);
  const operationalArtifacts = [...byDimension("Artifacts"), ...byDimension("Adapters")]
    .map((component) => `${component.name}: ${component.description || component.normative_statement}`);
  const policies = byDimension("Policies").flatMap((component) => {
    const attributes = component.attributes as { rules?: string[] };
    return attributes.rules?.length ? attributes.rules : [component.normative_statement];
  });
  const verification = byDimension("Verification").flatMap((component) => {
    const attributes = component.attributes as { pass_criteria?: string[]; assertion_rules?: string[] };
    return [...(attributes.pass_criteria ?? []), ...(attributes.assertion_rules ?? [])].filter(Boolean);
  });
  const overview = input.description.trim() || `Portable execution guide derived from ${input.frameworkName}.`;
  return [
    frontmatter,
    "",
    `# ${titleCase(input.name)}`,
    "",
    "## Overview",
    overview,
    "",
    "## Normative Contracts",
    ...renderList(normative, "No explicit normative contracts were extracted."),
    "",
    "## Operational Actions",
    ...renderList(operations, "Use the scripts in this skill package for available operations."),
    ...operationalArtifacts.map((artifact) => `- ${artifact}`),
    "",
    "## Workflow Procedures",
    ...renderList(workflows, "Follow the extracted procedures for this skill."),
    "",
    "## Safety Policies & Guardrails",
    ...renderList(policies, "Preserve the source framework safety boundaries."),
    "",
    "## Verification Oracles",
    ...renderList(verification, "Verify that the task outcome satisfies its stated contract."),
    "",
    "## Canonical Component References",
    ...renderList(input.components.map((component) => component.id), "No canonical components were extracted."),
    ...(input.remainders.length > 0 ? ["", renderPreservedRemainders(input.remainders)] : []),
    "",
  ].join("\n");
}

function renderPreservedRemainders(
  remainders: CanonicalIRDocument["remainder"]["slices"],
): string {
  return [
    "## Preserved Remainder",
    ...remainders.flatMap((slice) => {
      const isBinary = slice.content_encoding === "base64";
      const content = isBinary ? slice.raw_content : slice.raw_content;
      const fence = safeFence(content);
      return [
        "",
        `### ${slice.source_reference.file_path}`,
        ...(isBinary ? ["Binary source bytes are preserved in base64 encoding:", ""] : []),
        `${fence}${isBinary ? "text" : "text"}`,
        content,
        fence,
      ];
    }),
  ].join("\n");
}

function operationScriptBody(attributes: { command_template?: string; tool_name?: string }): string | undefined {
  const command = attributes.command_template;
  if (command && command.trim().length > 0) return `#!/bin/sh\nset -eu\n\n${command}${command.endsWith("\n") ? "" : "\n"}`;
  if (attributes.tool_name) return `#!/bin/sh\nset -eu\n\nexec ${shellQuote(attributes.tool_name)} "$@"\n`;
  return undefined;
}

function makeFile(path: string, content: string, componentIds: string[], remainderIds: string[], executable = false): ReconstructedFile {
  return {
    path,
    content,
    content_encoding: "utf8",
    content_hash: sha256(content),
    byte_length: Buffer.byteLength(content, "utf8"),
    component_ids: [...new Set(componentIds)],
    remainder_slice_ids: [...new Set(remainderIds)],
    ...(executable ? { executable: true } : {}),
  };
}

function renderList(items: string[], emptyMessage: string): string[] {
  return items.length > 0 ? items.map((item) => `- ${item}`) : [`- ${emptyMessage}`];
}

function safeFence(content: string): string {
  const runs = content.match(/`+/g) ?? [];
  return "`".repeat(Math.max(3, ...runs.map((run) => run.length + 1)));
}

function safeSlug(value: string): string {
  const slug = value.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!slug) throw new Error("Cannot construct a portable skill path from an empty skill name");
  return slug;
}

function skillSlugFromPath(path: string): string | undefined {
  const match = /(?:^|\/)(?:skills|\.agent\/skills)(?:\/[^/]+)*\/([^/]+)\/(?:SKILL\.md|[^/]+)$/i.exec(path);
  return match?.[1]?.toLowerCase();
}

function yamlString(value: string): string {
  return JSON.stringify(value);
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

function titleCase(value: string): string {
  return value.split(/[-_]+/).filter(Boolean).map((part) => `${part[0]!.toUpperCase()}${part.slice(1)}`).join(" ");
}

function verifyRemainderSourceSlice(
  slice: CanonicalIRDocument["remainder"]["slices"][number],
  sourceBytes: Buffer,
): void {
  if (slice.content_encoding === "base64") {
    const sliceBytes = Buffer.from(slice.raw_content, "base64");
    if (sliceBytes.toString("base64") !== slice.raw_content || sha256(sliceBytes) !== slice.source_reference.content_hash) {
      throw new Error(`Remainder '${slice.id}' has invalid base64 content or content hash`);
    }
    if (sourceBytes.length !== sliceBytes.length || !sourceBytes.equals(sliceBytes)) {
      throw new Error(`Remainder '${slice.id}' does not match its source file bytes`);
    }
    return;
  }

  const sourceText = sourceBytes.toString("utf8");
  if (!Buffer.from(sourceText, "utf8").equals(sourceBytes)) {
    throw new Error(`Remainder '${slice.id}' references a non-UTF-8 source file without base64 encoding`);
  }
  const { start, end } = slice.source_reference.line_range;
  const sourceSlice = sliceSourceFile(sourceText, slice.source_reference.file_path, start, end);
  if (sourceSlice.raw_text !== slice.raw_content || sourceSlice.content_hash !== slice.source_reference.content_hash) {
    throw new Error(`Remainder '${slice.id}' does not match its source file content or hash`);
  }
}

function groupIdsByPath(entries: ReadonlyArray<readonly [string, string]>): Map<string, string[]> {
  const grouped = new Map<string, string[]>();
  for (const [path, id] of entries) {
    const ids = grouped.get(path) ?? [];
    ids.push(id);
    grouped.set(path, ids);
  }
  return grouped;
}

function sha256(content: string | Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

function comparePath(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
