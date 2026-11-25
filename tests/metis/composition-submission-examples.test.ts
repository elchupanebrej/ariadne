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
import { FrameworkRegistryConfigSchema } from "../../src/metis/registry/schema.js";
import {
  completeS01,
  completeS02,
  compositionRequest,
  compositionStorageRoot,
} from "./composition-fixtures.js";

const SKILL_PATH = resolve(process.cwd(), ".agents/skills/ariadne-thread/SKILL.md");
const CLI_REFERENCE_PATH = resolve(process.cwd(), "docs/metis-cli.md");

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

async function extractMarkedBlocks(path: string): Promise<Map<string, string>> {
  const markdown = await readFile(path, "utf8");
  const pattern = /<!--\s*metis-example:\s*([a-z0-9-]+)\s*-->\s*```json\n([\s\S]*?)```/gi;
  const blocks = new Map<string, string>();
  for (const match of markdown.matchAll(pattern)) {
    const name = match[1];
    if (blocks.has(name)) throw new Error(`duplicate metis-example marker '${name}' in ${path}`);
    blocks.set(name, match[2]);
  }
  return blocks;
}

async function extractExamples(): Promise<Record<ExampleName, WorkSubmission>> {
  const blocks = await extractMarkedBlocks(SKILL_PATH);
  const examples = {} as Record<ExampleName, WorkSubmission>;
  for (const name of EXAMPLE_NAMES) {
    const block = blocks.get(name);
    if (block === undefined) throw new Error(`missing marked example '${name}' in ${SKILL_PATH}`);
    examples[name] = JSON.parse(substitutePlaceholders(block)) as WorkSubmission;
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
    return ["bundle_specs", "modes", "source_realizations", "practice_dispositions", "conflict_resolutions"];
  }
  if (name === "S07-workflow-proposals") return ["candidates", "no_alternative_review"];
  if (name === "S08-trial-plans") return ["trial_plans"];
  if (name === "S08-trial-receipts") return ["trial_receipts"];
  return ["selection"];
}

/**
 * Single source of truth for which schema each marked fenced block must satisfy.
 * A new marker fails the mapping test until it is added here, and every entry
 * must name the check that goes past the envelope (or the registry shape).
 */
const EXAMPLE_CONTRACTS: Record<string, {
  readonly source: string;
  readonly schema: "WorkSubmissionSchema" | "FrameworkRegistryConfigSchema";
  readonly deepCheck: string;
}> = {
  registry: {
    source: CLI_REFERENCE_PATH,
    schema: "FrameworkRegistryConfigSchema",
    deepCheck: "FrameworkRegistryConfigSchema parse (strict shape, unique ids and slugs)",
  },
  "S03-relations": {
    source: SKILL_PATH,
    schema: "WorkSubmissionSchema",
    deepCheck: "submits the S03 and S04 examples through compose submit and advances the run",
  },
  "S03-shared-core": {
    source: SKILL_PATH,
    schema: "WorkSubmissionSchema",
    deepCheck: "submits the S03 and S04 examples through compose submit and advances the run",
  },
  "S04-composition-plan": {
    source: SKILL_PATH,
    schema: "WorkSubmissionSchema",
    deepCheck: "submits the S03 and S04 examples through compose submit and advances the run",
  },
  "S07-workflow-proposals": {
    source: SKILL_PATH,
    schema: "WorkSubmissionSchema",
    deepCheck: "compiles the S07 proposal and enforces candidate-set rules",
  },
  "S08-trial-plans": {
    source: SKILL_PATH,
    schema: "WorkSubmissionSchema",
    deepCheck: "freezes the S08 trial plan and validates receipt schemas",
  },
  "S08-trial-receipts": {
    source: SKILL_PATH,
    schema: "WorkSubmissionSchema",
    deepCheck: "freezes the S08 trial plan and validates receipt schemas",
  },
  "S09-selection-default": {
    source: SKILL_PATH,
    schema: "WorkSubmissionSchema",
    deepCheck: "validates both S09 selection shapes",
  },
  "S09-selection-hitl": {
    source: SKILL_PATH,
    schema: "WorkSubmissionSchema",
    deepCheck: "validates both S09 selection shapes",
  },
};

/**
 * Extracts every marked block from `path` and validates it against the schema
 * named in EXAMPLE_CONTRACTS. This is the same path the negative fixture takes.
 */
async function checkDocumentedExamples(path: string): Promise<string[]> {
  const blocks = await extractMarkedBlocks(path);
  for (const [name, raw] of blocks) {
    const contract = EXAMPLE_CONTRACTS[name];
    if (!contract) throw new Error(`marked example '${name}' in ${path} has no schema contract`);
    if (!contract.deepCheck.trim()) {
      throw new Error(`marked example '${name}' names no deep check; envelope-only examples are not accepted`);
    }
    const value: unknown = JSON.parse(substitutePlaceholders(raw));
    if (contract.schema === "FrameworkRegistryConfigSchema") {
      FrameworkRegistryConfigSchema.parse(value);
      continue;
    }
    if (!EXAMPLE_NAMES.includes(name as ExampleName)) {
      throw new Error(`marked example '${name}' claims WorkSubmissionSchema but is not a known submission example`);
    }
    const submission = WorkSubmissionSchema.parse(value);
    const contractName = name as ExampleName;
    if (!submission.request_id || !submission.run_id || !submission.run_revision || !submission.submitter_id) {
      throw new Error(`marked example '${name}' is missing request_id, run_id, run_revision, or submitter_id`);
    }
    if (submission.kind !== expectedKind(contractName)) {
      throw new Error(`marked example '${name}' has kind '${submission.kind}', expected '${expectedKind(contractName)}'`);
    }
    const actualKeys = Object.keys(submission.verdicts).sort().join(",");
    const expectedKeys = expectedVerdictKeys(contractName).sort().join(",");
    if (actualKeys !== expectedKeys) {
      throw new Error(`marked example '${name}' has verdict keys [${actualKeys}], expected [${expectedKeys}]`);
    }
    if (submission.evidence_refs.length === 0) {
      throw new Error(`marked example '${name}' has no evidence_refs`);
    }
    if ("stage" in submission || "payload" in submission) {
      throw new Error(`marked example '${name}' uses the removed { stage, payload } envelope`);
    }
  }
  return [...blocks.keys()];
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
    const names = await checkDocumentedExamples(SKILL_PATH);
    expect(names.sort()).toEqual([...EXAMPLE_NAMES].sort());
  });

  it("maps every marked example to one schema and one deep check", async () => {
    const found = new Map<string, string>();
    for (const source of [SKILL_PATH, CLI_REFERENCE_PATH]) {
      for (const [name] of await extractMarkedBlocks(source)) {
        expect(found.has(name), `duplicate metis-example marker '${name}'`).toBe(false);
        found.set(name, source);
      }
    }
    expect([...found.keys()].sort()).toEqual(Object.keys(EXAMPLE_CONTRACTS).sort());
    for (const [name, contract] of Object.entries(EXAMPLE_CONTRACTS)) {
      expect(found.get(name), `'${name}' must be marked in ${contract.source}`).toBe(contract.source);
      expect(contract.deepCheck.trim(), `'${name}' must name a check past the envelope`).not.toBe("");
    }
  });

  it("validates the marked registry example in the Metis CLI reference", async () => {
    expect(await checkDocumentedExamples(CLI_REFERENCE_PATH)).toEqual(["registry"]);
  });

  it("rejects a marked { stage, payload } fixture through the same check", async () => {
    expect(WorkSubmissionSchema.safeParse({ stage: "S03", payload: {} }).success).toBe(false);

    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-metis-legacy-example-"));
    try {
      const fixture = join(tempDir, "legacy-example.md");
      await writeFile(
        fixture,
        "<!-- metis-example: S03-relations -->\n```json\n{\n  \"stage\": \"S03\",\n  \"payload\": {}\n}\n```\n",
        "utf8",
      );
      await expect(checkDocumentedExamples(fixture)).rejects.toThrow();
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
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
      // This fixture accepts every relation as independent, so no atom is quarantined.
      plan.verdicts.conflict_resolutions = {};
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
