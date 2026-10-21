import { execFileSync } from "node:child_process";
import { access, mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { makeSyntheticCompositionRootWritable } from "./helpers/synthetic-composition-sources.js";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fixtureDirectory = resolve(repositoryRoot, "tests/fixtures/shared-core-empty-state");
const temporaryRoots: string[] = [];
const temporaryPackageRoots: string[] = [];
let labApi: Record<string, any>;
let installedEvolutionLabBin: string;

type FrameworkSourceConfig = Record<string, any>;
type SnapshotManifest = Record<string, any>;
type WorkSubmission = Record<string, any>;

beforeAll(async () => {
  const installedRoot = await mkdtemp(join(tmpdir(), "ariadne-installed-package-"));
  temporaryPackageRoots.push(installedRoot);
  await access(join(repositoryRoot, "dist/evolution-lab/index.js"));
  const packedName = execFileSync("npm", ["pack", "--ignore-scripts", "--pack-destination", installedRoot], {
    cwd: repositoryRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
  const packedTarball = join(installedRoot, packedName);
  execFileSync("npm", [
    "install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", "--prefix", installedRoot, packedTarball,
  ], { cwd: installedRoot, stdio: "pipe" });
  installedEvolutionLabBin = join(installedRoot, "node_modules", ".bin", "evolution-lab");

  const consumerEntry = join(installedRoot, "consumer.mjs");
  await writeFile(consumerEntry, 'export * from "ariadne-reasoning/evolution-lab";\n');
  labApi = await import(pathToFileURL(consumerEntry).href);
});

afterAll(async () => {
  await Promise.all(temporaryPackageRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map(async (root) => {
    await makeSyntheticCompositionRootWritable(root);
    await rm(root, { recursive: true, force: true });
  }));
});

describe("empty-state shared-core acceptance fixture", () => {
  it("loads the installed coordinator API for request-bound S06 and candidate-only S07 work", async () => {
    const help = execFileSync(installedEvolutionLabBin, ["--help"], { encoding: "utf8" });
    expect(help).toContain("evolution-lab compose");
    expect(help).toContain("evolution-lab nav");

    for (const name of [
      "startComposition",
      "updateCompositionSources",
      "prepareStage",
      "submitStage",
      "continueComposition",
      "sealGeneration",
      "planActivation",
      "activateGeneration",
      "rollbackGeneration",
      "pinGeneration",
      "readPinnedArtifact",
      "prepareSemanticFidelityRequest",
      "validateSemanticFidelitySubmission",
      "prepareWorkflowProposalRequest",
      "compileWorkflowProposal",
      "validateWorkflowProposal",
      "GenerationSealError",
      "computeGenerationTrustPolicyDigest",
      "acceptedNavigationArtifactSetRoot",
    ]) {
      expect(typeof labApi[name], `${name} must be available from the installed package subpath`).toBe("function");
    }
    expect(labApi.GenerationSealRequestSchema).toBeDefined();
    expect(labApi.AcceptedNavigationOwnershipManifestSchema).toBeDefined();

    const runStatus = {
      run_id: "run-synthetic-sdk-probe",
      run_revision: "rev-001",
      stage: "S05",
      status: "awaiting_judgment",
      run_complete: false,
      approval_state: "unapproved",
      activation_state: "inactive",
      base_generation: "empty",
      sources: [],
      inventories: {},
      pending_obligations: [],
      stage_roots: { S00: "synthetic-protocol-only", S05_realizations: "synthetic-protocol-only" },
      created_at: "2026-10-21T00:00:00.000Z",
      updated_at: "2026-10-21T00:00:00.000Z",
    };
    const realizationSet = {
      artifact_set_ref: "fixture:source-realizations",
      stage: "S05",
      stage_input_root: "fixture:composition-root",
      bundle_set_root: "fixture:bundle-root",
      generator_version: "protocol-fixture-only",
      realizations: {
        "skill:source-a:workflow-check": {
          source_skill_id: "skill:source-a:workflow-check",
          framework_id: "fixture-source-a",
          framework_slug: "fixture-source-a",
          skill_name: "workflow-check",
          facade_relative_path: "skills/workflow-check/SKILL.md",
          facade_content: "Synthetic replay fixture; not a source realization claim.",
          target_profile: "portable",
          bundle_refs: ["bundle:synthetic-replay"],
          mode_bindings: {},
          delta_refs: [],
          context_mappings: {},
          aliases: [],
          covered_obligations: [],
          content_hash: "0".repeat(64),
          byte_length: 55,
        },
      },
      source_memberships: { "fixture-source-a": ["skill:source-a:workflow-check"] },
      provenance: {},
      output_memberships: [],
      created_at: "2026-10-21T00:00:00.000Z",
    };
    const s06Request = labApi.prepareSemanticFidelityRequest(runStatus, realizationSet);
    const s06Fixture = JSON.parse(await readFile(
      join(fixtureDirectory, "submissions/source-fidelity-uncertain-protocol-replay.json"),
      "utf8",
    )) as Record<string, any>;
    const s06Submission = {
      request_id: s06Request.request_id,
      run_id: runStatus.run_id,
      kind: s06Request.kind,
      submitter_id: "fixture:shared-core-empty-state:protocol-replay",
      rationale: s06Fixture.rationale,
      evidence_refs: [`replay-fixture://shared-core-empty-state/${s06Fixture.fixture_path}`],
      fixture_evidence: {
        label: s06Fixture.fixture_label,
        evidence_class: s06Fixture.evidence_class,
        live_semantic_acceptance: s06Fixture.live_semantic_acceptance,
        live_host_evidence: s06Fixture.live_host_evidence,
      },
      verdicts: { [s06Fixture.skill_id]: s06Fixture.verdict },
    };
    expect(s06Request.stage).toBe("S06");
    expect(s06Request.scope).toEqual([s06Fixture.skill_id]);
    expect(labApi.validateSemanticFidelitySubmission(s06Request, s06Submission)).toMatchObject({ valid: true, errors: [] });
    const foreignSubmission = {
      ...s06Submission,
      verdicts: { "skill:foreign:unrequested": s06Fixture.verdict },
    };
    expect(labApi.validateSemanticFidelitySubmission(s06Request, foreignSubmission).errors.join(" ")).toContain("FOREIGN_SCOPE_KEY");

    const s07Request = labApi.prepareWorkflowProposalRequest(runStatus, ["bundle:synthetic-replay"]);
    expect(s07Request.stage).toBe("S07");
    expect(s07Request.scope).toEqual(["bundle:synthetic-replay"]);
    expect(runStatus.stage_roots).not.toHaveProperty("S06");
    expect(runStatus.stage_roots).not.toHaveProperty("S07");
    expect(runStatus).not.toHaveProperty("thread");
    expect(runStatus).not.toHaveProperty("routes");
  });

  it("updates an installed empty-state run with a held-out source and persists the source vector report", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-installed-source-update-"));
    temporaryRoots.push(root);
    const groundTruth = JSON.parse(await readFile(join(fixtureDirectory, "ground-truth.json"), "utf8")) as {
      sources: Array<{ key: string; framework_id: string; framework_slug: string; aliases: string[] }>;
    };
    const snapshotsRoot = join(root, "snapshot-storage");
    const analysisRoot = join(root, "analysis");
    const sources = await createLocalSnapshots(root, snapshotsRoot, groundTruth.sources);
    const store = new labApi.FileAnalysisArtifactStore(analysisRoot);
    const started = await labApi.startComposition({
      sources,
      base_generation: "empty",
      task_domain_policy: "synthetic empty-state source-update acceptance only",
      out_dir: analysisRoot,
    }, store, { storageRoot: snapshotsRoot });

    const originalSource = sources[0];
    const originalSpec = groundTruth.sources[0];
    if (!originalSource || !originalSpec) throw new Error("Missing synthetic source registration for held-out fixture");
    const heldOutFramework = {
      framework_id: "fmk:held-out",
      name: "Held-Out Synthetic Source",
      slug: "held-out",
      description: "Synthetic protocol fixture source; no live semantic evidence.",
      repository_url: join(root, "repositories", originalSpec.key),
      default_ref: "main",
      adapter_type: "agent-skills",
      discovery_patterns: ["skills/**/SKILL.md"],
      exclude_patterns: [".git/**"],
      max_file_size_bytes: 100_000,
      tags: ["test", "synthetic", "held-out"],
      enabled: true,
      reference_role: "primary",
      pinned_commit_sha: originalSource.commit_sha,
    };
    await labApi.syncFrameworkSnapshot(heldOutFramework, { storageRoot: snapshotsRoot });
    const heldOutRegistration = {
      framework_id: heldOutFramework.framework_id,
      framework_slug: heldOutFramework.slug,
      repository_locator: "local-fixture:held-out",
      commit_sha: originalSource.commit_sha,
      registered_aliases: [heldOutFramework.slug],
    };

    const report = await labApi.updateCompositionSources(started, [...sources, heldOutRegistration], store, { storageRoot: snapshotsRoot });
    const persisted = await store.loadRunStatus(started.run_id);

    expect(report.added_framework_ids).toEqual([heldOutFramework.framework_id]);
    expect(report.added_skill_ids.length).toBeGreaterThan(0);
    expect(report.added_skill_ids.every((skillId: string) => skillId.startsWith("skill:held-out:"))).toBe(true);
    expect(report.status).toMatchObject({ stage: "S00", status: "awaiting_judgment", run_revision: report.run_revision });
    expect(persisted).toMatchObject({
      run_revision: report.run_revision,
      sources: report.status.sources,
      stage_roots: report.status.stage_roots,
      status: "awaiting_judgment",
    });
  });

  it("starts from two local snapshots with only S00, then keeps seven of eight skills pending after a protocol replay", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-empty-state-"));
    temporaryRoots.push(root);
    const groundTruth = JSON.parse(await readFile(join(fixtureDirectory, "ground-truth.json"), "utf8")) as {
      sources: Array<{ key: string; framework_id: string; framework_slug: string; aliases: string[] }>;
      expected_inventory: { source_skill_count_each: number; total_skill_count: number; candidate_starts_empty: boolean };
      assets: Array<{ path: string; kind: string; mode?: string }>;
      malformed_declaration: { path: string };
      submission_fixture: { path: string; label: string; resolved_scope_count: number; remaining_scope_count: number };
    };
    const snapshotsRoot = join(root, "snapshot-storage");
    const analysisRoot = join(root, "analysis");
    const sources = await createLocalSnapshots(root, snapshotsRoot, groundTruth.sources);
    const requestPath = join(root, "compose-request.json");
    await writeFile(requestPath, JSON.stringify({
      sources,
      base_generation: "empty",
      task_domain_policy: "synthetic fixture for protocol and empty-state behavior only",
      out_dir: analysisRoot,
    }, null, 2));

    const started = await labApi.runEvolutionLabCli(
      ["compose", "start", "--request", requestPath, "--out", analysisRoot, "--json"],
      { cwd: root, storageRoot: snapshotsRoot },
    );
    expect(started.exitCode).toBe(0);
    const startEnvelope = JSON.parse(started.stdout) as { status: string; data: Record<string, any> };
    expect(startEnvelope.status).toBe("success");
    const initial = startEnvelope.data;

    expect(initial).toMatchObject({
      stage: "S00",
      status: "awaiting_judgment",
      run_complete: false,
      approval_state: "unapproved",
      activation_state: "inactive",
      base_generation: "empty",
    });
    expect(Object.keys(initial.stage_roots)).toEqual(["S00"]);
    expect(initial.stage_roots.S00).toMatch(/^[a-f0-9]{64}$/);
    expect(initial.pending_obligations).toHaveLength(groundTruth.expected_inventory.total_skill_count);
    expect(initial.next_request.stage).toBe("S01");
    expect(initial.next_request.scope).toHaveLength(groundTruth.expected_inventory.total_skill_count);
    expect(initial.next_request.pending_keys).toEqual(initial.next_request.scope);
    for (const seededState of ["atoms", "classes", "thread", "routes", "navigation_projection"]) {
      expect(initial).not.toHaveProperty(seededState);
    }

    const sourceA = initial.inventories[groundTruth.sources[0]!.framework_id];
    const sourceB = initial.inventories[groundTruth.sources[1]!.framework_id];
    expect(sourceA.skills_count).toBe(groundTruth.expected_inventory.source_skill_count_each);
    expect(sourceB.skills_count).toBe(groundTruth.expected_inventory.source_skill_count_each);
    expect(sourceA.skills).toHaveLength(groundTruth.expected_inventory.source_skill_count_each);
    expect(sourceB.skills).toHaveLength(groundTruth.expected_inventory.source_skill_count_each);
    expect(sourceA.files.map((file: { path: string }) => file.path)).toContain(groundTruth.malformed_declaration.path.replace("source-a/", ""));
    expect(sourceA.exclusions.map((file: { path: string }) => file.path)).toContain(groundTruth.malformed_declaration.path.replace("source-a/", ""));

    // The start result has only the inventory root: no accepted IR, classes, Thread,
    // routes, or navigation projection are supplied by this fixture.
    expect(initial.stage_roots).not.toHaveProperty("S01");
    expect(initial.stage_roots).not.toHaveProperty("S03");
    expect(initial.stage_roots).not.toHaveProperty("S04");
    expect(initial.stage_roots).not.toHaveProperty("S09");
    expect(initial.stage_roots).not.toHaveProperty("S10");
    expect(groundTruth.expected_inventory.candidate_starts_empty).toBe(true);

    const prepared = await labApi.runEvolutionLabCli(
      ["compose", "prepare", "--run", initial.run_id, "--stage", "S01", "--out", analysisRoot, "--json"],
      { cwd: root, storageRoot: snapshotsRoot },
    );
    expect(prepared.exitCode).toBe(0);
    const preparedEnvelope = JSON.parse(prepared.stdout) as { status: string; data: { request: { request_id: string; run_id: string; scope: string[] }; evidence_chunks: Record<string, { path: string; framework_id: string; commit_sha: string; file_hash: string; sections: Array<{ span: { path: string; file_hash: string; byte_range: [number, number] } }> }> } };
    expect(preparedEnvelope.status).toBe("success");
    expect(preparedEnvelope.data.request.scope).toHaveLength(8);
    expect(Object.keys(preparedEnvelope.data.evidence_chunks)).toHaveLength(8);

    const replayFixture = JSON.parse(await readFile(join(fixtureDirectory, groundTruth.submission_fixture.path), "utf8")) as {
      fixture_label: string;
      evidence_class: string;
      live_semantic_acceptance: boolean;
      live_host_evidence: boolean;
      skill_path: string;
      atom_dimension: string;
      atom_statement: string;
      obligation_statement: string;
      rationale: string;
    };
    const firstChunk = Object.entries(preparedEnvelope.data.evidence_chunks)
      .map(([skillId, chunk]) => ({ skillId, chunk }))
      .find(({ chunk }) => chunk.path === replayFixture.skill_path);
    if (!firstChunk) throw new Error(`Missing replay target ${replayFixture.skill_path}`);
    const chunk = firstChunk.chunk;
    const sourceSpan = chunk.sections[0]?.span;
    if (!sourceSpan) throw new Error(`Replay target ${replayFixture.skill_path} has no source section`);
    const submission: WorkSubmission = {
      request_id: preparedEnvelope.data.request.request_id,
      run_id: preparedEnvelope.data.request.run_id,
      kind: "atomization",
      submitter_id: "fixture:shared-core-empty-state:protocol-replay",
      rationale: replayFixture.rationale,
      evidence_refs: [`replay-fixture://shared-core-empty-state/${groundTruth.submission_fixture.path}`],
      fixture_evidence: {
        label: replayFixture.fixture_label,
        evidence_class: replayFixture.evidence_class,
        live_semantic_acceptance: replayFixture.live_semantic_acceptance,
        live_host_evidence: replayFixture.live_host_evidence,
      },
      verdicts: {
        [firstChunk.skillId]: {
          skill_id: firstChunk.skillId,
          atoms: [{
            ref: "atom:fixture:protocol-replay:inspect-context",
            dimension: replayFixture.atom_dimension,
            normative_statement: replayFixture.atom_statement,
            spans: [sourceSpan],
            origin: "source",
          }],
          obligations: [{
            ref: "ob:fixture:protocol-replay:retain-inspection-evidence",
            skill_membership: firstChunk!.skillId,
            normative_statement: replayFixture.obligation_statement,
            spans: [sourceSpan],
            strength: "mandatory",
          }],
          relationships: [],
        },
      },
    };
    expect(submission.request_id).toBe(preparedEnvelope.data.request.request_id);
    expect(submission.run_id).toBe(initial.run_id);
    expect(submission.evidence_refs[0]).toMatch(/^replay-fixture:\/\//);

    const submissionPath = join(root, "request-bound-replay.json");
    await writeFile(submissionPath, JSON.stringify(submission, null, 2));
    const submitted = await labApi.runEvolutionLabCli(
      ["compose", "submit", "--run", initial.run_id, "--submission", submissionPath, "--out", analysisRoot, "--json"],
      { cwd: root, storageRoot: snapshotsRoot },
    );
    expect(submitted.exitCode).toBe(0);
    const submitEnvelope = JSON.parse(submitted.stdout) as { status: string; data: { resolved_keys: string[]; pending_keys: string[]; stage_status: string; completion_report: { run_complete: boolean; approval_state: string; activation_state: string; requirements: { R02: { satisfied: boolean } } } } };
    expect(submitEnvelope.status).toBe("success");
    expect(submitEnvelope.data.resolved_keys).toEqual([firstChunk.skillId]);
    expect(submitEnvelope.data.resolved_keys).toHaveLength(groundTruth.submission_fixture.resolved_scope_count);
    expect(submitEnvelope.data.pending_keys).toHaveLength(groundTruth.submission_fixture.remaining_scope_count);
    expect(submitEnvelope.data.stage_status).toBe("S01_pending");
    expect(submitEnvelope.data.completion_report).toMatchObject({
      run_complete: false,
      approval_state: "unapproved",
      activation_state: "inactive",
      requirements: { R02: { satisfied: false } },
    });

    const statusResult = await labApi.runEvolutionLabCli(
      ["compose", "status", "--run", initial.run_id, "--out", analysisRoot, "--json"],
      { cwd: root, storageRoot: snapshotsRoot },
    );
    const persisted = JSON.parse(statusResult.stdout).data as Record<string, any>;
    expect(persisted.stage).toBe("S00");
    expect(persisted.next_request.pending_keys).toHaveLength(groundTruth.submission_fixture.remaining_scope_count);
    expect(persisted.stage_roots).not.toHaveProperty("S01");
    expect(persisted.stage_roots).not.toHaveProperty("S09");
    expect(persisted.stage_roots).not.toHaveProperty("S10");
    expect(persisted.run_complete).toBe(false);
    expect(persisted.approval_state).toBe("unapproved");
    expect(persisted.activation_state).toBe("inactive");

    const candidateManifest = createGuardedCandidateManifest(labApi);
    const candidateManifestPath = join(root, "guarded-candidate-manifest.json");
    await writeFile(candidateManifestPath, JSON.stringify(candidateManifest, null, 2));
    const candidateOpen = await labApi.runEvolutionLabCli(
      ["nav", "open", "--candidate-manifest", candidateManifestPath, "--json"],
      { cwd: root },
    );
    expect(candidateOpen.exitCode).toBe(1);
    const candidateEnvelope = JSON.parse(candidateOpen.stdout) as { diagnostics: Array<{ code: string; message: string }> };
    expect(candidateEnvelope.diagnostics[0]?.code).toBe("STALE_GENERATION");
    expect(candidateEnvelope.diagnostics[0]?.message).toContain("Candidate output");

    const trustPolicy = {};
    const sealRequestPath = join(root, "incomplete-seal-request.json");
    await writeFile(sealRequestPath, JSON.stringify({
      candidate_manifest: candidateManifest,
      policy_version: "synthetic-protocol-policy-v1",
      policy_digest: "a".repeat(64),
      trust_policy_digest: labApi.computeGenerationTrustPolicyDigest(trustPolicy),
      trust_policy: trustPolicy,
      compiler_versions: { bundles: "fixture", realizations: "fixture", navigation: "fixture" },
      gate_report_ref: "b".repeat(64),
      complete_artifact_manifest: [],
      expected_membership: [],
      physical_membership: [],
      indexed_membership: [],
      artifact_content_base64: {},
    }, null, 2));
    const sealed = await labApi.runEvolutionLabCli(
      ["compose", "seal", "--run", initial.run_id, "--request", sealRequestPath, "--out", analysisRoot, "--json"],
      { cwd: root, storageRoot: snapshotsRoot },
    );
    expect(sealed.exitCode).toBe(3);
    const sealEnvelope = JSON.parse(sealed.stdout) as { status: string; diagnostics: Array<{ message: string }> };
    expect(sealEnvelope.status).toBe("error");
    expect(sealEnvelope.diagnostics[0]?.message).toContain("Cannot seal without current accepted stage root");

    const blockedStatusResult = await labApi.runEvolutionLabCli(
      ["compose", "status", "--run", initial.run_id, "--out", analysisRoot, "--json"],
      { cwd: root, storageRoot: snapshotsRoot },
    );
    const blockedStatus = JSON.parse(blockedStatusResult.stdout).data as Record<string, any>;
    expect(blockedStatus).toMatchObject({ approval_state: "unapproved", activation_state: "inactive", run_complete: false });
    const filesystemCalls: string[] = [];
    const filesystemAdapter = new Proxy({}, {
      get(_target, property) {
        filesystemCalls.push(String(property));
        return () => { throw new Error(`unexpected activation adapter call: ${String(property)}`); };
      },
    });
    await expect(labApi.activateGeneration({}, filesystemAdapter)).rejects.toMatchObject({ code: "PLAN_INVALID" });
    expect(filesystemCalls).toEqual([]);
  });

  it("replays request-bound synthetic submissions from empty S00 through compiled S05 membership", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-empty-s05-replay-"));
    temporaryRoots.push(root);
    const protocolReplay = JSON.parse(await readFile(
      join(fixtureDirectory, "submissions/s05-protocol-replay.json"),
      "utf8",
    )) as Record<string, any>;
    expect(protocolReplay).toMatchObject({
      evidence_class: "synthetic_fixture_only",
      live_semantic_acceptance: false,
      live_host_evidence: false,
      stages: ["S01", "S02", "S03", "S04", "S05"],
    });
    const groundTruth = JSON.parse(await readFile(join(fixtureDirectory, "ground-truth.json"), "utf8")) as {
      sources: Array<{ key: string; framework_id: string; framework_slug: string; aliases: string[] }>;
      evidence_class: string;
      semantic_acceptance: boolean;
      protocol_replay_only: boolean;
    };
    expect(groundTruth).toMatchObject({
      evidence_class: "synthetic_fixture_only",
      semantic_acceptance: false,
      protocol_replay_only: true,
    });

    const snapshotsRoot = join(root, "snapshot-storage");
    const analysisRoot = join(root, "analysis");
    const sources = await createLocalSnapshots(root, snapshotsRoot, groundTruth.sources);
    const store = new labApi.FileAnalysisArtifactStore(analysisRoot);
    const started = await labApi.startComposition({
      sources,
      base_generation: "empty",
      task_domain_policy: "synthetic fixture for request protocol replay only",
      out_dir: analysisRoot,
    }, store, { storageRoot: snapshotsRoot });
    expect(Object.keys(started.stage_roots)).toEqual(["S00"]);
    expect(started.activation_state).toBe("inactive");

    const sourceKeyByFramework = Object.fromEntries(groundTruth.sources.map(({ key, framework_id }) => [framework_id, key]));
    const semanticAtomRefs = new Map<string, string>();
    const aliasesBySkill = new Map<string, string[]>();
    const s01Set = await labApi.prepareStage(started, "S01", store, { storageRoot: snapshotsRoot });
    const s01Verdicts: Record<string, any> = {};
    for (const [skillId, chunk] of Object.entries(s01Set.evidence_chunks) as [string, Record<string, any>][]) {
      const sourceKey = sourceKeyByFramework[chunk.framework_id];
      if (!sourceKey) throw new Error(`Unexpected source framework ${chunk.framework_id}`);
      const skillName = skillId.slice(skillId.lastIndexOf(":") + 1);
      aliasesBySkill.set(skillId, extractSkillAliases(chunk.raw_content));
      const atoms: Array<Record<string, any>> = [];
      for (const section of chunk.sections as Array<{ title: string; span: Record<string, any>; content: string }>) {
        const statements = section.content
          .split(/(?<=[.!?])\s+/)
          .map((statement) => statement.replace(/^\s*#{1,6}\s+/, "").trim())
          .filter((statement) => statement.length > 0);
        for (const [partIndex, statement] of statements.entries()) {
          const sectionKey = slugify(section.title);
          const atomRef = `atom:${skillId}:${sectionKey}:${partIndex + 1}`;
          atoms.push({
            ref: atomRef,
            dimension: "Operations",
            normative_statement: statement,
            canonical_body: statement,
            spans: [section.span],
            origin: "source",
            source_witnesses: [skillId],
          });
          semanticAtomRefs.set(`${sourceKey}:${skillName}:${section.title}:${partIndex}`, atomRef);
        }
      }
      const obligationRef = `ob:${skillId}:fixture-behavior`;
      s01Verdicts[skillId] = {
        skill_id: skillId,
        framework_id: chunk.framework_id,
        atoms,
        obligations: [{
          ref: obligationRef,
          skill_membership: skillId,
          normative_statement: `Synthetic replay obligation: preserve the source behaviors of ${skillId}.`,
          strength: "mandatory",
          spans: (chunk.sections as Array<{ span: Record<string, any> }>).map(({ span }) => span),
        }],
        relationships: [],
      };
    }
    const s01Submission = makeProtocolReplaySubmission(s01Set.request, started.run_id, "atomization", s01Verdicts);
    const s01Result = await labApi.submitStage(started, s01Submission, store);
    expect(s01Result.resolved_keys).toHaveLength(8);
    expect(s01Result.stage_status).toBe("S01_complete");

    const afterS01 = await labApi.getCompositionStatus(started.run_id, store);
    const s01IR = await store.getJson(afterS01.stage_roots.S01);
    const s02Set = await labApi.prepareStage(afterS01, "S02", store, { storageRoot: snapshotsRoot });
    const s02Verdicts: Record<string, any> = {};
    for (const [atomRef, atom] of Object.entries(s01IR.atoms) as [string, any][]) {
      s02Verdicts[atomRef] = {
        atom_ref: atomRef,
        atomicity_judgment: "accepted",
        responsibility_rationale: `Synthetic replay treats ${atomRef} as one source-bounded instruction responsibility.`,
        removal_witness: `Removing ${atomRef} removes its recorded fixture instruction.`,
        within_source_independence: { is_independent: true },
      };
    }
    for (const [obligationRef, obligation] of Object.entries(s01IR.obligations) as [string, any][]) {
      const coveringAtomRefs = s01IR.skills[obligation.skill_membership].atoms.map((atom: { ref: string }) => atom.ref);
      s02Verdicts[obligationRef] = {
        obligation_ref: obligationRef,
        coverage_judgment: "covered",
        covering_atom_refs: coveringAtomRefs,
        disposition: "covered_by_atom",
      };
    }
    const s02Result = await labApi.submitStage(afterS01, makeProtocolReplaySubmission(
      s02Set.request, started.run_id, "basis-audit", s02Verdicts,
    ), store);
    expect(s02Result.stage_status).toBe("advanced");

    const afterS02 = await labApi.getCompositionStatus(started.run_id, store);
    const s03Set = await labApi.prepareStage(afterS02, "S03", store);
    const atomFor = (source: string, skill: string, section: string, part = 0): string => {
      const atomRef = semanticAtomRefs.get(`${source}:${skill}:${section}:${part}`);
      if (!atomRef) throw new Error(`Missing fixture atom ${source}:${skill}:${section}:${part}`);
      return atomRef;
    };
    const equivalentPairs = [
      [atomFor("source-a", "workflow-check", "Inspect the change"), atomFor("source-b", "context-review", "Inspect the change")],
      [atomFor("source-a", "workflow-check", "Validate", 0), atomFor("source-b", "run-validation", "Validate", 0)],
      [atomFor("source-a", "release-note", "Summary", 0), atomFor("source-b", "release-note", "Summary", 0)],
      [atomFor("source-a", "safe-edit", "Preserve"), atomFor("source-b", "safe-edit", "Preserve")],
    ];
    const conflictPair = [atomFor("source-a", "safe-edit", "Mode"), atomFor("source-b", "safe-edit", "Mode")];
    const relationForPair = new Map<string, "IDENTICAL" | "CONFLICT">();
    for (const [left, right] of equivalentPairs) relationForPair.set(canonicalPair(left!, right!), "IDENTICAL");
    relationForPair.set(canonicalPair(conflictPair[0]!, conflictPair[1]!), "CONFLICT");
    const relationVerdicts: Record<string, any> = {};
    for (const cellKey of s03Set.request.scope) {
      const [left, right] = cellKey.slice("cell:".length).split("::");
      if (!left || !right) throw new Error(`Malformed relation cell key ${cellKey}`);
      const relation = relationForPair.get(canonicalPair(left, right)) ?? "INDEPENDENT";
      relationVerdicts[cellKey] = {
        cell_key: cellKey,
        relation,
        rationale: `Synthetic request-bound relation replay: ${relation.toLowerCase()} disposition for this exact cell.`,
      };
    }
    const relationResult = await labApi.submitStage(afterS02, makeProtocolReplaySubmission(
      s03Set.request, started.run_id, "relations", relationVerdicts,
    ), store);
    expect(relationResult.stage_status).toBe("scope_complete");

    const sharedClasses = Object.fromEntries(equivalentPairs.map((members, index) => {
      const classId = `fixture-shared-${index + 1}`;
      return [classId, {
        domain: "shared-fixture-behavior",
        members,
        exemplar_ref: members[0],
        exemplar_rationale: `Synthetic replay selects ${members[0]} as the request-bound shared example.`,
        canonical_definition: {
          normative_statement: `Synthetic replay shared behavior ${index + 1}.`,
          canonical_body: `Synthetic replay shared body ${index + 1}.`,
        },
        disposition_map: Object.fromEntries(members.map((atomRef) => [atomRef, "IDENTICAL"])),
      }];
    }));
    const coreResult = await labApi.submitStage(afterS02, makeProtocolReplaySubmission(
      { ...s03Set.request, request_id: `fixture:${s03Set.request.request_id}:shared-core` },
      started.run_id,
      "shared-core",
      { classes: sharedClasses },
    ), store);
    expect(coreResult.stage_status).toBe("advanced");
    const afterS03 = await labApi.getCompositionStatus(started.run_id, store);
    const acceptedCore = await store.getJson(afterS03.stage_roots.S03);
    expect(Object.keys(acceptedCore.classes)).toHaveLength(equivalentPairs.length);
    expect(acceptedCore.quarantined_atoms).toEqual(expect.arrayContaining(conflictPair));

    const s04Set = await labApi.prepareStage(afterS03, "S04", store);
    const bundleSpecs: Record<string, any> = {};
    const bundleByAtom = new Map<string, string>();
    for (const [classId, sharedClass] of Object.entries(acceptedCore.classes) as [string, any][]) {
      const bundleRef = `bundle:${classId}`;
      const atomRefs = sharedClass.members as string[];
      for (const atomRef of atomRefs) bundleByAtom.set(atomRef, bundleRef);
      bundleSpecs[bundleRef] = makeFixtureBundleSpec(bundleRef, atomRefs, "shared fixture behavior");
    }
    for (const atomRef of Object.keys(s01IR.atoms) as string[]) {
      if (bundleByAtom.has(atomRef)) continue;
      const bundleRef = `bundle:source:${slugify(atomRef)}`;
      bundleByAtom.set(atomRef, bundleRef);
      bundleSpecs[bundleRef] = makeFixtureBundleSpec(bundleRef, [atomRef], "source-bounded fixture behavior");
    }
    const sourceRealizations: Record<string, any> = {};
    for (const [skillId, skill] of Object.entries(s01IR.skills) as [string, any][]) {
      const bundleRefs = [...new Set(skill.atoms.map((atom: { ref: string }) => bundleByAtom.get(atom.ref)))];
      sourceRealizations[skillId] = {
        source_skill_id: skillId,
        ordered_bundle_instances: bundleRefs.map((bundle_ref) => ({ bundle_ref })),
        mode_bindings: {},
        delta_refs: [],
        context_mappings: {},
        aliases: aliasesBySkill.get(skillId) ?? [],
        target_profile: "portable",
        covered_obligations: skill.obligations.map((obligation: { ref: string }) => obligation.ref),
      };
    }
    const s04Submission = makeProtocolReplaySubmission(s04Set.request, started.run_id, "composition", {
      bundle_specs: bundleSpecs,
      modes: {},
      source_realizations: sourceRealizations,
      practice_dispositions: {
        "source-a:local-ledger": {
          action: "preserve",
          rationale: "Synthetic replay keeps this source-only decision-ledger practice scoped to source A.",
        },
      },
      capability_contracts: {},
    });
    const s04Result = await labApi.submitStage(afterS03, s04Submission, store);
    expect(s04Result.stage_status).toBe("advanced");

    const afterS04 = await labApi.getCompositionStatus(started.run_id, store);
    const acceptedComposition = await store.getJson(afterS04.stage_roots.S04);
    expect(acceptedComposition.plan.practice_dispositions["source-a:local-ledger"]).toMatchObject({ action: "preserve" });
    expect(acceptedComposition.plan.practice_dispositions).not.toHaveProperty("source-b:local-ledger");
    const withBundles = await labApi.continueComposition(afterS04, store);
    expect(withBundles.stage_roots.S05_bundles).toMatch(/^[a-f0-9]{64}$/);
    const withRealizations = await labApi.continueComposition(withBundles, store);
    expect(withRealizations.stage_roots.S05_realizations).toMatch(/^[a-f0-9]{64}$/);
    const realizationSet = await store.getJson(withRealizations.stage_roots.S05_realizations);
    expect(Object.keys(realizationSet.realizations).sort()).toEqual(Object.keys(s01IR.skills).sort());
    for (const [left, right] of equivalentPairs) {
      const leftSkillId = left!.slice("atom:".length).split(":").slice(0, 3).join(":");
      const rightSkillId = right!.slice("atom:".length).split(":").slice(0, 3).join(":");
      const commonBundle = bundleByAtom.get(left!);
      expect(commonBundle).toBe(bundleByAtom.get(right!));
      expect(realizationSet.source_memberships[leftSkillId]).toContain(commonBundle);
      expect(realizationSet.source_memberships[rightSkillId]).toContain(commonBundle);
    }
    const workflowSkill = "skill:empty-state-source-a:workflow-check";
    const reviewSkill = "skill:empty-state-source-b:context-review";
    const validationSkill = "skill:empty-state-source-b:run-validation";
    expect(realizationSet.realizations[workflowSkill].aliases).toContain("review");
    expect(realizationSet.realizations[reviewSkill].aliases).toContain("review");
    const overlapBundle = bundleByAtom.get(atomFor("source-a", "workflow-check", "Inspect the change"));
    const operationBundle = bundleByAtom.get(atomFor("source-a", "workflow-check", "Validate"));
    expect(realizationSet.source_memberships[workflowSkill]).toContain(overlapBundle);
    expect(realizationSet.source_memberships[workflowSkill]).toContain(operationBundle);
    expect(realizationSet.source_memberships[reviewSkill]).toContain(overlapBundle);
    expect(realizationSet.source_memberships[reviewSkill]).not.toContain(operationBundle);
    expect(realizationSet.source_memberships[validationSkill]).toContain(operationBundle);
    expect(acceptedCore.atom_dispositions[atomFor("source-a", "workflow-check", "Inspect the change", 1)]).toBe("source_only");
    expect(acceptedCore.atom_dispositions[atomFor("source-b", "context-review", "Inspect the change", 1)]).toBe("source_only");

    const releaseNoteExtensionA = atomFor("source-a", "release-note", "Summary", 1);
    const releaseNoteExtensionB = atomFor("source-b", "release-note", "Summary", 1);
    expect(acceptedCore.atom_dispositions[releaseNoteExtensionA]).toBe("source_only");
    expect(acceptedCore.atom_dispositions[releaseNoteExtensionB]).toBe("source_only");
    expect(bundleByAtom.get(releaseNoteExtensionA)).not.toBe(bundleByAtom.get(releaseNoteExtensionB));
    expect(bundleByAtom.get(atomFor("source-a", "safe-edit", "Mode"))).not.toBe(
      bundleByAtom.get(atomFor("source-b", "safe-edit", "Mode")),
    );
    const finalStatus = await labApi.getCompositionStatus(started.run_id, store);
    expect(finalStatus).toMatchObject({ stage: "S05", run_complete: false, approval_state: "unapproved", activation_state: "inactive" });
    expect(finalStatus.stage_roots).not.toHaveProperty("S06");
    expect(finalStatus.stage_roots).not.toHaveProperty("S07");

    const s06Request = labApi.prepareSemanticFidelityRequest(finalStatus, realizationSet);
    const uncertainVerdicts = Object.fromEntries(s06Request.scope.map((skillId: string) => [skillId, {
      skill_id: skillId,
      framework_id: realizationSet.realizations[skillId]?.framework_id ?? "fixture-source",
      verdict: "uncertain",
      aspects: { meaning_equivalent: false, behavior_equivalent: false, constraints_equivalent: false },
      rationale: "Synthetic protocol replay leaves this source fidelity judgment unresolved.",
      uncertainty: 1,
    }]));
    const s06Submission = makeProtocolReplaySubmission(
      s06Request, finalStatus.run_id, "realization-fidelity", uncertainVerdicts,
      "submissions/source-fidelity-uncertain-protocol-replay.json",
    );
    const validatedS06 = labApi.validateSemanticFidelitySubmission(s06Request, s06Submission);
    expect(validatedS06).toMatchObject({ valid: true, errors: [] });
    expect(Object.values(validatedS06.verdicts).every((verdict: any) => verdict.verdict === "uncertain")).toBe(true);
    expect(finalStatus.approval_state).toBe("unapproved");
    expect(finalStatus.activation_state).toBe("inactive");
  });

  it("preserves the ground-truth relation witnesses, aliases, malformed declaration, and assets in sealed snapshots", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-empty-assets-"));
    temporaryRoots.push(root);
    const snapshotsRoot = join(root, "snapshot-storage");
    const groundTruth = JSON.parse(await readFile(join(fixtureDirectory, "ground-truth.json"), "utf8")) as {
      sources: Array<{ key: string; framework_id: string; framework_slug: string; aliases: string[] }>;
      assets: Array<{ path: string; kind: string; mode?: string }>;
    };
    const sources = await createLocalSnapshots(root, snapshotsRoot, groundTruth.sources);

    const archives = new Map<string, Map<string, Buffer>>();
    for (const asset of groundTruth.assets) {
      const [sourceKey, ...relativeParts] = asset.path.split("/");
      const source = groundTruth.sources.find((candidate) => candidate.key === sourceKey);
      expect(source).toBeDefined();
      const registration = sources.find((candidate) => candidate.framework_id === source!.framework_id);
      expect(registration).toBeDefined();
      const archiveRoot = join(snapshotsRoot, "snapshots", registration!.framework_id, registration!.commit_sha);
      const manifest = JSON.parse(await readFile(join(archiveRoot, "snapshot-manifest.json"), "utf8")) as SnapshotManifest;
      const relativePath = relativeParts.join("/");
      const entry = manifest.files.find((file: { path: string }) => file.path === relativePath);
      expect(entry, `${asset.path} must be in the sealed snapshot manifest`).toBeDefined();
      if (asset.mode) expect(entry!.git_mode).toBe(asset.mode);
      const archived = await labApi.readSnapshotArchiveFiles(join(archiveRoot, "source.tar"), manifest);
      archives.set(sourceKey!, archived);
      expect(archived.has(relativePath), `${asset.path} must be present in the sealed archive`).toBe(true);
      if (asset.kind === "binary_asset") {
        expect(archived.get(relativePath)).toEqual(Buffer.from([0, 255, 65, 82, 73, 0, 68, 10]));
      }
    }

    const text = (sourceKey: string, path: string): string => {
      const bytes = archives.get(sourceKey)?.get(path);
      if (!bytes) throw new Error(`Fixture archive is missing ${sourceKey}/${path}`);
      return bytes.toString("utf8");
    };
    const sourceAWorkflow = text("source-a", "skills/workflow-check/SKILL.md");
    const sourceBReview = text("source-b", "skills/context-review/SKILL.md");
    const sourceBValidation = text("source-b", "skills/run-validation/SKILL.md");
    expect(sourceAWorkflow).toContain("Check the requested result against the current workspace before you edit.");
    expect(sourceBReview).toContain("First reconcile the task's intended result with the files already present.");
    expect(sourceAWorkflow).toContain("Run `./scripts/verify.sh`");
    expect(sourceBValidation).toContain("Run the scoped validation command and preserve its failure output.");
    expect(sourceAWorkflow).toContain("  - review\n");
    expect(sourceBReview).toContain("  - review\n");
    expect(text("source-a", "skills/safe-edit/SKILL.md")).toContain("unless the requester explicitly authorizes the edit");
    expect(text("source-b", "skills/safe-edit/SKILL.md")).toContain("editing is allowed by default");
    expect(text("source-a", "skills/release-note/SKILL.md")).toContain("decision rationale and a rollback note");
    expect(text("source-b", "skills/release-note/SKILL.md")).toContain("user impact and the validation result");
    expect(text("source-a", "skills/local-ledger/SKILL.md")).toContain(".notes/change-ledger.md");
    expect(text("source-a", "skills/workflow-check/declaration.yaml")).toContain("aliases: [review, preflight");
    expect(archives.get("source-a")?.get("skills/workflow-check/scripts/verify.sh")?.toString("utf8"))
      .toContain("synthetic fixture checker");
    expect(archives.get("source-b")?.get("skills/release-note/templates/release-note.md")?.toString("utf8"))
      .toContain("{{validation_result}}");
  });
});

function makeProtocolReplaySubmission(
  request: Record<string, any>,
  runId: string,
  kind: string,
  verdicts: Record<string, unknown>,
  fixturePath = "submissions/s05-protocol-replay.json",
) {
  return {
    request_id: request.request_id,
    run_id: runId,
    kind,
    submitter_id: "fixture:shared-core-empty-state:protocol-replay",
    verdicts,
    rationale: "Synthetic request-bound protocol replay only; this is not live semantic or host evidence.",
    evidence_refs: [`replay-fixture://shared-core-empty-state/${fixturePath}`],
    fixture_evidence: {
      label: "Synthetic request-bound protocol replay; not live semantic acceptance or host evidence.",
      evidence_class: "synthetic_fixture_only",
      live_semantic_acceptance: false,
      live_host_evidence: false,
    },
  };
}

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function canonicalPair(left: string, right: string): string {
  return [left, right].sort().join("::");
}

function makeFixtureBundleSpec(bundleRef: string, atomRefs: string[], claimLabel: string) {
  return {
    bundle_ref: bundleRef,
    single_responsibility_claim: `Synthetic protocol fixture bundle for ${claimLabel}; no live capability is asserted.`,
    entry_operation: "apply_fixture_instruction",
    atom_instance_refs: atomRefs,
    typed_contracts: { inputs: {}, outputs: {} },
    capability_metadata: {
      task_type: "synthetic-fixture-replay",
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
    alias!.trim().replace(/^['"]|['"]$/g, ""),
  );
}

async function createLocalSnapshots(
  root: string,
  storageRoot: string,
  sourceSpecs: Array<{ key: string; framework_id: string; framework_slug: string; aliases: string[] }>,
) {
  const sources = [];
  for (const source of sourceSpecs) {
    const repository = join(root, "repositories", source.key);
    await mkdir(dirname(repository), { recursive: true });
    await mkdir(repository, { recursive: true });
    runGit(repository, ["init", "--bare", repository]);
    const treeSha = await writeFixtureTree(repository, join(fixtureDirectory, source.key));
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
    await labApi.syncFrameworkSnapshot(framework, { storageRoot });
    sources.push({
      framework_id: source.framework_id,
      framework_slug: source.framework_slug,
      repository_locator: `local-fixture:${source.key}`,
      commit_sha: commitSha,
      registered_aliases: source.aliases,
    });
  }
  return sources;
}

async function writeFixtureTree(repository: string, directory: string): Promise<string> {
  const entries = await readdir(directory, { withFileTypes: true });
  const treeRecords: Array<{ name: string; mode: string; type: "blob" | "tree"; objectId: string }> = [];
  for (const entry of entries) {
    const entryPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      treeRecords.push({
        name: entry.name,
        mode: "040000",
        type: "tree",
        objectId: await writeFixtureTree(repository, entryPath),
      });
      continue;
    }

    const fileBytes = await readFile(entryPath);
    const objectId = runGit(repository, ["hash-object", "-w", "--stdin", "--path", entry.name], fileBytes).trim();
    const executable = (await stat(entryPath)).mode & 0o111;
    treeRecords.push({
      name: entry.name,
      mode: executable ? "100755" : "100644",
      type: "blob",
      objectId,
    });
  }

  treeRecords.sort((left, right) => left.name.localeCompare(right.name));
  const input = Buffer.concat(treeRecords.map((entry) =>
    Buffer.from(`${entry.mode} ${entry.type} ${entry.objectId}\t${entry.name}\0`, "utf8"),
  ));
  return runGit(repository, ["mktree", "-z"], input).trim();
}

function createGuardedCandidateManifest(api: Record<string, any>): Record<string, any> {
  const outputDigests = {};
  const expectedOutputs = [".agents/skills/ariadne-navigator/SKILL.md"];
  return api.AcceptedNavigationOwnershipManifestSchema.parse({
    schema_version: "1.0.0",
    candidate: true,
    approval_status: "unapproved",
    host_pilot: "pending",
    generation_seal: "pending",
    renderer_version: api.ACCEPTED_NAVIGATION_PROJECTION_VERSION,
    projection_input_root: "c".repeat(64),
    artifact_set_root: api.acceptedNavigationArtifactSetRoot(outputDigests),
    input_stages: ["S04", "S05", "S06", "S09"].map((stage) => ({
      stage,
      input_root: "d".repeat(64),
      input_identity: `synthetic-protocol-fixture:${stage}`,
      output_digests: {},
    })),
    namespace_provenance: {
      declared_overlays: [],
      inventory_digest: "e".repeat(64),
      existing_skill_slugs: [],
    },
    expected_outputs: expectedOutputs,
    output_digests: outputDigests,
  });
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
