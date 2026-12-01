import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { chmod, rm } from "node:fs/promises";
import { Writable } from "node:stream";
import { runCli } from "../../../src/cli/index.js";
import {
  compileAcceptedNavigationCandidate,
  continueComposition,
  describeCompletion,
  getCompositionStatus,
  prepareStage,
  publishAcceptedNavigationCandidate,
  startComposition,
  submitStage,
  submitTrialReceipts,
  updateCompositionApprovalPolicy,
} from "../../../src/metis/composition/coordinator.js";
import { FileAnalysisArtifactStore } from "../../../src/metis/composition/store.js";
import { computeCanonicalDigest, canonicalSerialize } from "../../../src/metis/composition/canonical-serialization.js";
import {
  aggregateTrialResults,
  computeHostConfigDigest,
  deriveTrialRequests,
  freezeTrialPlan,
  type ExecutionReceipt,
  type HostConfig,
  type QualitativeReceipt,
  type TrialPlan,
  type TrialPlanInput,
  type TrustPolicy,
} from "../../../src/metis/composition/trial-receipts.js";
import {
  freezeWorkflowTrialPlan,
  WORKFLOW_QUALITY_DIMENSIONS,
  type WorkflowQualityDimensionPolicy,
} from "../../../src/metis/composition/workflow-selection.js";
import {
  compileWorkflowCandidateArtifact,
  createWorkflowProposalValidationContext,
  type SourcePracticeAccounting,
  type WorkflowProposal,
  type WorkflowProposalInput,
} from "../../../src/metis/composition/workflow-proposals.js";
import {
  AcceptedNavigationGenerationManifestSchema,
  AcceptedThreadNavigationInputSchema,
  computePassthroughSkillSlugsDigest,
  type AcceptedThreadNavigationCatalog,
  type BundleNavigationEvidence,
} from "../../../src/metis/navigation/accepted-thread-projection.js";
import {
  candidateLoadResponse,
  candidateNextResponse,
  candidateRouteResponse,
  openCandidateManifest,
  navigationTaskDigest,
} from "../../../src/metis/navigation/host-runtime.js";
import {
  NAVIGATION_CLI_FEATURES,
  NAVIGATION_PROTOCOL_VERSION,
  NAVIGATION_SCHEMA_VERSION,
  BundleLoadBindingsSchema,
  NavigationTaskSchema,
  type NavigationNextDecision,
  type NavigationTask,
  type StepResult,
} from "../../../src/metis/navigation/host-protocol.js";
import { TALOS_GATE_NAMES } from "../../../src/metis/talos/barrier.js";
import { GenerationApprovalPolicySchema } from "../../../src/metis/composition/generation-policy.js";
import {
  CurrentLifecycleCompletionEvidenceSchema,
  type ApprovedGeneration,
  type SealGenerationInput,
} from "../../../src/metis/composition/generation-seal.js";
import type { RunStatus, SourceRegistration } from "../../../src/metis/composition/types.js";
import type { FrameworkSourceConfig } from "../../../src/metis/registry/schema.js";
import { syncFrameworkSnapshot } from "../../../src/metis/ingestion/snapshot-ingestion.js";

const repositoryRoot = resolve(process.cwd());
export const EMPTY_STATE_FIXTURE_DIRECTORY = resolve(repositoryRoot, "tests/fixtures/shared-core-empty-state");
const HOST: HostConfig = {
  host_id: "fixture-host",
  model: "fixture-model",
  provider: "fixture-provider",
  configuration: { env_fingerprint: "fixture-host-v1" },
};
const TRUST_POLICY: TrustPolicy = {
  trusted_hosts: [HOST.host_id],
  allow_surrogate_replay: false,
  allow_untrusted_self_report: false,
  required_evidence_provenance: ["live_host_execution"],
};
const APPROVAL_POLICY = GenerationApprovalPolicySchema.parse({
  schema_version: "1.0.0",
  policy_version: "mandatory-live-evidence-1",
  trusted_hosts: [HOST.host_id],
  required_evidence_provenance: ["live_host_execution"],
  allow_surrogate_replay: false,
  allow_untrusted_self_report: false,
});
const TASK_ID = "task:fixture-routine-engineering";
const FIDELITY_TASK_ID = "task:fixture-source-fidelity";

type FixtureSource = { key: string; framework_id: string; framework_slug: string; aliases: string[] };

function digest(seed: string): string {
  return createHash("sha256").update(seed).digest("hex");
}

function canonical(value: unknown, domain: string, schemaVersion?: string): string {
  return computeCanonicalDigest(value, domain, schemaVersion);
}

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function runGit(repository: string, args: string[], input?: Buffer): string {
  const fixedDate = "2026-10-21T00:00:00.000Z";
  return execFileSync("git", args, {
    cwd: repository,
    encoding: "utf8",
    input,
    env: {
      ...process.env,
      GIT_AUTHOR_DATE: fixedDate,
      GIT_COMMITTER_DATE: fixedDate,
      GIT_AUTHOR_NAME: "Empty-State Fixture",
      GIT_AUTHOR_EMAIL: "fixture@example.test",
      GIT_COMMITTER_NAME: "Empty-State Fixture",
      GIT_COMMITTER_EMAIL: "fixture@example.test",
    },
  });
}

async function writeFixtureTree(repository: string, directory: string): Promise<string> {
  const entries = await readdir(directory, { withFileTypes: true });
  const treeRecords: Array<{ name: string; mode: string; type: "blob" | "tree"; objectId: string }> = [];
  for (const entry of entries) {
    const entryPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      treeRecords.push({ name: entry.name, mode: "040000", type: "tree", objectId: await writeFixtureTree(repository, entryPath) });
      continue;
    }
    const fileBytes = await readFile(entryPath);
    const objectId = runGit(repository, ["hash-object", "-w", "--stdin", "--path", entry.name], fileBytes).trim();
    const executable = entry.name.endsWith(".sh") || ((await stat(entryPath)).mode & 0o111);
    treeRecords.push({ name: entry.name, mode: executable ? "100755" : "100644", type: "blob", objectId });
  }
  treeRecords.sort((left, right) => left.name.localeCompare(right.name));
  const input = Buffer.concat(treeRecords.map((entry) =>
    Buffer.from(`${entry.mode} ${entry.type} ${entry.objectId}\t${entry.name}\0`, "utf8")));
  return runGit(repository, ["mktree", "-z"], input).trim();
}

async function makeWritable(path: string): Promise<void> {
  let entries;
  try {
    entries = await readdir(path, { withFileTypes: true });
  } catch {
    await chmod(path, 0o644).catch(() => undefined);
    return;
  }
  for (const entry of entries) {
    const child = join(path, entry.name);
    if (entry.isDirectory()) await makeWritable(child);
    else await chmod(child, 0o644).catch(() => undefined);
  }
  await chmod(path, 0o755).catch(() => undefined);
}

export async function removeFixtureRoot(path: string): Promise<void> {
  try {
    execFileSync("chmod", ["-R", "u+rwX", path], { stdio: "ignore" });
  } catch {
    // Best-effort permission repair; removal below reports any remaining fault.
  }
  await rm(path, { recursive: true, force: true });
}

export async function createLocalSnapshots(root: string, storageRoot: string): Promise<SourceRegistration[]> {
  const groundTruth = JSON.parse(await readFile(join(EMPTY_STATE_FIXTURE_DIRECTORY, "ground-truth.json"), "utf8")) as { sources: FixtureSource[] };
  const sources: SourceRegistration[] = [];
  for (const source of groundTruth.sources) {
    const repository = join(root, "repositories", source.key);
    await mkdir(dirname(repository), { recursive: true });
    await mkdir(repository, { recursive: true });
    runGit(repository, ["init", "--bare", repository]);
    const treeSha = await writeFixtureTree(repository, join(EMPTY_STATE_FIXTURE_DIRECTORY, source.key));
    const commitSha = runGit(repository, ["commit-tree", treeSha, "-m", `Add ${source.key} empty-state fixture`]).trim();
    runGit(repository, ["update-ref", "refs/heads/main", commitSha]);
    runGit(repository, ["symbolic-ref", "HEAD", "refs/heads/main"]);
    const framework: FrameworkSourceConfig = {
      framework_id: source.framework_id,
      name: `Empty-State ${source.key}`,
      slug: source.framework_slug,
      description: "Synthetic two-source acceptance fixture; not live semantic evidence.",
      repository_url: repository,
      default_ref: "main",
      adapter_type: "agent-skills",
      discovery_patterns: ["skills/**/SKILL.md"],
      exclude_patterns: [".git/**"],
      max_file_size_bytes: 100_000,
      tags: ["test", "synthetic", "shared-core-empty-state"],
      enabled: true,
      reference_role: "primary",
      pinned_commit_sha: commitSha,
    };
    await syncFrameworkSnapshot(framework, { storageRoot });
    sources.push({
      framework_id: source.framework_id,
      framework_slug: source.framework_slug,
      commit_sha: commitSha,
      registered_aliases: source.aliases,
    });
  }
  return sources;
}

function recordedSubmission(
  request: { request_id: string },
  status: RunStatus,
  kind: string,
  verdicts: Record<string, unknown>,
) {
  return {
    request_id: request.request_id,
    run_id: status.run_id,
    run_revision: status.run_revision,
    kind,
    submitter_id: "fixture:approved-generation:protocol-replay",
    verdicts,
    rationale: "Synthetic request-bound protocol replay only; this is not live semantic or host evidence.",
    evidence_refs: ["replay-fixture://shared-core-empty-state/s05-protocol-replay.json"],
    fixture_evidence: {
      label: "Synthetic request-bound protocol replay; not live semantic acceptance or host evidence.",
      evidence_class: "synthetic_fixture_only",
      live_semantic_acceptance: false,
      live_host_evidence: false,
    },
  };
}

function recordedS01Verdicts(workSet: Record<string, any>): Record<string, unknown> {
  const verdicts: Record<string, unknown> = {};
  for (const [skillId, chunkValue] of Object.entries(workSet.evidence_chunks) as [string, Record<string, any>][]) {
    if (!Array.isArray(chunkValue.sections)) continue;
    const atoms: Array<Record<string, unknown>> = [];
    for (const section of chunkValue.sections as Array<Record<string, any>>) {
      const statements = String(section.content)
        .split(/(?<=[.!?])\s+/)
        .map((statement) => statement.replace(/^\s*#{1,6}\s+/, "").trim())
        .filter((statement) => statement.length > 0);
      for (const [partIndex, statement] of statements.entries()) {
        atoms.push({
          ref: `atom:${skillId}:${slugify(section.title)}:${partIndex + 1}`,
          dimension: "Operations",
          normative_statement: statement,
          canonical_body: statement,
          spans: [section.span],
          origin: "source",
          source_witnesses: [skillId],
        });
      }
    }
    verdicts[skillId] = {
      skill_id: skillId,
      atoms,
      obligations: [{
        ref: `ob:${skillId}:fixture-behavior`,
        skill_membership: skillId,
        normative_statement: `Recorded replay obligation: preserve the source behaviors of ${skillId}.`,
        strength: "mandatory",
        spans: (chunkValue.sections as Array<Record<string, any>>).map((section) => section.span),
      }],
      relationships: [],
    };
  }
  for (const [key, chunkValue] of Object.entries(workSet.evidence_chunks) as [string, Record<string, any>][]) {
    if (!key.startsWith("source_unit:")) continue;
    const evidence = chunkValue.data ?? chunkValue;
    verdicts[key] = {
      source_unit_ref: key,
      source_unit_sha256: evidence.sha256,
      atoms: [],
      obligations: [],
      relationships: [],
      rationale: `Pinned ${evidence.kind} payload is conserved byte-for-byte and owns no normative component independent of its source skill.`,
    };
  }
  return verdicts;
}

function fixtureBundle(bundleRef: string, atomRefs: string[], claimLabel: string) {
  return {
    bundle_ref: bundleRef,
    single_responsibility_claim: `Recorded protocol fixture bundle for ${claimLabel}; no live capability is asserted.`,
    entry_operation: "apply_fixture_instruction",
    atom_instance_refs: atomRefs,
    typed_contracts: { inputs: {}, outputs: {} },
    capability_metadata: {
      task_type: `synthetic-fixture-${slugify(bundleRef)}`,
      description: `Protocol-only replay container for ${claimLabel}.`,
    },
    runtime_requirements: { target_profiles: ["portable"], required_bins: [] },
    dependencies: [],
    asset_refs: [],
  };
}

function extractSkillAliases(rawContent: string): string[] {
  const frontmatter = rawContent.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1] ?? "";
  const aliasSection = frontmatter.match(/^aliases:\s*\r?\n((?:[ \t]+-\s*[^\r\n]+\r?\n?)*)/m)?.[1] ?? "";
  return Array.from(aliasSection.matchAll(/^[ \t]+-\s*([^\r\n]+)\s*$/gm), ([, alias]) =>
    alias!.trim().replace(/^['"]|['"]$/g, ""));
}

/** Drives the recorded two-source fixture from empty S00 to accepted S05. */
export async function driveAcceptedS05(root: string, store: FileAnalysisArtifactStore, storageRoot: string): Promise<RunStatus> {
  const sources = await createLocalSnapshots(root, storageRoot);
  const status = await startComposition({
    sources,
    base_generation: "empty",
    task_domain_policy: "synthetic fixture for request protocol replay only",
    out_dir: join(root, "analysis"),
  } as never, store, { storageRoot });
  const s01Set = await prepareStage(status, "S01", store, { storageRoot }) as Record<string, any>;
  await submitStage(status, recordedSubmission(status.next_request!, status, "atomization", recordedS01Verdicts(s01Set)) as never, store);
  const completedS01 = await getCompositionStatus(status.run_id, store);
  const s01IR = await store.getJson<Record<string, any>>(completedS01.stage_roots.S01!);

  const s02Set = await prepareStage(completedS01, "S02", store, { storageRoot }) as Record<string, any>;
  const s02Verdicts: Record<string, unknown> = {};
  for (const atomRef of Object.keys(s01IR!.atoms)) {
    s02Verdicts[atomRef] = {
      atom_ref: atomRef,
      atomicity_judgment: "accepted",
      responsibility_rationale: `Recorded replay treats ${atomRef} as one source-bounded instruction responsibility.`,
      removal_witness: `Removing ${atomRef} removes its recorded fixture instruction.`,
      within_source_independence: { is_independent: true },
    };
  }
  for (const [obligationRef, obligation] of Object.entries(s01IR!.obligations) as [string, any][]) {
    s02Verdicts[obligationRef] = {
      obligation_ref: obligationRef,
      coverage_judgment: "covered",
      covering_atom_refs: s01IR!.skills[obligation.skill_membership].atoms.map((atom: { ref: string }) => atom.ref),
      disposition: "covered_by_atom",
    };
  }
  for (const [unitRef, chunk] of Object.entries(s02Set.evidence_chunks)) {
    if (!unitRef.startsWith("source_unit:")) continue;
    const evidence = chunk as Record<string, any>;
    s02Verdicts[unitRef] = {
      source_unit_ref: unitRef,
      source_unit_sha256: evidence.data?.sha256 ?? evidence.sha256,
      disposition: "non_normative",
      atom_refs: [],
      obligation_refs: [],
      rationale: "Recorded replay conserves this pinned support payload byte-for-byte and assigns it no independent normative meaning.",
    };
  }
  await submitStage(completedS01, recordedSubmission(s02Set.request, completedS01, "basis-audit", s02Verdicts) as never, store);

  const afterS02 = await getCompositionStatus(completedS01.run_id, store);
  const s03Set = await prepareStage(afterS02, "S03", store, { storageRoot }) as Record<string, any>;
  const atomFor = (skillName: string, sectionTitle: string, partIndex: number, sourceKey = "source-a"): string =>
    `atom:skill:empty-state-${sourceKey}:${skillName}:${slugify(sectionTitle)}:${partIndex + 1}`;
  const canonicalPair = (left: string, right: string) => [left, right].sort().join("::");
  const equivalentPairs: Array<[string, string]> = [
    [atomFor("workflow-check", "Inspect the change", 0), atomFor("context-review", "Inspect the change", 0, "source-b")],
    [atomFor("workflow-check", "Validate", 0), atomFor("run-validation", "Validate", 0, "source-b")],
    [atomFor("release-note", "Summary", 0, "source-a"), atomFor("release-note", "Summary", 0, "source-b")],
    [atomFor("safe-edit", "Preserve", 0, "source-a"), atomFor("safe-edit", "Preserve", 0, "source-b")],
  ];
  const conflictPair: [string, string] = [
    atomFor("safe-edit", "Mode", 0, "source-a"),
    atomFor("safe-edit", "Mode", 0, "source-b"),
  ];
  const relationByPair = new Map<string, "IDENTICAL" | "CONFLICT">();
  for (const [left, right] of equivalentPairs) relationByPair.set(canonicalPair(left, right), "IDENTICAL");
  relationByPair.set(canonicalPair(...conflictPair), "CONFLICT");
  const relationVerdicts: Record<string, unknown> = {};
  for (const cellKey of s03Set.request.scope as string[]) {
    const [left, right] = cellKey.slice("cell:".length).split("::");
    const relation = relationByPair.get(canonicalPair(left!, right!)) ?? "INDEPENDENT";
    relationVerdicts[cellKey] = {
      cell_key: cellKey,
      relation,
      rationale: `Recorded request-bound relation replay: ${relation.toLowerCase()} disposition for this exact cell.`,
    };
  }
  const relationResult = await submitStage(afterS02, recordedSubmission(s03Set.request, afterS02, "relations", relationVerdicts) as never, store);
  const afterRelations = await getCompositionStatus(afterS02.run_id, store);
  const coreRequest = relationResult.next_requests.find((request) => request.kind === "shared-core") ?? afterRelations.next_request;
  if (!coreRequest) throw new Error("S03 held no follow-up shared-core request");
  const sharedClasses = Object.fromEntries(equivalentPairs.map(([left, right], index) => {
    const classId = `fixture-shared-${index + 1}`;
    return [classId, {
      domain: "shared-fixture-behavior",
      members: [left, right],
      exemplar_ref: left,
      exemplar_rationale: `Recorded replay selects ${left} as the request-bound shared example.`,
      canonical_definition: {
        normative_statement: `Recorded replay shared behavior ${index + 1}.`,
        canonical_body: `Recorded replay shared body ${index + 1}.`,
      },
      disposition_map: { [left]: "IDENTICAL", [right]: "IDENTICAL" },
    }];
  }));
  await submitStage(afterRelations, recordedSubmission(coreRequest, afterRelations, "shared-core", { classes: sharedClasses }) as never, store);

  const afterS03 = await getCompositionStatus(afterRelations.run_id, store);
  const acceptedCore = await store.getJson<Record<string, any>>(afterS03.stage_roots.S03!);
  const s04Set = await prepareStage(afterS03, "S04", store, { storageRoot }) as Record<string, any>;
  const bundleByAtom = new Map<string, string>();
  const bundleSpecs: Record<string, any> = {};
  for (const [classId, sharedClass] of Object.entries(acceptedCore!.classes) as [string, any][]) {
    const bundleRef = `bundle:${classId}`;
    for (const member of sharedClass.members) bundleByAtom.set(member, bundleRef);
    bundleSpecs[bundleRef] = fixtureBundle(bundleRef, sharedClass.members, "shared fixture behavior");
  }
  const quarantinedAtoms = new Set<string>(acceptedCore!.quarantined_atoms ?? []);
  for (const atom of Object.keys(s01IR!.atoms)) {
    if (bundleByAtom.has(atom)) continue;
    const bundleRef = quarantinedAtoms.has(atom) ? `bundle:quarantine:${slugify(atom)}` : `bundle:source:${slugify(atom)}`;
    bundleByAtom.set(atom, bundleRef);
    bundleSpecs[bundleRef] = fixtureBundle(bundleRef, [atom], quarantinedAtoms.has(atom) ? "quarantined fixture atom" : "source-bounded fixture behavior");
  }
  const sourceRealizations: Record<string, any> = {};
  for (const [skillId, skill] of Object.entries(s01IR!.skills) as [string, any][]) {
    const bundleRefs = [...new Set(skill.atoms.map((atom: { ref: string }) => bundleByAtom.get(atom.ref)))];
    sourceRealizations[skillId] = {
      source_skill_id: skillId,
      ordered_bundle_instances: bundleRefs.map((bundleRef) => ({ bundle_ref: bundleRef })),
      mode_bindings: {},
      delta_refs: [],
      context_mappings: {},
      aliases: extractSkillAliases(s01Set.evidence_chunks[skillId].raw_content),
      target_profile: "portable",
      covered_obligations: skill.obligations.map((obligation: { ref: string }) => obligation.ref),
    };
  }
  await submitStage(afterS03, recordedSubmission(s04Set.request, afterS03, "composition", {
    bundle_specs: bundleSpecs,
    modes: {},
    source_realizations: sourceRealizations,
    practice_dispositions: {
      "source-a:local-ledger": {
        action: "preserve",
        rationale: "Recorded replay keeps this source-only decision-ledger practice scoped to source A.",
      },
    },
    conflict_resolutions: Object.fromEntries(conflictPair.map((atomRef) => [atomRef, {
      conflict_cell_refs: [`cell:${canonicalPair(conflictPair[0], conflictPair[1])}`],
      resolution: "precedence",
      rationale: "Recorded replay resolves this fixture mode conflict by an explicit accepted precedence decision.",
      evidence_refs: ["replay-fixture://shared-core-empty-state/s05-protocol-replay.json"],
      winning_atom_ref: conflictPair[0],
    }])),
    capability_contracts: {},
  }) as never, store);

  const afterS04 = await getCompositionStatus(afterS03.run_id, store);
  const withBundles = await continueComposition(afterS04, store);
  const withRealizations = await continueComposition(withBundles, store);
  return getCompositionStatus(withRealizations.run_id, store);
}

export interface FixtureTask {
  task_id: string;
  task_digest: string;
  fixture_digest: string;
  checker_digest: string;
  rubric_digest: string;
}

function fixtureTask(taskId: string): FixtureTask {
  return {
    task_id: taskId,
    task_digest: digest(`${taskId}:task`),
    fixture_digest: digest(`${taskId}:fixture`),
    checker_digest: digest(`${taskId}:checker`),
    rubric_digest: digest(`${taskId}:rubric`),
  };
}

interface ReceiptArtifacts { trace: string; checker: string }

async function ensureReceiptArtifacts(store: FileAnalysisArtifactStore): Promise<ReceiptArtifacts> {
  return {
    trace: await store.putArtifact("fixture host command trace", "ariadne.log"),
    checker: await store.putArtifact("fixture checker output", "ariadne.log"),
  };
}

function executionReceipt(
  request: ReturnType<typeof deriveTrialRequests>[number],
  tokens: number,
  loadedDefinitions: ExecutionReceipt["loaded_definitions"],
  artifacts: ReceiptArtifacts,
): ExecutionReceipt {
  return {
    schema_version: "2.0.0",
    receipt_id: `exec:${request.trial_id.slice(0, 16)}`,
    trial_id: request.trial_id,
    plan_digest: request.plan_digest,
    track: request.track,
    subject_ref: request.subject_ref,
    host_identity: { host_id: HOST.host_id, trust_boundary: "verified_host" },
    loaded_definitions: loadedDefinitions,
    environment: { runtime: "node-26", platform: "linux", env_fingerprint: "fixture-host-v1" },
    run_handle: `run:${request.trial_id.slice(0, 16)}`,
    execution_timestamp: "2026-01-01T00:00:00.000Z",
    duration_ms: 1000,
    command_trace_ref: artifacts.trace,
    output_artifact_hashes: {},
    checker_output_ref: artifacts.checker,
    exit_status: { code: 0 },
    failures: [],
    measured_metrics: { tokens_used: { value: tokens, unit: "tokens" } },
    assertion_identities: ["assert:fixture-task-completed"],
    evidence_provenance: "live_host_execution",
  };
}

function qualitativeReceipt(
  request: ReturnType<typeof deriveTrialRequests>[number],
  itemKeys: string[],
  artifacts: ReceiptArtifacts,
): QualitativeReceipt {
  return {
    schema_version: "2.0.0",
    receipt_id: `qual:${request.trial_id.slice(0, 16)}`,
    trial_id: request.trial_id,
    plan_digest: request.plan_digest,
    track: request.track,
    subject_ref: request.subject_ref,
    trial_artifact_refs: { "trace.log": artifacts.trace },
    rubric_digest: request.rubric_digest,
    rubric_version: "fixture-rubric-v1",
    judge_identity: { judge_id: "judge:fixture-rubric", model: "fixture-judge", provider: "fixture-provider" },
    rationale: "Recorded fixture rubric judgment for deterministic protocol replay.",
    uncertainty: 0,
    item_verdicts: Object.fromEntries(itemKeys.map((key) => [key, { score: 1, verdict: "pass" as const }])),
  };
}

async function driveAcceptedS06(
  root: string,
  store: FileAnalysisArtifactStore,
  status: RunStatus,
): Promise<{ status: RunStatus; claimRefs: string[]; bundleRefs: string[] }> {
  const realizationSet = (await store.getJson<Record<string, any>>(status.stage_roots.S05_realizations!))!;
  const bundleSet = (await store.getJson<Record<string, any>>(status.stage_roots.S05_bundles!))!;
  const allBundleRefs = Object.keys(bundleSet.bundles).sort();
  const state = await getCompositionStatus(status.run_id, store);
  const sourceIR = (await store.getJson<Record<string, any>>(state.stage_roots.S01!))!;
  const core = (await store.getJson<Record<string, any>>(state.stage_roots.S03!))!;
  const quarantinedAtoms = new Set<string>(core.quarantined_atoms ?? []);
  const bundleRefs = allBundleRefs.filter((ref) =>
    !Object.keys(bundleSet.bundles[ref].canonical_bodies ?? {}).some((atomRef) => quarantinedAtoms.has(atomRef)));
  const composition = (await store.getJson<Record<string, any>>(state.stage_roots.S04!))!;
  const quarantined = new Set<string>(core.quarantined_atoms ?? []);
  const practiceKeys = [...new Set([
    ...Object.keys(sourceIR.atoms),
    ...Object.keys(sourceIR.obligations),
    ...Object.keys(core.atom_dispositions),
    ...Object.keys(composition.plan.practice_dispositions ?? {}),
  ])].sort();
  const claimRefs = practiceKeys.filter((key) => !quarantined.has(key));
  const baselineSource = status.sources[0]!;
  const candidates = {
    kind: "ArtifactSet",
    id: realizationSet.artifact_set_ref,
    revision: state.stage_roots.S05_realizations!,
  };
  const plan = freezeTrialPlan({
    track: "source-fidelity",
    claim_refs: claimRefs,
    baseline_artifact_set_ref: {
      kind: "OriginalFrameworkArchiveBaseline",
      id: baselineSource.framework_id,
      revision: baselineSource.archive_digest,
    },
    candidate_artifact_set_ref: candidates,
    tasks: [fixtureTask(FIDELITY_TASK_ID)],
    applicability: [
      { subject_ref: candidates, applicable: true },
      { subject_ref: { kind: "OriginalFrameworkArchiveBaseline", id: baselineSource.framework_id, revision: baselineSource.archive_digest }, applicable: true },
    ],
    hard_constraints: [...TALOS_GATE_NAMES],
    host_config_digest: computeHostConfigDigest(HOST),
    seed_schedule: [1, 2],
    iteration_schedule: [1],
    metrics_thresholds: { tokens_used: { max: 100000, unit: "tokens" } },
    confidence_stopping_rule: { rule_name: "fixture", min_samples: 2, max_samples: 2, target_precision: 0.0001 },
  });
  const artifacts = await ensureReceiptArtifacts(store);
  const loadedDefinitions = bundleRefs.map((bundleRef) => ({
    ref: { kind: "ArtifactSet", id: bundleSet.artifact_set_ref, revision: state.stage_roots.S05_bundles! },
    definition_id: bundleRef,
    digest: bundleSet.bundles[bundleRef].content_hash,
  }));
  const requests = deriveTrialRequests(plan, HOST);
  const executions = requests.map((request) => executionReceipt(
    request,
    request.subject_ref.id === candidates.id ? 900 : 1200,
    loadedDefinitions,
    artifacts,
  ));
  const qualitative = requests.map((request) => qualitativeReceipt(
    request,
    [...TALOS_GATE_NAMES, ...claimRefs],
    artifacts,
  ));
  const comparison = aggregateTrialResults(plan, executions, qualitative);
  const evidence = bundleRefs.map((bundleRef) => buildBundleEvidence({
    sourceStage: "S06",
    planDigest: plan.plan_digest,
    candidateRef: candidates,
    artifactSetRef: bundleSet.artifact_set_ref,
    bundleRoot: state.stage_roots.S05_bundles!,
    bundleRef,
    contentHash: bundleSet.bundles[bundleRef].content_hash,
    claimIds: claimRefs,
    cells: comparison.cell_results,
    stageFilter: "S06",
  }));
  const result = await submitTrialReceipts(status.run_id, plan, executions, store, {
    expected_run_revision: state.run_revision,
    qualitative,
    trustPolicy: TRUST_POLICY,
    bundleNavigationEvidence: evidence,
  });
  if (!result.stageRoot) throw new Error(`S06 receipts were rejected: ${JSON.stringify(result.validationResults).slice(0, 400)}`);
  return { status: await getCompositionStatus(status.run_id, store), claimRefs, bundleRefs };
}

interface BundleEvidenceOptions {
  sourceStage: "S06" | "S08";
  planDigest: string;
  candidateRef: { kind: string; id: string; revision: string };
  artifactSetRef: string;
  bundleRoot: string;
  bundleRef: string;
  contentHash: string;
  claimIds: string[];
  cells: ReadonlyArray<Record<string, any>>;
  stageFilter: "S06" | "S08";
}

function buildBundleEvidence(options: BundleEvidenceOptions): BundleNavigationEvidence {
  const candidateCells = options.cells.filter((cell) => cell.subject_id === options.candidateRef.id && cell.execution_receipt && cell.qualitative_receipt);
  if (candidateCells.length === 0) throw new Error("Bundle evidence requires accepted candidate cells");
  const cell = candidateCells[0]!;
  const subject = {
    artifact_set_ref: options.artifactSetRef,
    bundle_ref: options.bundleRef,
    content_hash: options.contentHash,
  };
  const gatePayloads = TALOS_GATE_NAMES.map((gateName) => ({
    trial_id: cell.trial_id as string,
    execution_receipt_id: (cell.execution_receipt as ExecutionReceipt).receipt_id,
    qualitative_receipt_id: (cell.qualitative_receipt as QualitativeReceipt).receipt_id,
    item_key: gateName,
    gate_name: gateName,
    status: "passed" as const,
    evidence_refs: [
      `execution:${(cell.execution_receipt as ExecutionReceipt).receipt_id}`,
      `qualitative:${(cell.qualitative_receipt as QualitativeReceipt).receipt_id}#${gateName}`,
    ],
    subject,
  }));
  const claimPayloads = options.claimIds.map((claimId) => ({
    trial_id: cell.trial_id as string,
    execution_receipt_id: (cell.execution_receipt as ExecutionReceipt).receipt_id,
    qualitative_receipt_id: (cell.qualitative_receipt as QualitativeReceipt).receipt_id,
    item_key: claimId,
    claim_id: claimId,
    rung: 4,
    evidence_refs: [
      `execution:${(cell.execution_receipt as ExecutionReceipt).receipt_id}`,
      `qualitative:${(cell.qualitative_receipt as QualitativeReceipt).receipt_id}#${claimId}`,
    ],
    subject,
  }));
  const gateRefs = gatePayloads.map((payload) => canonical(payload, "ariadne.navigation.bundle-gate-receipt"));
  const claimRefs = claimPayloads.map((payload) => canonical(payload, "ariadne.navigation.bundle-claim-receipt"));
  const evidenceRefs = [...new Set([
    ...gatePayloads.flatMap((payload) => payload.evidence_refs),
    ...claimPayloads.flatMap((payload) => payload.evidence_refs),
  ])].sort();
  const evidenceRoot = canonical({
    plan_digest: options.planDigest,
    candidate_ref: options.candidateRef,
    bundle_ref: options.bundleRef,
    artifact_set_ref: options.artifactSetRef,
    content_hash: options.contentHash,
    receipt_refs: [...gateRefs, ...claimRefs].sort(),
    evidence_refs: evidenceRefs,
  }, "ariadne.navigation.bundle-evidence");
  return {
    source_stage: options.sourceStage,
    plan_digest: options.planDigest,
    candidate_ref: options.candidateRef,
    bundle_ref: options.bundleRef,
    artifact_set_ref: options.artifactSetRef,
    content_hash: options.contentHash,
    evidence_refs: evidenceRefs,
    evidence_root: evidenceRoot,
    gate_receipts: gatePayloads.map((payload, index) => ({ ...payload, receipt_ref: gateRefs[index]!, evidence_root: evidenceRoot })),
    claim_evidence: claimPayloads.map((payload, index) => ({ ...payload, receipt_ref: claimRefs[index]!, evidence_root: evidenceRoot })),
  };
}

interface PracticePlan {
  accounting: Record<string, SourcePracticeAccounting>;
  claimRefs: string[];
}

function practicePlan(
  sourceIR: Record<string, any>,
  core: Record<string, any>,
  composition: Record<string, any>,
  frameworks: string[],
): PracticePlan {
  const quarantined = new Set<string>(core.quarantined_atoms ?? []);
  const keys = [...new Set([
    ...Object.keys(sourceIR.atoms),
    ...Object.keys(sourceIR.obligations),
    ...Object.keys(core.atom_dispositions),
    ...Object.keys(composition.plan.practice_dispositions ?? {}),
  ])].sort();
  const ownerOf = (key: string): string => frameworks.find((frameworkId) =>
    key.includes(frameworkId) || key.includes(frameworkId.replace("fmk:", ""))) ?? frameworks[0]!;
  const accounting = Object.fromEntries(keys.map((key) => {
    const excluded = quarantined.has(key);
    return [key, {
      source_practice_id: key,
      source_framework: ownerOf(key),
      disposition: excluded ? "excluded" as const : "retained" as const,
      rationale: excluded
        ? "Recorded replay excludes this conflicting fixture practice from the canonical route."
        : "Recorded replay retains this source practice as an accounted fixture contribution.",
      source_contribution_refs: [key],
    }];
  }));
  return { accounting, claimRefs: keys.filter((key) => !quarantined.has(key)) };
}

function proposalInput(
  candidateId: string,
  bundleRef: string,
  practice: PracticePlan,
  variant: "three-phase" | "verify",
  inputRoots: Record<string, string>,
): WorkflowProposalInput {
  const phases = [
    {
      phase_id: "plan",
      name: "Plan",
      description: "Plan the accepted fixture task",
      active_bundle_ref: bundleRef,
      evidentiary_rung: 1,
      input_pointers: ["TASK_PROMPT" as const],
      output_pointers: ["PLAN_POINTER" as const],
      claim_refs: practice.claimRefs,
    },
    {
      phase_id: "build",
      name: "Build",
      description: "Build the planned fixture change",
      active_bundle_ref: bundleRef,
      evidentiary_rung: 1,
      input_pointers: ["PLAN_POINTER" as const],
      output_pointers: ["DIFF_RANGE" as const],
    },
    ...(variant === "verify" ? [{
      phase_id: "verify",
      name: "Verify",
      description: "Verify the built fixture change",
      active_bundle_ref: bundleRef,
      evidentiary_rung: 1,
      input_pointers: ["DIFF_RANGE" as const],
      output_pointers: ["DIFF_RANGE" as const],
    }] : []),
    {
      phase_id: "review",
      name: "Review",
      description: "Review against the mandatory gate",
      active_bundle_ref: bundleRef,
      evidentiary_rung: 1,
      input_pointers: ["DIFF_RANGE" as const],
      output_pointers: [],
      gate: { kind: "review" as const, mandatory: true },
    },
  ];
  const transition = (from: string, to: string) => ({
    from_phase: from,
    target_phase: to,
    condition: "ON_SUCCESS" as const,
    required_output_pointers: (from === "plan" ? ["PLAN_POINTER"] : ["DIFF_RANGE"]) as Array<"PLAN_POINTER" | "DIFF_RANGE">,
  });
  return {
    candidate_id: candidateId,
    name: `Fixture candidate ${candidateId}`,
    description: "Synthetic whole-workflow candidate over the recorded fixture bundles.",
    entry_phase_id: "plan",
    terminal_phase_ids: ["review"],
    phases,
    transitions: variant === "verify"
      ? [transition("plan", "build"), transition("build", "verify"), transition("verify", "review")]
      : [transition("plan", "build"), transition("build", "review")],
    bypasses: [],
    recovery_loops: [],
    practice_accounting: practice.accounting,
    edit_plan: {
      added_phases: variant === "verify" ? ["verify"] : [],
      split_phases: [],
      combined_phases: [],
      removed_phases: [],
      reordered_phases: [],
    },
    input_roots: inputRoots,
  } as WorkflowProposalInput;
}

async function driveAcceptedS07(
  store: FileAnalysisArtifactStore,
  status: RunStatus,
): Promise<{ status: RunStatus; candidates: any[]; practice: PracticePlan }> {
  const workSet = await prepareStage(status, "S07", store) as Record<string, any>;
  const evidenceRefs = Object.values(workSet.evidence_chunks.input_roots as Record<string, string>);
  const sourceIR = (await store.getJson<Record<string, any>>(status.stage_roots.S01!))!;
  const core = (await store.getJson<Record<string, any>>(status.stage_roots.S03!))!;
  const composition = (await store.getJson<Record<string, any>>(status.stage_roots.S04!))!;
  const frameworks = status.sources.map((source) => source.framework_id).sort();
  const practice = practicePlan(sourceIR as any, core as any, composition as any, frameworks);
  const quarantined = new Set<string>(core.quarantined_atoms ?? []);
  const firstBundle = Object.keys(composition.plan.bundle_specs).sort().find((ref) =>
    !(composition.plan.bundle_specs[ref].atom_instance_refs ?? []).some((atomRef: string) => quarantined.has(atomRef)))!;
  const inputRoots = Object.fromEntries(Object.entries(workSet.evidence_chunks.input_roots as Record<string, string>));
  const inputs = [
    proposalInput("fixture-candidate-a", firstBundle, practice, "three-phase", inputRoots),
    proposalInput("fixture-candidate-b", firstBundle, practice, "verify", inputRoots),
  ];
  const current = await getCompositionStatus(status.run_id, store);
  await submitStage(current, {
    request_id: workSet.request.request_id,
    run_id: current.run_id,
    run_revision: current.run_revision,
    kind: "workflow-proposals",
    submitter_id: "fixture:approved-generation:workflow",
    verdicts: { candidates: inputs },
    rationale: "Two materially different recorded fixture graphs over accepted capabilities.",
    evidence_refs: evidenceRefs,
  }, store);
  const after = await getCompositionStatus(status.run_id, store);
  const candidateSet = (await store.getJson<{ candidates: any[] }>(after.stage_roots.S07!))!;
  return { status: after, candidates: candidateSet.candidates, practice };
}

const WORKFLOW_DIMENSIONS: WorkflowQualityDimensionPolicy[] = [
  { dimension_id: "compatibility", source: "qualitative", key: "compatibility", direction: "higher_is_better", non_compensatory: false },
  { dimension_id: "instruction_gate_compliance", source: "qualitative", key: "instruction_gate_compliance", direction: "higher_is_better", non_compensatory: true },
  { dimension_id: "resource_use", source: "metric", key: "tokens_used", unit: "tokens", direction: "lower_is_better", non_compensatory: false },
  { dimension_id: "task_adequacy", source: "qualitative", key: "task_adequacy", direction: "higher_is_better", non_compensatory: false },
  { dimension_id: "task_correctness", source: "metric", key: "task_correctness", unit: "score", direction: "higher_is_better", non_compensatory: true },
  { dimension_id: "transition_burden", source: "metric", key: "transition_burden", unit: "steps", direction: "lower_is_better", non_compensatory: false },
];

async function driveAcceptedS08(
  store: FileAnalysisArtifactStore,
  status: RunStatus,
): Promise<RunStatus> {
  const planSet = await prepareStage(status, "S08", store) as Record<string, any>;
  const candidateSet = (await store.getJson<{ candidates: any[] }>(status.stage_roots.S07!))!;
  const artifacts = await ensureReceiptArtifacts(store);
  const baselines = status.sources.map((source) => ({
    framework_id: source.framework_id,
    ref: { kind: "OriginalFrameworkArchiveBaseline", id: source.framework_id, revision: source.archive_digest },
  }));
  const planInputs: Array<Record<string, unknown>> = [];
  const executionReceipts: ExecutionReceipt[] = [];
  const qualitativeReceipts: QualitativeReceipt[] = [];
  const comparisons = new Map<string, ReturnType<typeof aggregateTrialResults>>();
  for (const candidate of candidateSet.candidates) {
    for (const baseline of baselines) {
      const plan = freezeWorkflowTrialPlan({
        track: "universal-quality",
        claim_refs: ["clm:universal:fixture"],
        baseline_artifact_set_ref: baseline.ref,
        candidate_artifact_set_ref: candidate.artifact_ref,
        tasks: [fixtureTask(TASK_ID)],
        applicability: [
          { subject_ref: candidate.artifact_ref, applicable: true },
          { subject_ref: baseline.ref, applicable: true },
        ],
        hard_constraints: ["no_fatal_violations"],
        host_config_digest: computeHostConfigDigest(HOST),
        seed_schedule: [1, 2],
        iteration_schedule: [1],
        metrics_thresholds: {
          task_correctness: { max: 1, unit: "score" },
          tokens_used: { max: 100000, unit: "tokens" },
          transition_burden: { max: 100, unit: "steps" },
        },
        confidence_stopping_rule: { rule_name: "fixture", min_samples: 2, max_samples: 2, target_precision: 0.0001 },
        host_config: HOST,
        quality_dimensions: WORKFLOW_DIMENSIONS,
      });
      planInputs.push(plan as unknown as Record<string, unknown>);
      const requests = deriveTrialRequests(plan, HOST);
      const planExecutions: ExecutionReceipt[] = [];
      const planQualitative: QualitativeReceipt[] = [];
      for (const request of requests) {
        const isCandidate = request.subject_ref.id === candidate.candidate_id;
        const scores = isCandidate
          ? candidate.candidate_id === "fixture-candidate-a"
            ? { correctness: 0.9, adequacy: 0.9, compliance: 0.9, compatibility: 0.9, tokens: 900, steps: 6 }
            : { correctness: 0.8, adequacy: 0.8, compliance: 0.8, compatibility: 0.8, tokens: 1500, steps: 7 }
          : { correctness: 0.6, adequacy: 0.6, compliance: 0.6, compatibility: 0.6, tokens: 1200, steps: 9 };
        const execution = executionReceipt(request, scores.tokens, [
          { ref: candidate.artifact_ref, definition_id: candidate.artifact_ref.id, digest: candidate.artifact_ref.revision },
          { ref: baseline.ref, definition_id: baseline.ref.id, digest: baseline.ref.revision },
        ], artifacts);
        execution.measured_metrics = {
          task_correctness: { value: scores.correctness, unit: "score" },
          tokens_used: { value: scores.tokens, unit: "tokens" },
          transition_burden: { value: scores.steps, unit: "steps" },
        };
        const qualitative = qualitativeReceipt(request, [
          "no_fatal_violations",
          "task_adequacy",
          "instruction_gate_compliance",
          "compatibility",
        ], artifacts);
        qualitative.item_verdicts = {
          no_fatal_violations: { score: 1, verdict: "pass" },
          task_adequacy: { score: scores.adequacy, verdict: "pass" },
          instruction_gate_compliance: { score: scores.compliance, verdict: "pass" },
          compatibility: { score: scores.compatibility, verdict: "pass" },
        };
        planExecutions.push(execution);
        planQualitative.push(qualitative);
        executionReceipts.push(execution);
        qualitativeReceipts.push(qualitative);
      }
      comparisons.set(plan.plan_digest, aggregateTrialResults(plan, planExecutions, planQualitative));
    }
  }
  const current = await getCompositionStatus(status.run_id, store);
  const planSubmission = {
    request_id: planSet.request.request_id,
    run_id: current.run_id,
    run_revision: current.run_revision,
    kind: "workflow-trial-plans",
    submitter_id: "fixture:approved-generation:trials",
    verdicts: { trial_plans: planInputs },
    rationale: "Recorded fixture protocol plans comparing every candidate with both original baselines.",
    evidence_refs: Object.values(planSet.evidence_chunks.input_roots as Record<string, string>),
  };
  await submitStage(current, planSubmission, store);
  const afterPlans = await getCompositionStatus(status.run_id, store);
  await submitStage(afterPlans, {
    request_id: afterPlans.next_request!.request_id,
    run_id: afterPlans.run_id,
    run_revision: afterPlans.run_revision,
    kind: "workflow-trial-receipts",
    submitter_id: "fixture:approved-generation:trials",
    verdicts: { trial_receipts: { executions: executionReceipts, qualitative_receipts: qualitativeReceipts } },
    rationale: "Recorded fixture live-host execution receipts for the frozen universal-quality plan set.",
    evidence_refs: [afterPlans.stage_roots.S08_plans!],
  }, store);
  return getCompositionStatus(status.run_id, store);
}

async function driveAcceptedS09(
  store: FileAnalysisArtifactStore,
  status: RunStatus,
  candidates: any[],
  practice: PracticePlan,
): Promise<RunStatus> {
  const workSet = await prepareStage(status, "S09", store) as Record<string, any>;
  const sourceIR = (await store.getJson<Record<string, any>>(status.stage_roots.S01!))!;
  const selected = candidates[0]!;
  const alternative = candidates[1]!;
  const contributionFor = (frameworkId: string): string => {
    const atomKey = Object.keys(sourceIR.atoms).find((ref) => sourceIR.atoms[ref]?.spans?.[0]?.source_ref === frameworkId);
    if (atomKey) return atomKey;
    const obligationKey = Object.keys(sourceIR.obligations).find((ref) => String(sourceIR.obligations[ref]?.skill_membership).includes(frameworkId.split(":")[1] ?? ""));
    if (obligationKey) return obligationKey;
    return practice.claimRefs[0]!;
  };
  const current = await getCompositionStatus(status.run_id, store);
  await submitStage(current, {
    request_id: workSet.request.request_id,
    run_id: current.run_id,
    run_revision: current.run_revision,
    kind: "workflow-selection",
    submitter_id: "fixture:approved-generation:selection",
    verdicts: {
      selection: {
        action: "select_default",
        default_candidate_id: selected.candidate_id,
        rationale: "The routine-engineering domain benefits from the staged plan, build and mandatory review route.",
        profile_rationales: {
          [TASK_ID]: "The fixture routine-engineering profile exercises plan, build and mandatory review.",
        },
        source_contributions: Object.fromEntries(status.sources.map((source) => [
          source.framework_id,
          { practice_ids: [contributionFor(source.framework_id)], rationale: `Retains the accepted contribution from ${source.framework_id}.` },
        ])),
        alternative_rationales: {
          [alternative.candidate_id]: "Retained as an alternative with an added explicit verification phase.",
        },
      },
    },
    rationale: "Recorded fixture evaluation selects the evidence-supported default route.",
    evidence_refs: Object.values(workSet.evidence_chunks.input_roots as Record<string, string>),
  } as never, store);
  return getCompositionStatus(status.run_id, store);
}

async function writeNavigationOutputs(root: string, outputs: ReadonlyArray<Record<string, any>>): Promise<void> {
  for (const output of outputs) {
    const target = join(root, output.path);
    await mkdir(dirname(target), { recursive: true });
    const bytes = output.content_base64 === undefined
      ? Buffer.from(output.content ?? "", "utf8")
      : Buffer.from(output.content_base64, "base64");
    await writeFile(target, bytes, { mode: output.executable ? 0o755 : 0o644 });
    if (output.executable) await chmod(target, 0o755);
  }
}

async function driveAcceptedS10(
  root: string,
  store: FileAnalysisArtifactStore,
  status: RunStatus,
  existingSkillSlugs: string[] = [],
): Promise<{ status: RunStatus; candidateRoot: string; manifestPath: string; opened: Awaited<ReturnType<typeof openCandidateManifest>> }> {
  const candidate = await compileAcceptedNavigationCandidate(status.run_id, store, {
    overlay: {
      overlay_id: "fixture-overlay",
      namespace: ".agents/skills",
      passthrough_membership_digest: computePassthroughSkillSlugsDigest(existingSkillSlugs),
    },
    existing_skill_slugs: existingSkillSlugs,
  });
  const candidateRoot = join(root, "candidate");
  await writeNavigationOutputs(candidateRoot, candidate.outputs);
  const manifestPath = join(candidateRoot, ".ariadne/metis/navigation/generation-manifest.json");
  const opened = await openCandidateManifest(manifestPath);
  const published = await publishAcceptedNavigationCandidate(
    status.run_id,
    candidate.provenance.run_revision,
    opened.manifest,
    store,
    { existing_skill_slugs: existingSkillSlugs },
  );
  const policied = await updateCompositionApprovalPolicy(status.run_id, APPROVAL_POLICY, store, {
    expected_run_revision: published.status.run_revision,
  });
  return { status: policied, candidateRoot, manifestPath, opened };
}

function pilotStepResult(
  step: any,
  loadedDefinitionRefs: string[],
): StepResult {
  const requiredOutputs = step.required_output_pointers as string[];
  const requiredClaims = step.required_claims as string[];
  const requiredGates = step.required_gates as string[];
  const evidence: Array<Record<string, unknown>> = requiredClaims.map((claimId) => ({
    kind: "claim",
    ref: `artifact:claim:${claimId}`,
    claim_id: claimId,
  }));
  for (const gate of requiredGates) {
    evidence.push({ kind: "gate", ref: `artifact:gate:${gate}`, gate_kind: gate });
    evidence.push({ kind: "artifact", ref: `artifact:gate:${gate}` });
  }
  if (requiredGates.length > 0 && requiredClaims.length === 0) {
    evidence.push({ kind: "claim", ref: "artifact:host-inspection", claim_id: "clm:host-inspection" });
  }
  return {
    request_digest: step.request_digest,
    occurrence_id: step.occurrence_id,
    bundle_instance_ref: step.bundle_instance_ref,
    loaded_definition_refs: loadedDefinitionRefs,
    outcome: "success",
    output_bindings: requiredOutputs.map((pointer) => ({ pointer_type: pointer as never, ref: `fixture-host-owned:${pointer}` })),
    evidence_refs: evidence as never,
    host_inspection: {
      satisfies_step: true,
      trust_boundary: "verified_host",
      summary: "Fixture host executed and inspected the returned step.",
    },
  };
}

async function buildHostPilot(
  store: FileAnalysisArtifactStore,
  opened: Awaited<ReturnType<typeof openCandidateManifest>>,
): Promise<{ pilot: Record<string, unknown>; protocolEvidenceRef: string }> {
  const skill = opened.catalog.skills[0]!;
  const capability = skill.task_capabilities[0]!;
  const task = NavigationTaskSchema.parse({
    schema_version: NAVIGATION_SCHEMA_VERSION,
    task_id: "host-pilot-fixture-task",
    requirements: [{ capability_id: capability, mandatory: true, applicability_facts: {} }],
    hard_constraints: {
      required_context_inputs: [],
      required_context_outputs: [],
      required_dependencies: [],
      required_modes: [],
      excluded_bundle_refs: [],
    },
    host_capabilities: {
      runtime_id: "portable",
      capabilities: [],
      available_bins: [],
      target_profiles: ["portable"],
    },
    context: [{ pointer_type: "TASK_PROMPT", ref: "/tmp/ariadne-host-pilot-task.txt" }],
    operation: "recommend",
  });
  const route = candidateRouteResponse(opened, task) as Record<string, any>;
  const routePlans = route.route_plans as Array<Record<string, any>>;
  const cursorTemplates = route.cursor_templates as Array<Record<string, any>>;
  if (!Array.isArray(routePlans) || routePlans.length === 0) throw new Error(`Host pilot route unavailable: ${JSON.stringify(route).slice(0, 300)}`);
  const routePlan = routePlans[0]!;
  const cursor = cursorTemplates[0]!;
  const initial = candidateNextResponse(opened, { task, route_ref_or_plan: routePlan, cursor }) as Record<string, any>;
  if (initial.status !== "step") throw new Error(`Host pilot initial decision was '${String(initial.status)}'`);
  const step = initial;
  const loadBindings = BundleLoadBindingsSchema.parse({ context: step.input_bindings, mode_bindings: {} });
  const load = await candidateLoadResponse(opened, String(step.bundle_ref), loadBindings);
  const result = pilotStepResult(step, load.loaded_definition_refs);
  const continuationRequest = { task, route_ref_or_plan: routePlan, cursor, last_result: result };
  const continuation = candidateNextResponse(opened, continuationRequest) as NavigationNextDecision;
  if (continuation.status !== "step" && continuation.status !== "complete") {
    throw new Error(`Host pilot continuation was '${continuation.status}'`);
  }
  const discoveryPaths = opened.manifest.expected_outputs.filter((path) => path.endsWith("/SKILL.md"));
  const protocolEvidence = {
    schema_version: "1.0.0",
    candidate_artifact_root: opened.manifest.artifact_set_root,
    installed_version: {
      protocol_version: NAVIGATION_PROTOCOL_VERSION,
      navigation_schema: NAVIGATION_SCHEMA_VERSION,
      features: [...NAVIGATION_CLI_FEATURES],
    },
    discovery_paths: discoveryPaths,
    task,
    route_response: route,
    load_bindings: loadBindings,
    load_response: load,
    continuation_request: continuationRequest,
    continuation_response: continuation,
  };
  const protocolEvidenceRef = await store.putArtifact(Buffer.from(JSON.stringify(protocolEvidence), "utf8"));
  const artifacts = await ensureReceiptArtifacts(store);
  const baselineSource = opened.manifest.source_revision_vector[0]!;
  const plan = freezeTrialPlan({
    track: "host-pilot",
    claim_refs: ["clm:host-pilot:fixture"],
    baseline_artifact_set_ref: {
      kind: "OriginalFrameworkArchiveBaseline",
      id: baselineSource.framework_id,
      revision: baselineSource.archive_digest,
    },
    candidate_artifact_set_ref: {
      kind: "NavigationCandidate",
      id: opened.generation_id,
      revision: opened.manifest.artifact_set_root,
    },
    tasks: [fixtureTask("task:host-pilot")],
    applicability: [{
      subject_ref: { kind: "NavigationCandidate", id: opened.generation_id, revision: opened.manifest.artifact_set_root },
      applicable: true,
    }],
    hard_constraints: ["host_inspected_step"],
    host_config_digest: computeHostConfigDigest(HOST),
    seed_schedule: [1],
    iteration_schedule: [1],
    metrics_thresholds: { tokens_used: { max: 100000, unit: "tokens" } },
    confidence_stopping_rule: { rule_name: "fixture", min_samples: 1, max_samples: 1 },
  });
  const request = deriveTrialRequests(plan, HOST)[0]!;
  const execution = executionReceipt(request, 1200, [{
    ref: { kind: "ArtifactSet", id: opened.manifest.artifact_set_root, revision: opened.manifest.artifact_set_root },
    definition_id: String(step.bundle_ref),
    digest: opened.manifest.artifact_set_root,
  }], artifacts);
  return {
    pilot: { plan, host_config: HOST, execution, protocol_evidence_ref: protocolEvidenceRef },
    protocolEvidenceRef,
  };
}

export interface SealableGenerationFixture {
  root: string;
  store: FileAnalysisArtifactStore;
  snapshotRoot: string;
  generationRoot: string;
  candidateRoot: string;
  manifestPath: string;
  opened: Awaited<ReturnType<typeof openCandidateManifest>>;
  preSealStatus: RunStatus;
  sealInput: SealGenerationInput;
}

export interface ApprovedGenerationFixture {
  root: string;
  store: FileAnalysisArtifactStore;
  snapshotRoot: string;
  generationRoot: string;
  candidateRoot: string;
  manifestPath: string;
  opened: Awaited<ReturnType<typeof openCandidateManifest>>;
  status: RunStatus;
  sealInput: SealGenerationInput;
  approval: ApprovedGeneration;
}

/** Builds a recorded-replay accepted S00–S10 run ready for sealing. */
export async function prepareSealableGeneration(
  root: string,
  options: { existingSkillSlugs?: string[]; s05Status?: RunStatus } = {},
): Promise<SealableGenerationFixture> {
  const existingSkillSlugs = options.existingSkillSlugs ?? [];
  const snapshotRoot = join(root, "snapshot-storage");
  const store = new FileAnalysisArtifactStore(join(root, "analysis"));
  const s05 = options.s05Status ?? await driveAcceptedS05(root, store, snapshotRoot);
  const s06 = await driveAcceptedS06(root, store, s05);
  const s07 = await driveAcceptedS07(store, s06.status);
  const s08 = await driveAcceptedS08(store, s07.status);
  const s09 = await driveAcceptedS09(store, s08, s07.candidates, s07.practice);
  const s10 = await driveAcceptedS10(root, store, s09, existingSkillSlugs);
  const finalStatus = await getCompositionStatus(s10.status.run_id, store);
  const pilot = await buildHostPilot(store, s10.opened);
  const report = await describeCompletion(s10.status.run_id, store);
  const acceptedRoots = Object.fromEntries(Object.entries(finalStatus.stage_roots).filter(([key]) => !/^S1[12](?:_|$)/.test(key)));
  const completionEvidence = CurrentLifecycleCompletionEvidenceSchema.parse({
    schema_version: "1.0.0",
    evidence_kind: "preseal-lifecycle-completion",
    run_id: finalStatus.run_id,
    run_revision: finalStatus.run_revision,
    source_revision_vector: finalStatus.sources,
    accepted_roots: acceptedRoots,
    candidate_artifact_root: s10.opened.manifest.artifact_set_root,
    approval_policy_ref: finalStatus.stage_roots.S11_policy,
    report,
  });
  const sealInput: SealGenerationInput = {
    run_id: finalStatus.run_id,
    candidate_manifest: s10.manifestPath,
    snapshot_root: snapshotRoot,
    generation_root: join(root, "generations"),
    host_pilot: pilot.pilot,
    completion_evidence: completionEvidence,
    passthrough_skill_slugs: existingSkillSlugs,
  };
  return {
    root,
    store,
    snapshotRoot,
    generationRoot: sealInput.generation_root,
    candidateRoot: s10.candidateRoot,
    manifestPath: s10.manifestPath,
    opened: s10.opened,
    preSealStatus: await getCompositionStatus(finalStatus.run_id, store),
    sealInput,
  };
}

/** Seals a prepared run, optionally overriding the seal input for negative cases. */
export async function sealPreparedGeneration(
  prepared: SealableGenerationFixture,
  overrides: Partial<SealGenerationInput> = {},
): Promise<ApprovedGeneration> {
  const { sealGeneration } = await import("../../../src/metis/composition/generation-seal.js");
  return sealGeneration({ ...prepared.sealInput, ...overrides }, prepared.store);
}

/** Builds a recorded-replay accepted S00–S10 run and seals it into an approved inactive generation. */
export async function buildApprovedGeneration(root: string): Promise<ApprovedGenerationFixture> {
  const prepared = await prepareSealableGeneration(root);
  const approval = await sealPreparedGeneration(prepared);
  return {
    ...prepared,
    status: await getCompositionStatus(prepared.preSealStatus.run_id, prepared.store),
    approval,
  };
}
