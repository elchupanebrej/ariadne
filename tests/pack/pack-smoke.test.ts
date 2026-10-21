import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  bundleTarballRequiredFiles,
  bundleTarballAllowedPatterns,
  externalTarballDisallowedEntries,
} from "../../src/skills/skill-bundle.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "../..");
const packSmokeScript = join(repoRoot, "scripts/pack-smoke.mjs");

describe("Tarball Zero-Leakage & Clean Consumer Smoke (Ticket 12)", () => {
  it("scripts/pack-smoke.mjs exists", () => {
    expect(existsSync(packSmokeScript)).toBe(true);
  });

  it("checks both Evolution Lab binaries from a clean packed consumer", () => {
    const script = readFileSync(packSmokeScript, "utf8");
    expect(script).toContain('["evolution-lab", ["evolution-lab", "--help"]]');
    expect(script).toContain('["ariadne lab", ["ariadne", "lab", "--help"]]');
    expect(script).toMatch(/const evolutionLabCommands = \[[\s\S]*?"sync"[\s\S]*?"daemon"/);
    expect(script).toContain('"package/bin/evolution-lab"');
    expect(script).toContain('"package/docs/evolution-lab-cli.md"');
    expect(script).toContain("assertEvolutionLabCliSmoke(consumerNpm, \"npm\")");
    expect(script).toContain("assertEvolutionLabCliSmoke(consumerPnpm, \"pnpm\")");
    expect(script).toContain("assertEvolutionLabCliSmoke(consumerYarn, \"yarn\")");
    expect(script).toContain('filter((path) => path.endsWith("/example/check.mjs"))');
  });

  it("runs only canonical skill checkers declared as required package files", () => {
    const requiredCheckers = bundleTarballRequiredFiles()
      .filter((path) => path.endsWith("/example/check.mjs"));

    expect(requiredCheckers).toEqual([
      "package/.agents/skills/ariadne/example/check.mjs",
      "package/.agents/skills/ariadne-prime/example/check.mjs",
    ]);
  });

  it("packages the compose migration reference used by the installed skill", () => {
    const script = readFileSync(packSmokeScript, "utf8");
    expect(script).toContain('"package/.agents/skills/evolution-lab/SKILL.md"');
    expect(script).toContain('"package/.agents/skills/evolution-lab/references/judgment-templates.md"');
    expect(script).toContain("nav version");
    expect(script).toContain("compose migrate");
    expect(script).toContain("tests/fixtures/installed-navigation-pilot/outputs.json");
    expect(script).toContain("const navigationPilotRoot = cwd;");
    expect(script).toContain("INVALID_RESULT_OCCURRENCE");
    expect(script).toContain('terminal?.status !== "complete"');
  });

  it("enforces zero-leakage pattern rules against disallowed files", () => {
    const DISALLOWED_PATTERNS = [
      { pattern: /^package\/src(\/|$)/, label: "package/src/**" },
      { pattern: /^package\/tests?(\/|$)/, label: "package/tests/** or package/test/**" },
      { pattern: /^package\/tsconfig.*\.json$/, label: "package/tsconfig*.json" },
      { pattern: /^package\/vitest\.config\.ts$/, label: "package/vitest.config.ts" },
      { pattern: /^package\/\.github(\/|$)/, label: "package/.github/**" },
      { pattern: /^package\/\.scratch(\/|$)/, label: "package/.scratch/**" },
      { pattern: /^package\/\.planning(\/|$)/, label: "package/.planning/**" },
      { pattern: /^package\/scripts(\/|$)/, label: "package/scripts/**" },
      { pattern: /^package\/\.agents\/skills\/methodize-harness(\/|$)/, label: "package/.agents/skills/methodize-harness/**" },
      ...externalTarballDisallowedEntries(),
    ];

    const leakedSamples = [
      "package/src/index.ts",
      "package/src/core/errors.ts",
      "package/tests/cli/status.test.ts",
      "package/test/fixtures/foo.json",
      "package/tsconfig.json",
      "package/tsconfig.build.json",
      "package/vitest.config.ts",
      "package/.github/workflows/ci.yml",
      "package/.scratch/production-readiness/spec.md",
      "package/.planning/STATE.md",
      "package/scripts/pack-smoke.mjs",
      "package/.agents/skills/methodize-harness/SKILL.md",
      "package/.agents/skills/methodize-harness/example/check.mjs",
      "package/.agents/skills/codebase-design/SKILL.md",
      "package/.agents/skills/grilling/SKILL.md",
      "package/.agents/skills/domain-modeling/SKILL.md",
    ];

    for (const file of leakedSamples) {
      const matched = DISALLOWED_PATTERNS.some(({ pattern }) => pattern.test(file));
      expect(matched, `Expected disallowed file to be caught: ${file}`).toBe(true);
    }
  });

  it("permits only allowed files under the strict allowlist", () => {
    const ALLOWED_PATTERNS = [
      /^package\/package\.json$/,
      /^package\/README\.md$/,
      /^package\/LICENSE$/,
      /^package\/dist\//,
      /^package\/bin\/evolution-lab$/,
      /^package\/docs\/evolution-lab-cli\.md$/,
      /^package\/\.agents\/skills\/evolution-lab\/(?:SKILL\.md|references\/judgment-templates\.md)$/,
      ...bundleTarballAllowedPatterns(),
    ];

    const validFiles = [
      "package/package.json",
      "package/README.md",
      "package/LICENSE",
      "package/dist/index.js",
      "package/dist/index.d.ts",
      "package/dist/cli/index.js",
      "package/bin/evolution-lab",
      "package/docs/evolution-lab-cli.md",
      "package/.agents/skills/evolution-lab/SKILL.md",
      "package/.agents/skills/evolution-lab/references/judgment-templates.md",
      "package/.agents/skills/ariadne/SKILL.md",
      "package/.agents/skills/ariadne/example/check.mjs",
      "package/.agents/skills/ariadne-prime/SKILL.md",
      "package/.agents/skills/ariadne-prime/example/check.mjs",
    ];

    for (const file of validFiles) {
      const allowed = ALLOWED_PATTERNS.some((pat) => pat.test(file));
      expect(allowed, `Expected file to be allowed: ${file}`).toBe(true);
    }
  });

  // Gate decision (issue 03): real npm/pnpm/yarn consumer installs exceed the
  // spawn timeout under full-suite parallel load (ETIMEDOUT) yet pass in
  // isolation. The authoritative gate is `npm run pack:smoke` (dedicated CI
  // `Pack smoke` step); this vitest wrapper skips the heavy installs by
  // default and runs them only with ARIADNE_PACK_SMOKE=1.
  const heavyInstall = process.env.ARIADNE_PACK_SMOKE === "1" ? it : it.skip;
  heavyInstall("runs scripts/pack-smoke.mjs successfully verifying npm, pnpm, and yarn", () => {
    const stdout = execFileSync(process.execPath, [packSmokeScript], {
      cwd: repoRoot,
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 120_000,
    });

    expect(stdout).toContain("pack-smoke: npm pack");
    expect(stdout).toContain("pack-smoke: tarball allowlist and zero-leakage validator");
    expect(stdout).toContain("pack-smoke: clean consumer smoke (npm)");
    expect(stdout).toContain("pack-smoke: clean consumer smoke (pnpm)");
    expect(stdout).toContain("pack-smoke: clean consumer smoke (yarn)");
    expect(stdout).toContain("pack-smoke: ALL SMOKE TESTS PASSED");
  }, 120_000);
});
