import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const configPath = resolve(repoRoot, "vitest.config.ts");

// Plumbing only. NEVER run porcelain here:
// git status, git diff (un-cached), git commit, git update-index --refresh.
const runPlumbing = (args: string[], timeoutMs = 25_000): Promise<string> =>
  new Promise((resolveOut, reject) => {
    const child = execFile("git", args, { cwd: repoRoot, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }, (err, stdout) => {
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

describe("repo-defects-02: vitest collects eval/** workspace test files", () => {
  it("Given no default exclusion for eval, When the vitest config is read, Then eval/** is excluded", async () => {
    const config = await readFile(configPath, "utf8");
    expect(config).toContain("eval/**");
    expect(config).toMatch(/exclude/);
  });

  it("Given tracked eval test files exist, When they are listed, Then each falls under the excluded eval/** prefix", async () => {
    const out = await runPlumbing(["ls-files", "--", "eval"]);
    const files = out.split("\n").map((l) => l.trim()).filter(Boolean);
    const testLike = files.filter((f) => /\.(test|spec)\.[cm]?[jt]s$/.test(f));
    // The ticket's premise: eval embeds workspaces with their own test files.
    expect(testLike.length).toBeGreaterThan(0);
    for (const f of testLike) {
      expect(f.startsWith("eval/")).toBe(true);
    }
    // Config excludes the whole prefix, so none of these can be collected.
    const config = await readFile(configPath, "utf8");
    expect(config).toContain('"eval/**"');
  });

  it("Given the exclude override, When defaults are handled, Then stock vitest excludes are preserved", async () => {
    const config = await readFile(configPath, "utf8");
    // Spreading configDefaults.exclude keeps node_modules/dist/etc. excluded.
    expect(config).toContain("configDefaults");
  });
});
