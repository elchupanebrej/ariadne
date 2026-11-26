import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  AcceptedNavigationGenerationManifestSchema,
  AcceptedThreadMasterPathSchema,
  AcceptedThreadNavigationCatalogSchema,
  compileAcceptedThreadNavigationProjection,
  recommendAcceptedThreadNavigation,
  NAVIGATION_PROJECTION_PATHS,
} from "../../src/metis/navigation/accepted-thread-projection.js";
import { planAcceptedThreadRoute } from "../../src/metis/navigation/accepted-thread-routing.js";
import { openCandidateManifest } from "../../src/metis/navigation/host-runtime.js";
import { sha256 } from "../../src/metis/navigation/digest.js";
import {
  BLOCKED_BUNDLE,
  CORE_BUNDLE,
  CORE_CAPABILITY,
  EXISTING_SLUG,
  GUIDE_RELATIVE_PATH,
  STANDALONE_BUNDLE,
  STANDALONE_CAPABILITY,
  buildNavigationFixture,
  manifestPathFor,
  writeProjection,
} from "./fixtures/navigation-candidate.js";

function catalogTask(overrides: Record<string, unknown> = {}) {
  return {
    task_capabilities: [{ id: CORE_CAPABILITY, importance: "required" }],
    required_context_inputs: [],
    required_context_outputs: [],
    required_dependencies: [],
    required_modes: [],
    excluded_bundle_refs: [],
    preferred_context_inputs: [],
    preferred_context_outputs: [],
    preferred_dependencies: [],
    preferred_modes: [],
    verification_claims: [],
    host: {
      runtime_id: "framework-neutral",
      capabilities: [],
      available_bins: [],
      target_profiles: ["framework-neutral"],
    },
    clarifications: [],
    ...overrides,
  };
}

function routeRequest(overrides: Record<string, unknown> = {}) {
  return {
    requirements: [CORE_CAPABILITY],
    context: { TASK_PROMPT: "/tmp/task-prompt.txt" },
    transition_outcomes: [],
    max_routes: 8,
    guard_context: {},
    host: {
      runtime_id: "framework-neutral",
      capabilities: [],
      available_bins: [],
      target_profiles: ["framework-neutral"],
    },
    ...overrides,
  };
}

describe("S10 accepted navigation projection (Ticket 16)", () => {
  it("compiles the catalog, Master Path, navigator and individual discovery outputs from the accepted Thread", () => {
    const fixture = buildNavigationFixture();
    const { projection } = fixture;
    const catalog = AcceptedThreadNavigationCatalogSchema.parse(projection.catalog);
    const masterPath = AcceptedThreadMasterPathSchema.parse(projection.master_path);
    const manifestOutput = projection.outputs.find((output) => output.path === NAVIGATION_PROJECTION_PATHS.generationManifest)!;
    const manifest = AcceptedNavigationGenerationManifestSchema.parse(JSON.parse(manifestOutput.content!));

    expect(projection.outputs.map((output) => output.path)).toEqual([
      ".agents/skills/ariadne-navigator/SKILL.md",
      ".agents/skills/domain-context-review/references/guide.md",
      ".agents/skills/domain-context-review/SKILL.md",
      ".agents/skills/routine-engineering/SKILL.md",
      ".ariadne/metis/navigation/generation-manifest.json",
      ".ariadne/metis/navigation/master-path.json",
      ".ariadne/metis/navigation/skill-catalog.json",
    ]);
    for (const output of projection.outputs) {
      const bytes = output.content_base64 === undefined
        ? Buffer.from(output.content!, "utf8")
        : Buffer.from(output.content_base64, "base64");
      expect(sha256(bytes)).toBe(output.content_hash);
      expect(bytes.byteLength).toBe(output.byte_length);
    }

    expect(manifest.candidate_status).toBe("candidate");
    expect(manifest.approval_state).toBe("unapproved");
    expect(manifest.activation_state).toBe("inactive");
    expect(manifest.run_complete).toBe(false);
    expect(manifest.renderer_version).toBe("2.0.0");
    expect(manifest.namespace.managed_skill_slugs).toEqual(["domain-context-review", "routine-engineering"]);
    expect(manifest.namespace.owned_paths).toEqual([...manifest.expected_outputs].sort());
    expect(manifest.namespace.passthrough_skill_slugs_digest).toBe(manifest.overlay.passthrough_membership_digest);
    expect(Object.keys(manifest.input_roots).sort()).toEqual([
      "S00", "S01", "S03", "S04", "S05_bundles", "S05_realizations", "S06", "S07", "S08", "S09",
    ]);
    expect(manifest.source_revision_vector).toEqual(fixture.input.thread.source_revision_vector);
    expect(manifest.overlay).toEqual({
      overlay_id: "overlay:navigation-fixture",
      namespace: ".agents/skills",
      passthrough_membership_digest: manifest.overlay.passthrough_membership_digest,
    });
    expect(manifest.unresolved_obligations.map((obligation) => obligation.stage)).toEqual(["S10", "S11"]);
    for (const [path, contentHash] of Object.entries(manifest.output_digests)) {
      const output = projection.outputs.find((entry) => entry.path === path)!;
      expect(output.content_hash).toBe(contentHash);
    }

    expect(masterPath.candidate_status).toBe("candidate");
    expect(masterPath.approval_state).toBe("unapproved");
    expect(masterPath.workflow_graph).toEqual(fixture.input.thread.workflow_graph);
    expect(masterPath.graph_validation).toEqual({
      result: "structurally-valid",
      method: "validateWorkflowProposal",
      gate_and_semantic_claims: "not-established-by-projection",
    });
    expect(masterPath.phase_bundle_refs.map((entry) => entry.phase_id)).toEqual(["build", "plan", "review"]);
    expect(masterPath.unresolved_obligations).toEqual(manifest.unresolved_obligations);
    expect(catalog.approval_state).toBe("unapproved");
  });

  it("preserves capabilities, contracts, runtime requirements, dependency kinds and scoped evidence for eligible standalone bundles", () => {
    const fixture = buildNavigationFixture();
    const catalog = fixture.projection.catalog;
    const core = catalog.skills.find((skill) => skill.bundle_ref === CORE_BUNDLE)!;
    const standalone = catalog.skills.find((skill) => skill.bundle_ref === STANDALONE_BUNDLE)!;

    expect(core.task_capabilities).toEqual([
      CORE_CAPABILITY,
      "master-phase:build",
      "master-phase:plan",
      "master-phase:review",
    ]);
    expect(core.typed_contracts).toEqual({ inputs: { TASK_PROMPT: "task" }, outputs: { DIFF_RANGE: "diff" } });
    expect(core.runtime_requirements).toEqual({ target_profiles: ["framework-neutral"], required_bins: [] });
    expect(core.dependencies).toEqual([]);
    expect(core.gate_eligibility.status).toBe("eligible");
    expect(core.gate_eligibility.source_stage).toBe("S08");
    expect(core.gate_eligibility.source_stage_root).toBe(fixture.s08Root);
    expect(core.gate_eligibility.receipts).toHaveLength(4);
    expect(core.gate_eligibility.receipts.every((receipt) => receipt.status === "passed")).toBe(true);
    expect(core.gate_eligibility.claim_receipts.map((receipt) => receipt.claim_id)).toEqual(["clm:cap:core"]);
    expect(core.verification_evidence.map((evidence) => evidence.claim_id)).toEqual(["clm:cap:core"]);
    expect(core.definitions).toEqual({ "atom:alpha:core": expect.stringContaining("Accepted operational body") });
    expect(Object.keys(core.modes)).toEqual(["mode:standard"]);

    // The off-route bundle remains eligible and discoverable with its own capability, contract and asset.
    expect(standalone.bundle_ref).toBe(STANDALONE_BUNDLE);
    expect(standalone.task_capabilities).toEqual([CORE_CAPABILITY, STANDALONE_CAPABILITY]);
    expect(standalone.typed_contracts).toEqual({ inputs: { DOMAIN_CONTEXT: "context" }, outputs: { PLAN_POINTER: "plan" } });
    expect(standalone.phase_bindings).toEqual([]);
    expect(standalone.assets).toHaveLength(1);
    expect(standalone.assets[0]!.relative_path).toBe(GUIDE_RELATIVE_PATH);
    expect(standalone.assets[0]!.content).toContain("Accepted reference guide");
    expect(standalone.gate_eligibility.status).toBe("eligible");

    // A bundle with no accepted bundle-scoped evidence is reported, not invented into the catalog.
    expect(catalog.skills.some((skill) => skill.bundle_ref === BLOCKED_BUNDLE)).toBe(false);
    expect(catalog.rejected).toEqual([{
      bundle_ref: BLOCKED_BUNDLE,
      status: "pending",
      reason: "missing-bundle-scoped-evidence",
    }]);
  });

  it("uses gate-bound eligibility and Pareto shortlist rules while keeping soft differences visible", () => {
    const fixture = buildNavigationFixture();
    const shortlist = recommendAcceptedThreadNavigation(
      fixture.projection.catalog,
      fixture.projection.master_path,
      catalogTask({
        preferred_context_inputs: ["TASK_PROMPT", "DOMAIN_CONTEXT"],
        required_context_outputs: [],
        required_context_inputs: [],
      }),
    );
    expect(shortlist.outcome).toBe("shortlist");
    expect(shortlist.frontier_skill_ids).toEqual([CORE_BUNDLE, STANDALONE_BUNDLE]);
    expect(shortlist.excluded).toContainEqual(expect.objectContaining({
      skill_id: BLOCKED_BUNDLE,
      reason: "gate-attestation-incomplete",
    }));
    const core = shortlist.candidates.find((candidate) => candidate.skill_id === CORE_BUNDLE)!;
    const standalone = shortlist.candidates.find((candidate) => candidate.skill_id === STANDALONE_BUNDLE)!;
    expect(core.criteria.contract_compatibility.matched_preferences).toEqual(["input:TASK_PROMPT"]);
    expect(core.criteria.contract_compatibility.missing_preferences.length).toBeGreaterThan(0);
    expect(standalone.criteria.task_fit.covered).toEqual([CORE_CAPABILITY]);
    expect(core.criteria.verification_evidence.claims).toEqual([expect.objectContaining({
      claim_id: "clm:cap:core",
      status: "assessed",
      rung: 4,
    })]);

    const standaloneOnly = recommendAcceptedThreadNavigation(
      fixture.projection.catalog,
      fixture.projection.master_path,
      catalogTask({ task_capabilities: [{ id: STANDALONE_CAPABILITY, importance: "required" }] }),
    );
    expect(standaloneOnly.outcome).toBe("recommend");
    expect(standaloneOnly.recommendation).toEqual({ skill_id: STANDALONE_BUNDLE });
    expect(standaloneOnly.excluded).toContainEqual(expect.objectContaining({
      skill_id: CORE_BUNDLE,
      reason: "hard-task-mismatch",
    }));

    const excluded = recommendAcceptedThreadNavigation(
      fixture.projection.catalog,
      fixture.projection.master_path,
      catalogTask({ excluded_bundle_refs: [CORE_BUNDLE] }),
    );
    expect(excluded.excluded).toContainEqual(expect.objectContaining({
      skill_id: CORE_BUNDLE,
      reason: "excluded-by-hard-constraint",
    }));
    expect(excluded.recommendation).toEqual({ skill_id: STANDALONE_BUNDLE });
  });

  it("shows a failed off-route gate as visible rejection instead of a hard whole-catalog incompatibility", () => {
    const fixture = buildNavigationFixture({ failsStandaloneGate: "B7_AUTONOMOUS_TESTS_GATE" });
    expect(fixture.projection.catalog.skills.map((skill) => skill.bundle_ref)).toEqual([CORE_BUNDLE]);
    expect(fixture.projection.catalog.rejected).toEqual(expect.arrayContaining([
      { bundle_ref: STANDALONE_BUNDLE, status: "rejected", reason: "bundle-gate-failed" },
      { bundle_ref: BLOCKED_BUNDLE, status: "pending", reason: "missing-bundle-scoped-evidence" },
    ]));
    const result = recommendAcceptedThreadNavigation(
      fixture.projection.catalog,
      fixture.projection.master_path,
      catalogTask(),
    );
    expect(result.outcome).toBe("recommend");
    expect(result.recommendation).toEqual({ skill_id: CORE_BUNDLE });
    expect(result.excluded).toContainEqual(expect.objectContaining({
      skill_id: STANDALONE_BUNDLE,
      reason: "gate-failed",
    }));
  });

  it("builds complete routes only through the declared entry, transitions, modes and applicable gates", () => {
    const fixture = buildNavigationFixture();
    const decision = planAcceptedThreadRoute(
      fixture.projection.catalog,
      fixture.projection.master_path,
      routeRequest(),
    );
    expect(decision.status).toBe("routed");
    if (decision.status !== "routed") throw new Error("expected a routed decision");
    expect(decision.route.phase_ids).toEqual(["plan", "build", "review"]);
    expect(decision.route.workflow_transitions).toEqual([
      {
        from_phase_id: "plan",
        target_phase_id: "build",
        condition: "ON_SUCCESS",
        edge_kind: "transition",
        required_output_pointers: ["PLAN_POINTER"],
        bypassed_phase_ids: [],
      },
      {
        from_phase_id: "build",
        target_phase_id: "review",
        condition: "ON_SUCCESS",
        edge_kind: "transition",
        required_output_pointers: ["DIFF_RANGE"],
        bypassed_phase_ids: [],
      },
    ]);
    expect(decision.route.phase_mode_bindings).toEqual([
      { phase_id: "plan", mode_id: "mode:standard", mode_name: "standard", rendered_body: expect.stringContaining("Standard accepted mode body") },
      { phase_id: "build", mode_id: "mode:standard", mode_name: "standard", rendered_body: expect.stringContaining("Standard accepted mode body") },
      { phase_id: "review", mode_id: "mode:standard", mode_name: "standard", rendered_body: expect.stringContaining("Standard accepted mode body") },
    ]);
    expect(decision.route.steps.map((step) => step.skill_id)).toEqual([CORE_BUNDLE, CORE_BUNDLE, CORE_BUNDLE]);
    expect(decision.route.recovery_requirements).toEqual([]);
  });

  it("refuses partial or undeclared routes when context, guards or coverage are unavailable", () => {
    const fixture = buildNavigationFixture();
    const missingInput = planAcceptedThreadRoute(
      fixture.projection.catalog,
      fixture.projection.master_path,
      routeRequest({ context: {} }),
    );
    expect(missingInput.status).toBe("no-route");
    if (missingInput.status === "no-route") {
      expect(missingInput.reason).toMatch(/UNRESOLVED|CONTEXT|ROUTE/);
      expect(missingInput.violations.join(" ")).toMatch(/TASK_PROMPT|context/i);
    }

    const undeclaredFact = planAcceptedThreadRoute(
      fixture.projection.catalog,
      fixture.projection.master_path,
      routeRequest({ guard_context: { invented_fact: true } }),
    );
    expect(undeclaredFact.status).toBe("no-route");
    if (undeclaredFact.status === "no-route") expect(undeclaredFact.reason).toBe("UNBOUND_GUARD_CONTEXT");

    const unmetCoverage = planAcceptedThreadRoute(
      fixture.projection.catalog,
      fixture.projection.master_path,
      routeRequest({ requirements: ["cap:not-accepted"] }),
    );
    expect(unmetCoverage.status).toBe("no-route");
  });

  it("rejects broken provenance, quarantine leakage, missing references and conflicting generated slugs", () => {
    const fixture = buildNavigationFixture();
    const mutatedThread = {
      ...fixture.input,
      thread: {
        ...fixture.input.thread,
        input_roots: { ...fixture.input.thread.input_roots, S06: "f".repeat(64) },
      },
    };
    expect(() => compileAcceptedThreadNavigationProjection(mutatedThread)).toThrow(/Thread v3 digest|S06|evidence vector/);

    expect(() => buildNavigationFixture({ quarantinedAtoms: ["atom:alpha:core"] })).toThrow(/quarantin/i);
    expect(() => buildNavigationFixture({ coreTaskType: EXISTING_SLUG })).toThrow(/conflicts with/i);

    const missingBundle = {
      ...fixture.input,
      thread: {
        ...fixture.input.thread,
        workflow_graph: {
          ...fixture.input.thread.workflow_graph,
          phases: fixture.input.thread.workflow_graph.phases.map((phase) =>
            phase.phase_id === "build" ? { ...phase, active_bundle_ref: "bundle:absent" } : phase),
        },
      },
    };
    expect(() => compileAcceptedThreadNavigationProjection(missingBundle)).toThrow(/bundle:absent|Thread v3 digest|unknown|missing/i);

    const missingEvidence = {
      ...fixture.input,
      accepted_s08_result: {
        ...fixture.input.accepted_s08_result,
        bundle_navigation_evidence: fixture.input.accepted_s08_result.bundle_navigation_evidence!.filter(
          (evidence) => evidence.bundle_ref !== CORE_BUNDLE,
        ),
      },
    };
    expect(() => compileAcceptedThreadNavigationProjection(missingEvidence)).toThrow(/S08|eligibility evidence|digest/i);
  });

  it("is deterministic and reports changed managed outputs as drift without rewriting them", async () => {
    const first = buildNavigationFixture();
    const second = buildNavigationFixture();
    expect(second.projection.artifact_set_root).toBe(first.projection.artifact_set_root);
    expect(second.projection.outputs).toEqual(first.projection.outputs);

    const root = await mkdtemp(join(tmpdir(), "ariadne-navigation-drift-"));
    try {
      await writeProjection(root, first.projection);
      const opened = await openCandidateManifest(manifestPathFor(root));
      expect(opened.candidate).toBe(true);
      expect(opened.approval_state).toBe("unapproved");
      expect(opened.activation_state).toBe("inactive");
      expect(opened.generation_id).toBe(`candidate:${first.projection.artifact_set_root}`);

      const skillPath = join(root, ".agents/skills/routine-engineering/SKILL.md");
      const original = await readFile(skillPath, "utf8");
      await writeFile(skillPath, `${original}\nDrifted managed output.\n`);
      await expect(openCandidateManifest(manifestPathFor(root))).rejects.toMatchObject({
        code: "CANDIDATE_OUTPUT_DIGEST_MISMATCH",
      });
      // Drift is reported, never silently overwritten.
      expect(await readFile(skillPath, "utf8")).toContain("Drifted managed output.");

      await writeFile(skillPath, original);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
