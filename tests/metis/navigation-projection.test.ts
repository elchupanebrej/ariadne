// Downstream navigation regression: consumes a prepared Thread; this cannot count as empty-state synthesis acceptance.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { SkillCatalogCandidateInput } from "../../src/metis/navigation/candidate-catalog.js";
import {
  NAVIGATION_PROJECTION_PATHS,
  NavigationSlugConflictError,
  compileNavigationProjection,
  inspectNavigationCatalog,
  planNavigationRoute,
  recommendFromNavigationCatalog,
} from "../../src/metis/navigation/projection.js";
import type { MasterThreadManifest } from "../../src/metis/reconstruction/moirai-schema.js";

const GATE_NAMES = [
  "SCHEMA_AND_AST_GATE",
  "KAHN_DAG_CHAINABILITY_GATE",
  "B7_AUTONOMOUS_TESTS_GATE",
  "ARCHITECTURE_ORACLE_AND_BENCHMARK_GATE",
] as const;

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

function masterThread(skillId = "bug-fix"): MasterThreadManifest {
  return {
    version: "1.0.0",
    schema_revision: "2.0.0",
    last_reweaved_at: "2026-10-20T12:00:00.000Z",
    entry_phase_id: "entry",
    phases: [
      {
        id: "entry",
        name: "Entry",
        description: "Frame the requested change.",
        active_micro_skill_id: skillId,
        evidentiary_rung: 4,
        input_pointers: ["TASK_PROMPT"],
        output_pointers: ["TASK_PROMPT"],
        gate: { kind: "review", applicability: "unknown" },
        transitions: [],
        invariants: ["Unknown gates stay applicable."],
      },
    ],
    bypasses: [],
    provenance_digests: {
      entry: {
        active_skill_id: skillId,
        canonical_ast_hash: `canonical-${skillId}`,
        source_commit_sha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      },
    },
  };
}

function input(overrides: Record<string, unknown> = {}) {
  return {
    snapshot_id: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    declared_overlays: ["host-neutral"],
    master_thread: masterThread(),
    skills: [
      {
        candidate: candidate("bug-fix"),
        source_path: "substrate/skills/bug-fix/SKILL.md",
        content: "---\nname: bug-fix\n---\n\n# Bug Fix\n",
      },
    ],
    ...overrides,
  };
}

describe("navigation projection compiler", () => {
  it("emits the complete framework-neutral output set with one snapshot provenance", () => {
    const result = compileNavigationProjection(input());
    const byPath = new Map(result.outputs.map((file) => [file.path, file]));
    const generation = JSON.parse(byPath.get(NAVIGATION_PROJECTION_PATHS.generationManifest)!.content);
    const masterPath = JSON.parse(byPath.get(NAVIGATION_PROJECTION_PATHS.masterPath)!.content);
    const catalog = JSON.parse(byPath.get(NAVIGATION_PROJECTION_PATHS.skillCatalog)!.content);

    expect(result.outputs.map((file) => file.path).sort()).toEqual([
      ".agents/skills/ariadne-navigator/SKILL.md",
      ".agents/skills/bug-fix/SKILL.md",
      NAVIGATION_PROJECTION_PATHS.generationManifest,
      NAVIGATION_PROJECTION_PATHS.masterPath,
      NAVIGATION_PROJECTION_PATHS.skillCatalog,
    ].sort());
    expect(result.outputs.every((file) => file.path.startsWith(".agents/skills/") || file.path.startsWith(".ariadne/metis/navigation/"))).toBe(true);
    expect(masterPath.snapshot_id).toBe(input().snapshot_id);
    expect(masterPath.entry_phase_id).toBe("entry");
    expect(masterPath.phases[0].gate).toEqual({ kind: "review", applicability: "unknown" });
    expect(masterPath.phases[0].active_micro_skill_id).toBe("bug-fix");
    expect(catalog.skills.map((skill: { skill_id: string }) => skill.skill_id)).toEqual(["bug-fix"]);
    expect(catalog.skills[0].task_capabilities).toContain("master-phase:entry");
    expect(catalog.skills[0].source_snapshot_id).toBe(input().snapshot_id);
    expect(byPath.get(".agents/skills/bug-fix/SKILL.md")?.content).toContain("# Bug Fix");
    expect(byPath.get(".agents/skills/ariadne-navigator/SKILL.md")?.content).toMatch(/automatic mode is available only when the user explicitly requests it/i);
    expect(byPath.get(".agents/skills/ariadne-navigator/SKILL.md")?.content).toContain("one next step");
    expect(byPath.get(".agents/skills/ariadne-navigator/SKILL.md")?.content).toContain("master-phase:<phase-id>");
    expect(generation).toMatchObject({
      snapshot_id: input().snapshot_id,
      gate_state: { status: "passed" },
      declared_overlays: ["host-neutral"],
      expected_outputs: expect.arrayContaining([NAVIGATION_PROJECTION_PATHS.generationManifest]),
    });
    expect(generation.provenance_links.every((link: { snapshot_id: string }) => link.snapshot_id === input().snapshot_id)).toBe(true);
    for (const [path, digest] of Object.entries(generation.output_digests)) {
      expect(digest).toBe(createHash("sha256").update(byPath.get(path)!.content, "utf8").digest("hex"));
    }
    expect(result.outputs.some((file) => /(?:claude|gemini|codex).*manifest/i.test(file.path))).toBe(false);
  });

  it("produces identical paths and bytes when the approved snapshot is unchanged", () => {
    const first = compileNavigationProjection(input());
    const second = compileNavigationProjection(input());
    expect(second.outputs).toEqual(first.outputs);
  });

  it("stops on an existing accepted-skill slug conflict without emitting a replacement", () => {
    expect(() => compileNavigationProjection(input({ existing_skill_slugs: ["bug-fix"] })))
      .toThrow(NavigationSlugConflictError);
  });

  it("rejects a Master Path reference that has no gate-approved skill projection", () => {
    expect(() => compileNavigationProjection({
      ...input(),
      master_thread: masterThread("not-approved"),
    })).toThrow(/not-approved.*gate-approved/i);
  });

  it("projects declared scripts and references as part of the accepted skill bundle", () => {
    const scripted = candidate("scripted");
    scripted.manifest.scripts = [{
      name: "verify",
      operation_id: "verify:scripted",
      path: "scripts/verify.sh",
      executable: true,
    }];
    scripted.manifest.references = [{
      name: "guide",
      artifact_id: "guide:scripted",
      path: "references/guide.md",
    }];
    const result = compileNavigationProjection({
      ...input(),
      master_thread: masterThread("scripted"),
      skills: [{
        candidate: scripted,
        source_path: "substrate/skills/scripted/SKILL.md",
        content: "---\nname: scripted\n---\n\n# Scripted\n",
        supporting_files: [
          { path: "scripts/verify.sh", content: "#!/bin/sh\nexit 0\n" },
          { path: "references/guide.md", content: "# Guide\n" },
        ],
      }],
    });
    const script = result.outputs.find((file) => file.path === ".agents/skills/scripted/scripts/verify.sh");
    expect(script?.content).toBe("#!/bin/sh\nexit 0\n");
    expect(script?.executable).toBe(true);
    expect(result.outputs.some((file) => file.path === ".agents/skills/scripted/references/guide.md")).toBe(true);
  });

  it("wires catalog inspection, one-skill recommendation, and route planning to the projected contracts", () => {
    const result = compileNavigationProjection(input());
    const byPath = new Map(result.outputs.map((file) => [file.path, file]));
    const catalog = JSON.parse(byPath.get(NAVIGATION_PROJECTION_PATHS.skillCatalog)!.content);
    const masterPath = JSON.parse(byPath.get(NAVIGATION_PROJECTION_PATHS.masterPath)!.content);

    expect(inspectNavigationCatalog(catalog).skills.map((skill) => skill.skill_id)).toEqual(["bug-fix"]);
    expect(recommendFromNavigationCatalog(catalog, {
      task_capabilities: [{ id: "change", importance: "required" }],
      host: { runtime_id: "codex", capabilities: ["shell"] },
    }).recommendation).toEqual({ skill_id: "bug-fix" });
    expect(planNavigationRoute(masterPath, catalog, {
      requirements: ["change"],
      context: { TASK_PROMPT: "Fix the bug" },
    }).status).toBe("routed");
  });
});
