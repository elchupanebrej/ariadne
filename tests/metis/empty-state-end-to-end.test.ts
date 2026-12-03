import { mkdir, mkdtemp, readFile, readlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  getCompositionStatus,
} from "../../src/metis/composition/coordinator.js";
import { resolveApprovedGeneration } from "../../src/metis/composition/generation-seal.js";
import { createTrustedEvidenceRevocationRegistry } from "../../src/metis/composition/trial-receipts.js";
import { canonicalSerialize } from "../../src/metis/composition/canonical-serialization.js";
import { TRUSTED_EVIDENCE_REVOCATION_REGISTRY_FILE } from "../../src/metis/composition/types.js";
import { createStoreArtifactResolver } from "../../src/metis/composition/trial-receipts.js";
import { openCandidateManifest } from "../../src/metis/navigation/host-runtime.js";
import { runMetisCli } from "../../src/metis/cli/runner.js";
import { runCli } from "../../src/cli/index.js";
import { Writable } from "node:stream";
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

async function prepareRoot(prefix: string): Promise<{ root: string; prepared: SealableGenerationFixture }> {
  const root = await mkdtemp(join(tmpdir(), prefix));
  roots.push(root);
  const prepared = await prepareSealableGeneration(root);
  return { root, prepared };
}

async function cli(args: string[], root: string) {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(String(chunk));
      callback();
    },
  });
  const code = await runCli(args, { cwd: root, stdout: stream, stderr: stream });
  return { code, text: chunks.join("") };
}

async function metis(args: string[], root: string) {
  const result = await runMetisCli(args, { cwd: root, storageRoot: root });
  return {
    ...result,
    data: result.stdout.trim().startsWith("{")
      ? (JSON.parse(result.stdout) as { status: string; data: unknown }).data
      : undefined,
  };
}

describe("empty-state end-to-end synthesis through S12 (Ticket 25)", () => {
  it("starts from empty candidate state through the installed compose CLI", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-e2e-cli-start-"));
    roots.push(root);
    const { createLocalSnapshots } = await import("./fixtures/approved-generation.js");
    const storageRoot = join(root, "storage");
    const sources = await createLocalSnapshots(root, storageRoot);
    const requestPath = join(root, "compose-request.json");
    await writeFile(requestPath, JSON.stringify({
      sources,
      base_generation: "empty",
      out_dir: join(root, "analysis"),
    }, null, 2));
    const started = await runMetisCli(["compose", "start", "--request", requestPath, "--out", join(root, "analysis"), "--json"], {
      cwd: root,
      storageRoot,
    });
    expect(started.exitCode, started.stdout).toBe(0);
    const status = (JSON.parse(started.stdout) as { data: Record<string, any> }).data;
    expect(status.stage).toBe("S00");
    expect(Object.keys(status.stage_roots)).toEqual(["S00"]);
    expect(status.stage_roots.S01).toBeUndefined();
    expect(status.stage_roots.S09).toBeUndefined();
    expect(status.run_complete).toBe(false);
    expect(status.approval_state).toBe("unapproved");
    expect(status.activation_state).toBe("inactive");
    expect(status.pending_obligations.length).toBeGreaterThan(0);
  });

  it("continues the recorded empty-state corpus through S06-S10 and seals an approved inactive generation", async () => {
    const { root, prepared } = await prepareRoot("ariadne-e2e-full-");
    const status = await getCompositionStatus(prepared.preSealStatus.run_id, prepared.store);
    for (const stage of ["S00", "S01", "S02", "S03", "S04", "S05", "S05_bundles", "S05_realizations", "S06", "S07", "S08", "S09", "S09_selection", "S09_thread", "S10"]) {
      expect(status.stage_roots[stage], `accepted root ${stage}`).toMatch(/^[a-f0-9]{64}$/);
    }
    expect(status.approval_state).toBe("unapproved");
    expect(status.activation_state).toBe("inactive");
    expect(status.run_complete).toBe(false);

    const candidates = await prepared.store.getJson<{ candidates: Array<{ candidate_id: string; artifact_ref: unknown }> }>(status.stage_roots.S07!);
    expect(candidates!.candidates.length).toBeGreaterThanOrEqual(2);
    const comparisons = await prepared.store.getJson<{ pairs: Array<{ plan: { track: string } }> }>(status.stage_roots.S08!);
    expect(comparisons!.pairs).toHaveLength(candidates!.candidates.length * status.sources.length);
    expect(comparisons!.pairs.every((pair) => pair.plan.track === "universal-quality")).toBe(true);
    const fidelity = await prepared.store.getJson<{ track: string }>(status.stage_roots.S06!);
    expect(fidelity!.track).toBe("source-fidelity");

    const thread = await prepared.store.getJson<{ workflow_graph: { candidate_id: string; entry_phase_id: string; terminal_phase_ids: string[] }; selection_ref: string }>(status.stage_roots.S09_thread!);
    expect(thread!.workflow_graph.entry_phase_id).toBe("plan");
    expect(thread!.workflow_graph.terminal_phase_ids).toEqual(["review"]);
    const selection = await prepared.store.getJson<{ retained_alternatives: unknown[]; selection_ref: string }>(status.stage_roots.S09!);
    expect(selection!.retained_alternatives.length).toBeGreaterThanOrEqual(1);

    const candidateManifest = await openCandidateManifest(prepared.manifestPath);
    expect(candidateManifest.candidate).toBe(true);
    expect(candidateManifest.approval_state).toBe("unapproved");
    expect(candidateManifest.catalog.skills.length).toBeGreaterThan(0);

    const approval = await sealPreparedGeneration(prepared);
    const sealed = await getCompositionStatus(prepared.preSealStatus.run_id, prepared.store);
    expect(sealed.approval_state).toBe("approved");
    expect(sealed.activation_state).toBe("inactive");
    expect(sealed.stage).toBe("S11");
    expect(sealed.status).toBe("ready_to_activate");
    expect(sealed.run_complete).toBe(false);
    expect(approval.accepted_roots.S10).toBe(status.stage_roots.S10);
    const resolved = await resolveApprovedGeneration(approval.generation_id, prepared.generationRoot);
    expect(resolved.approval).toEqual(approval);
    expect(root).toContain("ariadne-e2e-full-");
  });

  it("activates the approved generation through the installed CLI and serves it as a pinning-approved navigator", async () => {
    const { root, prepared } = await prepareRoot("ariadne-e2e-activate-");
    const approval = await sealPreparedGeneration(prepared);
    await writeFile(join(root, TRUSTED_EVIDENCE_REVOCATION_REGISTRY_FILE), canonicalSerialize(createTrustedEvidenceRevocationRegistry([])));
    const workspaceRoot = join(root, "workspace");
    const activation = await cli([
      "metis", "compose", "activate",
      "--generation", approval.generation_id,
      "--generation-root", prepared.generationRoot,
      "--workspace-root", workspaceRoot,
      "--expected-active", "none",
      "--out", prepared.store.rootDir,
      "--storage-root", root,
      "--json",
    ], root);
    expect(activation.code, activation.text).toBe(0);
    const receipt = JSON.parse(activation.text) as { status: string; data: { active_generation_id: string; operation: string } };
    expect(receipt.status).toBe("success");
    expect(receipt.data.active_generation_id).toBe(approval.generation_id);
    expect(receipt.data.operation).toBe("activate");

    const opened = await metis([
      "nav", "open",
      "--generation", approval.generation_id,
      "--json",
    ], root);
    expect(opened.exitCode, opened.stdout).toBe(0);
    const openedData = opened.data as Record<string, unknown>;
    expect(openedData.candidate).toBe(false);
    expect(openedData.approval_state).toBe("approved");
    // The approval artifact records activation separately; the active pointer is
    // verified by the activation receipt/pointer, not by mutating approval bytes.
    expect(openedData.activation_state).toBe("inactive");
    const pointerTarget = (await readlink(join(workspaceRoot, ".ariadne-activation", "active-view"))).split(sep).join("/");
    expect(pointerTarget).toMatch(/^views\/[a-f0-9]{64}$/);
    expect(openedData.generation_id).toBe(approval.generation_id);

    const catalog = await metis(["nav", "catalog", "--generation", approval.generation_id, "--json"], root);
    expect(catalog.exitCode).toBe(0);
    expect((catalog.data as { catalog: { skills: unknown[] } }).catalog.skills.length).toBeGreaterThan(0);

    const stale = await metis(["nav", "open", "--generation", `generation:${"f".repeat(64)}`, "--json"], root);
    expect(stale.exitCode).not.toBe(0);
    expect(stale.stdout).toContain("APPROVED_GENERATION_UNAVAILABLE");
  });

  it("keeps missing evidence and sealed-but-unapproved states from producing a partial route or activation", async () => {
    const { root, prepared } = await prepareRoot("ariadne-e2e-negative-");
    const status = await getCompositionStatus(prepared.preSealStatus.run_id, prepared.store);
    const sourceFidelity = await prepared.store.getJson<Record<string, unknown>>(status.stage_roots.S06!);
    const trialResolver = createStoreArtifactResolver(prepared.store);
    expect(await trialResolver.hasArtifact(String(sourceFidelity!.plan_digest))).toBe(false);

    const missingPilot = await sealPreparedGeneration(prepared, { host_pilot: {} }).catch((error: unknown) => error) as Error;
    expect(missingPilot).toBeInstanceOf(Error);
    const afterFailedSeal = await getCompositionStatus(prepared.preSealStatus.run_id, prepared.store);
    expect(afterFailedSeal.approval_state).toBe("unapproved");
    expect(afterFailedSeal.activation_state).toBe("inactive");
    expect(afterFailedSeal.stage_roots.S11).toBeUndefined();
    expect(afterFailedSeal.stage_roots.S12).toBeUndefined();
    expect((afterFailedSeal.failed_stage_evidence?.S11 ?? []).length).toBeGreaterThan(0);

    const workspaceRoot = join(root, "workspace-negative");
    await mkdir(workspaceRoot, { recursive: true });
    await mkdir(prepared.generationRoot, { recursive: true });
    await writeFile(join(root, TRUSTED_EVIDENCE_REVOCATION_REGISTRY_FILE), canonicalSerialize(createTrustedEvidenceRevocationRegistry([])));
    const activation = await cli([
      "metis", "compose", "activate",
      "--generation", `generation:${"a".repeat(64)}`,
      "--generation-root", prepared.generationRoot,
      "--workspace-root", workspaceRoot,
      "--expected-active", "none",
      "--out", prepared.store.rootDir,
      "--storage-root", root,
      "--json",
    ], root);
    expect(activation.code).not.toBe(0);
    expect(activation.text).toContain("APPROVED_GENERATION_NOT_FOUND");
    const pointer = await readFile(join(workspaceRoot, ".ariadne-activation", "active-view"), "utf8").catch(() => null);
    expect(pointer).toBeNull();
  });

  it("replays the accepted input closure without claiming a new semantic or host run", async () => {
    const { root, prepared } = await prepareRoot("ariadne-e2e-replay-");
    await sealPreparedGeneration(prepared);
    const request = await prepared.store.getJson<Record<string, unknown>>(prepared.preSealStatus.compose_request_ref!);
    const requestPath = join(root, "replay-request.json");
    await writeFile(requestPath, `${JSON.stringify(request, null, 2)}\n`);
    const outDir = join(root, "replay-out");
    const replay = await metis([
      "compose", "replay",
      "--request", requestPath,
      "--receipts", prepared.store.rootDir,
      "--out", outDir,
      "--json",
    ], root);
    expect(replay.exitCode, replay.stdout).toBe(0);
    const data = replay.data as Record<string, unknown>;
    expect(data.status).toBe("replayed");
    expect(data.evidence_reused).toBe(true);
    expect((data.evidence as { host_executions: Array<{ disposition: string }> }).host_executions.every((entry) => entry.disposition === "reused")).toBe(true);
    const manifestPath = (data.output as { manifest_path: string }).manifest_path;
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    expect(manifest.run.run_id).toBe(prepared.preSealStatus.run_id);
    expect(manifest.evidence_reused).toBe(true);
  });
});
