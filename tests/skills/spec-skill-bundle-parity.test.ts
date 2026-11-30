import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SKILL_BUNDLE } from "../../src/skills/skill-bundle.js";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const spec = readFileSync(resolve(repoRoot, ".scratch/production-readiness/spec.md"), "utf-8");
const pkg = JSON.parse(readFileSync(resolve(repoRoot, "package.json"), "utf-8"));

function sectionNinePointThree(): string {
  const section = spec.split("### 9.3 Strict Tarball Manifest Allowlist")[1];
  return section?.split("```text")[1]?.split("```")[0] ?? "";
}

const allowlist = sectionNinePointThree();
const allowedSkills = [...allowlist.matchAll(/^\.agents\/skills\/([a-z0-9-]+)\/\*\*/gm)].map(
  (match) => match[1],
);
const packagedSkills = pkg.files
  .filter((file: string) => file.startsWith(".agents/skills/"))
  .map((file: string) => file.slice(".agents/skills/".length));

const sorted = (names: readonly string[]) => [...names].sort();

describe("production-readiness spec skill allowlist parity", () => {
  it("lists exactly the skills in SKILL_BUNDLE", () => {
    expect(sorted(allowedSkills)).toEqual(sorted(SKILL_BUNDLE));
  });

  it("lists exactly the skills in package.json#files", () => {
    expect(sorted(allowedSkills)).toEqual(sorted(packagedSkills));
  });

  it("allows the Metis CLI reference", () => {
    expect(allowlist).toMatch(/^docs\/metis-cli\.md\b/m);
  });
});
