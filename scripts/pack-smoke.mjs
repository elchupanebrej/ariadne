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

function assertEvolutionLabCliSmoke(cwd, packageManager) {
  const evolutionLabCommands = [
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
    "ariadne lab <subcommand> [flags]",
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

  for (const [label, args] of [
    ["evolution-lab", ["evolution-lab", "--help"]],
    ["ariadne lab", ["ariadne", "lab", "--help"]],
  ]) {
    const help = runNpx(args, cwd).toString();
    for (const command of evolutionLabCommands) {
      if (!help.includes(`evolution-lab ${command}`)) {
        throw new Error(`${packageManager}: ${label} --help is missing command grammar "evolution-lab ${command}"`);
      }
      const subcommandHelp = runNpx([...args.slice(0, label === "ariadne lab" ? 2 : 1), command, "--help"], cwd).toString();
      const hasExpectedUsage = command === "nav"
        ? subcommandHelp.includes("evolution-lab nav open") && subcommandHelp.includes("evolution-lab nav next")
        : subcommandHelp.includes(`Usage: evolution-lab ${command}`);
      if (!hasExpectedUsage) {
        throw new Error(`${packageManager}: ${label} ${command} --help has an unexpected grammar`);
      }
    }
  }

  const directNavigationVersion = JSON.parse(runNpx(["evolution-lab", "nav", "version", "--json"], cwd).toString());
  const bridgeNavigationVersion = JSON.parse(runNpx(["ariadne", "lab", "nav", "version", "--json"], cwd).toString());
  const directNavigationFeatures = JSON.parse(runNpx(["evolution-lab", "nav", "features", "--json"], cwd).toString());
  const bridgeNavigationFeatures = JSON.parse(runNpx(["ariadne", "lab", "nav", "features", "--json"], cwd).toString());
  const expectedNavigationFeatures = [
    "nav.open.v1",
    "nav.catalog.v1",
    "nav.show.v1",
    "nav.recommend.v1",
    "nav.route.v1",
    "nav.load.v1",
    "nav.next.v1",
  ];
  for (const [label, result] of [
    ["evolution-lab", directNavigationVersion],
    ["ariadne lab", bridgeNavigationVersion],
    ["evolution-lab", directNavigationFeatures],
    ["ariadne lab", bridgeNavigationFeatures],
  ]) {
    if (result.status !== "success" || result.data?.navigation_schema !== "1.0.0" ||
        !expectedNavigationFeatures.every((feature) => result.data?.required_cli_features?.includes(feature))) {
      throw new Error(`${packageManager}: ${label} nav version/features did not publish schema and feature detection`);
    }
  }

  const legacyRoot = join(cwd, "pack-smoke-legacy-source");
  mkdirSync(legacyRoot, { recursive: true });
  writeFileSync(join(legacyRoot, "preserved-sentinel.txt"), "legacy bytes remain intact\n");
  for (const [label, prefix] of [
    ["evolution-lab", ["evolution-lab"]],
    ["ariadne-lab", ["ariadne", "lab"]],
  ]) {
    const migrationOutput = join(cwd, `pack-smoke-legacy-output-${label}`);
    const migration = runNpxCapture([
      ...prefix,
      "compose",
      "migrate",
      "--legacy-root",
      legacyRoot,
      "--out",
      migrationOutput,
      "--json",
    ], cwd);
    if (migration.status !== 0) {
      throw new Error(`${packageManager}: ${label} compose migrate failed\n${migration.stdout}\n${migration.stderr}`);
    }
    const envelope = JSON.parse(migration.stdout);
    if (envelope.status !== "success" || envelope.command !== "compose" ||
        envelope.data?.approval_state !== "unapproved" || envelope.data?.activation_state !== "unchanged" ||
        envelope.data?.cutover_ready !== false ||
        !existsSync(join(migrationOutput, "shadow", "candidate.json")) ||
        readFileSync(join(migrationOutput, "backup", "legacy", "preserved-sentinel.txt"), "utf8") !== "legacy bytes remain intact\n") {
      throw new Error(`${packageManager}: ${label} compose migrate did not preserve the fixture as an unapproved shadow candidate`);
    }
  }

  // Candidate output paths are workspace-relative; run the installed CLI with
  // the consumer directory as its cwd so the generated .agents and
  // .harness-lab paths resolve exactly as they would for a host workspace.
  const navigationPilotRoot = cwd;
  const navigationPilotOutputs = JSON.parse(readFileSync(join(repoRoot, "tests/fixtures/installed-navigation-pilot/outputs.json"), "utf8"));
  for (const output of navigationPilotOutputs) {
    const outputPath = join(navigationPilotRoot, output.path);
    mkdirSync(dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, output.content);
  }
  const candidateManifestPath = join(navigationPilotRoot, ".harness-lab/navigation/candidate-manifest.json");
  const taskPath = join(navigationPilotRoot, ".harness-lab/navigation/examples/task.json");
  const task = JSON.parse(readFileSync(taskPath, "utf8"));
  const invokeInstalledNav = (args) => {
    const result = runNpxCapture(["evolution-lab", "nav", ...args, "--json"], cwd);
    if (result.status !== 0) {
      throw new Error(`${packageManager}: installed nav ${args[0]} failed\n${result.stdout}\n${result.stderr}`);
    }
    return JSON.parse(result.stdout);
  };
  const candidatePin = invokeInstalledNav(["open", "--candidate-manifest", candidateManifestPath]);
  if (candidatePin.status !== "success" || candidatePin.data?.candidate !== true) {
    throw new Error(`${packageManager}: installed nav open did not pin the generated unapproved candidate`);
  }
  const catalog = invokeInstalledNav(["catalog", "--candidate-manifest", candidateManifestPath]);
  if (catalog.status !== "success" || !catalog.data?.catalog?.bundles?.some(({ bundle_ref }) => bundle_ref.id === "bundle:frame")) {
    throw new Error(`${packageManager}: installed nav catalog did not discover the generated shared bundle`);
  }
  const shown = invokeInstalledNav(["show", "--candidate-manifest", candidateManifestPath, "--skill", "bundle:frame"]);
  if (shown.status !== "success" || !shown.data?.definitions?.main?.includes("Accepted canonical body for bundle:frame.")) {
    throw new Error(`${packageManager}: installed nav show did not expose the generated shared bundle body`);
  }
  const recommendation = invokeInstalledNav(["recommend", "--candidate-manifest", candidateManifestPath, "--task", taskPath]);
  if (recommendation.status !== "success" || recommendation.data?.recommendation?.outcome !== "recommend") {
    throw new Error(`${packageManager}: installed nav recommend did not use the generated catalog example`);
  }
  const missingContextTaskPath = join(navigationPilotRoot, "missing-context-task.json");
  writeFileSync(missingContextTaskPath, JSON.stringify({ ...task, task_id: `${task.task_id}-missing-context`, context: {} }));
  const missingContext = invokeInstalledNav(["route", "--candidate-manifest", candidateManifestPath, "--task", missingContextTaskPath]);
  if (missingContext.status !== "success" || missingContext.data?.status !== "checkpoint") {
    throw new Error(`${packageManager}: installed nav route did not checkpoint when generated task context was unavailable`);
  }

  const routed = invokeInstalledNav(["route", "--candidate-manifest", candidateManifestPath, "--task", taskPath]);
  if (routed.status !== "success" || routed.data?.status !== "routed") {
    throw new Error(`${packageManager}: installed nav route did not return a generated candidate route`);
  }
  const route = routed.data;
  const nextRequestPath = join(navigationPilotRoot, "host-next-request.json");
  const writeNextRequest = (cursor) => writeFileSync(nextRequestPath, JSON.stringify({ schema_version: "1.0.0", task, cursor }));
  let cursor = structuredClone(route.cursor_seed);
  writeNextRequest(cursor);
  const firstStepEnvelope = invokeInstalledNav(["next", "--candidate-manifest", candidateManifestPath, "--request", nextRequestPath]);
  if (firstStepEnvelope.status !== "success" || firstStepEnvelope.data?.status !== "step") {
    throw new Error(`${packageManager}: installed nav next did not return the first host-owned occurrence`);
  }
  const firstStep = firstStepEnvelope.data;
  const firstMode = firstStep.mode_bindings[0];
  const firstLoadPath = join(navigationPilotRoot, "host-load-bindings.json");
  writeFileSync(firstLoadPath, JSON.stringify({
    schema_version: "1.0.0",
    generation_id: route.generation_id,
    task_id: task.task_id,
    route_digest: route.route.route_digest,
    task,
    cursor,
    occurrence_id: firstStep.occurrence_id,
    request_digest: firstStep.request_digest,
    bundle_ref: firstStep.bundle_ref,
    definition_refs: firstStep.definition_refs,
    mode_ref: firstMode.mode_ref,
    typed_parameters: firstMode.typed_parameters,
    input_bindings: firstStep.input_bindings,
  }));
  const loadedFirst = invokeInstalledNav(["load", "--candidate-manifest", candidateManifestPath, "--bundle", firstStep.bundle_ref.id, "--bindings", firstLoadPath]);
  if (loadedFirst.status !== "success" || loadedFirst.data?.status !== "loaded" ||
      !loadedFirst.data.body.includes(`Accepted canonical body for ${firstStep.bundle_ref.id}.`)) {
    throw new Error(`${packageManager}: installed nav load did not return the accepted common bundle body`);
  }
  const firstOutputs = Object.fromEntries(firstStep.required_output_pointers.map((pointer) => [pointer, task.context[pointer] ?? `host-inspected:${firstStep.bundle_ref.id}:${pointer}`]));
  const forgedCursor = structuredClone(cursor);
  forgedCursor.transition_history.push({
    request_digest: firstStep.request_digest,
    occurrence_id: "occurrence:forged-host-result",
    bundle_instance_ref: firstStep.bundle_ref,
    loaded_definition_refs: loadedFirst.data.loaded_definition_refs,
    outcome: "success",
    output_bindings: firstOutputs,
    evidence_refs: [],
    host_inspection: {
      inspected: true,
      satisfies_step: true,
      definition_refs: loadedFirst.data.loaded_definition_refs,
      gate_evidence: [],
      notes: "Fixture host inspected the installed bundle output.",
    },
  });
  Object.assign(forgedCursor.context_bindings, firstOutputs);
  writeNextRequest(forgedCursor);
  const recovery = invokeInstalledNav(["next", "--candidate-manifest", candidateManifestPath, "--request", nextRequestPath]);
  if (recovery.data?.status !== "invalid_result" || recovery.data?.code !== "INVALID_RESULT_OCCURRENCE" || !recovery.data?.recovery_guidance) {
    throw new Error(`${packageManager}: installed nav next did not return actionable recovery for a forged result occurrence`);
  }

  cursor = structuredClone(route.cursor_seed);
  let currentStep = firstStep;
  let terminal;
  for (let index = 0; index < route.route.route.steps.length; index += 1) {
    const mode = currentStep.mode_bindings[0];
    const bindingsPath = join(navigationPilotRoot, `host-load-${index}.json`);
    writeFileSync(bindingsPath, JSON.stringify({
      schema_version: "1.0.0",
      generation_id: route.generation_id,
      task_id: task.task_id,
      route_digest: route.route.route_digest,
      task,
      cursor,
      occurrence_id: currentStep.occurrence_id,
      request_digest: currentStep.request_digest,
      bundle_ref: currentStep.bundle_ref,
      definition_refs: currentStep.definition_refs,
      mode_ref: mode.mode_ref,
      typed_parameters: mode.typed_parameters,
      input_bindings: currentStep.input_bindings,
    }));
    const loaded = invokeInstalledNav(["load", "--candidate-manifest", candidateManifestPath, "--bundle", currentStep.bundle_ref.id, "--bindings", bindingsPath]);
    if (loaded.data?.status !== "loaded" || !loaded.data.body.includes(`Accepted canonical body for ${currentStep.bundle_ref.id}.`)) {
      throw new Error(`${packageManager}: installed host could not inspect loaded bundle ${currentStep.bundle_ref.id}`);
    }
    const outputBindings = Object.fromEntries(currentStep.required_output_pointers.map((pointer) => [pointer, task.context[pointer] ?? `host-output:${currentStep.bundle_ref.id}:${pointer}`]));
    const gateEvidence = currentStep.phase_id === "review"
      ? [{ gate: "review", status: "passed", claim_refs: currentStep.required_gate_claims, receipt_refs: [`receipt:${currentStep.occurrence_id}:review`] }]
      : [];
    cursor.transition_history.push({
      request_digest: currentStep.request_digest,
      occurrence_id: currentStep.occurrence_id,
      bundle_instance_ref: currentStep.bundle_ref,
      loaded_definition_refs: loaded.data.loaded_definition_refs,
      outcome: "success",
      output_bindings: outputBindings,
      evidence_refs: gateEvidence.flatMap(({ receipt_refs }) => receipt_refs),
      host_inspection: {
        inspected: true,
        satisfies_step: true,
        definition_refs: loaded.data.loaded_definition_refs,
        gate_evidence: gateEvidence,
        notes: `Fixture host inspected ${currentStep.bundle_ref.id} from the installed package.`,
      },
    });
    Object.assign(cursor.context_bindings, outputBindings);
    writeNextRequest(cursor);
    const continuation = invokeInstalledNav(["next", "--candidate-manifest", candidateManifestPath, "--request", nextRequestPath]);
    if (index === route.route.route.steps.length - 1) {
      terminal = continuation.data;
      break;
    }
    if (continuation.data?.status !== "step") {
      throw new Error(`${packageManager}: installed nav next did not continue after inspected occurrence ${currentStep.occurrence_id}`);
    }
    currentStep = continuation.data;
  }
  if (terminal?.status !== "complete" || !terminal.result_occurrences?.length ||
      existsSync(join(navigationPilotRoot, ".harness-lab/navigation/cursor.json"))) {
    throw new Error(`${packageManager}: installed host did not reach a terminal result while keeping cursor state host-owned`);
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

  const fixtureRoot = join(cwd, "evolution-lab-contract");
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
    { label: "evolution-lab", prefix: ["evolution-lab"], internalErrorStatus: 3 },
    { label: "ariadne lab", prefix: ["ariadne", "lab"], internalErrorStatus: 2 },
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
        throw new Error(`${packageManager}: ${route.label} did not emit one JSON envelope: ${error.message}\n${result.stdout}`);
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

    const argumentError = invoke(["unknown-command", "--json"], 2);
    if (argumentError.status !== "error" || argumentError.diagnostics?.[0]?.code !== "INVALID_ARGUMENTS") {
      throw new Error(`${packageManager}: ${route.label} did not report invalid arguments`);
    }

    const internalError = invoke(["validate", "--ir", internalErrorPath, "--json"], route.internalErrorStatus);
    if (internalError.status !== "error" || internalError.diagnostics?.[0]?.code !== "INTERNAL_ERROR") {
      throw new Error(`${packageManager}: ${route.label} did not report the internal error class`);
    }
  }

  console.log(`  ${packageManager}: Ariadne and Evolution Lab help, success, negative, argument, internal-error, JSON, and exit-code checks passed`);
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
  "package/.agents/skills/evolution-lab/SKILL.md",
  "package/.agents/skills/evolution-lab/references/judgment-templates.md",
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
  /^package\/\.agents\/skills\/evolution-lab\/(?:SKILL\.md|references\/judgment-templates\.md)$/,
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
    const canonicalSkillCheckerPaths = skillBundle.bundleTarballRequiredFiles()
      .filter((path) => path.endsWith("/example/check.mjs"))
      .map((path) => path.replace(/^package\//, ""));
    for (const checkerPath of canonicalSkillCheckerPaths) {
      const checker = join(
        consumerNpm,
        "node_modules",
        ...packageName.split("/"),
        ...checkerPath.split("/"),
      );
      if (!existsSync(checker)) {
        throw new Error(`Missing required canonical skill checker: ${checker}`);
      }
      const out = run(process.execPath, [checker], consumerNpm).toString();
      if (!out.includes("All verification checks passed!")) {
        throw new Error(`Canonical skill checker ${checkerPath} failed:\n${out}`);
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
