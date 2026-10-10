import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Writable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/index.js";
import { resolveSourceSkillsDir } from "../../src/cli/commands/install.js";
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

function getAllFilesRelative(dir: string, base = ""): string[] {
  const result: string[] = [];
  const entries = readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      result.push(...getAllFilesRelative(full, rel));
    } else {
      result.push(rel);
    }
  }
  return result;
}

function restorePermissionsRecursively(targetPath: string): void {
  try {
    chmodSync(targetPath, 0o777);
  } catch {}
  try {
    const entries = readdirSync(targetPath, { withFileTypes: true });
    for (const entry of entries) {
      const full = join(targetPath, entry.name);
      if (entry.isDirectory()) {
        restorePermissionsRecursively(full);
      } else {
        try {
          chmodSync(full, 0o777);
        } catch {}
      }
    }
  } catch {}
}

describe("Scenario: ariadne install --check drift detector", () => {
  let projectDir: string;
  let userHomeDir: string;
  let externalDir: string;
  let savedEnv: Record<string, string | undefined>;

  beforeEach(() => {
    projectDir = mkdtempSync(join(tmpdir(), "ariadne-check-proj-"));
    userHomeDir = mkdtempSync(join(tmpdir(), "ariadne-check-home-"));
    externalDir = mkdtempSync(join(tmpdir(), "ariadne-check-ext-"));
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

    restorePermissionsRecursively(projectDir);
    restorePermissionsRecursively(userHomeDir);
    restorePermissionsRecursively(externalDir);

    rmSync(projectDir, { recursive: true, force: true });
    rmSync(userHomeDir, { recursive: true, force: true });
    rmSync(externalDir, { recursive: true, force: true });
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

  it("Scenario: All bundle skills matching exits 0 and reports match for each", async () => {
    const projectSkillsDir = join(projectDir, ".agents", "skills");
    const userSkillsDir = join(userHomeDir, ".agents", "skills");

    // Given the bundle is installed to project
    const installResult = await invoke(["install"]);
    expect(installResult.code).toBe(0);

    // When the user runs `ariadne install --check`
    const checkResult = await invoke(["install", "--check"]);

    // Then exit code is 0
    expect(checkResult.code).toBe(0);
    expect(checkResult.stderr).toBe("");

    // And header and per-skill match verdicts are reported
    expect(checkResult.stdout).toContain(`Skill Bundle check for ${projectSkillsDir}:`);
    for (const skill of SKILL_BUNDLE) {
      expect(checkResult.stdout).toContain(`  ${skill}: match`);
    }

    // Given the bundle is also installed globally
    const globalInstallResult = await invoke(["install", "--global"]);
    expect(globalInstallResult.code).toBe(0);

    // When running with --check --global
    const globalCheckResult = await invoke(["install", "--check", "--global"]);

    // Then exit code is 0 and reports match for each globally
    expect(globalCheckResult.code).toBe(0);
    expect(globalCheckResult.stderr).toBe("");
    expect(globalCheckResult.stdout).toContain(`Skill Bundle check for ${userSkillsDir}:`);
    for (const skill of SKILL_BUNDLE) {
      expect(globalCheckResult.stdout).toContain(`  ${skill}: match`);
    }
  });

  it("Scenario: Missing bundle skills reports missing and exits non-zero", async () => {
    const projectSkillsDir = join(projectDir, ".agents", "skills");
    expect(existsSync(projectSkillsDir)).toBe(false);

    // When the user runs `ariadne install --check` in clean project
    const result = await invoke(["install", "--check"]);

    // Then exit code is non-zero (1)
    expect(result.code).toBe(1);
    expect(result.stderr).toBe("");

    // And every bundle skill is reported as missing
    expect(result.stdout).toContain(`Skill Bundle check for ${projectSkillsDir}:`);
    for (const skill of SKILL_BUNDLE) {
      expect(result.stdout).toContain(`  ${skill}: missing`);
    }

    // And .agents/skills directory was NOT created
    expect(existsSync(projectSkillsDir)).toBe(false);

    // Case 2: Partial missing: one installed, one missing
    const installResult = await invoke(["install"]);
    expect(installResult.code).toBe(0);

    // Remove ariadne-prime
    rmSync(join(projectSkillsDir, "ariadne-prime"), { recursive: true, force: true });
    expect(existsSync(join(projectSkillsDir, "ariadne-prime"))).toBe(false);

    const partialResult = await invoke(["install", "--check"]);
    expect(partialResult.code).toBe(1);
    expect(partialResult.stdout).toContain("  ariadne: match");
    expect(partialResult.stdout).toContain("  ariadne-prime: missing");
  });

  it("Scenario: Mismatched content reports mismatch and exits non-zero", async () => {
    const projectSkillsDir = join(projectDir, ".agents", "skills");

    // Install bundle
    const installResult = await invoke(["install"]);
    expect(installResult.code).toBe(0);

    // Modify ariadne-prime SKILL.md content
    const primeSkillMd = join(projectSkillsDir, "ariadne-prime", "SKILL.md");
    writeFileSync(
      primeSkillMd,
      "---\nname: ariadne-prime\ndescription: Drifted content\n---\nModified body\n",
    );

    // When running `ariadne install --check`
    const checkResult = await invoke(["install", "--check"]);

    // Then exit code is non-zero (1)
    expect(checkResult.code).toBe(1);
    expect(checkResult.stderr).toBe("");

    // And ariadne matches while ariadne-prime mismatches
    expect(checkResult.stdout).toContain("  ariadne: match");
    expect(checkResult.stdout).toContain("  ariadne-prime: mismatch");

    // Case 2: Target is a regular file instead of a directory
    rmSync(projectSkillsDir, { recursive: true, force: true });
    mkdirSync(projectSkillsDir, { recursive: true });
    writeFileSync(join(projectSkillsDir, "ariadne"), "plain file");

    const fileResult = await invoke(["install", "--check"]);
    expect(fileResult.code).toBe(1);
    expect(fileResult.stdout).toContain("  ariadne: mismatch");
    expect(fileResult.stdout).toContain("  ariadne-prime: missing");

    // Case 3: Target directory is unreadable
    rmSync(projectSkillsDir, { recursive: true, force: true });
    const unreadablePrime = join(projectSkillsDir, "ariadne-prime");
    mkdirSync(unreadablePrime, { recursive: true });
    writeFileSync(join(unreadablePrime, "SKILL.md"), "secret");
    chmodSync(unreadablePrime, 0o000);

    const unreadableResult = await invoke(["install", "--check"]);
    expect(unreadableResult.code).toBe(1);
    expect(unreadableResult.stdout).toContain("  ariadne-prime: mismatch");
  });

  it("Scenario: Foreign entry / symlink reports foreign and exits non-zero", async () => {
    const projectSkillsDir = join(projectDir, ".agents", "skills");
    mkdirSync(projectSkillsDir, { recursive: true });

    const sourceSkillsDir = resolveSourceSkillsDir();

    // Setup foreign symlink for ariadne pointing to external dir
    const foreignAriadneDir = join(externalDir, "ariadne");
    mkdirSync(foreignAriadneDir, { recursive: true });
    const sourceAriadne = join(sourceSkillsDir, "ariadne");
    for (const file of getAllFilesRelative(sourceAriadne)) {
      const srcPath = join(sourceAriadne, file);
      const dstPath = join(foreignAriadneDir, file);
      mkdirSync(dirname(dstPath), { recursive: true });
      writeFileSync(dstPath, readFileSync(srcPath));
    }
    const ariadneSymlink = join(projectSkillsDir, "ariadne");
    symlinkSync(foreignAriadneDir, ariadneSymlink);

    // Setup standard matching copy for ariadne-prime
    const standardPrimeDir = join(projectSkillsDir, "ariadne-prime");
    mkdirSync(standardPrimeDir, { recursive: true });
    const sourcePrime = join(sourceSkillsDir, "ariadne-prime");
    for (const file of getAllFilesRelative(sourcePrime)) {
      const srcPath = join(sourcePrime, file);
      const dstPath = join(standardPrimeDir, file);
      mkdirSync(dirname(dstPath), { recursive: true });
      writeFileSync(dstPath, readFileSync(srcPath));
    }

    // When running `ariadne install --check`
    const result = await invoke(["install", "--check"]);

    // Then exit code is non-zero (1)
    expect(result.code).toBe(1);
    expect(result.stderr).toBe("");

    // And ariadne is reported as foreign while ariadne-prime is match
    expect(result.stdout).toContain("  ariadne: foreign");
    expect(result.stdout).toContain("  ariadne-prime: match");

    // And symlink remains a symlink
    expect(lstatSync(ariadneSymlink).isSymbolicLink()).toBe(true);

    // Case 2: Dangling symlink is also reported as foreign
    const danglingLink = join(projectSkillsDir, "ariadne-prime");
    rmSync(danglingLink, { recursive: true, force: true });
    symlinkSync(join(externalDir, "nonexistent"), danglingLink);

    const danglingResult = await invoke(["install", "--check"]);
    expect(danglingResult.code).toBe(1);
    expect(danglingResult.stdout).toContain("  ariadne-prime: foreign");
  });

  it("Scenario: Broken package payload reports error and fails self-check rather than missing", async () => {
    const brokenPkgRoot = mkdtempSync(join(tmpdir(), "ariadne-broken-pkg-"));
    const brokenSkillsDir = join(brokenPkgRoot, ".agents", "skills");
    mkdirSync(join(brokenSkillsDir, "ariadne"), { recursive: true });
    // Write invalid SKILL.md (missing description in frontmatter)
    writeFileSync(
      join(brokenSkillsDir, "ariadne", "SKILL.md"),
      "---\nname: ariadne\n---\nMissing description field\n",
    );
    mkdirSync(join(brokenSkillsDir, "ariadne-prime"), { recursive: true });
    writeFileSync(
      join(brokenSkillsDir, "ariadne-prime", "SKILL.md"),
      "---\nname: ariadne-prime\ndescription: Prime\n---\nValid\n",
    );

    process.env.ARIADNE_PACKAGE_ROOT = brokenPkgRoot;

    const projectSkillsDir = join(projectDir, ".agents", "skills");

    try {
      // When the user runs `ariadne install --check`
      const result = await invoke(["install", "--check"]);

      // Then the command aborts with non-zero exit code (diagnostic error)
      expect(result.code).toBe(2);
      expect(result.stderr).toContain("invalid frontmatter");
      expect(result.stderr).toContain("ariadne");

      // And does NOT silently report skills as missing
      expect(result.stdout).not.toContain("missing");
      expect(existsSync(projectSkillsDir)).toBe(false);
    } finally {
      rmSync(brokenPkgRoot, { recursive: true, force: true });
    }
  });

  it("Scenario: JSON output format (--json) correctly includes per-skill verdicts", async () => {
    const projectSkillsDir = join(projectDir, ".agents", "skills");
    const userSkillsDir = join(userHomeDir, ".agents", "skills");

    // Case A: All matching
    const installResult = await invoke(["install"]);
    expect(installResult.code).toBe(0);

    const jsonMatchResult = await invoke(["install", "--check", "--json"]);
    expect(jsonMatchResult.code).toBe(0);
    expect(jsonMatchResult.stderr).toBe("");
    const parsedMatch = JSON.parse(jsonMatchResult.stdout);
    expect(parsedMatch.target).toBe(projectSkillsDir);
    expect(parsedMatch.global).toBe(false);
    expect(parsedMatch.skills.ariadne).toBe("match");
    expect(parsedMatch.skills["ariadne-prime"]).toBe("match");

    // Test with --format json
    const formatJsonResult = await invoke(["install", "--check", "--format", "json"]);
    expect(formatJsonResult.code).toBe(0);
    const parsedFormat = JSON.parse(formatJsonResult.stdout);
    expect(parsedFormat.skills.ariadne).toBe("match");
    expect(parsedFormat.skills["ariadne-prime"]).toBe("match");

    // Case B: Drift with mismatch and foreign
    const sourceSkillsDir = resolveSourceSkillsDir();
    // Replace ariadne with foreign symlink
    rmSync(join(projectSkillsDir, "ariadne"), { recursive: true, force: true });
    const foreignAriadneDir = join(externalDir, "ariadne");
    mkdirSync(foreignAriadneDir, { recursive: true });
    writeFileSync(join(foreignAriadneDir, "SKILL.md"), "foreign ariadne");
    symlinkSync(foreignAriadneDir, join(projectSkillsDir, "ariadne"));

    // Modify ariadne-prime to mismatch
    writeFileSync(
      join(projectSkillsDir, "ariadne-prime", "SKILL.md"),
      "mismatched prime",
    );

    const jsonDriftResult = await invoke(["install", "--check", "--json"]);
    expect(jsonDriftResult.code).toBe(1);
    const parsedDrift = JSON.parse(jsonDriftResult.stdout);
    expect(parsedDrift.target).toBe(projectSkillsDir);
    expect(parsedDrift.skills.ariadne).toBe("foreign");
    expect(parsedDrift.skills["ariadne-prime"]).toBe("mismatch");

    // Case C: Missing with --global and --format=json
    const jsonMissingResult = await invoke(["install", "--check", "--global", "--format=json"]);
    expect(jsonMissingResult.code).toBe(1);
    const parsedMissing = JSON.parse(jsonMissingResult.stdout);
    expect(parsedMissing.target).toBe(userSkillsDir);
    expect(parsedMissing.global).toBe(true);
    expect(parsedMissing.skills.ariadne).toBe("missing");
    expect(parsedMissing.skills["ariadne-prime"]).toBe("missing");
  });

  it("Scenario: --check never writes or touches any files or timestamps", async () => {
    const projectSkillsDir = join(projectDir, ".agents", "skills");

    // 1. Clean workspace: .agents/skills does not exist
    expect(existsSync(projectSkillsDir)).toBe(false);
    const check1 = await invoke(["install", "--check"]);
    expect(check1.code).toBe(1);
    expect(existsSync(join(projectDir, ".agents"))).toBe(false);
    expect(existsSync(projectSkillsDir)).toBe(false);

    // 2. Install bundle and modify one file to create a mixed state (1 match, 1 mismatch)
    const installResult = await invoke(["install"]);
    expect(installResult.code).toBe(0);

    const primeSkillMd = join(projectSkillsDir, "ariadne-prime", "SKILL.md");
    writeFileSync(primeSkillMd, "drifted prime content");

    // Record mtime and content for all files across both skills
    const fileStats = new Map<string, { mtimeMs: number; content: string }>();
    for (const skill of SKILL_BUNDLE) {
      const skillDir = join(projectSkillsDir, skill);
      const files = getAllFilesRelative(skillDir);
      for (const file of files) {
        const fullPath = join(skillDir, file);
        // Set timestamp back by 2 minutes to reliably detect changes
        const past = new Date(Date.now() - 120_000);
        utimesSync(fullPath, past, past);
        const s = statSync(fullPath);
        fileStats.set(fullPath, {
          mtimeMs: s.mtimeMs,
          content: readFileSync(fullPath, "utf-8"),
        });
      }
    }

    // When running `ariadne install --check`
    const check2 = await invoke(["install", "--check"]);
    expect(check2.code).toBe(1);
    expect(check2.stdout).toContain("  ariadne: match");
    expect(check2.stdout).toContain("  ariadne-prime: mismatch");

    // Then no file had its content or mtime modified
    for (const [filePath, original] of fileStats) {
      const current = statSync(filePath);
      expect(current.mtimeMs).toBe(original.mtimeMs);
      expect(readFileSync(filePath, "utf-8")).toBe(original.content);
    }

    // And no marker or metadata files were created
    expect(existsSync(join(projectSkillsDir, "ariadne", ".ariadne"))).toBe(false);
    expect(existsSync(join(projectSkillsDir, "ariadne-prime", ".ariadne"))).toBe(false);
  });
});
