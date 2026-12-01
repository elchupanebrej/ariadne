import { mkdtemp, mkdir, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { Writable } from "node:stream";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runMetisCli } from "../../src/metis/cli/runner.js";
import { runCli } from "../../src/cli/index.js";
import {
  NAVIGATION_CLI_FEATURES,
  NAVIGATION_PROTOCOL_VERSION,
  NAVIGATION_SCHEMA_VERSION,
  BundleLoadBindingsSchema,
  NavigationNextDecisionSchema,
  NavigationRouteDecisionSchema,
  NavigationTaskSchema,
  NavigationLoadResponseSchema,
  NextStepRequestSchema,
  StepResultSchema,
  type NavigationNextDecision,
  type NavigationRouteDecision,
  type NavigationTask,
  type StepResult,
} from "../../src/metis/navigation/host-protocol.js";
import {
  CORE_BUNDLE,
  CORE_CAPABILITY,
  EXISTING_SLUG,
  GUIDE_RELATIVE_PATH,
  buildNavigationFixture,
  manifestPathFor,
  writeProjection,
} from "./fixtures/navigation-candidate.js";

interface HostWorkspace {
  base: string;
  candidateRoot: string;
  manifest: string;
  hostDir: string;
  storageRoot: string;
}

async function createHostWorkspace(): Promise<HostWorkspace> {
  const base = await mkdtemp(join(tmpdir(), "ariadne-navigation-host-"));
  const fixture = buildNavigationFixture();
  const candidateRoot = join(base, "candidate");
  await writeProjection(candidateRoot, fixture.projection);
  const hostDir = join(base, "host");
  await mkdir(hostDir, { recursive: true });
  return {
    base,
    candidateRoot,
    manifest: manifestPathFor(candidateRoot),
    hostDir,
    storageRoot: join(base, "storage"),
  };
}

async function runNav(workspace: HostWorkspace, args: readonly string[]) {
  const result = await runMetisCli(["nav", ...args], {
    cwd: workspace.hostDir,
    storageRoot: workspace.storageRoot,
  });
  return {
    ...result,
    envelope: result.stdout && result.stdout.trim().startsWith("{")
      ? JSON.parse(result.stdout) as { status: string; data: unknown; diagnostics: Array<{ code: string; message: string }> }
      : undefined,
  };
}

async function dataOf<T>(workspace: HostWorkspace, args: readonly string[]): Promise<T> {
  const result = await runNav(workspace, args);
  expect(result.exitCode, `${args.join(" ")}: ${result.stdout}${result.stderr}`).toBe(0);
  expect(result.envelope?.status).toBe("success");
  return result.envelope!.data as T;
}

async function writeJson(dir: string, name: string, value: unknown): Promise<string> {
  const path = join(dir, name);
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
  return path;
}

function hostTask(overrides: Record<string, unknown> = {}): NavigationTask {
  return NavigationTaskSchema.parse({
    schema_version: NAVIGATION_SCHEMA_VERSION,
    task_id: "host-owned-task",
    requirements: [{ capability_id: CORE_CAPABILITY, mandatory: true, applicability_facts: {} }],
    hard_constraints: {
      required_context_inputs: [],
      required_context_outputs: [],
      required_dependencies: [],
      required_modes: [],
      excluded_bundle_refs: [],
    },
    host_capabilities: {
      runtime_id: "framework-neutral",
      capabilities: [],
      available_bins: [],
      target_profiles: ["framework-neutral"],
    },
    context: [{ pointer_type: "TASK_PROMPT", ref: join(tmpdir(), "ariadne-task-prompt.txt") }],
    operation: "recommend",
    ...overrides,
  });
}

function stepResult(step: Record<string, unknown>, loadedDefinitionRefs: string[], outcome: StepResult["outcome"] = "success"): StepResult {
  const requiredOutputs = step.required_output_pointers as string[];
  const requiredClaims = step.required_claims as string[];
  const requiredGates = step.required_gates as string[];
  const evidence: Array<Record<string, unknown>> = requiredClaims.map((claimId) => ({
    kind: "claim",
    ref: `artifact:claim:${claimId}`,
    claim_id: claimId,
  }));
  for (const gate of requiredGates) {
    evidence.push({ kind: "gate", ref: `artifact:gate:${gate}`, gate_kind: gate });
    evidence.push({ kind: "artifact", ref: `artifact:gate:${gate}` });
  }
  if (requiredGates.length > 0) {
    evidence.push({ kind: "claim", ref: "artifact:host-inspection", claim_id: "clm:host-inspection" });
  }
  return StepResultSchema.parse({
    request_digest: step.request_digest,
    occurrence_id: step.occurrence_id,
    bundle_instance_ref: step.bundle_instance_ref,
    loaded_definition_refs: loadedDefinitionRefs,
    outcome,
    output_bindings: outcome === "success"
      ? requiredOutputs.map((pointer) => ({ pointer_type: pointer, ref: `host-owned:${pointer}` }))
      : [],
    evidence_refs: evidence,
    host_inspection: {
      satisfies_step: outcome === "success",
      trust_boundary: "verified_host",
      summary: "Host executed and inspected the returned step.",
    },
  });
}

async function routeAndFirstStep(workspace: HostWorkspace, task: NavigationTask) {
  const taskPath = await writeJson(workspace.hostDir, "task.json", task);
  const route = await dataOf<NavigationRouteDecision>(workspace, [
    "route", "--candidate-manifest", workspace.manifest, "--task", taskPath, "--json",
  ]);
  expect(route.status).toBe("routed");
  if (route.status !== "routed") throw new Error("expected routed");
  const routePlan = route.route_plans[0]!;
  const cursor = route.cursor_templates[0]!;
  const firstRequestPath = await writeJson(workspace.hostDir, "next-request-1.json", {
    task,
    route_ref_or_plan: routePlan,
    cursor,
  });
  const first = await dataOf<NavigationNextDecision>(workspace, [
    "next", "--candidate-manifest", workspace.manifest, "--request", firstRequestPath, "--json",
  ]);
  expect(first.status).toBe("step");
  return { task, taskPath, routePlan, cursor, first };
}

describe("installed navigator host handoff (Ticket 17)", () => {
  it("publishes nav open/catalog/show/recommend/route/load/next with help and version/feature detection", async () => {
    const workspace = await createHostWorkspace();
    try {
      const help = await runNav(workspace, ["--help"]);
      expect(help.exitCode).toBe(0);
      for (const command of ["open", "catalog", "show", "recommend", "route", "load", "next", "example", "inventory"]) {
        expect(help.stdout).toContain(`nav ${command}`);
      }
      expect(help.stdout).toContain(NAVIGATION_SCHEMA_VERSION);
      expect(help.stdout).toContain(NAVIGATION_PROTOCOL_VERSION);

      const version = await dataOf<{ protocol_version: string; navigation_schema: string; features: string[] }>(workspace, ["version", "--json"]);
      expect(version.protocol_version).toBe(NAVIGATION_PROTOCOL_VERSION);
      expect(version.navigation_schema).toBe(NAVIGATION_SCHEMA_VERSION);
      expect(version.features).toEqual([...NAVIGATION_CLI_FEATURES]);

      const opened = await dataOf<Record<string, unknown>>(workspace, ["open", "--candidate-manifest", workspace.manifest, "--json"]);
      expect(opened.candidate).toBe(true);
      expect(opened.approval_state).toBe("unapproved");
      expect(opened.activation_state).toBe("inactive");
      expect(opened.required_cli_features).toEqual([...NAVIGATION_CLI_FEATURES]);
      expect(String(opened.generation_id)).toMatch(/^candidate:[a-f0-9]{64}$/);

      const catalog = await dataOf<{ catalog: { skills: Array<{ skill_id: string }> } }>(workspace, ["catalog", "--candidate-manifest", workspace.manifest, "--json"]);
      expect(catalog.catalog.skills.map((skill) => skill.skill_id)).toContain(CORE_BUNDLE);
      const show = await dataOf<{ skill: { bundle_ref: string } }>(workspace, ["show", "--candidate-manifest", workspace.manifest, "--skill", CORE_BUNDLE, "--json"]);
      expect(show.skill.bundle_ref).toBe(CORE_BUNDLE);

      const taskPath = await writeJson(workspace.hostDir, "recommend-task.json", hostTask());
      const recommendation = await dataOf<{ recommendation: { outcome: string } }>(workspace, [
        "recommend", "--candidate-manifest", workspace.manifest, "--task", taskPath, "--json",
      ]);
      expect(recommendation.recommendation.outcome).toBe("shortlist");

      const route = await dataOf<NavigationRouteDecision>(workspace, ["route", "--candidate-manifest", workspace.manifest, "--task", taskPath, "--json"]);
      expect(route.status).toBe("routed");

      const bindingsPath = await writeJson(workspace.hostDir, "load-bindings.json", {
        context: [{ pointer_type: "TASK_PROMPT", ref: join(tmpdir(), "ariadne-task-prompt.txt") }],
        mode_bindings: {},
      });
      const load = await dataOf<Record<string, unknown>>(workspace, [
        "load", "--candidate-manifest", workspace.manifest, "--bundle", CORE_BUNDLE, "--bindings", bindingsPath, "--json",
      ]);
      expect(NavigationLoadResponseSchema.parse(load).bundle_ref).toBe(CORE_BUNDLE);

      const nextStep = await routeAndFirstStep(workspace, hostTask());
      expect(nextStep.first.status).toBe("step");

      const unknown = await runNav(workspace, ["open", "--candidate-manifest", workspace.manifest, "--nonsense", "--json"]);
      expect(unknown.exitCode).toBe(2);
      expect(unknown.envelope?.diagnostics[0]?.code).toBe("INVALID_ARGUMENTS");
    } finally {
      await rm(workspace.base, { recursive: true, force: true });
    }
  });

  it("is exposed through the installed ariadne metis bridge", async () => {
    const workspace = await createHostWorkspace();
    try {
      const chunks: string[] = [];
      const stream = new Writable({
        write(chunk, _encoding, callback) {
          chunks.push(String(chunk));
          callback();
        },
      });
      const exitCode = await runCli(["metis", "nav", "version", "--json"], {
        cwd: workspace.hostDir,
        stdout: stream,
        stderr: stream,
      });
      expect(exitCode).toBe(0);
      const envelope = JSON.parse(chunks.join("")) as { status: string; data: { features: string[]; protocol_version: string } };
      expect(envelope.status).toBe("success");
      expect(envelope.data.protocol_version).toBe(NAVIGATION_PROTOCOL_VERSION);
      expect(envelope.data.features).toEqual([...NAVIGATION_CLI_FEATURES]);
    } finally {
      await rm(workspace.base, { recursive: true, force: true });
    }
  });

  it("keeps candidate and approved identities separate across every command", async () => {
    const workspace = await createHostWorkspace();
    try {
      const missing = await runNav(workspace, ["open", "--candidate-manifest", join(workspace.base, "absent.json"), "--json"]);
      expect(missing.exitCode).toBe(1);
      expect(missing.envelope?.diagnostics[0]?.code).toBe("CANDIDATE_MANIFEST_UNAVAILABLE");

      const both = await runNav(workspace, ["open", "--candidate-manifest", workspace.manifest, "--generation", `generation:${"a".repeat(64)}`, "--json"]);
      expect(both.exitCode).toBe(2);
      expect(both.envelope?.diagnostics[0]?.code).toBe("INVALID_ARGUMENTS");

      const malformed = await runNav(workspace, ["open", "--generation", "candidate:not-a-generation", "--json"]);
      expect(malformed.exitCode).toBe(1);
      expect(malformed.envelope?.diagnostics[0]?.code).toBe("INVALID_GENERATION_ID");

      const unavailable = await runNav(workspace, ["open", "--generation", `generation:${"b".repeat(64)}`, "--json"]);
      expect(unavailable.exitCode).toBe(1);
      expect(unavailable.envelope?.diagnostics[0]?.code).toBe("APPROVED_GENERATION_UNAVAILABLE");

      // A candidate tree placed where a sealed generation would live cannot be relabeled as approved.
      const fixture = buildNavigationFixture();
      const sealedRoot = join(workspace.storageRoot, "generations", "c".repeat(64), "projection");
      await writeProjection(sealedRoot, fixture.projection);
      await writeFile(join(workspace.storageRoot, "generations", "c".repeat(64), "approval.json"), "{}\n");
      const sealed = await runNav(workspace, ["open", "--candidate-manifest", manifestPathFor(sealedRoot), "--json"]);
      expect(sealed.exitCode).toBe(1);
      expect(sealed.envelope?.diagnostics[0]?.code).toBe("SEALED_GENERATION_CANDIDATE_NOT_ALLOWED");
    } finally {
      await rm(workspace.base, { recursive: true, force: true });
    }
  });

  it("generates concrete task/request/result examples that pass the same schemas and load the common body", async () => {
    const workspace = await createHostWorkspace();
    try {
      const exampleOut = join(workspace.hostDir, "example");
      const example = await dataOf<{ files: string[]; output_dir: string; host_execution_claimed: boolean; example_result_outcome: string }>(workspace, [
        "example", "--candidate-manifest", workspace.manifest, "--out", exampleOut, "--json",
      ]);
      expect(example.host_execution_claimed).toBe(false);
      expect(example.example_result_outcome).toBe("unavailable");
      for (const name of ["task.json", "route.json", "cursor.json", "next-request.json", "load-bindings.json", "load-response.json", "unavailable-result.json", "continuation-request.json", "continuation-decision.json", "commands.sh"]) {
        expect(example.files).toContain(name);
      }

      const task = NavigationTaskSchema.parse(JSON.parse(await readFile(join(exampleOut, "task.json"), "utf8")));
      expect(task.requirements[0]!.capability_id).toBe(CORE_CAPABILITY);
      const routeDecision = JSON.parse(await readFile(join(exampleOut, "route.json"), "utf8")) as NavigationRouteDecision;
      expect(NavigationRouteDecisionSchema.parse(routeDecision).status).toBe("routed");
      const nextRequest = NextStepRequestSchema.parse(JSON.parse(await readFile(join(exampleOut, "next-request.json"), "utf8")));
      expect(nextRequest.cursor.generation_id).toBe(`candidate:${buildNavigationFixture().projection.artifact_set_root}`);
      expect(BundleLoadBindingsSchema.parse(JSON.parse(await readFile(join(exampleOut, "load-bindings.json"), "utf8")))).toBeDefined();
      expect(NavigationLoadResponseSchema.parse(JSON.parse(await readFile(join(exampleOut, "load-response.json"), "utf8"))).bundle_ref).toBe(CORE_BUNDLE);
      const unavailable = StepResultSchema.parse(JSON.parse(await readFile(join(exampleOut, "unavailable-result.json"), "utf8")));
      expect(unavailable.outcome).toBe("unavailable");
      expect(unavailable.host_inspection.satisfies_step).toBe(false);
      const continuation = NavigationNextDecisionSchema.parse(JSON.parse(await readFile(join(exampleOut, "continuation-decision.json"), "utf8")));
      expect(continuation.status).toBe("checkpoint");

      const commands = await readFile(join(exampleOut, "commands.sh"), "utf8");
      const canonicalManifest = await realpath(workspace.manifest);
      expect(commands).toContain("command -v ariadne");
      expect(commands).toContain("ariadne metis nav version --json");
      expect(commands).toContain(`ariadne metis nav open --candidate-manifest '${canonicalManifest}' --json`);
      expect(commands).toContain(`ariadne metis nav load --candidate-manifest '${canonicalManifest}' --bundle '${CORE_BUNDLE}'`);
      for (const feature of NAVIGATION_CLI_FEATURES) expect(commands).toContain(feature);

      const again = await runNav(workspace, ["example", "--candidate-manifest", workspace.manifest, "--out", exampleOut, "--json"]);
      expect(again.envelope?.diagnostics[0]?.code).toBe("EXAMPLE_OUTPUT_EXISTS");

      const insideCandidate = await runNav(workspace, ["example", "--candidate-manifest", workspace.manifest, "--out", join(workspace.candidateRoot, "host-example"), "--json"]);
      expect(insideCandidate.exitCode).toBe(1);
      expect(insideCandidate.envelope?.diagnostics[0]?.code).toBe("EXAMPLE_OUTPUT_NOT_HOST_OWNED");
    } finally {
      await rm(workspace.base, { recursive: true, force: true });
    }
  });

  it("runs a synthetic clean-host pilot from generated examples and receives continuation and a terminal", async () => {
    const workspace = await createHostWorkspace();
    try {
      const exampleOut = join(workspace.hostDir, "pilot");
      await dataOf(workspace, ["example", "--candidate-manifest", workspace.manifest, "--out", exampleOut, "--json"]);
      const task = NavigationTaskSchema.parse(JSON.parse(await readFile(join(exampleOut, "task.json"), "utf8")));
      const route = NavigationRouteDecisionSchema.parse(JSON.parse(await readFile(join(exampleOut, "route.json"), "utf8")));
      if (route.status !== "routed") throw new Error("example route must be routed");
      const routePlan = route.route_plans[0]!;
      let cursor = route.cursor_templates[0]!;
      const snapshotCandidate = async () => (await readdir(workspace.candidateRoot, { recursive: true })).sort();
      const before = await snapshotCandidate();

      const load = async (bundleRef: string): Promise<string[]> => {
        const bindingsPath = await writeJson(workspace.hostDir, `load-${bundleRef.replaceAll(":", "-")}.json`, {
          context: task.context,
          mode_bindings: {},
        });
        const response = NavigationLoadResponseSchema.parse(await dataOf<Record<string, unknown>>(workspace, [
          "load", "--candidate-manifest", workspace.manifest, "--bundle", bundleRef, "--bindings", bindingsPath, "--json",
        ]));
        expect(response.bundles[0]!.operational_body).toBeDefined();
        return response.loaded_definition_refs;
      };
      const loadedRefs = await load(CORE_BUNDLE);

      let lastResult: StepResult | undefined;
      let finalDecision: NavigationNextDecision | undefined;
      for (let iteration = 0; iteration < 4; iteration += 1) {
        const requestPath = await writeJson(workspace.hostDir, `pilot-next-${iteration}.json`, {
          task,
          route_ref_or_plan: routePlan,
          cursor,
          ...(lastResult ? { last_result: lastResult } : {}),
        });
        const decision = NavigationNextDecisionSchema.parse(await dataOf<Record<string, unknown>>(workspace, [
          "next", "--candidate-manifest", workspace.manifest, "--request", requestPath, "--json",
        ]));
        finalDecision = decision;
        if (decision.status === "complete") break;
        expect(decision.status).toBe("step");
        if (decision.status !== "step") throw new Error("expected step");
        lastResult = stepResult(decision as unknown as Record<string, unknown>, decision.bundle_ref === CORE_BUNDLE ? loadedRefs : loadedRefs);
        cursor = decision.suggested_cursor;
      }
      expect(finalDecision?.status).toBe("complete");
      if (finalDecision?.status === "complete") {
        expect(finalDecision.result_refs.length).toBeGreaterThan(0);
      }

      // The command surface stores no host cursor or delivery state in the candidate or Ariadne storage.
      expect(await snapshotCandidate()).toEqual(before);
      await expect(readdir(workspace.storageRoot)).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await rm(workspace.base, { recursive: true, force: true });
    }
  });

  it("validates occurrence-specific results, loaded definitions, output pointers and gate evidence", async () => {
    const workspace = await createHostWorkspace();
    try {
      const task = hostTask();
      const { routePlan, cursor, first } = await routeAndFirstStep(workspace, task);
      if (first.status !== "step") throw new Error("expected first step");
      const loadedRefs = ["bundle:core", "bundle:core#atom:alpha:core"];

      const submit = async (name: string, result: unknown) => {
        const path = await writeJson(workspace.hostDir, name, { task, route_ref_or_plan: routePlan, cursor, last_result: result });
        return NavigationNextDecisionSchema.parse(await dataOf<Record<string, unknown>>(workspace, [
          "next", "--candidate-manifest", workspace.manifest, "--request", path, "--json",
        ]));
      };
      const validPlan = stepResult(first as unknown as Record<string, unknown>, loadedRefs);

      const wrongOccurrence = await submit("wrong-occurrence.json", { ...validPlan, occurrence_id: "invented-occurrence" });
      expect(wrongOccurrence.status).toBe("invalid_result");
      if (wrongOccurrence.status === "invalid_result") expect(wrongOccurrence.offending_refs).toContain("occurrence_id");

      const wrongDefinitions = await submit("wrong-definitions.json", { ...validPlan, loaded_definition_refs: ["bundle:core"] });
      expect(wrongDefinitions.status).toBe("invalid_result");
      if (wrongDefinitions.status === "invalid_result") expect(wrongDefinitions.offending_refs).toContain("loaded_definition_refs");

      const missingOutputs = await submit("missing-outputs.json", { ...validPlan, output_bindings: [] });
      expect(missingOutputs.status).toBe("invalid_result");
      if (missingOutputs.status === "invalid_result") expect(missingOutputs.offending_refs).toContain("output_bindings");

      const forgedPath = await writeJson(workspace.hostDir, "forged-success.json", {
        task,
        route_ref_or_plan: routePlan,
        cursor,
        last_result: {
          ...validPlan,
          host_inspection: { satisfies_step: false, trust_boundary: "untrusted_self_report", summary: "Not inspected." },
        },
      });
      const forgedSuccess = await runNav(workspace, ["next", "--candidate-manifest", workspace.manifest, "--request", forgedPath, "--json"]);
      expect(forgedSuccess.exitCode).toBe(1);
      expect(forgedSuccess.envelope?.diagnostics[0]?.code).toBe("INVALID_NEXT_REQUEST");
    } finally {
      await rm(workspace.base, { recursive: true, force: true });
    }
  });

  it("returns checkpoints for missing context, unavailable capability and required user decisions", async () => {
    const workspace = await createHostWorkspace();
    try {
      const noContextPath = await writeJson(workspace.hostDir, "no-context-task.json", hostTask({ context: [] }));
      const route = await dataOf<NavigationRouteDecision>(workspace, [
        "route", "--candidate-manifest", workspace.manifest, "--task", noContextPath, "--json",
      ]);
      expect(route.status).toBe("checkpoint");

      const automaticTask = hostTask({ operation: "automatic" });
      const automaticPath = await writeJson(workspace.hostDir, "automatic-task.json", automaticTask);
      const unauthorized = await runNav(workspace, ["route", "--candidate-manifest", workspace.manifest, "--task", automaticPath, "--json"]);
      expect(unauthorized.exitCode).toBe(1);
      expect(unauthorized.envelope?.diagnostics[0]?.code).toBe("AUTOMATIC_MODE_NOT_AUTHORIZED");

      const authorized = await dataOf<NavigationRouteDecision>(workspace, [
        "route", "--candidate-manifest", workspace.manifest, "--task", automaticPath, "--authorize-automatic", "--json",
      ]);
      expect(authorized.status).toBe("routed");

      const recommendWithAuthorization = await runNav(workspace, [
        "recommend", "--candidate-manifest", workspace.manifest, "--task", await writeJson(workspace.hostDir, "recommend.json", hostTask()), "--authorize-automatic", "--json",
      ]);
      expect(recommendWithAuthorization.exitCode).toBe(1);
      expect(recommendWithAuthorization.envelope?.diagnostics[0]?.code).toBe("AUTHORIZATION_MODE_MISMATCH");

      const { routePlan, cursor, first } = await routeAndFirstStep(workspace, hostTask());
      if (first.status !== "step") throw new Error("expected step");
      const needsDecision = stepResult(first as unknown as Record<string, unknown>, ["bundle:core", "bundle:core#atom:alpha:core"], "needs_decision");
      const requestPath = await writeJson(workspace.hostDir, "needs-decision.json", {
        task: hostTask(), route_ref_or_plan: routePlan, cursor, last_result: needsDecision,
      });
      const checkpoint = NavigationNextDecisionSchema.parse(await dataOf<Record<string, unknown>>(workspace, [
        "next", "--candidate-manifest", workspace.manifest, "--request", requestPath, "--json",
      ]));
      expect(checkpoint.status).toBe("checkpoint");
      if (checkpoint.status === "checkpoint") {
        expect(checkpoint.allowed_continuations).toContain("request_user_decision");
        expect(checkpoint.suggested_cursor).toBeDefined();
      }
    } finally {
      await rm(workspace.base, { recursive: true, force: true });
    }
  });

  it("fails closed for stale generations, missing or changed core/asset bytes and unavailable capability", async () => {
    const workspace = await createHostWorkspace();
    try {
      const task = hostTask();
      const taskPath = await writeJson(workspace.hostDir, "task.json", task);
      const route = await dataOf<NavigationRouteDecision>(workspace, [
        "route", "--candidate-manifest", workspace.manifest, "--task", taskPath, "--json",
      ]);
      if (route.status !== "routed") throw new Error("expected routed");
      const routePlan = route.route_plans[0]!;
      const cursor = route.cursor_templates[0]!;

      const staleGeneration = await dataOf<NavigationNextDecision>(workspace, [
        "next", "--candidate-manifest", workspace.manifest, "--request",
        await writeJson(workspace.hostDir, "stale-generation.json", {
          task,
          route_ref_or_plan: routePlan,
          cursor: { ...cursor, generation_id: `candidate:${"f".repeat(64)}` },
        }), "--json",
      ]);
      expect(staleGeneration.status).toBe("stale");

      const staleTask = await dataOf<NavigationNextDecision>(workspace, [
        "next", "--candidate-manifest", workspace.manifest, "--request",
        await writeJson(workspace.hostDir, "stale-task.json", {
          task,
          route_ref_or_plan: routePlan,
          cursor: { ...cursor, task_digest: "f".repeat(64) },
        }), "--json",
      ]);
      expect(staleTask.status).toBe("stale");

      const unknownCapability = await runNav(workspace, [
        "recommend", "--candidate-manifest", workspace.manifest, "--task",
        await writeJson(workspace.hostDir, "unknown-capability.json", hostTask({
          requirements: [{ capability_id: "cap:not-accepted", mandatory: true, applicability_facts: {} }],
        })), "--json",
      ]);
      expect(unknownCapability.exitCode).toBe(1);
      expect(unknownCapability.envelope?.diagnostics[0]?.code).toBe("UNKNOWN_CAPABILITY");

      const assetPath = join(workspace.candidateRoot, ".agents/skills/domain-context-review", GUIDE_RELATIVE_PATH);
      const original = await readFile(assetPath);
      await rm(assetPath);
      const missingAsset = await runNav(workspace, ["open", "--candidate-manifest", workspace.manifest, "--json"]);
      expect(missingAsset.exitCode).toBe(1);
      expect(missingAsset.envelope?.diagnostics[0]?.code).toBe("CANDIDATE_OUTPUT_MISSING");
      await writeFile(assetPath, original);

      const corePath = join(workspace.candidateRoot, ".agents/skills/routine-engineering/SKILL.md");
      const coreBytes = await readFile(corePath, "utf8");
      await writeFile(corePath, `${coreBytes}\nchanged core bytes\n`);
      const changedCore = await runNav(workspace, ["open", "--candidate-manifest", workspace.manifest, "--json"]);
      expect(changedCore.exitCode).toBe(1);
      expect(changedCore.envelope?.diagnostics[0]?.code).toBe("CANDIDATE_OUTPUT_DIGEST_MISMATCH");

      const catalogPath = join(workspace.candidateRoot, ".ariadne/metis/navigation/skill-catalog.json");
      await writeFile(corePath, coreBytes);
      await writeFile(catalogPath, "{}\n");
      const changedCatalog = await runNav(workspace, ["catalog", "--candidate-manifest", workspace.manifest, "--json"]);
      expect(changedCatalog.exitCode).toBe(1);
      expect(changedCatalog.envelope?.diagnostics[0]?.code).toBe("CANDIDATE_OUTPUT_DIGEST_MISMATCH");
    } finally {
      await rm(workspace.base, { recursive: true, force: true });
    }
  });

  it("never leaks the existing unmanaged namespace into generated managed slugs", () => {
    const fixture = buildNavigationFixture();
    expect(fixture.projection.catalog.skills.map((skill) => skill.slug)).not.toContain(EXISTING_SLUG);
    expect(fixture.projection.catalog.overlay.passthrough_membership_digest).toBe(fixture.input.overlay.passthrough_membership_digest);
  });
});
