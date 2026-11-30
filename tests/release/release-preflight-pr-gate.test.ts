import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { SKILL_BUNDLE } from "../../src/skills/skill-bundle.js";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const preflightScript = pathToFileURL(join(repoRoot, "scripts/write-release-preflight-evidence.mjs")).href;
const syntheticSummary = join(repoRoot, "tests/fixtures/release-preflight/EVD-BENCH-SUMMARY.synthetic.json");

describe.skipIf(process.platform !== "linux")("release preflight pull-request gate", () => {
  it(
    "writes preflight evidence from a real packed tarball and the synthetic summary",
    async () => {
      const root = mkdtempSync(join(tmpdir(), "ariadne-release-preflight-"));
      try {
        const tarball = execFileSync("npm", ["pack", "--ignore-scripts", "--pack-destination", root], {
          cwd: repoRoot,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
          timeout: 120000,
        })
          .trim()
          .split("\n")
          .at(-1)!;
        const { writePreflightEvidence } = await import(preflightScript);
        const output = join(root, "EVD-RELEASE-PRE.json");
        const evidence = await writePreflightEvidence({
          tarball: join(root, tarball),
          output,
          benchmarkSummaries: [syntheticSummary],
        });

        expect(JSON.parse(readFileSync(output, "utf8")).kind).toBe("release-preflight-evidence");
        expect(evidence.tarball.canonicalSkills).toEqual([...SKILL_BUNDLE]);
        expect(evidence.tarball.entries).toContain("package/docs/metis-cli.md");
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    },
    120000,
  );
});
