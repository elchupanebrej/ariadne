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

describe("Conflict policy and --force (installable-skills 12)", () => {
  let projectDir: string;
  let userHomeDir: string;
  let externalDir: string;
  let savedEnv: Record<string, string | undefined>;

  beforeEach(() => {
    projectDir = mkdtempSync(join(tmpdir(), "ariadne-conflict-proj-"));
    userHomeDir = mkdtempSync(join(tmpdir(), "ariadne-conflict-home-"));
    externalDir = mkdtempSync(join(tmpdir(), "ariadne-conflict-ext-"));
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

  it("Scenario: Differing content aborts install before any write, names the path, exits non-zero", async () => {
    const projectSkillsDir = join(projectDir, ".agents", "skills");
    const conflictingPrimeDir = join(projectSkillsDir, "ariadne-prime");
    mkdirSync(conflictingPrimeDir, { recursive: true });
    writeFileSync(
      join(conflictingPrimeDir, "SKILL.md"),
      "---\nname: ariadne-prime\ndescription: foreign modification\n---\nForeign content\n",
    );

    const ariadneDir = join(projectSkillsDir, "ariadne");
    expect(existsSync(ariadneDir)).toBe(false);

    // When the user runs `ariadne install`
    const result = await invoke(["install"]);

    // Then exit code is non-zero
    expect(result.code).toBe(2);
    // And error diagnostic clearly names the conflicting target path
    expect(result.stderr).toContain(conflictingPrimeDir);
    expect(result.stderr).toContain("contains conflicting content");
    expect(result.stderr).toContain("Use --force to replace");

    // And clean sibling skill was not written
    expect(existsSync(ariadneDir)).toBe(false);

    // And the conflicting entry was left untouched
    expect(readFileSync(join(conflictingPrimeDir, "SKILL.md"), "utf-8")).toContain("Foreign content");
  });

  it("Scenario: Dangling symlink aborts before any write and names the path", async () => {
    const projectSkillsDir = join(projectDir, ".agents", "skills");
    mkdirSync(projectSkillsDir, { recursive: true });
    const danglingLink = join(projectSkillsDir, "ariadne");
    symlinkSync(join(externalDir, "nonexistent-target"), danglingLink);

    const primeDir = join(projectSkillsDir, "ariadne-prime");
    expect(existsSync(primeDir)).toBe(false);

    // When the user runs `ariadne install`
    const result = await invoke(["install"]);

    // Then the command aborts before writing anything, names the path, and exits non-zero
    expect(result.code).toBe(2);
    expect(result.stderr).toContain(danglingLink);
    expect(result.stderr).toContain("dangling symbolic link");
    expect(result.stderr).toContain("Use --force to replace");

    // And the clean sibling skill was NOT written
    expect(existsSync(primeDir)).toBe(false);

    // And the dangling symlink was left intact
    expect(lstatSync(danglingLink).isSymbolicLink()).toBe(true);
  });

  it.skipIf(process.platform === "win32")("Scenario: Unreadable target directory aborts before any write and names the path", async () => {
    const projectSkillsDir = join(projectDir, ".agents", "skills");
    const unreadablePrimeDir = join(projectSkillsDir, "ariadne-prime");
    mkdirSync(unreadablePrimeDir, { recursive: true });
    writeFileSync(join(unreadablePrimeDir, "SKILL.md"), "secret");
    chmodSync(unreadablePrimeDir, 0o000);

    const ariadneDir = join(projectSkillsDir, "ariadne");
    expect(existsSync(ariadneDir)).toBe(false);

    // When the user runs `ariadne install`
    const result = await invoke(["install"]);

    // Then the command aborts before writing anything, names the path, and exits non-zero
    expect(result.code).toBe(2);
    expect(result.stderr).toContain(unreadablePrimeDir);
    expect(result.stderr).toContain("is unreadable");
    expect(result.stderr).toContain("Use --force to replace");

    // And clean sibling was NOT written
    expect(existsSync(ariadneDir)).toBe(false);
  });

  it("Scenario: Target that is a regular file aborts before any write and names the path", async () => {
    const projectSkillsDir = join(projectDir, ".agents", "skills");
    mkdirSync(projectSkillsDir, { recursive: true });
    const fileTarget = join(projectSkillsDir, "ariadne");
    writeFileSync(fileTarget, "plain file blocking skill directory");

    const primeDir = join(projectSkillsDir, "ariadne-prime");
    expect(existsSync(primeDir)).toBe(false);

    // When the user runs `ariadne install`
    const result = await invoke(["install"]);

    // Then the command aborts before writing anything, names the path, and exits non-zero
    expect(result.code).toBe(2);
    expect(result.stderr).toContain(fileTarget);
    expect(result.stderr).toContain("is not a directory");
    expect(result.stderr).toContain("Use --force to replace");

    // And sibling skill was NOT written
    expect(existsSync(primeDir)).toBe(false);

    // And original file remains untouched
    expect(readFileSync(fileTarget, "utf-8")).toBe("plain file blocking skill directory");
  });

  it("Scenario: Aborting on one conflict leaves clean sibling targets unwritten (all-or-nothing atomicity)", async () => {
    const projectSkillsDir = join(projectDir, ".agents", "skills");

    // Case 1: First skill in bundle (ariadne) conflicts, second (ariadne-prime) does not exist
    mkdirSync(join(projectSkillsDir, "ariadne"), { recursive: true });
    writeFileSync(join(projectSkillsDir, "ariadne", "SKILL.md"), "differing ariadne");

    const result1 = await invoke(["install"]);
    expect(result1.code).toBe(2);
    expect(result1.stderr).toContain(join(projectSkillsDir, "ariadne"));
    expect(existsSync(join(projectSkillsDir, "ariadne-prime"))).toBe(false);

    // Clean up
    rmSync(projectSkillsDir, { recursive: true, force: true });

    // Case 2: Target skills dir does not even exist initially, but one would conflict if pre-created
    // Pre-create only ariadne-prime
    mkdirSync(join(projectSkillsDir, "ariadne-prime"), { recursive: true });
    writeFileSync(join(projectSkillsDir, "ariadne-prime", "SKILL.md"), "differing prime");

    const result2 = await invoke(["install"]);
    expect(result2.code).toBe(2);
    expect(result2.stderr).toContain(join(projectSkillsDir, "ariadne-prime"));
    expect(existsSync(join(projectSkillsDir, "ariadne"))).toBe(false);

    // Case 3: Sibling is already installed and valid, but other is conflicting:
    // Existing valid ariadne must not have its files or mtime modified when install aborts on ariadne-prime
    const sourceSkillsDir = resolveSourceSkillsDir();
    const validAriadneDir = join(projectSkillsDir, "ariadne");
    mkdirSync(validAriadneDir, { recursive: true });
    // Copy real ariadne content
    const sourceAriadne = join(sourceSkillsDir, "ariadne");
    for (const file of getAllFilesRelative(sourceAriadne)) {
      const srcPath = join(sourceAriadne, file);
      const dstPath = join(validAriadneDir, file);
      mkdirSync(dirname(dstPath), { recursive: true });
      writeFileSync(dstPath, readFileSync(srcPath));
    }
    const ariadneMd = join(validAriadneDir, "SKILL.md");
    const pastTime = new Date(Date.now() - 120_000);
    utimesSync(ariadneMd, pastTime, pastTime);
    const mtimeBefore = statSync(ariadneMd).mtimeMs;

    const result3 = await invoke(["install"]);
    expect(result3.code).toBe(2);
    expect(result3.stderr).toContain(join(projectSkillsDir, "ariadne-prime"));

    // Verify existing valid skill was completely untouched
    expect(statSync(ariadneMd).mtimeMs).toBe(mtimeBefore);
  });

  it("Scenario: --force replaces conflicting or dangling entry and completes install", async () => {
    const projectSkillsDir = join(projectDir, ".agents", "skills");
    mkdirSync(projectSkillsDir, { recursive: true });

    // 1. Create a dangling symlink at ariadne
    const ariadnePath = join(projectSkillsDir, "ariadne");
    symlinkSync(join(externalDir, "dangling-dest"), ariadnePath);

    // 2. Create differing content at ariadne-prime
    const primePath = join(projectSkillsDir, "ariadne-prime");
    mkdirSync(primePath, { recursive: true });
    writeFileSync(join(primePath, "SKILL.md"), "differing prime content");

    // When the user runs `ariadne install --force`
    const result = await invoke(["install", "--force"]);

    // Then exit code is zero
    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");

    // And both skills are replaced with canonical bundle copies
    expect(lstatSync(ariadnePath).isSymbolicLink()).toBe(false);
    expect(lstatSync(ariadnePath).isDirectory()).toBe(true);
    expect(existsSync(join(ariadnePath, "SKILL.md"))).toBe(true);
    expect(readFileSync(join(ariadnePath, "SKILL.md"), "utf-8")).not.toContain("dangling");

    expect(lstatSync(primePath).isDirectory()).toBe(true);
    expect(readFileSync(join(primePath, "SKILL.md"), "utf-8")).not.toContain("differing prime content");

    // And per-skill status reports installed
    for (const skill of SKILL_BUNDLE) {
      expect(result.stdout).toContain(`${skill}: installed`);
    }
  });

  it("Scenario: --force replaces unreadable or file targets and completes install", async () => {
    const projectSkillsDir = join(projectDir, ".agents", "skills");
    mkdirSync(projectSkillsDir, { recursive: true });

    // 1. Create a plain file at ariadne
    const fileTarget = join(projectSkillsDir, "ariadne");
    writeFileSync(fileTarget, "file blocking directory");

    // 2. Create an unreadable directory at ariadne-prime
    const unreadableDir = join(projectSkillsDir, "ariadne-prime");
    mkdirSync(unreadableDir, { recursive: true });
    writeFileSync(join(unreadableDir, "SKILL.md"), "secret");
    chmodSync(unreadableDir, 0o000);

    // When running with --force
    const result = await invoke(["install", "--force"]);

    // Then exit code is zero
    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");

    // And both targets are now valid skill directories with canonical content
    expect(lstatSync(fileTarget).isDirectory()).toBe(true);
    expect(existsSync(join(fileTarget, "SKILL.md"))).toBe(true);

    expect(lstatSync(unreadableDir).isDirectory()).toBe(true);
    expect(existsSync(join(unreadableDir, "SKILL.md"))).toBe(true);
  });

  it("Scenario: Identical existing content is reported without modifying files or timestamps", async () => {
    const projectSkillsDir = join(projectDir, ".agents", "skills");
    mkdirSync(projectSkillsDir, { recursive: true });

    const sourceSkillsDir = resolveSourceSkillsDir();

    // 1. Setup a foreign entry: an external directory with identical bundle content
    // and symlink it to .agents/skills/ariadne (simulating a skills.sh install channel)
    const foreignAriadneDir = join(externalDir, "ariadne");
    mkdirSync(foreignAriadneDir, { recursive: true });
    const sourceAriadne = join(sourceSkillsDir, "ariadne");
    for (const file of getAllFilesRelative(sourceAriadne)) {
      const srcPath = join(sourceAriadne, file);
      const dstPath = join(foreignAriadneDir, file);
      mkdirSync(dirname(dstPath), { recursive: true });
      writeFileSync(dstPath, readFileSync(srcPath));
    }
    const symlinkPath = join(projectSkillsDir, "ariadne");
    symlinkSync(foreignAriadneDir, symlinkPath);

    // 2. Setup a standard pre-existing copy for ariadne-prime with identical content
    const standardPrimeDir = join(projectSkillsDir, "ariadne-prime");
    mkdirSync(standardPrimeDir, { recursive: true });
    const sourcePrime = join(sourceSkillsDir, "ariadne-prime");
    for (const file of getAllFilesRelative(sourcePrime)) {
      const srcPath = join(sourcePrime, file);
      const dstPath = join(standardPrimeDir, file);
      mkdirSync(dirname(dstPath), { recursive: true });
      writeFileSync(dstPath, readFileSync(srcPath));
    }

    // Set past timestamps to verify neither is modified
    const foreignMd = join(foreignAriadneDir, "SKILL.md");
    const primeMd = join(standardPrimeDir, "SKILL.md");
    const pastTime = new Date(Date.now() - 300_000);
    utimesSync(foreignMd, pastTime, pastTime);
    utimesSync(primeMd, pastTime, pastTime);
    const foreignMtimeBefore = statSync(foreignMd).mtimeMs;
    const primeMtimeBefore = statSync(primeMd).mtimeMs;

    // When the user runs `ariadne install`
    const result = await invoke(["install"]);

    // Then exit code is zero
    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");

    // And foreign entry is reported as installed by another channel
    expect(result.stdout).toContain("ariadne: installed by another channel");
    // And standard entry is reported as already installed
    expect(result.stdout).toContain("ariadne-prime: already installed");

    // And the symlink is preserved (not replaced with a copy)
    expect(lstatSync(symlinkPath).isSymbolicLink()).toBe(true);

    // And neither file's timestamp was modified
    expect(statSync(foreignMd).mtimeMs).toBe(foreignMtimeBefore);
    expect(statSync(primeMd).mtimeMs).toBe(primeMtimeBefore);

    // When running with --json format
    const jsonResult = await invoke(["install", "--json"]);
    expect(jsonResult.code).toBe(0);
    const parsed = JSON.parse(jsonResult.stdout);
    expect(parsed.skills.ariadne).toBe("installed by another channel");
    expect(parsed.skills["ariadne-prime"]).toBe("already installed");
  });

  it("Scenario: Zero marker or stamp files are created in the target directories", async () => {
    const projectSkillsDir = join(projectDir, ".agents", "skills");

    // When the user installs the bundle
    const result = await invoke(["install"]);
    expect(result.code).toBe(0);

    const sourceSkillsDir = resolveSourceSkillsDir();

    // Then for every bundle skill:
    for (const skill of SKILL_BUNDLE) {
      const installedDir = join(projectSkillsDir, skill);
      const sourceDir = join(sourceSkillsDir, skill);

      const installedFiles = getAllFilesRelative(installedDir).sort();
      const sourceFiles = getAllFilesRelative(sourceDir).sort();

      // Exactly the source files are present — no extra files
      expect(installedFiles).toEqual(sourceFiles);

      // Explicitly check for forbidden marker files
      expect(existsSync(join(installedDir, ".ariadne"))).toBe(false);
      expect(existsSync(join(installedDir, ".metadata"))).toBe(false);
      expect(existsSync(join(installedDir, ".stamp"))).toBe(false);
      expect(existsSync(join(installedDir, ".channel"))).toBe(false);
      expect(existsSync(join(installedDir, ".origin"))).toBe(false);

      // Verify no file inside installedDir begins with a dot
      for (const file of installedFiles) {
        const parts = file.split("/");
        for (const part of parts) {
          expect(part.startsWith(".")).toBe(false);
        }
      }
    }
  });
});
