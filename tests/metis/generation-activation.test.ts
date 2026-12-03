import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readlink, lstat, realpath, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  activateGeneration,
  openActiveGeneration,
  openPinnedGeneration,
  planActivation,
  qualifyActivationFilesystem,
  qualifyTrustedGenerationStorageRoot,
  recoverActivation,
  rollbackGeneration,
  ACTIVATION_METADATA_DIRECTORY,
  type ActivationPlan,
  type QualifiedActivationFilesystem,
  type TrustedGenerationStorageRoot,
} from "../../src/metis/composition/generation-activation.js";
import { createTrustedEvidenceRevocationRegistry } from "../../src/metis/composition/trial-receipts.js";
import { canonicalSerialize, computeRawDigest } from "../../src/metis/composition/canonical-serialization.js";
import { currentRecoverableLockIdentity } from "../../src/metis/composition/file-lock.js";
import { TRUSTED_EVIDENCE_REVOCATION_REGISTRY_FILE } from "../../src/metis/composition/types.js";
import { runComposeCommand } from "../../src/metis/cli/compose.js";
import {
  prepareSealableGeneration,
  sealPreparedGeneration,
  removeFixtureRoot,
  type SealableGenerationFixture,
} from "./fixtures/approved-generation.js";

const roots: string[] = [];

afterAll(async () => {
  for (const root of roots.splice(0)) await removeFixtureRoot(root);
});

async function makeRoot(prefix: string): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), prefix));
  roots.push(root);
  return root;
}

interface ActivationContext {
  prepared: SealableGenerationFixture;
  approval: Awaited<ReturnType<typeof sealPreparedGeneration>>;
  storageRoot: string;
  workspaceRoot: string;
  filesystem: QualifiedActivationFilesystem;
  storage: TrustedGenerationStorageRoot;
}

async function prepareActivation(prefix: string): Promise<ActivationContext> {
  const root = await makeRoot(prefix);
  const prepared = await prepareSealableGeneration(root);
  const approval = await sealPreparedGeneration(prepared);
  await writeFile(
    join(root, TRUSTED_EVIDENCE_REVOCATION_REGISTRY_FILE),
    canonicalSerialize(createTrustedEvidenceRevocationRegistry([])),
  );
  const workspaceRoot = join(root, "workspace");
  const filesystem = await qualifyActivationFilesystem(workspaceRoot);
  const storage = await qualifyTrustedGenerationStorageRoot(root, prepared.store);
  return { prepared, approval, storageRoot: root, workspaceRoot, filesystem, storage };
}

async function plan(context: ActivationContext, overrides: Partial<Parameters<typeof planActivation>[0]> = {}): Promise<ActivationPlan> {
  return planActivation({
    generation_id: context.approval.generation_id,
    generation_root: context.prepared.generationRoot,
    workspace_root: context.workspaceRoot,
    expected_active: null,
    filesystem: context.filesystem,
    storage: context.storage,
    ...overrides,
  });
}

async function secondApproval(context: ActivationContext) {
  await context.prepared.store.saveRunStatus(context.prepared.preSealStatus);
  const changedPilot = structuredClone(context.prepared.sealInput.host_pilot) as Record<string, any>;
  changedPilot.execution.run_handle = "rollback-target-fixture-run";
  return sealPreparedGeneration(context.prepared, { host_pilot: changedPilot });
}

describe("S12 atomic generation activation and recovery (Ticket 21)", () => {
  it("qualifies the isolated filesystem and activates through one pointer replacement", async () => {
    const context = await prepareActivation("ariadne-activation-primary-");
    const activationPlan = await plan(context);
    const receipt = await activateGeneration(activationPlan, context.filesystem, context.storage);

    expect(receipt.operation).toBe("activate");
    expect(receipt.active_generation_id).toBe(context.approval.generation_id);
    expect(receipt.previous_generation_id).toBeNull();
    expect(receipt.activation_id).toBe(activationPlan.activation_id);
    expect(receipt.commit_point).toBe("active-view-symlink-rename");
    expect(receipt.recovery_model).toBe("intent-and-pointer-truth");
    expect(receipt.power_loss_durable).toBe(false);
    expect(receipt.sync_calls.files).toBeGreaterThan(0);
    expect(activationPlan.filesystem_receipt.profile).toBe("node-filesystem-v1");
    expect(activationPlan.filesystem_receipt.persistence_claim).toContain("no power-loss guarantee");
    expect(activationPlan.filesystem_receipt.same_device_rename).toBe(true);
    expect(activationPlan.filesystem_receipt.atomic_symbolic_link_replace).toBe(true);
    expect(activationPlan.filesystem_receipt.symbolic_link_escape_rejected).toBe(true);

    const metadataRoot = join(context.workspaceRoot, ACTIVATION_METADATA_DIRECTORY);
    const pointerPath = join(metadataRoot, "active-view");
    expect((await lstat(pointerPath)).isSymbolicLink()).toBe(true);
    expect((await readlink(pointerPath)).split(sep).join("/")).toBe(`views/${activationPlan.activation_id}`);
    const intent = JSON.parse(await readFile(activationPlan.intent_path, "utf8"));
    expect(intent.state).toBe("complete");
    expect(intent.receipt).toEqual(receipt);
    expect(intent.plan.activation_id).toBe(activationPlan.activation_id);

    const materializedRoot = join(metadataRoot, "generations", context.approval.generation_digest);
    for (const file of context.approval.output_closure) {
      const bytes = await readFile(join(materializedRoot, file.path));
      expect(computeRawDigest(bytes)).toBe(file.content_hash);
      expect(bytes.byteLength).toBe(file.byte_length);
    }
    expect(JSON.parse(await readFile(join(materializedRoot, "approval.json"), "utf8"))).toEqual(context.approval);

    const active = await openActiveGeneration(context.filesystem, context.storage);
    expect(active.generation_id).toBe(context.approval.generation_id);
    expect(active.pin_kind).toBe("active");
    expect(active.approval).toEqual(context.approval);
    const pinned = await openPinnedGeneration(context.filesystem, context.approval.generation_id, context.storage);
    expect(pinned.pin_kind).toBe("explicit-generation");
    expect(pinned.root).toBe(await realpath(materializedRoot));
  });

  it("rejects competing activators from a stale base and live writer locks", async () => {
    const context = await prepareActivation("ariadne-activation-race-");
    const second = await secondApproval(context);
    const planA = await plan(context);
    const planB = await plan(context, { generation_id: second.generation_id });
    await activateGeneration(planA, context.filesystem, context.storage);
    await expect(activateGeneration(planB, context.filesystem, context.storage))
      .rejects.toMatchObject({ committed: false, code: "ACTIVATION_BASE_CHANGED" });

    const nextPlan = await plan(context, { expected_active: context.approval.generation_id });
    const lockPath = join(context.workspaceRoot, ACTIVATION_METADATA_DIRECTORY, "activation.lock");
    const owner = { pid: process.pid, ...await currentRecoverableLockIdentity(), token: "fixture-live-owner" };
    await writeFile(lockPath, canonicalSerialize(owner));
    await expect(activateGeneration(nextPlan, context.filesystem, context.storage))
      .rejects.toMatchObject({ committed: false, code: "ACTIVATION_LOCK_BUSY" });
    await unlink(lockPath);
    const receipt = await activateGeneration(nextPlan, context.filesystem, context.storage);
    expect(receipt.active_generation_id).toBe(context.approval.generation_id);
    expect(receipt.operation).toBe("activate");
  });

  it("blocks unqualified or changed filesystem capabilities instead of copying sequentially", async () => {
    const context = await prepareActivation("ariadne-activation-capability-");
    await expect(planActivation({
      generation_id: context.approval.generation_id,
      generation_root: context.prepared.generationRoot,
      workspace_root: context.workspaceRoot,
      expected_active: null,
      filesystem: { workspace_root: context.workspaceRoot, receipt: context.filesystem.receipt } as never,
      storage: context.storage,
    })).rejects.toThrow(/qualifyActivationFilesystem|NOT_QUALIFIED|UNSUPPORTED_ACTIVATION_FILESYSTEM/);

    const otherWorkspace = join(context.storageRoot, "other-workspace");
    await mkdir(otherWorkspace, { recursive: true });
    await expect(plan(context, { workspace_root: otherWorkspace }))
      .rejects.toMatchObject({ code: "FILESYSTEM_RECEIPT_ROOT_MISMATCH" });

    await rm(context.workspaceRoot, { recursive: true, force: true });
    const relocated = `${context.workspaceRoot}-relocated`;
    await mkdir(relocated, { recursive: true });
    const { symlink } = await import("node:fs/promises");
    await symlink(relocated, context.workspaceRoot, "dir");
    const changed = await plan(context).catch((error: unknown) => error) as Record<string, any>;
    expect(["ACTIVATION_FILESYSTEM_CHANGED", "WORKSPACE_ROOT_CHANGED"]).toContain(changed.code);
  });

  it("distinguishes pre-swap rollback from post-swap audit repair and recovers idempotently", async () => {
    const preSwap = await prepareActivation("ariadne-activation-preswap-");
    const preSwapPlan = await plan(preSwap);
    const preSwapError = await activateGeneration(preSwapPlan, preSwap.filesystem, preSwap.storage, {
      beforePointerSwap: () => { throw new Error("fixture pre-swap fault"); },
    }).catch((error: unknown) => error) as Record<string, any>;
    expect(preSwapError.committed).toBe(false);
    expect(preSwapError.activation_id).toBe(preSwapPlan.activation_id);
    const pointerPath = join(preSwap.workspaceRoot, ACTIVATION_METADATA_DIRECTORY, "active-view");
    await expect(lstat(pointerPath)).rejects.toMatchObject({ code: "ENOENT" });
    const preparedIntent = JSON.parse(await readFile(preSwapPlan.intent_path, "utf8"));
    expect(preparedIntent.state).toBe("prepared");
    const recoveredPre = await recoverActivation({ workspace_root: preSwap.workspaceRoot, activation_id: preSwapPlan.activation_id }, preSwap.filesystem, preSwap.storage);
    expect(recoveredPre.active_generation_id).toBe(preSwap.approval.generation_id);
    expect(recoveredPre.commit_point).toBe("active-view-symlink-rename");

    const postSwap = await prepareActivation("ariadne-activation-postswap-");
    const postSwapPlan = await plan(postSwap);
    const postSwapError = await activateGeneration(postSwapPlan, postSwap.filesystem, postSwap.storage, {
      afterPointerSwap: () => { throw new Error("fixture post-swap fault"); },
    }).catch((error: unknown) => error) as Record<string, any>;
    expect(postSwapError.committed).toBe(true);
    expect(postSwapError.code).toBe("ACTIVATION_COMMITTED_AUDIT_PENDING");
    expect(postSwapError.active_generation_id).toBe(postSwap.approval.generation_id);
    const committedPointer = await readlink(join(postSwap.workspaceRoot, ACTIVATION_METADATA_DIRECTORY, "active-view"));
    expect(committedPointer.split(sep).join("/")).toBe(`views/${postSwapPlan.activation_id}`);
    const recoveredPost = await recoverActivation({ workspace_root: postSwap.workspaceRoot, activation_id: postSwapPlan.activation_id }, postSwap.filesystem, postSwap.storage);
    expect(recoveredPost.active_generation_id).toBe(postSwap.approval.generation_id);
    const replay = await recoverActivation({ workspace_root: postSwap.workspaceRoot, activation_id: postSwapPlan.activation_id }, postSwap.filesystem, postSwap.storage);
    expect(replay).toEqual(recoveredPost);
  });

  it("rolls back through a second guarded pointer operation to a retained generation", { timeout: 600000 }, async () => {
    const context = await prepareActivation("ariadne-activation-rollback-");
    const second = await secondApproval(context);
    expect(second.generation_id).not.toBe(context.approval.generation_id);

    const firstPlan = await plan(context);
    await activateGeneration(firstPlan, context.filesystem, context.storage);
    const secondPlan = await plan(context, {
      generation_id: second.generation_id,
      expected_active: context.approval.generation_id,
    });
    await activateGeneration(secondPlan, context.filesystem, context.storage);

    const rollback = await rollbackGeneration({
      target_generation_id: context.approval.generation_id,
      workspace_root: context.workspaceRoot,
      expected_active: second.generation_id,
      filesystem: context.filesystem,
      storage: context.storage,
    });
    expect(rollback.operation).toBe("rollback");
    expect(rollback.active_generation_id).toBe(context.approval.generation_id);
    expect(rollback.previous_generation_id).toBe(second.generation_id);
    const active = await openActiveGeneration(context.filesystem, context.storage);
    expect(active.generation_id).toBe(context.approval.generation_id);
    expect((await lstat(join(context.prepared.generationRoot, second.generation_digest))).isDirectory()).toBe(true);
    const recovered = await recoverActivation({ workspace_root: context.workspaceRoot, activation_id: rollback.activation_id }, context.filesystem, context.storage);
    expect(recovered).toEqual(rollback);

    await expect(rollbackGeneration({
      target_generation_id: context.approval.generation_id,
      workspace_root: context.workspaceRoot,
      expected_active: context.approval.generation_id,
      filesystem: context.filesystem,
      storage: context.storage,
    })).rejects.toMatchObject({ code: "ROLLBACK_TARGET_ALREADY_ACTIVE" });
  });

  it("keeps pinned readers on one immutable closure across activation changes", { timeout: 600000 }, async () => {
    const context = await prepareActivation("ariadne-activation-pinned-");
    const second = await secondApproval(context);
    await activateGeneration(await plan(context), context.filesystem, context.storage);
    const pinnedReader = await openPinnedGeneration(context.filesystem, context.approval.generation_id, context.storage);

    await activateGeneration(
      await plan(context, { generation_id: second.generation_id, expected_active: context.approval.generation_id }),
      context.filesystem,
      context.storage,
    );
    const active = await openActiveGeneration(context.filesystem, context.storage);
    expect(active.generation_id).toBe(second.generation_id);
    expect(pinnedReader.generation_id).toBe(context.approval.generation_id);
    expect(pinnedReader.approval).toEqual(context.approval);
    expect(await readFile(join(pinnedReader.root, "approval.json"), "utf8"))
      .toContain(pinnedReader.approval.generation_digest);
    await expect(openPinnedGeneration(context.filesystem, `generation:${"f".repeat(64)}`, context.storage))
      .rejects.toMatchObject({ code: expect.stringMatching(/APPROVED_GENERATION|GENERATION|MISSING/) });
  });

  it("records Git with plumbing and a dedicated ref without disturbing the user index", async () => {
    const context = await prepareActivation("ariadne-activation-git-");
    execFileSync("git", ["init", "--quiet", context.workspaceRoot]);
    execFileSync("git", ["-C", context.workspaceRoot, "config", "core.autocrlf", "false"]);
    execFileSync("git", ["-C", context.workspaceRoot, "config", "user.name", "Fixture"]);
    execFileSync("git", ["-C", context.workspaceRoot, "config", "user.email", "fixture@example.test"]);
    execFileSync("git", ["-C", context.workspaceRoot, "commit", "--quiet", "--allow-empty", "-m", "fixture base"]);
    const filesystem = await qualifyActivationFilesystem(context.workspaceRoot);
    const storage = await qualifyTrustedGenerationStorageRoot(context.storageRoot, context.prepared.store);
    const beforeHead = execFileSync("git", ["-C", context.workspaceRoot, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    const beforeIndex = execFileSync("git", ["-C", context.workspaceRoot, "diff", "--cached", "--name-only"], { encoding: "utf8" });

    const activationPlan = await planActivation({
      generation_id: context.approval.generation_id,
      generation_root: context.prepared.generationRoot,
      workspace_root: context.workspaceRoot,
      expected_active: null,
      filesystem,
      storage,
      git_policy: "required",
    });
    expect(activationPlan.git_binding?.recording_ref).toMatch(/^refs\/ariadne\/generations\/[a-f0-9]{64}\/activations\/[a-f0-9]{64}$/);
    const receipt = await activateGeneration(activationPlan, filesystem, storage);
    expect(receipt.git_record?.commit_sha).toMatch(/^[a-f0-9]{40,64}$/);
    expect(receipt.git_record?.recording_ref).toBe(activationPlan.git_binding?.recording_ref);

    expect(execFileSync("git", ["-C", context.workspaceRoot, "rev-parse", "HEAD"], { encoding: "utf8" }).trim()).toBe(beforeHead);
    expect(execFileSync("git", ["-C", context.workspaceRoot, "diff", "--cached", "--name-only"], { encoding: "utf8" })).toBe(beforeIndex);
    expect(execFileSync("git", ["-C", context.workspaceRoot, "for-each-ref", activationPlan.git_binding!.recording_ref], { encoding: "utf8" }).trim())
      .toContain(receipt.git_record!.commit_sha);

    const nonGit = await prepareActivation("ariadne-activation-git-required-");
    await expect(plan(nonGit, { git_policy: "required" })).rejects.toMatchObject({ code: "GIT_REPOSITORY_REQUIRED" });
  });

  it("exposes the isolated activation seam and gates in-place cutover through the CLI", async () => {
    const context = await prepareActivation("ariadne-activation-cli-");
    const result = await runComposeCommand([
      "activate",
      "--generation", context.approval.generation_id,
      "--generation-root", context.prepared.generationRoot,
      "--workspace-root", context.workspaceRoot,
      "--expected-active", "none",
      "--out", context.prepared.store.rootDir,
      "--storage-root", context.storageRoot,
      "--json",
    ], { cwd: context.storageRoot });
    expect(result.exitCode, `${result.stdout}${result.stderr}`).toBe(0);
    const payload = JSON.parse(result.stdout) as { status: string; data: Record<string, unknown> };
    expect(payload.status).toBe("success");
    expect(payload.data.active_generation_id).toBe(context.approval.generation_id);
    expect(payload.data.commit_point).toBe("active-view-symlink-rename");

    const cliContext = await prepareActivation("ariadne-activation-cli-gate-");
    await writeFile(join(cliContext.workspaceRoot, "random-user-file.txt"), "not isolated\n");
    const gated = await runComposeCommand([
      "activate",
      "--generation", cliContext.approval.generation_id,
      "--generation-root", cliContext.prepared.generationRoot,
      "--workspace-root", cliContext.workspaceRoot,
      "--expected-active", "none",
      "--out", cliContext.prepared.store.rootDir,
      "--storage-root", cliContext.storageRoot,
      "--json",
    ], { cwd: cliContext.storageRoot });
    expect(gated.exitCode).not.toBe(0);
    expect(gated.stdout).toContain("WORKSPACE_NOT_ISOLATED");
    await unlink(join(cliContext.workspaceRoot, "random-user-file.txt"));
  });
});
