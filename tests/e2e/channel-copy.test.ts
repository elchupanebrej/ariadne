import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SKILL_BUNDLE } from "../../src/skills/skill-bundle.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "../..");
const readmePath = join(repoRoot, "README.md");

describe("Scenario: Channel copy and installation quickstart", () => {
  const readmeContent = readFileSync(readmePath, "utf-8");

  it("Scenario: README leads with two npm commands producing working bundle", () => {
    // Locate the ## Install section
    const installIndex = readmeContent.indexOf("## Install");
    expect(installIndex, "README.md must contain a '## Install' section").toBeGreaterThanOrEqual(0);

    const installSection = readmeContent.slice(installIndex);

    // npm quickstart must precede the skills.sh route
    const npmRouteIndex = installSection.indexOf("npm install ariadne-reasoning");
    const skillsRouteIndex = installSection.indexOf("npx skills add");
    expect(npmRouteIndex, "README must contain 'npm install ariadne-reasoning'").toBeGreaterThanOrEqual(0);
    expect(skillsRouteIndex, "README must contain 'npx skills add'").toBeGreaterThanOrEqual(0);
    expect(npmRouteIndex, "npm route must precede skills.sh route").toBeLessThan(skillsRouteIndex);

    // The two npm commands in order yielding a working bundle
    const npmBlockRegex = /npm install ariadne-reasoning\s+# CLI\r?\n\s*npx ariadne install\s+# Skill Bundle into \.agents\/skills/;
    expect(
      installSection,
      "README must lead with 'npm install ariadne-reasoning' followed by 'npx ariadne install'",
    ).toMatch(npmBlockRegex);
  });

  it("Scenario: skills.sh instructions name exact slugs @ariadne and @ariadne-prime without wildcards", () => {
    const installIndex = readmeContent.indexOf("## Install");
    const installSection = readmeContent.slice(installIndex);

    // Command must explicitly name exact slugs
    const skillsAddCmd = "npx skills add elchupanebrej/ariadne --skill @ariadne --skill @ariadne-prime";
    expect(installSection).toContain(skillsAddCmd);

    // For every bundled skill, its exact slug must be present
    for (const skill of SKILL_BUNDLE) {
      expect(installSection).toContain(`@${skill}`);
    }

    // Broad wildcard must not be recommended / presented as installation command
    expect(installSection).not.toMatch(/npx skills add[^\n\r]*--skill '\*'/);
    expect(installSection).not.toMatch(/npx skills add[^\n\r]*--skill "\*"/);

    // Must explain why wildcards are forbidden (surfacing external skills)
    expect(installSection).toMatch(
      /broad multi-skill wildcard|multi-skill wildcard/i,
    );
    expect(installSection).toMatch(
      /external skills/i,
    );
  });

  it("Scenario: README states either order works and each half detects the other", () => {
    const installIndex = readmeContent.indexOf("## Install");
    const installSection = readmeContent.slice(installIndex);

    // Either install order works
    expect(installSection).toMatch(/either install order works/i);

    // Each half detects the other
    expect(installSection).toMatch(/each half detects the other/i);

    // CLI first -> ariadne status reports missing skills
    expect(installSection).toMatch(/ariadne status/);
    expect(installSection).toMatch(/missing/i);
    expect(installSection).toMatch(/ariadne install/);

    // Skills first -> CLI guard / frontmatter detects missing binary
    expect(installSection).toMatch(/CLI guard/i);
    expect(installSection).toMatch(/first line of the agent('s)? reply/i);
    expect(installSection).toMatch(/project-scoped install options/i);

    // Clarifies that presentation order is not a priority statement
    expect(installSection).toMatch(/not a priority statement/i);
  });

  it("Scenario: Both channel update commands and install --check drift detector are documented", () => {
    const installIndex = readmeContent.indexOf("## Install");
    const installSection = readmeContent.slice(installIndex);

    // Both update commands
    expect(installSection).toContain("npm update ariadne-reasoning");
    expect(installSection).toContain("npx skills update");

    // Drift detector
    expect(installSection).toMatch(/ariadne install --check/);
    expect(installSection).toMatch(/drift/i);

    // Report classifications
    expect(installSection).toMatch(/match/);
    expect(installSection).toMatch(/mismatch/);
    expect(installSection).toMatch(/missing/);
    expect(installSection).toMatch(/foreign/);
  });

  it("Scenario: Documentation states skills carry no versions", () => {
    const installIndex = readmeContent.indexOf("## Install");
    const installSection = readmeContent.slice(installIndex);

    // Plainly states skills carry no versions
    expect(installSection).toMatch(/skills carry no version numbers/i);
    expect(installSection).toMatch(/only channel with versions/i);
  });

  it("Scenario: Bundled skills frontmatter declares CLI requirement", () => {
    const installIndex = readmeContent.indexOf("## Install");
    const installSection = readmeContent.slice(installIndex);

    // README documents that frontmatter declares CLI requirement
    expect(installSection).toMatch(/Requires the `ariadne-reasoning` CLI\./);

    // Bundled skills on disk must also declare it in frontmatter
    for (const skill of SKILL_BUNDLE) {
      const skillPath = join(repoRoot, ".agents/skills", skill, "SKILL.md");
      expect(existsSync(skillPath), `${skill}/SKILL.md must exist`).toBe(true);

      const skillContent = readFileSync(skillPath, "utf-8");
      const match = skillContent.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      expect(match, `${skill}/SKILL.md must have frontmatter`).not.toBeNull();

      const frontmatter = match![1];
      expect(
        frontmatter,
        `${skill}/SKILL.md frontmatter must declare CLI requirement`,
      ).toMatch(/Requires the `ariadne-reasoning` CLI\./);
    }
  });
});
