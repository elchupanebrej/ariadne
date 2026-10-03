import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const docPath = resolve(repoRoot, "docs/agents/git-plumbing.md");

// Plumbing only. NEVER run porcelain here:
// git status, git diff (un-cached), git commit, git update-index --refresh.
const runPlumbing = (args: string[], timeoutMs = 25_000): Promise<string> =>
  new Promise((resolveOut, reject) => {
    const child = execFile("git", args, { cwd: repoRoot, encoding: "utf8" }, (err, stdout) => {
      if (err) reject(err);
      else resolveOut(stdout);
    });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`timed out: git ${args.join(" ")}`));
    }, timeoutMs);
    child.on("exit", () => clearTimeout(timer));
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

describe("repo-defects-01: git porcelain hangs on the large /mnt/c working tree", () => {
  it("Given a checkout where porcelain hangs, When the agent reads the supported contract, Then a plumbing substitute is documented", async () => {
    const doc = await readFile(docPath, "utf8");
    // Forbidden porcelain is named so agents stop burning timeouts on it.
    for (const cmd of ["git status", "git commit", "git update-index --refresh"]) {
      expect(doc).toContain(cmd);
    }
    // Supported plumbing substitute is named with the commit recipe.
    for (const cmd of ["git add <explicit paths>", "git diff --cached", "git write-tree", "git commit-tree", "git update-ref"]) {
      expect(doc).toContain(cmd);
    }
    expect(doc).toMatch(/30s|30 s|under 30/i);
  });

  it("Given the documented substitute, When plumbing is invoked, Then review commands complete in seconds", async () => {
    // Each await rejects on timeout (>25s) instead of hanging the suite.
    const toplevel = (await runPlumbing(["rev-parse", "--show-toplevel"])).trim();
    expect(toplevel.length).toBeGreaterThan(0);

    const head = (await runPlumbing(["rev-parse", "HEAD"])).trim();
    expect(head).toMatch(/^[0-9a-f]{40}$/);

    const log = await runPlumbing(["log", "--oneline", "-3"]);
    expect(log.trim().length).toBeGreaterThan(0);

    const cachedStat = await runPlumbing(["diff", "--cached", "--stat"]);
    expect(typeof cachedStat).toBe("string");

    const others = await runPlumbing(["ls-files", "--others", "--exclude-standard", "--", "docs/agents"]);
    expect(typeof others).toBe("string");
  });

  it("Given a staged batch, When the commit recipe is followed, Then write-tree produces a tree without touching porcelain", async () => {
    const tree = (await runPlumbing(["write-tree"])).trim();
    expect(tree).toMatch(/^[0-9a-f]{40}$/);
  });
});
