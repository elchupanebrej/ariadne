import { z } from "zod";
import { NormalizedRelativePathSchema } from "../ingestion/manifest.js";
import { computeCanonicalDigest, computeRawDigest } from "./canonical-serialization.js";

export const NAMESPACE_PASSTHROUGH_SCHEMA_VERSION = "1.0.0" as const;

const DigestSchema = z.string().regex(/^[a-f0-9]{64}$/);
const ModeSchema = z.number().int().min(0).max(0o7777);
const EmptyEntryDigest = computeRawDigest(Buffer.alloc(0));

export const NamespacePassthroughEntrySchema = z.object({
  path: NormalizedRelativePathSchema,
  kind: z.enum(["directory", "file", "symlink"]),
  mode: ModeSchema,
  digest: DigestSchema,
  link_target: z.string().optional(),
}).strict().superRefine((entry, context) => {
  if (entry.kind === "symlink") {
    if (entry.link_target === undefined || entry.link_target.length === 0 || entry.link_target.includes("\0")) {
      context.addIssue({ code: "custom", path: ["link_target"], message: "Symlink entries require their literal non-empty target" });
    } else if (computeRawDigest(Buffer.from(entry.link_target, "utf8")) !== entry.digest) {
      context.addIssue({ code: "custom", path: ["digest"], message: "Symlink digest must bind its literal target bytes" });
    }
  } else if (entry.link_target !== undefined) {
    context.addIssue({ code: "custom", path: ["link_target"], message: "Only symlink entries may carry a target" });
  }
  if (entry.kind === "directory" && entry.digest !== EmptyEntryDigest) {
    context.addIssue({ code: "custom", path: ["digest"], message: "Directory entries use the empty-byte digest; mode and membership are bound by the manifest root" });
  }
});
export type NamespacePassthroughEntry = z.infer<typeof NamespacePassthroughEntrySchema>;

export const NamespacePassthroughManifestSchema = z.object({
  schema_version: z.literal(NAMESPACE_PASSTHROUGH_SCHEMA_VERSION),
  root_mode: ModeSchema,
  entries: z.array(NamespacePassthroughEntrySchema),
  digest: DigestSchema,
}).strict().superRefine((manifest, context) => {
  const byPath = new Map(manifest.entries.map((entry) => [entry.path, entry] as const));
  const seen = new Set<string>();
  for (const [index, entry] of manifest.entries.entries()) {
    if (seen.has(entry.path)) {
      context.addIssue({ code: "custom", path: ["entries", index, "path"], message: "Passthrough paths must be unique" });
    }
    seen.add(entry.path);
    if (index > 0 && manifest.entries[index - 1]!.path >= entry.path) {
      context.addIssue({ code: "custom", path: ["entries", index, "path"], message: "Passthrough entries must be sorted by path" });
    }
    const parent = entry.path.includes("/") ? entry.path.slice(0, entry.path.lastIndexOf("/")) : ".";
    if (parent !== "." && byPath.get(parent)?.kind !== "directory") {
      context.addIssue({ code: "custom", path: ["entries", index, "path"], message: `Passthrough parent '${parent}' must be inventoried as a directory` });
    }
  }
  if (manifest.digest !== computeNamespacePassthroughDigest(manifest)) {
    context.addIssue({ code: "custom", path: ["digest"], message: "Passthrough digest does not match the exact path/kind/mode/content manifest" });
  }
});
export type NamespacePassthroughManifest = z.infer<typeof NamespacePassthroughManifestSchema>;

/** Binds every relative path, kind, permission mode, byte/link digest and root mode. */
export function computeNamespacePassthroughDigest(value: Pick<NamespacePassthroughManifest, "root_mode" | "entries">): string {
  const entries = [...value.entries].sort((left, right) => comparePath(left.path, right.path));
  return computeCanonicalDigest(
    { schema_version: NAMESPACE_PASSTHROUGH_SCHEMA_VERSION, root_mode: value.root_mode, entries },
    "ariadne.discovery.namespace-passthrough",
    NAMESPACE_PASSTHROUGH_SCHEMA_VERSION,
  );
}

function comparePath(left: string, right: string): number { return left < right ? -1 : left > right ? 1 : 0; }
