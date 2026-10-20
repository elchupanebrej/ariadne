import { cp, mkdir, open, readFile, readdir, rm, writeFile, lstat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { isAbsolute, join, resolve, dirname, relative, sep } from "node:path";
import { randomUUID } from "node:crypto";
import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  applyFileSetAtomically,
  planNavigationPromotion,
  type NavigationFileWrite,
} from "../navigation/reconciliation.js";
import type { NavigationProjection } from "../navigation/projection.js";
import {
  ALLOWED_STATE_TRANSITIONS,
  AssimilationSessionManifestSchema,
  type AssimilationSessionManifest,
  type AssimilationSourceTarget,
  type AssimilationState,
} from "./lifecycle-schema.js";

const execFileAsync = promisify(execFile);

export class ActiveSessionConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ActiveSessionConflictError";
  }
}

async function collectCanonicalSnapshotWrites(
  staged: AssimilationSessionManifest["staged_paths"],
  targetSubstrate: string,
): Promise<NavigationFileWrite[]> {
  const writes: NavigationFileWrite[] = [];
  const copyTree = async (sourceRoot: string, targetRoot: string): Promise<void> => {
    if (!existsSync(sourceRoot)) return;
    const entries = await readdir(sourceRoot, { withFileTypes: true });
    for (const entry of entries) {
      const sourcePath = join(sourceRoot, entry.name);
      const targetPath = join(targetRoot, entry.name);
      const metadata = await lstat(sourcePath);
      if (entry.isDirectory()) {
        await copyTree(sourcePath, targetPath);
      } else if (entry.isFile()) {
        writes.push({
          path: targetPath,
          content: await readFile(sourcePath),
          executable: (metadata.mode & 0o111) !== 0,
        });
      } else {
        throw new Error(`Staged substrate path '${sourcePath}' is not a regular file or directory`);
      }
    }
  };

  await copyTree(staged.skills_dir, join(targetSubstrate, "skills"));
  for (const [sourcePath, destination] of [
    [staged.thread_manifest, join(targetSubstrate, "thread", "master-thread.json")],
    [staged.projections_file, join(targetSubstrate, "projections", "commands.json")],
    [staged.provenance_file, join(targetSubstrate, "provenance.json")],
    [join(staged.staging_root, "substrate-index.json"), join(targetSubstrate, "index.json")],
  ] as const) {
    if (!existsSync(sourcePath)) continue;
    const metadata = await lstat(sourcePath);
    if (!metadata.isFile()) throw new Error(`Staged substrate artifact '${sourcePath}' is not a regular file`);
    writes.push({
      path: destination,
      content: await readFile(sourcePath),
      executable: (metadata.mode & 0o111) !== 0,
    });
  }
  return writes;
}

export class InvalidStateTransitionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidStateTransitionError";
  }
}

export interface GitPlumbingCommitResult {
  treeSha: string;
  commitSha: string;
}

export type GitPlumbingRunner = (
  pathsToStage: string[],
  commitMessage: string,
  cwd?: string,
) => Promise<GitPlumbingCommitResult>;

export async function executeGitPlumbingCommit(
  pathsToStage: string[],
  commitMessage: string,
  cwd: string = process.cwd(),
): Promise<GitPlumbingCommitResult> {
  // Stage current files and tracked deletions separately so each git pathspec
  // stays explicit and does not trigger a repository-wide scan.
  const uniquePaths = [...new Set(pathsToStage)];
  const absolutePaths = uniquePaths.map((path) => isAbsolute(path) ? resolve(path) : resolve(cwd, path));
  const presentPaths = absolutePaths.filter((path) => existsSync(path));
  const deletedPaths = absolutePaths.filter((path) => !existsSync(path));
  const gitPathspec = (absolutePath: string): string => {
    const path = relative(resolve(cwd), absolutePath);
    if (path === ".." || path.startsWith(`..${sep}`)) {
      throw new Error(`Cannot stage path outside repository root: '${absolutePath}'`);
    }
    return path || ".";
  };
  if (presentPaths.length > 0) {
    await execFileAsync("git", ["add", "--", ...presentPaths.map(gitPathspec)], { cwd });
  }
  if (deletedPaths.length > 0) {
    await execFileAsync("git", ["add", "-u", "--", ...deletedPaths.map(gitPathspec)], { cwd });
  }

  // 2. Write tree
  const { stdout: treeOut } = await execFileAsync("git", ["write-tree"], { cwd });
  const treeSha = treeOut.trim();

  // 3. Obtain parent commit if HEAD exists
  let parentCommit: string | null = null;
  try {
    const { stdout: headOut } = await execFileAsync("git", ["rev-parse", "HEAD"], { cwd });
    parentCommit = headOut.trim();
  } catch {
    parentCommit = null;
  }

  // 4. Commit tree
  const commitTreeArgs = ["commit-tree", treeSha];
  if (parentCommit) {
    commitTreeArgs.push("-p", parentCommit);
  }
  commitTreeArgs.push("-m", commitMessage);

  const { stdout: commitOut } = await execFileAsync("git", commitTreeArgs, { cwd });
  const commitSha = commitOut.trim();

  // 5. Update ref
  await execFileAsync("git", ["update-ref", "HEAD", commitSha], { cwd });

  return { treeSha, commitSha };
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
  gitPlumbingRunner?: GitPlumbingRunner;
  now?: () => Date;
}

export interface PromotionResult {
  success: boolean;
  state: "COMMITTED";
  commit_sha: string;
  navigation?: {
    idempotent: boolean;
    conflicts: string[];
    output_paths: string[];
  };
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
  readonly gitPlumbingRunner?: GitPlumbingRunner;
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
    this.gitPlumbingRunner = options.gitPlumbingRunner;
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
   * Performs atomic POSIX promotion of staged micro-skills, Ariadne's Thread,
   * Proteus projections, and Provenance into canonical substrate, followed by Git commit.
   */
  async promote(
    sessionManifest: AssimilationSessionManifest,
    targetRoot?: string,
    navigationProjection?: NavigationProjection,
  ): Promise<PromotionResult> {
    const targetSubstrate = targetRoot
      ? isAbsolute(targetRoot)
        ? targetRoot
        : resolve(this.cwd, targetRoot)
      : this.substrateDir;

    const staged = sessionManifest.staged_paths;

    if (navigationProjection) {
      return await this.promoteManagedGeneration(sessionManifest, targetSubstrate, navigationProjection);
    }

    // 1. Promote staged micro-skills
    const targetSkillsDir = join(targetSubstrate, "skills");
    await mkdir(targetSkillsDir, { recursive: true });

    if (existsSync(staged.skills_dir)) {
      const skillEntries = await readdir(staged.skills_dir, { withFileTypes: true });
      for (const entry of skillEntries) {
        if (!entry.isDirectory()) continue;
        const sourceSkillDir = join(staged.skills_dir, entry.name);
        const destSkillDir = join(targetSkillsDir, entry.name);
        await cp(sourceSkillDir, destSkillDir, { recursive: true, force: true });
      }
    }

    // 2. Promote master-thread.json
    if (existsSync(staged.thread_manifest)) {
      const targetThreadDir = join(targetSubstrate, "thread");
      await mkdir(targetThreadDir, { recursive: true });
      await cp(staged.thread_manifest, join(targetThreadDir, "master-thread.json"), {
        force: true,
      });
    }

    // 3. Promote commands.json
    if (existsSync(staged.projections_file)) {
      const targetProjectionsDir = join(targetSubstrate, "projections");
      await mkdir(targetProjectionsDir, { recursive: true });
      await cp(staged.projections_file, join(targetProjectionsDir, "commands.json"), {
        force: true,
      });
    }

    // 4. Promote provenance.json
    if (existsSync(staged.provenance_file)) {
      await cp(staged.provenance_file, join(targetSubstrate, "provenance.json"), {
        force: true,
      });
    }

    // 5. Update registry pinned commit if registry.json exists
    const registryPath = join(this.baseDir, "registry.json");
    if (existsSync(registryPath)) {
      try {
        const raw = await readFile(registryPath, "utf8");
        const registry = JSON.parse(raw);
        if (registry && typeof registry === "object") {
          const sources = registry.frameworks ?? registry.sources;
          if (sources && sources[sessionManifest.framework_slug]) {
            sources[sessionManifest.framework_slug].pinned_commit_sha =
              sessionManifest.source_target.new_commit_sha;
            await writeFile(registryPath, JSON.stringify(registry, null, 2), "utf8");
          }
        }
      } catch {
        // Non-blocking if registry has custom format
      }
    }

    // 6. Execute Git Plumbing Commit
    let commitSha = "0000000000000000000000000000000000000000";
    const commitMsg = `chore(substrate): assimilate ${sessionManifest.framework_slug} at ${sessionManifest.source_target.new_commit_sha}`;
    const pathsToStage = [targetSubstrate];
    if (existsSync(registryPath)) {
      pathsToStage.push(registryPath);
    }

    if (this.gitPlumbingRunner) {
      const res = await this.gitPlumbingRunner(pathsToStage, commitMsg, this.cwd);
      commitSha = res.commitSha;
    } else if (existsSync(join(this.cwd, ".git"))) {
      try {
        const res = await executeGitPlumbingCommit(pathsToStage, commitMsg, this.cwd);
        commitSha = res.commitSha;
      } catch {
        // Fallback for git-less environments
      }
    }

    // 7. Session finalization and audit log
    await this.appendAuditLog({
      event_type: "PROMOTION_SUCCESS",
      session_id: sessionManifest.session_id,
      framework_slug: sessionManifest.framework_slug,
      old_commit_sha: sessionManifest.source_target.old_commit_sha,
      new_commit_sha: sessionManifest.source_target.new_commit_sha,
      commit_sha: commitSha,
      timestamp: this.now().toISOString(),
      status: "COMMITTED",
    });

    // 8. Safely unlink staging directory
    await rm(staged.staging_root, { recursive: true, force: true });

    return {
      success: true,
      state: "COMMITTED",
      commit_sha: commitSha,
    };
  }

  private async promoteManagedGeneration(
    sessionManifest: AssimilationSessionManifest,
    targetSubstrate: string,
    navigationProjection: NavigationProjection,
  ): Promise<PromotionResult> {
    const staged = sessionManifest.staged_paths;
    const navigationStageRoot = join(staged.staging_root, "navigation");
    const navigationPlan = await planNavigationPromotion({
      root: this.cwd,
      substrateRoot: targetSubstrate,
      projection: navigationProjection,
      stagedRoot: navigationStageRoot,
    });
    const writes = await collectCanonicalSnapshotWrites(staged, targetSubstrate);
    const registryPath = join(this.baseDir, "registry.json");
    if (existsSync(registryPath)) {
      try {
        const registry = JSON.parse(await readFile(registryPath, "utf8")) as Record<string, any>;
        const sources = registry.frameworks ?? registry.sources;
        if (sources && sources[sessionManifest.framework_slug]) {
          sources[sessionManifest.framework_slug].pinned_commit_sha = sessionManifest.source_target.new_commit_sha;
          writes.push({ path: registryPath, content: JSON.stringify(registry, null, 2) });
        }
      } catch {
        // Registry metadata is optional when a custom registry format is in use.
      }
    }

    const allWrites = [...writes, ...navigationPlan.writes];
    const gitPaths = [
      targetSubstrate,
      ...allWrites.map((write) => write.path),
      ...navigationPlan.deletes,
    ];
    if (existsSync(registryPath)) gitPaths.push(registryPath);

    let commitSha = "0000000000000000000000000000000000000000";
    const commitMessage = `chore(substrate): assimilate ${sessionManifest.framework_slug} at ${sessionManifest.source_target.new_commit_sha}`;
    await applyFileSetAtomically(allWrites, navigationPlan.deletes, async () => {
      if (this.gitPlumbingRunner) {
        const result = await this.gitPlumbingRunner([...new Set(gitPaths)], commitMessage, this.cwd);
        commitSha = result.commitSha;
      } else if (existsSync(join(this.cwd, ".git"))) {
        const result = await executeGitPlumbingCommit([...new Set(gitPaths)], commitMessage, this.cwd);
        commitSha = result.commitSha;
      }
    });

    await this.appendAuditLog({
      event_type: "PROMOTION_SUCCESS",
      session_id: sessionManifest.session_id,
      framework_slug: sessionManifest.framework_slug,
      old_commit_sha: sessionManifest.source_target.old_commit_sha,
      new_commit_sha: sessionManifest.source_target.new_commit_sha,
      commit_sha: commitSha,
      timestamp: this.now().toISOString(),
      status: "COMMITTED",
    });
    await rm(staged.staging_root, { recursive: true, force: true }).catch(() => undefined);

    return {
      success: true,
      state: "COMMITTED",
      commit_sha: commitSha,
      navigation: {
        idempotent: navigationPlan.idempotent,
        conflicts: navigationPlan.conflicts,
        output_paths: navigationPlan.managedOutputPaths,
      },
    };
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
