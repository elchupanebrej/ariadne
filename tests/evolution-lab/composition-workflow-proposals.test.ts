import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  compileWorkflowProposal,
  validateWorkflowProposal,
  evaluateBypassCondition,
  compileWorkflowCandidateArtifact,
  prepareWorkflowProposalRequest,
  validateCandidateSetOptions,
  type WorkflowProposalInput,
  type WorkflowProposal,
} from "../../src/evolution-lab/composition/workflow-proposals.js";
import { runComposeCommand } from "../../src/evolution-lab/cli/compose.js";
import type { CompiledBundle, RunStatus } from "../../src/evolution-lab/composition/types.js";

describe("S07 Propose and Validate Whole Universal Workflows (Ticket 14)", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "ariadne-workflow-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  function createAcceptedBundles(): Record<string, CompiledBundle> {
    const makeBundle = (ref: string): CompiledBundle => ({
      bundle_ref: ref,
      single_responsibility_claim: `Responsibility for ${ref}`,
      entry_operation: { name: "exec", inputs: {}, outputs: {} },
      canonical_bodies: {},
      rendered_modes: {},
      dependencies: [],
      transitive_dependencies: [],
      localized_assets: [],
      package_dependencies: [],
      usability_policy: { policy_version: "1.0.0", truncate_allowed: false, full_instructions_conserved: true },
      content_hash: "0".repeat(64),
      byte_length: 500,
    });

    return {
      "bundle:analysis": makeBundle("bundle:analysis"),
      "bundle:review": makeBundle("bundle:review"),
      "bundle:impl-part-1": makeBundle("bundle:impl-part-1"),
      "bundle:impl-part-2": makeBundle("bundle:impl-part-2"),
      "bundle:verify": makeBundle("bundle:verify"),
    };
  }

  function createSampleProposalInput(): WorkflowProposalInput {
    return {
      candidate_id: "candidate-universal-v1",
      name: "Universal Delivery Workflow v1",
      description: "Whole-graph universal workflow synthesizing Superpowers and Matt Pocock practices",
      entry_phase_id: "phase:analysis-combined",
      terminal_phase_ids: ["phase:terminal-success", "phase:terminal-aborted"],
      phases: [
        {
          phase_id: "phase:analysis-combined",
          name: "Combined Analysis and Requirements",
          description: "Merges problem framing and codebase mapping",
          active_bundle_ref: "bundle:analysis",
          evidentiary_rung: 2,
          input_pointers: ["TASK_PROMPT"],
          output_pointers: ["DIFF_RANGE", "PLAN_POINTER"],
        },
        {
          phase_id: "phase:review-preliminary",
          name: "Preliminary Spec Review (Added Phase)",
          description: "New review phase absent from initial single-source pipelines",
          active_bundle_ref: "bundle:review",
          evidentiary_rung: 3,
          input_pointers: ["PLAN_POINTER"],
          output_pointers: ["APPROVED_SPEC"],
          gate: { kind: "review", mandatory: true },
        },
        {
          phase_id: "phase:impl-part-1",
          name: "Split Implementation Part 1: Core",
          description: "First half of implementation slice",
          active_bundle_ref: "bundle:impl-part-1",
          evidentiary_rung: 3,
          input_pointers: ["APPROVED_SPEC"],
          output_pointers: ["IMPL_CORE"],
        },
        {
          phase_id: "phase:impl-part-2",
          name: "Split Implementation Part 2: Integration",
          description: "Second half of implementation slice",
          active_bundle_ref: "bundle:impl-part-2",
          evidentiary_rung: 3,
          input_pointers: ["IMPL_CORE"],
          output_pointers: ["IMPL_COMPLETE"],
        },
        {
          phase_id: "phase:verify-with-recovery",
          name: "Verification with Bound Recovery",
          description: "Executes test verification with bounded rollback recovery loop",
          active_bundle_ref: "bundle:verify",
          evidentiary_rung: 5,
          input_pointers: ["IMPL_COMPLETE"],
          output_pointers: ["TEST_RECEIPTS"],
          gate: { kind: "validation", mandatory: true },
        },
        {
          phase_id: "phase:terminal-success",
          name: "Terminal: Delivery Approved",
          description: "Final success state reaching active generation readiness",
          active_bundle_ref: "bundle:verify",
          evidentiary_rung: 6,
          input_pointers: ["TEST_RECEIPTS"],
          output_pointers: ["COMPLETION_PROOF"],
        },
        {
          phase_id: "phase:terminal-aborted",
          name: "Terminal: Falsified / Aborted",
          description: "Terminal failure state after recovery exhaustion",
          active_bundle_ref: "bundle:analysis",
          evidentiary_rung: 1,
          input_pointers: ["TASK_PROMPT"],
          output_pointers: ["FAILURE_DIAGNOSTIC"],
        },
      ],
      transitions: [
        {
          from_phase: "phase:analysis-combined",
          target_phase: "phase:review-preliminary",
          condition: "ON_SUCCESS",
          required_output_pointers: ["PLAN_POINTER"],
        },
        {
          from_phase: "phase:review-preliminary",
          target_phase: "phase:impl-part-1",
          condition: "ON_SUCCESS",
          required_output_pointers: ["APPROVED_SPEC"],
        },
        {
          from_phase: "phase:review-preliminary",
          target_phase: "phase:terminal-aborted",
          condition: "ON_FALSIFICATION",
          required_output_pointers: [],
        },
        {
          from_phase: "phase:impl-part-1",
          target_phase: "phase:impl-part-2",
          condition: "ON_SUCCESS",
          required_output_pointers: ["IMPL_CORE"],
        },
        {
          from_phase: "phase:impl-part-2",
          target_phase: "phase:verify-with-recovery",
          condition: "ON_SUCCESS",
          required_output_pointers: ["IMPL_COMPLETE"],
        },
        {
          from_phase: "phase:verify-with-recovery",
          target_phase: "phase:terminal-success",
          condition: "ON_SUCCESS",
          required_output_pointers: ["TEST_RECEIPTS"],
        },
        {
          from_phase: "phase:verify-with-recovery",
          target_phase: "phase:impl-part-1", // Loop back for recovery
          condition: "ON_CHECKPOINT_RECOVERY",
          required_output_pointers: [],
        },
      ],
      bypasses: [
        {
          from_phase: "phase:analysis-combined",
          target_phase: "phase:impl-part-1",
          condition: "ON_SUCCESS",
          guard_predicate: {
            kind: "equals",
            field: "task_type",
            value: "trivial_patch",
          },
          required_output_pointers: ["PLAN_POINTER"],
          bypassed_phase_ids: ["phase:review-preliminary"],
        },
      ],
      recovery_loops: [
        {
          recovery_id: "rec-test-failure-retry",
          from_phase: "phase:verify-with-recovery",
          target_phase: "phase:impl-part-1",
          max_iterations: 3,
          progress_condition: "mutated_files_strictly_decreasing",
          checkpoint_required: true,
        },
      ],
      practice_accounting: {
        "practice:superpowers:test-first": {
          source_practice_id: "practice:superpowers:test-first",
          source_framework: "superpowers",
          disposition: "retained",
          rationale: "Preserved test-before-edit cadence in implementation and verification phases",
          source_contribution_refs: ["ref:sp:tdd"],
        },
        "practice:superpowers:plan-discipline": {
          source_practice_id: "practice:superpowers:plan-discipline",
          source_framework: "superpowers",
          disposition: "combined",
          rationale: "Combined with Matt Pocock context inference into phase:analysis-combined",
          source_contribution_refs: ["ref:sp:planning"],
        },
        "practice:mattpocock:deep-modules": {
          source_practice_id: "practice:mattpocock:deep-modules",
          source_framework: "mattpocock-skills",
          disposition: "shared",
          rationale: "Used across all compiled bundles as modularity standard",
          source_contribution_refs: ["ref:mp:codebase-design"],
        },
        "practice:legacy:redundant-prompt-echo": {
          source_practice_id: "practice:legacy:redundant-prompt-echo",
          source_framework: "superpowers",
          disposition: "excluded",
          rationale: "Excluded redundant echo to save token overhead",
          source_contribution_refs: ["ref:sp:echo"],
        },
      },
      edit_plan: {
        added_phases: ["phase:review-preliminary"],
        split_phases: [{ original: "phase:monolithic-impl", into: ["phase:impl-part-1", "phase:impl-part-2"] }],
        combined_phases: [{ originals: ["phase:frame", "phase:map"], into: "phase:analysis-combined" }],
        removed_phases: ["phase:legacy-echo"],
        reordered_phases: [],
      },
      no_alternative_rationale: "Candidate represents canonical synthesis",
    };
  }

  it("compiles and validates whole universal workflow graph with practice accounting and topology changes (AC12, AC13)", () => {
    const input = createSampleProposalInput();
    const compiled = compileWorkflowProposal(input);

    expect(compiled.candidate_digest).toMatch(/^[a-f0-9]{64}$/);
    expect(compiled.entry_phase_id).toBe("phase:analysis-combined");
    expect(compiled.phases).toHaveLength(7);

    const acceptedBundles = createAcceptedBundles();
    const validation = validateWorkflowProposal(compiled, acceptedBundles);

    expect(validation.valid).toBe(true);
    expect(validation.errors).toHaveLength(0);
    expect(validation.reachability.reachable_from_entry).toContain("phase:terminal-success");
    expect(validation.reachability.terminals_reachable).toContain("phase:analysis-combined");
    expect(validation.context_chainability.valid).toBe(true);

    // Practice accounting verifies every practice has disposition, rationale and contribution refs
    expect(Object.keys(compiled.practice_accounting)).toHaveLength(4);
    for (const [k, p] of Object.entries(compiled.practice_accounting)) {
      expect(p.disposition).toBeDefined();
      expect(p.rationale.length).toBeGreaterThan(0);
      expect(p.source_contribution_refs.length).toBeGreaterThan(0);
    }
  });

  it("rejects invalid topology: unreachable phases, dead ends, unaccepted bundles, and quarantined practices", () => {
    const input = createSampleProposalInput();
    const acceptedBundles = createAcceptedBundles();

    // 1. Unreachable phase
    const unreachableInput: WorkflowProposalInput = {
      ...input,
      phases: [
        ...input.phases,
        {
          phase_id: "phase:orphan-floating",
          name: "Floating Orphan",
          description: "Not connected to entry",
          active_bundle_ref: "bundle:analysis",
          evidentiary_rung: 1,
          input_pointers: [],
          output_pointers: [],
        },
      ],
    };
    const prop1 = compileWorkflowProposal(unreachableInput);
    const v1 = validateWorkflowProposal(prop1, acceptedBundles);
    expect(v1.valid).toBe(false);
    expect(v1.errors.some((e) => e.includes("UNREACHABLE_PHASE"))).toBe(true);

    // 2. Dead-end phase (cannot reach terminal)
    const deadEndInput: WorkflowProposalInput = {
      ...input,
      phases: [
        ...input.phases,
        {
          phase_id: "phase:dead-end",
          name: "Dead End",
          description: "Has no outgoing transition to any terminal",
          active_bundle_ref: "bundle:analysis",
          evidentiary_rung: 1,
          input_pointers: ["TASK_PROMPT"],
          output_pointers: [],
        },
      ],
      transitions: [
        ...input.transitions,
        {
          from_phase: "phase:analysis-combined",
          target_phase: "phase:dead-end",
          condition: "ON_SUCCESS",
          required_output_pointers: [],
        },
      ],
    };
    const prop2 = compileWorkflowProposal(deadEndInput);
    const v2 = validateWorkflowProposal(prop2, acceptedBundles);
    expect(v2.valid).toBe(false);
    expect(v2.errors.some((e) => e.includes("DEAD_END_PHASE"))).toBe(true);

    // 3. Unaccepted bundle ref
    const foreignBundleInput: WorkflowProposalInput = {
      ...input,
      phases: input.phases.map((p) =>
        p.phase_id === "phase:analysis-combined" ? { ...p, active_bundle_ref: "bundle:unaccepted:foreign" } : p,
      ),
    };
    const prop3 = compileWorkflowProposal(foreignBundleInput);
    const v3 = validateWorkflowProposal(prop3, acceptedBundles);
    expect(v3.valid).toBe(false);
    expect(v3.errors.some((e) => e.includes("UNKNOWN_BUNDLE_REF"))).toBe(true);

    // 4. Quarantined practice attempting to enter canonical workflow
    const v4 = validateWorkflowProposal(compileWorkflowProposal(input), acceptedBundles, ["phase:review-preliminary"]);
    expect(v4.valid).toBe(false);
    expect(v4.errors.some((e) => e.includes("QUARANTINED_PRACTICE"))).toBe(true);
  });

  it("rejects context chain violations, unknown bypass predicates, and unbounded recovery loops", () => {
    const input = createSampleProposalInput();
    const acceptedBundles = createAcceptedBundles();

    // 1. Context pointer chain violation (transition demands pointer that was never produced)
    const brokenContextInput: WorkflowProposalInput = {
      ...input,
      transitions: input.transitions.map((t) =>
        t.from_phase === "phase:review-preliminary" && t.target_phase === "phase:impl-part-1"
          ? { ...t, required_output_pointers: ["UNPRODUCED_MAGIC_POINTER"] }
          : t,
      ),
    };
    const v1 = validateWorkflowProposal(compileWorkflowProposal(brokenContextInput), acceptedBundles);
    expect(v1.valid).toBe(false);
    expect(v1.errors.some((e) => e.includes("CONTEXT_CHAIN_VIOLATION"))).toBe(true);

    // 2. Unknown bypass predicates cannot trigger a bypass during evaluation
    const bypass = input.bypasses[0];
    // Empty context lacks 'task_type' -> evaluates to unknown, blocking bypass
    const evalUnknown = evaluateBypassCondition(bypass, {});
    expect(evalUnknown.can_bypass).toBe(false);
    expect(evalUnknown.evaluation).toBe("unknown");
    expect(evalUnknown.reason).toContain("UNKNOWN_BYPASS_PREDICATE");

    // Context matching predicate allows bypass
    const evalTrue = evaluateBypassCondition(bypass, { task_type: "trivial_patch" });
    expect(evalTrue.can_bypass).toBe(true);
    expect(evalTrue.evaluation).toBe(true);

    // Context with mismatching value denies bypass
    const evalFalse = evaluateBypassCondition(bypass, { task_type: "full_refactor" });
    expect(evalFalse.can_bypass).toBe(false);
    expect(evalFalse.evaluation).toBe(false);

    // Bypass with syntactically invalid predicate AST is rejected statically during validation
    const brokenBypassInput: WorkflowProposalInput = {
      ...input,
      bypasses: [
        {
          from_phase: "phase:analysis-combined",
          target_phase: "phase:impl-part-1",
          condition: "ON_SUCCESS",
          guard_predicate: {
            kind: "invalid_kind" as any,
          },
          required_output_pointers: ["PLAN_POINTER"],
          bypassed_phase_ids: ["phase:review-preliminary"],
        },
      ],
    };
    const v2 = validateWorkflowProposal(compileWorkflowProposal(brokenBypassInput), acceptedBundles);
    expect(v2.valid).toBe(false);
    expect(v2.errors.some((e) => e.includes("INVALID_BYPASS_PREDICATE"))).toBe(true);

    // 3. Unbounded recovery loop (max_iterations <= 0)
    const unboundedLoopInput: WorkflowProposalInput = {
      ...input,
      recovery_loops: [
        {
          recovery_id: "rec-infinite",
          from_phase: "phase:verify-with-recovery",
          target_phase: "phase:impl-part-1",
          max_iterations: 0, // Invalid! Must be > 0
          progress_condition: "mutated_files_strictly_decreasing",
          checkpoint_required: true,
        },
      ],
    };
    const v3 = validateWorkflowProposal(compileWorkflowProposal(unboundedLoopInput), acceptedBundles);
    expect(v3.valid).toBe(false);
    expect(v3.errors.some((e) => e.includes("UNBOUNDED_RECOVERY"))).toBe(true);
  });

  it("enforces requirement for two materially different candidates or explicit no-alternative rationale", () => {
    const inputA = createSampleProposalInput();
    const candidateA = compileWorkflowProposal(inputA);

    // Single candidate without no_alternative_rationale fails
    const singleWithoutRationale = validateCandidateSetOptions([candidateA], "");
    expect(singleWithoutRationale.valid).toBe(false);
    expect(singleWithoutRationale.errors.some((e) => e.includes("LACK_OF_ALTERNATIVES"))).toBe(true);

    // Single candidate WITH explicit reviewed rationale passes
    const singleWithRationale = validateCandidateSetOptions(
      [candidateA],
      "Reviewed no-alternative rationale: exactly one universal combination satisfies hard invariants",
    );
    expect(singleWithRationale.valid).toBe(true);

    // Two materially different candidates pass without requiring rationale
    const inputB: WorkflowProposalInput = {
      ...inputA,
      candidate_id: "candidate-universal-v2-iterative",
      name: "Iterative Spiking Universal Workflow",
      entry_phase_id: "phase:spike-prototype",
      phases: [
        {
          phase_id: "phase:spike-prototype",
          name: "Spike Prototype",
          description: "Rapid feasibility spike",
          active_bundle_ref: "bundle:analysis",
          evidentiary_rung: 2,
          input_pointers: ["TASK_PROMPT"],
          output_pointers: ["DIFF_RANGE", "PLAN_POINTER"],
        },
        ...inputA.phases.filter((p) => p.phase_id !== "phase:analysis-combined"),
      ],
      transitions: inputA.transitions.map((t) =>
        t.from_phase === "phase:analysis-combined" ? { ...t, from_phase: "phase:spike-prototype" } : t,
      ),
      bypasses: [],
    };
    const candidateB = compileWorkflowProposal(inputB);

    const twoCandidates = validateCandidateSetOptions([candidateA, candidateB]);
    expect(twoCandidates.valid).toBe(true);
    expect(twoCandidates.errors).toHaveLength(0);
  });

  it("compiles exact immutable candidate artifact before trial evaluation", () => {
    const input = createSampleProposalInput();
    const proposal = compileWorkflowProposal(input);
    const compiledArtifact = compileWorkflowCandidateArtifact(proposal);

    expect(compiledArtifact.candidate_id).toBe("candidate-universal-v1");
    expect(compiledArtifact.artifact_ref.kind).toBe("WorkflowCandidate");
    expect(compiledArtifact.artifact_ref.revision).toBe(proposal.candidate_digest);
    expect(compiledArtifact.total_phases).toBe(7);
    expect(compiledArtifact.required_capabilities).toEqual([
      "bundle:analysis",
      "bundle:impl-part-1",
      "bundle:impl-part-2",
      "bundle:review",
      "bundle:verify",
    ]);

    // Modifying an input creates a new distinct candidate identity
    const inputModified = { ...input, candidate_id: "candidate-universal-v1-mod", name: "Modified Title" };
    const propModified = compileWorkflowProposal(inputModified);
    const artModified = compileWorkflowCandidateArtifact(propModified);

    expect(artModified.candidate_digest).not.toBe(compiledArtifact.candidate_digest);
    expect(artModified.artifact_ref.revision).not.toBe(compiledArtifact.artifact_ref.revision);
  });

  it("integrates with evolution-lab compose CLI workflow-proposal command", async () => {
    const input = createSampleProposalInput();
    const propPath = join(tempDir, "sample-workflow-proposal.json");
    await writeFile(propPath, JSON.stringify(input, null, 2));

    const res = await runComposeCommand(["workflow-proposal", "--proposal", propPath, "--json"], {
      cwd: tempDir,
    });

    expect(res.exitCode).toBe(0);
    const json = JSON.parse(res.stdout);
    expect(json.status).toBe("success");
    expect(json.data.candidate_artifact.candidate_id).toBe("candidate-universal-v1");
    expect(json.data.candidate_artifact.candidate_digest).toBeDefined();
    expect(json.data.validation.valid).toBe(true);
  });
});
