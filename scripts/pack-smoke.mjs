import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { npmRunner } from "./lib/npm-runner.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const publicConsumerFixture = join(repoRoot, "tests/fixtures/public-api-consumer");
const packageJson = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"));
const packageName = packageJson.name;
const packageVersion = packageJson.version;

const npm = npmRunner();
const runNpm = (args, cwd) => run(npm.cmd, [...npm.prefixArgs, ...args], cwd);
const runNpx = (args, cwd) => runNpm(["exec", "--", ...args], cwd);
const tarCmd = process.platform === "win32" ? "tar.exe" : "tar";
const buildConfig = join(repoRoot, "tsconfig.build.json");
const typeScriptCompiler = join(repoRoot, "node_modules", "typescript", "bin", "tsc");

function step(name, fn) {
  console.log(`pack-smoke: ${name}`);
  try {
    fn();
  } catch (err) {
    console.error(`pack-smoke: FAIL (${name})`);
    console.error(err.message || err);
    process.exit(1);
  }
}

function run(cmd, args, cwd) {
  try {
    return execFileSync(cmd, args, {
      cwd,
      stdio: "pipe",
      shell: false,
      env: process.env,
    });
  } catch (err) {
    const stdout = err.stdout?.toString() || "";
    const stderr = err.stderr?.toString() || "";
    const details = [stdout, stderr, err.message].filter(Boolean).join("\n");
    throw new Error(`Command failed: ${cmd} ${args.join(" ")}\n${details}`);
  }
}

function getPmRunner(name) {
  const fallback = { cmd: npm.cmd, prefixArgs: [...npm.prefixArgs, "exec", "--yes", `--package=${name}`, "--", name] };
  if (process.platform === "win32") return fallback;
  const bin = name;
  try {
    execFileSync(bin, ["--version"], { stdio: "ignore" });
    return { cmd: bin, prefixArgs: [] };
  } catch {
    return fallback;
  }
}

function assertEvolutionLabCliSmoke(cwd, packageManager) {
  const expectedCommands = ["evolution-lab sync", "evolution-lab daemon"];
  for (const [label, args] of [
    ["evolution-lab", ["evolution-lab", "--help"]],
    ["ariadne lab", ["ariadne", "lab", "--help"]],
  ]) {
    const help = runNpx(args, cwd).toString();
    for (const command of expectedCommands) {
      if (!help.includes(command)) {
        throw new Error(`${packageManager}: ${label} --help is missing command grammar "${command}"`);
      }
    }
  }
  console.log(`  ${packageManager}: evolution-lab and ariadne lab command grammar verified`);
}

const REQUIRED_FILES = [
  "package/package.json",
  "package/README.md",
  "package/LICENSE",
  "package/dist/index.js",
  "package/dist/index.d.ts",
  "package/dist/cli/index.js",
  "package/bin/evolution-lab",
  "package/docs/evolution-lab-cli.md",
];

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
];

const ALLOWED_PATTERNS = [
  /^package\/package\.json$/,
  /^package\/README\.md$/,
  /^package\/LICENSE$/,
  /^package\/dist\//,
  /^package\/bin\/evolution-lab$/,
  /^package\/docs\/evolution-lab-cli\.md$/,
];

const tmpBase = mkdtempSync(join(tmpdir(), "ariadne-pack-smoke-"));
let tarball = "";

try {
  // 1. Pack the project
  step("npm pack", () => {
    // Build through the current Node executable, then skip npm's lifecycle
    // hooks so a broken parent-directory `node` shim cannot change the pack
    // result or hide the actual packaging verification.
    run(process.execPath, [typeScriptCompiler, "-p", buildConfig], repoRoot);
    runNpm(["pack", "--ignore-scripts", "--pack-destination", tmpBase], repoRoot);
    const tgz = join(tmpBase, `${packageName.replace("/", "-")}-${packageVersion}.tgz`);
    if (!existsSync(tgz)) {
      throw new Error(`expected tarball not found: ${tgz}`);
    }
    tarball = tgz;
  });

  // Skill Bundle membership comes from the single inventory
  // (src/skills/skill-bundle.ts), read from the fresh build above so the
  // tarball under test and these expectations cannot drift apart.
  const skillBundle = await import(
    pathToFileURL(join(repoRoot, "dist", "skills", "skill-bundle.js")).href
  );
  REQUIRED_FILES.push(...skillBundle.bundleTarballRequiredFiles());
  DISALLOWED_PATTERNS.push(...skillBundle.externalTarballDisallowedEntries());
  ALLOWED_PATTERNS.push(...skillBundle.bundleTarballAllowedPatterns());

  // 2. Tarball Allowlist & Zero-Leakage Validator
  step("tarball allowlist and zero-leakage validator", () => {
    const rawOutput = run(tarCmd, ["-tzf", tarball], repoRoot).toString();
    const entries = rawOutput
      .split("\n")
      .map((line) => line.trim().replace(/^\.\//, ""))
      .filter(Boolean);

    // Required files check
    for (const req of REQUIRED_FILES) {
      if (!entries.includes(req)) {
        throw new Error(`Tarball missing required file: ${req}`);
      }
    }

    // Zero-leakage check
    for (const entry of entries) {
      for (const { pattern, label } of DISALLOWED_PATTERNS) {
        if (pattern.test(entry)) {
          throw new Error(`Tarball zero-leakage violation: found disallowed file matching "${label}": ${entry}`);
        }
      }

      // Strict allowlist check
      const isAllowed = ALLOWED_PATTERNS.some((pat) => pat.test(entry));
      if (!isAllowed) {
        throw new Error(`Tarball allowlist violation: file not permitted by strict allowlist: ${entry}`);
      }
    }

    console.log(`  Tarball verified cleanly (${entries.length} entries matching allowlist)`);
  });

  // 3. Clean Consumer Installation Smoke (npm)
  step("clean consumer smoke (npm)", () => {
    const consumerNpm = join(tmpBase, "consumer-npm");
    mkdirSync(consumerNpm, { recursive: true });
    writeFileSync(
      join(consumerNpm, "package.json"),
      JSON.stringify({ name: "clean-consumer-npm", type: "module" }, null, 2),
    );

    // Install tarball
    runNpm(["install", tarball, "--no-audit", "--no-fund", "--prefer-offline"], consumerNpm);

    // CLI binary test
    const cliOutput = runNpx(["ariadne", "--version"], consumerNpm).toString().trim();
    if (cliOutput !== packageVersion) {
      throw new Error(`npx ariadne --version returned "${cliOutput}", expected "${packageVersion}"`);
    }

    assertEvolutionLabCliSmoke(consumerNpm, "npm");

    // Runtime Node import test
    const testImportScript = join(consumerNpm, "test-import.mjs");
    writeFileSync(testImportScript, readFileSync(join(publicConsumerFixture, "index.mjs")));
    run(process.execPath, [testImportScript], consumerNpm);

    // Skill Bundle test
    const canonicalSkills = [...skillBundle.SKILL_BUNDLE];
    for (const skill of canonicalSkills) {
      const checker = join(
        consumerNpm,
        "node_modules",
        ...packageName.split("/"),
        ".agents",
        "skills",
        skill,
        "example",
        "check.mjs",
      );
      if (!existsSync(checker)) {
        throw new Error(`Missing canonical skill checker: ${checker}`);
      }
      const out = run(process.execPath, [checker], consumerNpm).toString();
      if (!out.includes("All verification checks passed!")) {
        throw new Error(`Skill ${skill} check failed:\n${out}`);
      }
    }

    // Typecheck using tsc --noEmit
    writeFileSync(
      join(consumerNpm, "index.ts"),
      readFileSync(join(publicConsumerFixture, "index.ts")),
    );

    writeFileSync(
      join(consumerNpm, "tsconfig.json"),
      JSON.stringify(
        {
          compilerOptions: {
            strict: true,
            noEmit: true,
            target: "es2022",
            module: "nodenext",
            moduleResolution: "nodenext",
            skipLibCheck: false,
          },
          include: ["index.ts"],
        },
        null,
        2,
      ),
    );

    const typesDir = join(consumerNpm, "node_modules", "@types");
    mkdirSync(typesDir, { recursive: true });
    cpSync(join(repoRoot, "node_modules", "@types", "node"), join(typesDir, "node"), { recursive: true });
    if (existsSync(join(repoRoot, "node_modules", "undici-types"))) {
      cpSync(join(repoRoot, "node_modules", "undici-types"), join(consumerNpm, "node_modules", "undici-types"), { recursive: true });
    }

    const tscBin = join(repoRoot, "node_modules", "typescript", "bin", "tsc");
    run(process.execPath, [tscBin, "--noEmit", "-p", consumerNpm], consumerNpm);
  });

  // 4. Multi-Package-Manager Smoke (pnpm)
  step("clean consumer smoke (pnpm)", () => {
    const consumerPnpm = join(tmpBase, "consumer-pnpm");
    mkdirSync(consumerPnpm, { recursive: true });
    writeFileSync(
      join(consumerPnpm, "package.json"),
      JSON.stringify({ name: "clean-consumer-pnpm", type: "module" }, null, 2),
    );

    const pnpmRunner = getPmRunner("pnpm");
    run(pnpmRunner.cmd, [...pnpmRunner.prefixArgs, "add", tarball], consumerPnpm);

    const pnpmCliOutput = runNpx(["ariadne", "--version"], consumerPnpm).toString().trim();
    if (pnpmCliOutput !== packageVersion) {
      throw new Error(`pnpm: npx ariadne --version returned "${pnpmCliOutput}", expected "${packageVersion}"`);
    }

    assertEvolutionLabCliSmoke(consumerPnpm, "pnpm");
  });

  // 5. Multi-Package-Manager Smoke (yarn)
  step("clean consumer smoke (yarn)", () => {
    const consumerYarn = join(tmpBase, "consumer-yarn");
    mkdirSync(consumerYarn, { recursive: true });
    writeFileSync(
      join(consumerYarn, "package.json"),
      JSON.stringify({ name: "clean-consumer-yarn", type: "module" }, null, 2),
    );
    writeFileSync(join(consumerYarn, ".yarnrc.yml"), "nodeLinker: node-modules\n");
    writeFileSync(join(consumerYarn, ".yarnrc"), "--install.ignore-engines true\n");

    const yarnRunner = getPmRunner("yarn");
    run(yarnRunner.cmd, [...yarnRunner.prefixArgs, "add", tarball, "--ignore-engines"], consumerYarn);

    const yarnCliOutput = runNpx(["ariadne", "--version"], consumerYarn).toString().trim();
    if (yarnCliOutput !== packageVersion) {
      throw new Error(`yarn: npx ariadne --version returned "${yarnCliOutput}", expected "${packageVersion}"`);
    }

    assertEvolutionLabCliSmoke(consumerYarn, "yarn");
  });

  console.log("pack-smoke: ALL SMOKE TESTS PASSED");
} finally {
  rmSync(tmpBase, { recursive: true, force: true });
}
