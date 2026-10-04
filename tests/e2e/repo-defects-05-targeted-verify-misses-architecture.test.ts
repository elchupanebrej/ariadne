import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const packageJsonPath = resolve(repoRoot, "package.json");
const implementSkillPath = resolve(repoRoot, "AGENTS.md");
const archTestPath = resolve(repoRoot, "tests/architecture/engine-only-imports.test.ts");
const narratePath = resolve(repoRoot, "src/cli/commands/narrate.ts");
const ticketPath = resolve(
  repoRoot,
  ".scratch/repo-defects/issues/05-targeted-verify-misses-architecture.md",
);

describe("repo-defects-05: targeted implement-verification misses architecture invariants", () => {
  it("Given feature-area targeted runs, When package scripts are read, Then a cheap test:arch gate runs the architecture invariants", async () => {
    const pkg = JSON.parse(await readFile(packageJsonPath, "utf8"));
    expect(pkg.scripts["test:arch"]).toContain("tests/architecture");
    expect(pkg.scripts["test:arch"]).toMatch(/vitest run/);
  });

  it("Given the test:arch gate, When implement guidance is read, Then any src/ change requires it alongside targeted suites", async () => {
    const skill = await readFile(implementSkillPath, "utf8");
    expect(skill).toContain("npm run test:arch");
    expect(skill).toContain("tests/architecture/");
    expect(skill).toMatch(/never land on targeted-only green/i);
  });

  it("Given the narrate.ts barrel-import regression class, When the invariant and narrate source are read, Then the invariant covers the barrel and narrate uses the deep module", async () => {
    const invariant = await readFile(archTestPath, "utf8");
    expect(invariant).toContain("src/graph/index.ts");
    expect(invariant).toMatch(/SCAN_ROOTS = \["src"/);
    const narrate = await readFile(narratePath, "utf8");
    expect(narrate).not.toMatch(/graph\/index\.js/);
    expect(narrate).toContain("../../graph/narrative-engine.js");
  });

  it("Given the decided mechanism, When the ticket is read, Then test:arch is recorded and the ticket is resolved", async () => {
    const ticket = await readFile(ticketPath, "utf8");
    expect(ticket).toContain("test:arch");
    expect(ticket).toMatch(/^Status: resolved$/m);
  });
});
