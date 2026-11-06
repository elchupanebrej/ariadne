import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { canonicalSerialize, computeCanonicalDigest, computeRawDigest } from "./canonical-serialization.js";
import { withRecoverableFileLock } from "./file-lock.js";
import type { AnalysisArtifactStore, Digest, RunStatus } from "./types.js";

export class FileAnalysisArtifactStore implements AnalysisArtifactStore {
  readonly rootDir: string;
  readonly casDir: string;
  readonly runsDir: string;

  constructor(rootDir: string) {
    this.rootDir = rootDir;
    this.casDir = join(rootDir, "cas");
    this.runsDir = join(rootDir, "runs");
  }

  private casPath(digest: Digest): string {
    const prefix = digest.slice(0, 2);
    return join(this.casDir, prefix, digest);
  }

  async putArtifact(bytes: Buffer | Uint8Array | string, domainSeparator?: string): Promise<Digest> {
    const buffer = Buffer.isBuffer(bytes)
      ? bytes
      : typeof bytes === "string"
      ? Buffer.from(bytes, "utf8")
      : Buffer.from(bytes);
    const digest = domainSeparator
      ? computeCanonicalDigest(buffer.toString("utf8"), domainSeparator)
      : computeRawDigest(buffer);
    const target = this.casPath(digest);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, buffer);
    return digest;
  }

  async getArtifact(digest: Digest): Promise<Buffer | null> {
    const target = this.casPath(digest);
    try {
      return await readFile(target);
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw err;
    }
  }

  async putJson<T>(payload: T, domainSeparator = "ariadne.composition.json", schemaVersion = "1.0.0"): Promise<Digest> {
    const serialized = canonicalSerialize(payload);
    const digest = computeCanonicalDigest(payload, domainSeparator, schemaVersion);
    const target = this.casPath(digest);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, serialized, "utf8");
    return digest;
  }

  async getJson<T>(digest: Digest): Promise<T | null> {
    const buffer = await this.getArtifact(digest);
    if (!buffer) return null;
    return JSON.parse(buffer.toString("utf8")) as T;
  }

  async saveRunStatus(runStatus: RunStatus): Promise<void> {
    const runDir = join(this.runsDir, runStatus.run_id);
    const historyDir = join(runDir, "history");
    await mkdir(historyDir, { recursive: true });
    const serialized = canonicalSerialize(runStatus);
    await writeFile(join(runDir, "status.json"), serialized, "utf8");
    await writeFile(join(historyDir, `${runStatus.run_revision}.json`), serialized, "utf8");
  }

  async loadRunStatus(runId: string): Promise<RunStatus | null> {
    const statusFile = join(this.runsDir, runId, "status.json");
    try {
      const data = await readFile(statusFile, "utf8");
      return JSON.parse(data) as RunStatus;
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw err;
    }
  }

  async listRuns(): Promise<string[]> {
    try {
      const entries = await readdir(this.runsDir, { withFileTypes: true });
      return entries.filter((e) => e.isDirectory()).map((e) => e.name);
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return [];
      }
      throw err;
    }
  }

  async withRunLock<T>(runId: string, operation: () => Promise<T>): Promise<T> {
    await mkdir(this.runsDir, { recursive: true });
    const lockPath = join(this.runsDir, `${runId}.lock`);
    return withRecoverableFileLock(lockPath, operation, {
      conflict_code: "RUN_CHANGED",
      conflict_message: `Composition run '${runId}' is being changed by another operation`,
      invalid_owner_code: "INVALID_RUN_LOCK",
      recovery_unavailable_code: "RUN_LOCK_RECOVERY_UNAVAILABLE",
    });
  }
}
