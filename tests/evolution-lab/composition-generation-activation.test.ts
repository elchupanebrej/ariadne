import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ActivationAuthorityError,
  activateGeneration,
  activationIntentPath,
  computeNamespacePassthroughDigest,
  pinActiveGeneration,
  pinGeneration,
  planActivation,
  readPinnedArtifact,
  recoverActivation,
  rollbackGeneration,
  type ActivationCapabilityReceipt,
  type ActivationIntent,
  type ActivationLock,
  type ActivationPlan,
  type ActivationProcessIdentity,
  type ActivationReceipt,
  type MaterializedArtifact,
  type QualifiedFilesystemAdapter,
  type WorkspaceInventory,
  type WorkspaceObservation,
} from "../../src/evolution-lab/composition/activation-authority.js";
import type { ApprovedGeneration, CompleteArtifact } from "../../src/evolution-lab/composition/generation.js";
import { computeCanonicalDigest, computeRawDigest } from "../../src/evolution-lab/composition/canonical-serialization.js";
import { activateGeneration as publicActivateGeneration } from "../../src/evolution-lab/index.js";

const D = (value: string) => computeRawDigest(Buffer.from(value));
const EMPTY_DIGEST = computeRawDigest(Buffer.alloc(0));
const CURRENT_PROCESS = { pid: 4123, process_start_id: "proc-start-current" } as const;

function makePassthroughManifest(entries: Array<{
  path: string;
  kind: "directory" | "file" | "symlink";
  mode: number;
  digest: string;
  link_target?: string;
}>, rootMode = 0o755) {
  const payload = { schema_version: "1.0.0" as const, root_mode: rootMode, entries };
  return { ...payload, digest: computeNamespacePassthroughDigest(payload) };
}

describe("generation activation authority", () => {
  it("exports the supported activation seam through the evolution-lab API", () => {
    expect(publicActivateGeneration).toBe(activateGeneration);
  });

  it("activates a verified immutable closure through one guarded pointer replacement", async () => {
    const f = await fixture();
    const plan = planActivation(f.generation, f.base.generation_ref, f.workspace);

    const receipt = await activateGeneration(plan, f.fs);

    expect(receipt).toMatchObject({
      operation: "activate",
      previous_active: f.base.generation_ref,
      active_generation: f.generation.generation_ref,
      commit_point: "atomic-active-pointer-replacement",
      durability_claim: "flush-only",
      audit_repair_pending: false,
    });
    expect(f.fs.activePointer).toBe(f.generation.generation_ref);
    expect(f.fs.pointerSwapCount).toBe(1);
    expect((await f.fs.readMaterializedGeneration(f.fs.generationPath(f.generation)))?.map(({ path }) => path).sort()).toEqual(
      f.generation.complete_artifact_manifest.map(({ path }) => path).sort(),
    );
  });

  it("rejects in-place cutover and unqualified filesystem capabilities during planning", async () => {
    const f = await fixture();
    expect(() => planActivation(f.generation, f.base.generation_ref, { ...f.workspace, mode: "in-place" })).toThrowError(
      expect.objectContaining({ code: "IN_PLACE_CUTOVER_GATED" }),
    );
    expect(() => planActivation(f.generation, f.base.generation_ref, {
      ...f.workspace,
      capability_receipt: { ...f.workspace.capability_receipt, atomic_rename: false },
    })).toThrowError(expect.objectContaining({ code: "FILESYSTEM_UNQUALIFIED" }));
    expect(() => planActivation(f.generation, f.base.generation_ref, {
      ...f.workspace,
      capability_receipt: {
        ...f.workspace.capability_receipt,
        persistence_tested: "not-tested",
        durability_claim: "power-loss",
      },
    })).toThrowError(expect.objectContaining({ code: "DURABILITY_CLAIM_UNPROVEN" }));
  });

  it("blocks when runtime requalification no longer matches the planned adapter receipt", async () => {
    const f = await fixture();
    f.fs.capabilityOverride = { ...f.workspace.capability_receipt, symlinks: false };
    const plan = planActivation(f.generation, f.base.generation_ref, f.workspace);

    await expect(activateGeneration(plan, f.fs)).rejects.toMatchObject({ code: "CAPABILITY_CHANGED" });
    expect(f.fs.materializeCount).toBe(0);
    expect(f.fs.activePointer).toBe(f.base.generation_ref);
  });

  it("validates discovery passthrough link metadata before planning", async () => {
    const f = await fixture();
    const unsafePassthrough = makePassthroughManifest([
      { path: "host-owned", kind: "directory", mode: 0o755, digest: EMPTY_DIGEST },
      {
        path: "host-owned/escape",
        kind: "symlink",
        mode: 0o777,
        digest: D("../../../../outside"),
        link_target: "../../../../outside",
      },
    ]);
    const workspace = {
      ...f.workspace,
      namespace_passthrough_manifest: unsafePassthrough,
      namespace_passthrough_digest: unsafePassthrough.digest,
    };

    expect(() => planActivation(f.generation, f.base.generation_ref, workspace)).toThrowError(
      expect.objectContaining({ code: "PLAN_INVALID" }),
    );
  });

  it.each([
    ["materialize", "MATERIALIZATION_FAILED"],
    ["flush", "FLUSH_FAILED"],
    ["before-pointer", "PRE_SWAP_FAILED"],
  ] as const)("preserves the prior active generation on a %s failure", async (fault, code) => {
    const f = await fixture();
    f.fs.fault = fault;
    const plan = planActivation(f.generation, f.base.generation_ref, f.workspace);

    await expect(activateGeneration(plan, f.fs)).rejects.toMatchObject({ code });
    expect(f.fs.activePointer).toBe(f.base.generation_ref);
    expect(f.fs.pointerSwapCount).toBe(0);
  });

  it.each(["after-pointer", "receipt"] as const)("reports actual new-pointer truth after a %s fault and lets recovery finish the audit", async (fault) => {
    const f = await fixture();
    f.fs.fault = fault;
    const plan = planActivation(f.generation, f.base.generation_ref, f.workspace);

    const pending = await activateGeneration(plan, f.fs);

    expect(pending.active_generation).toBe(f.generation.generation_ref);
    expect(pending.audit_repair_pending).toBe(true);
    expect(f.fs.activePointer).toBe(f.generation.generation_ref);
    f.fs.fault = undefined;

    const recovered = await recoverActivation(activationIntentPath(plan), f.fs);
    const replayed = await recoverActivation(activationIntentPath(plan), f.fs);
    expect(recovered.audit_repair_pending).toBe(false);
    expect(replayed).toEqual(recovered);
    expect(f.fs.pointerSwapCount).toBe(1);
  });

  it("reports new active truth as pending when requalification is unavailable during recovery", async () => {
    const f = await fixture();
    f.fs.fault = "after-pointer";
    const plan = planActivation(f.generation, f.base.generation_ref, f.workspace);
    const pending = await activateGeneration(plan, f.fs);
    expect(pending.audit_repair_pending).toBe(true);

    f.fs.fault = undefined;
    f.fs.capabilityOverride = { ...f.workspace.capability_receipt, atomic_rename: false };
    const stillActive = await recoverActivation(activationIntentPath(plan), f.fs);
    expect(stillActive.active_generation).toBe(f.generation.generation_ref);
    expect(stillActive.audit_repair_pending).toBe(true);
    expect(f.fs.activePointer).toBe(f.generation.generation_ref);

    f.fs.capabilityOverride = undefined;
    const repaired = await recoverActivation(activationIntentPath(plan), f.fs);
    expect(repaired.audit_repair_pending).toBe(false);
  });

  it("recovers a verified pre-swap intent by inspecting pointer truth and is idempotent", async () => {
    const f = await fixture();
    f.fs.fault = "before-pointer";
    const plan = planActivation(f.generation, f.base.generation_ref, f.workspace);
    await expect(activateGeneration(plan, f.fs)).rejects.toMatchObject({ code: "PRE_SWAP_FAILED" });
    expect(f.fs.activePointer).toBe(f.base.generation_ref);

    f.fs.fault = undefined;
    const recovered = await recoverActivation(activationIntentPath(plan), f.fs);
    const swapCount = f.fs.pointerSwapCount;
    const replayed = await recoverActivation(activationIntentPath(plan), f.fs);
    expect(recovered.active_generation).toBe(f.generation.generation_ref);
    expect(recovered.audit_repair_pending).toBe(false);
    expect(replayed).toEqual(recovered);
    expect(f.fs.pointerSwapCount).toBe(swapCount);
  });

  it("does not steal a lock from a live process and reclaims a dead owner", async () => {
    const f = await fixture();
    const plan = planActivation(f.generation, f.base.generation_ref, f.workspace);
    const lockPath = join(f.workspace.workspace_root, f.workspace.activation_directory, "writer.lock");
    const liveOwner = { pid: 800, process_start_id: "old-but-alive" };
    f.fs.alive.add(processKey(liveOwner));
    f.fs.locks.set(lockPath, {
      schema: "1.0.0",
      token: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      owner: liveOwner,
      activation_id: D("some-old-activation"),
    });

    await expect(activateGeneration(plan, f.fs)).rejects.toMatchObject({ code: "LOCK_HELD" });
    expect(f.fs.locks.has(lockPath)).toBe(true);
    f.fs.alive.delete(processKey(liveOwner));

    const receipt = await activateGeneration(plan, f.fs);
    expect(receipt.active_generation).toBe(f.generation.generation_ref);
  });

  it("serializes competing stale-base activations and rejects the loser after the winner commits", async () => {
    const f = await fixture();
    const contender = await f.fs.makeGeneration("contender");
    f.fs.registerApproved(contender);
    const winnerPlan = planActivation(f.generation, f.base.generation_ref, f.workspace);
    const loserPlan = planActivation(contender, f.base.generation_ref, f.workspace);

    const outcomes = await Promise.allSettled([
      activateGeneration(winnerPlan, f.fs),
      activateGeneration(loserPlan, f.fs),
    ]);
    const successfulIndex = outcomes.findIndex((outcome) => outcome.status === "fulfilled");
    expect(successfulIndex).not.toBe(-1);
    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    const winner = successfulIndex === 0 ? winnerPlan : loserPlan;
    const loser = successfulIndex === 0 ? loserPlan : winnerPlan;
    expect(f.fs.activePointer).toBe(winner.generation.generation_ref);
    await expect(activateGeneration(loser, f.fs)).rejects.toMatchObject({ code: "BASE_CHANGED" });
    expect(f.fs.pointerSwapCount).toBe(1);
  });

  it("rejects corrupt CAS bytes, wrong materialized modes, and symlink escapes before activation", async () => {
    const corrupt = await fixture();
    const corruptArtifact = corrupt.generation.complete_artifact_manifest[0]!;
    corrupt.fs.artifacts.set(corruptArtifact.digest, Buffer.from("tampered"));
    const corruptPlan = planActivation(corrupt.generation, corrupt.base.generation_ref, corrupt.workspace);
    await expect(activateGeneration(corruptPlan, corrupt.fs)).rejects.toMatchObject({ code: "ARTIFACT_HASH_MISMATCH" });
    expect(corrupt.fs.activePointer).toBe(corrupt.base.generation_ref);

    const mode = await fixture();
    mode.fs.modeOverride = "100644";
    const modePlan = planActivation(mode.generation, mode.base.generation_ref, mode.workspace);
    await expect(activateGeneration(modePlan, mode.fs)).rejects.toMatchObject({ code: "MODE_MISMATCH" });
    expect(mode.fs.activePointer).toBe(mode.base.generation_ref);

    const escape = await fixture({ candidateLinkTarget: "../../outside" });
    expect(() => planActivation(escape.generation, escape.base.generation_ref, escape.workspace)).toThrowError(
      expect.objectContaining({ code: "SYMLINK_ESCAPE" }),
    );
  });

  it("fails Git recording policy before materialization without touching user staging", async () => {
    const f = await fixture({ gitRequired: true });
    f.fs.gitFailure = true;
    const plan = planActivation(f.generation, f.base.generation_ref, f.workspace);

    await expect(activateGeneration(plan, f.fs)).rejects.toMatchObject({ code: "GIT_POLICY_BLOCKED" });
    expect(f.fs.gitPreparationCount).toBe(1);
    expect(f.fs.materializeCount).toBe(0);
    expect(f.fs.userIndexMutationCount).toBe(0);
    expect(f.fs.activePointer).toBe(f.base.generation_ref);
  });

  it("rolls back with a second guarded pointer operation only to a retained valid generation", async () => {
    const f = await fixture();
    const current = await f.fs.makeGeneration("current");
    f.fs.registerApproved(current);
    const currentPlan = planActivation(current, f.base.generation_ref, f.workspace);
    await activateGeneration(currentPlan, f.fs);

    const approvedClosureBefore = structuredClone([...f.fs.approved.entries()]);
    const immutableEvidenceBefore = [...f.fs.artifacts.entries()].map(([digest, bytes]) => [digest, Buffer.from(bytes)]);
    const retainedBaseBefore = await f.fs.readMaterializedGeneration(f.fs.generationPath(f.base));
    const passthroughManifestBefore = structuredClone(f.fs.observation!.namespace_passthrough_manifest);
    const passthroughBytesBefore = [...f.fs.unmanagedNamespace.entries()].map(([path, bytes]) => [path, Buffer.from(bytes)]);

    const receipt = await rollbackGeneration(f.base, current.generation_ref, f.workspace, f.fs);
    expect(receipt).toMatchObject({ operation: "rollback", previous_active: current.generation_ref, active_generation: f.base.generation_ref });
    expect(f.fs.activePointer).toBe(f.base.generation_ref);
    expect(f.fs.pointerSwapCount).toBe(2);
    expect([...f.fs.approved.entries()]).toEqual(approvedClosureBefore);
    expect([...f.fs.artifacts.entries()].map(([digest, bytes]) => [digest, Buffer.from(bytes)])).toEqual(immutableEvidenceBefore);
    expect(await f.fs.readMaterializedGeneration(f.fs.generationPath(f.base))).toEqual(retainedBaseBefore);
    expect(f.fs.observation!.namespace_passthrough_manifest).toEqual(passthroughManifestBefore);
    expect([...f.fs.unmanagedNamespace.entries()].map(([path, bytes]) => [path, Buffer.from(bytes)])).toEqual(passthroughBytesBefore);

    const noLongerRetained = await fixture();
    const noTarget = await noLongerRetained.fs.makeGeneration("old-target");
    noLongerRetained.fs.registerApproved(noTarget);
    noLongerRetained.fs.activePointer = noLongerRetained.base.generation_ref;
    await expect(rollbackGeneration(noTarget, noLongerRetained.base.generation_ref, noLongerRetained.workspace, noLongerRetained.fs))
      .rejects.toMatchObject({ code: "ROLLBACK_TARGET_INVALID" });
  });

  it("pins one immutable old closure across pointer changes and rejects a missing cached generation", async () => {
    const f = await fixture();
    const pinned = await pinActiveGeneration(f.workspace, f.fs);
    const oldBytes = await readPinnedArtifact(pinned, f.base.complete_artifact_manifest[0]!.path, f.fs);
    const plan = planActivation(f.generation, f.base.generation_ref, f.workspace);
    await activateGeneration(plan, f.fs);

    expect(f.fs.activePointer).toBe(f.generation.generation_ref);
    expect(Buffer.from(await readPinnedArtifact(pinned, f.base.complete_artifact_manifest[0]!.path, f.fs))).toEqual(Buffer.from(oldBytes));
    await f.fs.removeTree(pinned.root_path);
    await expect(pinGeneration(f.base.generation_ref, f.workspace, f.fs)).rejects.toMatchObject({ code: "STALE_GENERATION" });
  });

  it("requires the passthrough digest and clean managed-output drift snapshot to stay unchanged", async () => {
    const f = await fixture();
    const plan = planActivation(f.generation, f.base.generation_ref, f.workspace);
    f.fs.observation = { ...f.fs.observation!, namespace_passthrough_digest: D("changed namespace") };

    await expect(activateGeneration(plan, f.fs)).rejects.toMatchObject({ code: "NAMESPACE_DRIFT" });
    expect(f.fs.activePointer).toBe(f.base.generation_ref);
    expect(f.fs.materializeCount).toBe(0);
  });

  it("binds directory membership and exact modes into the activation plan and drift precondition", async () => {
    const f = await fixture();
    const plan = planActivation(f.generation, f.base.generation_ref, f.workspace);
    const plannedManifest = plan.workspace.namespace_passthrough_manifest;
    expect(plannedManifest).toEqual(f.workspace.namespace_passthrough_manifest);
    expect(plan.namespace_passthrough_digest).toBe(plannedManifest.digest);

    const changedManifest = makePassthroughManifest(plannedManifest.entries.map((entry) =>
      entry.path === "host-owned"
        ? { ...entry, mode: 0o700 }
        : entry,
    ), plannedManifest.root_mode);
    f.fs.observation = {
      ...f.fs.observation!,
      namespace_passthrough_manifest: changedManifest,
      namespace_passthrough_digest: changedManifest.digest,
    };

    await expect(activateGeneration(plan, f.fs)).rejects.toMatchObject({ code: "NAMESPACE_DRIFT" });
    expect(f.fs.materializeCount).toBe(0);
    expect(f.fs.pointerSwapCount).toBe(0);
  });

  it("rechecks exact passthrough inventory immediately before the pointer swap", async () => {
    const f = await fixture();
    const plan = planActivation(f.generation, f.base.generation_ref, f.workspace);
    f.fs.namespaceDriftAfterFlush = true;

    await expect(activateGeneration(plan, f.fs)).rejects.toMatchObject({ code: "NAMESPACE_DRIFT" });
    expect(f.fs.materializeCount).toBeGreaterThan(0);
    expect(f.fs.pointerSwapCount).toBe(0);
    expect(f.fs.activePointer).toBe(f.base.generation_ref);
  });

  it("rechecks namespace and managed-output snapshots immediately before the pointer swap", async () => {
    const f = await fixture();
    const plan = planActivation(f.generation, f.base.generation_ref, f.workspace);
    f.fs.driftAfterFlush = true;

    await expect(activateGeneration(plan, f.fs)).rejects.toMatchObject({ code: "NAMESPACE_DRIFT" });
    expect(f.fs.materializeCount).toBeGreaterThan(0);
    expect(f.fs.pointerSwapCount).toBe(0);
    expect(f.fs.activePointer).toBe(f.base.generation_ref);
  });
});

async function fixture(options: { candidateLinkTarget?: string; gitRequired?: boolean } = {}) {
  const base = await makeGeneration("base");
  const generation = await makeGeneration("candidate", options.candidateLinkTarget);
  const passthroughBytes = Buffer.from("host-owned discovery skill\n");
  const passthroughManifest = makePassthroughManifest([
    { path: "host-owned", kind: "directory", mode: 0o750, digest: EMPTY_DIGEST },
    { path: "host-owned/SKILL.md", kind: "file", mode: 0o640, digest: computeRawDigest(passthroughBytes) },
  ]);
  const capabilityReceipt: ActivationCapabilityReceipt = {
    schema: "1.0.0",
    workspace_id: "isolated-fixture",
    filesystem_id: "fixture-fs-1",
    same_filesystem: true,
    atomic_rename: true,
    symlinks: true,
    file_flush: true,
    directory_flush: true,
    persistence_tested: "not-tested",
    durability_claim: "flush-only",
    evidence_refs: [D("fixture capability probe")],
  };
  const workspace: WorkspaceInventory = {
    workspace_id: "isolated-fixture",
    workspace_root: "/tmp/ariadne-isolated-fixture",
    mode: "isolated",
    generation_directory: "generations",
    active_pointer_path: ".ariadne/active-generation",
    activation_directory: ".ariadne/activation",
    namespace_passthrough_manifest: passthroughManifest,
    namespace_passthrough_digest: passthroughManifest.digest,
    managed_output_digest: D("managed output inventory"),
    managed_output_drift: "clean",
    capability_receipt: capabilityReceipt,
    git_recording: options.gitRequired
      ? {
          required: true,
          dedicated_index_path: ".ariadne/activation/index",
          dedicated_ref: `refs/ariadne/activations/${D("dedicated ref")}`,
          timeout_ms: 30_000,
        }
      : { required: false },
  };
  const fs = new FakeQualifiedFilesystem(workspace);
  fs.unmanagedNamespace.set("host-owned/SKILL.md", new Uint8Array(passthroughBytes));
  fs.registerGeneration(base);
  fs.registerApproved(generation);
  fs.activePointer = base.generation_ref;
  return { base, generation, workspace, fs };
}

async function makeGeneration(label: string, linkTarget = "a.txt"): Promise<ApprovedGeneration> {
  const sourceDigest = D(`source:${label}`);
  const bytesByPath = new Map<string, Buffer>([
    ["a.txt", Buffer.from(`${label} immutable output\n`)],
    ["bin/run", Buffer.from("#!/bin/sh\nexit 0\n")],
    ["alias.txt", Buffer.from(linkTarget)],
  ]);
  const artifacts: CompleteArtifact[] = [
    {
      path: "a.txt", digest: computeRawDigest(bytesByPath.get("a.txt")!), git_mode: "100644", kind: "other",
      source_refs: [`stage-root:S10:${sourceDigest}`],
    },
    {
      path: "alias.txt", digest: computeRawDigest(bytesByPath.get("alias.txt")!), git_mode: "120000", link_target: linkTarget,
      kind: "other", source_refs: [`stage-root:S10:${sourceDigest}`],
    },
    {
      path: "bin/run", digest: computeRawDigest(bytesByPath.get("bin/run")!), git_mode: "100755", kind: "other",
      source_refs: [`stage-root:S10:${sourceDigest}`],
    },
  ];
  const gateRef = D(`gate:${label}`);
  const completionRef = D(`completion:${label}`);
  const payload = {
    schema: "1.0.0" as const,
    input_roots: { candidate: D(`input:${label}`) },
    source_vector: [{
      framework_id: "fmk:fixture",
      framework_slug: "fixture",
      commit_sha: "1".repeat(40),
      tree_hash: "2".repeat(40),
      snapshot_digest: D(`snapshot:${label}`),
      manifest_digest: D(`manifest:${label}`),
      archive_digest: D(`archive:${label}`),
      discovery_config_version: "1.0.0",
      repository_locator: "https://example.invalid/fixture",
    }],
    accepted_stage_refs: Object.fromEntries([
      "S00", "S01", "S02", "S03", "S04", "S05_bundles", "S05_realizations", "S06", "S07", "S08", "S09", "S10",
    ].map((stage) => [stage, sourceDigest])) as ApprovedGeneration["accepted_stage_refs"],
    complete_artifact_manifest: artifacts,
    gate_report_ref: gateRef,
    completion_report_ref: completionRef,
    policy_compiler_versions: {
      policy_version: "fixture-policy-1",
      policy_digest: D("policy"),
      trust_policy_digest: D("trust"),
      compiler_versions: { fixture: "1.0.0" },
    },
    retained_cas_roots: [gateRef, completionRef, ...artifacts.map(({ digest }) => digest)].sort(),
  };
  for (const bytes of bytesByPath.values()) generationArtifactBytes.set(computeRawDigest(bytes), Buffer.from(bytes));
  const generationDigest = computeCanonicalDigest(payload, "ariadne.approved.generation", "1.0.0");
  return {
    ...payload,
    generation_ref: `generation:${generationDigest}`,
  };
}

class FakeQualifiedFilesystem implements QualifiedFilesystemAdapter {
  activePointer: string | null = null;
  fault: "materialize" | "flush" | "before-pointer" | "after-pointer" | "receipt" | undefined;
  modeOverride?: CompleteArtifact["git_mode"];
  gitFailure = false;
  driftAfterFlush = false;
  capabilityOverride?: ActivationCapabilityReceipt;
  observation?: WorkspaceObservation;
  materializeCount = 0;
  pointerSwapCount = 0;
  gitPreparationCount = 0;
  userIndexMutationCount = 0;
  namespaceDriftAfterFlush = false;
  readonly alive = new Set<string>([processKey(CURRENT_PROCESS)]);
  readonly locks = new Map<string, ActivationLock>();
  readonly artifacts = new Map<string, Uint8Array>();
  readonly unmanagedNamespace = new Map<string, Uint8Array>();
  readonly approved = new Map<string, ApprovedGeneration>();
  readonly generations = new Map<string, Map<string, MaterializedArtifact>>();
  readonly intents = new Map<string, ActivationIntent>();
  readonly receipts = new Map<string, ActivationReceipt>();

  constructor(private readonly workspace: WorkspaceInventory) {
    this.observation = {
      workspace_id: workspace.workspace_id,
      namespace_passthrough_manifest: workspace.namespace_passthrough_manifest,
      namespace_passthrough_digest: workspace.namespace_passthrough_digest,
      managed_output_digest: workspace.managed_output_digest,
      managed_output_drift: "clean",
    };
  }

  registerApproved(generation: ApprovedGeneration): void {
    this.approved.set(generation.generation_ref, structuredClone(generation));
    for (const artifact of generation.complete_artifact_manifest) {
      const sourceBytes = generationArtifactBytes.get(artifact.digest);
      if (sourceBytes) this.artifacts.set(artifact.digest, Buffer.from(sourceBytes));
    }
  }

  registerGeneration(generation: ApprovedGeneration): void {
    this.registerApproved(generation);
    const root = this.generationPath(generation);
    const entries = new Map<string, MaterializedArtifact>();
    for (const artifact of generation.complete_artifact_manifest) {
      const bytes = this.artifacts.get(artifact.digest)!;
      entries.set(artifact.path, {
        path: artifact.path,
        bytes: new Uint8Array(bytes),
        git_mode: artifact.git_mode,
        ...(artifact.link_target !== undefined ? { link_target: artifact.link_target } : {}),
      });
    }
    this.generations.set(root, entries);
  }

  generationPath(generation: ApprovedGeneration): string {
    return join(this.workspace.workspace_root, this.workspace.generation_directory, generation.generation_ref.slice("generation:".length));
  }

  async makeGeneration(label: string): Promise<ApprovedGeneration> {
    const generation = await makeGeneration(label);
    this.registerApproved(generation);
    return generation;
  }

  async getCapabilityReceipt(_workspace: WorkspaceInventory): Promise<ActivationCapabilityReceipt> { return this.capabilityOverride ?? this.workspace.capability_receipt; }
  async inspectWorkspace(_workspace: WorkspaceInventory): Promise<WorkspaceObservation> { return this.observation!; }
  currentProcessIdentity(): ActivationProcessIdentity { return CURRENT_PROCESS; }
  async isProcessAlive(identity: ActivationProcessIdentity): Promise<boolean> { return this.alive.has(processKey(identity)); }
  async readLock(path: string): Promise<ActivationLock | null> { return this.locks.get(path) ?? null; }
  async createLockExclusive(path: string, lock: ActivationLock): Promise<boolean> {
    if (this.locks.has(path)) return false;
    this.locks.set(path, lock);
    return true;
  }
  async removeLockIfTokenMatches(path: string, token: string): Promise<boolean> {
    if (this.locks.get(path)?.token !== token) return false;
    this.locks.delete(path);
    return true;
  }
  async readActivePointer(_path: string): Promise<string | null> { return this.activePointer; }
  async readArtifact(digest: string): Promise<Uint8Array | null> { return this.artifacts.get(digest) ?? null; }
  async readApprovedGeneration(generationRef: string): Promise<ApprovedGeneration | null> { return this.approved.get(generationRef) ?? null; }
  async ensureDirectory(path: string): Promise<void> { if (!this.generations.has(path)) this.generations.set(path, new Map()); }
  async removeTree(path: string): Promise<void> { this.generations.delete(path); }
  async writeMaterializedArtifact(root: string, artifact: CompleteArtifact, bytes: Uint8Array): Promise<void> {
    if (this.fault === "materialize") throw new Error("injected materialization fault");
    const entries = this.generations.get(root);
    if (!entries) throw new Error("staging directory was not created");
    this.materializeCount += 1;
    entries.set(artifact.path, {
      path: artifact.path,
      bytes: new Uint8Array(bytes),
      git_mode: this.modeOverride ?? artifact.git_mode,
      ...(artifact.link_target !== undefined ? { link_target: artifact.link_target } : {}),
    });
  }
  async flushMaterializedArtifact(_path: string, _artifact: CompleteArtifact): Promise<void> {
    if (this.fault === "flush") throw new Error("injected flush fault");
    if (this.driftAfterFlush) this.observation = { ...this.observation!, managed_output_drift: "drifted" };
    this.applyNamespaceDriftAfterFlush();
  }
  async flushDirectory(_path: string): Promise<void> {
    if (this.fault === "flush") throw new Error("injected directory flush fault");
    if (this.driftAfterFlush) this.observation = { ...this.observation!, managed_output_drift: "drifted" };
    this.applyNamespaceDriftAfterFlush();
  }
  async readMaterializedGeneration(root: string): Promise<MaterializedArtifact[] | null> {
    const entries = this.generations.get(root);
    return entries ? [...entries.values()].map((entry) => ({ ...entry, bytes: new Uint8Array(entry.bytes) })) : null;
  }
  async readMaterializedArtifact(root: string, relativePath: string): Promise<MaterializedArtifact | null> {
    const entry = this.generations.get(root)?.get(relativePath);
    return entry ? { ...entry, bytes: new Uint8Array(entry.bytes) } : null;
  }
  async renameSameFilesystem(from: string, to: string): Promise<void> {
    const entries = this.generations.get(from);
    if (!entries || this.generations.has(to)) throw new Error("same-filesystem immutable directory rename failed");
    this.generations.set(to, entries);
    this.generations.delete(from);
  }
  async writeIntentDurably(path: string, intent: ActivationIntent): Promise<void> { this.intents.set(path, structuredClone(intent)); }
  async readIntent(path: string): Promise<ActivationIntent | null> { return this.intents.get(path) ?? null; }
  async writeReceiptDurably(path: string, receipt: ActivationReceipt): Promise<void> {
    if (this.fault === "receipt") throw new Error("injected audit write fault");
    this.receipts.set(path, structuredClone(receipt));
  }
  async replacePointerAtomically(_path: string, expected: string | null, next: string): Promise<void> {
    if (this.activePointer !== expected) throw new Error("pointer CAS failed");
    if (this.fault === "before-pointer") throw new Error("injected pre-swap fault");
    this.activePointer = next;
    this.pointerSwapCount += 1;
    if (this.fault === "after-pointer") throw new Error("injected post-swap crash");
  }
  async prepareGitRecording(_plan: ActivationPlan): Promise<void> {
    this.gitPreparationCount += 1;
    if (this.gitFailure) throw new Error("dedicated-index plumbing unavailable");
    // The adapter contract only permits a dedicated index/ref; user index mutation stays zero.
  }

  private applyNamespaceDriftAfterFlush(): void {
    if (!this.namespaceDriftAfterFlush || !this.observation) return;
    const current = this.observation.namespace_passthrough_manifest;
    const payload = {
      schema_version: current.schema_version,
      root_mode: current.root_mode,
      entries: current.entries.map((entry) => entry.path === "host-owned"
        ? { ...entry, mode: 0o700 }
        : entry),
    };
    const changed = { ...payload, digest: computeNamespacePassthroughDigest(payload) };
    this.observation = {
      ...this.observation,
      namespace_passthrough_manifest: changed,
      namespace_passthrough_digest: changed.digest,
    };
    this.namespaceDriftAfterFlush = false;
  }
}

const generationArtifactBytes = new Map<string, Buffer>();

function processKey(identity: ActivationProcessIdentity): string {
  return `${identity.pid}:${identity.process_start_id}`;
}
