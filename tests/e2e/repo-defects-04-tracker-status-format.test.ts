import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const trackerDoc = join(repoRoot, "docs/agents/issue-tracker.md");
const toTicketsSkill = join(repoRoot, ".agents/skills/to-tickets/SKILL.md");
const scratchDir = join(repoRoot, ".scratch");

const issuesDirs = (): string[] =>
  readdirSync(scratchDir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => join(scratchDir, e.name, "issues"))
    .filter((d) => {
      try {
        return readdirSync(d).length > 0;
      } catch {
        return false;
      }
    });

const issueFiles = (): string[] =>
  issuesDirs().flatMap((d) =>
    readdirSync(d)
      .filter((f) => f.endsWith(".md"))
      .map((f) => join(d, f)),
  );

describe("repo-defects-04: tracker status format drift", () => {
  it("Given status drift, When the tracker doc is read, Then plain Status: is the one documented convention", async () => {
    const doc = readFileSync(trackerDoc, "utf8");
    expect(doc).toMatch(/`Status: <value>`/);
    expect(doc).toContain("**Status:**");
    // The bold form is named only to forbid it.
    expect(doc).toMatch(/forbidden/i);
    expect(doc).toMatch(/grep '\^Status:'/);
  });

  // to-tickets is an externally installed skill, not repo-owned; assert its template only when present.
  it.skipIf(!existsSync(toTicketsSkill))("Given the documented convention, When the to-tickets template is read, Then it emits the plain form", async () => {
    const skill = readFileSync(toTicketsSkill, "utf8");
    expect(skill).toMatch(/^Status: ready-for-agent$/m);
    expect(skill).not.toContain("**Status:**");
  });

  it("Given every issue file, When scanned, Then each carries a plain Status: line and no bold status line", async () => {
    const files = issueFiles();
    expect(files.length).toBeGreaterThan(0);
    const offenders: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      if (!/^Status: /m.test(src) || /^\s*\*\*Status:?\*\*/m.test(src)) offenders.push(f);
    }
    expect(offenders).toEqual([]);
  });

  it("Given each issues/ directory, When ticket ids are collected, Then filename ids are unique and the doc says bare numbers are not ids", async () => {
    const doc = readFileSync(trackerDoc, "utf8");
    expect(doc).toMatch(/basename without extension/i);
    expect(doc).toMatch(/MUST be unique within its `issues\/` directory/);
    const dupDirs: string[] = [];
    for (const d of issuesDirs()) {
      const stems = readdirSync(d)
        .filter((f) => f.endsWith(".md"))
        .map((f) => f.slice(0, -".md".length));
      if (new Set(stems).size !== stems.length) dupDirs.push(d);
    }
    expect(dupDirs).toEqual([]);
  });
});
