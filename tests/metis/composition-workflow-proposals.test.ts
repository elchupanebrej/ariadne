import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FileAnalysisArtifactStore } from "../../src/metis/composition/store.js";
import {
  getCompositionStatus,
  prepareStage,
  submitStage,
} from "../../src/metis/composition/coordinator.js";
import type {
  AcceptedComposition,
  AcceptedSharedCore,
  BundleArtifactSet,
  CompiledBundle,
  SourceIRSet,
  SourceRealizationArtifactSet,
  RunStatus,
  WorkSubmission,
} from "../../src/metis/composition/types.js";
import {
  compileWorkflowProposal,
  evaluateBypassCondition,
  validateCandidateSetOptions,
  validateWorkflowProposal,
  type SourcePracticeAccounting,
  type WorkflowBypassRule,
  type WorkflowPhaseDefinition,
  type WorkflowProposal,
  type WorkflowProposalInput,
  type WorkflowProposalValidationContext,
  type WorkflowRecoveryRule,
  type WorkflowTransitionRule,
} from "../../src/metis/composition/workflow-proposals.js";

const ALPHA_ATOM = "atom:alpha:core";
const ALPHA_OBLIGATION = "ob:alpha:req";
const BETA_ATOM = "atom:beta:core";
const BETA_OBLIGATION = "ob:beta:req";
const PRACTICES = [ALPHA_ATOM, ALPHA_OBLIGATION, BETA_ATOM, BETA_OBLIGATION] as const;

const BUNDLES: Record<string, CompiledBundle> = {
  "bundle:core": {
    bundle_ref: "bundle:core",
    single_responsibility_claim: "Run the accepted engineering core",
    entry_operation: { name: "execute", inputs: {}, outputs: {} },
    canonical_bodies: { "def:core": "Accepted shared body" },
    rendered_modes: {
      "mode:standard": {
        mode_name: "standard",
        predicate: { kind: "constant", value: true },
        typed_parameters: {},
        rendered_body: "Standard mode body",
        is_default: true,
      },
    },
    dependencies: [],
    transitive_dependencies: [],
    localized_assets: [],
    package_dependencies: [],
    usability_policy: {
      policy_version: "1.0.0",
      truncate_allowed: false,
      full_instructions_conserved: true,
    },
    content_hash: "e".repeat(64),
    byte_length: 20,
  },
};

function context(
  overrides: Partial<WorkflowProposalValidationContext> = {},
): WorkflowProposalValidationContext {
  return {
    practice_universe: {
      [ALPHA_ATOM]: { source_frameworks: ["fmk:alpha"] },
      [ALPHA_OBLIGATION]: { source_frameworks: ["fmk:alpha"] },
      [BETA_ATOM]: { source_frameworks: ["fmk:beta"] },
      [BETA_OBLIGATION]: { source_frameworks: ["fmk:beta"] },
    },
    source_frameworks: ["fmk:alpha", "fmk:beta"],
    source_contribution_refs: [...PRACTICES],
    source_contribution_owners: {
      [ALPHA_ATOM]: ["fmk:alpha"],
      [ALPHA_OBLIGATION]: ["fmk:alpha"],
      [BETA_ATOM]: ["fmk:beta"],
      [BETA_OBLIGATION]: ["fmk:beta"],
    },
    quarantined_practices: [],
    ...overrides,
  };
}

function accounting(): Record<string, SourcePracticeAccounting> {
  return {
    [ALPHA_ATOM]: {
      source_practice_id: ALPHA_ATOM,
      source_framework: "fmk:alpha",
      disposition: "retained",
      rationale: "Alpha planning discipline stays in the default route.",
      source_contribution_refs: [ALPHA_ATOM],
    },
    [ALPHA_OBLIGATION]: {
      source_practice_id: ALPHA_OBLIGATION,
      source_framework: "fmk:alpha",
      disposition: "retained",
      rationale: "Alpha planning obligation remains a mandatory contribution.",
      source_contribution_refs: [ALPHA_OBLIGATION],
    },
    [BETA_ATOM]: {
      source_practice_id: BETA_ATOM,
      source_framework: "fmk:beta",
      disposition: "combined",
      rationale: "Beta execution discipline combines with the shared build phase.",
      source_contribution_refs: [BETA_ATOM],
    },
    [BETA_OBLIGATION]: {
      source_practice_id: BETA_OBLIGATION,
      source_framework: "fmk:beta",
      disposition: "combined",
      rationale: "Beta execution obligation combines with the shared build phase.",
      source_contribution_refs: [BETA_OBLIGATION],
    },
  };
}

function phase(
  phase_id: string,
  overrides: Partial<WorkflowPhaseDefinition> = {},
): WorkflowPhaseDefinition {
  return {
    phase_id,
    name: phase_id,
    description: `Perform the ${phase_id} phase`,
    active_bundle_ref: "bundle:core",
    evidentiary_rung: 1,
    input_pointers: [],
    output_pointers: [],
    mode_bindings: [{ mode_id: "mode:standard", is_default: true }],
    ...overrides,
  };
}

function basePhases(): WorkflowPhaseDefinition[] {
  return [
    phase("plan", {
      input_pointers: ["TASK_PROMPT"],
      output_pointers: ["PLAN_POINTER"],
      claim_refs: [ALPHA_ATOM, ALPHA_OBLIGATION],
    }),
    phase("build", {
      input_pointers: ["PLAN_POINTER"],
      output_pointers: ["DIFF_RANGE"],
      claim_refs: [BETA_ATOM, BETA_OBLIGATION],
    }),
    phase("review", {
      input_pointers: ["DIFF_RANGE"],
      gate: { kind: "review", mandatory: true },
    }),
  ];
}

function baseTransitions(): WorkflowTransitionRule[] {
  return [
    {
      from_phase: "plan",
      target_phase: "build",
      condition: "ON_SUCCESS",
      required_output_pointers: ["PLAN_POINTER"],
    },
    {
      from_phase: "build",
      target_phase: "review",
      condition: "ON_SUCCESS",
      required_output_pointers: ["DIFF_RANGE"],
    },
  ];
}

function proposalInput(
  candidateId: string,
  overrides: Partial<WorkflowProposalInput> = {},
): WorkflowProposalInput {
  return {
    candidate_id: candidateId,
    name: candidateId,
    description: `Whole workflow candidate ${candidateId}`,
    entry_phase_id: "plan",
    terminal_phase_ids: ["review"],
    phases: basePhases(),
    transitions: baseTransitions(),
    bypasses: [],
    recovery_loops: [],
    practice_accounting: accounting(),
    edit_plan: {
      added_phases: [],
      split_phases: [],
      combined_phases: [],
      removed_phases: [],
      reordered_phases: [],
    },
    ...overrides,
  };
}

function proposal(candidateId = "candidate:one"): WorkflowProposal {
  return compileWorkflowProposal(proposalInput(candidateId));
}

function validAlternative(): WorkflowProposalInput {
  return proposalInput("candidate:two", {
    name: "Candidate two with explicit verification",
    phases: [
      phase("plan", {
        input_pointers: ["TASK_PROMPT"],
        output_pointers: ["PLAN_POINTER"],
        claim_refs: [ALPHA_ATOM, ALPHA_OBLIGATION],
      }),
      phase("build", {
        input_pointers: ["PLAN_POINTER"],
        output_pointers: ["DIFF_RANGE"],
      }),
      phase("verify", {
        input_pointers: ["DIFF_RANGE"],
        output_pointers: ["DIFF_RANGE"],
        claim_refs: [BETA_ATOM, BETA_OBLIGATION],
      }),
      phase("review", {
        input_pointers: ["DIFF_RANGE"],
        gate: { kind: "review", mandatory: true },
      }),
    ],
    transitions: [
      {
        from_phase: "plan",
        target_phase: "build",
        condition: "ON_SUCCESS",
        required_output_pointers: ["PLAN_POINTER"],
      },
      {
        from_phase: "build",
        target_phase: "verify",
        condition: "ON_SUCCESS",
        required_output_pointers: ["DIFF_RANGE"],
      },
      {
        from_phase: "verify",
        target_phase: "review",
        condition: "ON_SUCCESS",
        required_output_pointers: ["DIFF_RANGE"],
      },
    ],
    edit_plan: {
      added_phases: ["verify"],
      split_phases: [],
      combined_phases: [],
      removed_phases: [],
      reordered_phases: [],
    },
  });
}

describe("S07 whole workflow proposals and validation (Ticket 14)", () => {
  it("accepts a complete whole-graph candidate without a preseeded Thread", () => {
    const result = validateWorkflowProposal(proposal(), BUNDLES, [], context());
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
    expect(result.reachability.terminals_reachable).toContain("review");
    expect(result.context_chainability.valid).toBe(true);
  });

  it("supports whole topology changes including added, split, merged, removed and reordered phases", () => {
    const changed = proposalInput("candidate:whole-topology", {
      phases: [
        phase("discover", {
          input_pointers: ["TASK_PROMPT"],
          output_pointers: ["PLAN_POINTER"],
          claim_refs: [ALPHA_ATOM, ALPHA_OBLIGATION],
        }),
        phase("implement", {
          input_pointers: ["PLAN_POINTER"],
          output_pointers: ["DIFF_RANGE"],
          claim_refs: [BETA_ATOM, BETA_OBLIGATION],
        }),
        phase("verify", {
          input_pointers: ["DIFF_RANGE"],
          output_pointers: ["DIFF_RANGE"],
        }),
        phase("review", {
          input_pointers: ["DIFF_RANGE"],
          gate: { kind: "review", mandatory: true },
        }),
      ],
      transitions: [
        {
          from_phase: "discover",
          target_phase: "implement",
          condition: "ON_SUCCESS",
          required_output_pointers: ["PLAN_POINTER"],
        },
        {
          from_phase: "implement",
          target_phase: "verify",
          condition: "ON_SUCCESS",
          required_output_pointers: ["DIFF_RANGE"],
        },
        {
          from_phase: "verify",
          target_phase: "review",
          condition: "ON_SUCCESS",
          required_output_pointers: ["DIFF_RANGE"],
        },
      ],
      entry_phase_id: "discover",
      terminal_phase_ids: ["review"],
      edit_plan: {
        added_phases: ["discover", "verify"],
        split_phases: [{ original: "build", into: ["implement", "verify"] }],
        combined_phases: [{ originals: ["plan", "build"], into: "discover" }],
        removed_phases: ["build"],
        reordered_phases: ["review", "verify"],
      },
    });
    const result = validateWorkflowProposal(compileWorkflowProposal(changed), BUNDLES, [], context());
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
  });

  it("requires every source practice to have a disposition, rationale and linked contribution", () => {
    const missing = proposal();
    delete (missing.practice_accounting as Record<string, SourcePracticeAccounting>)[BETA_OBLIGATION];
    const missingResult = validateWorkflowProposal(missing, BUNDLES, [], context());
    expect(missingResult.errors.join("\n")).toMatch(/UNACCOUNTED_SOURCE_PRACTICE/);

    const shortRationale = proposal();
    shortRationale.practice_accounting[BETA_ATOM].rationale = "because";
    expect(validateWorkflowProposal(shortRationale, BUNDLES, [], context()).errors.join("\n"))
      .toMatch(/MISSING_PRACTICE_RATIONALE/);

    const unlinked = proposal();
    unlinked.practice_accounting[BETA_ATOM].source_contribution_refs = ["contribution:unlinked"];
    expect(validateWorkflowProposal(unlinked, BUNDLES, [], context()).errors.join("\n"))
      .toMatch(/UNKNOWN_SOURCE_CONTRIBUTION|UNAPPLIED_SOURCE_PRACTICE/);
  });

  it("requires two materially different candidates or a reviewed no-alternative rationale", () => {
    const one = proposal("candidate:one");
    expect(validateCandidateSetOptions([one]).errors).toContainEqual(
      expect.stringContaining("LACK_OF_ALTERNATIVES"),
    );
    expect(validateCandidateSetOptions([one], "No genuine composition choice exists after review.").valid).toBe(true);
    expect(validateCandidateSetOptions([one, proposal("candidate:copy")]).errors).toContainEqual(
      expect.stringContaining("NON_MATERIAL_CANDIDATE_SET"),
    );
    const genuine = compileWorkflowProposal(validAlternative());
    expect(validateCandidateSetOptions([one, genuine]).valid).toBe(true);
  });

  it("validates immutable bundle and mode references independently of dependency DAG checks", () => {
    const unknownBundle = proposal();
    unknownBundle.phases[0].active_bundle_ref = "bundle:absent";
    expect(validateWorkflowProposal(unknownBundle, BUNDLES, [], context()).errors.join("\n"))
      .toMatch(/UNKNOWN_BUNDLE_REF/);

    const mismatch = proposal();
    mismatch.phases[0].mode_bindings = [{ mode_id: "mode:standard", is_default: false }];
    expect(validateWorkflowProposal(mismatch, BUNDLES, [], context()).errors.join("\n"))
      .toMatch(/MODE_DEFAULT_MISMATCH|MODE_DEFAULT_REQUIRED/);

    const valid = validateWorkflowProposal(proposal(), BUNDLES, [], context());
    expect(valid.errors).toEqual([]);
  });

  it("rejects unknown predicates as bypasses and requires explicit default branches", () => {
    const unknownGuard = evaluateBypassCondition({
      from_phase: "plan",
      target_phase: "review",
      condition: "ON_SUCCESS",
      guard_predicate: { kind: "equals", field: "requirements_ready", value: true },
      required_output_pointers: [],
      bypassed_phase_ids: ["build"],
    }, {});
    expect(unknownGuard).toMatchObject({ can_bypass: false, evaluation: "unknown" });
    expect(unknownGuard.reason).toContain("UNKNOWN_BYPASS_PREDICATE");

    const guard = proposal();
    guard.transitions[0].guard_predicate = { kind: "equals", field: "strict", value: true };
    expect(validateWorkflowProposal(guard, BUNDLES, [], context()).errors.join("\n"))
      .toMatch(/MISSING_DEFAULT_TRANSITION/);

    const ambiguous = proposal();
    ambiguous.transitions.push({
      from_phase: "plan",
      target_phase: "review",
      condition: "ON_SUCCESS",
      required_output_pointers: [],
    });
    expect(validateWorkflowProposal(ambiguous, BUNDLES, [], context()).errors.join("\n"))
      .toMatch(/AMBIGUOUS_TRANSITIONS/);
  });

  it("rejects branch-local context that an unrelated branch cannot supply", () => {
    const branch = compileWorkflowProposal(proposalInput("candidate:branch", {
      phases: [
        phase("classify", {
          input_pointers: ["TASK_PROMPT"],
          output_pointers: ["TASK_PROMPT"],
          claim_refs: [ALPHA_ATOM, ALPHA_OBLIGATION],
        }),
        phase("plan", {
          input_pointers: ["TASK_PROMPT"],
          output_pointers: ["PLAN_POINTER"],
          claim_refs: [BETA_ATOM],
        }),
        phase("quickfix", {
          input_pointers: ["TASK_PROMPT"],
          output_pointers: ["DIFF_RANGE"],
          claim_refs: [BETA_OBLIGATION],
        }),
        phase("finish", {
          input_pointers: ["DIFF_RANGE"],
        }),
      ],
      transitions: [
        {
          from_phase: "classify",
          target_phase: "plan",
          condition: "ON_SUCCESS",
          guard_predicate: { kind: "equals", field: "route", value: "plan" },
          required_output_pointers: ["TASK_PROMPT"],
        },
        {
          from_phase: "classify",
          target_phase: "quickfix",
          condition: "ON_SUCCESS",
          is_default: true,
          required_output_pointers: ["TASK_PROMPT"],
        },
        {
          from_phase: "plan",
          target_phase: "finish",
          condition: "ON_SUCCESS",
          required_output_pointers: [],
        },
        {
          from_phase: "quickfix",
          target_phase: "finish",
          condition: "ON_SUCCESS",
          required_output_pointers: ["DIFF_RANGE"],
        },
      ],
      terminal_phase_ids: ["finish"],
      entry_phase_id: "classify",
    }));
    const result = validateWorkflowProposal(branch, BUNDLES, [], context());
    expect(result.errors.join("\n")).toContain("BRANCH_CONTEXT_VIOLATION");
    expect(result.errors.join("\n")).toContain("plan->finish");
  });

  it("protects mandatory gates while allowing the exact declared non-applicability bypass", () => {
    const nonApplicable = { kind: "equals", field: "change_is_docs_only", value: true } as const;
    const phases = [
      ...basePhases().slice(0, 2),
      phase("review", {
        input_pointers: ["DIFF_RANGE"],
        gate: { kind: "review", mandatory: true, not_applicable_when: nonApplicable },
      }),
      phase("finish"),
    ];
    const transitions: WorkflowTransitionRule[] = [
      ...baseTransitions(),
      {
        from_phase: "review",
        target_phase: "finish",
        condition: "ON_SUCCESS",
        required_output_pointers: ["DIFF_RANGE"],
      },
    ];
    const rejectedBypass: WorkflowBypassRule = {
      from_phase: "plan",
      target_phase: "finish",
      condition: "ON_SUCCESS",
      guard_predicate: { kind: "constant", value: true },
      required_output_pointers: ["PLAN_POINTER"],
      bypassed_phase_ids: ["build", "review"],
    };
    const rejected = compileWorkflowProposal(proposalInput("candidate:bypass-reject", {
      phases,
      transitions,
      terminal_phase_ids: ["finish"],
      bypasses: [rejectedBypass],
    }));
    expect(validateWorkflowProposal(rejected, BUNDLES, [], context()).errors.join("\n"))
      .toMatch(/MANDATORY_GATE_BYPASS/);

    const acceptedBypass = { ...rejectedBypass, guard_predicate: nonApplicable };
    const accepted = compileWorkflowProposal(proposalInput("candidate:bypass-accept", {
      phases,
      transitions,
      terminal_phase_ids: ["finish"],
      bypasses: [acceptedBypass],
    }));
    expect(validateWorkflowProposal(accepted, BUNDLES, [], context()).errors.join("\n"))
      .not.toMatch(/MANDATORY_GATE_BYPASS/);
  });

  it("requires bounded recovery with a checkpoint and a matching guarded transition", () => {
    const recoveryTransition: WorkflowTransitionRule = {
      from_phase: "build",
      target_phase: "plan",
      condition: "ON_CHECKPOINT_RECOVERY",
      guard_predicate: { kind: "equals", field: "retry_requested", value: true },
      required_output_pointers: [],
    };
    const unboundedRecovery: WorkflowRecoveryRule = {
      recovery_id: "recovery:retry",
      from_phase: "build",
      target_phase: "plan",
      max_iterations: 0,
      progress_condition: "",
      checkpoint_required: false,
    };
    const input = proposalInput("candidate:recovery", {
      transitions: [...baseTransitions(), recoveryTransition],
      recovery_loops: [unboundedRecovery],
    });
    const result = validateWorkflowProposal(compileWorkflowProposal(input), BUNDLES, [], context());
    expect(result.errors.join("\n")).toMatch(/UNBOUNDED_RECOVERY/);
    expect(result.errors.join("\n")).toMatch(/MISSING_PROGRESS_CONDITION/);
    expect(result.errors.join("\n")).toMatch(/RECOVERY_CHECKPOINT_REQUIRED/);
  });

  it("keeps quarantined practices out of the canonical path", () => {
    const result = validateWorkflowProposal(
      proposal(),
      BUNDLES,
      [BETA_ATOM],
      context({ quarantined_practices: [BETA_ATOM] }),
    );
    expect(result.errors.join("\n")).toMatch(/QUARANTINED_PRACTICE/);
  });

  it("reports unreachable phases and dead ends rather than accepting a partial route", () => {
    const input = proposalInput("candidate:dead-end", {
      transitions: [baseTransitions()[0]],
    });
    const result = validateWorkflowProposal(compileWorkflowProposal(input), BUNDLES, [], context());
    expect(result.errors.join("\n")).toMatch(/UNREACHABLE_PHASE/);
    expect(result.errors.join("\n")).toMatch(/DEAD_END_PHASE/);
  });

  it("compiles deterministic candidate identities that change with immutable input roots", () => {
    const input = proposalInput("candidate:deterministic");
    const rootsA = { S01: "a".repeat(64), S05_bundles: "b".repeat(64) };
    const rootsB = { S01: "c".repeat(64), S05_bundles: "b".repeat(64) };
    const first = compileWorkflowProposal(input, { input_roots: rootsA, created_at: "2026-01-01T00:00:00.000Z" });
    const second = compileWorkflowProposal(input, { input_roots: rootsA, created_at: "2026-01-01T00:00:00.000Z" });
    const changed = compileWorkflowProposal(input, { input_roots: rootsB, created_at: "2026-01-01T00:00:00.000Z" });
    expect(first.candidate_digest).toBe(second.candidate_digest);
    expect(changed.candidate_digest).not.toBe(first.candidate_digest);
    expect(changed.candidate_id).toBe(first.candidate_id);
  });
});

interface SyntheticStages {
  input_roots: Record<string, string>;
  status: RunStatus;
}

function sourceRevision(frameworkId: string, slug: string): RunStatus["sources"][number] {
  return {
    framework_id: frameworkId,
    framework_slug: slug,
    commit_sha: "a".repeat(40),
    tree_hash: "b".repeat(40),
    snapshot_digest: "c".repeat(64),
    manifest_digest: "d".repeat(64),
    archive_digest: "e".repeat(64),
    discovery_config_version: "1.0.0",
    repository_locator: `https://example.test/${slug}.git`,
  };
}

function sourceSpan(frameworkId: string, path: string) {
  return {
    source_ref: frameworkId,
    path,
    file_hash: "f".repeat(64),
    byte_range: [0, 10] as [number, number],
  };
}

async function seedSyntheticStages(store: FileAnalysisArtifactStore): Promise<SyntheticStages> {
  const skills: SourceIRSet["skills"] = {
    "skill:alpha:core": {
      skill_id: "skill:alpha:core",
      atoms: [{
        ref: ALPHA_ATOM,
        dimension: "Contracts",
        normative_statement: "Alpha planning contract",
        canonical_body: "Alpha planning body",
        spans: [sourceSpan("fmk:alpha", "skills/alpha/SKILL.md")],
        origin: "source",
      }],
      obligations: [{
        ref: ALPHA_OBLIGATION,
        skill_membership: "skill:alpha:core",
        normative_statement: "Alpha planning obligation",
        spans: [sourceSpan("fmk:alpha", "skills/alpha/SKILL.md")],
      }],
      relationships: [],
    },
    "skill:beta:core": {
      skill_id: "skill:beta:core",
      atoms: [{
        ref: BETA_ATOM,
        dimension: "Operations",
        normative_statement: "Beta execution contract",
        canonical_body: "Beta execution body",
        spans: [sourceSpan("fmk:beta", "skills/beta/SKILL.md")],
        origin: "source",
      }],
      obligations: [{
        ref: BETA_OBLIGATION,
        skill_membership: "skill:beta:core",
        normative_statement: "Beta execution obligation",
        spans: [sourceSpan("fmk:beta", "skills/beta/SKILL.md")],
      }],
      relationships: [],
    },
  };
  const sourceIR: SourceIRSet = {
    skills,
    atoms: Object.fromEntries(Object.values(skills).flatMap((skill) => skill.atoms.map((atom) => [atom.ref, atom]))),
    obligations: Object.fromEntries(Object.values(skills).flatMap((skill) => skill.obligations.map((obligation) => [obligation.ref, obligation]))),
  };
  const acceptedCore: AcceptedSharedCore = {
    core_ref: "core:test",
    atom_set_root: "1".repeat(64),
    scope_digest: "2".repeat(64),
    base_generation: "empty",
    classes: {},
    atom_dispositions: { [ALPHA_ATOM]: "source_only", [BETA_ATOM]: "source_only" },
    quarantined_atoms: [],
    source_only_atoms: [ALPHA_ATOM, BETA_ATOM],
    created_at: "2026-01-01T00:00:00.000Z",
  };
  const acceptedComposition: AcceptedComposition = {
    composition_ref: "composition:test",
    plan_root: "3".repeat(64),
    plan: {
      plan_ref: "plan:test",
      core_ref: "core:test",
      bundle_specs: {},
      modes: {},
      source_realizations: {},
      practice_dispositions: {},
      conflict_resolutions: {},
      capability_contracts: {},
      created_at: "2026-01-01T00:00:00.000Z",
    },
    created_at: "2026-01-01T00:00:00.000Z",
  };
  const bundleSet: BundleArtifactSet = {
    artifact_set_ref: "artifact-set:bundles",
    stage: "S05",
    stage_input_root: "4".repeat(64),
    generator_version: "2.0.0",
    bundles: BUNDLES,
    conflict_judgments: {},
    output_memberships: [],
    dependency_identities: {},
    load_identities: {},
    structural_checks: {},
    created_at: "2026-01-01T00:00:00.000Z",
  };
  const realization = (skillId: string, frameworkId: string, slug: string, bundleRefs: string[]) => ({
    source_skill_id: skillId,
    framework_id: frameworkId,
    framework_slug: slug,
    skill_name: skillId.split(":").at(-1)!,
    facade_relative_path: `skills/${skillId.split(":").at(-1)}/SKILL.md`,
    facade_content: `Facade for ${skillId}`,
    target_profile: "portable" as const,
    bundle_refs: bundleRefs,
    mode_bindings: {},
    delta_refs: [],
    context_mappings: {},
    aliases: [],
    covered_obligations: [],
    content_hash: "5".repeat(64),
    byte_length: 20,
  });
  const realizationSet: SourceRealizationArtifactSet = {
    artifact_set_ref: "artifact-set:realizations",
    stage: "S05",
    stage_input_root: "4".repeat(64),
    bundle_set_root: "",
    generator_version: "2.0.0",
    realizations: {
      "skill:alpha:core": realization("skill:alpha:core", "fmk:alpha", "alpha", ["bundle:core"]),
      "skill:beta:core": realization("skill:beta:core", "fmk:beta", "beta", ["bundle:core"]),
    },
    source_memberships: {
      "fmk:alpha": ["skill:alpha:core"],
      "fmk:beta": ["skill:beta:core"],
    },
    provenance: {},
    output_memberships: [],
    created_at: "2026-01-01T00:00:00.000Z",
  };

  const s00 = await store.putJson({ accepted: "inventory" }, "test.s00");
  const s01 = await store.putJson(sourceIR, "test.s01");
  const s03 = await store.putJson(acceptedCore, "test.s03");
  const s04 = await store.putJson(acceptedComposition, "test.s04");
  const s05Bundles = await store.putJson(bundleSet, "test.s05.bundles");
  realizationSet.bundle_set_root = s05Bundles;
  const s05Realizations = await store.putJson(realizationSet, "test.s05.realizations");
  const s06 = await store.putJson({ plan_digest: "6".repeat(64), cell_results: [] }, "test.s06");

  const status: RunStatus = {
    run_id: "run-workflow-proposals",
    run_revision: "rev-001",
    stage: "S06",
    status: "awaiting_judgment",
    run_complete: false,
    approval_state: "unapproved",
    activation_state: "inactive",
    base_generation: "empty",
    sources: [sourceRevision("fmk:alpha", "alpha"), sourceRevision("fmk:beta", "beta")],
    inventories: {},
    pending_obligations: [],
    stage_roots: {
      S00: s00,
      S01: s01,
      S03: s03,
      S04: s04,
      S05_bundles: s05Bundles,
      S05_realizations: s05Realizations,
      S06: s06,
    },
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
  await store.saveRunStatus(status);
  return {
    input_roots: {
      S00: s00,
      S01: s01,
      S03: s03,
      S04: s04,
      S05_bundles: s05Bundles,
      S05_realizations: s05Realizations,
      S06: s06,
    },
    status,
  };
}

describe("S07 prepare and submit through the coordinator (Ticket 14)", () => {
  it("prepares without an incumbent Thread and submits accepted complete candidates", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-workflow-proposals-"));
    try {
      const store = new FileAnalysisArtifactStore(tempDir);
      const synthetic = await seedSyntheticStages(store);
      const workSet = await prepareStage(synthetic.status, "S07", store);
      expect(workSet.request.kind).toBe("workflow-proposals");
      expect(workSet.request.stage).toBe("S07");
      expect(workSet.evidence_chunks.incumbent_thread).toBeNull();
      expect(workSet.evidence_chunks.source_fidelity).toBeDefined();
      expect(workSet.request.scope).toEqual(expect.arrayContaining([...PRACTICES, "bundle:core"]));

      const afterPrepare = await getCompositionStatus(synthetic.status.run_id, store);
      const submission: WorkSubmission = {
        request_id: workSet.request.request_id,
        run_id: afterPrepare.run_id,
        run_revision: afterPrepare.run_revision,
        kind: "workflow-proposals",
        submitter_id: "agent:test-workflow",
        verdicts: {
          candidates: [proposalInput("candidate:one"), validAlternative()],
        },
        rationale: "Two materially different complete graphs over accepted capabilities",
        evidence_refs: Object.values(synthetic.input_roots),
      };
      const result = await submitStage(afterPrepare, submission, store);
      expect(result.pending_keys).toEqual([]);
      expect(result.resolved_keys).toEqual(expect.arrayContaining(["candidate-set", "candidate:one", "candidate:two"]));

      const finalStatus = await getCompositionStatus(afterPrepare.run_id, store);
      expect(finalStatus.stage_roots.S07).toBeDefined();
      const candidateSet = await store.getJson<{ candidates: unknown[]; structural_validation: string }>(
        finalStatus.stage_roots.S07!,
      );
      expect(candidateSet?.structural_validation).toBe("passed");
      expect(candidateSet?.candidates).toHaveLength(2);
      expect(finalStatus.pending_obligations.map((obligation) => obligation.stage)).toContain("S08");
      expect(finalStatus.run_complete).toBe(false);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("rejects candidates with missing practice accounting, stale inputs and immutable S07 replacement", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-workflow-reject-"));
    try {
      const store = new FileAnalysisArtifactStore(tempDir);
      const synthetic = await seedSyntheticStages(store);
      const workSet = await prepareStage(synthetic.status, "S07", store);
      const afterPrepare = await getCompositionStatus(synthetic.status.run_id, store);
      const submission = (candidates: WorkflowProposalInput[]): WorkSubmission => ({
        request_id: workSet.request.request_id,
        run_id: afterPrepare.run_id,
        run_revision: afterPrepare.run_revision,
        kind: "workflow-proposals",
        submitter_id: "agent:test-workflow",
        verdicts: { candidates },
        rationale: "Workflow submission under test",
        evidence_refs: Object.values(synthetic.input_roots),
      });

      const missingPractice = proposalInput("candidate:missing-practice");
      delete missingPractice.practice_accounting[BETA_OBLIGATION];
      await expect(submitStage(afterPrepare, submission([missingPractice, validAlternative()]), store))
        .rejects.toThrow(/UNACCOUNTED_SOURCE_PRACTICE/);

      const staleInputs = { ...afterPrepare, stage_roots: { ...afterPrepare.stage_roots } };
      const originalComposition = await store.getJson<AcceptedComposition>(afterPrepare.stage_roots.S04!);
      const replacementRoot = await store.putJson({
        ...originalComposition,
        plan: { ...originalComposition!.plan, plan_ref: "plan:replaced" },
      }, "test.s04.replaced");
      staleInputs.stage_roots.S04 = replacementRoot;
      await store.saveRunStatus(staleInputs);
      await expect(submitStage(staleInputs, submission([proposalInput("candidate:one"), validAlternative()]), store))
        .rejects.toThrow(/STALE_INPUT_ROOTS/);
      staleInputs.stage_roots.S04 = afterPrepare.stage_roots.S04!;
      await store.saveRunStatus(staleInputs);

      const accepted = await submitStage(staleInputs, submission([proposalInput("candidate:one"), validAlternative()]), store);
      expect(accepted.resolved_keys).toContain("candidate-set");
      await expect(submitStage(
        await getCompositionStatus(afterPrepare.run_id, store),
        submission([proposalInput("candidate:different"), validAlternative()]),
        store,
      )).rejects.toThrow(/IMMUTABLE_S07_RESULT/);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("rejects an S07 request when accepted fidelity inputs are missing", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-workflow-missing-"));
    try {
      const store = new FileAnalysisArtifactStore(tempDir);
      const synthetic = await seedSyntheticStages(store);
      const status = { ...synthetic.status, stage_roots: { ...synthetic.status.stage_roots } };
      delete status.stage_roots.S06;
      await store.saveRunStatus(status);
      await expect(prepareStage(status, "S07", store)).rejects.toThrow(/missing accepted input root 'S06'/);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
