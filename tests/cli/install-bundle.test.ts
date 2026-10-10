import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Writable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/index.js";
import { SKILL_BUNDLE } from "../../src/skills/skill-bundle.js";

const capture = () => {
  let output = "";
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      output += String(chunk);
      callback();
    },
  });
  return { stream, text: () => output };
};

describe("Scenario: ariadne install lays down the Skill Bundle", () => {
  let projectDir: string;
  let userHomeDir: string;
  let savedEnv: Record<string, string | undefined>;

  beforeEach(() => {
    projectDir = mkdtempSync(join(tmpdir(), "ariadne-test-project-"));
    userHomeDir = mkdtempSync(join(tmpdir(), "ariadne-test-home-"));
    savedEnv = { ...process.env };
    process.env.ARIADNE_USER_HOME = userHomeDir;
    process.env.HOME = userHomeDir;
  });

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, savedEnv);

    rmSync(projectDir, { recursive: true, force: true });
    rmSync(userHomeDir, { recursive: true, force: true });
  });

  const invoke = async (args: string[], cwd = projectDir) => {
    const stdout = capture();
    const stderr = capture();
    const code = await runCli(args, {
      cwd,
      stdout: stdout.stream,
      stderr: stderr.stream,
    });
    return {
      code,
      stdout: stdout.text(),
      stderr: stderr.text(),
    };
  };

  it("Scenario: Default install copies Skill Bundle to project skills directory (.agents/skills)", async () => {
    // Given the CLI is run from a project root with no skills installed
    const projectSkillsDir = join(projectDir, ".agents", "skills");
    const userSkillsDir = join(userHomeDir, ".agents", "skills");
    expect(existsSync(projectSkillsDir)).toBe(false);

    // When the user runs `ariadne install`
    const result = await invoke(["install"]);

    // Then exit code is zero
    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");

    // And both bundle skills are copied into .agents/skills
    for (const skill of SKILL_BUNDLE) {
      const installedDir = join(projectSkillsDir, skill);
      expect(existsSync(installedDir), `Skill ${skill} must exist in project`).toBe(true);
      expect(lstatSync(installedDir).isSymbolicLink(), `Skill ${skill} must not be a symlink`).toBe(false);
      expect(lstatSync(installedDir).isDirectory(), `Skill ${skill} must be a directory`).toBe(true);

      const skillMd = join(installedDir, "SKILL.md");
      expect(existsSync(skillMd), `${skill}/SKILL.md must exist`).toBe(true);
      const content = readFileSync(skillMd, "utf-8");
      expect(content).toMatch(/^---\r?\n[\s\S]*?name:\s*.+[\s\S]*?description:\s*.+[\s\S]*?\r?\n---/);
    }

    // And nothing is written to the user skills directory
    expect(existsSync(userSkillsDir)).toBe(false);

    // And per-skill status is printed
    for (const skill of SKILL_BUNDLE) {
      expect(result.stdout).toContain(`${skill}: installed`);
    }
  });

  it("Scenario: Global install (--global) copies Skill Bundle to user home directory", async () => {
    // Given a clean project and redirected process home
    const projectSkillsDir = join(projectDir, ".agents", "skills");
    const userSkillsDir = join(userHomeDir, ".agents", "skills");

    // When the user runs `ariadne install --global`
    const result = await invoke(["install", "--global"]);

    // Then exit code is zero
    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");

    // And both bundle skills are copied into the user skills directory
    for (const skill of SKILL_BUNDLE) {
      const installedDir = join(userSkillsDir, skill);
      expect(existsSync(installedDir), `Skill ${skill} must exist in user home`).toBe(true);
      expect(lstatSync(installedDir).isSymbolicLink(), `Skill ${skill} must not be a symlink`).toBe(false);
      expect(existsSync(join(installedDir, "SKILL.md"))).toBe(true);
    }

    // And nothing is written to the project skills directory
    expect(existsSync(projectSkillsDir)).toBe(false);

    // And per-skill status is printed
    for (const skill of SKILL_BUNDLE) {
      expect(result.stdout).toContain(`${skill}: installed`);
    }
  });

  it("Scenario: Re-running install reports already installed and does not rewrite files", async () => {
    // Given the bundle is already installed
    const projectSkillsDir = join(projectDir, ".agents", "skills");
    const firstResult = await invoke(["install"]);
    expect(firstResult.code).toBe(0);

    // Record timestamps and contents of all files
    const fileStats = new Map<string, { mtimeMs: number; content: string }>();
    for (const skill of SKILL_BUNDLE) {
      const skillMd = join(projectSkillsDir, skill, "SKILL.md");
      const stat = statSync(skillMd);
      // Set an explicit historic timestamp in the past to detect any modification
      const pastTime = new Date(Date.now() - 60_000);
      utimesSync(skillMd, pastTime, pastTime);
      const updatedStat = statSync(skillMd);
      fileStats.set(skillMd, {
        mtimeMs: updatedStat.mtimeMs,
        content: readFileSync(skillMd, "utf-8"),
      });
    }

    // When the user runs `ariadne install` a second time
    const secondResult = await invoke(["install"]);

    // Then the command reports both bundle skills as already installed and exits zero
    expect(secondResult.code).toBe(0);
    expect(secondResult.stderr).toBe("");
    for (const skill of SKILL_BUNDLE) {
      expect(secondResult.stdout).toContain(`${skill}: already installed`);
    }

    // And does not modify file contents or timestamps
    for (const [filePath, original] of fileStats) {
      const currentStat = statSync(filePath);
      expect(currentStat.mtimeMs).toBe(original.mtimeMs);
      expect(readFileSync(filePath, "utf-8")).toBe(original.content);
    }
  });

  it("Scenario: Preflight failure aborts without partial writes when package payload is invalid", async () => {
    // Given a broken package payload where a skill has invalid frontmatter
    const brokenPkgRoot = mkdtempSync(join(tmpdir(), "ariadne-broken-pkg-"));
    const brokenSkillsDir = join(brokenPkgRoot, ".agents", "skills");
    mkdirSync(join(brokenSkillsDir, "ariadne"), { recursive: true });
    // Write invalid SKILL.md (missing description)
    writeFileSync(
      join(brokenSkillsDir, "ariadne", "SKILL.md"),
      "---\nname: ariadne\n---\nMissing description\n",
    );
    mkdirSync(join(brokenSkillsDir, "ariadne-prime"), { recursive: true });
    writeFileSync(
      join(brokenSkillsDir, "ariadne-prime", "SKILL.md"),
      "---\nname: ariadne-prime\ndescription: Prime skill\n---\nValid\n",
    );

    process.env.ARIADNE_PACKAGE_ROOT = brokenPkgRoot;

    const projectSkillsDir = join(projectDir, ".agents", "skills");

    try {
      // When the user runs `ariadne install`
      const result = await invoke(["install"]);

      // Then the command aborts with non-zero exit code
      expect(result.code).toBe(2);
      expect(result.stderr).toContain("invalid frontmatter");

      // And no files are written to .agents/skills
      expect(existsSync(projectSkillsDir)).toBe(false);
    } finally {
      rmSync(brokenPkgRoot, { recursive: true, force: true });
    }
  });

  it("Scenario: Preflight failure aborts without partial writes when conflicting content exists", async () => {
    const projectSkillsDir = join(projectDir, ".agents", "skills");
    // Pre-create target for ariadne-prime with conflicting content
    const conflictingPrimeDir = join(projectSkillsDir, "ariadne-prime");
    mkdirSync(conflictingPrimeDir, { recursive: true });
    writeFileSync(
      join(conflictingPrimeDir, "SKILL.md"),
      "---\nname: ariadne-prime\ndescription: modified\n---\nConflict content\n",
    );

    // Verify ariadne target does not exist yet
    const ariadneDir = join(projectSkillsDir, "ariadne");
    expect(existsSync(ariadneDir)).toBe(false);

    // When the user runs `ariadne install` without --force
    const result = await invoke(["install"]);

    // Then the command aborts before writing anything, names the path, and exits non-zero
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("conflicting content");
    expect(result.stderr).toContain("ariadne-prime");

    // And ariadne was NEVER written (atomic all-or-nothing: bundle lands all or not at all)
    expect(existsSync(ariadneDir)).toBe(false);

    // And conflicting file was left unchanged
    expect(readFileSync(join(conflictingPrimeDir, "SKILL.md"), "utf-8")).toContain("Conflict content");
  });

  it("Scenario: Force flag overwrites conflicting content and completes install", async () => {
    const projectSkillsDir = join(projectDir, ".agents", "skills");
    const conflictingPrimeDir = join(projectSkillsDir, "ariadne-prime");
    mkdirSync(conflictingPrimeDir, { recursive: true });
    writeFileSync(
      join(conflictingPrimeDir, "SKILL.md"),
      "---\nname: ariadne-prime\ndescription: modified\n---\nConflict content\n",
    );

    // When running with --force
    const result = await invoke(["install", "--force"]);

    // Then command completes successfully
    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");

    // And conflict was overwritten with the canonical skill content
    expect(readFileSync(join(conflictingPrimeDir, "SKILL.md"), "utf-8")).not.toContain("Conflict content");
    expect(existsSync(join(projectSkillsDir, "ariadne"))).toBe(true);
  });
});
