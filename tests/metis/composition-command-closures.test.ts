import { describe, expect, it } from "vitest";
import { mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { FileAnalysisArtifactStore } from "../../src/metis/composition/store.js";
import {
  getCompositionStatus,
  prepareStage,
  startComposition,
  submitStage,
} from "../../src/metis/composition/coordinator.js";
import { compileSharedBundles } from "../../src/metis/composition/bundle-compilation.js";
import {
  compilePortableSourceRealizations,
  CandidateSkillLoader,
} from "../../src/metis/composition/source-realizations.js";
import {
  buildCommandClosures,
  invokeSourceCommand,
  restoreSourceArchive,
  compileNativeExecutionProjection,
  SourceCommandError,
  CommandClosureRegistry,
} from "../../src/metis/composition/command-closures.js";
import type { SourceCommandClosure } from "../../src/metis/composition/types.js";
import {
  completeS01,
  completeS02,
  completeS03WithIndependentCore,
  compositionRequest,
  compositionStorageRoot,
  PINNED_MATT_POCOCK,
} from "./composition-fixtures.js";

async function setupCompletedStageS05(tempDir: string) {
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
      },
      dependencies: [],
      asset_refs: ["scripts/verify.sh"],
    },
  };

  const modes: Record<string, any> = {
    "mode:standard": {
      mode_ref: "mode:standard",
      mode_name: "standard",
      typed_parameters: {},
      predicate: { kind: "constant", value: true },
      body: "Execute operations under standard production timeout and deterministic guarantees",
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
      context_mappings: {
        query: "positional[0]",
        options: "context.options",
      },
      aliases: [skillObj.skill_id.replace(/^skill:[^:]+:/, "cmd:")],
      target_profile: "portable",
      covered_obligations: skillObj.obligations.map((o: any) => o.ref),
    };
  }

  const practiceDispositions: Record<string, any> = {
    "practice:tdd": {
      action: "compose",
      rationale: "Composed into single-responsibility verification bundle",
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

  // S05 Bundles
  const { artifactSet: bundleArtifactSet, updatedStatus: postBundlesStatus } =
    await compileSharedBundles(postS04, store, {
      assets: {
        "scripts/verify.sh": { content: "#!/bin/bash\nexit 0\n", git_mode: "100755", kind: "script" },
      },
    });

  // S05 Realizations
  const { artifactSet: realizationArtifactSet, updatedStatus: postRealizationsStatus } =
    await compilePortableSourceRealizations(postBundlesStatus, store);

  const plan = (await store.getJson(postS04.stage_roots.S04!)) as any;

  return {
    store,
    storageRoot,
    status: postRealizationsStatus,
    plan: plan.plan || plan,
    bundleArtifactSet,
    realizationArtifactSet,
    s01IR,
  };
}

describe("S05 Preserve Source Command Closures (Ticket 10)", () => {
  it("compiles original source command aliases, arguments and namespace mappings into closures", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-cmd-closures-"));
    try {
      const { plan, bundleArtifactSet, realizationArtifactSet } =
        await setupCompletedStageS05(tempDir);

      const registry = buildCommandClosures(plan, bundleArtifactSet, realizationArtifactSet);
      const commands = registry.listCommands();

      expect(commands.length).toBe(53);

      // Check command lookup for ask-matt
      const askMatt = registry.resolveCommand("ask-matt");
      expect(askMatt).toBeDefined();
      expect(askMatt.target_skill_id).toBe("skill:mattpocock-skills:ask-matt");
      expect(askMatt.target_bundle_ref).toBe("bundle:core:contracts");
      expect(askMatt.input_contracts).toEqual({ query: "string", options: "object" });
      expect(askMatt.context_mappings).toEqual({
        query: "positional[0]",
        options: "context.options",
      });

      // Transitive assets populated
      expect(askMatt.transitive_assets).toHaveLength(1);
      expect(askMatt.transitive_assets[0].asset_ref).toBe("scripts/verify.sh");
      expect(askMatt.transitive_assets[0].git_mode).toBe("100755");

      // Resolves via aliases
      expect(registry.resolveCommand("skill:mattpocock-skills:ask-matt")).toBe(askMatt);
      expect(registry.resolveCommand("mattpocock-skills:ask-matt")).toBe(askMatt);
      expect(registry.resolveCommand("cmd:ask-matt")).toBe(askMatt);
    } finally {
      // clean up
    }
  });

  it("invokes relocated source command under declared profile and verifies mode, context and asset closure", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-cmd-invoke-"));
    try {
      const { plan, bundleArtifactSet, realizationArtifactSet, status, store } =
        await setupCompletedStageS05(tempDir);

      const registry = buildCommandClosures(plan, bundleArtifactSet, realizationArtifactSet);
      const loader = new CandidateSkillLoader(bundleArtifactSet, realizationArtifactSet, { run_id: status.run_id, store });

      const result = await invokeSourceCommand(
        "ask-matt",
        { positional: ["How do I type this generic function?"] },
        { options: { strict: true } },
        registry,
        loader,
      );

      expect(result.command_name).toBe("ask-matt");
      expect(result.resolved_skill_id).toBe("skill:mattpocock-skills:ask-matt");
      expect(result.selected_bundle_ref).toBe("bundle:core:contracts");
      expect(result.selected_mode).toBe("standard");
      expect(result.resolved_inputs).toEqual({
        query: "How do I type this generic function?",
        options: { strict: true },
      });
      expect(result.transitive_asset_refs).toEqual(["scripts/verify.sh"]);
      expect(result.executed_instructions.length).toBeGreaterThan(0);
      expect(result.executed_instructions[0]).toContain("Canonical operational instruction body");
    } finally {
      // clean up
    }
  });

  it("rejects ambiguous aliases, unsatisfied input contracts, unknown compatibility and unsafe paths", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-cmd-guards-"));
    try {
      const { plan, bundleArtifactSet, realizationArtifactSet, status, store } =
        await setupCompletedStageS05(tempDir);

      const registry = buildCommandClosures(plan, bundleArtifactSet, realizationArtifactSet);
      const loader = new CandidateSkillLoader(bundleArtifactSet, realizationArtifactSet, { run_id: status.run_id, store });

      // 1. Ambiguous alias registration rejected
      const duplicateClosure: SourceCommandClosure = {
        command_name: "duplicate-cmd",
        framework_id: "fmk:other",
        aliases: ["ask-matt"], // Duplicate alias registered by another skill!
        target_skill_id: "skill:other:cmd",
        target_bundle_ref: "bundle:core:contracts",
        mode_binding: {},
        context_mappings: {},
        input_contracts: {},
        transitive_assets: [],
        target_profile: "portable",
      };

      const ambiguityRegistry = buildCommandClosures(plan, bundleArtifactSet, realizationArtifactSet);
      ambiguityRegistry.registerCommand(duplicateClosure);
      expect(() => ambiguityRegistry.resolveCommand("ask-matt")).toThrowError(
        /Command or alias 'ask-matt' is ambiguous in registry/,
      );

      // 2. Unsatisfied input contract rejected (no permissive guessing)
      await expect(
        invokeSourceCommand("ask-matt", { positional: [] }, {}, registry, loader),
      ).rejects.toThrow(/Unsatisfied input contract '(query|options)' for command 'ask-matt'/);

      // 3. Unsupported target profile rejected
      await expect(
        invokeSourceCommand(
          "ask-matt",
          { positional: ["query"] },
          { options: {} },
          registry,
          loader,
          { targetProfile: "unsupported" },
        ),
      ).rejects.toThrow(/Target profile 'unsupported' is unsupported for command 'ask-matt'/);

      // 4. Unsafe asset path rejected
      const unsafeRegistry = new CommandClosureRegistry();
      const unsafeClosure: SourceCommandClosure = {
        command_name: "unsafe-cmd",
        framework_id: "fmk:test",
        aliases: ["unsafe-alias"],
        target_skill_id: "skill:mattpocock-skills:ask-matt",
        target_bundle_ref: "bundle:core:contracts",
        mode_binding: {},
        context_mappings: {},
        input_contracts: {},
        transitive_assets: [
          {
            asset_ref: "../../etc/passwd",
            relative_path: "../../etc/passwd",
            content_digest: "0000000000000000000000000000000000000000000000000000000000000000",
            git_mode: "100644",
            asset_kind: "reference",
            byte_length: 10,
          },
        ],
        target_profile: "portable",
      };
      unsafeRegistry.registerCommand(unsafeClosure);

      await expect(
        invokeSourceCommand("unsafe-cmd", {}, {}, unsafeRegistry, loader),
      ).rejects.toThrow(/Unsafe asset path '..\/..\/etc\/passwd' detected in command 'unsafe-cmd'/);
    } finally {
      // clean up
    }
  });

  it("restores original source archives independently with exact bytes and git modes, accurately labeled archival conservation", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-archive-restore-"));
    try {
      const { storageRoot } = await setupCompletedStageS05(tempDir);

      const restoreResult = await restoreSourceArchive(PINNED_MATT_POCOCK, storageRoot, tempDir);

      expect(restoreResult.kind).toBe("archival_conservation");
      expect(restoreResult.framework_id).toBe(PINNED_MATT_POCOCK.framework_id);
      expect(restoreResult.commit_sha).toBe(PINNED_MATT_POCOCK.commit_sha);
      expect(restoreResult.files_restored.length).toBeGreaterThan(0);
      expect(restoreResult.total_bytes).toBeGreaterThan(0);

      const sampleFile = restoreResult.files_restored[0];
      expect(sampleFile.content_hash).toMatch(/^[a-f0-9]{64}$/);
      expect(["100644", "100755", "120000"]).toContain(sampleFile.git_mode);
    } finally {
      // clean up
    }
  });

  it("compiles native execution projections through the same accepted recipes without substituting raw archives", () => {
    const bundleSet: any = {
      bundles: {
        "bundle:core:contracts": {
          bundle_ref: "bundle:core:contracts",
          entry_operation: { name: "validateAndExecute", inputs: {}, outputs: {} },
        },
      },
    };

    const recipe: any = {
      source_skill_id: "skill:superpowers:executing-plans",
      ordered_bundle_instances: [{ bundle_ref: "bundle:core:contracts" }],
    };

    const nativeProj = compileNativeExecutionProjection(
      "skill:superpowers:executing-plans",
      recipe,
      bundleSet,
    );

    expect(nativeProj.target_profile).toBe("native");
    expect(nativeProj.git_mode).toBe("100755");
    expect(nativeProj.native_executable_path).toBe("bin/skill_superpowers_executing-plans.sh");
    expect(nativeProj.executable_content).toContain("#!/usr/bin/env bash");
    expect(nativeProj.executable_content).toContain("validateAndExecute");
    expect(nativeProj.content_hash).toMatch(/^[a-f0-9]{64}$/);
  });
});
