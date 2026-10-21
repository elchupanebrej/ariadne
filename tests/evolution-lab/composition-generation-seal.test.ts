import { describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runComposeCommand } from "../../src/evolution-lab/cli/compose.js";
import { sealGeneration } from "../../src/evolution-lab/composition/coordinator.js";
import { canonicalSerialize, computeCanonicalDigest, computeRawDigest } from "../../src/evolution-lab/composition/canonical-serialization.js";
import { computeGenerationTrustPolicyDigest, type GenerationGateOutcome, type GenerationGateReport } from "../../src/evolution-lab/composition/generation.js";
import { FileAnalysisArtifactStore } from "../../src/evolution-lab/composition/store.js";
import { ACCEPTED_NAVIGATION_PATHS, acceptedNavigationArtifactSetRoot } from "../../src/evolution-lab/navigation/accepted-projection.js";
import type { GenerationSealRequestWithBytes } from "../../src/evolution-lab/composition/generation.js";
import type { RunStatus, SourceInventory, SourceRevision } from "../../src/evolution-lab/composition/types.js";

describe("compose seal public seam", () => {
  it("requires a run and a seal request instead of treating an unknown command as a seal", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-seal-cli-"));
    try {
      const missingRun = await runComposeCommand(["seal", "--json"], { cwd: root, storageRoot: join(root, ".harness-lab") });
      const missingRequest = await runComposeCommand(["seal", "--run", "run-test", "--json"], { cwd: root, storageRoot: join(root, ".harness-lab") });

      expect(missingRun.exitCode).toBe(2);
      expect(missingRun.stderr).toContain("--run <id>");
      expect(missingRequest.exitCode).toBe(2);
      expect(missingRequest.stderr).toContain("--request <file>");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("maps compose outcomes to the documented 0/1/2/3 exit contract", async () => {
    const fixture = await makeSealFixture();
    try {
      const success = await runComposeCommand(
        ["status", "--run", fixture.status.run_id, "--out", fixture.store.rootDir, "--json"],
      );
      expect(success.exitCode).toBe(0);

      const invalidArgs = await runComposeCommand(["seal", "--json"]);
      expect(invalidArgs.exitCode).toBe(2);

      const malformedRequestPath = join(fixture.store.rootDir, "malformed-seal.json");
      await writeFile(malformedRequestPath, "{not-json");
      const invalidInput = await runComposeCommand([
        "seal", "--run", fixture.status.run_id, "--request", malformedRequestPath,
        "--out", fixture.store.rootDir, "--json",
      ]);
      expect(invalidInput.exitCode).toBe(1);

      fixture.request.physical_membership.pop();
      const { artifact_bytes: artifactBytes, ...sealRequest } = fixture.request;
      const blockedRequestPath = join(fixture.store.rootDir, "blocked-seal.json");
      await writeFile(blockedRequestPath, JSON.stringify({
        ...sealRequest,
        artifact_content_base64: Object.fromEntries(Object.entries(artifactBytes).map(([path, bytes]) => [
          path,
          Buffer.from(bytes).toString("base64"),
        ])),
      }));
      const blocked = await runComposeCommand([
        "seal", "--run", fixture.status.run_id, "--request", blockedRequestPath,
        "--out", fixture.store.rootDir, "--json",
      ]);
      expect(blocked.exitCode).toBe(1);
      expect(JSON.parse(blocked.stdout).data.decision).toBe("blocked");

      const internalRoot = join(fixture.store.rootDir, "corrupt-store");
      await mkdir(join(internalRoot, "runs", "run-corrupt"), { recursive: true });
      await writeFile(join(internalRoot, "runs", "run-corrupt", "status.json"), "{");
      const internal = await runComposeCommand([
        "status", "--run", "run-corrupt", "--out", internalRoot, "--json",
      ]);
      expect(internal.exitCode).toBe(3);
    } finally {
      await fixture.dispose();
    }
  });

  it("seals the exact current closure deterministically as approved but inactive", async () => {
    const first = await makeSealFixture();
    const second = await makeSealFixture();
    await updateGateReport(second, (report) => report.outcomes.reverse());
    try {
      const a = await sealGeneration(first.status.run_id, first.request, first.store);
      const b = await sealGeneration(second.status.run_id, second.request, second.store);

      expect(a.decision).toBe("approved");
      expect(b.decision).toBe("approved");
      expect(a.generation?.generation_ref).toBe(b.generation?.generation_ref);
      expect(a.status).toMatchObject({
        status: "ready_to_activate",
        run_complete: false,
        approval_state: "approved",
        activation_state: "inactive",
        run_revision: "rev-011",
      });
      expect(a.completion_report).toMatchObject({
        run_complete: false,
        candidate_ready: true,
        activation_state: "inactive",
        requirements: { R09: { satisfied: false, candidate_ready: true } },
      });
      expect(a.generation?.retained_cas_roots).toEqual([...a.generation!.retained_cas_roots].sort());
      expect(a.generation?.retained_cas_roots).toContain(first.priorFailedRoot);
      expect(a.status.stage_roots.S11_pending).toBeUndefined();
    } finally {
      await first.dispose();
      await second.dispose();
    }
  });

  it("persists exact blockers and preserves prior stage roots when output/index membership disagrees", async () => {
    const fixture = await makeSealFixture();
    try {
      fixture.request.physical_membership.pop();
      const sealed = await sealGeneration(fixture.status.run_id, fixture.request, fixture.store);

      expect(sealed.decision).toBe("blocked");
      expect(sealed.gate_report.blocked_obligations).toContain("closure:physical-membership-does-not-match-complete-manifest");
      expect(sealed.status.approval_state).toBe("unapproved");
      expect(sealed.status.activation_state).toBe("inactive");
      expect(sealed.status.run_complete).toBe(false);
      expect(sealed.status.stage_roots.S06).toBe(fixture.status.stage_roots.S06);
      expect(sealed.status.stage_roots.S11).toBeUndefined();
      expect(sealed.status.stage_roots.S11_pending).toBe(sealed.gate_report_ref);
      expect(sealed.status.pending_obligations.map(({ id }) => id)).toContain("ob:s11:closure:physical-membership-does-not-match-complete-manifest");
    } finally {
      await fixture.dispose();
    }
  });

  it("blocks a candidate output whose declared artifact role does not match its owned path", async () => {
    const fixture = await makeSealFixture();
    try {
      const navigator = fixture.request.complete_artifact_manifest.find((artifact) => artifact.path === ACCEPTED_NAVIGATION_PATHS.navigatorSkill)!;
      navigator.kind = "navigation-asset";

      const sealed = await sealGeneration(fixture.status.run_id, fixture.request, fixture.store);

      expect(sealed.decision).toBe("blocked");
      expect(sealed.gate_report.blocked_obligations).toContain(`closure:S10-output-kind-mismatch:${ACCEPTED_NAVIGATION_PATHS.navigatorSkill}`);
    } finally {
      await fixture.dispose();
    }
  });

  it("blocks artifact provenance refs that do not resolve to the accepted roots or source vector", async () => {
    const fixture = await makeSealFixture();
    try {
      fixture.request.complete_artifact_manifest[0]!.source_refs = ["root:S10"];

      const sealed = await sealGeneration(fixture.status.run_id, fixture.request, fixture.store);

      expect(sealed.decision).toBe("blocked");
      expect(sealed.gate_report.blocked_obligations).toContain("closure:artifact-provenance-reference-unresolved");
    } finally {
      await fixture.dispose();
    }
  });

  it("blocks inconclusive evidence and refuses an activation receipt in the S11 report", async () => {
    const inconclusive = await makeSealFixture();
    const cycle = await makeSealFixture();
    try {
      await updateGateReport(inconclusive, (report) => {
        report.outcomes.find((outcome) => outcome.requirement_id === "R07")!.status = "inconclusive";
      });
      const blocked = await sealGeneration(inconclusive.status.run_id, inconclusive.request, inconclusive.store);
      expect(blocked.decision).toBe("blocked");
      expect(blocked.gate_report.blocked_obligations).toContain("R07");

      await updateGateReport(cycle, (report) => {
        report.outcomes.push({
          ...report.outcomes.find((outcome) => outcome.requirement_id === "R09")!,
          obligation_id: "R09:activation",
        });
      });
      await expect(sealGeneration(cycle.status.run_id, cycle.request, cycle.store)).rejects.toThrow(/activation evidence belongs to S12/);
    } finally {
      await inconclusive.dispose();
      await cycle.dispose();
    }
  });

  it("records existing current-stage obligations as exact S11 blockers", async () => {
    const fixture = await makeSealFixture();
    try {
      fixture.status.pending_obligations.push({
        id: "ob:s08:trial:skill-demo",
        stage: "S08",
        scope_key: "trial:skill-demo",
        requirement_ids: ["R07"],
        claim_ref: "claim:quality:skill-demo",
        required_method: "host_execution",
        minimum_evidence: "one verified execution receipt",
        reason: "No current execution receipt was submitted",
      });
      await fixture.store.saveRunStatus(fixture.status);

      const sealed = await sealGeneration(fixture.status.run_id, fixture.request, fixture.store);

      expect(sealed.decision).toBe("blocked");
      expect(sealed.gate_report.blocked_obligations).toContain("ob:s08:trial:skill-demo");
      expect(sealed.status.pending_obligations.map(({ id }) => id)).toContain("ob:s08:trial:skill-demo");
      expect(sealed.status.run_revision).toBe("rev-011");
    } finally {
      await fixture.dispose();
    }
  });

  it("blocks missing mandatory outcomes and rejects an outcome for a foreign candidate subject", async () => {
    const missing = await makeSealFixture();
    const foreign = await makeSealFixture();
    try {
      await updateGateReport(missing, (report) => {
        report.outcomes = report.outcomes.filter((outcome) => outcome.requirement_id !== "R06");
      });
      const missingResult = await sealGeneration(missing.status.run_id, missing.request, missing.store);
      expect(missingResult.decision).toBe("blocked");
      expect(missingResult.gate_report.outcomes).toEqual(expect.arrayContaining([
        expect.objectContaining({ obligation_id: "R06", status: "pending", reason: expect.stringContaining("No current trusted outcome") }),
      ]));

      await updateGateReport(foreign, (report) => {
        report.outcomes.find((outcome) => outcome.requirement_id === "R06")!.subject_ref.id = "candidate:foreign";
      });
      await expect(sealGeneration(foreign.status.run_id, foreign.request, foreign.store)).rejects.toThrow(/stale or foreign candidate subject/);
    } finally {
      await missing.dispose();
      await foreign.dispose();
    }
  });
});

async function makeSealFixture() {
  const root = await mkdtemp(join(tmpdir(), "ariadne-seal-model-"));
  const store = new FileAnalysisArtifactStore(join(root, "analysis"));
  const skillId = "skill:demo:frame";
  const source: SourceRevision = {
    framework_id: "fmk:demo",
    framework_slug: "demo",
    commit_sha: "1".repeat(40),
    tree_hash: "2".repeat(40),
    snapshot_digest: "3".repeat(64),
    manifest_digest: "",
    archive_digest: "",
    discovery_config_version: "1.0.0",
    repository_locator: "https://example.invalid/demo",
  };
  const inventory: SourceInventory = {
    framework_id: source.framework_id,
    commit_sha: source.commit_sha,
    total_files: 1,
    skills_count: 1,
    commands_count: 0,
    files: [],
    skills: [{ skill_id: skillId, name: "frame", primary_path: "skills/frame/SKILL.md", sha256: "4".repeat(64), byte_size: 1 }],
    commands: [],
    exclusions: [],
    snapshot_inventory_root: "5".repeat(64),
  };
  const archiveBytes = Buffer.from("sealed source archive");
  const manifestBytes = Buffer.from("sealed snapshot manifest");
  source.archive_digest = computeRawDigest(archiveBytes);
  source.manifest_digest = computeRawDigest(manifestBytes);
  const refs = {} as Record<string, string>;
  const rootPayloads: Record<string, unknown> = {};
  const bundlePath = "bundles/bundle_frame/bundle.json";
  const bundle = { bundle_ref: "bundle:frame", content_hash: "6".repeat(64), dependencies: [], localized_assets: [] };
  const bundleSet = {
    stage: "S05",
    bundles: { "bundle:frame": bundle },
    output_memberships: [{ bundle_ref: "bundle:frame", path: bundlePath, content_hash: bundle.content_hash, byte_length: 1 }],
  };
  const realizationPath = "source-realizations/demo/portable/frame/SKILL.md";
  const facade = "# Portable frame\n";
  const realizationSet = {
    stage: "S05",
    realizations: { [skillId]: {
      source_skill_id: skillId,
      framework_id: source.framework_id,
      framework_slug: source.framework_slug,
      skill_name: "frame",
      facade_relative_path: realizationPath,
      facade_content: facade,
      target_profile: "portable",
      bundle_refs: ["bundle:frame"],
      mode_bindings: {},
      delta_refs: [],
      context_mappings: {},
      aliases: [],
      covered_obligations: [],
      content_hash: "7".repeat(64),
      byte_length: Buffer.byteLength(facade),
    } },
    source_memberships: { [skillId]: ["bundle:frame"] },
    provenance: { [skillId]: {
      source_commit: source.commit_sha,
      source_skill_id: skillId,
      bundle_refs: ["bundle:frame"],
      covered_obligations: [],
    } },
    output_memberships: [{ source_skill_id: skillId, path: realizationPath, content_hash: "7".repeat(64), byte_length: Buffer.byteLength(facade) }],
  };
  const navPath = ".agents/skills/frame/SKILL.md";
  const navBytes = Buffer.from("---\nname: frame\n---\n");
  const navigatorBytes = Buffer.from("---\nname: ariadne-navigator\n---\n");
  const outputDigests = {
    [navPath]: computeRawDigest(navBytes),
    [ACCEPTED_NAVIGATION_PATHS.navigatorSkill]: computeRawDigest(navigatorBytes),
  };
  const candidateManifest = {
    schema_version: "1.0.0",
    candidate: true,
    approval_status: "unapproved",
    host_pilot: "pending",
    generation_seal: "pending",
    renderer_version: "1.0.0",
    projection_input_root: "8".repeat(64),
    artifact_set_root: acceptedNavigationArtifactSetRoot(outputDigests),
    input_stages: ["S04", "S05", "S06", "S09"].map((stage) => ({
      stage,
      input_root: "9".repeat(64),
      input_identity: `root:${stage}`,
      output_digests: {},
    })),
    namespace_provenance: { declared_overlays: [], inventory_digest: "a".repeat(64), existing_skill_slugs: [] },
    expected_outputs: [navPath, ACCEPTED_NAVIGATION_PATHS.navigatorSkill, ACCEPTED_NAVIGATION_PATHS.candidateManifest],
    output_digests: outputDigests,
  };
  const artifactBytes: Record<string, Uint8Array> = {
    [".harness-lab/snapshots/fmk:demo/" + source.commit_sha + "/source.tar"]: archiveBytes,
    [".harness-lab/snapshots/fmk:demo/" + source.commit_sha + "/snapshot-manifest.json"]: manifestBytes,
    [bundlePath]: Buffer.from(canonicalSerialize(bundle)),
    [realizationPath]: Buffer.from(facade),
    [navPath]: navBytes,
    [ACCEPTED_NAVIGATION_PATHS.navigatorSkill]: navigatorBytes,
    [ACCEPTED_NAVIGATION_PATHS.candidateManifest]: Buffer.from(canonicalSerialize(candidateManifest)),
  };
  const artifactKinds: Record<string, string> = {
    [".harness-lab/snapshots/fmk:demo/" + source.commit_sha + "/source.tar"]: "source-archive",
    [".harness-lab/snapshots/fmk:demo/" + source.commit_sha + "/snapshot-manifest.json"]: "source-manifest",
    [bundlePath]: "shared-bundle",
    [realizationPath]: "source-realization",
    [navPath]: "discovery-skill",
    [ACCEPTED_NAVIGATION_PATHS.navigatorSkill]: "navigator",
    [ACCEPTED_NAVIGATION_PATHS.candidateManifest]: "navigation-asset",
  };
  const stageContentHashes: Record<string, string> = { [bundlePath]: bundle.content_hash, [realizationPath]: "7".repeat(64) };
  const completeArtifacts = Object.entries(artifactBytes).map(([path, bytes]) => ({
    path,
    digest: computeRawDigest(bytes),
    git_mode: "100644" as const,
    kind: artifactKinds[path] as "source-archive" | "source-manifest" | "shared-bundle" | "source-realization" | "discovery-skill" | "navigation-asset" | "navigator",
    source_refs: ["root:S10"],
    ...(stageContentHashes[path] ? { stage_content_hash: stageContentHashes[path] } : {}),
  })).sort((left, right) => left.path.localeCompare(right.path));
  const membership = completeArtifacts.map(({ path, digest, git_mode }) => ({ path, digest, git_mode }));

  rootPayloads.S00 = { sources: [source], inventories: { [source.framework_id]: inventory }, base_generation: "empty" };
  rootPayloads.S01 = { skills: { [skillId]: {} }, atoms: {}, obligations: {} };
  rootPayloads.S02 = { within_source_independence_verified: true, whole_source_coverage_verified: true };
  rootPayloads.S03 = { atom_dispositions: {}, quarantined_atoms: [] };
  rootPayloads.S04 = { plan: { bundle_specs: { "bundle:frame": {} }, source_realizations: { [skillId]: {} } } };
  rootPayloads.S05_bundles = bundleSet;
  rootPayloads.S05_realizations = realizationSet;
  rootPayloads.S06 = { overall_verdict: "PASS" };
  rootPayloads.S07 = { status: "accepted" };
  rootPayloads.S08 = { status: "complete", pending: [] };
  rootPayloads.S09 = { status: "accepted" };
  rootPayloads.S10 = { ownership_manifest: candidateManifest };
  for (const [key, payload] of Object.entries(rootPayloads)) refs[key] = await store.putJson(payload, `fixture.${key}`);
  for (const artifact of completeArtifacts) {
    const stage = artifact.kind === "source-archive" || artifact.kind === "source-manifest"
      ? "S00"
      : artifact.kind === "shared-bundle"
        ? "S05_bundles"
        : artifact.kind === "source-realization"
          ? "S05_realizations"
          : "S10";
    artifact.source_refs = [`stage-root:${stage}:${refs[stage]!}`];
    if (artifact.kind === "source-archive" || artifact.kind === "source-manifest" || artifact.kind === "source-realization") {
      artifact.source_refs.push(`source:${source.framework_id}:${source.commit_sha}:${source.snapshot_digest}`);
    }
  }

  const stageRefs = refs as Record<"S00" | "S01" | "S02" | "S03" | "S04" | "S05_bundles" | "S05_realizations" | "S06" | "S07" | "S08" | "S09" | "S10", string>;
  const sourceVectorDigest = computeCanonicalDigest([source], "ariadne.generation.source-vector", "1.0.0");
  const candidateManifestDigest = computeCanonicalDigest(candidateManifest, "ariadne.navigation.candidate.manifest", "1.0.0");
  const candidateSubject = {
    kind: "GenerationCandidate",
    id: `candidate:${candidateManifest.artifact_set_root}`,
    revision: candidateManifestDigest,
  };
  for (const artifact of completeArtifacts) await store.putArtifact(artifactBytes[artifact.path]!);

  const trustPolicy = {
    trusted_hosts: ["fixture-host"],
    allow_untrusted_self_report: false,
    allow_surrogate_replay: false,
    required_evidence_provenance: ["live_host_execution" as const],
  };
  const trustPolicyDigest = computeGenerationTrustPolicyDigest(trustPolicy);
  const commandTraceRef = await store.putArtifact(Buffer.from("host invoked the candidate navigator"));
  const checkerOutputRef = await store.putArtifact(Buffer.from("navigator pilot assertions passed"));
  const navigatorDigest = outputDigests[ACCEPTED_NAVIGATION_PATHS.navigatorSkill] ?? outputDigests[navPath]!;
  const pilotRequest = {
    schema_version: "2.0.0" as const,
    trial_id: "trial:navigator:fixture:0",
    plan_digest: "b".repeat(64),
    track: "host-pilot" as const,
    subject_ref: candidateSubject,
    task_id: "task:navigator-recommendation",
    task_digest: "c".repeat(64),
    fixture_digest: "d".repeat(64),
    checker_digest: "e".repeat(64),
    rubric_digest: "f".repeat(64),
    host_config: {
      host_id: "fixture-host",
      model: "fixture-model",
      provider: "fixture-provider",
      configuration: { env_fingerprint: "fixture-env" },
      config_digest: "a".repeat(64),
    },
    iteration: 0,
    seed: 31,
    applicable: true as const,
    claim_refs: ["R08"],
  };
  const pilotReceipt = {
    schema_version: "2.0.0" as const,
    receipt_id: "receipt:navigator:fixture:0",
    trial_id: pilotRequest.trial_id,
    plan_digest: pilotRequest.plan_digest,
    track: "host-pilot" as const,
    subject_ref: candidateSubject,
    host_identity: { host_id: "fixture-host", trust_boundary: "verified_host" as const, version: "1.0.0" },
    loaded_definitions: [{
      ref: { kind: "NavigationArtifact", id: ACCEPTED_NAVIGATION_PATHS.navigatorSkill, revision: navigatorDigest },
      definition_id: "ariadne-navigator",
      digest: navigatorDigest,
    }],
    environment: { runtime: "node", platform: "linux", env_fingerprint: "fixture-env" },
    run_handle: "fixture-run-1",
    execution_timestamp: "2026-10-21T00:00:00.000Z",
    duration_ms: 25,
    command_trace_ref: commandTraceRef,
    output_artifact_hashes: { navigator: navigatorDigest },
    checker_output_ref: checkerOutputRef,
    exit_status: { code: 0 },
    failures: [],
    measured_metrics: { invocations: { value: 1, unit: "count" } },
    assertion_identities: ["recommendation:matched-candidate"],
    evidence_provenance: "live_host_execution" as const,
  };
  const hostPilotEvidence = await store.putJson({
    schema: "1.0.0",
    kind: "host-pilot-execution",
    trust_policy_digest: trustPolicyDigest,
    request: pilotRequest,
    receipt: pilotReceipt,
  }, "ariadne.generation.host-pilot-evidence", "1.0.0");
  const stageEvidence: Record<string, string[]> = {
    R01: [refs.S00!],
    R02: [refs.S01!, refs.S02!],
    R03: [refs.S03!],
    R04: [refs.S04!, refs.S05_bundles!, refs.S05_realizations!],
    R05: [refs.S06!],
    R06: [refs.S07!, refs.S09!],
    R07: [refs.S08!],
    R08: [refs.S10!, hostPilotEvidence],
    R09: [refs.S10!],
  };
  const gateOutcomes: GenerationGateOutcome[] = ["R01", "R02", "R03", "R04", "R05", "R06", "R07", "R08", "R09"].map((requirementId) => ({
    obligation_id: requirementId === "R09" ? "R09:candidate-readiness" : requirementId,
    requirement_id: requirementId as GenerationGateOutcome["requirement_id"],
    applicability: "applicable",
    subject_ref: candidateSubject,
    status: "passed",
    method: requirementId === "R08" ? "host_execution" : requirementId === "R09" || requirementId === "R01" ? "structural" : "semantic_judgment",
    accepted_stage_refs: stageRefs,
    evidence_refs: stageEvidence[requirementId]!,
  }));
  const gateReport: GenerationGateReport = {
    schema: "1.0.0",
    run_id: "run-generation-fixture",
    source_vector_digest: sourceVectorDigest,
    accepted_stage_refs: stageRefs,
    policy_digest: "c".repeat(64),
    trust_policy_digest: trustPolicyDigest,
    candidate_manifest_digest: candidateManifestDigest,
    outcomes: gateOutcomes,
    result: "passed",
    blocked_obligations: [],
  };
  const gateReportRef = await store.putJson(gateReport, "ariadne.generation.gate-report", "1.0.0");
  const status: RunStatus = {
    run_id: "run-generation-fixture",
    run_revision: "rev-010",
    stage: "S10",
    status: "advanced",
    run_complete: false,
    approval_state: "unapproved",
    activation_state: "inactive",
    base_generation: "empty",
    sources: [source],
    inventories: { [source.framework_id]: inventory },
    pending_obligations: [],
    stage_roots: { ...refs, S11_pending: await store.putJson({ prior_attempt: "blocked" }, "fixture.S11.pending") },
    result_dependencies: Object.fromEntries(Object.entries(refs).map(([key, ref]) => [ref, key.startsWith("S05_") ? ["root:S04"] : key === "S10" ? ["root:S09"] : []])),
    created_at: "2026-10-21T00:00:00.000Z",
    updated_at: "2026-10-21T00:00:00.000Z",
  };
  await store.saveRunStatus(status);

  const request: GenerationSealRequestWithBytes = {
    candidate_manifest: candidateManifest,
    policy_version: "generation-policy-v1",
    policy_digest: "c".repeat(64),
    trust_policy_digest: trustPolicyDigest,
    trust_policy: trustPolicy,
    compiler_versions: { bundles: "1.0.0", realizations: "1.0.0", navigation: "1.0.0" },
    gate_report_ref: gateReportRef,
    complete_artifact_manifest: completeArtifacts,
    expected_membership: membership,
    physical_membership: [...membership],
    indexed_membership: [...membership],
    artifact_bytes: artifactBytes,
  };
  return {
    store,
    status,
    request,
    priorFailedRoot: status.stage_roots.S11_pending!,
    dispose: () => rm(root, { recursive: true, force: true }),
  };
}

async function updateGateReport(
  fixture: Awaited<ReturnType<typeof makeSealFixture>>,
  update: (report: GenerationGateReport) => void,
): Promise<void> {
  const report = await fixture.store.getJson<GenerationGateReport>(fixture.request.gate_report_ref);
  if (!report) throw new Error("Fixture GateReport disappeared from CAS");
  update(report);
  const blocked = report.outcomes.filter((outcome) => outcome.status !== "passed").map((outcome) => outcome.obligation_id).sort();
  report.result = blocked.length === 0 ? "passed" : "blocked";
  report.blocked_obligations = blocked;
  fixture.request.gate_report_ref = await fixture.store.putJson(report, "ariadne.generation.gate-report", "1.0.0");
}
