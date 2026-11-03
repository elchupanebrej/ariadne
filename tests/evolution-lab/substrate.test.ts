import { mkdtemp, mkdir, rm, writeFile, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  MetisSubstrateEngine,
  computeComponentContentHash,
  MetisSubstrateIndexSchema,
} from "../../src/evolution-lab/substrate/index.js";
import { analyzeSnapshotFiles } from "../../src/evolution-lab/extraction/decomposition.js";
import { runCli } from "../../src/cli/index.js";

const commitSha = "0123456789abcdef0123456789abcdef01234567";

const frameworkA = {
  framework_id: "fmk:source-alpha",
  name: "Source Alpha",
  slug: "source-alpha",
  description: "Test source harness alpha",
  repository_url: "https://example.test/alpha.git",
  default_ref: "main",
  adapter_type: "agent-skills",
  discovery_patterns: ["**/*"],
  exclude_patterns: [],
  max_file_size_bytes: 100_000,
  tags: [],
  enabled: true,
  reference_role: "primary" as const,
};

const frameworkB = {
  framework_id: "fmk:source-beta",
  name: "Source Beta",
  slug: "source-beta",
  description: "Test source harness beta",
  repository_url: "https://example.test/beta.git",
  default_ref: "main",
  adapter_type: "agent-skills",
  discovery_patterns: ["**/*"],
  exclude_patterns: [],
  max_file_size_bytes: 100_000,
  tags: [],
  enabled: true,
  reference_role: "primary" as const,
};

function createMemoryWritable(): { stream: Writable; read: () => string } {
  let content = "";
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      content += chunk.toString();
      callback();
    },
  });
  return { stream, read: () => content };
}

describe("Metis Substrate Engine", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "metis-test-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("initializes with an empty index and reports empty status", async () => {
    const engine = new MetisSubstrateEngine({ storageRoot: tempDir });
    const status = await engine.status();

    expect(status.storage_root).toBe(tempDir);
    expect(status.stats.total_skills).toBe(0);
    expect(status.stats.total_components).toBe(0);
    expect(status.stats.total_deduplicated_components).toBe(0);
    expect(status.skills).toEqual([]);
  });

  it("digests CanonicalIRDocument into index and synchronizes physical skill mirror with verification suite", async () => {
    const files = new Map([
      [
        "skills/tdd/SKILL.md",
        [
          "---",
          "name: tdd",
          "description: Test driven development",
          "---",
          "# TDD",
          "Always write a failing test first.",
          "## Normative Invariant",
          "Never write implementation code before red test.",
        ].join("\n"),
      ],
      [
        "skills/review/SKILL.md",
        [
          "---",
          "name: review",
          "description: Automated code review",
          "---",
          "# Review",
          "Inspect every modified file against standards.",
        ].join("\n"),
      ],
    ]);

    const { document } = analyzeSnapshotFiles({
      framework: frameworkA,
      commitSha,
      files,
      generatedAt: "2026-10-18T00:00:00.000Z",
    });

    const engine = new MetisSubstrateEngine({ storageRoot: tempDir });
    const result = await engine.digestDocument(document);

    expect(result.framework_id).toBe("fmk:source-alpha");
    expect([...result.skills_digested].sort()).toEqual(["review", "tdd"]);
    expect(result.components_ingested).toBeGreaterThan(0);

    // Verify index file
    const indexPath = join(tempDir, "substrate", "index.json");
    expect(existsSync(indexPath)).toBe(true);
    const indexContent = JSON.parse(await readFile(indexPath, "utf8"));
    const validatedIndex = MetisSubstrateIndexSchema.parse(indexContent);

    expect(validatedIndex.skills.tdd).toBeDefined();
    expect(validatedIndex.skills.tdd.name).toBe("tdd");
    expect(validatedIndex.skills.review).toBeDefined();
    expect(validatedIndex.skills.review.name).toBe("review");

    // Verify physical skill mirror
    const tddSkillFile = join(tempDir, "substrate", "skills", "tdd", "SKILL.md");
    expect(existsSync(tddSkillFile)).toBe(true);
    const tddContent = await readFile(tddSkillFile, "utf8");
    expect(tddContent).toContain("name: \"tdd\"");
    expect(tddContent).toContain("version: \"1.0.0\"");
    expect(tddContent).toContain("compatibility:");

    // Verify autonomous verification suite
    const tddTestFile = join(tempDir, "substrate", "skills", "tdd", "tests", "verify.test.ts");
    expect(existsSync(tddTestFile)).toBe(true);
    const testContent = await readFile(tddTestFile, "utf8");
    expect(testContent).toContain("describe(\"Skill Verification: tdd (tdd)\"");
    expect(testContent).toContain("it(\"conforms to portable skills specification with valid frontmatter\"");

    const tddVerifySh = join(tempDir, "substrate", "skills", "tdd", "verify.sh");
    expect(existsSync(tddVerifySh)).toBe(true);

    // Verify status reflecting physical mirror
    const status = await engine.status();
    expect(status.stats.total_skills).toBe(2);
    expect(status.skills.find((s) => s.slug === "tdd")?.has_physical_mirror).toBe(true);
    expect(status.skills.find((s) => s.slug === "tdd")?.has_verification_suite).toBe(true);
    expect(status.skills.find((s) => s.slug === "review")?.has_physical_mirror).toBe(true);
  });

  it("deduplicates identical components across different framework digestions", async () => {
    const filesA = new Map([
      [
        "skills/tdd/SKILL.md",
        [
          "---",
          "name: tdd",
          "description: Test driven development",
          "---",
          "# TDD",
          "Shared core practice.",
        ].join("\n"),
      ],
    ]);

    const { document: docA } = analyzeSnapshotFiles({
      framework: frameworkA,
      commitSha,
      files: filesA,
      generatedAt: "2026-10-18T00:00:00.000Z",
    });

    const engine = new MetisSubstrateEngine({ storageRoot: tempDir });
    const resultA = await engine.digestDocument(docA);
    const initialComponentsCount = resultA.components_ingested;
    expect(initialComponentsCount).toBeGreaterThan(0);
    expect(resultA.components_deduplicated).toBe(0);

    // Digest identical components under framework B
    const { document: docB } = analyzeSnapshotFiles({
      framework: frameworkB,
      commitSha: "9999999999999999999999999999999999999999",
      files: filesA,
      generatedAt: "2026-10-18T00:01:00.000Z",
    });

    const resultB = await engine.digestDocument(docB);
    expect(resultB.components_deduplicated).toBe(initialComponentsCount);
    expect(resultB.components_ingested).toBe(0);

    const status = await engine.status();
    expect(status.stats.total_components).toBe(initialComponentsCount);
    expect(status.stats.total_deduplicated_components).toBe(initialComponentsCount);

    const index = await engine.loadIndex();
    const firstCmpKey = Object.keys(index.components)[0]!;
    const firstCmp = index.components[firstCmpKey]!;
    expect(firstCmp.source_frameworks).toContain("fmk:source-alpha");
    expect(firstCmp.source_frameworks).toContain("fmk:source-beta");
  });

  it("digests a local filesystem directory containing multiple skills", async () => {
    const sourceDir = join(tempDir, "sample-repo");
    await mkdir(join(sourceDir, "skills", "diagnose"), { recursive: true });
    await mkdir(join(sourceDir, "skills", "refactor"), { recursive: true });

    await writeFile(
      join(sourceDir, "skills", "diagnose", "SKILL.md"),
      "---\nname: diagnose\ndescription: Bug diagnosis loop\n---\n# Diagnose\nFind the root cause.",
      "utf8",
    );
    await writeFile(
      join(sourceDir, "skills", "refactor", "SKILL.md"),
      "---\nname: refactor\ndescription: System refactoring\n---\n# Refactor\nImprove architecture.",
      "utf8",
    );

    const storageRoot = join(tempDir, "substrate-storage");
    const engine = new MetisSubstrateEngine({ storageRoot });
    const result = await engine.digestSource(sourceDir, { frameworkName: "custom-suite" });

    expect(result.skills_digested).toContain("diagnose");
    expect(result.skills_digested).toContain("refactor");

    const status = await engine.status();
    expect(status.stats.total_skills).toBe(2);
    expect(existsSync(join(storageRoot, "substrate", "skills", "diagnose", "SKILL.md"))).toBe(true);
    expect(existsSync(join(storageRoot, "substrate", "skills", "refactor", "SKILL.md"))).toBe(true);
  });
});

describe("Ariadne CLI metis and digest commands", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "metis-cli-test-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("executes ariadne metis status in human and json format", async () => {
    const storageRoot = join(tempDir, "storage");

    // Human format
    const stdoutHuman = createMemoryWritable();
    const stderrHuman = createMemoryWritable();
    const codeHuman = await runCli(["metis", "status", "--storage", storageRoot], {
      cwd: tempDir,
      stdout: stdoutHuman.stream,
      stderr: stderrHuman.stream,
    });
    expect(codeHuman).toBe(0);
    expect(stdoutHuman.read()).toContain("Metis Substrate Status");
    expect(stdoutHuman.read()).toContain("Total Skills: 0");

    // JSON format
    const stdoutJson = createMemoryWritable();
    const stderrJson = createMemoryWritable();
    const codeJson = await runCli(["metis", "status", "--storage", storageRoot, "--format", "json"], {
      cwd: tempDir,
      stdout: stdoutJson.stream,
      stderr: stderrJson.stream,
    });
    expect(codeJson).toBe(0);
    const parsed = JSON.parse(stdoutJson.read());
    expect(parsed.status).toBe("success");
    expect(parsed.command).toBe("metis");
    expect(parsed.subcommand).toBe("status");
    expect(parsed.data.stats.total_skills).toBe(0);
  });

  it("executes ariadne metis digest and ariadne digest alias", async () => {
    const sourceDir = join(tempDir, "repo");
    await mkdir(join(sourceDir, "skills", "explore"), { recursive: true });
    await writeFile(
      join(sourceDir, "skills", "explore", "SKILL.md"),
      "---\nname: explore\ndescription: Explore solution space\n---\n# Explore\nGenerate alternatives.",
      "utf8",
    );

    const storageRoot = join(tempDir, "storage");

    // ariadne metis digest
    const stdoutDigest = createMemoryWritable();
    const stderrDigest = createMemoryWritable();
    const codeDigest = await runCli(
      ["metis", "digest", sourceDir, "--storage", storageRoot, "--name", "explorers"],
      {
        cwd: tempDir,
        stdout: stdoutDigest.stream,
        stderr: stderrDigest.stream,
      },
    );
    expect(codeDigest).toBe(0);
    expect(stdoutDigest.read()).toContain("Metis Digestion Complete");
    expect(stdoutDigest.read()).toContain("explore");

    // ariadne digest alias in JSON format
    const stdoutAlias = createMemoryWritable();
    const stderrAlias = createMemoryWritable();
    const codeAlias = await runCli(
      ["digest", sourceDir, "--storage", storageRoot, "--format", "json"],
      {
        cwd: tempDir,
        stdout: stdoutAlias.stream,
        stderr: stderrAlias.stream,
      },
    );
    expect(codeAlias).toBe(0);
    const jsonParsed = JSON.parse(stdoutAlias.read());
    expect(jsonParsed.status).toBe("success");
    expect(jsonParsed.data.skills_digested).toContain("explore");
    expect(jsonParsed.data.components_deduplicated).toBeGreaterThan(0);
  });

  it("rejects unknown metis subcommands and missing source arguments", async () => {
    const stdout = createMemoryWritable();
    const stderr = createMemoryWritable();
    const code = await runCli(["metis", "unknown-subcommand"], {
      cwd: tempDir,
      stdout: stdout.stream,
      stderr: stderr.stream,
    });
    expect(code).toBe(2);
    expect(stderr.read()).toContain("Unknown metis subcommand");

    const stdoutMissing = createMemoryWritable();
    const stderrMissing = createMemoryWritable();
    const codeMissing = await runCli(["metis", "digest"], {
      cwd: tempDir,
      stdout: stdoutMissing.stream,
      stderr: stderrMissing.stream,
    });
    expect(codeMissing).toBe(2);
    expect(stderrMissing.read()).toContain("Missing <source> argument");
  });
});
