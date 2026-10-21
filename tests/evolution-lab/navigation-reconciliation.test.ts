import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  compileNavigationProjection,
  planNavigationPromotion,
  type NavigationFileWrite,
} from "../../src/evolution-lab/navigation/index.js";
import type { SkillCatalogCandidateInput } from "../../src/evolution-lab/navigation/candidate-catalog.js";
import type { MasterThreadManifest } from "../../src/evolution-lab/reconstruction/moirai-schema.js";
import type { NavigationProjection } from "../../src/evolution-lab/navigation/projection.js";

const GATE_NAMES = [
  "SCHEMA_AND_AST_GATE",
  "KAHN_DAG_CHAINABILITY_GATE",
  "B7_AUTONOMOUS_TESTS_GATE",
  "ARCHITECTURE_ORACLE_AND_BENCHMARK_GATE",
] as const;
const tempDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

function candidate(id: string, attestationId = "11111111-1111-4111-8111-111111111111"): SkillCatalogCandidateInput {
  return {
    manifest: {
      name: id,
      description: `Approved capability for ${id}`,
      version: "1.0.0",
      tools: ["shell"],
      compatibility: ["codex"],
      canonical_basis_dimensions: ["Contracts"],
      context_in: [],
      context_out: [],
      dependencies: [],
      scripts: [],
      references: [],
      provenance: {
        canonical_ast_hash: `canonical-${id}`,
        primary_source: `fixture:${id}`,
        lineage_sources: [],
      },
    },
    gate_attestation: {
      attestation_id: attestationId,
      session_id: "22222222-2222-4222-8222-222222222222",
      evaluated_at: "2026-10-20T12:00:00.000Z",
      all_gates_passed: true,
      gates: GATE_NAMES.map((gate_name) => ({
        gate_name,
        passed: true,
        duration_ms: 1,
        assertions_evaluated: 1,
        violations: [],
      })),
      tested_skills: [id],
      thread_evidentiary_rung: 7,
      hysteresis_delta: null,
    },
    task_capabilities: ["change"],
    preferred_host_capabilities: [],
    verification_evidence: [],
  };
}

function thread(snapshotId: string): MasterThreadManifest {
  return {
    version: "1.0.0",
    schema_revision: "2.0.0",
    last_reweaved_at: "2026-10-20T12:00:00.000Z",
    entry_phase_id: "entry",
    phases: [{
      id: "entry",
      name: "Entry",
      description: "Start the task.",
      active_micro_skill_id: "tdd",
      evidentiary_rung: 4,
      input_pointers: ["TASK_PROMPT"],
      output_pointers: ["TASK_PROMPT"],
      transitions: [],
      invariants: [],
    }],
    bypasses: [],
    provenance_digests: {
      entry: {
        active_skill_id: "tdd",
        canonical_ast_hash: "canonical-tdd",
        source_commit_sha: snapshotId,
      },
    },
  };
}

function projection(
  snapshotId: string,
  ids: string[],
  attestationId = "11111111-1111-4111-8111-111111111111",
): NavigationProjection {
  return compileNavigationProjection({
    snapshot_id: snapshotId,
    master_thread: thread(snapshotId),
    skills: ids.map((id) => ({
      candidate: candidate(id, attestationId),
      source_path: `substrate/skills/${id}/SKILL.md`,
      content: `---\nname: ${id}\n---\n\n# ${id}\n`,
    })),
  });
}

function withChangedNavigatorBytes(generation: NavigationProjection): NavigationProjection {
  const navigatorPath = ".agents/skills/ariadne-navigator/SKILL.md";
  const currentNavigator = generation.outputs.find(({ path }) => path === navigatorPath)!;
  const navigatorContent = `${currentNavigator.content}\n# Updated compiler output\n`;
  const navigatorDigest = createHash("sha256").update(navigatorContent, "utf8").digest("hex");
  const manifest = {
    ...generation.generation_manifest,
    output_digests: {
      ...generation.generation_manifest.output_digests,
      [navigatorPath]: navigatorDigest,
    },
  };
  const manifestPath = ".harness-lab/navigation/generation-manifest.json";
  const manifestContent = `${JSON.stringify(manifest, null, 2)}\n`;
  return {
    ...generation,
    generation_manifest: manifest,
    outputs: generation.outputs.map((file) => {
      if (file.path === navigatorPath) {
        return {
          ...file,
          content: navigatorContent,
          content_hash: navigatorDigest,
          byte_length: Buffer.byteLength(navigatorContent, "utf8"),
        };
      }
      if (file.path === manifestPath) {
        return {
          ...file,
          content: manifestContent,
          content_hash: createHash("sha256").update(manifestContent, "utf8").digest("hex"),
          byte_length: Buffer.byteLength(manifestContent, "utf8"),
        };
      }
      return file;
    }),
  };
}

async function stageProjection(root: string, generation: NavigationProjection): Promise<string> {
  const stageRoot = join(root, "staging", generation.snapshot_id, "navigation");
  for (const output of generation.outputs) {
    const path = join(stageRoot, ...output.path.split("/"));
    await mkdir(join(path, ".."), { recursive: true });
    await writeFile(path, output.content);
  }
  return stageRoot;
}

async function materializePlan(writes: readonly NavigationFileWrite[], deletes: readonly string[]): Promise<void> {
  for (const path of deletes) await rm(path, { force: true });
  for (const write of writes) {
    await mkdir(dirname(write.path), { recursive: true });
    await writeFile(write.path, write.content, { mode: write.executable ? 0o755 : 0o644 });
  }
}

describe("navigation output reconciliation", () => {
  it("is idempotent when the exact compiled generation is already active", async () => {
    const root = await mkdtemp(join(tmpdir(), "navigation-reconcile-exact-repeat-"));
    tempDirectories.push(root);
    const substrateRoot = join(root, ".harness-lab", "substrate");
    const generation = projection("abababababababababababababababababababab", ["tdd"]);
    const stageRoot = await stageProjection(root, generation);
    const firstPlan = await planNavigationPromotion({ root, substrateRoot, projection: generation, stagedRoot: stageRoot });
    await materializePlan(firstPlan.writes, firstPlan.deletes);

    const repeatedPlan = await planNavigationPromotion({ root, substrateRoot, projection: generation, stagedRoot: stageRoot });

    expect(repeatedPlan.idempotent).toBe(true);
    expect(repeatedPlan.writes).toEqual([]);
    expect(repeatedPlan.deletes).toEqual([]);
  });

  it("does not treat a changed gate attestation as the same generation", async () => {
    const root = await mkdtemp(join(tmpdir(), "navigation-reconcile-gate-state-"));
    tempDirectories.push(root);
    const substrateRoot = join(root, ".harness-lab", "substrate");
    const snapshotId = "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
    const firstProjection = projection(snapshotId, ["tdd"]);
    const firstStage = await stageProjection(root, firstProjection);
    const firstPlan = await planNavigationPromotion({ root, substrateRoot, projection: firstProjection, stagedRoot: firstStage });
    await materializePlan(firstPlan.writes, firstPlan.deletes);

    const changedAttestation = projection(snapshotId, ["tdd"], "33333333-3333-4333-8333-333333333333");
    const changedStage = await stageProjection(root, changedAttestation);
    const changedPlan = await planNavigationPromotion({ root, substrateRoot, projection: changedAttestation, stagedRoot: changedStage });

    expect(changedPlan.idempotent).toBe(false);
    expect(changedPlan.writes.map(({ path }) => path)).toContain(join(root, ".harness-lab", "navigation", "skill-catalog.json"));
  });

  it("does not treat different compiled output digests as the same generation", async () => {
    const root = await mkdtemp(join(tmpdir(), "navigation-reconcile-output-digest-"));
    tempDirectories.push(root);
    const substrateRoot = join(root, ".harness-lab", "substrate");
    const initial = projection("ffffffffffffffffffffffffffffffffffffffff", ["tdd"]);
    const firstStage = await stageProjection(root, initial);
    const firstPlan = await planNavigationPromotion({ root, substrateRoot, projection: initial, stagedRoot: firstStage });
    await materializePlan(firstPlan.writes, firstPlan.deletes);

    const changedOutput = withChangedNavigatorBytes(initial);
    const changedStage = await stageProjection(root, changedOutput);
    const changedPlan = await planNavigationPromotion({ root, substrateRoot, projection: changedOutput, stagedRoot: changedStage });

    expect(changedPlan.idempotent).toBe(false);
    expect(changedPlan.writes.map(({ path }) => path)).toContain(join(root, ".agents", "skills", "ariadne-navigator", "SKILL.md"));
  });

  it("removes only unchanged demoted outputs and preserves edited ones with a conflict report", async () => {
    const root = await mkdtemp(join(tmpdir(), "navigation-reconcile-"));
    tempDirectories.push(root);
    const substrateRoot = join(root, ".harness-lab", "substrate");
    const firstProjection = projection("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", ["tdd", "lint", "shellcheck"]);
    const firstStage = await stageProjection(root, firstProjection);
    const firstPlan = await planNavigationPromotion({ root, substrateRoot, projection: firstProjection, stagedRoot: firstStage });
    await materializePlan(firstPlan.writes, firstPlan.deletes);

    const lintPath = join(root, ".agents", "skills", "lint", "SKILL.md");
    const shellcheckPath = join(root, ".agents", "skills", "shellcheck", "SKILL.md");
    const editedContent = `${await readFile(shellcheckPath, "utf8")}\n# Preserved local note\n`;
    await writeFile(shellcheckPath, editedContent, "utf8");

    const nextProjection = projection("bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", ["tdd"]);
    const nextStage = await stageProjection(root, nextProjection);
    const nextPlan = await planNavigationPromotion({ root, substrateRoot, projection: nextProjection, stagedRoot: nextStage });
    expect(nextPlan.conflicts).toContain("Changed managed output '.agents/skills/shellcheck/SKILL.md' was preserved during demotion");
    expect(nextPlan.deletes).toContain(lintPath);
    expect(nextPlan.deletes).not.toContain(shellcheckPath);

    await materializePlan(nextPlan.writes, nextPlan.deletes);
    expect(existsSync(lintPath)).toBe(false);
    expect(await readFile(shellcheckPath, "utf8")).toBe(editedContent);
  });

  it("rejects unexpected files in the managed navigation namespace before promotion", async () => {
    const root = await mkdtemp(join(tmpdir(), "navigation-reconcile-unexpected-"));
    tempDirectories.push(root);
    const unexpectedPath = join(root, ".harness-lab", "navigation", "local-notes.json");
    await mkdir(join(root, ".harness-lab", "navigation"), { recursive: true });
    await writeFile(unexpectedPath, "{\"local\":true}\n", "utf8");

    const nextProjection = projection("cccccccccccccccccccccccccccccccccccccccc", ["tdd"]);
    const nextStage = await stageProjection(root, nextProjection);
    await expect(planNavigationPromotion({
      root,
      substrateRoot: join(root, ".harness-lab", "substrate"),
      projection: nextProjection,
      stagedRoot: nextStage,
    })).rejects.toThrow(/unexpected.*navigation|navigation.*unexpected/i);
    expect(await readFile(unexpectedPath, "utf8")).toBe("{\"local\":true}\n");
  });

  it("rejects and preserves stray files inside an existing managed skill directory", async () => {
    const root = await mkdtemp(join(tmpdir(), "navigation-reconcile-managed-skill-stray-"));
    tempDirectories.push(root);
    const substrateRoot = join(root, ".harness-lab", "substrate");
    const firstProjection = projection("1212121212121212121212121212121212121212", ["tdd"]);
    const firstStage = await stageProjection(root, firstProjection);
    const firstPlan = await planNavigationPromotion({ root, substrateRoot, projection: firstProjection, stagedRoot: firstStage });
    await materializePlan(firstPlan.writes, firstPlan.deletes);

    const strayPath = join(root, ".agents", "skills", "tdd", "local-note.txt");
    const strayContent = "user-owned note\n";
    await writeFile(strayPath, strayContent, "utf8");
    const nextProjection = projection("3434343434343434343434343434343434343434", ["tdd"]);
    const nextStage = await stageProjection(root, nextProjection);

    await expect(planNavigationPromotion({ root, substrateRoot, projection: nextProjection, stagedRoot: nextStage }))
      .rejects.toThrow(/unexpected.*skill|managed skill.*unexpected/i);
    expect(await readFile(strayPath, "utf8")).toBe(strayContent);
  });

  it("rejects a navigation artifact without matching source provenance", async () => {
    const root = await mkdtemp(join(tmpdir(), "navigation-reconcile-provenance-"));
    tempDirectories.push(root);
    const compiled = projection("dddddddddddddddddddddddddddddddddddddddd", ["tdd"]);
    const masterPath = ".harness-lab/navigation/master-path.json";
    const manifest = {
      ...compiled.generation_manifest,
      provenance_links: compiled.generation_manifest.provenance_links.filter((link) => link.output_path !== masterPath),
    };
    const manifestContent = `${JSON.stringify(manifest, null, 2)}\n`;
    const digest = createHash("sha256").update(manifestContent).digest("hex");
    const tampered: NavigationProjection = {
      ...compiled,
      generation_manifest: manifest,
      outputs: compiled.outputs.map((file) => file.path === ".harness-lab/navigation/generation-manifest.json"
        ? { ...file, content: manifestContent, content_hash: digest, byte_length: Buffer.byteLength(manifestContent, "utf8") }
        : file),
    };
    const stageRoot = await stageProjection(root, tampered);

    await expect(planNavigationPromotion({
      root,
      substrateRoot: join(root, ".harness-lab", "substrate"),
      projection: tampered,
      stagedRoot: stageRoot,
    })).rejects.toThrow(/provenance/i);
  });
});
