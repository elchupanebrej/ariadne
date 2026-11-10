// UAT for issue 10: Single Skill Bundle inventory.
//
// Feature: Single Skill Bundle inventory
//   The install surface, the packaging smoke check, and the canonical-skills
//   assertions all derive Skill Bundle membership from one inventory module
//   instead of restating the list.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  EXTERNAL_SKILLS,
  SKILL_BUNDLE,
  bundlePackageFiles,
  bundleTarballAllowedPatterns,
  bundleTarballRequiredFiles,
  externalTarballDisallowedEntries,
  isBundleSkill,
  isExternalSkill,
} from "../../src/skills/skill-bundle.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "../..");

const frontmatter = (skill: string): string => {
  const text = readFileSync(join(repoRoot, ".agents/skills", skill, "SKILL.md"), "utf-8");
  const match = text.match(/^---\n([\s\S]*?)\n---/);
  expect(match, `${skill}/SKILL.md must start with a frontmatter block`).not.toBeNull();
  return match![1];
};

describe("Feature: Single Skill Bundle inventory (issue 10)", () => {
  it("Given the inventory module, When reading membership, Then the bundle is the router and its extracted skills and externals are distinct non-members", () => {
    expect(SKILL_BUNDLE).toContain("ariadne");
    expect(SKILL_BUNDLE).toContain("ariadne-prime");
    const router = readFileSync(join(repoRoot, ".agents/skills/ariadne/SKILL.md"), "utf-8");
    for (const [, routedSkill] of router.matchAll(/`(ariadne-[a-z-]+)`/g)) {
      if (routedSkill !== "ariadne-reasoning") expect(SKILL_BUNDLE).toContain(routedSkill);
    }
    expect([...EXTERNAL_SKILLS].sort()).toEqual(["codebase-design", "domain-modeling", "grilling"]);
    expect(SKILL_BUNDLE.filter((skill) => (EXTERNAL_SKILLS as readonly string[]).includes(skill))).toEqual([]);

    for (const skill of [...SKILL_BUNDLE, ...EXTERNAL_SKILLS, "methodize", "unknown-skill"]) {
      expect(isBundleSkill(skill)).toBe((SKILL_BUNDLE as readonly string[]).includes(skill));
      expect(isExternalSkill(skill)).toBe((EXTERNAL_SKILLS as readonly string[]).includes(skill));
    }
  });

  it("Given the published manifest, When comparing against the inventory, Then package.json files enumerates the CLI, docs, and exact skill bundle", () => {
    const pkg = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf-8"));
    expect(pkg.files).toEqual(["bin", "dist", ...bundlePackageFiles(), ".agents/skills/evolution-lab", "docs/metis-cli.md", "README.md", "LICENSE"]);
    for (const skill of EXTERNAL_SKILLS) {
      expect(pkg.files).not.toContain(`.agents/skills/${skill}`);
    }
  });

  it("Given the on-disk skills tree, When classifying entries via the inventory, Then bundle members are present and valid while externals exist but are not members", () => {
    for (const skill of SKILL_BUNDLE) {
      expect(existsSync(join(repoRoot, ".agents/skills", skill))).toBe(true);
      const fields = frontmatter(skill);
      expect(fields).toMatch(/^name: /m);
      expect(fields).toMatch(/^description: /m);

    }
    for (const entry of bundleTarballRequiredFiles()) {
      expect(existsSync(join(repoRoot, entry.replace(/^package\//, "")))).toBe(true);
    }
    for (const skill of EXTERNAL_SKILLS) {
      expect(isBundleSkill(skill)).toBe(false);
      expect(isExternalSkill(skill)).toBe(true);
    }
  });

  it("Given the packaging expectations derived from the inventory, When a skill is removed from the bundle, Then the manifest and tarball assertions fail without further edits", () => {
    const reduced = SKILL_BUNDLE.filter((skill) => skill !== "ariadne-prime");
    expect(reduced).toHaveLength(SKILL_BUNDLE.length - 1);

    const pkg = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf-8"));
    expect(pkg.files).not.toEqual(["dist", ...bundlePackageFiles(reduced), "README.md", "LICENSE"]);

    const allowed = bundleTarballAllowedPatterns(reduced);
    const removedEntry = bundleTarballRequiredFiles().find((entry) => entry.includes("ariadne-prime"));
    expect(removedEntry).toBeDefined();
    expect(allowed.some((pattern) => pattern.test(removedEntry!))).toBe(false);

    const disallowed = externalTarballDisallowedEntries().map(({ pattern }) => pattern);
    expect(disallowed.some((pattern) => pattern.test("package/.agents/skills/grilling/SKILL.md"))).toBe(true);
  });
});
