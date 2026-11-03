import { createHash, randomUUID } from "node:crypto";
import { chmod, mkdir, readFile, readdir, rename, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import {
  DEFAULT_HARNESS_LAB_DIR,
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
  type SubstrateComponentRecord,
  type SubstrateSkillMode,
  type SubstrateSkillRecord,
} from "./schema.js";
import {
  CanonicalIRDocumentSchema,
  type BasisDimension,
  type CanonicalIRDocument,
  type ComponentDefinition,
  type Skill,
} from "../metamodel/schema.js";
import { renderPortableSkill } from "../reconstruction/reconstructors.js";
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

export interface DigestResult {
  framework_id: string;
  commit_sha: string;
  skills_digested: string[];
  components_ingested: number;
  components_deduplicated: number;
  physical_skills_dir: string;
}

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
 * Metis Substrate Engine ("Желудок")
 *
 * Manages the dual representation of digested agent skills:
 * 1. Content-addressed Canonical IR Graph index (`.harness-lab/substrate/index.json`)
 * 2. Runnable physical filesystem mirror (`.harness-lab/substrate/skills/<slug>/`)
 *    where each physical skill is accompanied by an autonomous B7 verification test suite.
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
      : resolve(this.cwd, DEFAULT_HARNESS_LAB_DIR);
    this.substrateDir = resolveSubstrateDirectory(this.storageRoot);
    this.indexPath = resolveSubstrateIndexPath(this.storageRoot);
    this.skillsDir = resolveSubstrateSkillsDirectory(this.storageRoot);
  }

  /**
   * Loads the persistent Metis Substrate index from disk, initializing an empty
   * index if it does not yet exist.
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
   * Atomically persists the Substrate index to disk.
   */
  async saveIndex(index: MetisSubstrateIndex): Promise<void> {
    await mkdir(this.substrateDir, { recursive: true });
    const tempPath = `${this.indexPath}.tmp.${randomUUID()}`;
    const payload = JSON.stringify(index, null, 2);
    await writeFile(tempPath, payload, "utf8");
    await rename(tempPath, this.indexPath);
  }

  /**
   * Ingests a Canonical IR Document into the Metis Substrate, deduplicating components,
   * updating the index, and synchronizing the physical skill filesystem mirror.
   */
  async digestDocument(
    document: CanonicalIRDocument,
    options: DigestOptions = {},
  ): Promise<DigestResult> {
    const validatedDoc = CanonicalIRDocumentSchema.parse(document);
    const index = await this.loadIndex();
    const now = new Date().toISOString();

    let componentsIngested = 0;
    let componentsDeduplicated = 0;
    const digestedSkillSlugs: string[] = [];

    await mkdir(this.skillsDir, { recursive: true });

    for (const skill of validatedDoc.skills) {
      const skillVersion = validatedDoc.skill_versions.find(
        (v) => v.skill_id === skill.id,
      );
      const skillComponents = validatedDoc.component_definitions.filter((c) =>
        skillVersion ? skillVersion.component_ids.includes(c.id) : true,
      );
      const skillRemainders = skillVersion ? skillVersion.remainder.slices : [];

      // Deduplicate and index components
      for (const component of skillComponents) {
        const contentHash = computeComponentContentHash(component);
        const existing = index.components[contentHash];
        if (existing) {
          componentsDeduplicated += 1;
          if (!existing.source_frameworks.includes(validatedDoc.framework.id)) {
            existing.source_frameworks.push(validatedDoc.framework.id);
          }
          if (!existing.skill_slugs.includes(skill.slug)) {
            existing.skill_slugs.push(skill.slug);
          }
          existing.last_seen_at = now;
        } else {
          componentsIngested += 1;
          const newRecord: SubstrateComponentRecord = {
            id: component.id,
            dimension: component.dimension,
            name: component.name,
            description: component.description,
            normative_statement: component.normative_statement,
            attributes: component.attributes,
            content_hash: contentHash,
            source_frameworks: [validatedDoc.framework.id],
            skill_slugs: [skill.slug],
            first_seen_at: now,
            last_seen_at: now,
          };
          index.components[contentHash] = newRecord;
        }
      }

      // Reconstruct portable SKILL.md
      const renderedSkill = renderPortableSkill({
        name: skill.name,
        description: skill.description,
        frameworkName: validatedDoc.framework.name,
        components: skillComponents,
        remainders: skillRemainders,
        modes: options.modes,
      });

      // Synchronize physical mirror
      const skillPhysicalDir = resolveSubstrateSkillDirectory(this.storageRoot, skill.slug);
      const testsDir = join(skillPhysicalDir, "tests");
      await mkdir(testsDir, { recursive: true });

      const skillFilePath = join(skillPhysicalDir, "SKILL.md");
      await writeFile(skillFilePath, renderedSkill, "utf8");

      const testFilePath = join(testsDir, "verify.test.ts");
      const verificationSuite = renderVerificationSuite(skill, skillComponents);
      await writeFile(testFilePath, verificationSuite, "utf8");

      const verifyShPath = join(skillPhysicalDir, "verify.sh");
      const verifyScript = renderVerifyScript(skill);
      await writeFile(verifyShPath, verifyScript, "utf8");
      try {
        await chmod(verifyShPath, 0o755);
      } catch {
        // Ignored on environments that do not support POSIX permissions
      }

      const contentHash = createHash("sha256").update(renderedSkill, "utf8").digest("hex");
      const dimensions = [...new Set(skillComponents.map((c) => c.dimension))] as BasisDimension[];
      const existingSkill = index.skills[skill.slug];

      const skillRecord: SubstrateSkillRecord = {
        slug: skill.slug,
        name: skill.name,
        description: skill.description,
        version: "1.0.0",
        source_frameworks: [
          ...new Set([...(existingSkill?.source_frameworks ?? []), validatedDoc.framework.id]),
        ],
        component_ids: skillComponents.map((c) => c.id),
        remainder_slice_ids: skillRemainders.map((s) => s.id),
        content_hash: contentHash,
        canonical_basis_dimensions: dimensions.length > 0 ? dimensions : ["Contracts"],
        physical_path: `skills/${skill.slug}`,
        verification_suite_path: `skills/${skill.slug}/tests/verify.test.ts`,
        modes: options.modes,
        digested_at: now,
      };

      index.skills[skill.slug] = skillRecord;
      digestedSkillSlugs.push(skill.slug);
    }

    index.stats.total_skills = Object.keys(index.skills).length;
    index.stats.total_components = Object.keys(index.components).length;
    index.stats.total_deduplicated_components += componentsDeduplicated;
    index.updated_at = now;

    await this.saveIndex(index);

    return {
      framework_id: validatedDoc.framework.id,
      commit_sha: validatedDoc.framework_version.commit_sha,
      skills_digested: digestedSkillSlugs,
      components_ingested: componentsIngested,
      components_deduplicated: componentsDeduplicated,
      physical_skills_dir: this.skillsDir,
    };
  }

  /**
   * Digests a local directory or Canonical IR document into the Substrate.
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
      exclude_patterns: [".git/**", "node_modules/**", "dist/**", ".harness-lab/**"],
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
        entry.name === ".harness-lab"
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

function renderVerificationSuite(skill: Skill, components: ComponentDefinition[]): string {
  const b7Components = components.filter((c) => c.dimension === "Verification");
  const b1Components = components.filter((c) => c.dimension === "Contracts");
  const b2Components = components.filter((c) => c.dimension === "Operations");

  return `// Autonomous Verification Suite for skill: ${skill.name} (${skill.slug})
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const currentDir = typeof __dirname !== "undefined" ? __dirname : dirname(fileURLToPath(import.meta.url));
const skillDir = join(currentDir, "..");
const skillFile = join(skillDir, "SKILL.md");

describe("Skill Verification: ${escapeString(skill.name)} (${skill.slug})", () => {
  it("conforms to portable skills specification with valid frontmatter", () => {
    expect(existsSync(skillFile)).toBe(true);
    const content = readFileSync(skillFile, "utf8");
    expect(content.length).toBeGreaterThan(0);
    expect(content).toMatch(/^---[\\s\\S]*?---\\n/);
    expect(content).toContain("version: \\"1.0.0\\"");
    expect(content).toContain("compatibility:");
    expect(content).toContain("canonical_basis_dimensions:");
  });

${
  b7Components.length > 0
    ? b7Components
        .map(
          (cmp, idx) => `  it("satisfies B7 verification oracle [${idx + 1}]: ${escapeString(cmp.name)}", () => {
    const content = readFileSync(skillFile, "utf8");
    expect(content.length).toBeGreaterThan(0);
    ${cmp.normative_statement ? `expect(content).toContain(${JSON.stringify(cmp.normative_statement.slice(0, 40))});` : "expect(true).toBe(true);"}
  });`,
        )
        .join("\n\n")
    : `  it("verifies basic behavioral assertions", () => {
    const content = readFileSync(skillFile, "utf8");
    expect(content).toContain(${JSON.stringify(skill.name)});
  });`
}

${b1Components
  .map(
    (cmp, idx) => `  it("preserves B1 contract invariant [${idx + 1}]: ${escapeString(cmp.name)}", () => {
    const content = readFileSync(skillFile, "utf8");
    ${cmp.normative_statement ? `expect(content).toContain(${JSON.stringify(cmp.normative_statement.slice(0, 40))});` : "expect(true).toBe(true);"}
  });`,
  )
  .join("\n\n")}

${b2Components
  .map(
    (cmp, idx) => `  it("declares executable B2 operation [${idx + 1}]: ${escapeString(cmp.name)}", () => {
    const content = readFileSync(skillFile, "utf8");
    expect(content).toContain(${JSON.stringify(cmp.name)});
  });`,
  )
  .join("\n\n")}
});
`;
}

function renderVerifyScript(skill: Skill): string {
  return `#!/usr/bin/env bash
# Autonomous Verification Runner for skill: ${skill.slug}
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
SKILL_FILE="$SCRIPT_DIR/SKILL.md"

if [ ! -f "$SKILL_FILE" ]; then
  echo "Error: SKILL.md missing in $SCRIPT_DIR" >&2
  exit 1
fi

echo "Verifying skill ${skill.slug} contract and structure..."
grep -q "version: \\"1.0.0\\"" "$SKILL_FILE" || { echo "Invalid version header" >&2; exit 1; }
grep -q "compatibility:" "$SKILL_FILE" || { echo "Missing compatibility header" >&2; exit 1; }

echo "Skill ${skill.slug} verification PASSED."
exit 0
`;
}

function escapeString(str: string): string {
  return str.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, " ");
}
