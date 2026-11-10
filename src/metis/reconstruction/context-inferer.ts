import { readdir, stat, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { ContextPointerType } from "../substrate/manifest-schema.js";

const execFileAsync = promisify(execFile);

export class AmbiguousContextError extends Error {
  public readonly pointerType: ContextPointerType;
  public readonly candidates?: string[];

  constructor(pointerType: ContextPointerType, message?: string, candidates?: string[]) {
    super(
      message ??
        `Could not resolve ambiguous context pointer "${pointerType}"${
          candidates && candidates.length > 0 ? ` (multiple candidates: ${candidates.join(", ")})` : ""
        }`
    );
    this.name = "AmbiguousContextError";
    this.pointerType = pointerType;
    this.candidates = candidates;
  }
}

export type GitRunner = (cmd: string, args: string[]) => Promise<string>;

export type HitLPromptCallback = (
  pointerType: ContextPointerType,
  description?: string
) => Promise<string | undefined> | string | undefined;

export interface ContextInfererOptions {
  cwd?: string;
  gitRunner?: GitRunner;
  promptFallback?: HitLPromptCallback;
  afkMode?: boolean;
}

export class DaedalusContextInferer {
  public readonly cwd: string;
  public readonly gitRunner: GitRunner;
  public readonly promptFallback?: HitLPromptCallback;
  public readonly afkMode: boolean;

  constructor(options?: ContextInfererOptions) {
    this.cwd = options?.cwd ?? process.cwd();
    this.afkMode = options?.afkMode ?? false;
    this.promptFallback = options?.promptFallback;

    this.gitRunner =
      options?.gitRunner ??
      (async (cmd: string, args: string[]) => {
        const { stdout } = await execFileAsync(cmd, args, {
          cwd: this.cwd,
          timeout: 5000,
        });
        return stdout.trim();
      });
  }

  /**
   * Tier 1: Git topography inference.
   * Resolves WORKTREE_ROOT or DIFF_RANGE via git plumbing.
   */
  async inferTier1GitTopography(pointerType: ContextPointerType): Promise<string | undefined> {
    if (pointerType === "WORKTREE_ROOT") {
      try {
        const root = await this.gitRunner("git", ["rev-parse", "--show-toplevel"]);
        if (root) return root;
      } catch {
        return this.cwd;
      }
      return this.cwd;
    }

    if (pointerType === "DIFF_RANGE") {
      // 1. Try finding merge-base against default branches
      const defaultBranches = ["origin/main", "main", "origin/master", "master"];
      for (const branch of defaultBranches) {
        try {
          const mergeBase = await this.gitRunner("git", ["merge-base", "HEAD", branch]);
          if (mergeBase) {
            return `${mergeBase}..HEAD`;
          }
        } catch {
          // branch might not exist, continue
        }
      }

      // 2. Try previous commit HEAD~1
      try {
        const prev = await this.gitRunner("git", ["rev-parse", "HEAD~1"]);
        if (prev) {
          return "HEAD~1..HEAD";
        }
      } catch {
        // repo might have single commit
      }

      // 3. Single commit or HEAD
      try {
        const head = await this.gitRunner("git", ["rev-parse", "HEAD"]);
        if (head) {
          return "HEAD";
        }
      } catch {
        return undefined;
      }
    }

    return undefined;
  }

  /**
   * Tier 2: Workspace inspection inference.
   * Scans .scratch/, .planning/, .superpowers/ for active plans, specs, issues, or domain docs.
   */
  async inferTier2Workspace(pointerType: ContextPointerType): Promise<string | undefined> {
    if (pointerType === "PLAN_POINTER") {
      const candidates = await this.findPlanCandidates();
      if (candidates.length === 1) {
        return candidates[0];
      }
      if (candidates.length > 1) {
        if (this.afkMode) {
          return await this.pickNewestFile(candidates);
        }
        throw new AmbiguousContextError(
          pointerType,
          `Multiple candidate plan files found in workspace: ${candidates.join(", ")}. Please specify explicitly.`,
          candidates
        );
      }
      return undefined;
    }

    if (pointerType === "TASK_PROMPT") {
      const issueCandidates = await this.findTaskPromptCandidates();
      if (issueCandidates.length === 1) {
        return issueCandidates[0].prompt;
      }
      if (issueCandidates.length > 1) {
        if (this.afkMode) {
          issueCandidates.sort((a, b) => b.mtime - a.mtime);
          return issueCandidates[0].prompt;
        }
        throw new AmbiguousContextError(
          pointerType,
          `Multiple candidate task issues found in workspace. Please specify task prompt explicitly.`,
          issueCandidates.map((c) => c.prompt)
        );
      }
      return undefined;
    }

    if (pointerType === "DOMAIN_CONTEXT") {
      const domainDocs = ["CONTEXT.md", "docs/domain.md", "GLOSSARY.md"];
      for (const doc of domainDocs) {
        const fullPath = join(this.cwd, doc);
        try {
          const s = await stat(fullPath);
          if (s.isFile()) {
            return doc;
          }
        } catch {
          // ignore
        }
      }
    }

    return undefined;
  }

  /**
   * Tier 3: HitL prompt fallback.
   * If callback is provided, asks user; otherwise returns undefined.
   */
  async inferTier3HitLFallback(
    pointerType: ContextPointerType,
    description?: string
  ): Promise<string | undefined> {
    if (this.promptFallback) {
      const answer = await this.promptFallback(pointerType, description);
      if (answer && answer.trim()) {
        return answer.trim();
      }
    }
    return undefined;
  }

  /**
   * Cascading 3-tier resolution.
   * Tier 1 (Git) -> Tier 2 (Workspace) -> Tier 3 (HitL prompt fallback)
   */
  async infer(
    pointerType: ContextPointerType,
    options?: { required?: boolean; description?: string }
  ): Promise<string | undefined> {
    const required = options?.required ?? true;

    // Tier 1: Git Topography
    const tier1Result = await this.inferTier1GitTopography(pointerType);
    if (tier1Result) {
      return tier1Result;
    }

    // Tier 2: Workspace Inspection
    try {
      const tier2Result = await this.inferTier2Workspace(pointerType);
      if (tier2Result) {
        return tier2Result;
      }
    } catch (err) {
      if (err instanceof AmbiguousContextError) {
        // Try Tier 3 fallback before throwing
        const fallback = await this.inferTier3HitLFallback(pointerType, options?.description);
        if (fallback) {
          return fallback;
        }
        if (required) {
          throw err;
        }
        return undefined;
      }
      throw err;
    }

    // Tier 3: HitL Fallback
    const tier3Result = await this.inferTier3HitLFallback(pointerType, options?.description);
    if (tier3Result) {
      return tier3Result;
    }

    if (required) {
      throw new AmbiguousContextError(
        pointerType,
        `Could not infer required context pointer "${pointerType}" from git topography or workspace state.`
      );
    }

    return undefined;
  }

  private async findPlanCandidates(): Promise<string[]> {
    const candidates: string[] = [];
    const roots = [".scratch", ".planning", join(".superpowers", "sdd")];

    for (const relRoot of roots) {
      const dirPath = join(this.cwd, relRoot);
      try {
        const entries = await readdir(dirPath, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isDirectory()) {
            const subDir = join(dirPath, entry.name);
            for (const targetName of ["plan.md", "spec.md"]) {
              const fullPath = join(subDir, targetName);
              try {
                const s = await stat(fullPath);
                if (s.isFile()) {
                  candidates.push(relative(this.cwd, fullPath).replace(/\\/g, "/"));
                }
              } catch {
                // ignore
              }
            }
          } else if (entry.isFile() && (entry.name === "plan.md" || entry.name === "spec.md")) {
            candidates.push(relative(this.cwd, join(dirPath, entry.name)).replace(/\\/g, "/"));
          }
        }
      } catch {
        // Root directory does not exist, ignore
      }
    }

    return candidates;
  }

  private async findTaskPromptCandidates(): Promise<{ prompt: string; mtime: number }[]> {
    const candidates: { prompt: string; mtime: number }[] = [];
    const roots = [".scratch", ".planning"];

    for (const relRoot of roots) {
      const dirPath = join(this.cwd, relRoot);
      try {
        const entries = await readdir(dirPath, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isDirectory()) {
            const issuesDir = join(dirPath, entry.name, "issues");
            try {
              const issueFiles = await readdir(issuesDir, { withFileTypes: true });
              for (const issueFile of issueFiles) {
                if (issueFile.isFile() && issueFile.name.endsWith(".md")) {
                  const fullPath = join(issuesDir, issueFile.name);
                  const fileStat = await stat(fullPath);
                  const content = await readFile(fullPath, "utf8");

                  // Extract title from `# Title`
                  const titleMatch = content.match(/^#\s+(.+)$/m);
                  if (titleMatch) {
                    candidates.push({
                      prompt: titleMatch[1].trim(),
                      mtime: fileStat.mtimeMs,
                    });
                  }
                }
              }
            } catch {
              // no issues folder
            }
          }
        }
      } catch {
        // ignore
      }
    }

    return candidates;
  }

  private async pickNewestFile(filePaths: string[]): Promise<string> {
    let newest = filePaths[0];
    let maxMtime = -1;

    for (const filePath of filePaths) {
      try {
        const s = await stat(join(this.cwd, filePath));
        if (s.mtimeMs > maxMtime) {
          maxMtime = s.mtimeMs;
          newest = filePath;
        }
      } catch {
        // ignore
      }
    }

    return newest;
  }
}
