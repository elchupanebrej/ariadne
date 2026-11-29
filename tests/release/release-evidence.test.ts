import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const packageJson = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8")) as {
  files: string[];
};
const preflightScript = pathToFileURL(join(repoRoot, "scripts/write-release-preflight-evidence.mjs")).href;
const evidenceScript = pathToFileURL(join(repoRoot, "scripts/assemble-release-evidence.mjs")).href;

function packageSurfaceEntries(): string[] {
  return [
    "package/package.json",
    "package/README.md",
    "package/LICENSE",
    ...packageJson.files.flatMap((file) =>
      file === "dist"
        ? ["package/dist/index.js", "package/dist/index.d.ts", "package/dist/cli/index.js"]
        : file.startsWith(".agents/skills/")
          ? [`package/${file}/SKILL.md`]
          : [`package/${file}`],
    ),
  ];
}

function writeJson(path: string, value: unknown): void {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

describe("release preflight packaging gates", () => {
  it("accepts exactly the package.json surface and every packaged skill", async () => {
    const { assertProductionTarball } = await import(preflightScript);
    const entries = packageSurfaceEntries();

    expect(() => assertProductionTarball(entries, packageJson)).not.toThrow();
    expect(entries).toContain("package/docs/metis-cli.md");
    expect(entries).toContain("package/.agents/skills/ariadne-thread/SKILL.md");
  });

  it("rejects source leakage, external skills, and a missing canonical skill", async () => {
    const { assertProductionTarball } = await import(preflightScript);
    const entries = packageSurfaceEntries();

    expect(() => assertProductionTarball([...entries, "package/src/index.ts"], packageJson)).toThrow(
      /forbidden entry package\/src\/index\.ts/,
    );
    expect(() =>
      assertProductionTarball(
        [...entries, "package/src/index.ts"],
        { ...packageJson, files: [...packageJson.files, "src"] },
      ),
    ).toThrow(/forbidden entry package\/src\/index\.ts/);
    expect(() =>
      assertProductionTarball([...entries, "package/.agents/skills/codebase-design/SKILL.md"], packageJson),
    ).toThrow(/unapproved entry package\/\.agents\/skills\/codebase-design\/SKILL\.md/);
    expect(() =>
      assertProductionTarball(
        entries.filter((entry) => entry !== "package/.agents/skills/ariadne-thread/SKILL.md"),
        packageJson,
      ),
    ).toThrow(/missing package\/\.agents\/skills\/ariadne-thread\/SKILL\.md/);
  });
});

describe("release evidence bundle", () => {
  it("is complete, reproducible, and rejects a missing required artifact", async () => {
    const { assembleReleaseEvidence } = await import(evidenceScript);
    const root = mkdtempSync(join(tmpdir(), "ariadne-release-evidence-test-"));
    const output = join(root, "EVD-RELEASE.json");

    try {
      const notes = "### Release notes\n";
      writeJson(join(root, "EVD-RELEASE-PRE.json"), {
        package: { name: "ariadne-reasoning", version: "0.2.0" },
        tag: "v0.2.0",
        commit: "a".repeat(40),
        gates: { releaseNotes: true, benchmark: true, tarballAllowlist: true },
        releaseNotes: {
          version: "0.2.0",
          sha256: createHash("sha256").update(notes).digest("hex"),
        },
      });
      writeJson(join(root, "EVD-RELEASE-POST.json"), {
        registry: { available: true },
        distTags: { latest: "0.2.0" },
        cli: { passed: true },
        signatures: { passed: true },
      });
      for (const node of ["node24", "node26"]) {
        mkdirSync(join(root, `benchmark-${node}`), { recursive: true });
        writeJson(join(root, `benchmark-${node}`, `EVD-CI-PASS-${node}.json`), { all_passed: true });
        writeJson(join(root, `benchmark-${node}`, "EVD-BENCH-SUMMARY.json"), { passed: true });
      }
      writeJson(join(root, "EVD-PROVENANCE.json"), { tag: "v0.2.0" });
      writeFileSync(join(root, "RELEASE-NOTES.md"), notes, "utf8");
      writeFileSync(join(root, "CHANGELOG.md"), "## [0.2.0]\n", "utf8");
      const tarball = "tarball bytes";
      const tarballDigest = createHash("sha256").update(tarball).digest("hex");
      writeFileSync(join(root, "tarball-digest.sha256"), `${tarballDigest}  ariadne-reasoning-0.2.0.tgz\n`, "utf8");
      writeFileSync(join(root, "ariadne-reasoning-0.2.0.tgz"), tarball, "utf8");

      assembleReleaseEvidence({ input: root, output });
      const first = readFileSync(output, "utf8");
      const evidence = JSON.parse(first) as { sourceFiles: { path: string }[] };
      const names = evidence.sourceFiles.map((file) => file.path);
      for (const required of [
        "EVD-RELEASE-PRE.json",
        "EVD-RELEASE-POST.json",
        "EVD-PROVENANCE.json",
        "RELEASE-NOTES.md",
        "CHANGELOG.md",
        "tarball-digest.sha256",
        "ariadne-reasoning-0.2.0.tgz",
      ]) {
        expect(names).toContain(required);
      }

      assembleReleaseEvidence({ input: root, output });
      expect(readFileSync(output, "utf8")).toBe(first);

      writeFileSync(join(root, "tarball-digest.sha256"), `bad  ariadne-reasoning-0.2.0.tgz\n`, "utf8");
      expect(() => assembleReleaseEvidence({ input: root, output })).toThrow(
        /tarball-digest\.sha256 does not match/,
      );
      writeFileSync(join(root, "tarball-digest.sha256"), `${tarballDigest}  ariadne-reasoning-0.2.0.tgz\n`, "utf8");
      writeFileSync(join(root, "RELEASE-NOTES.md"), "### Tampered notes\n", "utf8");
      expect(() => assembleReleaseEvidence({ input: root, output })).toThrow(
        /RELEASE-NOTES\.md does not match the preflight release notes digest/,
      );
      writeFileSync(join(root, "RELEASE-NOTES.md"), notes, "utf8");

      rmSync(join(root, "RELEASE-NOTES.md"));
      expect(() => assembleReleaseEvidence({ input: root, output })).toThrow(
        /missing RELEASE-NOTES\.md/,
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
