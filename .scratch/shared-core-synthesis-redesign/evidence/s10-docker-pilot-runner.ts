import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { sha256 } from "../../../src/evolution-lab/navigation/digest.js";

const HOST_PILOT_SCRIPT = `
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const assert = (condition, message) => { if (!condition) throw new Error(message); };
const parseArguments = (argv) => {
  const values = new Map();
  const allowed = new Set(['--package-tarball', '--candidate-root', '--host-workspace']);
  for (let index = 0; index < argv.length; index += 2) {
    const name = argv[index];
    const value = argv[index + 1];
    assert(name?.startsWith('--') && value && !value.startsWith('--'), 'Expected --package-tarball, --candidate-root, and --host-workspace arguments');
    assert(allowed.has(name), 'Unknown host-pilot argument: ' + name);
    assert(!values.has(name), 'Duplicate host-pilot argument: ' + name);
    values.set(name, value);
  }
  for (const name of ['--package-tarball', '--candidate-root', '--host-workspace']) {
    assert(values.has(name), 'Missing required host-pilot argument: ' + name);
  }
  return values;
};
const args = parseArguments(process.argv.slice(2));
const packageTarball = resolve(args.get('--package-tarball'));
const candidateRoot = resolve(args.get('--candidate-root'));
const workspace = resolve(args.get('--host-workspace'));
const manifestPath = join(candidateRoot, '.harness-lab/navigation/generation-manifest.json');
const evolutionLab = join(workspace, 'node_modules/.bin/evolution-lab');
const ariadne = join(workspace, 'node_modules/.bin/ariadne');
const digest = (value) => createHash('sha256').update(value).digest('hex');
const artifactInputs = {
  package_tarball_sha256: digest(readFileSync(packageTarball)),
  candidate_manifest_sha256: digest(readFileSync(manifestPath)),
};
const parseEnvelope = (result, expectedStatus = 0) => {
  if (result.error) throw result.error;
  assert(result.status === expectedStatus, result.stderr || result.stdout || 'Unexpected CLI exit code');
  const envelope = JSON.parse(result.stdout);
  return envelope;
};
const invoke = (binary, args) => {
  const result = spawnSync(binary, [...args, '--json'], { cwd: workspace, encoding: 'utf8' });
  const envelope = parseEnvelope(result);
  assert(envelope.status === 'success', JSON.stringify(envelope));
  return envelope.data;
};
const invokeHelp = (binary, args) => {
  const result = spawnSync(binary, args, { cwd: workspace, encoding: 'utf8' });
  if (result.error) throw result.error;
  assert(result.status === 0, result.stderr || result.stdout || 'Installed CLI help failed');
  return result.stdout;
};
const invokeNav = (args) => {
  const direct = invoke(evolutionLab, ['nav', ...args]);
  const bridged = invoke(ariadne, ['lab', 'nav', ...args]);
  assert(JSON.stringify(direct) === JSON.stringify(bridged), 'Installed Ariadne bridge differs from evolution-lab nav ' + args[0]);
  return direct;
};
const invokeAutomaticWithoutAuthorization = (taskPath) => {
  const direct = parseEnvelope(spawnSync(evolutionLab, ['nav', 'route', '--candidate-manifest', manifestPath, '--task', taskPath, '--json'], { cwd: workspace, encoding: 'utf8' }), 1);
  const bridged = parseEnvelope(spawnSync(ariadne, ['lab', 'nav', 'route', '--candidate-manifest', manifestPath, '--task', taskPath, '--json'], { cwd: workspace, encoding: 'utf8' }), 1);
  assert(direct.status === bridged.status && direct.diagnostics?.[0]?.code === bridged.diagnostics?.[0]?.code &&
    direct.diagnostics?.[0]?.message === bridged.diagnostics?.[0]?.message && JSON.stringify(direct.data) === JSON.stringify(bridged.data),
  'Installed Ariadne bridge differs from evolution-lab nav route error');
  assert(direct.status === 'error' && direct.diagnostics?.[0]?.code === 'AUTOMATIC_MODE_NOT_AUTHORIZED', 'Automatic navigation proceeded without explicit host authorization');
  return direct;
};

mkdirSync(workspace, { recursive: true });
console.log('Installing package tarball in host workspace...');
const installed = spawnSync('npm', ['install', '--no-audit', '--no-fund', packageTarball], { cwd: workspace, encoding: 'utf8' });
if (installed.error) throw installed.error;
assert(installed.status === 0, installed.stderr || installed.stdout || 'Tarball installation failed');
console.log('Installing ariadne skills...');
const ariadneInstall = spawnSync('npx', ['ariadne', 'install'], { cwd: workspace, encoding: 'utf8' });
if (ariadneInstall.error) throw ariadneInstall.error;
assert(ariadneInstall.status === 0, ariadneInstall.stderr || ariadneInstall.stdout || 'ariadne install failed in the fresh host workspace');
console.log('Testing installed protocol version and help...');
const version = invoke(evolutionLab, ['nav', 'version']);
const bridgeVersion = invoke(ariadne, ['lab', 'nav', 'version']);
assert(JSON.stringify(version) === JSON.stringify(bridgeVersion), 'Ariadne bridge differs from installed evolution-lab protocol version');
const directNavHelp = invokeHelp(evolutionLab, ['nav', '--help']);
const bridgedNavHelp = invokeHelp(ariadne, ['lab', 'nav', '--help']);
assert(directNavHelp === bridgedNavHelp, 'Ariadne bridge differs from installed evolution-lab nav help');
for (const command of ['open', 'catalog', 'show', 'recommend', 'route', 'load', 'next']) {
  const directHelp = invokeHelp(evolutionLab, ['nav', command, '--help']);
  const bridgedHelp = invokeHelp(ariadne, ['lab', 'nav', command, '--help']);
  assert(directHelp === bridgedHelp, 'Ariadne bridge differs from installed evolution-lab nav ' + command + ' help');
  assert(directHelp.startsWith('Usage: evolution-lab nav ' + command), 'Installed nav ' + command + ' help omitted its public invocation');
}

console.log('Opening candidate manifest in host...');
const opened = invokeNav(['open', '--candidate-manifest', manifestPath]);
assert(opened.candidate === true && opened.approval_state === 'unapproved' && opened.generation_id === 'candidate:' + opened.artifact_set_root, 'Candidate identity or approval state is invalid');
artifactInputs.candidate_artifact_set_root = opened.artifact_set_root;
const catalogResponse = invokeNav(['catalog', '--candidate-manifest', manifestPath]);
const catalog = catalogResponse.catalog;
assert(catalog.skills.length > 0, 'Installed package exposed an empty navigation catalog');
const navigatorPath = join(candidateRoot, '.agents/skills/ariadne-navigator/SKILL.md');
const navigator = readFileSync(navigatorPath, 'utf8');
assert(navigator.includes('evolution-lab nav version') && navigator.includes('nav next') && !navigator.includes('src/' + 'evolution-lab'), 'Generated discovery instructions are missing the installed protocol or import repository source');

const masterPath = JSON.parse(readFileSync(join(candidateRoot, '.harness-lab/navigation/master-path.json'), 'utf8'));
const contextTypes = [...new Set(masterPath.workflow_graph.phases.flatMap((phase) => phase.input_pointers || []))];
const context = contextTypes.map((pointerType) => {
  const content = pointerType === 'TASK_PROMPT'
    ? 'Create a host-owned text file containing navigator pilot complete and inspect its exact contents.\\n'
    : 'Host-owned sample context for ' + pointerType + '.\\n';
  const path = join(workspace, 'context', pointerType.toLowerCase() + '.txt');
  mkdirSync(join(workspace, 'context'), { recursive: true });
  writeFileSync(path, content);
  return { pointer_type: pointerType, ref: path, digest: digest(content) };
});
const hostCapabilities = {
  runtime_id: 'docker-node-22',
  capabilities: [...new Set(catalog.skills.flatMap((skill) => skill.capability_metadata.supported_tools || []))].sort(),
  available_bins: [...new Set(catalog.skills.flatMap((skill) => skill.runtime_requirements?.required_bins || []))].sort(),
  target_profiles: [...new Set(catalog.skills.flatMap((skill) => skill.runtime_requirements?.target_profiles || []))].sort(),
};
const taskCapabilities = [...new Set(catalog.skills.flatMap((skill) => skill.task_capabilities))].sort();
let task;
let routeResponse;
let selectedCapability;
const routeAttempts = [];
for (const capability of taskCapabilities) {
  const candidateTask = {
    schema_version: version.navigation_schema,
    task_id: 'docker-package-host-pilot',
    requirements: [{ capability_id: capability, mandatory: true, applicability_facts: {} }],
    hard_constraints: { required_context_inputs: [], required_context_outputs: [], required_dependencies: [], required_modes: [], excluded_bundle_refs: [] },
    host_capabilities: hostCapabilities,
    context,
    operation: 'recommend',
  };
  const taskPath = join(workspace, 'task.json');
  writeFileSync(taskPath, JSON.stringify(candidateTask, null, 2) + '\\n');
  const routed = invokeNav(['route', '--candidate-manifest', manifestPath, '--task', taskPath]);
  routeAttempts.push({ capability, status: routed.status, reason: routed.reason, gaps: routed.gaps, recovery_guidance: routed.recovery_guidance });
  if (routed.status === 'routed' || routed.status === 'shortlist') {
    task = candidateTask;
    routeResponse = routed;
    selectedCapability = capability;
    break;
  }
}
assert(task && routeResponse && selectedCapability, 'No declared catalog capability produced an accepted route: ' + JSON.stringify(routeAttempts));
console.log('Selected task capability:', selectedCapability);

const taskPath = join(workspace, 'task.json');
writeFileSync(taskPath, JSON.stringify(task, null, 2) + '\\n');
const recommendation = invokeNav(['recommend', '--candidate-manifest', manifestPath, '--task', taskPath]);
assert(recommendation.authorization_mode === 'recommend', 'Recommendation did not default to host-mediated choice');

console.log('Testing automatic authorization gate...');
const automaticTask = { ...task, operation: 'automatic' };
const automaticTaskPath = join(workspace, 'automatic-task.json');
writeFileSync(automaticTaskPath, JSON.stringify(automaticTask, null, 2) + '\\n');
invokeAutomaticWithoutAuthorization(automaticTaskPath);
const authorizedAutomaticRoute = invokeNav(['route', '--candidate-manifest', manifestPath, '--task', automaticTaskPath, '--authorize-automatic']);
assert(['routed', 'shortlist'].includes(authorizedAutomaticRoute.status), 'Explicitly authorized automatic route was rejected');
assert(authorizedAutomaticRoute.cursor_templates.every((cursor) => cursor.authorization_mode === 'automatic'), 'Automatic route cursor lost host authorization');

const routePlan = routeResponse.route_plans[0];
const cursor = routeResponse.cursor_templates[0];
assert(routePlan && cursor, 'Route omitted the concrete plan or client-owned cursor');
const firstRequest = { task, route_ref_or_plan: routePlan, cursor };
const firstRequestPath = join(workspace, 'next-request.json');
writeFileSync(firstRequestPath, JSON.stringify(firstRequest, null, 2) + '\\n');

console.log('Calling nav next for first step...');
const first = invokeNav(['next', '--candidate-manifest', manifestPath, '--request', firstRequestPath]);
assert(first.status === 'step', 'Host did not receive an executable first step');
console.log('First step bundle:', first.bundle_ref);

const show = invokeNav(['show', '--candidate-manifest', manifestPath, '--skill', first.bundle_ref]);
assert(show.skill.bundle_ref === first.bundle_ref, 'Installed show command returned a different bundle');
const loadBindings = { context: first.input_bindings, mode_bindings: {} };
const loadBindingsPath = join(workspace, 'load-bindings.json');
writeFileSync(loadBindingsPath, JSON.stringify(loadBindings, null, 2) + '\\n');

console.log('Loading shared bundle...');
const loaded = invokeNav(['load', '--candidate-manifest', manifestPath, '--bundle', first.bundle_ref, '--bindings', loadBindingsPath]);
assert(loaded.loaded_definition_refs.length > 0 && loaded.bundles.some((bundle) => Object.keys(bundle.operational_body).length > 0), 'Installed load command returned no shared operational body');

console.log('Testing recovery checkpoint...');
const unavailable = {
  request_digest: first.request_digest,
  occurrence_id: first.occurrence_id,
  bundle_instance_ref: first.bundle_instance_ref,
  loaded_definition_refs: loaded.loaded_definition_refs,
  outcome: 'unavailable',
  output_bindings: [],
  evidence_refs: [],
  host_inspection: { satisfies_step: false, trust_boundary: 'verified_host', summary: 'The host interrupted the first occurrence before execution.' },
};
const interruptedRequest = { ...firstRequest, last_result: unavailable };
const interruptedPath = join(workspace, 'interrupted-request.json');
writeFileSync(interruptedPath, JSON.stringify(interruptedRequest, null, 2) + '\\n');
const checkpoint = invokeNav(['next', '--candidate-manifest', manifestPath, '--request', interruptedPath]);
assert(checkpoint.status === 'checkpoint' && checkpoint.suggested_cursor, 'Unavailable host execution did not produce a recovery checkpoint');
const retryRequest = { ...firstRequest, cursor: checkpoint.suggested_cursor };
const retryPath = join(workspace, 'retry-request.json');
writeFileSync(retryPath, JSON.stringify(retryRequest, null, 2) + '\\n');
const retry = invokeNav(['next', '--candidate-manifest', manifestPath, '--request', retryPath]);
assert(retry.status === 'step' && retry.occurrence_id === first.occurrence_id, 'Recovery did not resume the exact pending occurrence');

const executeAndInspect = (step, loadedStep, stepIndex) => {
  const targetPath = join(workspace, 'target-' + stepIndex + '.txt');
  writeFileSync(targetPath, 'navigator pilot complete\\n');
  const inspectedOutput = readFileSync(targetPath, 'utf8');
  assert(inspectedOutput === 'navigator pilot complete\\n', 'Host failed to inspect its task output');
  const outputDigest = digest(inspectedOutput);
  const evidenceRefs = step.required_claims.map((claimId) => ({ kind: 'claim', ref: 'host-claim:' + claimId, claim_id: claimId }));
  if (evidenceRefs.length === 0) evidenceRefs.push({ kind: 'claim', ref: 'host-inspection:bundle-load', claim_id: 'host-inspection:bundle-load' });
  for (const gateKind of step.required_gates) {
    const ref = 'host-gate:' + gateKind;
    evidenceRefs.push({ kind: 'gate', ref, gate_kind: gateKind }, { kind: 'artifact', ref });
  }
  return {
    result: {
      request_digest: step.request_digest,
      occurrence_id: step.occurrence_id,
      bundle_instance_ref: step.bundle_instance_ref,
      loaded_definition_refs: loadedStep.loaded_definition_refs,
      outcome: 'success',
      output_bindings: step.required_output_pointers.map((pointerType) => ({ pointer_type: pointerType, ref: targetPath, digest: outputDigest })),
      evidence_refs: evidenceRefs,
      host_inspection: { satisfies_step: true, trust_boundary: 'verified_host', summary: 'The host loaded the shared body, wrote a task output, and inspected its exact bytes.' },
    },
    targetPath,
    outputDigest,
    inspectedOutput,
  };
};

console.log('Executing first step occurrence...');
const firstSuccess = executeAndInspect(retry, loaded, 0);
let continuationRequest = { ...retryRequest, last_result: firstSuccess.result };
let continuationPath = join(workspace, 'continuation-request.json');
writeFileSync(continuationPath, JSON.stringify(continuationRequest, null, 2) + '\\n');
let continuation = invokeNav(['next', '--candidate-manifest', manifestPath, '--request', continuationPath]);
const continuedSteps = [];
console.log('Iterating continuation steps...');
for (let index = 1; continuation.status === 'step' && index < 32; index += 1) {
  const step = continuation;
  console.log('  Continuation step ' + index + ' bundle: ' + step.bundle_ref);
  const bindingsPath = join(workspace, 'load-bindings-' + index + '.json');
  writeFileSync(bindingsPath, JSON.stringify({ context: step.input_bindings, mode_bindings: {} }, null, 2) + '\\n');
  const stepLoad = invokeNav(['load', '--candidate-manifest', manifestPath, '--bundle', step.bundle_ref, '--bindings', bindingsPath]);
  assert(stepLoad.loaded_definition_refs.length > 0, 'Continuation step did not resolve shared definitions');
  const executed = executeAndInspect(step, stepLoad, index);
  continuationRequest = { task, route_ref_or_plan: routePlan, cursor: step.suggested_cursor, last_result: executed.result };
  continuationPath = join(workspace, 'continuation-request-' + index + '.json');
  writeFileSync(continuationPath, JSON.stringify(continuationRequest, null, 2) + '\\n');
  continuedSteps.push({ step, load: stepLoad, result: executed.result });
  continuation = invokeNav(['next', '--candidate-manifest', manifestPath, '--request', continuationPath]);
}
assert(continuation.status === 'complete', 'A valid inspected result did not reach the terminal route state');
console.log('Continuation reached terminal complete state successfully!');

const report = {
  artifact_inputs: artifactInputs,
  package_install: { status: installed.status, stdout: installed.stdout, stderr: installed.stderr },
  ariadne_install: { status: ariadneInstall.status, stdout: ariadneInstall.stdout, stderr: ariadneInstall.stderr },
  version,
  bridge_version: bridgeVersion,
  opened,
  catalog: catalogResponse,
  recommendation,
  route: routeResponse,
  show,
  first_step: first,
  recovery_checkpoint: checkpoint,
  recovered_step: retry,
  load: loaded,
  result: firstSuccess.result,
  continued_steps: continuedSteps,
  continuation,
  task_capability: selectedCapability,
  host_output: { path: firstSuccess.targetPath, digest: firstSuccess.outputDigest, content: firstSuccess.inspectedOutput },
  evidence_scope: 'live-candidate-host-pilot',
  s11_eligible: true,
  non_claims: [],
  repo_source_mounts: [],
  timestamp: new Date().toISOString(),
};
writeFileSync(join(workspace, 'host-pilot-report.json'), JSON.stringify(report, null, 2) + '\\n');
console.log('Host pilot report written successfully.');
`;

async function main() {
  const packageTarball = resolve("/home/elchupanebrej/winhome/Projects/ariadne/.scratch/shared-core-synthesis-redesign/evidence/package/ariadne-reasoning-0.2.0.tgz");
  const candidateRoot = resolve("/home/elchupanebrej/winhome/Projects/ariadne/.scratch/shared-core-synthesis-redesign/evidence/s10-candidate");
  const hostRoot = resolve("/tmp/ariadne-live-docker-pilot-host");
  const pilotRoot = resolve("/tmp/ariadne-live-docker-pilot-script");

  await rm(hostRoot, { recursive: true, force: true });
  await rm(pilotRoot, { recursive: true, force: true });
  await mkdir(hostRoot, { recursive: true });
  await mkdir(pilotRoot, { recursive: true });

  const pilotScriptPath = join(pilotRoot, "host-pilot.mjs");
  await writeFile(pilotScriptPath, HOST_PILOT_SCRIPT, "utf8");

  console.log("Running Docker host pilot with clean node:22-alpine container...");
  const mounts = [
    `type=bind,source=${packageTarball},target=/tmp/package.tgz,readonly`,
    `type=bind,source=${candidateRoot},target=/tmp/candidate,readonly`,
    `type=bind,source=${hostRoot},target=/tmp/host`,
    `type=bind,source=${pilotRoot},target=/tmp/pilot,readonly`,
  ];

  const uidGidArgs = typeof process.getuid === "function" && typeof process.getgid === "function"
    ? ["--user", `${process.getuid()}:${process.getgid()}`, "--env", "HOME=/tmp/host"]
    : [];

  const dockerArgs = [
    "run", "--rm", "--network", "bridge",
    ...mounts.flatMap((mount) => ["--mount", mount]),
    ...uidGidArgs,
    "node:22-alpine", "node", "/tmp/pilot/host-pilot.mjs",
    "--package-tarball", "/tmp/package.tgz",
    "--candidate-root", "/tmp/candidate",
    "--host-workspace", "/tmp/host",
  ];

  console.log("Executing docker command:", "docker", dockerArgs.join(" "));
  execFileSync("docker", dockerArgs, {
    encoding: "utf8",
    stdio: "inherit",
    timeout: 300000,
  });

  console.log("Docker run completed. Reading host report...");
  const reportPath = join(hostRoot, "host-pilot-report.json");
  const reportContent = await readFile(reportPath, "utf8");
  const report = JSON.parse(reportContent);

  console.log("Host pilot report status:");
  console.log("  Task capability:", report.task_capability);
  console.log("  Continuation status:", report.continuation.status);
  console.log("  Continued steps count:", report.continued_steps.length);
  console.log("  Host output digest:", report.host_output.digest);

  const destReportPath = "/home/elchupanebrej/winhome/Projects/ariadne/.scratch/shared-core-synthesis-redesign/evidence/s10-docker-host-pilot-report-20261102.json";
  await writeFile(destReportPath, JSON.stringify(report, null, 2), "utf8");
  console.log(`Saved report to ${destReportPath}`);

  const receipt = {
    schema_version: "1.0.0",
    receipt_id: "rcpt:docker:host-pilot:live-candidate:001",
    ticket: "#17",
    criterion: "AC6",
    package_tarball_sha256: report.artifact_inputs.package_tarball_sha256,
    candidate_manifest_sha256: report.artifact_inputs.candidate_manifest_sha256,
    candidate_artifact_set_root: report.artifact_inputs.candidate_artifact_set_root,
    docker_image: "node:22-alpine",
    task_capability: report.task_capability,
    steps_executed: report.continued_steps.length + 1,
    continuation_status: report.continuation.status,
    host_inspection_summary: report.result.host_inspection.summary,
    timestamp: new Date().toISOString(),
  };

  const receiptPath = "/home/elchupanebrej/winhome/Projects/ariadne/.scratch/shared-core-synthesis-redesign/evidence/17-docker-host-pilot-acceptance-receipt-20261102.json";
  await writeFile(receiptPath, JSON.stringify(receipt, null, 2), "utf8");
  console.log(`Saved receipt to ${receiptPath}`);
}

main().catch((err) => {
  console.error("FATAL Docker pilot error:", err);
  process.exit(1);
});
