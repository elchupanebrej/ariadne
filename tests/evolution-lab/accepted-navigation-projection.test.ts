import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Writable } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import {
  BoundBundleGateEvidenceSchema,
  BundleDefinitionSchema,
  CompiledNavigationBundleSchema,
  AcceptedNavigationTaskSchema,
  ACCEPTED_NAVIGATION_PATHS,
  NAVIGATION_CLI_FEATURES,
  NavigationLoadBindingsSchema,
  NavigationLoadResultSchema,
  NavigationNextDecisionSchema,
  NavigationNextRequestSchema,
  NavigationStepResultSchema,
  ApprovedNavigationGenerationManifestSchema,
  compileAcceptedNavigationProjection,
  detectAcceptedNavigationDrift,
  navigationGenerationManifestDigests,
  planAcceptedNavigationRoute,
  recommendFromAcceptedBundleCatalog,
} from "../../src/evolution-lab/navigation/index.js";
import { sha256 } from "../../src/evolution-lab/navigation/digest.js";
import { canonicalSerialize, computeCanonicalDigest } from "../../src/evolution-lab/composition/canonical-serialization.js";
import { MasterThreadManifestV3Schema } from "../../src/evolution-lab/reconstruction/moirai-schema.js";
import { runEvolutionLabCli, type EvolutionLabCliOptions } from "../../src/evolution-lab/cli/index.js";
import { runCli } from "../../src/cli/index.js";

const temporaryNavigationRoots: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryNavigationRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const GATES = [
  "SCHEMA_AND_AST_GATE",
  "KAHN_DAG_CHAINABILITY_GATE",
  "B7_AUTONOMOUS_TESTS_GATE",
  "ARCHITECTURE_ORACLE_AND_BENCHMARK_GATE",
] as const;

function ref(kind: string, id: string, revision = sha256(id)) {
  return { kind, id, revision };
}

function definition(
  id: string,
  taskType: string,
  options: Record<string, unknown> = {},
): z.infer<typeof BundleDefinitionSchema> {
  return BundleDefinitionSchema.parse({
    bundle_ref: id,
    single_responsibility_claim: `Performs the accepted ${taskType} operation with explicit contracts.`,
    entry_operation: `run-${taskType}`,
    atom_instance_refs: [`atom:${id}:main`],
    typed_contracts: { inputs: {}, outputs: {} },
    capability_metadata: { task_type: taskType, description: `Accepted ${taskType} operation.`, supported_tools: ["file-read"] },
    runtime_requirements: { target_profiles: ["node"], required_bins: ["node"] },
    dependencies: [],
    asset_refs: [],
    evaluation_claims: [`claim:${id}`],
    ...options,
  });
}

function compiled(
  def: ReturnType<typeof definition>,
  options: Record<string, unknown> = {},
): z.infer<typeof CompiledNavigationBundleSchema> {
  const deps = (def.dependencies as Array<Record<string, unknown>>);
  const mode = {
    mode_name: "default",
    predicate: { kind: "constant", value: true },
    typed_parameters: {},
    rendered_body: `Accepted operational body for ${def.bundle_ref}.`,
    is_default: true,
  };
  const payload = {
    bundle_ref: def.bundle_ref,
    single_responsibility_claim: def.single_responsibility_claim,
    entry_operation: {
      name: def.entry_operation,
      inputs: def.typed_contracts.inputs,
      outputs: def.typed_contracts.outputs,
    },
    canonical_bodies: { main: `Accepted canonical body for ${def.bundle_ref}.` },
    rendered_modes: { default: mode },
    dependencies: deps,
    transitive_dependencies: deps.map((dependency) => dependency.target_bundle_ref),
    localized_assets: [],
    package_dependencies: ["node"],
    usability_policy: { policy_version: "1.0.0", truncate_allowed: false, full_instructions_conserved: true },
    ...options,
  };
  return CompiledNavigationBundleSchema.parse({
    ...payload,
    content_hash: computeCanonicalDigest(payload, "ariadne.compiled.bundle", "1.0.0"),
    byte_length: Buffer.byteLength(canonicalSerialize(payload), "utf8"),
  });
}

function gateEvidence(
  bundle: ReturnType<typeof compiled>,
  overrides: Record<string, unknown> = {},
): z.infer<typeof BoundBundleGateEvidenceSchema> {
  const subject_ref = ref("Bundle", bundle.bundle_ref, bundle.content_hash);
  const payload = {
    subject_ref,
    attestation: {
      schema_version: "2.0.0",
      attestation_id: sha256(`attestation:${bundle.bundle_ref}`),
      session_id: "session:fixture",
      evaluated_at: "2026-10-21T00:00:00.000Z",
      all_gates_passed: true,
      approval_status: "approved",
      tested_subjects: [bundle.bundle_ref],
      gates: GATES.map((gate_name) => ({
        gate_name,
        status: "passed",
        passed: true,
        duration_ms: 1,
        assertions_evaluated: 1,
        outcomes: [{
          id: `${bundle.bundle_ref}:${gate_name}`,
          requirement_id: `${bundle.bundle_ref}:${gate_name}`,
          claim: `Evidence for ${gate_name}`,
          claim_class: "structural",
          subject_ref,
          status: "passed",
          applicability: "applicable",
          demonstrated_method: "contract-test",
          demonstrated_rung: 3,
          receipt_refs: [`receipt:${bundle.bundle_ref}:${gate_name}`],
          assertion_coverage: { total_assertions: 1, passed_assertions: 1, failed_assertions: 0, tautological_assertions: 0 },
          reasons: [],
        }],
        violations: [],
      })),
      derived_rungs: {},
      unresolved_obligations: [],
      weak_evidence_notes: [],
    },
    verification_evidence: [{ claim_id: `claim:${bundle.bundle_ref}`, rung: 3, evidence_refs: [`receipt:${bundle.bundle_ref}:behavior`] }],
    ...overrides,
  };
  return BoundBundleGateEvidenceSchema.parse(payload);
}

function thread(bundles: ReturnType<typeof compiled>[]): z.infer<typeof MasterThreadManifestV3Schema> {
  const byId = new Map(bundles.map((bundle) => [bundle.bundle_ref, bundle]));
  const phase = (phase_id: string, bundleId: string, inputs: string[], outputs: string[], gate?: unknown) => {
    const bundle = byId.get(bundleId)!;
    return {
      phase_id,
      instance_ref: ref("WorkflowPhaseInstance", `candidate#${phase_id}`),
      name: phase_id,
      description: `Run ${bundle.bundle_ref}.`,
      bundle_ref: ref("Bundle", bundle.bundle_ref, bundle.content_hash),
      definition_refs: [ref("BundleDefinition", `${bundle.bundle_ref}#main`, bundle.content_hash)],
      mode_bindings: [{
        mode_ref: ref("BundleMode", `${bundle.bundle_ref}#default`, bundle.content_hash),
        bundle_guard: { kind: "constant", value: true },
        typed_parameters: {},
      }],
      input_pointers: inputs,
      output_pointers: outputs,
      claim_refs: [],
      ...(gate ? { gate } : {}),
    };
  };
  const payload = {
    schema_revision: "3.0.0",
    version: "3.0.0",
    thread_ref: ref("MasterThread", "thread:candidate"),
    selection_ref: ref("WorkflowSelection", "selection:candidate"),
    selected_candidate_ref: ref("WorkflowCandidate", "candidate"),
    task_domain: { id: "software-change", description: "Plan, implement, and verify software changes." },
    source_revision_vector: [
      { framework_id: "framework-a", revision: "a1" },
      { framework_id: "framework-b", revision: "b1" },
    ],
    evidence_vector: [{
      scope: { kind: "whole-workflow" },
      claim_ref: "quality:thread",
      status: "supported",
      method: "universal-quality-trial",
      trial_plan_refs: [ref("TrialPlan", "plan")],
      receipt_refs: [ref("ExecutionReceipt", "receipt")],
    }, {
      scope: { kind: "phase", phase_id: "implement" },
      claim_ref: "claim:edit-phase",
      status: "supported",
      method: "universal-quality-trial",
      trial_plan_refs: [ref("TrialPlan", "edit-plan")],
      receipt_refs: [ref("ExecutionReceipt", "edit-receipt")],
    }],
    entry_phase_id: "entry",
    terminal_phase_ids: ["review"],
    phases: [
      phase("entry", "bundle:frame", ["TASK_PROMPT"], ["TASK_PROMPT"]),
      phase("implement", "bundle:edit", ["TASK_PROMPT"], ["DIFF_RANGE"]),
      phase("review", "bundle:review", ["DIFF_RANGE"], [], { kind: "review", mandatory: true }),
    ],
    transitions: [
      { from_phase: "entry", target_phase: "implement", condition: "ON_SUCCESS", required_output_pointers: [] },
      { from_phase: "implement", target_phase: "review", condition: "ON_SUCCESS", required_output_pointers: ["DIFF_RANGE"] },
    ],
    bypasses: [],
    recovery_loops: [],
    retained_alternatives: [],
  };
  return MasterThreadManifestV3Schema.parse({
    ...payload,
    thread_ref: {
      ...payload.thread_ref,
      revision: computeCanonicalDigest(Object.fromEntries(Object.entries(payload).filter(([key]) => key !== "thread_ref")), "ariadne.master.thread.v3"),
    },
  });
}

function refreshThreadRef<T extends Record<string, unknown>>(value: T): T {
  const payload = Object.fromEntries(Object.entries(value).filter(([key]) => key !== "thread_ref"));
  const thread_ref = value.thread_ref as Record<string, unknown>;
  return {
    ...value,
    thread_ref: { ...thread_ref, revision: computeCanonicalDigest(payload, "ariadne.master.thread.v3") },
  };
}

function refreshCompiledBundle<T extends Record<string, unknown>>(value: T): T {
  const payload = Object.fromEntries(Object.entries(value).filter(([key]) => key !== "content_hash" && key !== "byte_length"));
  return {
    ...payload,
    content_hash: computeCanonicalDigest(payload, "ariadne.compiled.bundle", "1.0.0"),
    byte_length: Buffer.byteLength(canonicalSerialize(payload), "utf8"),
  } as unknown as T;
}

function acceptedInput(overrides: Record<string, unknown> = {}) {
  const setup = definition("bundle:setup", "prepare-worktree");
  const frame = definition("bundle:frame", "frame-change", {
    typed_contracts: { inputs: { TASK_PROMPT: "string" }, outputs: { TASK_PROMPT: "string" } },
  });
  const edit = definition("bundle:edit", "edit-source", {
    typed_contracts: { inputs: { TASK_PROMPT: "string" }, outputs: { DIFF_RANGE: "git-range" } },
    dependencies: [{ target_bundle_ref: "bundle:setup", kind: "setup", required: true }],
  });
  const review = definition("bundle:review", "review-change", {
    typed_contracts: { inputs: { DIFF_RANGE: "git-range" }, outputs: {} },
  });
  const docs = definition("bundle:docs", "write-document", {
    runtime_requirements: { target_profiles: ["node"], required_bins: ["node", "pandoc"] },
    typed_contracts: { inputs: { DOMAIN_CONTEXT: "string" }, outputs: { DOCUMENT: "markdown" } },
  });
  const definitions = [setup, frame, edit, review, docs];
  const bundles = definitions.map((item) => compiled(item));
  const evidence = bundles.map((bundle) => gateEvidence(bundle));
  return {
    selection_status: "selected",
    input_roots: {
      S04: sha256("S04"),
      S05: sha256("S05"),
      S06: sha256("S06"),
      S09: sha256("S09"),
    },
    accepted_composition: {
      composition_ref: "composition:accepted",
      plan_root: sha256("composition-plan"),
      plan: {
        plan_ref: "plan:accepted",
        core_ref: "core:accepted",
        bundle_specs: Object.fromEntries(definitions.map((item) => [item.bundle_ref, item])),
        modes: {},
        source_realizations: {
          "framework-a:edit": {
            source_skill_id: "framework-a:edit",
            ordered_bundle_instances: [{ bundle_ref: "bundle:edit" }],
            mode_bindings: {}, delta_refs: [], context_mappings: {}, target_profile: "portable", covered_obligations: [],
          },
          "framework-b:edit": {
            source_skill_id: "framework-b:edit",
            ordered_bundle_instances: [{ bundle_ref: "bundle:edit" }],
            mode_bindings: {}, delta_refs: [], context_mappings: {}, target_profile: "portable", covered_obligations: [],
          },
          "framework-b:docs": {
            source_skill_id: "framework-b:docs",
            ordered_bundle_instances: [{ bundle_ref: "bundle:docs" }],
            mode_bindings: {}, delta_refs: [], context_mappings: {}, target_profile: "portable", covered_obligations: [],
          },
        },
        practice_dispositions: {},
        capability_contracts: {},
        created_at: "2026-10-21T00:00:00.000Z",
      },
      created_at: "2026-10-21T00:00:00.000Z",
    },
    compiled_bundles: Object.fromEntries(bundles.map((bundle) => [bundle.bundle_ref, bundle])),
    gate_evidence: evidence,
    accepted_atom_refs: definitions.flatMap((item) => item.atom_instance_refs),
    quarantined_atom_refs: [] as string[],
    thread: thread(bundles),
    declared_overlays: ["host-neutral"],
    namespace_inventory: { digest: sha256("namespace"), existing_skill_slugs: [] },
    ...overrides,
  };
}

async function writeCandidateFixture(input = acceptedInput()) {
  const root = await mkdtemp(join(tmpdir(), "ariadne-nav-candidate-"));
  temporaryNavigationRoots.push(root);
  const projection = compileAcceptedNavigationProjection(input);
  for (const output of projection.outputs) {
    const path = join(root, output.path);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, output.content);
  }
  return { root, projection };
}

async function invokeNav(root: string, args: string[], options: Partial<EvolutionLabCliOptions> = {}) {
  const result = await runEvolutionLabCli(["nav", ...args], { ...options, cwd: root });
  return JSON.parse(result.stdout) as { status: string; command: string; data: any; diagnostics: Array<{ code: string; message: string }> };
}

describe("accepted Thread v3 navigation projection", () => {
  it("projects exact rich bundle metadata, off-route candidates, and a pending candidate generation", () => {
    const result = compileAcceptedNavigationProjection(acceptedInput());
    const byId = new Map(result.catalog.bundles.map((bundle) => [bundle.bundle_ref.id, bundle]));
    const edit = byId.get("bundle:edit")!;
    const docs = byId.get("bundle:docs")!;

    expect(edit.task_capabilities).toEqual(["edit-source"]);
    expect(edit.definition.typed_contracts).toEqual({
      inputs: { TASK_PROMPT: "string" },
      outputs: { DIFF_RANGE: "git-range" },
    });
    expect(edit.definition.dependencies).toEqual([
      { target_bundle_ref: "bundle:setup", kind: "setup", required: true },
    ]);
    expect(edit.source_skill_ids).toEqual(["framework-a:edit", "framework-b:edit"]);
    expect(edit.phase_ids).toEqual(["implement"]);
    expect(docs.task_capabilities).toEqual(["write-document"]);
    expect(docs.phase_ids).toEqual([]);
    expect(docs.standalone).toBe(true);
    expect(docs.definition.runtime_requirements?.required_bins).toEqual(["node", "pandoc"]);
    expect(result.master_path.thread_ref).toEqual(acceptedInput().thread.thread_ref);
    expect(result.status).toEqual({ candidate: true, approval_status: "unapproved", host_pilot: "pending", generation_seal: "pending" });
    expect(result.outputs.some((output) => output.path === ".agents/skills/bundle-docs/SKILL.md" && output.content.includes("Accepted canonical body for bundle:docs."))).toBe(true);
    const editDiscovery = result.outputs.find((output) => output.path === ".agents/skills/bundle-edit/SKILL.md")!.content;
    const docsDiscovery = result.outputs.find((output) => output.path === ".agents/skills/bundle-docs/SKILL.md")!.content;
    expect(editDiscovery).toContain("claim:edit-phase");
    expect(docsDiscovery).not.toContain("claim:edit-phase");
  });

  it("does not infer broad fit from Thread membership and recommends only explicit task types", () => {
    const result = compileAcceptedNavigationProjection(acceptedInput());
    const recommendation = recommendFromAcceptedBundleCatalog(result.catalog, {
      schema_version: "1.0.0",
      task_id: "write-doc",
      requirements: [{ capability_id: "write-document", mandatory: true, applicability_facts: {} }],
      hard_constraints: { required_context_inputs: ["DOMAIN_CONTEXT"] },
      host_capabilities: ["node", "pandoc"],
      context: { DOMAIN_CONTEXT: "product brief" },
      operation: "recommend",
    });
    expect(recommendation.recommendation?.skill_id).toBe("bundle:docs");
    const unsupported = recommendFromAcceptedBundleCatalog(result.catalog, {
      schema_version: "1.0.0",
      task_id: "broad-fit",
      requirements: [{ capability_id: "general-engineering", mandatory: true, applicability_facts: {} }],
      hard_constraints: {},
      host_capabilities: ["node", "pandoc"],
      context: {},
      operation: "recommend",
    });
    expect(unsupported.outcome).toBe("no-match");
    expect(unsupported.excluded.find((item) => item.skill_id === "bundle:docs")?.reason).toBe("hard-task-mismatch");
  });

  it("opens a generated candidate through the installed public nav command", async () => {
    const { root } = await writeCandidateFixture();

    const result = await runEvolutionLabCli([
      "nav", "open", "--candidate-manifest", ".harness-lab/navigation/candidate-manifest.json", "--json",
    ], { cwd: root });

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "success",
      command: "nav",
      data: {
        candidate: true,
        generation_id: expect.stringMatching(/^candidate:[a-f0-9]{64}$/),
        navigation_schema: "1.0.0",
      },
    });
    expect(await readFile(join(root, ".harness-lab/navigation/candidate-manifest.json"), "utf8")).toContain("candidate");
  });

  it("publishes catalog, show, recommend, help and version on the same explicit candidate pin", async () => {
    const { root } = await writeCandidateFixture();
    const help = await runEvolutionLabCli(["nav", "--help"]);
    expect(help.stdout).toContain("nav open (--generation <id> | --candidate-manifest <path>)");
    expect(help.stdout).toContain("nav next");
    const version = JSON.parse((await runEvolutionLabCli(["nav", "version", "--json"])).stdout);
    expect(version.data).toMatchObject({ navigation_schema: "1.0.0", required_cli_features: NAVIGATION_CLI_FEATURES });
    expect(version.data.cli_version).toMatch(/^\d+\.\d+\.\d+/);

    const catalog = await invokeNav(root, ["catalog", "--candidate-manifest", ".harness-lab/navigation/candidate-manifest.json", "--json"]);
    expect(catalog.data).toMatchObject({ candidate: true, catalog: { status: "unapproved-candidate" } });
    const show = await invokeNav(root, ["show", "--candidate-manifest", ".harness-lab/navigation/candidate-manifest.json", "--skill", "bundle:frame", "--json"]);
    expect(show.data).toMatchObject({ bundle_ref: { id: "bundle:frame" }, definitions: { main: expect.stringContaining("Accepted canonical body for bundle:frame") } });
    const taskPath = join(root, "recommend-task.json");
    await writeFile(taskPath, JSON.stringify({
      schema_version: "1.0.0",
      task_id: "frame-change",
      requirements: [{ capability_id: "frame-change", mandatory: true, applicability_facts: {} }],
      hard_constraints: {},
      host_capabilities: ["node"],
      context: { TASK_PROMPT: "Frame this exact change." },
      preferred_modes: [],
      verification_claims: [],
      operation: "recommend",
    }));
    const recommendation = await invokeNav(root, ["recommend", "--candidate-manifest", ".harness-lab/navigation/candidate-manifest.json", "--task", taskPath, "--json"]);
    expect(recommendation.data.recommendation).toMatchObject({ outcome: "recommend", recommendation: { skill_id: "bundle:frame" } });
  });

  it("pins approved generations only through the validated resolver contract", async () => {
    const { root, projection } = await writeCandidateFixture();
    const generationRoot = join(root, "sealed-generation");
    const catalogPath = "artifacts/bundle-catalog.json";
    const threadPath = "artifacts/master-path.json";
    const catalogContent = projection.outputs.find(({ path }) => path === ".harness-lab/navigation/bundle-catalog.json")!.content;
    const threadContent = projection.outputs.find(({ path }) => path === ".harness-lab/navigation/master-path.json")!.content;
    await mkdir(join(generationRoot, "artifacts"), { recursive: true });
    await writeFile(join(generationRoot, catalogPath), catalogContent);
    await writeFile(join(generationRoot, threadPath), threadContent);
    const unsignedManifest = {
      schema_version: "1.0.0" as const,
      generation_id: "generation:approved-fixture",
      approval_status: "approved" as const,
      build_input_roots: { S04: sha256("S04"), S05: sha256("S05"), S06: sha256("S06"), S09: sha256("S09") },
      required_cli_features: [...NAVIGATION_CLI_FEATURES],
      navigation_schema: "1.0.0" as const,
      complete_artifact_manifest: [
        { path: catalogPath, digest: sha256(catalogContent) },
        { path: threadPath, digest: sha256(threadContent) },
      ],
      navigation_artifacts: { catalog_path: catalogPath, master_path: threadPath },
    };
    const digests = navigationGenerationManifestDigests(unsignedManifest);
    const manifest = ApprovedNavigationGenerationManifestSchema.parse({ ...unsignedManifest, ...digests });
    expect(ApprovedNavigationGenerationManifestSchema.safeParse({ ...manifest, required_cli_features: ["nav.open.v1"] }).success).toBe(false);
    const generationResolver = {
      async resolve(generationId: string) {
        return generationId === manifest.generation_id ? { root: generationRoot, manifest } : undefined;
      },
    };
    const approved = await invokeNav(root, ["open", "--generation", manifest.generation_id, "--json"], { generationResolver });
    expect(approved.data).toMatchObject({ candidate: false, generation_id: manifest.generation_id, manifest_digest: manifest.manifest_digest });

    const candidate = await invokeNav(root, ["open", "--candidate-manifest", ".harness-lab/navigation/candidate-manifest.json", "--json"], { generationResolver });
    expect(candidate.data.candidate).toBe(true);
    expect(ApprovedNavigationGenerationManifestSchema.safeParse({ ...manifest, generation_id: candidate.data.generation_id }).success).toBe(false);
    const disguisedCandidate = await invokeNav(root, ["open", "--generation", candidate.data.generation_id, "--json"], { generationResolver });
    expect(disguisedCandidate.status).toBe("error");
    expect(disguisedCandidate.diagnostics[0]?.code).toBe("UNAVAILABLE");

    await writeFile(join(generationRoot, catalogPath), `${catalogContent} `);
    const stale = await invokeNav(root, ["open", "--generation", manifest.generation_id, "--json"], { generationResolver });
    expect(stale.status).toBe("error");
    expect(stale.diagnostics[0]?.code).toBe("STALE_GENERATION");
  });

  it("rejects stale generated core, missing assets and old candidate schemas without returning a partial route", async () => {
    const core = await writeCandidateFixture();
    await rm(join(core.root, ".agents/skills/bundle-frame/SKILL.md"));
    const coreOpen = await invokeNav(core.root, ["open", "--candidate-manifest", ".harness-lab/navigation/candidate-manifest.json", "--json"]);
    expect(coreOpen.status).toBe("error");
    expect(coreOpen.diagnostics[0]?.code).toBe("STALE_GENERATION");
    expect(coreOpen.diagnostics[0]?.message).toContain("bundle-frame/SKILL.md");
    expect(coreOpen.data).toBeNull();

    const withAsset = acceptedInput();
    const definitionRecord = withAsset.accepted_composition.plan.bundle_specs["bundle:frame"] as Record<string, any>;
    definitionRecord.asset_refs = ["asset:frame:guide"];
    const content = "Host reference text.\n";
    const compiledFrame = withAsset.compiled_bundles["bundle:frame"] as Record<string, any>;
    const updatedFrame = refreshCompiledBundle({
      ...compiledFrame,
      localized_assets: [{
        asset_ref: "asset:frame:guide",
        relative_path: "assets/guide.md",
        content_digest: sha256(content),
        git_mode: "100644",
        asset_kind: "reference",
        byte_length: Buffer.byteLength(content),
        content,
      }],
    });
    withAsset.compiled_bundles["bundle:frame"] = updatedFrame;
    withAsset.gate_evidence = (withAsset.gate_evidence as Array<ReturnType<typeof gateEvidence>>).map((evidence) =>
      evidence.subject_ref.id === "bundle:frame" ? gateEvidence(updatedFrame as ReturnType<typeof compiled>) : evidence,
    );
    withAsset.thread = thread(Object.values(withAsset.compiled_bundles) as ReturnType<typeof compiled>[]);
    const assetFixture = await writeCandidateFixture(withAsset);
    await rm(join(assetFixture.root, ".agents/skills/bundle-frame/assets/guide.md"));
    const missingAsset = await invokeNav(assetFixture.root, ["open", "--candidate-manifest", ".harness-lab/navigation/candidate-manifest.json", "--json"]);
    expect(missingAsset.status).toBe("error");
    expect(missingAsset.diagnostics[0]?.code).toBe("STALE_GENERATION");
    expect(missingAsset.diagnostics[0]?.message).toContain("bundle-frame/assets/guide.md");

    const oldSchema = await writeCandidateFixture();
    const manifestPath = join(oldSchema.root, ".harness-lab/navigation/candidate-manifest.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    manifest.schema_version = "0.9.0";
    await writeFile(manifestPath, JSON.stringify(manifest));
    const oldCli = await invokeNav(oldSchema.root, ["open", "--candidate-manifest", ".harness-lab/navigation/candidate-manifest.json", "--json"]);
    expect(oldCli.status).toBe("error");
    expect(oldCli.diagnostics[0]?.code).toBe("VALIDATION_FAILURE");
  });

  it("keeps route, load and next state host-owned while validating each occurrence and gate", async () => {
    const { root, projection } = await writeCandidateFixture();
    const task = {
      schema_version: "1.0.0",
      task_id: "fix-regression",
      requirements: [{ capability_id: "edit-source", mandatory: true, applicability_facts: {} }],
      hard_constraints: {},
      host_capabilities: ["node"],
      context: { TASK_PROMPT: "Fix the reproducible regression." },
      preferred_modes: [],
      verification_claims: [],
      operation: "recommend",
      transition_outcomes: [],
      facts: {},
      max_routes: 8,
    };
    const taskPath = join(root, "task.json");
    await writeFile(taskPath, JSON.stringify(task));
    const route = await invokeNav(root, ["route", "--candidate-manifest", ".harness-lab/navigation/candidate-manifest.json", "--task", taskPath, "--json"]);
    expect(route.status).toBe("success");
    expect(route.data).toMatchObject({ status: "routed" });
    const routeData = route.data as { generation_id: string; route: { route_digest: string; route: { steps: Array<Record<string, any>> } }; cursor_seed: Record<string, any> };
    expect(routeData.generation_id).toMatch(/^candidate:[a-f0-9]{64}$/);

    const requestPath = join(root, "next-request.json");
    const request = { schema_version: "1.0.0", task, cursor: routeData.cursor_seed };
    await writeFile(requestPath, JSON.stringify(request));
    const first = await invokeNav(root, ["next", "--candidate-manifest", ".harness-lab/navigation/candidate-manifest.json", "--request", requestPath, "--json"]);
    expect(first.status).toBe("success");
    const firstStep = first.data as Record<string, any>;
    expect(firstStep).toMatchObject({ status: "step", step_id: expect.any(String), bundle_ref: { id: "bundle:frame" }, required_output_pointers: ["TASK_PROMPT"] });

    const loadBindings = {
      schema_version: "1.0.0",
      generation_id: routeData.generation_id,
      task_id: task.task_id,
      route_digest: routeData.route.route_digest,
      task,
      cursor: routeData.cursor_seed,
      occurrence_id: firstStep.occurrence_id,
      request_digest: firstStep.request_digest,
      bundle_ref: firstStep.bundle_ref,
      definition_refs: firstStep.definition_refs,
      mode_ref: firstStep.mode_bindings[0].mode_ref,
      typed_parameters: firstStep.mode_bindings[0].typed_parameters,
      input_bindings: firstStep.input_bindings,
    };
    const loadPath = join(root, "load-bindings.json");
    await writeFile(loadPath, JSON.stringify(loadBindings));
    const loaded = await invokeNav(root, ["load", "--candidate-manifest", ".harness-lab/navigation/candidate-manifest.json", "--bundle", "bundle:frame", "--bindings", loadPath, "--json"]);
    expect(loaded).toMatchObject({ status: "success", data: { status: "loaded", bundle_ref: { id: "bundle:frame" }, mode: { rendered_body: expect.stringContaining("bundle:frame") } } });
    expect((loaded.data as Record<string, any>).loaded_definition_refs).toEqual(firstStep.definition_refs);

    const badRequest = structuredClone(request) as typeof request;
    const forged = {
      request_digest: "f".repeat(64),
      occurrence_id: "occurrence:some-other-invocation",
      bundle_instance_ref: firstStep.bundle_ref,
      loaded_definition_refs: firstStep.definition_refs,
      outcome: "success",
      output_bindings: { TASK_PROMPT: "Fix the reproducible regression." },
      evidence_refs: [],
      host_inspection: {
        inspected: true,
        satisfies_step: true,
        definition_refs: firstStep.definition_refs,
        gate_evidence: [],
        notes: "Host inspection fixture.",
      },
    };
    badRequest.cursor.transition_history = [forged] as any;
    badRequest.cursor.context_bindings = { ...task.context, TASK_PROMPT: "Fix the reproducible regression." };
    await writeFile(requestPath, JSON.stringify(badRequest));
    const invalid = await invokeNav(root, ["next", "--candidate-manifest", ".harness-lab/navigation/candidate-manifest.json", "--request", requestPath, "--json"]);
    expect(invalid).toMatchObject({ status: "success", data: { status: "invalid_result", code: "INVALID_RESULT_OCCURRENCE" } });

    const validCursor = structuredClone(routeData.cursor_seed) as Record<string, any>;
    let currentStep = firstStep;
    let completion: Awaited<ReturnType<typeof invokeNav>> | undefined;
    for (let index = 0; index < routeData.route.route.steps.length; index += 1) {
      const gateEvidence = currentStep.phase_id === "review"
        ? [{ gate: "review", status: "passed", claim_refs: [], receipt_refs: ["receipt:review:host-inspection"] }]
        : [];
      const outputs = Object.fromEntries(currentStep.required_output_pointers.map((pointer: string) => [pointer, `host-output:${pointer}`]));
      validCursor.transition_history.push({
        request_digest: currentStep.request_digest,
        occurrence_id: currentStep.occurrence_id,
        bundle_instance_ref: currentStep.bundle_ref,
        loaded_definition_refs: currentStep.definition_refs,
        outcome: "success",
        output_bindings: outputs,
        evidence_refs: gateEvidence.flatMap(({ receipt_refs }) => receipt_refs),
        host_inspection: {
          inspected: true,
          satisfies_step: true,
          definition_refs: currentStep.definition_refs,
          gate_evidence: gateEvidence,
          notes: "Host inspected the loaded accepted body and its result.",
        },
      });
      Object.assign(validCursor.context_bindings, outputs);
      await writeFile(requestPath, JSON.stringify({ schema_version: "1.0.0", task, cursor: validCursor }));
      completion = await invokeNav(root, ["next", "--candidate-manifest", ".harness-lab/navigation/candidate-manifest.json", "--request", requestPath, "--json"]);
      if (currentStep.phase_id === "review") break;
      expect(completion.data).toMatchObject({ status: "step" });
      currentStep = completion.data as any;
    }
    expect(completion?.data).toMatchObject({ status: "complete", result_occurrences: expect.any(Array) });

    const missingGate = structuredClone(validCursor) as Record<string, any>;
    const gateResult = missingGate.transition_history.at(-1);
    gateResult.evidence_refs = [];
    gateResult.host_inspection.gate_evidence = [];
    await writeFile(requestPath, JSON.stringify({ schema_version: "1.0.0", task, cursor: missingGate }));
    const gateRejected = await invokeNav(root, ["next", "--candidate-manifest", ".harness-lab/navigation/candidate-manifest.json", "--request", requestPath, "--json"]);
    expect(gateRejected.data).toMatchObject({ status: "invalid_result", code: "REQUIRED_GATE_EVIDENCE_MISSING" });

    const reviewStep = routeData.route.route.steps.find((step) => step.phase_id === "review")!;
    expect(reviewStep.bundle_ref.id).toBe("bundle:review");
    expect(projection.catalog.bundles.find(({ bundle_ref }) => bundle_ref.id === "bundle:review")?.gate_state.status).toBe("passed");
    expect(await readFile(join(root, ".harness-lab/navigation/candidate-manifest.json"), "utf8")).toBeTruthy();
    await expect(readFile(join(root, ".harness-lab/navigation/cursor.json"), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("returns checkpoints for missing context, required choices and unauthorized automatic mode", async () => {
    const { root } = await writeCandidateFixture();
    const taskPath = join(root, "task.json");
    const task = {
      schema_version: "1.0.0",
      task_id: "needs-host-context",
      requirements: [{ capability_id: "edit-source", mandatory: true, applicability_facts: {} }],
      hard_constraints: {},
      host_capabilities: ["node"],
      context: {},
      preferred_modes: [],
      verification_claims: [],
      operation: "recommend",
    };
    await writeFile(taskPath, JSON.stringify(task));
    const missingContext = await invokeNav(root, ["route", "--candidate-manifest", ".harness-lab/navigation/candidate-manifest.json", "--task", taskPath, "--json"]);
    expect(missingContext.data).toMatchObject({ status: "checkpoint", code: expect.any(String), missing: expect.any(Array) });

    const automatic = { ...task, task_id: "auto-needs-authorization", operation: "automatic", context: { TASK_PROMPT: "Fix the regression." } };
    await writeFile(taskPath, JSON.stringify(automatic));
    const unauthorized = await invokeNav(root, ["route", "--candidate-manifest", ".harness-lab/navigation/candidate-manifest.json", "--task", taskPath, "--json"]);
    expect(unauthorized.data).toMatchObject({ status: "checkpoint", code: "HOST_AUTHORIZATION_REQUIRED" });

    const opened = await invokeNav(root, ["open", "--candidate-manifest", ".harness-lab/navigation/candidate-manifest.json", "--json"]);
    const authorizedTask = AcceptedNavigationTaskSchema.parse({
      ...automatic,
      task_id: "authorized-automatic-example",
      requirements: [{ capability_id: "edit-source", mandatory: true, applicability_facts: {} }],
      context: { TASK_PROMPT: "Fix the regression." },
    });
    await writeFile(taskPath, JSON.stringify(authorizedTask));
    const authorizationPath = join(root, "authorization.json");
    await writeFile(authorizationPath, JSON.stringify({
      schema_version: "1.0.0",
      operation: "automatic",
      generation_id: opened.data.generation_id,
      task_id: authorizedTask.task_id,
      task_digest: sha256(canonicalSerialize(authorizedTask)),
      authorization_ref: "authorization:host-approved-example",
      authorized_by: "host-user:fixture",
      authorized_at: "2026-10-21T00:00:00.000Z",
    }));
    const authorized = await invokeNav(root, [
      "route", "--candidate-manifest", ".harness-lab/navigation/candidate-manifest.json",
      "--task", taskPath, "--authorization", authorizationPath, "--json",
    ]);
    expect(authorized.data).toMatchObject({
      status: "routed",
      cursor_seed: { authorization_mode: "automatic", authorization: { authorization_ref: "authorization:host-approved-example" } },
    });
  });

  it("plans only declared V3 edges and places required setup bundles before their consumer", () => {
    const result = compileAcceptedNavigationProjection(acceptedInput());
    const route = planAcceptedNavigationRoute(result.master_path, result.catalog, {
      requirements: ["edit-source"],
      context: { TASK_PROMPT: "Fix the regression" },
    });
    expect(route.status).toBe("routed");
    if (route.status !== "routed") return;
    expect(route.route.phase_ids).toEqual(["entry", "implement", "review"]);
    expect(route.route.steps.map((step) => step.skill_id)).toEqual([
      "bundle:frame", "bundle:setup", "bundle:edit", "bundle:review",
    ]);
    expect(route.route.steps.find((step) => step.skill_id === "bundle:edit")?.kind).toBe("phase");
    expect(route.route.required_gates).toEqual(["review"]);
  });

  it("fails closed on stale phase, definition, mode, dependency, gate, or quarantine references", () => {
    const input = acceptedInput();
    const invalidThread = structuredClone(input.thread);
    invalidThread.phases[1].bundle_ref.revision = sha256("stale-bundle");
    expect(() => compileAcceptedNavigationProjection({ ...input, thread: refreshThreadRef(invalidThread) })).toThrow(/bundle.*revision|bundle.*reference/i);

    const missingDependency = acceptedInput();
    missingDependency.accepted_composition.plan.bundle_specs["bundle:edit"].dependencies[0].target_bundle_ref = "bundle:missing";
    const changedCompiled = structuredClone(missingDependency.compiled_bundles["bundle:edit"]);
    changedCompiled.dependencies = structuredClone(missingDependency.accepted_composition.plan.bundle_specs["bundle:edit"].dependencies);
    missingDependency.compiled_bundles["bundle:edit"] = refreshCompiledBundle(changedCompiled);
    expect(() => compileAcceptedNavigationProjection(missingDependency)).toThrow(/dependency.*bundle:missing/i);

    const unboundGate = acceptedInput();
    unboundGate.gate_evidence[0].subject_ref.revision = sha256("wrong-revision");
    expect(() => compileAcceptedNavigationProjection(unboundGate)).toThrow(/gate.*bind|attestation.*subject/i);

    const quarantined = acceptedInput();
    quarantined.quarantined_atom_refs = ["atom:bundle:docs:main"];
    expect(() => compileAcceptedNavigationProjection(quarantined)).toThrow(/quarantined/i);
  });

  it("returns no executable route for unresolved branch context or incomplete capability coverage", () => {
    const input = acceptedInput();
    const route = planAcceptedNavigationRoute(input.thread, compileAcceptedNavigationProjection(input).catalog, {
      requirements: ["edit-source"],
      context: {},
    });
    expect(route.status).toBe("no-route");
    if (route.status === "no-route") expect(route.violations.join(" ")).toMatch(/context|TASK_PROMPT/i);

    const incomplete = planAcceptedNavigationRoute(input.thread, compileAcceptedNavigationProjection(input).catalog, {
      requirements: ["does-not-exist"],
      context: { TASK_PROMPT: "No matching bundle" },
    });
    expect(incomplete.status).toBe("no-route");
  });

  it("records deterministic input/output ownership and reports changed managed bytes as drift", () => {
    const first = compileAcceptedNavigationProjection(acceptedInput());
    const second = compileAcceptedNavigationProjection(acceptedInput());
    expect(second.outputs).toEqual(first.outputs);
    expect(first.ownership_manifest.input_stages.map((stage) => stage.stage)).toEqual(["S04", "S05", "S06", "S09"]);
    expect(first.ownership_manifest.namespace_provenance).toMatchObject({
      declared_overlays: ["host-neutral"],
      inventory_digest: sha256("namespace"),
    });
    const changed = first.outputs.map((output) => output.path === ".agents/skills/bundle-edit/SKILL.md"
      ? { ...output, content: `${output.content}\nlocal edit\n` }
      : output);
    expect(detectAcceptedNavigationDrift(first.ownership_manifest, changed)).toEqual([
      ".agents/skills/bundle-edit/SKILL.md",
    ]);
    expect(first.status.approval_status).toBe("unapproved");
  });

  it("validates generated task examples with the public task schema", () => {
    const result = compileAcceptedNavigationProjection(acceptedInput());
    const example = result.examples.task;
    expect(AcceptedNavigationTaskSchema.parse(example)).toEqual(example);
  });

  it("emits runnable host request, load and checkpoint-result examples on the public schemas", async () => {
    const { root, projection } = await writeCandidateFixture();
    const output = (path: string) => projection.outputs.find((item) => item.path === path)?.content;
    const request = NavigationNextRequestSchema.parse(JSON.parse(output(ACCEPTED_NAVIGATION_PATHS.exampleNextRequest)!));
    const loadBindings = NavigationLoadBindingsSchema.parse(JSON.parse(output(ACCEPTED_NAVIGATION_PATHS.exampleLoadBindings)!));
    const result = NavigationStepResultSchema.parse(JSON.parse(output(ACCEPTED_NAVIGATION_PATHS.exampleStepResult)!));

    expect(request.task).toEqual(projection.examples.task);
    expect(request.cursor.generation_id).toBe(`candidate:${projection.ownership_manifest.artifact_set_root}`);
    expect(request.cursor.selected_route_digest).toMatch(/^[a-f0-9]{64}$/);
    expect(loadBindings).toMatchObject({
      generation_id: request.cursor.generation_id,
      task_id: request.task.task_id,
      task: request.task,
      cursor: request.cursor,
      bundle_ref: { id: "bundle:frame" },
      input_bindings: { TASK_PROMPT: expect.any(String) },
    });
    expect(result).toMatchObject({
      request_digest: loadBindings.request_digest,
      occurrence_id: loadBindings.occurrence_id,
      bundle_instance_ref: loadBindings.bundle_ref,
      loaded_definition_refs: loadBindings.definition_refs,
      outcome: "needs_decision",
    });

    const requestPath = join(root, ACCEPTED_NAVIGATION_PATHS.exampleNextRequest);
    const next = await invokeNav(root, ["next", "--candidate-manifest", ACCEPTED_NAVIGATION_PATHS.candidateManifest, "--request", requestPath, "--json"]);
    expect(NavigationNextDecisionSchema.parse(next.data)).toMatchObject({ status: "step" });
    expect(next.data).toMatchObject({
      status: "step",
      occurrence_id: loadBindings.occurrence_id,
      request_digest: loadBindings.request_digest,
      bundle_ref: loadBindings.bundle_ref,
    });
    const bindingsPath = join(root, ACCEPTED_NAVIGATION_PATHS.exampleLoadBindings);
    const loaded = await invokeNav(root, ["load", "--candidate-manifest", ACCEPTED_NAVIGATION_PATHS.candidateManifest, "--bundle", "bundle:frame", "--bindings", bindingsPath, "--json"]);
    expect(NavigationLoadResultSchema.parse(loaded.data)).toMatchObject({ status: "loaded" });
    expect(loaded.data).toMatchObject({ status: "loaded", body: expect.stringContaining("Accepted canonical body for bundle:frame.") });
    const continuation = await invokeNav(root, ["next", "--candidate-manifest", ACCEPTED_NAVIGATION_PATHS.candidateManifest, "--request", requestPath, "--json"]);
    expect(continuation.data).toMatchObject({ status: "step" });
    const checkpointRequestPath = join(root, "checkpoint-request.json");
    await writeFile(checkpointRequestPath, JSON.stringify({
      ...request,
      cursor: { ...request.cursor, transition_history: [result] },
    }));
    const checkpoint = await invokeNav(root, ["next", "--candidate-manifest", ACCEPTED_NAVIGATION_PATHS.candidateManifest, "--request", checkpointRequestPath, "--json"]);
    expect(checkpoint.data).toMatchObject({ status: "checkpoint", code: "USER_DECISION_REQUIRED" });
  });

  it("exposes installed nav version and features through the Ariadne lab bridge", async () => {
    const { root } = await writeCandidateFixture();
    let stdout = "";
    let stderr = "";
    const out = new Writable({ write(chunk, _encoding, callback) { stdout += String(chunk); callback(); } });
    const err = new Writable({ write(chunk, _encoding, callback) { stderr += String(chunk); callback(); } });
    const code = await runCli(["lab", "nav", "version", "--json"], { cwd: root, stdout: out, stderr: err });

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(JSON.parse(stdout)).toMatchObject({
      status: "success",
      command: "nav",
      data: { navigation_schema: "1.0.0", required_cli_features: NAVIGATION_CLI_FEATURES },
    });
  });

  it("uses the declared Thread entry when phase storage order differs", () => {
    const input = acceptedInput();
    const reorderedThread = structuredClone(input.thread);
    reorderedThread.phases = [reorderedThread.phases[2]!, reorderedThread.phases[1]!, reorderedThread.phases[0]!];
    input.thread = refreshThreadRef(reorderedThread);
    const result = compileAcceptedNavigationProjection(input);
    expect(result.examples.task.requirements[0]?.capability_id).toBe("frame-change");
    expect(result.master_path.entry_phase_id).toBe("entry");
  });

  it("continues to a declared terminal phase even when task capability coverage is already complete", () => {
    const input = acceptedInput();
    const terminalThread = structuredClone(input.thread);
    delete terminalThread.phases[2].gate;
    input.thread = refreshThreadRef(terminalThread);
    const result = compileAcceptedNavigationProjection(input);
    const route = planAcceptedNavigationRoute(result.master_path, result.catalog, {
      requirements: ["frame-change"],
      context: { TASK_PROMPT: "Frame the change" },
    });
    expect(route.status).toBe("routed");
    if (route.status === "routed") expect(route.route.phase_ids).toEqual(["entry", "implement", "review"]);
  });

  it("takes a declared guarded bypass only when its task fact resolves", () => {
    const input = acceptedInput();
    const guardedThread = structuredClone(input.thread);
    delete guardedThread.phases[2].gate;
    guardedThread.transitions[0].guard_predicate = { kind: "equals", field: "change_kind", value: "docs" };
    guardedThread.bypasses = [{
      from_phase: "entry",
      target_phase: "review",
      condition: "ON_SUCCESS",
      guard_predicate: { kind: "equals", field: "change_kind", value: "docs" },
      required_output_pointers: [],
      bypassed_phase_ids: ["implement"],
    }];
    input.thread = refreshThreadRef(guardedThread);
    const result = compileAcceptedNavigationProjection(input);
    const unresolved = planAcceptedNavigationRoute(result.master_path, result.catalog, {
      requirements: ["frame-change"],
      context: { TASK_PROMPT: "Write docs" },
    });
    expect(unresolved.status).toBe("no-route");
    if (unresolved.status === "no-route") expect(unresolved.violations.join(" ")).toMatch(/change_kind/i);

    const resolved = planAcceptedNavigationRoute(result.master_path, result.catalog, {
      schema_version: "1.0.0",
      task_id: "docs-change",
      requirements: [{ capability_id: "frame-change", mandatory: true, applicability_facts: {} }],
      hard_constraints: {},
      host_capabilities: ["node"],
      context: { TASK_PROMPT: "Write docs", DIFF_RANGE: "HEAD~1..HEAD" },
      facts: { change_kind: "docs" },
    });
    const resolvedRoutes = resolved.status === "routed"
      ? [resolved.route]
      : resolved.status === "shortlist"
        ? resolved.routes
        : [];
    expect(resolvedRoutes.some((route) =>
      route.phase_ids.join(">") === "entry>review" &&
      route.transition_path.some((edge) => edge.from_phase_id === "entry" &&
        edge.target_phase_id === "review" && edge.bypassed_phase_ids.includes("implement")),
    )).toBe(true);
  });

  it("keeps incomplete gate groups ineligible and rejects generated slug collisions", () => {
    const incompleteGate = acceptedInput();
    incompleteGate.gate_evidence[4].attestation.gates[0].passed = false;
    const result = compileAcceptedNavigationProjection(incompleteGate);
    expect(result.catalog.bundles.some((bundle) => bundle.bundle_ref.id === "bundle:docs")).toBe(false);
    expect(result.catalog.rejected.find((bundle) => bundle.bundle_ref === "bundle:docs")?.reason).toBe("gate-incomplete");

    const missingGateGroup = acceptedInput();
    missingGateGroup.gate_evidence[4].attestation.gates.pop();
    const missingGateResult = compileAcceptedNavigationProjection(missingGateGroup);
    expect(missingGateResult.catalog.bundles.some((bundle) => bundle.bundle_ref.id === "bundle:docs")).toBe(false);
    expect(missingGateResult.catalog.rejected.find((bundle) => bundle.bundle_ref === "bundle:docs")?.reason).toBe("gate-incomplete");

    const colliding = acceptedInput({
      namespace_inventory: { digest: sha256("namespace"), existing_skill_slugs: ["bundle-docs"] },
    });
    expect(() => compileAcceptedNavigationProjection(colliding)).toThrow(/slug.*conflicts/i);
  });

  it("rejects a catalog whose selected candidate or bound gate subject differs from the Thread", () => {
    const result = compileAcceptedNavigationProjection(acceptedInput());
    const task = { requirements: ["frame-change"], context: { TASK_PROMPT: "Frame the change" } };
    const wrongCandidate = structuredClone(result.catalog);
    wrongCandidate.selected_candidate_ref.revision = sha256("other-candidate");
    const candidateMismatch = planAcceptedNavigationRoute(result.master_path, wrongCandidate, task);
    expect(candidateMismatch.status).toBe("no-route");
    if (candidateMismatch.status === "no-route") expect(candidateMismatch.violations.join(" ")).toMatch(/candidate reference/i);

    const wrongGateSubject = structuredClone(result.catalog);
    wrongGateSubject.bundles[0]!.gate_evidence.attestation.gates[0]!.outcomes[0]!.subject_ref.revision = sha256("other-bundle");
    expect(planAcceptedNavigationRoute(result.master_path, wrongGateSubject, task).status).toBe("no-route");
  });
});
