import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const wrapperPath = resolve(repoRoot, "tests/pack/pack-smoke.test.ts");
const packageJsonPath = resolve(repoRoot, "package.json");
const ciPath = resolve(repoRoot, ".github/workflows/ci.yml");
const scriptPath = resolve(repoRoot, "scripts/pack-smoke.mjs");

describe("repo-defects-03: pack-smoke gate ownership", () => {
  it("Given full-suite parallel load flakes real installs, When the wrapper is read, Then the heavy test is opt-in via ARIADNE_PACK_SMOKE", async () => {
    const src = await readFile(wrapperPath, "utf8");
    expect(src).toContain("ARIADNE_PACK_SMOKE");
    expect(src).toMatch(/it\.skip/);
    expect(src).toContain("runs scripts/pack-smoke.mjs successfully verifying npm, pnpm, and yarn");
  });

  it("Given the wrapper skips heavy installs by default, When the fast checks are read, Then zero-leakage pattern tests stay unconditional", async () => {
    const src = await readFile(wrapperPath, "utf8");
    expect(src).toContain('it("scripts/pack-smoke.mjs exists"');
    expect(src).toContain('it("enforces zero-leakage pattern rules against disallowed files"');
    expect(src).toContain('it("permits only allowed files under the strict allowlist"');
  });

  it("Given the wrapper no longer owns installs, When package scripts are read, Then npm run pack:smoke remains the authoritative gate", async () => {
    const pkg = JSON.parse(await readFile(packageJsonPath, "utf8"));
    expect(pkg.scripts["pack:smoke"]).toBe("node scripts/pack-smoke.mjs");
    const script = await readFile(scriptPath, "utf8");
    expect(script).toContain("ALL SMOKE TESTS PASSED");
  });

  it("Given npm run pack:smoke owns the gate, When CI is read, Then the dedicated Pack smoke step is retained", async () => {
    const ci = await readFile(ciPath, "utf8");
    expect(ci).toContain("Pack smoke");
    expect(ci).toContain("npm run pack:smoke");
  });
});
