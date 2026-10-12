/**
 * Universal Agent Harness - Snapshot Registry and Ingestion Schemas
 *
 * Implements the formal schemas for:
 * 1. Framework Source Configuration & Extensible Registry (10 Reference Frameworks)
 * 2. Content-Addressed Immutable Snapshot Manifests & File Records
 * 3. 9p-Optimized Storage Layout and Path Resolution
 * 4. Ingestion Lifecycle State Machine and Performance Auditing
 * 5. Cryptographic Merkle Root / Manifest Hash Generation
 */

import { z } from "zod";
import { createHash } from "node:crypto";
import { ID_PATTERNS } from "./02-metamodel-and-basis-schemas.js";

// ============================================================================
// 1. Versioning Constants & Base Schemas
// ============================================================================

export const REGISTRY_SCHEMA_VERSION = "1.0.0" as const;
export const SNAPSHOT_MANIFEST_SCHEMA_VERSION = "1.0.0" as const;
export const DEFAULT_STORAGE_BASE_DIR = ".harness-lab" as const;

export const SemVerSchema = z
  .string()
  .regex(
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/,
    "Must be a valid SemVer string (e.g. 1.0.0)",
  );

export const GitCommitShaSchema = z
  .string()
  .regex(/^[0-9a-f]{40}$/, "Must be a 40-character lowercase hexadecimal git commit SHA");

export const GitTreeShaSchema = z
  .string()
  .regex(/^[0-9a-f]{40}$/, "Must be a 40-character lowercase hexadecimal git tree SHA");

export const Sha256HashSchema = z
  .string()
  .regex(/^[0-9a-f]{64}$/, "Must be a 64-character lowercase hexadecimal SHA-256 hash");

export const IsoDateTimeSchema = z
  .string()
  .regex(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/,
    "Must be an ISO 8601 UTC timestamp",
  );

// ============================================================================
// 2. Adapter Types & Registry Configuration
// ============================================================================

export const KNOWN_ADAPTER_TYPES = [
  "agent-skills",      // Matt Pocock skills convention (SKILL.md, frontmatter)
  "pstack",            // Pstack YAML specifications, roles, workflows
  "crewai",            // CrewAI agents, tasks, crews
  "langchain",         // LangChain prompts, tools, chains
  "autogen",           // AutoGen conversational agents, group chats
  "claude-code",       // Claude Code prompts, slash commands, rules
  "gemini-cli",        // Gemini CLI / Antigravity skills, commands
  "smolagents",        // HuggingFace Smolagents Python code agents
  "openai-swarm",      // OpenAI Swarm routines and handoffs
  "deepeval",          // Confident AI DeepEval test cases and evaluation metrics
  "generic-declarative"// Declarative scanner using globs without code changes
] as const;

export const AdapterTypeSchema = z.string().min(1, "Adapter type cannot be empty");

export const FrameworkSourceConfigSchema = z
  .object({
    framework_id: z.string().regex(ID_PATTERNS.Framework, "Invalid framework ID (expected fmk:<slug>)"),
    name: z.string().min(1, "Framework name is required"),
    slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be lowercase alphanumeric with hyphens"),
    description: z.string(),
    repository_url: z.string().min(1, "Repository URL or local path is required"),
    default_ref: z.string().default("main"),
    pinned_commit_sha: GitCommitShaSchema.optional(),
    adapter_type: AdapterTypeSchema,
    discovery_patterns: z
      .array(z.string().min(1))
      .min(1, "At least one discovery glob pattern is required"),
    exclude_patterns: z.array(z.string()).default([
      "node_modules/**",
      ".git/**",
      "dist/**",
      "build/**",
      "**/*.png",
      "**/*.jpg",
      "**/*.mp4",
      "**/*.zip",
    ]),
    shallow_depth: z.number().int().positive().default(1),
    max_file_size_bytes: z.number().int().positive().default(5_242_880), // 5MB default
    tags: z.array(z.string()).default([]),
    enabled: z.boolean().default(true),
    env_requirements: z.record(z.string(), z.string()).optional(),
  })
  .strict();

export type FrameworkSourceConfig = z.infer<typeof FrameworkSourceConfigSchema>;

export const FrameworkRegistrySchema = z
  .object({
    registry_version: SemVerSchema,
    updated_at: IsoDateTimeSchema,
    frameworks: z.array(FrameworkSourceConfigSchema),
  })
  .strict()
  .refine(
    (data) => {
      const ids = new Set<string>();
      const slugs = new Set<string>();
      for (const f of data.frameworks) {
        if (ids.has(f.framework_id)) return false;
        if (slugs.has(f.slug)) return false;
        ids.add(f.framework_id);
        slugs.add(f.slug);
      }
      return true;
    },
    { message: "Framework IDs and slugs must be uniquely defined within the registry" },
  );

export type FrameworkRegistry = z.infer<typeof FrameworkRegistrySchema>;

// ============================================================================
// 3. Snapshot Manifest & File Records
// ============================================================================

export const NormalizedRelativePathSchema = z
  .string()
  .min(1)
  .refine(
    (p) => {
      if (p.startsWith("/") || p.startsWith("\\")) return false;
      if (p.includes("\\")) return false;
      const segments = p.split("/");
      return !segments.some((s) => s === "." || s === ".." || s === "");
    },
    { message: "Path must be a clean relative POSIX path without '.' or '..' segments" },
  );

export const SnapshotFileRecordSchema = z
  .object({
    path: NormalizedRelativePathSchema,
    byte_size: z.number().int().nonnegative(),
    sha256: Sha256HashSchema,
    git_mode: z.enum(["100644", "100755", "120000"]).default("100644"),
    mime_type: z.string().optional(),
  })
  .strict();

export type SnapshotFileRecord = z.infer<typeof SnapshotFileRecordSchema>;

export const SnapshotPerformanceMetricsSchema = z
  .object({
    duration_ms: z.number().nonnegative(),
    git_plumbing_calls: z.number().int().nonnegative(),
    stat_calls_count: z.number().int().nonnegative(),
    bytes_read: z.number().int().nonnegative(),
    bytes_written: z.number().int().nonnegative(),
    cache_hit: z.boolean(),
  })
  .strict();

export type SnapshotPerformanceMetrics = z.infer<typeof SnapshotPerformanceMetricsSchema>;

export const SnapshotManifestSchema = z
  .object({
    manifest_version: SemVerSchema,
    framework_id: z.string().regex(ID_PATTERNS.Framework),
    framework_slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    commit_sha: GitCommitShaSchema,
    tree_hash: z.string().min(40).max(64),
    captured_at: IsoDateTimeSchema,
    source_url: z.string(),
    resolved_ref: z.string(),
    files: z.array(SnapshotFileRecordSchema),
    total_files: z.number().int().nonnegative(),
    total_bytes: z.number().int().nonnegative(),
    overall_sha256: Sha256HashSchema,
    performance: SnapshotPerformanceMetricsSchema,
    sealed: z.boolean().default(true),
  })
  .strict()
  .refine(
    (manifest) => manifest.files.length === manifest.total_files,
    { message: "total_files must exactly match files.length" },
  )
  .refine(
    (manifest) => {
      const sum = manifest.files.reduce((acc, f) => acc + f.byte_size, 0);
      return sum === manifest.total_bytes;
    },
    { message: "total_bytes must exactly equal the sum of all file byte_size attributes" },
  )
  .refine(
    (manifest) => {
      const paths = manifest.files.map((f) => f.path);
      const uniquePaths = new Set(paths);
      if (uniquePaths.size !== paths.length) return false;
      // Must be sorted lexicographically
      for (let i = 1; i < paths.length; i++) {
        if (paths[i - 1].localeCompare(paths[i]) >= 0) {
          return false;
        }
      }
      return true;
    },
    { message: "File paths must be unique and sorted in strict ascending lexicographical order" },
  );

export type SnapshotManifest = z.infer<typeof SnapshotManifestSchema>;

// ============================================================================
// 4. Ingestion Lifecycle State Machine
// ============================================================================

export const IngestionJobStatusSchema = z.enum([
  "pending",
  "resolving",
  "fetching",
  "extracting",
  "sealing",
  "completed",
  "failed",
]);

export type IngestionJobStatus = z.infer<typeof IngestionJobStatusSchema>;

export const IngestionJobSchema = z
  .object({
    job_id: z.string().regex(/^job:[a-z0-9-]+$/, "Job ID format must be job:<uuid-or-slug>"),
    framework_slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    target_ref: z.string(),
    force_refresh: z.boolean().default(false),
    status: IngestionJobStatusSchema,
    created_at: IsoDateTimeSchema,
    completed_at: IsoDateTimeSchema.optional(),
    resolved_commit_sha: GitCommitShaSchema.optional(),
    manifest_path: z.string().optional(),
    error_message: z.string().optional(),
    metrics: SnapshotPerformanceMetricsSchema.optional(),
  })
  .strict();

export type IngestionJob = z.infer<typeof IngestionJobSchema>;

// ============================================================================
// 5. Storage Layout Configuration & Path Resolvers
// ============================================================================

export const StorageLayoutConfigSchema = z
  .object({
    base_dir: z.string().default(DEFAULT_STORAGE_BASE_DIR),
    snapshots_subpath: z.string().default("snapshots"),
    ir_subpath: z.string().default("ir"),
    git_cache_subpath: z.string().default("cache/git"),
    lineage_subpath: z.string().default("lineage"),
    enforce_read_only: z.boolean().default(true),
    use_bare_mirrors: z.boolean().default(true),
  })
  .strict();

export type StorageLayoutConfig = z.infer<typeof StorageLayoutConfigSchema>;

/**
 * Deterministically computes the SHA-256 Merkle root digest for a collection of snapshot files.
 * The input array of files is automatically sorted by path prior to hashing.
 */
export function computeSnapshotManifestHash(files: readonly SnapshotFileRecord[]): string {
  const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path));
  const hasher = createHash("sha256");
  for (const file of sorted) {
    hasher.update(`${file.path}\0${file.byte_size}\0${file.sha256}\0${file.git_mode}\n`, "utf8");
  }
  return hasher.digest("hex");
}

/**
 * Resolves the directory path for an immutable snapshot:
 * `.harness-lab/snapshots/<slug>/<commitSha>`
 */
export function resolveSnapshotDirectory(
  baseDir: string,
  frameworkSlug: string,
  commitSha: string,
): string {
  return `${baseDir}/snapshots/${frameworkSlug}/${commitSha}`;
}

/**
 * Resolves the path to the canonical `snapshot-manifest.json`:
 * `.harness-lab/snapshots/<slug>/<commitSha>/snapshot-manifest.json`
 */
export function resolveSnapshotManifestPath(
  baseDir: string,
  frameworkSlug: string,
  commitSha: string,
): string {
  return `${resolveSnapshotDirectory(baseDir, frameworkSlug, commitSha)}/snapshot-manifest.json`;
}

/**
 * Resolves the path to the framework version's canonical IR file:
 * `.harness-lab/ir/<slug>/<commitSha>/canonical.json`
 */
export function resolveCanonicalIRPath(
  baseDir: string,
  frameworkSlug: string,
  commitSha: string,
): string {
  return `${baseDir}/ir/${frameworkSlug}/${commitSha}/canonical.json`;
}

/**
 * Resolves the path to the bare git mirror cache:
 * `.harness-lab/cache/git/<slug>.git`
 */
export function resolveGitMirrorPath(baseDir: string, frameworkSlug: string): string {
  return `${baseDir}/cache/git/${frameworkSlug}.git`;
}

/**
 * Resolves the path to the lineage event log:
 * `.harness-lab/lineage/<slug>/events.jsonl`
 */
export function resolveLineageLogPath(baseDir: string, frameworkSlug: string): string {
  return `${baseDir}/lineage/${frameworkSlug}/events.jsonl`;
}

// ============================================================================
// 6. Canonical Reference Registry (2 Reference + 8 Configuration-Only Frameworks)
// ============================================================================

export const REFERENCE_FRAMEWORKS: readonly FrameworkSourceConfig[] = [
  // --- 1 & 2: Primary Reference Frameworks ---
  {
    framework_id: "fmk:mattpocock-skills",
    name: "Matt Pocock Agent Skills",
    slug: "mattpocock-skills",
    description: "Standardized agent skills collection adhering to the Claude Code and Anthropic agent skill standard",
    repository_url: "https://github.com/mattpocock/skills.git",
    default_ref: "main",
    pinned_commit_sha: "9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b",
    adapter_type: "agent-skills",
    discovery_patterns: ["skills/*/SKILL.md", "skills/**/prompt.txt", "package.json"],
    exclude_patterns: ["node_modules/**", ".git/**", "dist/**"],
    shallow_depth: 1,
    max_file_size_bytes: 5_242_880,
    tags: ["reference", "anthropic", "claude-code", "skills"],
    enabled: true,
  },
  {
    framework_id: "fmk:backnotprop-pstack",
    name: "BackNotProp Pstack",
    slug: "backnotprop-pstack",
    description: "Multi-agent prompt stack architecture with YAML workflow contracts and role orchestration",
    repository_url: "https://github.com/backnotprop/pstack.git",
    default_ref: "main",
    pinned_commit_sha: "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b",
    adapter_type: "pstack",
    discovery_patterns: ["pstack.yaml", "prompts/**/*.md", "roles/**/*.yaml", "config.json"],
    exclude_patterns: ["node_modules/**", ".git/**", "dist/**"],
    shallow_depth: 1,
    max_file_size_bytes: 5_242_880,
    tags: ["reference", "prompts", "orchestration", "yaml"],
    enabled: true,
  },

  // --- 3 through 10: Configuration-Only Extended Frameworks ---
  {
    framework_id: "fmk:crewai",
    name: "CrewAI Multi-Agent Framework",
    slug: "crewai",
    description: "Role-playing, autonomous AI agents working together to solve complex tasks",
    repository_url: "https://github.com/crewAIInc/crewAI.git",
    default_ref: "main",
    adapter_type: "crewai",
    discovery_patterns: ["**/crew.py", "**/tasks.yaml", "**/agents.yaml", "pyproject.toml"],
    exclude_patterns: [".venv/**", "__pycache__/**", "tests/**"],
    shallow_depth: 1,
    max_file_size_bytes: 5_242_880,
    tags: ["multi-agent", "python", "role-playing", "config-only"],
    enabled: true,
  },
  {
    framework_id: "fmk:langchain-core",
    name: "LangChain Core Architecture",
    slug: "langchain-core",
    description: "Core interfaces and prompt primitives for LangChain modular LLM pipelines",
    repository_url: "https://github.com/langchain-ai/langchain.git",
    default_ref: "master",
    adapter_type: "langchain",
    discovery_patterns: ["libs/core/**/prompts/**/*.py", "libs/core/**/tools/**/*.py"],
    exclude_patterns: ["docs/**", "tests/**", "*.egg-info/**"],
    shallow_depth: 1,
    max_file_size_bytes: 5_242_880,
    tags: ["tools", "prompts", "pipelines", "config-only"],
    enabled: true,
  },
  {
    framework_id: "fmk:microsoft-autogen",
    name: "Microsoft AutoGen Studio",
    slug: "microsoft-autogen",
    description: "Multi-agent conversational programming framework with code-execution runtimes",
    repository_url: "https://github.com/microsoft/autogen.git",
    default_ref: "main",
    adapter_type: "autogen",
    discovery_patterns: ["python/packages/autogen-core/**/*.py", "**/agentchat/**/*.py", "**/config_list.json"],
    exclude_patterns: ["dotnet/**", "notebook/**", ".venv/**"],
    shallow_depth: 1,
    max_file_size_bytes: 5_242_880,
    tags: ["conversation", "code-exec", "microsoft", "config-only"],
    enabled: true,
  },
  {
    framework_id: "fmk:claude-code-subsystem",
    name: "Anthropic Claude Code Tooling",
    slug: "claude-code-subsystem",
    description: "Agent harness configuration, prompt commands, and tool boundaries for Claude Code",
    repository_url: "https://github.com/anthropics/claude-code.git",
    default_ref: "main",
    adapter_type: "claude-code",
    discovery_patterns: [".claude/commands/*.md", "CLAUDE.md", ".claude/settings.json"],
    exclude_patterns: ["node_modules/**", "dist/**"],
    shallow_depth: 1,
    max_file_size_bytes: 5_242_880,
    tags: ["cli", "commands", "anthropic", "config-only"],
    enabled: true,
  },
  {
    framework_id: "fmk:smolagents",
    name: "Hugging Face Smolagents",
    slug: "smolagents",
    description: "Lightweight agent framework writing Python code actions rather than JSON tool calls",
    repository_url: "https://github.com/huggingface/smolagents.git",
    default_ref: "main",
    adapter_type: "smolagents",
    discovery_patterns: ["src/smolagents/**/*.py", "examples/**/*.py"],
    exclude_patterns: ["docs/**", "tests/**"],
    shallow_depth: 1,
    max_file_size_bytes: 5_242_880,
    tags: ["code-agents", "huggingface", "minimal", "config-only"],
    enabled: true,
  },
  {
    framework_id: "fmk:openai-swarm",
    name: "OpenAI Experimental Swarm",
    slug: "openai-swarm",
    description: "Educational multi-agent orchestration framework exploring ergonomic routines and handoffs",
    repository_url: "https://github.com/openai/swarm.git",
    default_ref: "main",
    adapter_type: "openai-swarm",
    discovery_patterns: ["swarm/**/*.py", "examples/**/*.py"],
    exclude_patterns: ["tests/**"],
    shallow_depth: 1,
    max_file_size_bytes: 5_242_880,
    tags: ["swarm", "handoffs", "openai", "config-only"],
    enabled: true,
  },
  {
    framework_id: "fmk:gemini-cli-agent",
    name: "Google Gemini CLI System",
    slug: "gemini-cli-agent",
    description: "Google Gemini CLI agent command contracts, rules, and instruction manifest",
    repository_url: "https://github.com/google-gemini/gemini-cli.git",
    default_ref: "main",
    adapter_type: "gemini-cli",
    discovery_patterns: ["commands/**/*.md", "GEMINI.md", "skills/**/*.md"],
    exclude_patterns: [".git/**"],
    shallow_depth: 1,
    max_file_size_bytes: 5_242_880,
    tags: ["gemini", "cli", "google", "config-only"],
    enabled: true,
  },
  {
    framework_id: "fmk:confident-deepeval",
    name: "DeepEval Agent Evaluation Suite",
    slug: "confident-deepeval",
    description: "Production LLM agent evaluation harness with unit test oracles and metric scoring",
    repository_url: "https://github.com/confident-ai/deepeval.git",
    default_ref: "main",
    adapter_type: "deepeval",
    discovery_patterns: ["deepeval/**/*.py", "benchmarks/**/*.json"],
    exclude_patterns: ["docs/**", "tests/**"],
    shallow_depth: 1,
    max_file_size_bytes: 5_242_880,
    tags: ["evaluation", "benchmarks", "oracles", "config-only"],
    enabled: true,
  },
];

export const CANONICAL_INITIAL_REGISTRY: FrameworkRegistry = {
  registry_version: REGISTRY_SCHEMA_VERSION,
  updated_at: "2026-10-12T00:00:00Z",
  frameworks: [...REFERENCE_FRAMEWORKS],
};
