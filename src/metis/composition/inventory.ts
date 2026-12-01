import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { basename } from "node:path";
import { computeCanonicalDigest, computeRawDigest } from "./canonical-serialization.js";
import { resolveSnapshotManifestPath, resolveSnapshotSourceTarPath } from "../ingestion/storage.js";
import type {
  DiscoveredCommand,
  DiscoveredSkill,
  ExcludedPath,
  InventoryFileRecord,
  SourceInventory,
  SourceRegistration,
  SourceRevision,
} from "./types.js";

export class InventoryError extends Error {
  constructor(message: string, readonly code: "SNAPSHOT_NOT_FOUND" | "CORRUPTED_SNAPSHOT" | "INCOMPLETE_SCOPE" = "CORRUPTED_SNAPSHOT") {
    super(message);
    this.name = "InventoryError";
  }
}

export function isAtomizationSourceUnit(file: InventoryFileRecord): boolean {
  return file.kind === "command" || file.kind === "rule" || file.kind === "support_asset" || file.kind === "config";
}

export function sourceUnitRef(frameworkId: string, path: string): string {
  return `source_unit:${frameworkId}:${path}`;
}

interface ManifestEntry {
  path: string;
  byte_size: number;
  sha256: string;
  git_mode: string;
  link_target?: string;
}

interface RawSnapshotManifest {
  manifest_version: string;
  framework_id: string;
  framework_slug: string;
  commit_sha: string;
  tree_hash: string;
  source_url?: string;
  resolved_ref?: string;
  files: ManifestEntry[];
}

function extractSkillName(path: string): string {
  const parts = path.split("/");
  const skillMdIdx = parts.lastIndexOf("SKILL.md");
  if (skillMdIdx > 0) {
    return parts[skillMdIdx - 1];
  }
  return basename(path, ".md");
}

function classifyFile(entry: ManifestEntry): {
  kind: "skill" | "command" | "rule" | "support_asset" | "config" | "excluded";
  reason?: string;
} {
  const p = entry.path;
  if (p.endsWith("SKILL.md")) {
    return { kind: "skill" };
  }
  if (p.includes("/commands/") || p.startsWith("commands/") || p.startsWith(".claude/commands/")) {
    return { kind: "command" };
  }
  if (p.includes("/rules/") || p.startsWith("rules/") || p.endsWith(".rule")) {
    return { kind: "rule" };
  }
  if (p.includes("/scripts/") || p.includes("/references/") || p.includes("/assets/")) {
    return { kind: "support_asset" };
  }
  if (p.endsWith("package.json") || p.endsWith("tsconfig.json") || p.startsWith(".changeset/")) {
    return { kind: "config", reason: "build_and_packaging_configuration" };
  }
  if (p.endsWith(".md") || p.endsWith(".txt") || p.endsWith(".json")) {
    return { kind: "excluded", reason: "documentation_or_support_meta" };
  }
  return { kind: "excluded", reason: "non_executable_source_content" };
}

export async function buildSourceInventory(
  source: SourceRegistration,
  storageRoot: string,
): Promise<{ revision: SourceRevision; inventory: SourceInventory }> {
  const manifestPath = resolveSnapshotManifestPath(storageRoot, source.framework_id, source.commit_sha);
  const tarPath = resolveSnapshotSourceTarPath(storageRoot, source.framework_id, source.commit_sha);

  let manifestBytes: Buffer;
  let tarBytes: Buffer;

  try {
    manifestBytes = await readFile(manifestPath);
  } catch (err: unknown) {
    throw new InventoryError(`Missing snapshot manifest at ${manifestPath}`, "SNAPSHOT_NOT_FOUND");
  }

  try {
    tarBytes = await readFile(tarPath);
  } catch (err: unknown) {
    throw new InventoryError(`Missing snapshot archive at ${tarPath}`, "SNAPSHOT_NOT_FOUND");
  }

  let rawManifest: RawSnapshotManifest;
  try {
    rawManifest = JSON.parse(manifestBytes.toString("utf8")) as RawSnapshotManifest;
  } catch (err: unknown) {
    throw new InventoryError(`Malformed snapshot manifest at ${manifestPath}: ${String(err)}`, "CORRUPTED_SNAPSHOT");
  }

  if (rawManifest.commit_sha !== source.commit_sha) {
    throw new InventoryError(
      `Manifest commit SHA mismatch: expected ${source.commit_sha}, found ${rawManifest.commit_sha}`,
      "CORRUPTED_SNAPSHOT",
    );
  }

  const manifestDigest = computeRawDigest(manifestBytes);
  const archiveDigest = computeRawDigest(tarBytes);

  const snapshotDigestHasher = createHash("sha256");
  snapshotDigestHasher.update(manifestDigest);
  snapshotDigestHasher.update(archiveDigest);
  const snapshotDigest = snapshotDigestHasher.digest("hex");

  const files: InventoryFileRecord[] = [];
  const skills: DiscoveredSkill[] = [];
  const commands: DiscoveredCommand[] = [];
  const exclusions: ExcludedPath[] = [];

  for (const entry of rawManifest.files) {
    const classification = classifyFile(entry);
    const record: InventoryFileRecord = {
      path: entry.path,
      kind: classification.kind,
      byte_size: entry.byte_size,
      sha256: entry.sha256,
      git_mode: entry.git_mode,
      exclusion_reason: classification.reason,
    };

    if (classification.kind === "skill") {
      const name = extractSkillName(entry.path);
      const skillId = `skill:${rawManifest.framework_slug}:${name}`;
      record.skill_id = skillId;
      skills.push({
        skill_id: skillId,
        name,
        primary_path: entry.path,
        sha256: entry.sha256,
        byte_size: entry.byte_size,
      });
    } else if (classification.kind === "command") {
      const cmdName = basename(entry.path, ".md");
      record.command_name = cmdName;
      commands.push({
        name: cmdName,
        primary_path: entry.path,
        sha256: entry.sha256,
        byte_size: entry.byte_size,
      });
    } else if (classification.kind === "excluded" || classification.kind === "config") {
      exclusions.push({
        path: entry.path,
        reason: classification.reason || "excluded_by_policy",
        byte_size: entry.byte_size,
        sha256: entry.sha256,
      });
    }

    files.push(record);
  }

  // Acceptance snapshot checks
  if (
    source.framework_id === "fmk:mattpocock-skills" &&
    source.commit_sha === "49dd158d1076134a641b33efb035946536778336"
  ) {
    if (skills.length !== 38 || files.length !== 190) {
      throw new InventoryError(
        `Matt Pocock snapshot expectation violated: expected 38 skills/190 entries, found ${skills.length} skills/${files.length} entries`,
        "INCOMPLETE_SCOPE",
      );
    }
  }

  if (
    (source.framework_id === "fmk:obra-superpowers" || source.framework_slug === "superpowers") &&
    source.commit_sha === "bb92a77741419a4ab5f06e711a283343f1ada0c3"
  ) {
    if (skills.length !== 15 || files.length !== 238) {
      throw new InventoryError(
        `Superpowers snapshot expectation violated: expected 15 skills/238 entries, found ${skills.length} skills/${files.length} entries`,
        "INCOMPLETE_SCOPE",
      );
    }
  }

  const inventorySummary = {
    framework_id: source.framework_id,
    commit_sha: source.commit_sha,
    total_files: files.length,
    skills_count: skills.length,
    commands_count: commands.length,
    files,
    skills,
    commands,
    exclusions,
  };

  const inventoryRoot = computeCanonicalDigest(inventorySummary, "ariadne.inventory");

  const inventory: SourceInventory = {
    ...inventorySummary,
    snapshot_inventory_root: inventoryRoot,
  };

  const revision: SourceRevision = {
    framework_id: source.framework_id,
    framework_slug: rawManifest.framework_slug,
    commit_sha: source.commit_sha,
    tree_hash: rawManifest.tree_hash,
    snapshot_digest: snapshotDigest,
    manifest_digest: manifestDigest,
    archive_digest: archiveDigest,
    discovery_config_version: "1.0.0",
    repository_locator: rawManifest.source_url || source.repository_locator || "",
    registered_aliases: source.registered_aliases || [],
  };

  return { revision, inventory };
}
