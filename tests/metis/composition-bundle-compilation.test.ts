import { describe, expect, it } from "vitest";
import { mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { FileAnalysisArtifactStore } from "../../src/metis/composition/store.js";
import {
  continueComposition,
  getCompositionStatus,
  prepareStage,
  startComposition,
  submitStage,
} from "../../src/metis/composition/coordinator.js";
import {
  compileSharedBundles,
  BundleCompilationError,
} from "../../src/metis/composition/bundle-compilation.js";
import { runComposeCommand } from "../../src/metis/cli/compose.js";
import type {
  CompositionPlan,
  ModeDefinition,
  PredicateNode,
  RunStatus,
  WorkSubmission,
} from "../../src/metis/composition/types.js";
import { canonicalSerialize } from "../../src/metis/composition/canonical-serialization.js";
import {
  completeS01,
  completeS02,
  completeS03WithIndependentCore,
  compositionRequest,
  compositionStorageRoot,
} from "./composition-fixtures.js";

const BUNDLE_ASSETS = {
  "scripts/verify.sh": { content: "#!/bin/bash\nexit 0\n", git_mode: "100755", kind: "script" },
  "refs/schema.json": { content: '{"type":"object"}', git_mode: "100644", kind: "reference" },
  "templates/workflow.md": { content: "# Workflow Template", git_mode: "100644", kind: "template" },
} as const;

async function setupCompletedS04(tempDir: string) {
  const store = new FileAnalysisArtifactStore(tempDir);
  const storageRoot = compositionStorageRoot();

  const request = {
    ...compositionRequest(tempDir),
    task_domain: "agentic-coding",
    target_profiles: ["portable", "claude-code"],
  };

  const status = await startComposition(request, store, { storageRoot });

  const { status: s01Status } = await completeS01(status, store, { storageRoot });
  const { status: s02Status } = await completeS02(s01Status, store, { storageRoot });
  const { status: s03Status, ir: s01IR } = await completeS03WithIndependentCore(s02Status, store, { storageRoot });

  // S04 Composition Plan
  const s04Set = await prepareStage(s03Status, "S04", store);

  const bundleSpecs: Record<string, any> = {
    "bundle:core:contracts": {
      bundle_ref: "bundle:core:contracts",
      single_responsibility_claim: "Shared execution contracts and schema validation logic",
      entry_operation: "validateAndExecute",
      atom_instance_refs: ["atom:skill:mattpocock-skills:ask-matt:core"],
      typed_contracts: {
        inputs: { query: "string", options: "object" },
        outputs: { result: "string", status: "string" },
      },
      capability_metadata: {
        task_type: "contract-validation",
        description: "Executes verified schema and contract boundaries",
        supported_tools: ["bash", "file_read"],
      },
      runtime_requirements: {
        target_profiles: ["portable", "claude-code"],
        required_bins: ["node"],
      },
      dependencies: [],
      asset_refs: ["scripts/verify.sh", "refs/schema.json"],
    },
    "bundle:extended:workflow": {
      bundle_ref: "bundle:extended:workflow",
      single_responsibility_claim: "Higher order workflow orchestration across composed bundles",
      entry_operation: "orchestrateWorkflow",
      atom_instance_refs: ["atom:skill:obra-superpowers:executing-plans:core"],
      typed_contracts: {
        inputs: { plan: "object" },
        outputs: { success: "boolean" },
      },
      capability_metadata: {
        task_type: "orchestration",
        description: "Orchestrates dependent operations",
      },
      dependencies: [
        {
          target_bundle_ref: "bundle:core:contracts",
          kind: "setup",
          required: true,
        },
      ],
      asset_refs: ["templates/workflow.md"],
    },
  };

  const modes: Record<string, any> = {
    "mode:strict": {
      mode_ref: "mode:strict",
      mode_name: "strict",
      typed_parameters: { strictness_level: "high" },
      predicate: { kind: "equals", field: "task_mode", value: "strict" },
      body: "Enforce strict fail-fast invariant checks and zero-tolerance verification with SENTINEL_STRICT_ALPHA",
      is_default: false,
    },
    "mode:standard": {
      mode_ref: "mode:standard",
      mode_name: "standard",
      typed_parameters: {},
      predicate: { kind: "constant", value: true },
      body: "Execute operations under standard production timeout and deterministic guarantees with SENTINEL_STANDARD_BETA",
      is_default: true,
    },
  };

  const sourceRealizations: Record<string, any> = {};
  for (const skillId of Object.keys(s01IR.skills)) {
    const skillObj = s01IR.skills[skillId];
    sourceRealizations[skillId] = {
      source_skill_id: skillId,
      ordered_bundle_instances: [
        {
          bundle_ref: "bundle:core:contracts",
          mode_bindings: { mode: "standard" },
          parameters: { timeout_ms: 10000 },
        },
      ],
      mode_bindings: { active_mode: "standard" },
      delta_refs: [],
      context_mappings: { env: "context.env" },
      target_profile: "portable",
      covered_obligations: skillObj.obligations.map((o: any) => o.ref),
    };
  }

  const practiceDispositions: Record<string, any> = {
    "practice:tdd": {
      action: "compose",
      rationale: "Composed into single-responsibility verification bundle preserving test-first invariant",
    },
  };

  await submitStage(s03Status, {
    request_id: s04Set.request.request_id,
    run_id: s03Status.run_id,
    run_revision: s03Status.run_revision,
    kind: "composition",
    submitter_id: "agent:test-oracle",
    verdicts: {
      bundle_specs: bundleSpecs,
      modes,
      source_realizations: sourceRealizations,
      practice_dispositions: practiceDispositions,
    },
    rationale: "Complete valid composition plan",
    evidence_refs: ["ev:s04:complete"],
  }, store);

  const postS04 = await getCompositionStatus(status.run_id, store);
  return { store, status: postS04, s01IR, bundleSpecs, modes };
}

describe("S05 Compile Reproducible Shared Bundles", () => {
  it("compiles physical bundles deterministically storing common operational bodies once per bundle closure", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-compile-bundles-"));
    try {
      const { store, status } = await setupCompletedS04(tempDir);

      const { artifactSet, updatedStatus } = await compileSharedBundles(status, store, {
        assets: {
          "scripts/verify.sh": { content: "#!/bin/bash\nexit 0\n", git_mode: "100755", kind: "script" },
          "refs/schema.json": { content: '{"type":"object"}', git_mode: "100644", kind: "reference" },
          "templates/workflow.md": { content: "# Workflow Template", git_mode: "100644", kind: "template" },
        },
      });

      expect(artifactSet.stage).toBe("S05");
      expect(artifactSet.stage_input_root).toBe(status.stage_roots.S04);
      expect(updatedStatus.stage_roots.S05_bundles).toBeDefined();

      const coreBundle = artifactSet.bundles["bundle:core:contracts"];
      expect(coreBundle).toBeDefined();
      expect(coreBundle.single_responsibility_claim).toBe("Shared execution contracts and schema validation logic");
      expect(coreBundle.entry_operation.name).toBe("validateAndExecute");
      expect(coreBundle.entry_operation.inputs).toEqual({ query: "string", options: "object" });

      // Storing common operational bodies once per bundle closure
      expect(Object.keys(coreBundle.canonical_bodies).length).toBeGreaterThan(0);
      expect(coreBundle.canonical_bodies["atom:skill:mattpocock-skills:ask-matt:core"]).toContain("Operational instruction body");

      // Verify content hash and byte length are populated
      expect(coreBundle.content_hash).toMatch(/^[a-f0-9]{64}$/);
      expect(coreBundle.byte_length).toBeGreaterThan(0);
    } finally {
      // clean up
    }
  });

  it("generates complete runnable entry responsibility and enforces dependency DAG (rejecting missing dependencies and cycles)", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-bundle-deps-"));
    try {
      const { store, status, bundleSpecs, modes } = await setupCompletedS04(tempDir);

      // 1. Valid dependency closure check
      const { artifactSet, updatedStatus } = await compileSharedBundles(status, store, { assets: BUNDLE_ASSETS });
      const extBundle = artifactSet.bundles["bundle:extended:workflow"];
      expect(extBundle.dependencies).toHaveLength(1);
      expect(extBundle.dependencies[0].target_bundle_ref).toBe("bundle:core:contracts");
      expect(artifactSet.dependency_identities["bundle:extended:workflow"]).toEqual(
        expect.arrayContaining(["bundle:core:contracts"]),
      );

      // 2. Reject missing required dependency
      const invalidMissingSpecs = JSON.parse(JSON.stringify(bundleSpecs));
      invalidMissingSpecs["bundle:broken"] = {
        bundle_ref: "bundle:broken",
        single_responsibility_claim: "Broken bundle with missing target dependency",
        entry_operation: "brokenOp",
        atom_instance_refs: [],
        dependencies: [
          { target_bundle_ref: "bundle:does_not_exist", kind: "setup", required: true },
        ],
        asset_refs: [],
      };

      // Create a corrupted S04 plan in store
      const planMissing: CompositionPlan = {
        plan_ref: "plan:missing-dep",
        core_ref: "core:dummy",
        bundle_specs: invalidMissingSpecs,
        modes,
        source_realizations: {},
        practice_dispositions: {},
        conflict_resolutions: {},
        capability_contracts: {},
        created_at: new Date().toISOString(),
      };
      const planDigest = await store.putJson(planMissing);
      const corruptedStatus: RunStatus = {
        ...updatedStatus,
        stage_roots: { ...updatedStatus.stage_roots, S04: planDigest },
      };
      await store.saveRunStatus(corruptedStatus);

      await expect(compileSharedBundles(corruptedStatus, store, { assets: BUNDLE_ASSETS })).rejects.toThrow(
        /Missing required bundle dependency 'bundle:does_not_exist' for bundle 'bundle:broken'/,
      );

      // 3. Reject cyclic dependencies
      const cyclicSpecs = JSON.parse(JSON.stringify(bundleSpecs));
      cyclicSpecs["bundle:core:contracts"].dependencies = [
        { target_bundle_ref: "bundle:extended:workflow", kind: "setup", required: true },
      ];
      const cyclicPlan: CompositionPlan = {
        plan_ref: "plan:cyclic-dep",
        core_ref: "core:dummy",
        bundle_specs: cyclicSpecs,
        modes,
        source_realizations: {},
        practice_dispositions: {},
        conflict_resolutions: {},
        capability_contracts: {},
        created_at: new Date().toISOString(),
      };
      const cyclicDigest = await store.putJson(cyclicPlan);
      const cyclicStatus: RunStatus = {
        ...updatedStatus,
        stage_roots: { ...updatedStatus.stage_roots, S04: cyclicDigest },
      };
      await store.saveRunStatus(cyclicStatus);

      await expect(compileSharedBundles(cyclicStatus, store, { assets: BUNDLE_ASSETS })).rejects.toThrow(
        /Cycle detected in bundle dependencies involving 'bundle:(core:contracts|extended:workflow)'/,
      );
    } finally {
      // clean up
    }
  });

  it("renders every accepted mode body and binding without editing old markdown sections in place; adding a 3rd mode preserves first two behaviors and sentinels", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-bundle-modes-"));
    try {
      const { store, status, bundleSpecs, modes } = await setupCompletedS04(tempDir);

      // Initial compilation with 2 modes
      const { artifactSet: setInitial, updatedStatus: afterInitialCompile } = await compileSharedBundles(status, store, { assets: BUNDLE_ASSETS });
      const bundleInitial = setInitial.bundles["bundle:core:contracts"];

      expect(bundleInitial.rendered_modes["mode:strict"].rendered_body).toContain("SENTINEL_STRICT_ALPHA");
      expect(bundleInitial.rendered_modes["mode:standard"].rendered_body).toContain("SENTINEL_STANDARD_BETA");

      const strictBodyInitial = bundleInitial.rendered_modes["mode:strict"].rendered_body;
      const standardBodyInitial = bundleInitial.rendered_modes["mode:standard"].rendered_body;

      // Add a 3rd mode with SENTINEL_STREAMING_GAMMA
      const updatedModes: Record<string, ModeDefinition> = {
        ...modes,
        "mode:streaming": {
          mode_ref: "mode:streaming",
          mode_name: "streaming",
          typed_parameters: { chunk_size: "number" },
          predicate: { kind: "equals", field: "task_mode", value: "streaming" },
          body: "Emit low-latency incremental tokens under stream protocol with SENTINEL_STREAMING_GAMMA",
          is_default: false,
        },
      };

      const updatedPlan: CompositionPlan = {
        plan_ref: "plan:three-modes",
        core_ref: "core:dummy",
        bundle_specs: bundleSpecs,
        modes: updatedModes,
        source_realizations: {},
        practice_dispositions: {},
        conflict_resolutions: {},
        capability_contracts: {},
        created_at: new Date().toISOString(),
      };
      const planDigest = await store.putJson(updatedPlan);
      const updatedStatus: RunStatus = {
        ...afterInitialCompile,
        stage_roots: { ...afterInitialCompile.stage_roots, S04: planDigest },
      };
      await store.saveRunStatus(updatedStatus);

      const { artifactSet: setWith3Modes } = await compileSharedBundles(updatedStatus, store, { assets: BUNDLE_ASSETS });
      const bundleWith3 = setWith3Modes.bundles["bundle:core:contracts"];

      // Assert adding a 3rd mode preserved the first two behaviors and sentinels identically
      expect(bundleWith3.rendered_modes["mode:strict"].rendered_body).toBe(strictBodyInitial);
      expect(bundleWith3.rendered_modes["mode:standard"].rendered_body).toBe(standardBodyInitial);

      // And the third mode is rendered with its sentinel
      expect(bundleWith3.rendered_modes["mode:streaming"].rendered_body).toContain("SENTINEL_STREAMING_GAMMA");
      expect(bundleWith3.rendered_modes["mode:streaming"].mode_name).toBe("streaming");
    } finally {
      // clean up
    }
  });

  it("localizes scripts, templates, references and binary assets by exact digests/modes and rejects parent traversal (..) or link escapes", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-bundle-assets-"));
    try {
      const { store, status, bundleSpecs, modes } = await setupCompletedS04(tempDir);

      // 1. Valid localization
      const { artifactSet, updatedStatus } = await compileSharedBundles(status, store, {
        assets: {
          "scripts/verify.sh": { content: "#!/usr/bin/env bash\necho 1", git_mode: "100755", kind: "script" },
          "refs/schema.json": { content: '{"contract": true}', git_mode: "100644", kind: "reference" },
          "templates/workflow.md": { content: "# Workflow Template", git_mode: "100644", kind: "template" },
        },
      });

      const coreBundle = artifactSet.bundles["bundle:core:contracts"];
      expect(coreBundle.localized_assets).toHaveLength(2);

      const scriptAsset = coreBundle.localized_assets.find((a) => a.asset_ref === "scripts/verify.sh")!;
      expect(scriptAsset.git_mode).toBe("100755");
      expect(scriptAsset.asset_kind).toBe("script");
      expect(scriptAsset.content_digest).toMatch(/^[a-f0-9]{64}$/);

      const refAsset = coreBundle.localized_assets.find((a) => a.asset_ref === "refs/schema.json")!;
      expect(refAsset.git_mode).toBe("100644");
      expect(refAsset.asset_kind).toBe("reference");

      // 2. Reject parent traversal in asset_refs
      const unsafeAssetSpecs = JSON.parse(JSON.stringify(bundleSpecs));
      unsafeAssetSpecs["bundle:core:contracts"].asset_refs = ["../../etc/passwd"];

      const unsafePlan: CompositionPlan = {
        plan_ref: "plan:unsafe-assets",
        core_ref: "core:dummy",
        bundle_specs: unsafeAssetSpecs,
        modes,
        source_realizations: {},
        practice_dispositions: {},
        conflict_resolutions: {},
        capability_contracts: {},
        created_at: new Date().toISOString(),
      };
      const planDigest = await store.putJson(unsafePlan);
      const unsafeStatus: RunStatus = {
        ...updatedStatus,
        stage_roots: { ...updatedStatus.stage_roots, S04: planDigest },
      };
      await store.saveRunStatus(unsafeStatus);

      await expect(compileSharedBundles(unsafeStatus, store)).rejects.toThrow(
        /Unsafe asset path '..\/..\/etc\/passwd' must use canonical relative POSIX segments/,
      );

      // 3. Reject unsafe package dependencies
      const unsafePkgSpecs = JSON.parse(JSON.stringify(bundleSpecs));
      unsafePkgSpecs["bundle:core:contracts"].runtime_requirements = {
        required_bins: ["../../bin/malicious"],
      };
      const unsafePkgPlan: CompositionPlan = {
        plan_ref: "plan:unsafe-pkg",
        core_ref: "core:dummy",
        bundle_specs: unsafePkgSpecs,
        modes,
        source_realizations: {},
        practice_dispositions: {},
        conflict_resolutions: {},
        capability_contracts: {},
        created_at: new Date().toISOString(),
      };
      const planPkgDigest = await store.putJson(unsafePkgPlan);
      const unsafePkgStatus: RunStatus = {
        ...updatedStatus,
        stage_roots: { ...updatedStatus.stage_roots, S04: planPkgDigest },
      };
      await store.saveRunStatus(unsafePkgStatus);

      await expect(compileSharedBundles(unsafePkgStatus, store, { assets: BUNDLE_ASSETS })).rejects.toThrow(
        /Package dependency '..\/..\/bin\/malicious' must be a symbolic package reference, not a local path/,
      );
    } finally {
      // clean up
    }
  });

  it("emits ArtifactSet with complete output membership, dependency/load identities and per-stage input root; identical accepted inputs yield identical bytes and hashes", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-bundle-idempotency-"));
    try {
      const { store, status } = await setupCompletedS04(tempDir);

      const result1 = await compileSharedBundles(status, store, { assets: BUNDLE_ASSETS });
      const result2 = await compileSharedBundles(result1.updatedStatus, store, { assets: BUNDLE_ASSETS });

      // Output artifacts are completely deterministic
      expect(result1.artifactSet.artifact_set_ref).toBe(result2.artifactSet.artifact_set_ref);
      expect(canonicalSerialize(result1.artifactSet)).toBe(canonicalSerialize(result2.artifactSet));

      // Output memberships are complete and sorted
      expect(result1.artifactSet.output_memberships.length).toBe(2);
      expect(result1.artifactSet.output_memberships[0].path).toMatch(/^bundles\//);

      // Stage input root matches stage S04 root
      expect(result1.artifactSet.stage_input_root).toBe(status.stage_roots.S04);

      // Usability policy
      expect(result1.artifactSet.bundles["bundle:core:contracts"].usability_policy).toEqual({
        policy_version: "1.0.0",
        truncate_allowed: false,
        full_instructions_conserved: true,
      });

      // Structural checks are explicitly labeled "structural", never "behavioral"
      const checks = Object.values(result1.artifactSet.structural_checks);
      expect(checks.length).toBeGreaterThan(0);
      for (const chk of checks) {
        expect(chk.category).toBe("structural");
        expect(chk.passed).toBe(true);
      }
    } finally {
      // clean up
    }
  });

  it("exposes compose compile and continue through the CLI", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-bundle-cli-"));
    try {
      const { status } = await setupCompletedS04(tempDir);
      const assetsFile = join(tempDir, "assets.json");
      await writeFile(assetsFile, JSON.stringify({
        schema_version: "1.0.0",
        assets: Object.fromEntries(
          Object.entries(BUNDLE_ASSETS).map(([ref, asset]) => [ref, { ...asset, encoding: "utf8" }]),
        ),
      }));

      // 1. Run compose compile via CLI
      const compileRes = await runComposeCommand(
        ["compile", "--run", status.run_id, "--assets-manifest", assetsFile, "--out", tempDir, "--json"],
        { cwd: tempDir },
      );
      expect(compileRes.exitCode).toBe(0);
      const parsedCompile = JSON.parse(compileRes.stdout);
      expect(parsedCompile.status).toBe("success");
      expect(parsedCompile.data.artifactSet.artifact_set_ref).toMatch(/^artifact-set:bundles:/);

      // 2. Run compose continue via CLI
      const continueRes = await runComposeCommand(
        ["continue", "--run", status.run_id, "--out", tempDir, "--json"],
        { cwd: tempDir },
      );
      expect(continueRes.exitCode).toBe(0);
      const parsedContinue = JSON.parse(continueRes.stdout);
      expect(parsedContinue.status).toBe("success");
      expect(parsedContinue.data.stage_roots.S05_bundles).toBeDefined();
    } finally {
      // clean up
    }
  });
});
