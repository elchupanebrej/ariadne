import { mkdir, open, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { isAbsolute, join, resolve, dirname } from "node:path";
import { randomUUID } from "node:crypto";
import os from "node:os";
import {
  ActivationAuthorityError,
  ActivationPlanSchema,
  activateGeneration,
  type ActivationPlan,
  type ActivationReceipt,
  type QualifiedFilesystemAdapter,
} from "../composition/activation-authority.js";
import { ApprovedGenerationSchema, type ApprovedGeneration } from "../composition/generation.js";
import { canonicalSerialize } from "../composition/canonical-serialization.js";
import {
  ALLOWED_STATE_TRANSITIONS,
  AssimilationSessionManifestSchema,
  type AssimilationSessionManifest,
  type AssimilationSourceTarget,
  type AssimilationState,
} from "./lifecycle-schema.js";

export class ActiveSessionConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ActiveSessionConflictError";
  }
}

export class InvalidStateTransitionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidStateTransitionError";
  }
}

export function isProcessAlive(pid: number): boolean {
  if (pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    return code === "EPERM";
  }
}

export interface StagingManagerOptions {
  baseDir?: string;
  cwd?: string;
  stagingDirName?: string;
  substrateDirName?: string;
  auditLedgerPath?: string;
  ttlSeconds?: number;
  now?: () => Date;
}

export interface RollbackResult {
  success: boolean;
  state: "ROLLED_BACK";
  reason: string;
}

export class AssimilationStagingManager {
  readonly cwd: string;
  readonly baseDir: string;
  readonly stagingDir: string;
  readonly substrateDir: string;
  readonly auditLedgerPath: string;
  readonly ttlSeconds: number;
  readonly now: () => Date;

  constructor(options: StagingManagerOptions = {}) {
    this.cwd = options.cwd ?? process.cwd();
    this.baseDir = options.baseDir
      ? isAbsolute(options.baseDir)
        ? options.baseDir
        : resolve(this.cwd, options.baseDir)
      : resolve(this.cwd, ".harness-lab");
    this.stagingDir = join(this.baseDir, options.stagingDirName ?? "staging");
    this.substrateDir = join(this.baseDir, options.substrateDirName ?? "substrate");
    this.auditLedgerPath = options.auditLedgerPath
      ? isAbsolute(options.auditLedgerPath)
        ? options.auditLedgerPath
        : resolve(this.cwd, options.auditLedgerPath)
      : join(this.baseDir, "daemon", "audit-ledger.jsonl");
    this.ttlSeconds = options.ttlSeconds ?? 300;
    this.now = options.now ?? (() => new Date());
  }

  /**
   * Discovers and evicts stale sessions whose TTL expired or whose PID is dead.
   */
  async recoverStaleLocks(currentTime?: Date): Promise<string[]> {
    const now = currentTime ?? this.now();
    const evictedIds: string[] = [];

    if (!existsSync(this.stagingDir)) {
      return evictedIds;
    }

    const entries = await readdir(this.stagingDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const sessionDir = join(this.stagingDir, entry.name);
      const manifestPath = join(sessionDir, "session.json");

      if (!existsSync(manifestPath)) continue;

      try {
        const raw = await readFile(manifestPath, "utf8");
        const manifest = AssimilationSessionManifestSchema.parse(JSON.parse(raw));

        const lastHeartbeatTime = new Date(manifest.lock_info.last_heartbeat).getTime();
        const elapsedSeconds = (now.getTime() - lastHeartbeatTime) / 1000;
        const isTtlExpired = elapsedSeconds > manifest.lock_info.ttl_seconds;
        const isDeadPid = !isProcessAlive(manifest.lock_info.pid);

        if (isTtlExpired || isDeadPid) {
          const reason = isDeadPid
            ? `DEAD_PID_${manifest.lock_info.pid}`
            : `HEARTBEAT_TTL_EXPIRED_${Math.round(elapsedSeconds)}s`;

          await this.appendAuditLog({
            event_type: "STALE_LOCK_EVICTED",
            session_id: manifest.session_id,
            framework_slug: manifest.framework_slug,
            timestamp: now.toISOString(),
            reason,
            pid: manifest.lock_info.pid,
          });

          await rm(sessionDir, { recursive: true, force: true });
          evictedIds.push(manifest.session_id);
        }
      } catch {
        // Corrupted session manifest: evict safely
        await rm(sessionDir, { recursive: true, force: true });
        evictedIds.push(entry.name);
      }
    }

    return evictedIds;
  }

  /**
   * Initializes an isolated assimilation staging directory and manifest.
   */
  async initSession(
    framework_slug: string,
    source_target: AssimilationSourceTarget,
    options?: { sessionId?: string; ttlSeconds?: number },
  ): Promise<AssimilationSessionManifest> {
    const now = this.now();
    const nowIso = now.toISOString();

    // 1. Recover any stale locks first
    await this.recoverStaleLocks(now);

    // 2. Check if an active session is running
    if (existsSync(this.stagingDir)) {
      const entries = await readdir(this.stagingDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const manifestPath = join(this.stagingDir, entry.name, "session.json");
        if (existsSync(manifestPath)) {
          try {
            const raw = await readFile(manifestPath, "utf8");
            const existing = AssimilationSessionManifestSchema.parse(JSON.parse(raw));
            if (existing.state !== "COMMITTED" && existing.state !== "ROLLED_BACK") {
              throw new ActiveSessionConflictError(
                `Active assimilation session ${existing.session_id} is running (PID ${existing.lock_info.pid}) for framework "${existing.framework_slug}"`,
              );
            }
          } catch (err) {
            if (err instanceof ActiveSessionConflictError) throw err;
          }
        }
      }
    }

    // 3. Create session directory structure
    const sessionId = options?.sessionId ?? randomUUID();
    const stagingRoot = join(this.stagingDir, sessionId);
    const skillsDir = join(stagingRoot, "skills");
    const threadManifest = join(stagingRoot, "thread", "master-thread.json");
    const projectionsFile = join(stagingRoot, "projections", "commands.json");
    const provenanceFile = join(stagingRoot, "provenance.json");

    await mkdir(skillsDir, { recursive: true });
    await mkdir(join(stagingRoot, "thread"), { recursive: true });
    await mkdir(join(stagingRoot, "projections"), { recursive: true });

    const manifest: AssimilationSessionManifest = {
      session_id: sessionId,
      state: "DETECTED",
      framework_slug,
      source_target,
      lock_info: {
        pid: process.pid,
        hostname: os.hostname(),
        started_at: nowIso,
        last_heartbeat: nowIso,
        ttl_seconds: options?.ttlSeconds ?? this.ttlSeconds,
      },
      staged_paths: {
        staging_root: stagingRoot,
        skills_dir: skillsDir,
        thread_manifest: threadManifest,
        projections_file: projectionsFile,
        provenance_file: provenanceFile,
      },
      quarantined_atoms_count: 0,
      error_details: null,
    };

    const validated = AssimilationSessionManifestSchema.parse(manifest);
    await writeFile(
      join(stagingRoot, "session.json"),
      JSON.stringify(validated, null, 2),
      "utf8",
    );

    return validated;
  }

  /**
   * Updates the heartbeat timestamp for an active session lock.
   */
  async heartbeat(
    sessionManifest: AssimilationSessionManifest,
  ): Promise<AssimilationSessionManifest> {
    const updated: AssimilationSessionManifest = {
      ...sessionManifest,
      lock_info: {
        ...sessionManifest.lock_info,
        last_heartbeat: this.now().toISOString(),
      },
    };

    const validated = AssimilationSessionManifestSchema.parse(updated);
    const manifestPath = join(validated.staged_paths.staging_root, "session.json");
    await writeFile(manifestPath, JSON.stringify(validated, null, 2), "utf8");

    return validated;
  }

  /**
   * Validates and executes an FSM state transition.
   */
  async transition(
    sessionManifest: AssimilationSessionManifest,
    nextState: AssimilationState,
    error?: string | null,
  ): Promise<AssimilationSessionManifest> {
    const allowed = ALLOWED_STATE_TRANSITIONS[sessionManifest.state] ?? [];
    if (!allowed.includes(nextState)) {
      throw new InvalidStateTransitionError(
        `Cannot transition assimilation session from ${sessionManifest.state} to ${nextState}. Allowed transitions: ${allowed.join(", ")}`,
      );
    }

    const updated: AssimilationSessionManifest = {
      ...sessionManifest,
      state: nextState,
      error_details: error !== undefined ? error : sessionManifest.error_details,
      lock_info: {
        ...sessionManifest.lock_info,
        last_heartbeat: this.now().toISOString(),
      },
    };

    const validated = AssimilationSessionManifestSchema.parse(updated);
    const manifestPath = join(validated.staged_paths.staging_root, "session.json");
    if (existsSync(validated.staged_paths.staging_root)) {
      await writeFile(manifestPath, JSON.stringify(validated, null, 2), "utf8");
    }

    return validated;
  }

  /**
   * Compatibility entrypoint. Staging manifests are not activation authority;
   * activation requires a validated generation, plan, and qualified host adapter.
   */
  async promote(
    generationValue: unknown,
    planValue?: unknown,
    filesystem?: QualifiedFilesystemAdapter,
  ): Promise<ActivationReceipt> {
    const generationResult = ApprovedGenerationSchema.safeParse(generationValue);
    if (!generationResult.success) {
      throw new ActivationAuthorityError(
        "Legacy assimilation sessions cannot promote active state; supply an ApprovedGeneration, ActivationPlan, and qualified filesystem adapter",
        "APPROVED_GENERATION_REQUIRED",
      );
    }
    if (planValue === undefined || filesystem === undefined) {
      throw new ActivationAuthorityError(
        "Activation requires a request-bound ActivationPlan and qualified filesystem adapter",
        "APPROVED_GENERATION_REQUIRED",
      );
    }
    const plan = ActivationPlanSchema.parse(planValue);
    const generation = generationResult.data;
    if (canonicalSerialize(plan.generation) !== canonicalSerialize(generation)) {
      throw new ActivationAuthorityError(
        "Activation plan does not bind the supplied approved generation",
        "APPROVED_GENERATION_REQUIRED",
      );
    }
    return await activateGeneration(plan as ActivationPlan, filesystem);
  }

  /**
   * Safely rolls back an assimilation session: unlinks staging directory with zero
   * canonical mutation, and appends error entry to audit ledger.
   */
  async rollback(
    sessionManifest: AssimilationSessionManifest,
    reason: string,
    auditLogPath?: string,
  ): Promise<RollbackResult> {
    const stagedRoot = sessionManifest.staged_paths.staging_root;

    // 1. Securely unlink staging directory
    if (existsSync(stagedRoot)) {
      await rm(stagedRoot, { recursive: true, force: true });
    }

    // 2. Append failure record to audit ledger
    await this.appendAuditLog(
      {
        event_type: "ROLLBACK_TRIGGERED",
        session_id: sessionManifest.session_id,
        framework_slug: sessionManifest.framework_slug,
        timestamp: this.now().toISOString(),
        status: "ROLLED_BACK",
        severity: "CRITICAL",
        reason,
        old_commit_sha: sessionManifest.source_target.old_commit_sha,
        new_commit_sha: sessionManifest.source_target.new_commit_sha,
      },
      auditLogPath,
    );

    return {
      success: true,
      state: "ROLLED_BACK",
      reason,
    };
  }

  private async appendAuditLog(
    entry: Record<string, unknown>,
    customPath?: string,
  ): Promise<void> {
    const targetPath = customPath
      ? isAbsolute(customPath)
        ? customPath
        : resolve(this.cwd, customPath)
      : this.auditLedgerPath;

    try {
      await mkdir(dirname(targetPath), { recursive: true });
      const handle = await open(targetPath, "a", 0o600);
      try {
        await handle.writeFile(`${JSON.stringify(entry)}\n`, "utf8");
      } finally {
        await handle.close();
      }
    } catch {
      // Non-fatal if audit write fails
    }
  }
}
