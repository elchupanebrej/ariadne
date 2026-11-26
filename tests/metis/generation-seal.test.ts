import { mkdtemp, readFile, readdir, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { getCompositionStatus } from "../../src/metis/composition/coordinator.js";
import { computeCanonicalDigest, computeRawDigest } from "../../src/metis/composition/canonical-serialization.js";
import {
  CandidateGenerationGateReportSchema,
  CurrentLifecycleCompletionEvidenceSchema,
  resolveApprovedGeneration,
} from "../../src/metis/composition/generation-seal.js";
import type { RunStatus } from "../../src/metis/composition/types.js";
import {
  prepareSealableGeneration,
  sealPreparedGeneration,
  removeFixtureRoot,
  type SealableGenerationFixture,
} from "./fixtures/approved-generation.js";

const roots: string[] = [];
const SEAL_DOMAIN = "ariadne.generation.approval";

afterAll(async () => {
  for (const root of roots.splice(0)) await removeFixtureRoot(root);
});

async function prepare(): Promise<SealableGenerationFixture> {
  const root = await mkdtemp(join(tmpdir(), "ariadne-generation-seal-"));
  roots.push(root);
  return prepareSealableGeneration(root);
}

async function resetToPreSeal(prepared: SealableGenerationFixture): Promise<void> {
  await prepared.store.saveRunStatus(prepared.preSealStatus);
  await rm(prepared.generationRoot, { recursive: true, force: true }).catch(() => undefined);
}

function acceptedRootsOf(status: RunStatus): Record<string, string> {
  return Object.fromEntries(Object.entries(status.stage_roots).filter(([key]) => !/^S1[12](?:_|$)/.test(key)));
}

function foreignGateReport(prepared: SealableGenerationFixture) {
  const roots = acceptedRootsOf(prepared.preSealStatus);
  const requirements = ["R01", "R02", "R03", "R04", "R05", "R06", "R07", "R08", "R09"] as const;
  const receipts = requirements.map((id) => ({
    schema_version: "1.0.0" as const,
    receipt_kind: "candidate-gate-outcome" as const,
    evaluator: "ariadne.generation-seal" as const,
    evaluator_version: "1.1.0" as const,
    receipt_id: `foreign:${id}`,
    requirement_id: id,
    state: id === "R09" ? "ready_to_activate" as const : "satisfied" as const,
    run_id: prepared.preSealStatus.run_id,
    run_revision: prepared.preSealStatus.run_revision,
    source_revision_vector: prepared.preSealStatus.sources,
    accepted_roots: roots,
    candidate_artifact_root: prepared.opened.manifest.artifact_set_root,
    approval_policy_ref: prepared.preSealStatus.stage_roots.S11_policy!,
    evidence_refs: [computeCanonicalDigest({ foreign: id }, "fixture.foreign-gate")],
  }));
  return CandidateGenerationGateReportSchema.parse({
    schema_version: "1.0.0",
    report_kind: "candidate-readiness-gate",
    run_id: prepared.preSealStatus.run_id,
    run_revision: prepared.preSealStatus.run_revision,
    source_revision_vector: prepared.preSealStatus.sources,
    accepted_roots: roots,
    candidate_artifact_root: prepared.opened.manifest.artifact_set_root,
    approval_policy_ref: prepared.preSealStatus.stage_roots.S11_policy!,
    evaluator: "ariadne.generation-seal",
    evaluator_version: "1.1.0",
    outcomes: receipts.map((receipt) => ({
      id: receipt.requirement_id,
      state: receipt.state,
      receipt_refs: [computeCanonicalDigest(receipt, "ariadne.generation.candidate-gate-outcome")],
    })),
  });
}

async function listFiles(root: string, prefix = ""): Promise<string[]> {
  const entries = await readdir(join(root, prefix), { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...await listFiles(root, path));
    else files.push(path);
  }
  return files.sort();
}

describe("S11 complete generation sealing (Ticket 20)", () => {
  it("seals one immutable closure containing every accepted source, artifact, index and projection member", async () => {
    const prepared = await prepare();
    const approval = await sealPreparedGeneration(prepared);
    const status = await getCompositionStatus(prepared.preSealStatus.run_id, prepared.store);

    expect(approval.approval_state).toBe("approved");
    expect(approval.activation_state).toBe("inactive");
    expect(approval.run_complete).toBe(false);
    expect(approval.accepted_roots.S10).toBe(prepared.preSealStatus.stage_roots.S10);
    expect(approval.candidate_artifact_root).toBe(prepared.opened.manifest.artifact_set_root);
    expect(approval.candidate_manifest_digest).toBe(prepared.opened.manifest_digest);
    expect(approval.approval_policy_ref).toBe(prepared.preSealStatus.stage_roots.S11_policy);
    expect(approval.requirements.map((requirement) => requirement.id)).toEqual([
      "R01", "R02", "R03", "R04", "R05", "R06", "R07", "R08", "R09",
    ]);
    expect(approval.requirements.slice(0, 8).every((requirement) => requirement.state === "satisfied")).toBe(true);
    expect(approval.requirements[8]!.state).toBe("ready_to_activate");

    const generationDir = join(prepared.generationRoot, approval.generation_digest);
    const physical = await listFiles(generationDir);
    const declared = approval.output_closure.map((file) => file.path).sort();
    expect(physical).toEqual([...declared, "approval.json"].sort());
    for (const file of approval.output_closure) {
      const bytes = await readFile(join(generationDir, file.path));
      expect(computeRawDigest(bytes)).toBe(file.content_hash);
      expect(bytes.byteLength).toBe(file.byte_length);
      expect((await readdir(join(generationDir, file.path, ".."))).length).toBeGreaterThan(0);
    }
    const storedApproval = JSON.parse(await readFile(join(generationDir, "approval.json"), "utf8"));
    expect(storedApproval).toEqual(approval);

    for (const required of [
      "accepted-run.json",
      "source-links.json",
      "command-mappings.json",
      "generation-index-v2.json",
      "generation-provenance.json",
      "projection/.ariadne/metis/navigation/skill-catalog.json",
      "projection/.ariadne/metis/navigation/master-path.json",
      "projection/.agents/skills/ariadne-navigator/SKILL.md",
    ]) {
      expect(declared).toContain(required);
    }
    expect(declared.some((path) => path.startsWith("snapshots/") && path.endsWith("source.tar"))).toBe(true);
    expect(declared.some((path) => path.startsWith("snapshots/") && path.endsWith("snapshot-manifest.json"))).toBe(true);
    expect(declared.some((path) => path.startsWith("artifacts/"))).toBe(true);
    expect(declared.some((path) => path.startsWith("realizations/"))).toBe(true);

    const index = JSON.parse(await readFile(join(generationDir, "generation-index-v2.json"), "utf8"));
    expect(index.index_kind).toBe("DerivedMetisIndexV2");
    expect(Object.keys(index.records.definitions).length).toBeGreaterThan(0);
    expect(Object.keys(index.records.bundles).length).toBeGreaterThan(0);
    expect(Object.keys(index.records.source_realizations).length).toBeGreaterThan(0);
    expect(Object.keys(index.source_skill_memberships).length).toBeGreaterThan(0);
    expect(index.output_membership.every((member: { source_refs: string[] }) => member.source_refs.length > 0)).toBe(true);
    for (const record of Object.values(index.records.bundles) as Array<{ output_path: string }>) {
      expect(physical).toContain(record.output_path);
    }
    const provenance = JSON.parse(await readFile(join(generationDir, "generation-provenance.json"), "utf8"));
    expect(provenance.source_revisions).toHaveLength(prepared.preSealStatus.sources.length);
    expect(provenance.accepted_root_outputs.S10.length).toBeGreaterThan(0);
    expect(Object.values(provenance.accepted_root_outputs).every((paths: unknown) => Array.isArray(paths) && paths.length > 0)).toBe(true);

    for (const ref of approval.retained_cas) {
      expect(physical).toContain(`cas/${ref}`);
      expect(await prepared.store.getArtifact(ref)).not.toBeNull();
    }

    const resolved = await resolveApprovedGeneration(approval.generation_id, prepared.generationRoot);
    expect(resolved.approval).toEqual(approval);
    expect(resolved.candidate_manifest).toBe(join(generationDir, "projection/.ariadne/metis/navigation/generation-manifest.json"));

    expect(status.approval_state).toBe("approved");
    expect(status.activation_state).toBe("inactive");
    expect(status.run_complete).toBe(false);
    expect(status.stage).toBe("S11");
    expect(status.status).toBe("ready_to_activate");
    expect(status.stage_roots.S11).toBe(computeCanonicalDigest(approval, SEAL_DOMAIN));
  });

  it("blocks sealing on pending obligations, incomplete completion evidence, untrusted pilots and foreign gate claims", async () => {
    const prepared = await prepare();

    const pendingStatus: RunStatus = {
      ...prepared.preSealStatus,
      pending_obligations: [...prepared.preSealStatus.pending_obligations, {
        id: "ob:test:pending",
        stage: "S02",
        scope_key: "fixture",
        requirement_ids: ["R02"],
        claim_ref: "clm:fixture",
        required_method: "external-judgment",
        minimum_evidence: "satisfied_by_accepted_verdict",
        reason: "Fixture pending obligation",
        predecessor_refs: [],
      }],
    };
    await prepared.store.saveRunStatus(pendingStatus);
    await expect(sealPreparedGeneration(prepared)).rejects.toMatchObject({ code: "PENDING_GENERATION_OBLIGATIONS" });
    const afterPending = await getCompositionStatus(prepared.preSealStatus.run_id, prepared.store);
    expect(afterPending.approval_state).toBe("unapproved");
    expect(afterPending.activation_state).toBe("inactive");
    const retained = afterPending.failed_stage_evidence?.S11 ?? [];
    expect(retained.length).toBeGreaterThan(0);
    for (const ref of retained) expect(await prepared.store.getJson<unknown>(ref)).not.toBeNull();

    await resetToPreSeal(prepared);
    const completion = CurrentLifecycleCompletionEvidenceSchema.parse(prepared.sealInput.completion_evidence);
    completion.report.requirements.R05 = { satisfied: false, missing_obligations: ["fixture:fidelity"] };
    await expect(sealPreparedGeneration(prepared, { completion_evidence: completion }))
      .rejects.toThrow(/INCOMPLETE_PRESEAL_COMPLETION_REPORT|STALE_COMPLETION_REPORT/);

    await resetToPreSeal(prepared);
    const pilot = structuredClone(prepared.sealInput.host_pilot) as Record<string, any>;
    pilot.execution.host_identity.trust_boundary = "untrusted_self_report";
    await expect(sealPreparedGeneration(prepared, { host_pilot: pilot }))
      .rejects.toMatchObject({ code: "INVALID_HOST_PILOT" });

    await resetToPreSeal(prepared);
    await expect(sealPreparedGeneration(prepared, { candidate_gate_report: foreignGateReport(prepared) }))
      .rejects.toMatchObject({ code: "FOREIGN_GENERATION_GATE_REPORT" });

    await resetToPreSeal(prepared);
    const tamperedComparison = prepared.preSealStatus.stage_roots.S06!;
    const comparisonPath = join(prepared.store.casDir, tamperedComparison.slice(0, 2), tamperedComparison);
    const originalComparison = await readFile(comparisonPath);
    await writeFile(comparisonPath, "{ \"tampered\": true }\n");
    await expect(sealPreparedGeneration(prepared))
      .rejects.toThrow(/INVALID_ACCEPTED_STAGE_CAS|MISSING_REQUIRED_COMPARISON|STALE_GENERATION_EVIDENCE/);
    await writeFile(comparisonPath, originalComparison);
  });

  it("rejects candidate membership drift and never trusts index-only artifacts", async () => {
    const prepared = await prepare();
    const extra = join(prepared.candidateRoot, "unescaped-extra.txt");
    await writeFile(extra, "not owned by the candidate manifest\n");
    await expect(sealPreparedGeneration(prepared)).rejects.toMatchObject({ code: "GENERATION_MEMBERSHIP_MISMATCH" });
    await unlink(extra);
    await resetToPreSeal(prepared);

    const approval = await sealPreparedGeneration(prepared);
    const generationDir = join(prepared.generationRoot, approval.generation_digest);
    const textFiles = (await listFiles(generationDir)).filter((path) => path.endsWith(".json") && path !== "approval.json");
    for (const path of textFiles) {
      const text = await readFile(join(generationDir, path), "utf8");
      expect(text).not.toContain(approval.generation_id.slice("generation:".length));
      expect(text).not.toContain(approval.generation_digest);
    }
    const acceptedRun = JSON.parse(await readFile(join(generationDir, "accepted-run.json"), "utf8"));
    expect(Object.keys(acceptedRun.stage_roots).some((key) => /^S1[12]/.test(key))).toBe(false);
    expect(acceptedRun.result_dependencies.S10 ?? acceptedRun.result_dependencies[acceptedRun.stage_roots.S10]).toBeDefined();
  });

  it("reproduces the same generation identity for identical accepted inputs and receipt bytes", async () => {
    const prepared = await prepare();
    const first = await sealPreparedGeneration(prepared);
    const firstFiles = await listFiles(join(prepared.generationRoot, first.generation_digest));
    const firstBytes = await Promise.all(firstFiles.map((path) => readFile(join(prepared.generationRoot, first.generation_digest, path))));

    await prepared.store.saveRunStatus(prepared.preSealStatus);
    const second = await sealPreparedGeneration(prepared);
    expect(second).toEqual(first);
    expect(await listFiles(join(prepared.generationRoot, second.generation_digest))).toEqual(firstFiles);
    const secondBytes = await Promise.all(firstFiles.map((path) => readFile(join(prepared.generationRoot, second.generation_digest, path))));
    for (const [index, bytes] of firstBytes.entries()) expect(bytes.equals(secondBytes[index]!)).toBe(true);

    // A different receipt identity is a distinct input even when scores match.
    await prepared.store.saveRunStatus(prepared.preSealStatus);
    const changedPilot = structuredClone(prepared.sealInput.host_pilot) as Record<string, any>;
    changedPilot.execution.run_handle = "different-fixture-run-handle";
    const changed = await sealPreparedGeneration(prepared, { host_pilot: changedPilot });
    expect(changed.generation_id).not.toBe(first.generation_id);
    expect(await resolveApprovedGeneration(changed.generation_id, prepared.generationRoot)).toBeDefined();
  });

  it("keeps approval and activation separate and retains prior generations after rejection", async () => {
    const prepared = await prepare();
    const approval = await sealPreparedGeneration(prepared);
    const status = await getCompositionStatus(prepared.preSealStatus.run_id, prepared.store);
    expect(status.activation_state).toBe("inactive");
    expect(status.run_complete).toBe(false);
    expect(status.pending_obligations.some((obligation) => obligation.stage === "S12")).toBe(false);

    const { describeCompletion } = await import("../../src/metis/composition/coordinator.js");
    const completion = await describeCompletion(prepared.preSealStatus.run_id, prepared.store);
    expect(completion.approval_state).toBe("approved");
    expect(completion.activation_state).toBe("inactive");
    expect(completion.requirements.R09.satisfied).toBe(false);
    expect(completion.requirements.R10.satisfied).toBe(false);

    await prepared.store.saveRunStatus(prepared.preSealStatus);
    await expect(sealPreparedGeneration(prepared, { host_pilot: {} })).rejects.toThrow(/Invalid input|INVALID_HOST_PILOT/);
    expect(await resolveApprovedGeneration(approval.generation_id, prepared.generationRoot)).toBeDefined();
    expect((await listFiles(join(prepared.generationRoot, approval.generation_digest))).length).toBeGreaterThan(0);
  });
});
