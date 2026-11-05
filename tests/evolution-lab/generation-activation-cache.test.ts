import { chmod, cp, lstat, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NAVIGATION_PROJECTION_PATHS } from "../../src/evolution-lab/navigation/accepted-thread-projection.js";
import { openCandidateManifest } from "../../src/evolution-lab/navigation/host-runtime.js";
import { FileAnalysisArtifactStore } from "../../src/evolution-lab/composition/store.js";
import { canonicalSerialize } from "../../src/evolution-lab/composition/canonical-serialization.js";
import { createTrustedEvidenceRevocationRegistry } from "../../src/evolution-lab/composition/trial-receipts.js";
import { TRUSTED_EVIDENCE_REVOCATION_REGISTRY_FILE } from "../../src/evolution-lab/composition/types.js";
import {
  activateGeneration,
  clearExpectedMaterializationCache,
  planActivation,
  qualifyActivationFilesystem,
  qualifyTrustedGenerationStorageRoot,
  type TrustedGenerationStorageRoot,
} from "../../src/evolution-lab/composition/generation-activation.js";
import {
  makeSyntheticTrustedHostPilot,
  prepareSealCandidate,
  seedSyntheticAcceptedComparisonClosure,
  syntheticCurrentSealEvidence,
} from "./fixtures/synthetic-generation-approval.js";
import { createPersistedAcceptedRun } from "./fixtures/persisted-accepted-run.js";

const { resolveCalls } = vi.hoisted(() => ({ resolveCalls: [] as string[] }));

vi.mock("../../src/evolution-lab/composition/generation-seal.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/evolution-lab/composition/generation-seal.js")>();
  return {
    ...actual,
    resolveApprovedGeneration: vi.fn(async (generationId: string, generationRoot: string) => {
      resolveCalls.push(`${generationRoot}:${generationId}`);
      return actual.resolveApprovedGeneration(generationId, generationRoot);
    }),
  };
});

interface SourceGeneration {
  generation_id: string;
  generation_root: string;
  artifact_store: FileAnalysisArtifactStore;
}

async function removeFixtureTree(path: string): Promise<void> {
  const info = await lstat(path).catch((error: unknown) => {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return null;
    throw error;
  });
  if (!info || info.isSymbolicLink()) return;
  if (info.isDirectory()) {
    await chmod(path, 0o700);
    for (const entry of await readdir(path)) await removeFixtureTree(join(path, entry));
  } else {
    await chmod(path, 0o600);
  }
}

async function createApprovedGeneration(root: string): Promise<SourceGeneration> {
  const workRoot = join(root, "cache-work");
  await mkdir(workRoot, { recursive: true });
  const fixture = await seedSyntheticAcceptedComparisonClosure(
    await createPersistedAcceptedRun({
      root: join(root, "shared-accepted-run"),
      base_generation: "activation-cache-fixture",
    }),
  );
  const candidate = await prepareSealCandidate(fixture, workRoot, { existing_skill_slugs: [] });
  const hostCandidateRoot = join(workRoot, "host-candidate");
  for (const output of candidate.rebuilt.outputs) {
    const destination = join(hostCandidateRoot, output.path);
    await mkdir(dirname(destination), { recursive: true });
    const bytes = output.content_base64 === undefined
      ? Buffer.from(output.content ?? "", "utf8")
      : Buffer.from(output.content_base64, "base64");
    await writeFile(destination, bytes, { mode: output.executable ? 0o755 : 0o644 });
    if (output.executable) await chmod(destination, 0o755);
  }
  const hostOpened = await openCandidateManifest(join(hostCandidateRoot, NAVIGATION_PROJECTION_PATHS.generationManifest));
  const hostPilot = await makeSyntheticTrustedHostPilot(hostOpened, fixture.store);
  const sealEvidence = await syntheticCurrentSealEvidence(fixture.run_id, fixture.store, hostPilot);
  const generationRoot = join(root, "sealed");
  const { sealGeneration } = await import("../../src/evolution-lab/composition/generation-seal.js");
  const approval = await sealGeneration({
    run_id: fixture.run_id,
    candidate_manifest: candidate.candidateManifest,
    snapshot_root: fixture.snapshot_root,
    generation_root: generationRoot,
    host_pilot: hostPilot,
    ...sealEvidence,
    passthrough_skill_slugs: candidate.input.existing_skill_slugs,
  }, fixture.store);
  return { generation_id: approval.generation_id, generation_root: generationRoot, artifact_store: fixture.store };
}

describe("process-local generation cache", () => {
  let root: string;
  let generation: SourceGeneration;
  let storage: TrustedGenerationStorageRoot;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "ariadne-generation-cache-"));
    generation = await createApprovedGeneration(root);
    await writeFile(
      join(root, TRUSTED_EVIDENCE_REVOCATION_REGISTRY_FILE),
      canonicalSerialize(createTrustedEvidenceRevocationRegistry([])),
    );
    storage = await qualifyTrustedGenerationStorageRoot(root, generation.artifact_store);
  }, 360_000);

  afterAll(async () => {
    await removeFixtureTree(root);
    await rm(root, { recursive: true, force: true });
  }, 360_000);

  it("resolves once per generation root and id across plan and activation", async () => {
    clearExpectedMaterializationCache();
    resolveCalls.length = 0;
    const workspaceRoot = join(root, "workspace-a");
    await mkdir(workspaceRoot, { recursive: true });
    const filesystem = await qualifyActivationFilesystem(workspaceRoot);
    const plan = await planActivation({
      generation_id: generation.generation_id,
      generation_root: generation.generation_root,
      workspace_root: workspaceRoot,
      expected_active: null,
      filesystem,
      storage,
    });
    const sourceRoot = `${resolve(generation.generation_root)}:${generation.generation_id}`;
    expect(resolveCalls.filter((call) => call === sourceRoot)).toHaveLength(1);
    await activateGeneration(plan, filesystem, storage);
    expect(resolveCalls.filter((call) => call === sourceRoot)).toHaveLength(1);
  }, 360_000);

  it("keys the cache by generation root as well as generation id", async () => {
    clearExpectedMaterializationCache();
    resolveCalls.length = 0;
    const copiedRoot = join(root, "copied-generations");
    await cp(generation.generation_root, copiedRoot, { recursive: true });
    await mkdir(join(root, "workspace-b"), { recursive: true });
    const filesystem = await qualifyActivationFilesystem(join(root, "workspace-b"));
    const base = {
      generation_id: generation.generation_id,
      workspace_root: join(root, "workspace-b"),
      expected_active: null,
      filesystem,
      storage,
    };
    await planActivation({ ...base, generation_root: generation.generation_root });
    await planActivation({ ...base, generation_root: copiedRoot });
    expect(resolveCalls).toHaveLength(2);
    expect(new Set(resolveCalls).size).toBe(2);
  }, 360_000);
});
