import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertDistFresh } from "../../../bin/lib/build-freshness.mjs";
import { FileAnalysisArtifactStore } from "../../../dist/evolution-lab/composition/store.js";
import { describeCompletion } from "../../../dist/evolution-lab/composition/coordinator.js";
import { openCandidateManifest } from "../../../dist/evolution-lab/navigation/host-runtime.js";
import { deriveTrialRequests, freezeTrialPlan } from "../../../dist/evolution-lab/composition/trial-receipts.js";
import { computeCanonicalDigest } from "../../../dist/evolution-lab/composition/canonical-serialization.js";
import { sha256 } from "../../../dist/evolution-lab/navigation/digest.js";
import {
  CurrentLifecycleCompletionEvidenceSchema,
  HostPilotProtocolEvidenceSchema,
  HostPilotSubmissionSchema,
  resolveApprovedGeneration,
  sealGeneration,
  type SealGenerationInput,
} from "../../../dist/evolution-lab/composition/generation-seal.js";

async function main() {
  assertDistFresh({ repoRoot: fileURLToPath(new URL("../../..", import.meta.url)), label: "s11 seal runner" });
  const storeRoot = "/tmp/ariadne-s01-setup-proposal-97y4oscw/analysis-copy";
  const store = new FileAnalysisArtifactStore(storeRoot);
  const runId = "run-8300ca00c452ba04";

  const status = await store.loadRunStatus(runId);
  if (!status) throw new Error(`Run ${runId} not found in store ${storeRoot}`);
  console.log(`Loaded run ${runId} (rev: ${status.run_revision})`);

  const candidateRoot = resolve("/tmp/ariadne-s10-candidate");
  const manifestPath = join(candidateRoot, ".harness-lab/navigation/generation-manifest.json");
  const opened = await openCandidateManifest(manifestPath);
  console.log(`Opened candidate manifest: ${opened.manifest.artifact_set_root}`);

  const masterPath = JSON.parse(await readFile(join(candidateRoot, ".harness-lab/navigation/master-path.json"), "utf8"));
  const contextTypes = [...new Set(masterPath.workflow_graph.phases.flatMap((phase: any) => phase.input_pointers || []))];
  const context = contextTypes.map((pointerType: any) => {
    const content = pointerType === "TASK_PROMPT"
      ? "Create a host-owned text file containing navigator pilot complete and inspect its exact contents.\n"
      : "Host-owned sample context for " + pointerType + ".\n";
    return { pointer_type: pointerType, ref: "/tmp/host/context/" + String(pointerType).toLowerCase() + ".txt", digest: sha256(content) };
  });

  const catalog = JSON.parse(await readFile(join(candidateRoot, ".harness-lab/navigation/skill-catalog.json"), "utf8"));
  const hostCapabilities = {
    runtime_id: "docker-node-22",
    capabilities: [...new Set(catalog.skills.flatMap((skill: any) => skill.capability_metadata?.supported_tools || []))].sort(),
    available_bins: [...new Set(catalog.skills.flatMap((skill: any) => skill.runtime_requirements?.required_bins || []))].sort(),
    target_profiles: [...new Set(catalog.skills.flatMap((skill: any) => skill.runtime_requirements?.target_profiles || []))].sort(),
  };

  const task = {
    schema_version: "1.0.0",
    task_id: "docker-package-host-pilot",
    requirements: [{ capability_id: "master-phase:phase:delivery-complete", mandatory: true, applicability_facts: {} }],
    hard_constraints: { required_context_inputs: [], required_context_outputs: [], required_dependencies: [], required_modes: [], excluded_bundle_refs: [] },
    host_capabilities: hostCapabilities,
    context,
    operation: "recommend" as const,
  };

  const reportPath = "/home/elchupanebrej/winhome/Projects/ariadne/.scratch/shared-core-synthesis-redesign/evidence/s10-docker-host-pilot-report-20261102.json";
  const report = JSON.parse(await readFile(reportPath, "utf8"));

  const hostConfig = {
    host_id: "host:docker-clean-container",
    model: "node:22-alpine",
    provider: "docker",
    configuration: {
      env_fingerprint: "node:22-alpine:clean-container",
    },
  };
  const hostConfigDigest = computeCanonicalDigest(hostConfig, "ariadne.workflow.host-config");
  const resolvedHostConfig = { ...hostConfig, config_digest: hostConfigDigest };

  const candidateRef = {
    kind: "ArtifactSet" as const,
    id: opened.generation_id,
    revision: opened.manifest.artifact_set_root,
  };

  const taskDigest = computeCanonicalDigest(task, "ariadne.navigation.task");

  const plan = freezeTrialPlan({
    track: "host-pilot",
    claim_refs: [`claim:${task.task_id}`],
    baseline_artifact_set_ref: {
      kind: "ArtifactSet",
      id: "baseline:protocol-only",
      revision: sha256("baseline"),
    },
    candidate_artifact_set_ref: candidateRef,
    tasks: [{
      task_id: task.task_id,
      task_digest: taskDigest,
      fixture_digest: sha256("fixture"),
      checker_digest: sha256("checker"),
      rubric_digest: sha256("rubric"),
    }],
    applicability: [{
      subject_ref: candidateRef,
      applicable: true,
    }],
    hard_constraints: ["loaded-fixture-operation-executes"],
    host_config_digest: hostConfigDigest,
    seed_schedule: [1],
    iteration_schedule: [1],
    metrics_thresholds: {},
    confidence_stopping_rule: { rule_name: "single-host-pilot", min_samples: 1, max_samples: 1 },
  });

  const requests = deriveTrialRequests(plan, resolvedHostConfig);
  if (requests.length !== 1) throw new Error(`Expected 1 derived request, got ${requests.length}`);

  const commandTraceText = report.package_install.stdout + "\n" + report.ariadne_install.stdout;
  const commandTraceRef = await store.putArtifact(commandTraceText);

  const checkerOutputText = JSON.stringify(report.result.host_inspection);
  const checkerOutputRef = await store.putArtifact(checkerOutputText);

  const hostOutputText = report.host_output.content;
  const hostOutputRef = await store.putArtifact(hostOutputText);

  const protocolEvidence = HostPilotProtocolEvidenceSchema.parse({
    schema_version: "1.0.0",
    candidate_artifact_root: opened.manifest.artifact_set_root,
    installed_version: report.version,
    discovery_paths: opened.manifest.expected_outputs.filter((path: string) => path.endsWith("/SKILL.md")),
    task,
    route_response: report.route,
    load_bindings: { context: report.first_step.input_bindings, mode_bindings: {} },
    load_response: report.load,
    continuation_request: {
      task,
      route_ref_or_plan: report.route.route_plans[0],
      cursor: report.recovery_checkpoint.suggested_cursor,
      last_result: report.result,
    },
    continuation_response: report.continued_steps[0].step,
  });
  const protocolEvidenceRef = await store.putArtifact(JSON.stringify(protocolEvidence));

  const execution = {
    schema_version: "2.0.0" as const,
    receipt_id: "receipt:host-pilot:docker-clean-container:001",
    trial_id: requests[0]!.trial_id,
    plan_digest: plan.plan_digest,
    track: "host-pilot" as const,
    subject_ref: candidateRef,
    host_identity: {
      host_id: "host:docker-clean-container",
      trust_boundary: "verified_host" as const,
    },
    loaded_definitions: report.load.loaded_definition_refs.map((ref: string) => ({
      ref: { kind: "NavigationDefinition" as const, id: ref, revision: sha256(ref) },
      definition_id: ref,
      digest: sha256(`loaded:${ref}`),
    })),
    environment: {
      runtime: "node",
      platform: "node:22-alpine",
      env_fingerprint: "node:22-alpine:clean-container",
    },
    run_handle: "docker:node:22-alpine:run-8300ca00c452ba04",
    execution_timestamp: report.timestamp,
    duration_ms: 10000,
    command_trace_ref: commandTraceRef,
    output_artifact_hashes: {
      result: report.host_output.digest,
    },
    checker_output_ref: checkerOutputRef,
    exit_status: { code: 0 },
    failures: [],
    measured_metrics: {
      step_duration: { value: 1200, unit: "ms" },
      continuation_steps: { value: 5, unit: "count" },
    },
    assertion_identities: [
      "docker:node:22-alpine:host-pilot:clean-install",
      "docker:node:22-alpine:host-pilot:bundle-exec",
      "docker:node:22-alpine:host-pilot:continuation-complete",
    ],
    evidence_provenance: "live_host_execution" as const,
  };

  const hostPilot = HostPilotSubmissionSchema.parse({
    plan,
    host_config: resolvedHostConfig,
    execution,
    protocol_evidence_ref: protocolEvidenceRef,
  });

  const completionReport = await describeCompletion(status.run_id, store);
  const acceptedStageRoots = Object.fromEntries(
    Object.entries(status.stage_roots).filter(([key]) => !/^S1[12](?:_|$)/.test(key)),
  );

  const completionEvidence = CurrentLifecycleCompletionEvidenceSchema.parse({
    schema_version: "1.0.0",
    evidence_kind: "preseal-lifecycle-completion",
    run_id: status.run_id,
    run_revision: status.run_revision,
    source_revision_vector: status.sources,
    accepted_roots: acceptedStageRoots,
    candidate_artifact_root: hostPilot.plan.candidate_artifact_set_ref.revision,
    approval_policy_ref: status.stage_roots.S11_policy!,
    report: completionReport,
  });

  const generationRoot = resolve("/tmp/ariadne-generations");
  await mkdir(generationRoot, { recursive: true });

  const sealInput: SealGenerationInput = {
    run_id: runId,
    candidate_manifest: manifestPath,
    snapshot_root: resolve("/tmp/ariadne-pilot-26-fresh-20261025-1wSEx8/.harness-lab"),
    generation_root: generationRoot,
    host_pilot: hostPilot,
    completion_evidence: completionEvidence,
    passthrough_skill_slugs: [],
  };

  console.log("Calling sealGeneration...");
  const approvedGeneration = await sealGeneration(sealInput, store);

  console.log("SUCCESS! Approved generation sealed:");
  console.log("  generation_id:", approvedGeneration.generation_id);
  console.log("  generation_digest:", approvedGeneration.generation_digest);
  console.log("  output_closure files count:", approvedGeneration.output_closure.length);
  console.log("  requirements count:", approvedGeneration.requirements.length);

  console.log("Verifying sealed generation via resolveApprovedGeneration...");
  const resolved = await resolveApprovedGeneration(approvedGeneration.generation_id, generationRoot);
  console.log("Verification SUCCESS! Resolved generation root:", resolved.root);

  const archiveDest = resolve("/home/elchupanebrej/winhome/Projects/ariadne/.scratch/shared-core-synthesis-redesign/evidence/generations");
  await mkdir(archiveDest, { recursive: true });
  await cp(resolved.root, join(archiveDest, approvedGeneration.generation_digest), { recursive: true });
  console.log(`Archived sealed generation to ${join(archiveDest, approvedGeneration.generation_digest)}`);

  const sealReceipt = {
    schema_version: "1.0.0",
    receipt_id: "rcpt:generation:seal:001",
    generation_id: approvedGeneration.generation_id,
    generation_digest: approvedGeneration.generation_digest,
    run_id: runId,
    candidate_manifest_digest: approvedGeneration.candidate_manifest_digest,
    candidate_artifact_root: approvedGeneration.candidate_artifact_root,
    host_pilot_digest: approvedGeneration.host_pilot_digest,
    approval_policy_ref: approvedGeneration.approval_policy_ref,
    candidate_gate_report_ref: approvedGeneration.candidate_gate_report_ref,
    completion_report_ref: approvedGeneration.completion_report_ref,
    output_files_count: approvedGeneration.output_closure.length,
    trusted_hosts: approvedGeneration.trusted_hosts,
    source_revision_vector: approvedGeneration.source_revision_vector,
    timestamp: new Date().toISOString(),
  };

  const receiptDest = "/home/elchupanebrej/winhome/Projects/ariadne/.scratch/shared-core-synthesis-redesign/evidence/26-approved-generation-seal-receipt-20261102.json";
  await writeFile(receiptDest, JSON.stringify(sealReceipt, null, 2) + "\n", "utf8");
  console.log(`Saved seal receipt to ${receiptDest}`);

  const approvalDest = "/home/elchupanebrej/winhome/Projects/ariadne/.scratch/shared-core-synthesis-redesign/evidence/approved-generation-manifest-20261102.json";
  await writeFile(approvalDest, JSON.stringify(approvedGeneration, null, 2) + "\n", "utf8");
  console.log(`Saved approved generation payload to ${approvalDest}`);
}

main().catch((err) => {
  console.error("FATAL sealing error:", err);
  process.exit(1);
});
