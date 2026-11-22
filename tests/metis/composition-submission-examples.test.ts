import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { WorkSubmissionSchema, type WorkSubmission } from "../../src/metis/composition/types.js";
import { FileAnalysisArtifactStore } from "../../src/metis/composition/store.js";
import {
  getCompositionStatus,
  prepareStage,
  startComposition,
} from "../../src/metis/composition/coordinator.js";
import { runComposeCommand } from "../../src/metis/cli/compose.js";
import {
  compileWorkflowProposal,
  validateCandidateSetOptions,
  validateWorkflowProposal,
  type WorkflowProposalInput,
} from "../../src/metis/composition/workflow-proposals.js";
import {
  freezeWorkflowTrialPlan,
  validateSelectionShape,
  type WorkflowSelectionDecisionInput,
  type WorkflowTrialPlanInput,
} from "../../src/metis/composition/workflow-selection.js";
import { computeHostConfigDigest } from "../../src/metis/composition/trial-receipts.js";
import {
  ExecutionReceiptSchema,
  QualitativeReceiptSchema,
} from "../../src/metis/navigation/accepted-thread-projection.js";
import {
  completeS01,
  completeS02,
  compositionRequest,
  compositionStorageRoot,
} from "./composition-fixtures.js";

const SKILL_PATH = resolve(process.cwd(), ".agents/skills/ariadne-thread/SKILL.md");

const EXAMPLE_NAMES = [
  "S03-relations",
  "S03-shared-core",
  "S04-composition-plan",
  "S07-workflow-proposals",
  "S08-trial-plans",
  "S08-trial-receipts",
  "S09-selection-default",
  "S09-selection-hitl",
] as const;

type ExampleName = (typeof EXAMPLE_NAMES)[number];

/**
 * The examples use readable placeholders so a reader can copy them. The test
 * substitutes deterministic values, including 64-hex digests where a schema
 * requires one, then validates the resulting payload.
 */
function substitutePlaceholders(text: string): string {
  return text.replace(/<([^<>\n]+)>/g, (_full, raw: string) => {
    const token = raw.toLowerCase().replace(/\s+/g, " ").trim();
    if (/(64-hex|sha256|digest)/.test(token)) return "a".repeat(64);
    if (/run_revision|run revision/.test(token)) return "rev-001";
    if (/request_id|request id/.test(token)) return "request-0123456789abcdef";
    if (/run-id|run id/.test(token)) return "run-0123456789abcdef";
    return token.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "placeholder";
  });
}

async function extractExamples(): Promise<Record<ExampleName, WorkSubmission>> {
  const markdown = await readFile(SKILL_PATH, "utf8");
  const pattern = /<!--\s*metis-example:\s*([a-z0-9-]+)\s*-->\s*```json\n([\s\S]*?)```/gi;
  const examples = {} as Record<ExampleName, WorkSubmission>;
  for (const match of markdown.matchAll(pattern)) {
    const name = match[1] as ExampleName;
    if (!EXAMPLE_NAMES.includes(name)) continue;
    examples[name] = JSON.parse(substitutePlaceholders(match[2])) as WorkSubmission;
  }
  return examples;
}

function expectedKind(name: ExampleName): string {
  if (name.startsWith("S03-relations")) return "relations";
  if (name.startsWith("S03-shared-core")) return "shared-core";
  if (name.startsWith("S04")) return "composition";
  if (name.startsWith("S07")) return "workflow-proposals";
  if (name.startsWith("S08-trial-plans")) return "workflow-trial-plans";
  if (name.startsWith("S08-trial-receipts")) return "workflow-trial-receipts";
  return "workflow-selection";
}

function expectedVerdictKeys(name: ExampleName): string[] {
  if (name === "S03-relations") return ["block:all"];
  if (name === "S03-shared-core") return ["classes", "domain_separations"];
  if (name === "S04-composition-plan") {
    return ["bundle_specs", "modes", "source_realizations", "practice_dispositions"];
  }
  if (name === "S07-workflow-proposals") return ["candidates", "no_alternative_review"];
  if (name === "S08-trial-plans") return ["trial_plans"];
  if (name === "S08-trial-receipts") return ["trial_receipts"];
  return ["selection"];
}

async function submitViaCli(
  tempDir: string,
  runId: string,
  name: string,
  submission: WorkSubmission,
) {
  const file = join(tempDir, `${name}.json`);
  await writeFile(file, JSON.stringify(submission, null, 2), "utf8");
  const result = await runComposeCommand(
    ["submit", "--run", runId, "--submission", file, "--out", tempDir, "--json"],
    { cwd: tempDir, storageRoot: compositionStorageRoot() },
  );
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  const json = JSON.parse(result.stdout);
  expect(json.status).toBe("success");
  return json.data;
}

describe("S03–S09 submission examples", () => {
  it("extracts every marked example and validates the submission envelope", async () => {
    const examples = await extractExamples();
    expect(Object.keys(examples).sort()).toEqual([...EXAMPLE_NAMES].sort());

    for (const name of EXAMPLE_NAMES) {
      const example = examples[name];
      const parsed = WorkSubmissionSchema.parse(example);

      expect(parsed.request_id).toBeTruthy();
      expect(parsed.run_id).toBeTruthy();
      expect(parsed.run_revision).toBeTruthy();
      expect(parsed.submitter_id).toBeTruthy();
      expect(parsed.kind).toBe(expectedKind(name));
      expect(parsed.evidence_refs.length).toBeGreaterThan(0);
      expect(parsed).not.toHaveProperty("stage");
      expect(parsed).not.toHaveProperty("payload");
      expect(Object.keys(parsed.verdicts).sort()).toEqual(expectedVerdictKeys(name).sort());
    }
  });

  it("rejects the removed { stage, payload } envelope", () => {
    expect(WorkSubmissionSchema.safeParse({ stage: "S03", payload: {} }).success).toBe(false);
  });

  it("compiles the S07 proposal and enforces candidate-set rules", async () => {
    const examples = await extractExamples();
    const verdicts = examples["S07-workflow-proposals"].verdicts as {
      candidates: WorkflowProposalInput[];
      no_alternative_review?: { reviewer_id: string; rationale: string };
    };
    const proposals = verdicts.candidates.map((candidate) =>
      compileWorkflowProposal(candidate, { input_roots: {} }),
    );
    const options = validateCandidateSetOptions(proposals, verdicts.no_alternative_review?.rationale);
    expect(options.errors).toEqual([]);
    for (const proposal of proposals) {
      expect(validateWorkflowProposal(proposal).errors).toEqual([]);
    }
  });

  it("freezes the S08 trial plan and validates receipt schemas", async () => {
    const examples = await extractExamples();
    const planVerdicts = examples["S08-trial-plans"].verdicts as {
      trial_plans: WorkflowTrialPlanInput[];
    };
    expect(planVerdicts.trial_plans.length).toBeGreaterThan(0);
    for (const plan of planVerdicts.trial_plans) {
      const input = { ...plan, host_config_digest: computeHostConfigDigest(plan.host_config) };
      const frozen = freezeWorkflowTrialPlan(input);
      expect(frozen.plan_digest).toMatch(/^[a-f0-9]{64}$/);
      expect(frozen.track).toBe("universal-quality");
    }

    const receiptVerdicts = examples["S08-trial-receipts"].verdicts as {
      trial_receipts: { executions: unknown[]; qualitative_receipts: unknown[] };
    };
    expect(receiptVerdicts.trial_receipts.executions.length).toBeGreaterThan(0);
    expect(receiptVerdicts.trial_receipts.qualitative_receipts.length).toBeGreaterThan(0);
    for (const execution of receiptVerdicts.trial_receipts.executions) {
      ExecutionReceiptSchema.parse(execution);
    }
    for (const receipt of receiptVerdicts.trial_receipts.qualitative_receipts) {
      QualitativeReceiptSchema.parse(receipt);
    }
  });

  it("validates both S09 selection shapes", async () => {
    const examples = await extractExamples();
    const defaultSelection = (examples["S09-selection-default"].verdicts as {
      selection: WorkflowSelectionDecisionInput;
    }).selection;
    expect(validateSelectionShape(defaultSelection).action).toBe("select_default");

    const hitlSelection = (examples["S09-selection-hitl"].verdicts as {
      selection: WorkflowSelectionDecisionInput;
    }).selection;
    expect(validateSelectionShape(hitlSelection).action).toBe("request_product_decision");
  });

  it("submits the S03 and S04 examples through compose submit and advances the run", async () => {
    const examples = await extractExamples();
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-metis-examples-"));
    const store = new FileAnalysisArtifactStore(tempDir);
    const storageRoot = compositionStorageRoot();
    try {
      const started = await startComposition(compositionRequest(tempDir), store, { storageRoot });
      const s01 = await completeS01(started, store, { storageRoot });
      const s02 = await completeS02(s01.status, store, { storageRoot });

      const relationSet = await prepareStage(s02.status, "S03", store, { storageRoot });
      const relations = structuredClone(examples["S03-relations"]);
      relations.request_id = relationSet.request.request_id;
      relations.run_id = s02.status.run_id;
      relations.run_revision = s02.status.run_revision;
      relations.verdicts = {
        "block:all": {
          block_key: "block:all",
          cell_keys: relationSet.request.scope,
          relation: "INDEPENDENT",
          rationale: "The atoms own distinct responsibilities, so no cell constrains another.",
        },
      };
      const relationsResult = await submitViaCli(tempDir, s02.status.run_id, "S03-relations", relations);
      expect(relationsResult.stage_status).toBe("scope_complete");

      const afterRelations = await getCompositionStatus(s02.status.run_id, store);
      expect(afterRelations.next_request?.pending_keys).toEqual([]);

      const sharedCore = structuredClone(examples["S03-shared-core"]);
      const atomRefs = Object.keys(s01.ir.atoms).sort();
      expect(atomRefs.length).toBeGreaterThanOrEqual(2);
      sharedCore.request_id = afterRelations.next_request!.request_id;
      sharedCore.run_id = afterRelations.run_id;
      sharedCore.run_revision = afterRelations.run_revision;
      sharedCore.verdicts = {
        classes: {
          "class:example-shared-contract": {
            members: [atomRefs[0], atomRefs[1]],
            exemplar_ref: atomRefs[0],
            exemplar_rationale: "The first atom states the contract without naming a tool-specific workflow.",
            disposition_map: {
              [atomRefs[0]]: "IDENTICAL",
              [atomRefs[1]]: "IDENTICAL",
            },
          },
        },
        domain_separations: [],
      };
      await submitViaCli(tempDir, afterRelations.run_id, "S03-shared-core", sharedCore);

      const afterSharedCore = await getCompositionStatus(s02.status.run_id, store);
      expect(afterSharedCore.stage).toBe("S03");
      expect(afterSharedCore.next_request?.stage).toBe("S04");

      const s04Set = await prepareStage(afterSharedCore, "S04", store, { storageRoot });
      const plan = structuredClone(examples["S04-composition-plan"]);
      plan.request_id = s04Set.request.request_id;
      plan.run_id = afterSharedCore.run_id;
      plan.run_revision = afterSharedCore.run_revision;
      const firstBundle = Object.values(plan.verdicts.bundle_specs as Record<string, Record<string, unknown>>)[0];
      const firstMode = Object.values(plan.verdicts.modes as Record<string, Record<string, unknown>>)[0];
      plan.verdicts.bundle_specs = {
        "bundle:example": { ...firstBundle, bundle_ref: "bundle:example", atom_instance_refs: [atomRefs[0]] },
      };
      plan.verdicts.modes = {
        "mode:example": { ...firstMode, mode_ref: "mode:example" },
      };
      plan.verdicts.source_realizations = Object.fromEntries(
        Object.entries(s01.ir.skills).map(([skillId, skill]) => [skillId, {
          source_skill_id: skillId,
          ordered_bundle_instances: [{
            bundle_ref: "bundle:example",
            mode_bindings: { mode: "standard" },
            parameters: { timeout_ms: 10000 },
          }],
          mode_bindings: { active_mode: "standard" },
          delta_refs: [],
          context_mappings: { env: "context.env" },
          target_profile: "portable",
          covered_obligations: skill.obligations.map((obligation) => obligation.ref),
        }]),
      );
      plan.verdicts.practice_dispositions = {
        "practice:example": {
          action: "compose",
          rationale: "Composed into a single-responsibility bundle without dropping the source invariant.",
        },
      };
      const planResult = await submitViaCli(tempDir, afterSharedCore.run_id, "S04-composition-plan", plan);
      expect(planResult.stage_status).toBe("advanced");

      const afterPlan = await getCompositionStatus(s02.status.run_id, store);
      expect(afterPlan.stage).toBe("S04");
      expect(afterPlan.next_request?.stage).toBe("S05");
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  }, 180_000);
});
