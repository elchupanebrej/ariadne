import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { runMetisCli } from "../../src/metis/cli/runner.js";
import { FileAnalysisArtifactStore } from "../../src/metis/composition/store.js";
import {
  getCompositionStatus,
  prepareStage,
  showWorkRequest,
  startComposition,
  submitStage,
} from "../../src/metis/composition/coordinator.js";
import {
  evaluatePredicate,
  validatePredicateAST,
} from "../../src/metis/composition/composition-plan.js";
import type {
  CompositionPlan,
  PredicateNode,
  WorkSubmission,
} from "../../src/metis/composition/types.js";
import {
  completeS01,
  completeS02,
  completeS03WithIndependentCore,
  compositionRequest,
  compositionStorageRoot,
} from "./composition-fixtures.js";

async function setupCompletedS03(tempDir: string) {
  const store = new FileAnalysisArtifactStore(tempDir);
  const storageRoot = compositionStorageRoot();
  const status = await startComposition(compositionRequest(tempDir), store, { storageRoot });

  const { status: s01Status } = await completeS01(status, store, { storageRoot });
  const { status: s02Status } = await completeS02(s01Status, store, { storageRoot });
  const { status: postS03, ir: s01IR } = await completeS03WithIndependentCore(s02Status, store, { storageRoot });

  expect(postS03.stage).toBe("S03");
  expect(postS03.stage_roots.S03).toBeDefined();

  return { store, status: postS03, s01IR };
}

describe("S04 Complete Modal and Source Realization Plans", () => {
  it("validates and evaluates predicate ASTs, rejecting arbitrary scripts and preserving unknown semantics", () => {
    // 1. Valid predicate AST
    const validPred: PredicateNode = {
      kind: "and",
      children: [
        { kind: "equals", field: "task_mode", value: "strict" },
        { kind: "in", field: "target_env", values: ["linux", "darwin"] },
      ],
    };
    expect(() => validatePredicateAST(validPred)).not.toThrow();

    // Context matching
    const ctxMatch = { task_mode: "strict", target_env: "linux" };
    expect(evaluatePredicate(validPred, ctxMatch)).toBe(true);

    // Context non-matching
    const ctxNonMatch = { task_mode: "lenient", target_env: "linux" };
    expect(evaluatePredicate(validPred, ctxNonMatch)).toBe(false);

    // Context missing field returns "unknown" (cannot waive gates)
    const ctxMissing = { target_env: "linux" };
    expect(evaluatePredicate(validPred, ctxMissing)).toBe("unknown");
    expect(evaluatePredicate({ kind: "field_exists", field: "task_mode" }, ctxMissing)).toBe(false);

    // 2. Invalid predicate node (e.g. arbitrary script)
    const invalidPred = {
      kind: "arbitrary_script",
      code: "process.exit(1)",
    };
    expect(() => validatePredicateAST(invalidPred)).toThrow(/Invalid or unsupported predicate node/);
  });

  it("prepares S04 request covering all classes and source skills with pagination", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-plan-"));
    try {
      const { store, status } = await setupCompletedS03(tempDir);
      const s04Set = await prepareStage(status, "S04", store);

      expect(s04Set.request.stage).toBe("S04");
      expect(s04Set.request.kind).toBe("composition");
      expect(s04Set.request.scope.length).toBeGreaterThanOrEqual(53);

      const page1 = await showWorkRequest(s04Set.request.request_id, store, 1, 10);
      if (!("page_size" in page1)) throw new Error("Expected a paginated composition plan view");
      expect(page1.page).toBe(1);
      expect(page1.page_size).toBe(10);
      expect(page1.items).toHaveLength(10);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("enforces acyclic bundle dependencies, complete mode bodies, and mandatory obligation coverage", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-plan-"));
    try {
      const { store, status, s01IR } = await setupCompletedS03(tempDir);
      await prepareStage(status, "S04", store);

      // 1. Dependency cycle in bundles
      const cyclicSubmission: WorkSubmission = {
        request_id: status.next_request!.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "composition",
        submitter_id: "agent:test",
        verdicts: {
          bundle_specs: {
            "bundle:A": {
              bundle_ref: "bundle:A",
              single_responsibility_claim: "Cohesive bundle A responsibility",
              entry_operation: "opA",
              atom_instance_refs: [],
              typed_contracts: { inputs: {}, outputs: {} },
              capability_metadata: { task_type: "general", description: "A" },
              dependencies: [
                { target_bundle_ref: "bundle:B", kind: "setup", required: true },
              ],
              asset_refs: [],
            },
            "bundle:B": {
              bundle_ref: "bundle:B",
              single_responsibility_claim: "Cohesive bundle B responsibility",
              entry_operation: "opB",
              atom_instance_refs: [],
              typed_contracts: { inputs: {}, outputs: {} },
              capability_metadata: { task_type: "general", description: "B" },
              dependencies: [
                { target_bundle_ref: "bundle:A", kind: "setup", required: true }, // cycle A <-> B!
              ],
              asset_refs: [],
            },
          },
          modes: {},
          source_realizations: {},
          practice_dispositions: {},
        },
        rationale: "testing cyclic dependencies",
        evidence_refs: [],
      };

      await expect(submitStage(status, cyclicSubmission, store)).rejects.toThrow(
        /Cycle detected in bundle dependencies/,
      );

      // 2. Mode with label list alone or missing body
      const invalidModeSubmission: WorkSubmission = {
        request_id: status.next_request!.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "composition",
        submitter_id: "agent:test",
        verdicts: {
          bundle_specs: {
            "bundle:valid": {
              bundle_ref: "bundle:valid",
              single_responsibility_claim: "Cohesive bundle responsibility",
              entry_operation: "op",
              atom_instance_refs: [],
              typed_contracts: { inputs: {}, outputs: {} },
              capability_metadata: { task_type: "general", description: "valid" },
              dependencies: [],
              asset_refs: [],
            },
          },
          modes: {
            "mode:interactive": {
              mode_ref: "mode:interactive",
              mode_name: "interactive",
              typed_parameters: {},
              predicate: { kind: "constant", value: true },
              body: "interactive", // too short, label list only!
            },
          },
          source_realizations: {},
          practice_dispositions: {},
        },
        rationale: "testing bad mode",
        evidence_refs: [],
      };

      await expect(submitStage(status, invalidModeSubmission, store)).rejects.toThrow(
        /complete mode body required, mode label list alone is rejected/,
      );

      // 3. Missing source realization recipe
      const missingRealizationSubmission: WorkSubmission = {
        request_id: status.next_request!.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "composition",
        submitter_id: "agent:test",
        verdicts: {
          bundle_specs: {},
          modes: {},
          source_realizations: {
            "skill:some-skill": {
              source_skill_id: "skill:some-skill",
              ordered_bundle_instances: [],
              mode_bindings: {},
              delta_refs: [],
              context_mappings: {},
              target_profile: "portable",
              covered_obligations: [],
            },
          }, // Missing the remaining 52 skills!
          practice_dispositions: {},
        },
        rationale: "testing missing realizations",
        evidence_refs: [],
      };

      await expect(submitStage(status, missingRealizationSubmission, store)).rejects.toThrow(
        /Missing source realization recipe for skill/,
      );
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("accepts valid CompositionPlan across all 53 source skills and advances to S05 Compilation", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-plan-"));
    try {
      const { store, status, s01IR } = await setupCompletedS03(tempDir);
      const s04Set = await prepareStage(status, "S04", store);

      // Build valid bundles
      const bundleSpecs: Record<string, any> = {
        "bundle:core:contracts": {
          bundle_ref: "bundle:core:contracts",
          single_responsibility_claim: "Provides unified contract specifications across tools",
          entry_operation: "verifyContract",
          atom_instance_refs: Object.keys(s01IR.atoms),
          typed_contracts: {
            inputs: { target: "string" },
            outputs: { valid: "boolean" },
          },
          capability_metadata: {
            task_type: "contract_enforcement",
            description: "Enforces declared behavioral invariants and interface safety",
          },
          dependencies: [],
          asset_refs: [],
        },
      };

      // Build valid modes
      const modes: Record<string, any> = {
        "mode:standard": {
          mode_ref: "mode:standard",
          mode_name: "standard",
          typed_parameters: { timeout_ms: "number" },
          predicate: { kind: "constant", value: true },
          body: "Execute operations under standard production timeout and deterministic guarantees",
          is_default: true,
        },
      };

      // Build full source realizations for all 53 skills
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

      // Build valid practice dispositions
      const practiceDispositions: Record<string, any> = {
        "practice:tdd": {
          action: "compose",
          rationale: "Composed into single-responsibility verification bundle preserving test-first invariant",
        },
      };

      const validSubmission: WorkSubmission = {
        request_id: s04Set.request.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "composition",
        submitter_id: "agent:test-oracle",
        verdicts: {
          bundle_specs: bundleSpecs,
          modes,
          source_realizations: sourceRealizations,
          practice_dispositions: practiceDispositions,
        },
        rationale: "Complete valid composition plan covering all 53 source skills",
        evidence_refs: ["ev:s04:complete"],
      };

      const result = await submitStage(status, validSubmission, store);
      expect(result.stage_status).toBe("advanced");
      expect(result.resolved_keys).toHaveLength(53);

      const finalStatus = await getCompositionStatus(status.run_id, store);
      expect(finalStatus.stage).toBe("S04");
      expect(finalStatus.status).toBe("advanced");
      expect(finalStatus.stage_roots.S04).toBeDefined();

      // Verify next request prepared for S05 Compilation
      expect(finalStatus.next_request?.stage).toBe("S05");
      expect(finalStatus.next_request?.kind).toBe("compilation");
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("exposes compose prepare, show, and submit for composition plans through the CLI", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-cli-s04-"));
    try {
      const { store, status, s01IR } = await setupCompletedS03(tempDir);

      // 1. CLI prepare S04
      const prepRes = await runMetisCli([
        "compose",
        "prepare",
        "--run",
        status.run_id,
        "--stage",
        "S04",
        "--out",
        tempDir,
        "--json",
      ]);
      expect(prepRes.exitCode).toBe(0);
      const prepJson = JSON.parse(prepRes.stdout);
      expect(prepJson.status).toBe("success");
      const reqId = prepJson.data.request.request_id;

      // 2. CLI show S04
      const showRes = await runMetisCli([
        "compose",
        "show",
        "--request",
        reqId,
        "--page",
        "1",
        "--out",
        tempDir,
        "--json",
      ]);
      expect(showRes.exitCode).toBe(0);
      const showJson = JSON.parse(showRes.stdout);
      expect(showJson.data.page).toBe(1);

      // 3. CLI submit invalid predicate AST -> exitCode 2
      const invalidSubPath = join(tempDir, "invalid-plan.json");
      await writeFile(
        invalidSubPath,
        JSON.stringify({
          request_id: reqId,
          run_id: status.run_id,
          run_revision: status.run_revision,
          kind: "composition",
          submitter_id: "agent:cli-test",
          verdicts: {
            bundle_specs: {},
            modes: {
              bad_mode: {
                mode_ref: "mode:bad",
                mode_name: "bad",
                typed_parameters: {},
                predicate: { kind: "arbitrary_eval", code: "eval()" },
                body: "Body describing the bad mode instructions in full detail",
              },
            },
            source_realizations: {},
            practice_dispositions: {},
          },
          rationale: "invalid predicate test",
          evidence_refs: [],
        }),
      );

      const submitRes = await runMetisCli([
        "compose",
        "submit",
        "--run",
        status.run_id,
        "--submission",
        invalidSubPath,
        "--out",
        tempDir,
        "--json",
      ]);
      expect(submitRes.exitCode).toBe(2);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
