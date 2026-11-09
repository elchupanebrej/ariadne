import { createHash } from "node:crypto";
import { z } from "zod";
import { FrameworkIdSchema, GitCommitShaSchema } from "../registry/schema.js";

export const SNAPSHOT_MANIFEST_SCHEMA_VERSION = "1.0.0" as const;

export const NormalizedRelativePathSchema = z.string().min(1).refine((path) => {
  if (path.startsWith("/") || path.startsWith("\\") || path.includes("\\")) return false;
  return !path.split("/").some((segment) => segment === "" || segment === "." || segment === "..");
}, "Snapshot paths must be normalized relative POSIX paths");

export const SnapshotFileRecordSchema = z.object({
  path: NormalizedRelativePathSchema,
  byte_size: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  git_mode: z.enum(["100644", "100755", "120000"]),
}).strict();

export type SnapshotFileRecord = z.infer<typeof SnapshotFileRecordSchema>;

export const ExcludedSnapshotFileSchema = z.object({
  path: NormalizedRelativePathSchema,
  byte_size: z.number().int().nonnegative(),
  reason: z.enum(["exclude-pattern", "max-file-size"]),
}).strict();

export const SnapshotPerformanceSchema = z.object({
  duration_ms: z.number().nonnegative(),
  git_plumbing_calls: z.number().int().nonnegative(),
  stat_calls_count: z.number().int().nonnegative(),
  bytes_read: z.number().int().nonnegative(),
  bytes_written: z.number().int().nonnegative(),
  cache_hit: z.boolean(),
}).strict();

export const SnapshotManifestSchema = z.object({
  manifest_version: z.string().regex(/^\d+\.\d+\.\d+$/),
  framework_id: FrameworkIdSchema,
  framework_slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  commit_sha: GitCommitShaSchema,
  tree_hash: z.string().regex(/^[0-9a-f]{40}$/),
  captured_at: z.string().datetime({ offset: true }),
  source_url: z.string(),
  resolved_ref: z.string().min(1),
  files: z.array(SnapshotFileRecordSchema),
  excluded_files: z.array(ExcludedSnapshotFileSchema),
  total_files: z.number().int().nonnegative(),
  total_bytes: z.number().int().nonnegative(),
  overall_sha256: z.string().regex(/^[0-9a-f]{64}$/),
  performance: SnapshotPerformanceSchema,
  sealed: z.boolean(),
}).strict().superRefine((manifest, context) => {
  if (manifest.files.length !== manifest.total_files) {
    context.addIssue({ code: "custom", message: "total_files must match files.length", path: ["total_files"] });
  }
  if (manifest.files.reduce((total, file) => total + file.byte_size, 0) !== manifest.total_bytes) {
    context.addIssue({ code: "custom", message: "total_bytes must match the file byte sizes", path: ["total_bytes"] });
  }
  for (let index = 1; index < manifest.files.length; index += 1) {
    if (manifest.files[index - 1]!.path >= manifest.files[index]!.path) {
      context.addIssue({ code: "custom", message: "File paths must be unique and sorted", path: ["files", index, "path"] });
    }
  }
});

export type SnapshotManifest = z.infer<typeof SnapshotManifestSchema>;

export function computeSnapshotMerkleRoot(files: readonly SnapshotFileRecord[]): string {
  const hash = createHash("sha256");
  for (const file of [...files].sort((left, right) => comparePath(left.path, right.path))) {
    hash.update(`${file.path}\0${file.byte_size}\0${file.sha256}\0${file.git_mode}\n`, "utf8");
  }
  return hash.digest("hex");
}

export function comparePath(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
