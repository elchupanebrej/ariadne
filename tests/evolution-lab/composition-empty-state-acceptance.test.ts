import { execFileSync } from "node:child_process";
import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { readSnapshotArchiveFiles } from "../../src/evolution-lab/index.js";
import { runEvolutionLabCli } from "../../src/evolution-lab/cli/runner.js";
import { syncFrameworkSnapshot } from "../../src/evolution-lab/ingestion/snapshot-ingestion.js";
import type { SnapshotManifest } from "../../src/evolution-lab/ingestion/manifest.js";
import type { FrameworkSourceConfig } from "../../src/evolution-lab/registry/schema.js";
import type { WorkSubmission } from "../../src/evolution-lab/composition/types.js";
import { makeSyntheticCompositionRootWritable } from "./helpers/synthetic-composition-sources.js";

const fixtureDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "../fixtures/shared-core-empty-state");
const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map(async (root) => {
    await makeSyntheticCompositionRootWritable(root);
    await rm(root, { recursive: true, force: true });
  }));
});

describe("empty-state shared-core acceptance fixture", () => {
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

    const started = await runEvolutionLabCli(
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

    const prepared = await runEvolutionLabCli(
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
    const submitted = await runEvolutionLabCli(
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

    const statusResult = await runEvolutionLabCli(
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
      const entry = manifest.files.find((file) => file.path === relativePath);
      expect(entry, `${asset.path} must be in the sealed snapshot manifest`).toBeDefined();
      if (asset.mode) expect(entry!.git_mode).toBe(asset.mode);
      const archived = await readSnapshotArchiveFiles(join(archiveRoot, "source.tar"), manifest);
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
  });
});

async function createLocalSnapshots(
  root: string,
  storageRoot: string,
  sourceSpecs: Array<{ key: string; framework_id: string; framework_slug: string; aliases: string[] }>,
) {
  const sources = [];
  for (const source of sourceSpecs) {
    const repository = join(root, "repositories", source.key);
    await mkdir(dirname(repository), { recursive: true });
    await cp(join(fixtureDirectory, source.key), repository, { recursive: true });
    runGit(repository, ["init", "--initial-branch=main"]);
    runGit(repository, ["config", "user.email", "fixture@example.test"]);
    runGit(repository, ["config", "user.name", "Empty-State Fixture"]);
    runGit(repository, ["add", "--all"]);
    runGit(repository, ["commit", "--no-gpg-sign", "-m", `Add ${source.key} empty-state fixture`]);
    const commitSha = runGit(repository, ["rev-parse", "HEAD"]).trim();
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
      repository_locator: `local-fixture:${source.key}`,
      commit_sha: commitSha,
      registered_aliases: source.aliases,
    });
  }
  return sources;
}

function runGit(repository: string, args: string[]): string {
  const fixedDate = "2026-10-21T00:00:00.000Z";
  return execFileSync("git", args, {
    cwd: repository,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_DATE: fixedDate,
      GIT_COMMITTER_DATE: fixedDate,
    },
  });
}
