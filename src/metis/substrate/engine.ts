import { createHash } from "node:crypto";
import { readFile, readdir, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { basename, isAbsolute, join, resolve } from "node:path";
import {
  DEFAULT_METIS_STORAGE_DIR,
  resolveSubstrateDirectory,
  resolveSubstrateIndexPath,
  resolveSubstrateSkillDirectory,
  resolveSubstrateSkillsDirectory,
} from "../ingestion/storage.js";
import {
  MetisSubstrateIndexSchema,
  SUBSTRATE_INDEX_SCHEMA_VERSION,
  type MetisSubstrateIndex,
  type MetisSubstrateStats,
  type SubstrateSkillMode,
} from "./schema.js";
import {
  CanonicalIRDocumentSchema,
  type CanonicalIRDocument,
  type ComponentDefinition,
} from "../metamodel/schema.js";
import { analyzeSnapshotFiles } from "../extraction/decomposition.js";
import { type FrameworkSourceConfig } from "../registry/schema.js";

export interface MetisSubstrateOptions {
  storageRoot?: string;
  cwd?: string;
}

export interface DigestOptions {
  frameworkName?: string;
  commitSha?: string;
  modes?: SubstrateSkillMode[];
}

export interface DigestProposalResult {
  kind: "ariadne.substrate.digest-proposal";
  status: "proposal_only";
  accepted: false;
  framework_id: string;
  commit_sha: string;
  skill_ids: string[];
  component_count: number;
  duplicate_component_count: number;
  requested_modes?: SubstrateSkillMode[];
  proposal_document: CanonicalIRDocument;
}

/** @deprecated Use proposal_document only as unaccepted input to the composition coordinator. */
export type DigestResult = DigestProposalResult;

export interface MetisStatusSkillInfo {
  slug: string;
  name: string;
  version: string;
  source_frameworks: string[];
  component_count: number;
  has_physical_mirror: boolean;
  has_verification_suite: boolean;
}

export interface MetisStatusResult {
  storage_root: string;
  substrate_dir: string;
  index_file: string;
  skills_dir: string;
  stats: MetisSubstrateStats;
  skills: MetisStatusSkillInfo[];
}

/**
 * Computes a deterministic content hash for a component definition
 * to support content-addressed deduplication in the Metis Substrate.
 */
export function computeComponentContentHash(component: ComponentDefinition): string {
  const payload = [
    component.dimension,
    component.name,
    component.description,
    component.normative_statement ?? "",
    JSON.stringify(component.attributes),
  ].join("\0");
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

/**
 * Legacy substrate reader and deterministic proposal builder.
 *
 * This adapter can inspect historical index/files and derive proposal input from source.
 * It cannot accept or materialize new canonical state; that requires the composition
 * coordinator and generation activation authority.
 */
export class MetisSubstrateEngine {
  readonly cwd: string;
  readonly storageRoot: string;
  readonly substrateDir: string;
  readonly indexPath: string;
  readonly skillsDir: string;

  constructor(options: MetisSubstrateOptions = {}) {
    this.cwd = options.cwd ?? process.cwd();
    this.storageRoot = options.storageRoot
      ? isAbsolute(options.storageRoot)
        ? options.storageRoot
        : resolve(this.cwd, options.storageRoot)
      : resolve(this.cwd, DEFAULT_METIS_STORAGE_DIR);
    this.substrateDir = resolveSubstrateDirectory(this.storageRoot);
    this.indexPath = resolveSubstrateIndexPath(this.storageRoot);
    this.skillsDir = resolveSubstrateSkillsDirectory(this.storageRoot);
  }

  /**
   * Reads the legacy Metis Substrate index, returning an empty in-memory index when absent.
   */
  async loadIndex(): Promise<MetisSubstrateIndex> {
    if (!existsSync(this.indexPath)) {
      return this.createEmptyIndex();
    }
    try {
      const content = await readFile(this.indexPath, "utf8");
      const parsed = JSON.parse(content);
      return MetisSubstrateIndexSchema.parse(parsed);
    } catch {
      return this.createEmptyIndex();
    }
  }

  /**
   * Retained for source compatibility; the legacy substrate is now read-only.
   */
  async saveIndex(index: MetisSubstrateIndex): Promise<void> {
    MetisSubstrateIndexSchema.parse(index);
    throw Object.assign(
      new Error("Legacy Metis substrate writes are retired; submit work through the composition coordinator."),
      { code: "LEGACY_SUBSTRATE_WRITER_RETIRED" },
    );
  }

  /**
   * Returns an unaccepted compatibility proposal without writing the legacy index or
   * generating files. Heuristic structure must be submitted through the composition
   * coordinator before it can become accepted state.
   */
  async digestDocument(
    document: CanonicalIRDocument,
    options: DigestOptions = {},
  ): Promise<DigestResult> {
    const validatedDoc = CanonicalIRDocumentSchema.parse(document);
    const seenContentHashes = new Set<string>();
    let duplicateComponentCount = 0;
    for (const component of validatedDoc.component_definitions) {
      const contentHash = computeComponentContentHash(component);
      if (seenContentHashes.has(contentHash)) duplicateComponentCount += 1;
      else seenContentHashes.add(contentHash);
    }

    return {
      kind: "ariadne.substrate.digest-proposal",
      status: "proposal_only",
      accepted: false,
      framework_id: validatedDoc.framework.id,
      commit_sha: validatedDoc.framework_version.commit_sha,
      skill_ids: validatedDoc.skills.map((skill) => skill.id),
      component_count: validatedDoc.component_definitions.length,
      duplicate_component_count: duplicateComponentCount,
      ...(options.modes ? { requested_modes: [...options.modes] } : {}),
      proposal_document: validatedDoc,
    };
  }

  /**
   * Produces an unaccepted proposal from a local directory or Canonical IR file.
   * It does not persist a canonical index or materialize skills.
   */
  async digestSource(sourcePath: string, options: DigestOptions = {}): Promise<DigestResult> {
    const resolvedPath = isAbsolute(sourcePath) ? sourcePath : resolve(this.cwd, sourcePath);
    if (!existsSync(resolvedPath)) {
      throw new Error(`Source path not found: ${sourcePath}`);
    }

    const fileStat = await stat(resolvedPath);

    if (fileStat.isFile()) {
      if (resolvedPath.endsWith(".json")) {
        const content = await readFile(resolvedPath, "utf8");
        const doc = CanonicalIRDocumentSchema.parse(JSON.parse(content));
        return this.digestDocument(doc, options);
      }
      throw new Error(`Unsupported source file type: ${sourcePath}. Expected a directory or .json IR file.`);
    }

    // Ingest directory
    const files = await collectFilesRecursively(resolvedPath, resolvedPath);
    if (files.size === 0) {
      throw new Error(`Directory is empty or contains no ingestible files: ${sourcePath}`);
    }

    const rawSlug = options.frameworkName
      ? options.frameworkName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
      : basename(resolvedPath).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    const slug = rawSlug || "default-framework";
    const commitSha = options.commitSha ?? "0000000000000000000000000000000000000000";

    const framework: FrameworkSourceConfig = {
      framework_id: `fmk:${slug}`,
      name: slug,
      slug,
      description: `Locally ingested framework for ${slug}`,
      repository_url: `local://${resolvedPath}`,
      default_ref: "main",
      pinned_commit_sha: commitSha,
      adapter_type: "native",
      discovery_patterns: ["**/*"],
      exclude_patterns: [".git/**", "node_modules/**", "dist/**", ".harness-lab/**", ".ariadne/**"],
      max_file_size_bytes: 5_242_880,
      tags: [],
      enabled: true,
      reference_role: "primary",
    };

    const decomposition = analyzeSnapshotFiles({
      framework,
      commitSha,
      files,
    });

    return this.digestDocument(decomposition.document, options);
  }

  /**
   * Returns complete status and inventory of the Substrate.
   */
  async status(): Promise<MetisStatusResult> {
    const index = await this.loadIndex();
    const skills: MetisStatusSkillInfo[] = [];

    for (const skill of Object.values(index.skills)) {
      const skillPhysicalDir = resolveSubstrateSkillDirectory(this.storageRoot, skill.slug);
      const skillFile = join(skillPhysicalDir, "SKILL.md");
      const testFile = join(skillPhysicalDir, "tests", "verify.test.ts");

      skills.push({
        slug: skill.slug,
        name: skill.name,
        version: skill.version,
        source_frameworks: skill.source_frameworks,
        component_count: skill.component_ids.length,
        has_physical_mirror: existsSync(skillFile),
        has_verification_suite: existsSync(testFile),
      });
    }

    return {
      storage_root: this.storageRoot,
      substrate_dir: this.substrateDir,
      index_file: this.indexPath,
      skills_dir: this.skillsDir,
      stats: index.stats,
      skills,
    };
  }

  private createEmptyIndex(): MetisSubstrateIndex {
    return {
      version: SUBSTRATE_INDEX_SCHEMA_VERSION,
      updated_at: new Date().toISOString(),
      skills: {},
      components: {},
      equivalence_classes: {},
      stats: {
        total_skills: 0,
        total_components: 0,
        total_deduplicated_components: 0,
        total_equivalence_classes: 0,
      },
    };
  }
}

async function collectFilesRecursively(dir: string, baseDir: string): Promise<Map<string, Buffer>> {
  const result = new Map<string, Buffer>();
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    const relPath = fullPath.slice(baseDir.length + 1).replace(/\\/g, "/");
    if (entry.isDirectory()) {
      if (
        entry.name === ".git" ||
        entry.name === "node_modules" ||
        entry.name === "dist" ||
        entry.name === ".harness-lab" ||
        entry.name === ".ariadne"
      ) {
        continue;
      }
      const sub = await collectFilesRecursively(fullPath, baseDir);
      for (const [k, v] of sub) result.set(k, v);
    } else if (entry.isFile()) {
      const buffer = await readFile(fullPath);
      result.set(relPath, buffer);
    }
  }
  return result;
}

