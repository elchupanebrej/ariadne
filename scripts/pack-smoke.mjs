import { execFileSync, spawnSync } from "node:child_process";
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
const runNpxCapture = (args, cwd) => {
  const result = spawnSync(npm.cmd, [...npm.prefixArgs, "exec", "--", ...args], {
    cwd,
    encoding: "utf8",
    env: process.env,
    shell: false,
  });
  if (result.error) throw result.error;
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
};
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

function assertMetisCliSmoke(cwd, packageManager) {
  const metisCommands = [
    "sync",
    "discover",
    "analyze",
    "validate",
    "compare",
    "reconstruct",
    "visualize",
    "synthesize",
    "eval",
    "daemon",
    "compose",
    "nav",
  ];
  const expectedAriadneHelp = [
    "ariadne init [--root <path>]",
    "ariadne install [--global] [--check]",
    "ariadne status [FRAME-id] [--format json]",
    "ariadne node (add|update|get|list|remove) [options]",
    "ariadne edge (add|remove|list) [options]",
    "ariadne waive <node-id> --by <decision-id>",
    "ariadne supersede <node-id> --by <decision-id>",
    "ariadne invalidate <node-id> --by <evidence-id>",
    "ariadne gate <name> [--format json]",
    "ariadne verify [--format json]",
    "ariadne ingest <file> [--type <type>]",
    "ariadne submit-evidence <artifact-file> [--storage <path>]",
    "ariadne freshness <FRAME-id> [--storage <path>] [--format json]",
    "ariadne coverage <FRAME-id> [--format (json|markdown)]",
    "ariadne briefing <FRAME-id> [--prev-digest <digest>] [--storage <path>] [--format (json|human)]",
    "ariadne delta <from> [<to>] [--root <FRAME-id>] [--node <id>] [--format (text|json)]",
    "ariadne doctor [--format (json|human)]",
    "ariadne transition advance <TRANS-id> --to <STATE> --receipt <json>",
    "ariadne report [FRAME-id] [--format (json|markdown)] [--out <path>]",
    "ariadne narrate [FRAME-id] [--frame <id>] [--format (json|markdown)] [--out <path>]",
    "ariadne viz [--format (dot|svg|mermaid|graphify|interactive|graphify-json)]",
    "ariadne template (init|apply|list) [options]",
    "ariadne migrate [--dry-run] [--rollback <id>]",
    "ariadne metis (compose|nav|status|resume-assimilation|sync|discover|reconstruct-snapshots|analyze|validate|compare|reconstruct|visualize|synthesize|eval|daemon|verify) [options]",
    "ariadne merge-driver <ancestor> <current> <other> <result>",
    "ariadne merge-resolve [--auto]",
    "ariadne merge-setup [--hooks]",
    "ariadne merge-doctor",
    "ariadne merge-check",
    "ariadne merge-sync",
  ];
  const ariadneHelp = runNpx(["ariadne", "--help"], cwd).toString();
  for (const grammar of expectedAriadneHelp) {
    if (!ariadneHelp.includes(grammar)) {
      throw new Error(`${packageManager}: ariadne --help is missing grammar "${grammar}"`);
    }
  }

  const metisPrefix = ["ariadne", "metis"];
  const metisHelp = runNpx([...metisPrefix, "--help"], cwd).toString();
  for (const command of metisCommands) {
    if (!metisHelp.includes(`ariadne metis ${command}`)) {
      throw new Error(`${packageManager}: ariadne metis --help is missing command grammar "ariadne metis ${command}"`);
    }
    if (command === "compose") {
      const composeHelp = runNpx([...metisPrefix, "compose", "--help"], cwd).toString();
      for (const subcommand of ["compile", "policy", "verify-fidelity"]) {
        if (!composeHelp.includes(`  ${subcommand} `)) {
          throw new Error(`${packageManager}: ariadne metis compose --help is missing "${subcommand}"`);
        }
      }
      continue;
    }
    if (command === "nav") {
      const navHelp = runNpx([...metisPrefix, "nav", "--help"], cwd).toString();
      if (!navHelp.includes("ariadne metis nav catalog")) {
        throw new Error(`${packageManager}: ariadne metis nav --help is missing "nav catalog"`);
      }
      continue;
    }
    const subcommandHelp = runNpx([...metisPrefix, command, "--help"], cwd).toString();
    if (!subcommandHelp.includes(`Usage: ariadne metis ${command}`)) {
      throw new Error(`${packageManager}: ariadne metis ${command} --help has an unexpected grammar`);
    }
  }

  const installedManifest = JSON.parse(
    readFileSync(join(cwd, "node_modules", ...packageName.split("/"), "package.json"), "utf8"),
  );
  const exposedBinaries = Object.keys(installedManifest.bin ?? {});
  if (exposedBinaries.length !== 1 || exposedBinaries[0] !== "ariadne") {
    throw new Error(`${packageManager}: packed package exposes binaries [${exposedBinaries.join(", ")}], expected only "ariadne"`);
  }

  const ariadneRoot = join(cwd, "ariadne-root-contract");
  mkdirSync(ariadneRoot, { recursive: true });
  const initialized = runNpxCapture(["ariadne", "init"], ariadneRoot);
  if (initialized.status !== 0) {
    throw new Error(`${packageManager}: ariadne init failed\n${initialized.stdout}\n${initialized.stderr}`);
  }
  const rootStatus = runNpxCapture(["ariadne", "status", "--format", "json"], ariadneRoot);
  if (rootStatus.status !== 0 || JSON.parse(rootStatus.stdout).graph_health?.healthy !== true) {
    throw new Error(`${packageManager}: ariadne status did not return a healthy JSON report\n${rootStatus.stdout}\n${rootStatus.stderr}`);
  }
  const addedHypothesis = runNpxCapture([
    "ariadne",
    "node",
    "add",
    "HYP",
    "HYP-1",
    "--title",
    "Unfalsifiable",
    "--payload",
    JSON.stringify({ statement: "A hypothesis without falsification conditions" }),
  ], ariadneRoot);
  if (addedHypothesis.status !== 0) {
    throw new Error(`${packageManager}: ariadne node add failed\n${addedHypothesis.stdout}\n${addedHypothesis.stderr}`);
  }
  const negativeGate = runNpxCapture(["ariadne", "gate", "semantic", "--strict", "--format", "json"], ariadneRoot);
  if (negativeGate.status !== 1 || JSON.parse(negativeGate.stdout).passed !== false) {
    throw new Error(`${packageManager}: ariadne semantic gate did not return exit 1 with structured output\n${negativeGate.stdout}\n${negativeGate.stderr}`);
  }
  const rootArgumentError = runNpxCapture(["ariadne", "invalid-command-xyz"], ariadneRoot);
  if (rootArgumentError.status !== 2 || !rootArgumentError.stderr.includes("INVALID_INPUT")) {
    throw new Error(`${packageManager}: ariadne invalid command did not return exit 2\n${rootArgumentError.stdout}\n${rootArgumentError.stderr}`);
  }

  const fixtureRoot = join(cwd, "metis-contract");
  mkdirSync(fixtureRoot, { recursive: true });
  const generatedAt = "2026-10-13T00:00:00.000Z";
  const commitSha = "a".repeat(40);
  const metrics = {
    total_source_bytes: 0,
    normalized_bytes: 0,
    unnormalized_bytes: 0,
    unnormalized_remainder_ratio: 0,
    normative_coverage_ratio: 1,
  };
  const validIrPath = join(fixtureRoot, "valid-ir.json");
  const invalidIrPath = join(fixtureRoot, "invalid-ir.json");
  writeFileSync(validIrPath, JSON.stringify({
    metamodel_version: "1.0.0",
    basis_version: "1.0.0",
    analyzer_version: "1.0.0",
    generated_at: generatedAt,
    framework: {
      id: "fmk:pack-smoke",
      name: "Pack Smoke",
      slug: "pack-smoke",
      description: "Packed consumer CLI fixture",
      repository_url: "https://example.test/pack-smoke.git",
      default_adapter: "generic",
      created_at: generatedAt,
    },
    framework_version: {
      id: `fmk-ver:pack-smoke:${commitSha}`,
      framework_id: "fmk:pack-smoke",
      commit_sha: commitSha,
      basis_version: "1.0.0",
      analyzer_version: "1.0.0",
      snapshot_hash: "b".repeat(64),
      extracted_at: generatedAt,
      skills_count: 0,
      components_count: 0,
      remainder_metrics: metrics,
    },
    skills: [],
    skill_versions: [],
    component_definitions: [],
    component_instances: [],
    relationships: [],
    artifact_definitions: [],
    workflow_definitions: [],
    extraction_claims: [],
    remainder: { slices: [], metrics },
  }));
  writeFileSync(invalidIrPath, JSON.stringify({ not_a_canonical_ir: true }));
  const internalErrorPath = fixtureRoot;

  for (const route of [
    { label: "ariadne metis", prefix: ["ariadne", "metis"], internalErrorStatus: 2 },
  ]) {
    const invoke = (args, expectedStatus) => {
      const result = runNpxCapture([...route.prefix, ...args], cwd);
      if (result.status !== expectedStatus) {
        throw new Error(
          `${packageManager}: ${route.label} exited ${result.status}, expected ${expectedStatus}\n${result.stdout}\n${result.stderr}`,
        );
      }
      let envelope;
      try {
        envelope = JSON.parse(result.stdout.trim());
      } catch (error) {
        throw new Error(`${packageManager}: ${route.label} did not emit one JSON envelope: ${error.message}\nstatus=${result.status}\nstdout=${result.stdout}\nstderr=${result.stderr}`);
      }
      return envelope;
    };

    const success = invoke(["validate", "--ir", validIrPath, "--json"], 0);
    if (success.status !== "success" || success.data?.valid !== true) {
      throw new Error(`${packageManager}: ${route.label} did not validate the packed Canonical IR fixture`);
    }

    const negative = invoke(["validate", "--ir", invalidIrPath, "--json"], 1);
    if (negative.status !== "error" || negative.diagnostics?.[0]?.code !== "VALIDATION_FAILURE") {
      throw new Error(`${packageManager}: ${route.label} did not report the invalid IR as a validation failure`);
    }

    const argumentError = runNpxCapture([...route.prefix, "unknown-command", "--json"], cwd);
    const argumentDiagnostic = argumentError.stderr.trim()
      ? JSON.parse(argumentError.stderr.trim())
      : {};
    if (argumentError.status !== 2 || argumentDiagnostic.code !== "INVALID_INPUT") {
      throw new Error(
        `${packageManager}: ${route.label} did not report invalid arguments\n${argumentError.stdout}\n${argumentError.stderr}`,
      );
    }

    const internalError = invoke(["validate", "--ir", internalErrorPath, "--json"], route.internalErrorStatus);
    if (internalError.status !== "error" || internalError.diagnostics?.[0]?.code !== "INTERNAL_ERROR") {
      throw new Error(`${packageManager}: ${route.label} did not report the internal error class`);
    }
  }

  console.log(`  ${packageManager}: Ariadne Metis help, success, negative, argument, internal-error, JSON, and exit-code checks passed`);
}

const REQUIRED_FILES = [
  "package/package.json",
  "package/README.md",
  "package/LICENSE",
  "package/dist/index.js",
  "package/dist/index.d.ts",
  "package/dist/cli/index.js",
  "package/docs/metis-cli.md",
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
  /^package\/docs\/metis-cli\.md$/,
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

    assertMetisCliSmoke(consumerNpm, "npm");

    // Runtime Node import test
    const testImportScript = join(consumerNpm, "test-import.mjs");
    writeFileSync(testImportScript, readFileSync(join(publicConsumerFixture, "index.mjs")));
    run(process.execPath, [testImportScript], consumerNpm);

    // Skill Bundle test: the inventory declares which skills ship a checker.
    const checkerSkills = skillBundle
      .bundleTarballRequiredFiles()
      .filter((entry) => entry.endsWith("/example/check.mjs"))
      .map((entry) => entry.split("/")[3]);
    for (const skill of checkerSkills) {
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

    assertMetisCliSmoke(consumerPnpm, "pnpm");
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

    assertMetisCliSmoke(consumerYarn, "yarn");
  });

  console.log("pack-smoke: ALL SMOKE TESTS PASSED");
} finally {
  rmSync(tmpBase, { recursive: true, force: true });
}
