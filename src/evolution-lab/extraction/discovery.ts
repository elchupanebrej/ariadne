import { createHash } from "node:crypto";
import { posix } from "node:path";
import { z } from "zod";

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

export const NormalizedRelativePathSchema = z.string().min(1).refine((path) => {
  if (path.startsWith("/") || path.startsWith("\\") || path.includes("\\")) return false;
  return !path.split("/").some((segment) => segment === "" || segment === "." || segment === "..");
}, "Must be a normalized repository-relative POSIX path");

const DiscoveredUnitSchema = z.object({
  unit_id: z.string().regex(/^disc:[a-z0-9_-]+:[a-z0-9_-]+:[a-z0-9_.-]+$/),
  framework_slug: z.string().min(1),
  kind: z.enum(DISCOVERED_UNIT_KINDS),
  name: z.string().min(1),
  primary_path: NormalizedRelativePathSchema,
  associated_paths: z.array(NormalizedRelativePathSchema),
  adapter_hint: z.string().min(1),
  content_hashes: z.record(NormalizedRelativePathSchema, z.string().regex(/^[a-f0-9]{64}$/)),
  metadata: z.record(z.string(), z.unknown()),
}).strict();

export const DiscoveryManifestSchema = z.object({
  framework_slug: z.string().min(1),
  commit_sha: z.string().regex(/^[a-f0-9]{40}$/),
  units: z.array(DiscoveredUnitSchema),
  total_files_scanned: z.number().int().min(0),
  unrecognized_files: z.array(NormalizedRelativePathSchema),
  discovered_at: z.string().datetime({ offset: true }),
}).strict();

export type DiscoveredUnitKind = (typeof DISCOVERED_UNIT_KINDS)[number];
export type DiscoveredUnit = z.infer<typeof DiscoveredUnitSchema>;
export type DiscoveryManifest = z.infer<typeof DiscoveryManifestSchema>;

export interface DiscoverUnitsInput {
  frameworkSlug: string;
  commitSha: string;
  adapterHint: string;
  files: ReadonlyMap<string, string | Buffer>;
  discoveredAt?: string;
}

interface ClassifiedFile {
  path: string;
  kind: DiscoveredUnitKind;
  groupingPath: string;
  name: string;
  priority: number;
}

/** Catalogs recognizable harness files without checking a repository out. */
export function discoverUnits(input: DiscoverUnitsInput): DiscoveryManifest {
  const frameworkSlug = slug(input.frameworkSlug);
  if (!/^[a-f0-9]{40}$/.test(input.commitSha)) throw new Error("commitSha must be a 40-character lowercase hexadecimal SHA");
  if (!input.adapterHint.trim()) throw new Error("adapterHint must not be empty");

  const sortedFiles = [...input.files.entries()].sort(([left], [right]) => comparePath(left, right));
  const groups = new Map<string, ClassifiedFile[]>();
  const unrecognizedFiles: string[] = [];
  for (const [path] of sortedFiles) {
    const normalizedPath = NormalizedRelativePathSchema.parse(path);
    const classification = classifyFile(normalizedPath);
    if (!classification) {
      unrecognizedFiles.push(normalizedPath);
      continue;
    }
    const key = `${classification.kind}:${classification.groupingPath}`;
    const entry = { path: normalizedPath, ...classification };
    const group = groups.get(key) ?? [];
    group.push(entry);
    groups.set(key, group);
  }

  const units = [...groups.values()].map((members) => {
    members.sort((left, right) => left.priority - right.priority || comparePath(left.path, right.path));
    const primary = members[0]!;
    const unitName = sanitizeUnitName(primary.name);
    const unitId = `disc:${frameworkSlug}:${primary.kind}:${unitName}`;
    const contentHashes = Object.fromEntries(members.map(({ path }) => [path, sha256(input.files.get(path)!)]));
    const primaryContent = input.files.get(primary.path);
    const metadata = primary.kind === "skill" && typeof primaryContent === "string" ? parseSkillMetadata(primaryContent) : {};
    return DiscoveredUnitSchema.parse({
      unit_id: unitId,
      framework_slug: frameworkSlug,
      kind: primary.kind,
      name: primary.name,
      primary_path: primary.path,
      associated_paths: members.filter((file) => file.path !== primary.path).map((file) => file.path),
      adapter_hint: input.adapterHint,
      content_hashes: contentHashes,
      metadata,
    });
  }).sort((left, right) => comparePath(left.primary_path, right.primary_path));

  return DiscoveryManifestSchema.parse({
    framework_slug: frameworkSlug,
    commit_sha: input.commitSha,
    units,
    total_files_scanned: sortedFiles.length,
    unrecognized_files: unrecognizedFiles,
    discovered_at: input.discoveredAt ?? new Date().toISOString(),
  });
}

function classifyFile(path: string): Omit<ClassifiedFile, "path"> | undefined {
  const segments = path.split("/");
  const basename = segments.at(-1) ?? path;
  const lower = path.toLowerCase();
  const parent = posix.dirname(path);

  if ((/skill\.md$/i.test(basename) || basename.toLowerCase() === "prompt.txt") && /(^|\/)skills\//i.test(path)) {
    const skillDirectory = parent;
    const skillName = posix.basename(skillDirectory) || basename.replace(/\.[^.]+$/, "");
    return { kind: "skill", groupingPath: skillDirectory, name: skillName, priority: basename.toLowerCase() === "skill.md" ? 0 : 1 };
  }
  if (/(^|\/)(prompts|playbooks)\//i.test(path) && /\.(md|txt)$/i.test(basename)) {
    return { kind: "skill", groupingPath: path, name: basename.replace(/\.[^.]+$/, ""), priority: 0 };
  }
  if (/(^|\/)commands\//i.test(path) || /^\.gemini\/commands\//i.test(path)) {
    return { kind: "command", groupingPath: path, name: basename.replace(/\.[^.]+$/, ""), priority: 0 };
  }
  if (/(^|\/)(roles|agents|subagents)\//i.test(path)) {
    return { kind: "agent_definition", groupingPath: path, name: basename.replace(/\.[^.]+$/, ""), priority: 0 };
  }
  if (/(^|\/)workflows?\//i.test(path) || basename.toLowerCase() === "pstack.yaml") {
    return { kind: "workflow", groupingPath: path, name: basename.replace(/\.[^.]+$/, ""), priority: 0 };
  }
  if (/(^|\/)(policies|policy|rules|hooks)\//i.test(path) || basename.toLowerCase() === "agents.md") {
    return { kind: "policy", groupingPath: path, name: basename.replace(/\.[^.]+$/, ""), priority: 0 };
  }
  if (/(^|\/)scripts?\//i.test(path) && /\.(sh|bash|mjs|cjs|js|ts|py|ps1)$/i.test(basename)) {
    return { kind: "script", groupingPath: path, name: basename.replace(/\.[^.]+$/, ""), priority: 0 };
  }
  if (/^(package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|pyproject\.toml|requirements(?:-[^/]*)?\.txt|Cargo\.toml|go\.mod)$/i.test(basename)) {
    return { kind: "dependency", groupingPath: path, name: basename.replace(/\.[^.]+$/, ""), priority: 0 };
  }
  if (/(^|\/)(settings|config|configuration)\//i.test(path) || /(^|\/)(config|settings)\.(json|ya?ml|toml)$/i.test(path)) {
    return { kind: "configuration", groupingPath: path, name: basename.replace(/\.[^.]+$/, ""), priority: 0 };
  }
  return undefined;
}

function parseSkillMetadata(content: string): Record<string, unknown> {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content);
  if (!match) return {};
  const metadata: Record<string, unknown> = {};
  for (const line of match[1]!.split(/\r?\n/)) {
    const field = /^([A-Za-z0-9_-]+):\s*(.*?)\s*$/.exec(line);
    if (field) metadata[field[1]!] = field[2]!.replace(/^['"]|['"]$/g, "");
  }
  return metadata;
}

function sanitizeUnitName(name: string): string {
  const result = name.toLowerCase().replace(/[^a-z0-9_.-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!result) throw new Error(`Could not derive a stable unit name from '${name}'`);
  return result;
}

function slug(value: string): string {
  const result = value.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!result) throw new Error("frameworkSlug must contain at least one letter or digit");
  return result;
}

function sha256(content: string | Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

function comparePath(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
