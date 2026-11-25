import { readFile } from "node:fs/promises";
import { readSnapshotArchiveFiles } from "../extraction/decomposition.js";
import {
  computeSnapshotMerkleRoot,
  SnapshotManifestSchema,
  type SnapshotManifest,
} from "./manifest.js";

export type SnapshotReadFailureKind =
  | "manifest-missing"
  | "manifest-invalid"
  | "not-sealed"
  | "identity-mismatch"
  | "merkle-mismatch"
  | "archive-missing"
  | "archive-corrupt";

/** Thrown when a sealed Framework Snapshot fails verification on read. Deterministic: no semantics, no model calls. */
export class SnapshotReadError extends Error {
  constructor(
    message: string,
    readonly kind: SnapshotReadFailureKind,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "SnapshotReadError";
  }
}

export interface ExpectedSnapshotIdentity {
  frameworkId: string;
  commitSha: string;
}

export interface VerifiedSnapshotReadOptions {
  manifestPath: string;
  sourceTarPath: string;
  expectedFrameworkId: string;
  expectedCommitSha: string;
}

export interface VerifiedSnapshotReadResult {
  manifest: SnapshotManifest;
  files: Map<string, Buffer>;
}

/** Verifies seal, identity binding, and Merkle root of an untrusted manifest object. */
export function verifySnapshotManifest(input: unknown, expected: ExpectedSnapshotIdentity): SnapshotManifest {
  let manifest: SnapshotManifest;
  try {
    manifest = SnapshotManifestSchema.parse(input);
  } catch (error) {
    throw new SnapshotReadError(
      `Snapshot manifest is invalid: ${error instanceof Error ? error.message : String(error)}`,
      "manifest-invalid",
      { cause: error },
    );
  }
  const subject = `'${expected.frameworkId}@${expected.commitSha}'`;
  if (!manifest.sealed) {
    throw new SnapshotReadError(`Snapshot manifest for ${subject} is not sealed`, "not-sealed");
  }
  if (manifest.framework_id !== expected.frameworkId || manifest.commit_sha !== expected.commitSha) {
    throw new SnapshotReadError(`Snapshot manifest does not match ${subject} or is not sealed`, "identity-mismatch");
  }
  if (computeSnapshotMerkleRoot(manifest.files) !== manifest.overall_sha256) {
    throw new SnapshotReadError(`Snapshot Merkle root mismatch for ${subject}`, "merkle-mismatch");
  }
  return manifest;
}

/** Reads a manifest file and runs the full verification contract over it. */
export async function readVerifiedSnapshotManifest(
  manifestPath: string,
  expected: ExpectedSnapshotIdentity,
): Promise<SnapshotManifest> {
  let raw: string;
  try {
    raw = await readFile(manifestPath, "utf8");
  } catch (error) {
    if (isMissingFile(error)) {
      throw new SnapshotReadError(`Snapshot manifest does not exist: ${manifestPath}`, "manifest-missing", { cause: error });
    }
    throw error;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch (error) {
    throw new SnapshotReadError(
      `Snapshot manifest is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
      "manifest-invalid",
      { cause: error },
    );
  }
  return verifySnapshotManifest(parsed, expected);
}

/**
 * Shared verified read: manifest seal, identity, and Merkle root are checked
 * before the archive bytes are verified entry-by-entry against the manifest.
 */
export async function readVerifiedSnapshotFiles(
  options: VerifiedSnapshotReadOptions,
): Promise<VerifiedSnapshotReadResult> {
  const expected: ExpectedSnapshotIdentity = {
    frameworkId: options.expectedFrameworkId,
    commitSha: options.expectedCommitSha,
  };
  const manifest = await readVerifiedSnapshotManifest(options.manifestPath, expected);
  try {
    return { manifest, files: await readSnapshotArchiveFiles(options.sourceTarPath, manifest) };
  } catch (error) {
    if (error instanceof SnapshotReadError) throw error;
    if (isMissingFile(error)) {
      throw new SnapshotReadError(`Snapshot archive does not exist: ${options.sourceTarPath}`, "archive-missing", { cause: error });
    }
    throw new SnapshotReadError(
      `Snapshot archive failed verification: ${error instanceof Error ? error.message : String(error)}`,
      "archive-corrupt",
      { cause: error },
    );
  }
}

function isMissingFile(error: unknown): error is NodeJS.ErrnoException {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
