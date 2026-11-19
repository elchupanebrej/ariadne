import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  MetisSubstrateEngine,
  computeComponentContentHash,
} from "../../src/metis/substrate/index.js";
import { analyzeSnapshotFiles } from "../../src/metis/extraction/decomposition.js";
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

  it("persists a digest proposal without writing the active index or physical skill mirror", async () => {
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
    expect(result.skill_ids.sort()).toEqual(["skill:source-alpha:review", "skill:source-alpha:tdd"]);
    expect(result.kind).toBe("ariadne.substrate.digest-proposal");
    expect(result.accepted).toBe(false);
    expect(result.component_count).toBeGreaterThan(0);

    // A proposal remains isolated from the active substrate.
    const indexPath = join(tempDir, "substrate", "index.json");
    expect(existsSync(indexPath)).toBe(false);
    expect(existsSync(join(tempDir, "substrate", "skills"))).toBe(false);
    const status = await engine.status();
    expect(status.stats.total_skills).toBe(0);
    expect(status.skills).toEqual([]);
  });

  it("keeps cross-source digest proposals separate until accepted composition", async () => {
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
    expect(resultA.component_count).toBeGreaterThan(0);

    // Digest identical components under framework B
    const { document: docB } = analyzeSnapshotFiles({
      framework: frameworkB,
      commitSha: "9999999999999999999999999999999999999999",
      files: filesA,
      generatedAt: "2026-10-18T00:01:00.000Z",
    });

    const resultB = await engine.digestDocument(docB);
    expect(resultB.component_count).toBe(resultA.component_count);
    expect(resultB.proposal_document.framework.id).not.toBe(resultA.proposal_document.framework.id);

    const status = await engine.status();
    expect(status.stats.total_components).toBe(0);
    expect((await engine.loadIndex()).components).toEqual({});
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

    expect(result.skill_ids).toContain("skill:custom-suite:diagnose");
    expect(result.skill_ids).toContain("skill:custom-suite:refactor");

    const status = await engine.status();
    expect(status.stats.total_skills).toBe(0);
    expect(existsSync(join(storageRoot, "substrate", "skills"))).toBe(false);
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

  it("rejects retired digest commands and unknown metis subcommands", async () => {
    const cases = [
      { args: ["metis", "digest", "source"], expected: "Unknown metis subcommand 'digest'" },
      { args: ["digest", "source"], expected: "Unknown command: digest" },
      { args: ["resume-assimilation", "--submission", "submission.json"], expected: "Unknown command: resume-assimilation" },
      { args: ["metis", "unknown-subcommand"], expected: "Unknown metis subcommand" },
    ] as const;

    for (const { args, expected } of cases) {
      const stdout = createMemoryWritable();
      const stderr = createMemoryWritable();
      const code = await runCli([...args], {
        cwd: tempDir,
        stdout: stdout.stream,
        stderr: stderr.stream,
      });
      expect(code, args.join(" ")).toBe(2);
      expect(stderr.read()).toContain(expected);
    }
  });
});
