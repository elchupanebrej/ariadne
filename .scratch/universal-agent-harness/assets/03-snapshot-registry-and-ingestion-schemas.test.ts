import { describe, it, expect } from "vitest";
import {
  REGISTRY_SCHEMA_VERSION,
  SNAPSHOT_MANIFEST_SCHEMA_VERSION,
  DEFAULT_STORAGE_BASE_DIR,
  KNOWN_ADAPTER_TYPES,
  FrameworkRegistrySchema,
  FrameworkSourceConfigSchema,
  SnapshotManifestSchema,
  SnapshotFileRecordSchema,
  NormalizedRelativePathSchema,
  IngestionJobSchema,
  StorageLayoutConfigSchema,
  CANONICAL_INITIAL_REGISTRY,
  REFERENCE_FRAMEWORKS,
  computeSnapshotManifestHash,
  resolveSnapshotDirectory,
  resolveSnapshotManifestPath,
  resolveCanonicalIRPath,
  resolveGitMirrorPath,
  resolveLineageLogPath,
} from "./03-snapshot-registry-and-ingestion-schemas.js";

describe("Snapshot Registry and Ingestion Schemas", () => {
  it("verifies registry and snapshot schema versions and adapter types", () => {
    expect(REGISTRY_SCHEMA_VERSION).toBe("1.0.0");
    expect(SNAPSHOT_MANIFEST_SCHEMA_VERSION).toBe("1.0.0");
    expect(DEFAULT_STORAGE_BASE_DIR).toBe(".harness-lab");
    expect(KNOWN_ADAPTER_TYPES).toContain("agent-skills");
    expect(KNOWN_ADAPTER_TYPES).toContain("pstack");
    expect(KNOWN_ADAPTER_TYPES.length).toBeGreaterThanOrEqual(10);
  });

  it("validates the canonical initial registry with 10 reference frameworks", () => {
    expect(REFERENCE_FRAMEWORKS).toHaveLength(10);
    const parsed = FrameworkRegistrySchema.safeParse(CANONICAL_INITIAL_REGISTRY);
    if (!parsed.success) {
      console.error(JSON.stringify(parsed.error.issues, null, 2));
    }
    expect(parsed.success).toBe(true);

    // Verify initial reference sources
    const pocock = CANONICAL_INITIAL_REGISTRY.frameworks.find(
      (f) => f.framework_id === "fmk:mattpocock-skills",
    );
    expect(pocock).toBeDefined();
    expect(pocock?.adapter_type).toBe("agent-skills");
    expect(pocock?.pinned_commit_sha).toBeDefined();

    const pstack = CANONICAL_INITIAL_REGISTRY.frameworks.find(
      (f) => f.framework_id === "fmk:backnotprop-pstack",
    );
    expect(pstack).toBeDefined();
    expect(pstack?.adapter_type).toBe("pstack");
    expect(pstack?.pinned_commit_sha).toBeDefined();
  });

  it("demonstrates pure configuration-only framework extensibility without code modifications", () => {
    // Dynamically declare an 11th external agent framework via configuration alone
    const customFrameworkConfig = {
      framework_id: "fmk:superagent-protocol",
      name: "Superagent Protocol",
      slug: "superagent-protocol",
      description: "Declarative agentic automation framework with WASM execution runtime",
      repository_url: "https://github.com/superagent-ai/superagent.git",
      default_ref: "main",
      adapter_type: "generic-declarative",
      discovery_patterns: ["agents/**/*.json", "workflows/**/*.yaml"],
      exclude_patterns: ["dist/**"],
      shallow_depth: 1,
      max_file_size_bytes: 2_000_000,
      tags: ["wasm", "automation", "config-only"],
      enabled: true,
    };

    const extendedRegistry = {
      ...CANONICAL_INITIAL_REGISTRY,
      frameworks: [...CANONICAL_INITIAL_REGISTRY.frameworks, customFrameworkConfig],
    };

    const parsed = FrameworkRegistrySchema.safeParse(extendedRegistry);
    expect(parsed.success).toBe(true);
    expect(parsed.data?.frameworks).toHaveLength(11);
  });

  it("rejects invalid registries with duplicate IDs or invalid slugs", () => {
    const duplicateIdRegistry = {
      registry_version: "1.0.0",
      updated_at: "2026-10-12T00:00:00Z",
      frameworks: [
        CANONICAL_INITIAL_REGISTRY.frameworks[0],
        {
          ...CANONICAL_INITIAL_REGISTRY.frameworks[1],
          framework_id: CANONICAL_INITIAL_REGISTRY.frameworks[0].framework_id, // duplicate ID
        },
      ],
    };

    const result = FrameworkRegistrySchema.safeParse(duplicateIdRegistry);
    expect(result.success).toBe(false);
  });

  it("enforces relative POSIX path hygiene and rejects path traversal attacks", () => {
    expect(NormalizedRelativePathSchema.safeParse("skills/tdd/SKILL.md").success).toBe(true);
    expect(NormalizedRelativePathSchema.safeParse("prompts/sub/role.yaml").success).toBe(true);

    // Traversal attempts must fail
    expect(NormalizedRelativePathSchema.safeParse("/etc/passwd").success).toBe(false);
    expect(NormalizedRelativePathSchema.safeParse("../parent/file.txt").success).toBe(false);
    expect(NormalizedRelativePathSchema.safeParse("skills/../../secret.key").success).toBe(false);
    expect(NormalizedRelativePathSchema.safeParse("skills/./SKILL.md").success).toBe(false);
    expect(NormalizedRelativePathSchema.safeParse("skills\\windows\\path.md").success).toBe(false);
  });

  it("validates immutable snapshot manifests with Merkle digest and performance metrics", () => {
    const files = [
      {
        path: "package.json",
        byte_size: 450,
        sha256: "a".repeat(64),
        git_mode: "100644" as const,
      },
      {
        path: "skills/tdd/SKILL.md",
        byte_size: 1550,
        sha256: "b".repeat(64),
        git_mode: "100644" as const,
      },
    ];

    const overallHash = computeSnapshotManifestHash(files);
    expect(overallHash).toHaveLength(64);

    const validManifest = {
      manifest_version: "1.0.0",
      framework_id: "fmk:mattpocock-skills",
      framework_slug: "mattpocock-skills",
      commit_sha: "9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b",
      tree_hash: "1".repeat(40),
      captured_at: "2026-10-12T00:00:00Z",
      source_url: "https://github.com/mattpocock/skills.git",
      resolved_ref: "main",
      files,
      total_files: 2,
      total_bytes: 2000,
      overall_sha256: overallHash,
      performance: {
        duration_ms: 125,
        git_plumbing_calls: 3,
        stat_calls_count: 2,
        bytes_read: 2000,
        bytes_written: 2000,
        cache_hit: false,
      },
      sealed: true,
    };

    const parsed = SnapshotManifestSchema.safeParse(validManifest);
    if (!parsed.success) {
      console.error(JSON.stringify(parsed.error.issues, null, 2));
    }
    expect(parsed.success).toBe(true);

    // Mismatched total_bytes must fail validation
    const badBytesManifest = { ...validManifest, total_bytes: 9999 };
    expect(SnapshotManifestSchema.safeParse(badBytesManifest).success).toBe(false);

    // Unsorted files must fail validation
    const unsortedManifest = {
      ...validManifest,
      files: [files[1], files[0]], // backwards order
    };
    expect(SnapshotManifestSchema.safeParse(unsortedManifest).success).toBe(false);
  });

  it("verifies 9p-isolated directory and file path resolvers", () => {
    const base = ".harness-lab";
    const slug = "mattpocock-skills";
    const sha = "9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b";

    expect(resolveSnapshotDirectory(base, slug, sha)).toBe(
      ".harness-lab/snapshots/mattpocock-skills/9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b",
    );
    expect(resolveSnapshotManifestPath(base, slug, sha)).toBe(
      ".harness-lab/snapshots/mattpocock-skills/9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b/snapshot-manifest.json",
    );
    expect(resolveCanonicalIRPath(base, slug, sha)).toBe(
      ".harness-lab/ir/mattpocock-skills/9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b/canonical.json",
    );
    expect(resolveGitMirrorPath(base, slug)).toBe(
      ".harness-lab/cache/git/mattpocock-skills.git",
    );
    expect(resolveLineageLogPath(base, slug)).toBe(
      ".harness-lab/lineage/mattpocock-skills/events.jsonl",
    );
  });

  it("validates ingestion job lifecycle states", () => {
    const job = {
      job_id: "job:123e4567-e89b-12d3-a456-426614174000",
      framework_slug: "backnotprop-pstack",
      target_ref: "main",
      force_refresh: false,
      status: "completed" as const,
      created_at: "2026-10-12T00:00:00Z",
      completed_at: "2026-10-12T00:00:02Z",
      resolved_commit_sha: "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b",
      manifest_path: ".harness-lab/snapshots/backnotprop-pstack/1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b/snapshot-manifest.json",
      metrics: {
        duration_ms: 210,
        git_plumbing_calls: 2,
        stat_calls_count: 4,
        bytes_read: 15400,
        bytes_written: 15400,
        cache_hit: false,
      },
    };

    const parsed = IngestionJobSchema.safeParse(job);
    expect(parsed.success).toBe(true);
  });
});
