import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { FileAnalysisArtifactStore } from "../../src/evolution-lab/composition/store.js";
import {
  getCompositionStatus,
  prepareStage,
  startComposition,
  submitStage,
} from "../../src/evolution-lab/composition/coordinator.js";
import { compileSharedBundles } from "../../src/evolution-lab/composition/bundle-compilation.js";
import {
  compilePortableSourceRealizations,
  CandidateSkillLoader,
  SourceRealizationError,
} from "../../src/evolution-lab/composition/source-realizations.js";
import { runComposeCommand } from "../../src/evolution-lab/cli/compose.js";
import type {
  ComposeRequest,
  CompositionPlan,
  RunStatus,
} from "../../src/evolution-lab/composition/types.js";
import { canonicalSerialize } from "../../src/evolution-lab/composition/canonical-serialization.js";
import { seedSyntheticCompositionSnapshots } from "./helpers/synthetic-composition-snapshots.js";

const PINNED_MATT_POCOCK = {
  framework_id: "fmk:mattpocock-skills",
  framework_slug: "mattpocock-skills",
  commit_sha: "49dd158d1076134a641b33efb035946536778336",
};

const PINNED_SUPERPOWERS = {
  framework_id: "fmk:superpowers",
  framework_slug: "superpowers",
  commit_sha: "bb92a77741419a4ab5f06e711a283343f1ada0c3",
  registered_aliases: ["superpowers"],
};

async function setupCompletedS04WithBundles(tempDir: string) {
  const store = new FileAnalysisArtifactStore(tempDir);
  const storageRoot = join(tempDir, "synthetic-source-snapshots");
  await seedSyntheticCompositionSnapshots(storageRoot, [
    {
      ...PINNED_MATT_POCOCK,
      skill_names: fixtureSkillNames(["ask-matt", "wayfinder"], 38, "matt"),
    },
    {
      ...PINNED_SUPERPOWERS,
      skill_names: fixtureSkillNames(["executing-plans"], 15, "superpowers"),
    },
  ]);

  const request: ComposeRequest = {
    base_generation: "empty",
    sources: [PINNED_MATT_POCOCK, PINNED_SUPERPOWERS],
    task_domain: "agentic-coding",
    target_profiles: ["portable", "claude-code"],
    out_dir: tempDir,
  };

  const status = await startComposition(request, store, { storageRoot });

  // S01 Atomization
  const s01Set = await prepareStage(status, "S01", store, { storageRoot });
  const s01Verdicts: Record<string, any> = {};
  for (const [skillId, chunk] of Object.entries(s01Set.evidence_chunks) as [string, any][]) {
    s01Verdicts[skillId] = {
      skill_id: skillId,
      framework_id: chunk.framework_id,
      atoms: [
        {
          ref: `atom:${skillId}:core`,
          dimension: "Contracts",
          normative_statement: `Contract specification for ${skillId}`,
          canonical_body: `Canonical operational instruction body for '${skillId}'.`,
          spans: [chunk.frontmatter_span],
          origin: "source",
        },
      ],
      obligations: [
        {
          ref: `ob:${skillId}:req_01`,
          skill_membership: skillId,
          normative_statement: `Behavioral guarantees of ${skillId}`,
          strength: "mandatory",
          spans: [chunk.frontmatter_span],
        },
      ],
      relationships: [],
    };
  }

  await submitStage(status, {
    request_id: s01Set.request.request_id,
    run_id: status.run_id,
    kind: "atomization",
    submitter_id: "agent:test-oracle",
    verdicts: s01Verdicts,
    rationale: "Full atomization",
    evidence_refs: ["ev:s01"],
  }, store);

  // S02 Basis audit
  const s01IR = (await store.getJson(status.stage_roots.S01!)) as any;
  const s02Set = await prepareStage(status, "S02", store, { storageRoot });
  const s02Verdicts: Record<string, any> = {};
  for (const atomRef of Object.keys(s01IR.atoms)) {
    s02Verdicts[atomRef] = {
      atom_ref: atomRef,
      atomicity_judgment: "accepted",
      responsibility_rationale: `Sole cohesive authority for defining operational bounds of ${atomRef}`,
      removal_witness: `Omitting ${atomRef} removes runtime interface validation`,
      within_source_independence: { is_independent: true },
    };
  }
  for (const obRef of Object.keys(s01IR.obligations)) {
    const skillId = s01IR.obligations[obRef].skill_membership;
    s02Verdicts[obRef] = {
      obligation_ref: obRef,
      coverage_judgment: "covered",
      covering_atom_refs: [`atom:${skillId}:core`],
      disposition: "covered_by_atom",
    };
  }

  await submitStage(status, {
    request_id: s02Set.request.request_id,
    run_id: status.run_id,
    kind: "basis-audit",
    submitter_id: "agent:test-oracle",
    verdicts: s02Verdicts,
    rationale: "Complete validated basis audit",
    evidence_refs: ["ev:s02"],
  }, store);

  // S03 Relations & Shared Core
  const s02Status = await getCompositionStatus(status.run_id, store);
  const s03Set = await prepareStage(s02Status, "S03", store);

  await submitStage(s02Status, {
    request_id: s03Set.request.request_id,
    run_id: status.run_id,
    kind: "relations",
    submitter_id: "agent:test-oracle",
    verdicts: {
      "block:all": {
        block_key: "block:all",
        cell_keys: s03Set.request.scope,
        relation: "INDEPENDENT",
        rationale: "All cell pairs independent across distinct functional roles",
      },
    },
    rationale: "discharging all cells as independent",
    evidence_refs: [],
  }, store);

  await submitStage(s02Status, {
    request_id: "req:core:complete",
    run_id: status.run_id,
    kind: "shared-core",
    submitter_id: "agent:test-oracle",
    verdicts: {
      classes: {},
    },
    rationale: "complete source_only core",
    evidence_refs: [],
  }, store);

  // S04 Composition Plan
  const s03Status = await getCompositionStatus(status.run_id, store);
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
      context_mappings: { env: "context.env" },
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
    run_id: status.run_id,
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

  // Compile S05 Shared Bundles
  const { artifactSet: bundleArtifactSet, updatedStatus: postBundlesStatus } =
    await compileSharedBundles(postS04, store, {
      assets: {
        "scripts/verify.sh": { content: "#!/bin/bash\nexit 0\n", git_mode: "100755", kind: "script" },
      },
    });

  return { store, status: postBundlesStatus, bundleArtifactSet, s01IR, plan: { bundle_specs: bundleSpecs, modes, source_realizations: sourceRealizations } };
}

function fixtureSkillNames(required: string[], count: number, prefix: string): string[] {
  return [
    ...required,
    ...Array.from({ length: count - required.length }, (_, index) => `${prefix}-fixture-${index + 1}`),
  ];
}

describe("S05 Compile Portable Source Realizations (Ticket 09)", () => {
  it("compiles each source skill's portable facade and index membership from accepted recipes", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-realizations-"));
    try {
      const { store, status, s01IR } = await setupCompletedS04WithBundles(tempDir);

      const { artifactSet, updatedStatus } = await compilePortableSourceRealizations(status, store);

      expect(artifactSet.stage).toBe("S05");
      expect(artifactSet.stage_input_root).toBe(status.stage_roots.S04);
      expect(artifactSet.bundle_set_root).toBe(status.stage_roots.S05_bundles);
      expect(updatedStatus.stage_roots.S05_realizations).toBeDefined();
      expect(updatedStatus.stage_roots.S05).toBeDefined();

      // All 53 skills are represented in the realizations
      const skillIds = Object.keys(s01IR.skills);
      expect(Object.keys(artifactSet.realizations)).toHaveLength(skillIds.length);

      // Verify sample realization structure
      const sampleId = "skill:mattpocock-skills:ask-matt";
      const real = artifactSet.realizations[sampleId];
      expect(real).toBeDefined();
      expect(real.source_skill_id).toBe(sampleId);
      expect(real.framework_slug).toBe("mattpocock-skills");
      expect(real.skill_name).toBe("ask-matt");
      expect(real.target_profile).toBe("portable");
      expect(real.facade_relative_path).toBe("source-realizations/mattpocock-skills/portable/ask-matt/SKILL.md");
      expect(real.facade_content).toContain("---");
      expect(real.facade_content).toContain("bundle_references");
      expect(real.facade_content).toContain("bundle:core:contracts");

      // Verify next request prepared for S06 Source Fidelity
      expect(updatedStatus.next_request?.stage).toBe("S06");
      expect(updatedStatus.next_request?.kind).toBe("fidelity");
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("provides a candidate-scoped loader that resolves accepted definitions and returns canonical instructions without fallback", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-loader-"));
    try {
      const { store, status, bundleArtifactSet } = await setupCompletedS04WithBundles(tempDir);

      const { artifactSet: realizationSet } = await compilePortableSourceRealizations(status, store);
      const loader = new CandidateSkillLoader(bundleArtifactSet, realizationSet, store);

      const trace = await loader.loadSkill("skill:mattpocock-skills:ask-matt", { active_mode: "standard" });
      expect(trace.source_skill_id).toBe("skill:mattpocock-skills:ask-matt");
      expect(trace.target_profile).toBe("portable");
      expect(trace.loaded_bundles).toHaveLength(1);
      expect(trace.loaded_bundles[0].bundle_ref).toBe("bundle:core:contracts");
      expect(trace.loaded_bundles[0].entry_operation).toBe("validateAndExecute");
      expect(trace.loaded_asset_refs).toEqual(["scripts/verify.sh"]);
      expect(trace.resolved_instructions.length).toBeGreaterThan(0);
      expect(trace.resolved_instructions[0]).toContain("Canonical operational instruction body");
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("fails closed when the requested active mode is absent from the accepted bundle", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-loader-unresolved-mode-"));
    try {
      const { store, status, bundleArtifactSet } = await setupCompletedS04WithBundles(tempDir);
      const { artifactSet: realizationSet } = await compilePortableSourceRealizations(status, store);
      const loader = new CandidateSkillLoader(bundleArtifactSet, realizationSet, store);

      await expect(loader.loadSkill("skill:mattpocock-skills:ask-matt", { active_mode: "missing-mode" }))
        .rejects.toMatchObject({ code: "ACTIVE_MODE_NOT_FOUND" });
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("demonstrates two source facades loading exactly the same common body reference while preserving their different identities and obligations", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-two-facades-"));
    try {
      const { store, status, bundleArtifactSet } = await setupCompletedS04WithBundles(tempDir);

      const { artifactSet: realizationSet } = await compilePortableSourceRealizations(status, store);
      const loader = new CandidateSkillLoader(bundleArtifactSet, realizationSet, store);

      // Facade 1: Matt Pocock
      const trace1 = await loader.loadSkill("skill:mattpocock-skills:ask-matt");
      // Facade 2: Obra Superpowers
      const trace2 = await loader.loadSkill("skill:superpowers:executing-plans");

      // Both load the EXACT same common bundle reference and instruction body
      expect(trace1.loaded_bundles[0].bundle_ref).toBe("bundle:core:contracts");
      expect(trace2.loaded_bundles[0].bundle_ref).toBe("bundle:core:contracts");
      expect(trace1.loaded_bundles[0].canonical_bodies).toEqual(trace2.loaded_bundles[0].canonical_bodies);

      // But their source identities and obligations are completely distinct
      expect(trace1.source_skill_id).toBe("skill:mattpocock-skills:ask-matt");
      expect(trace2.source_skill_id).toBe("skill:superpowers:executing-plans");
      expect(trace1.framework_id).toBe("fmk:mattpocock-skills");
      expect(trace2.framework_id).toBe("fmk:superpowers");

      const real1 = realizationSet.realizations["skill:mattpocock-skills:ask-matt"];
      const real2 = realizationSet.realizations["skill:superpowers:executing-plans"];
      expect(real1.covered_obligations).toEqual(["ob:skill:mattpocock-skills:ask-matt:req_01"]);
      expect(real2.covered_obligations).toEqual(["ob:skill:superpowers:executing-plans:req_01"]);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("removing the common body breaks both dependent realizations even while source archive restoration remains possible", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-remove-common-"));
    try {
      const { store, status, bundleArtifactSet } = await setupCompletedS04WithBundles(tempDir);

      const { artifactSet: realizationSet } = await compilePortableSourceRealizations(status, store);

      // Clone bundleSet and delete the common bundle
      const corruptedBundleSet = JSON.parse(JSON.stringify(bundleArtifactSet));
      delete corruptedBundleSet.bundles["bundle:core:contracts"];

      const brokenLoader = new CandidateSkillLoader(corruptedBundleSet, realizationSet, store);

      // Both realizations fail to load
      await expect(brokenLoader.loadSkill("skill:mattpocock-skills:ask-matt")).rejects.toThrow(
        /Missing common bundle 'bundle:core:contracts' for skill 'skill:mattpocock-skills:ask-matt'/,
      );
      await expect(brokenLoader.loadSkill("skill:superpowers:executing-plans")).rejects.toThrow(
        /Missing common bundle 'bundle:core:contracts' for skill 'skill:superpowers:executing-plans'/,
      );
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("derives Metis index, source memberships, provenance and rejects recipes referencing non-existent bundles", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-provenance-"));
    try {
      const { store, status } = await setupCompletedS04WithBundles(tempDir);

      const { artifactSet } = await compilePortableSourceRealizations(status, store);

      // Source memberships
      expect(artifactSet.source_memberships["skill:mattpocock-skills:ask-matt"]).toEqual([
        "bundle:core:contracts",
      ]);

      // Provenance
      const prov = artifactSet.provenance["skill:mattpocock-skills:ask-matt"];
      expect(prov).toBeDefined();
      expect(prov.source_commit).toBe(PINNED_MATT_POCOCK.commit_sha);
      expect(prov.bundle_refs).toEqual(["bundle:core:contracts"]);
      expect(prov.covered_obligations).toEqual(["ob:skill:mattpocock-skills:ask-matt:req_01"]);

      // Output memberships
      expect(artifactSet.output_memberships.length).toBe(53);
      expect(artifactSet.output_memberships[0].path).toMatch(/^source-realizations\//);

      // Rejects recipe with non-existent bundle
      const s04Payload = (await store.getJson(status.stage_roots.S04!)) as any;
      const s04Plan: CompositionPlan = s04Payload?.plan || s04Payload;
      const corruptedPlan: CompositionPlan = JSON.parse(JSON.stringify(s04Plan));
      corruptedPlan.source_realizations["skill:mattpocock-skills:ask-matt"].ordered_bundle_instances = [
        { bundle_ref: "bundle:phantom:nonexistent" },
      ];
      const planDigest = await store.putJson(corruptedPlan);
      const corruptedStatus: RunStatus = {
        ...status,
        stage_roots: { ...status.stage_roots, S04: planDigest },
      };

      await expect(compilePortableSourceRealizations(corruptedStatus, store)).rejects.toThrow(
        /Recipe for skill 'skill:mattpocock-skills:ask-matt' references non-existent bundle 'bundle:phantom:nonexistent'/,
      );
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("produces deterministic identical output sets on one-shot and resumed compilations", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-idempotent-real-"));
    try {
      const { store, status } = await setupCompletedS04WithBundles(tempDir);

      const res1 = await compilePortableSourceRealizations(status, store);
      const res2 = await compilePortableSourceRealizations(status, store);

      expect(res1.artifactSet.artifact_set_ref).toBe(res2.artifactSet.artifact_set_ref);
      expect(canonicalSerialize(res1.artifactSet)).toBe(canonicalSerialize(res2.artifactSet));
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("keeps source identity distinct from bundle slug and canonical identity", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-distinct-id-"));
    try {
      const { store, status } = await setupCompletedS04WithBundles(tempDir);

      const { artifactSet } = await compilePortableSourceRealizations(status, store);

      // Separate source skills remain distinct files and records
      expect(artifactSet.realizations["skill:mattpocock-skills:ask-matt"]).toBeDefined();
      expect(artifactSet.realizations["skill:mattpocock-skills:wayfinder"]).toBeDefined();

      const askMatt = artifactSet.realizations["skill:mattpocock-skills:ask-matt"];
      const wayfinder = artifactSet.realizations["skill:mattpocock-skills:wayfinder"];

      expect(askMatt.skill_name).toBe("ask-matt");
      expect(wayfinder.skill_name).toBe("wayfinder");
      expect(askMatt.facade_relative_path).not.toBe(wayfinder.facade_relative_path);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("rejects reusing old semantic verdicts under a newly pinned source revision", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-realization-rebind-"));
    try {
      const { store, status } = await setupCompletedS04WithBundles(tempDir);
      const reboundStatus = {
        ...status,
        sources: status.sources.map((source, index) => index === 0
          ? { ...source, commit_sha: "a".repeat(40), snapshot_digest: "b".repeat(64) }
          : source),
      };

      await expect(compilePortableSourceRealizations(reboundStatus, store)).rejects.toMatchObject({
        code: "SOURCE_REVISION_MISMATCH",
      });
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("exposes compose compile and continue through the CLI", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-real-cli-"));
    try {
      const { status } = await setupCompletedS04WithBundles(tempDir);

      // 1. Run compose compile via CLI
      const compileRes = await runComposeCommand(
        ["compile", "--run", status.run_id, "--out", tempDir, "--json"],
        { cwd: tempDir },
      );
      expect(compileRes.exitCode).toBe(0);
      const parsedCompile = JSON.parse(compileRes.stdout);
      expect(parsedCompile.status).toBe("success");
      expect(parsedCompile.data.realizations.artifact_set_ref).toMatch(/^artifact-set:realizations:/);

      // 2. Run compose continue via CLI
      const continueRes = await runComposeCommand(
        ["continue", "--run", status.run_id, "--out", tempDir, "--json"],
        { cwd: tempDir },
      );
      expect(continueRes.exitCode).toBe(0);
      const parsedContinue = JSON.parse(continueRes.stdout);
      expect(parsedContinue.status).toBe("success");
      expect(parsedContinue.data.stage_roots.S05_realizations).toBeDefined();
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
