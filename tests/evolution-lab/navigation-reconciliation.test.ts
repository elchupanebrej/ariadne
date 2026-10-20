import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  applyFileSetAtomically,
  compileNavigationProjection,
  planNavigationPromotion,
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

function candidate(id: string): SkillCatalogCandidateInput {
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
      attestation_id: "11111111-1111-4111-8111-111111111111",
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

function projection(snapshotId: string, ids: string[]): NavigationProjection {
  return compileNavigationProjection({
    snapshot_id: snapshotId,
    master_thread: thread(snapshotId),
    skills: ids.map((id) => ({
      candidate: candidate(id),
      source_path: `substrate/skills/${id}/SKILL.md`,
      content: `---\nname: ${id}\n---\n\n# ${id}\n`,
    })),
  });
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

describe("navigation output reconciliation", () => {
  it("removes only unchanged demoted outputs and preserves edited ones with a conflict report", async () => {
    const root = await mkdtemp(join(tmpdir(), "navigation-reconcile-"));
    tempDirectories.push(root);
    const substrateRoot = join(root, ".harness-lab", "substrate");
    const firstProjection = projection("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", ["tdd", "lint", "shellcheck"]);
    const firstStage = await stageProjection(root, firstProjection);
    const firstPlan = await planNavigationPromotion({ root, substrateRoot, projection: firstProjection, stagedRoot: firstStage });
    await applyFileSetAtomically(firstPlan.writes, firstPlan.deletes, async () => undefined);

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

    await applyFileSetAtomically(nextPlan.writes, nextPlan.deletes, async () => undefined);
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
