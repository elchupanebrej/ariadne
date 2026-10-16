import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  EXTERNAL_SKILLS,
  SKILL_BUNDLE,
  bundlePackageFiles,
  isBundleSkill,
  isExternalSkill,
} from "../../src/skills/skill-bundle.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "../..");

const CANONICAL_SKILLS = SKILL_BUNDLE;

describe("Package Manifest & Canonical Skills (Ticket 11)", () => {
  const pkgPath = join(repoRoot, "package.json");
  const pkg = JSON.parse(readFileSync(pkgPath, "utf-8"));

  describe("package.json manifest requirements", () => {
    it("declares version 0.2.0", () => {
      expect(pkg.version).toBe("0.2.0");
    });

    it("locks engines to Node ^22.0.0 || ^24.0.0 || ^26.0.0", () => {
      expect(pkg.engines?.node).toBe("^22.0.0 || ^24.0.0 || ^26.0.0");
    });

    it("registers both Ariadne and Evolution Lab command binaries", () => {
      expect(pkg.bin).toEqual({
        ariadne: "dist/cli/index.js",
        "evolution-lab": "bin/evolution-lab",
      });
    });

    it("explicitly enumerates both CLI assets, dist, the Skill Bundle, and public docs in files", () => {
      expect(pkg.files).toEqual(["bin", "dist", ...bundlePackageFiles(), "docs/evolution-lab-cli.md", "README.md", "LICENSE"]);
    });

    it("keeps external skills out of the published package", () => {
      for (const skill of EXTERNAL_SKILLS) {
        expect(pkg.files).not.toContain(`.agents/skills/${skill}`);
      }
    });
  });

  describe("Skill self-containment & isolation", () => {
    it("ensures .agents/skills/methodize-harness/ is completely absent", () => {
      const harnessPath = join(repoRoot, ".agents/skills/methodize-harness");
      expect(existsSync(harnessPath)).toBe(false);
    });

    it("detects external skills and classifies them as non-bundle members", () => {
      for (const skill of EXTERNAL_SKILLS) {
        expect(isBundleSkill(skill)).toBe(false);
        expect(isExternalSkill(skill)).toBe(true);
      }
    });

    for (const skill of CANONICAL_SKILLS) {
      it(`ensures ${skill} contains no symlinks or files escaping its directory`, () => {
        const skillDir = join(repoRoot, ".agents/skills", skill);
        expect(existsSync(skillDir)).toBe(true);

        const rootStat = lstatSync(skillDir);
        expect(rootStat.isSymbolicLink(), `${skill} skill directory must not be a symlink`).toBe(false);
        expect(rootStat.isDirectory(), `${skill} must be a directory`).toBe(true);

        function walk(dir: string): void {
          const entries = readdirSync(dir, { withFileTypes: true });
          for (const entry of entries) {
            const fullPath = join(dir, entry.name);
            expect(entry.isSymbolicLink(), `Symlink found: ${fullPath}`).toBe(false);

            if (entry.isDirectory()) {
              walk(fullPath);
            } else if (entry.isFile()) {
              const content = readFileSync(fullPath, "utf-8");
              const parentRefs = content.match(/\.\.\/[^\s)'"]+/g) || [];
              for (const ref of parentRefs) {
                const target = resolve(dir, ref);
                const rel = relative(skillDir, target);
                expect(
                  rel.startsWith(".."),
                  `File ${fullPath} contains relative path escaping skill directory: ${ref}`,
                ).toBe(false);
              }
            }
          }
        }

        walk(skillDir);
      });
    }
  });

  describe("Example check scripts", () => {
    for (const skill of CANONICAL_SKILLS) {
      it(`runs example/check.mjs for ${skill} successfully`, () => {
        const checkScript = join(repoRoot, ".agents/skills", skill, "example/check.mjs");
        expect(existsSync(checkScript), `${skill}/example/check.mjs must exist`).toBe(true);

        const stdout = execFileSync(process.execPath, [checkScript], {
          cwd: repoRoot,
          encoding: "utf-8",
          stdio: ["ignore", "pipe", "pipe"],
        });

        expect(stdout).toContain("All verification checks passed!");
      });
    }
  });

  describe("Scenario: Packaged skills parity with amended production-readiness specification (Ticket 27)", () => {
    it("Given the canonical specification, when inspecting packaged skills, then exactly 2 bundled skills (ariadne, ariadne-prime) are shipped", () => {
      expect(SKILL_BUNDLE).toEqual(["ariadne", "ariadne-prime"]);
      expect(SKILL_BUNDLE).toHaveLength(2);

      const expectedFiles = ["bin", "dist", ...bundlePackageFiles(), "docs/evolution-lab-cli.md", "README.md", "LICENSE"];
      expect(pkg.files).toEqual(expectedFiles);

      const packagedSkillEntries = pkg.files.filter((entry: string) =>
        entry.startsWith(".agents/skills/"),
      );
      expect(packagedSkillEntries).toEqual([
        ".agents/skills/ariadne",
        ".agents/skills/ariadne-prime",
      ]);
    });

    it("Given external companion skills, when verifying packaging, then they are strictly excluded from package files to prevent license/attribution leakage", () => {
      expect(EXTERNAL_SKILLS).toEqual(["codebase-design", "domain-modeling", "grilling"]);
      for (const skill of EXTERNAL_SKILLS) {
        expect(pkg.files).not.toContain(`.agents/skills/${skill}`);
        expect(isBundleSkill(skill)).toBe(false);
        expect(isExternalSkill(skill)).toBe(true);
      }
    });

    it("Given the canonical specification in .scratch/production-readiness/spec.md, when read, then it explicitly declares the 2 canonical bundled skills and documents external skill exclusion", () => {
      const specPath = join(repoRoot, ".scratch/production-readiness/spec.md");
      expect(existsSync(specPath)).toBe(true);
      const specContent = readFileSync(specPath, "utf-8");

      expect(specContent).toMatch(/Packaged Agent Skills.*two canonical skills bundled.*ariadne.*ariadne-prime/i);
      expect(specContent).toMatch(/exactly two canonical skills under `\.agents\/skills\/`/i);
      expect(specContent).toMatch(/SKILL_BUNDLE/);
      expect(specContent).toMatch(/Matt Pocock/);
      expect(specContent).toMatch(/Lock `"files"` array to `dist`, the 2 canonical skills/i);
    });
  });
});

