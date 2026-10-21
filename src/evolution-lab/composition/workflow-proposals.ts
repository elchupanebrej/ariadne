import { computeCanonicalDigest } from "./canonical-serialization.js";
import { evaluatePredicate, validatePredicateAST } from "./composition-plan.js";
import type {
  AnalysisArtifactStore,
  CompiledBundle,
  Digest,
  ObjectRef,
  PredicateNode,
  RunStatus,
  WorkRequest,
  WorkSubmission,
} from "./types.js";
import type { ContextFallback, ContextPointerType } from "../substrate/manifest-schema.js";

export type TransitionCondition =
  | "ON_SUCCESS"
  | "ON_FALSIFICATION"
  | "ON_INVARIANT_BREACH"
  | "ON_CHECKPOINT_RECOVERY";

export type PracticeDisposition =
  | "retained"
  | "shared"
  | "combined"
  | "conditional"
  | "replaced"
  | "excluded";

export interface SourcePracticeAccounting {
  source_practice_id: string;
  source_framework: string;
  disposition: PracticeDisposition;
  rationale: string;
  source_contribution_refs: string[];
}

export interface WorkflowPhaseDefinition {
  phase_id: string;
  name: string;
  description: string;
  active_bundle_ref: string;
  evidentiary_rung: number;
  input_pointers: string[];
  output_pointers: string[];
  context_fallbacks?: Partial<Record<ContextPointerType, ContextFallback>>;
  definition_refs?: string[];
  claim_refs?: string[];
  mode_bindings?: Array<{
    mode_id: string;
    guard_predicate?: PredicateNode;
  }>;
  gate?: {
    kind: "review" | "validation";
    mandatory: boolean;
  };
  timeout_ms?: number;
}

export interface WorkflowTransitionRule {
  from_phase: string;
  target_phase: string;
  condition: TransitionCondition;
  guard_predicate?: PredicateNode;
  required_output_pointers: string[];
}

export interface WorkflowBypassRule {
  from_phase: string;
  target_phase: string;
  condition: TransitionCondition;
  guard_predicate: PredicateNode; // Guard predicate is mandatory for bypasses!
  required_output_pointers: string[];
  bypassed_phase_ids: string[];
}

export interface WorkflowRecoveryRule {
  recovery_id: string;
  from_phase: string;
  target_phase: string;
  max_iterations: number; // Must be positive finite integer
  progress_condition: string;
  checkpoint_required: boolean;
}

export interface WorkflowEditPlan {
  added_phases: string[];
  split_phases: Array<{ original: string; into: string[] }>;
  combined_phases: Array<{ originals: string[]; into: string }>;
  removed_phases: string[];
  reordered_phases: string[];
}

export interface WorkflowProposalInput {
  candidate_id: string;
  name: string;
  description: string;
  entry_phase_id: string;
  terminal_phase_ids: string[];
  phases: WorkflowPhaseDefinition[];
  transitions: WorkflowTransitionRule[];
  bypasses: WorkflowBypassRule[];
  recovery_loops: WorkflowRecoveryRule[];
  practice_accounting: Record<string, SourcePracticeAccounting>;
  edit_plan: WorkflowEditPlan;
  no_alternative_rationale?: string;
}

export interface WorkflowProposal {
  schema_version: "2.0.0";
  candidate_id: string;
  candidate_digest: string;
  name: string;
  description: string;
  entry_phase_id: string;
  terminal_phase_ids: string[];
  phases: WorkflowPhaseDefinition[];
  transitions: WorkflowTransitionRule[];
  bypasses: WorkflowBypassRule[];
  recovery_loops: WorkflowRecoveryRule[];
  practice_accounting: Record<string, SourcePracticeAccounting>;
  edit_plan: WorkflowEditPlan;
  no_alternative_rationale?: string;
  created_at: string;
}

export interface CompiledWorkflowCandidateArtifact {
  schema_version: "2.0.0";
  artifact_ref: ObjectRef;
  candidate_id: string;
  candidate_digest: string;
  proposal: WorkflowProposal;
  total_phases: number;
  terminal_states: string[];
  required_capabilities: string[];
  accounted_practices_count: number;
  compiled_at: string;
}

export interface WorkflowValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  reachability: {
    reachable_from_entry: string[];
    terminals_reachable: string[];
    unreachable_phases: string[];
  };
  context_chainability: {
    valid: boolean;
    broken_transitions: string[];
  };
}

export function compileWorkflowProposal(input: WorkflowProposalInput): WorkflowProposal {
  const canonicalPayload = {
    schema_version: "2.0.0",
    candidate_id: input.candidate_id,
    name: input.name,
    description: input.description,
    entry_phase_id: input.entry_phase_id,
    terminal_phase_ids: [...input.terminal_phase_ids].sort(),
    phases: [...input.phases].sort((a, b) => a.phase_id.localeCompare(b.phase_id)),
    transitions: [...input.transitions].sort((a, b) =>
      `${a.from_phase}->${a.target_phase}`.localeCompare(`${b.from_phase}->${b.target_phase}`),
    ),
    bypasses: [...input.bypasses].sort((a, b) =>
      `${a.from_phase}->${a.target_phase}`.localeCompare(`${b.from_phase}->${b.target_phase}`),
    ),
    recovery_loops: [...input.recovery_loops].sort((a, b) => a.recovery_id.localeCompare(b.recovery_id)),
    practice_accounting: input.practice_accounting,
    edit_plan: input.edit_plan,
    no_alternative_rationale: input.no_alternative_rationale,
  };

  const candidate_digest = computeCanonicalDigest(canonicalPayload, "ariadne.workflow.proposal");

  return {
    ...canonicalPayload,
    schema_version: "2.0.0",
    candidate_digest,
    created_at: new Date().toISOString(),
  };
}

export function validateWorkflowProposal(
  proposal: WorkflowProposal,
  acceptedBundles?: Record<string, CompiledBundle>,
  quarantinedPractices: string[] = [],
): WorkflowValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const phaseMap = new Map<string, WorkflowPhaseDefinition>();
  for (const p of proposal.phases) {
    if (phaseMap.has(p.phase_id)) {
      errors.push(`DUPLICATE_PHASE: Duplicate phase id '${p.phase_id}'`);
    }
    phaseMap.set(p.phase_id, p);

    // Validate active bundle ref
    if (acceptedBundles && !acceptedBundles[p.active_bundle_ref]) {
      errors.push(
        `UNKNOWN_BUNDLE_REF: Phase '${p.phase_id}' references unaccepted bundle '${p.active_bundle_ref}'`,
      );
    }

    if (acceptedBundles) {
      const bundle = acceptedBundles[p.active_bundle_ref];
      if (bundle) {
        for (const definitionRef of p.definition_refs ?? []) {
          if (!(definitionRef in bundle.canonical_bodies)) {
            errors.push(`UNKNOWN_DEFINITION_REF: Phase '${p.phase_id}' references missing bundle definition '${definitionRef}'`);
          }
        }
        for (const binding of p.mode_bindings ?? []) {
          if (!(binding.mode_id in bundle.rendered_modes)) {
            errors.push(`UNKNOWN_MODE_REF: Phase '${p.phase_id}' references missing bundle mode '${binding.mode_id}'`);
          }
          if (binding.guard_predicate) {
            try {
              validatePredicateAST(binding.guard_predicate);
            } catch (err: unknown) {
              const msg = err instanceof Error ? err.message : String(err);
              errors.push(`INVALID_MODE_PREDICATE: Phase '${p.phase_id}' mode '${binding.mode_id}': ${msg}`);
            }
          }
        }
      }
    }

    // Quarantined practice check
    if (quarantinedPractices.includes(p.phase_id) || quarantinedPractices.includes(p.active_bundle_ref)) {
      errors.push(
        `QUARANTINED_PRACTICE: Quarantined practice '${p.phase_id}' cannot enter canonical workflow path`,
      );
    }
  }

  // Check entry phase exists
  if (!phaseMap.has(proposal.entry_phase_id)) {
    errors.push(`INVALID_ENTRY: Entry phase '${proposal.entry_phase_id}' not found in phases`);
  }

  // Check terminal phases exist
  if (proposal.terminal_phase_ids.length === 0) {
    errors.push(`NO_TERMINAL_PHASES: Workflow must declare at least one terminal phase`);
  }
  for (const term of proposal.terminal_phase_ids) {
    if (!phaseMap.has(term)) {
      errors.push(`INVALID_TERMINAL: Terminal phase '${term}' not found in phases`);
    }
  }

  // Build forward graph
  const forwardAdj = new Map<string, string[]>();
  const reverseAdj = new Map<string, string[]>();
  for (const p of proposal.phases) {
    forwardAdj.set(p.phase_id, []);
    reverseAdj.set(p.phase_id, []);
  }

  for (const t of proposal.transitions) {
    if (!phaseMap.has(t.from_phase)) {
      errors.push(`INVALID_TRANSITION: Source phase '${t.from_phase}' not found`);
    }
    if (!phaseMap.has(t.target_phase)) {
      errors.push(`INVALID_TRANSITION: Target phase '${t.target_phase}' not found`);
    }
    if (phaseMap.has(t.from_phase) && phaseMap.has(t.target_phase)) {
      forwardAdj.get(t.from_phase)?.push(t.target_phase);
      reverseAdj.get(t.target_phase)?.push(t.from_phase);
    }
    if (t.guard_predicate) {
      try {
        validatePredicateAST(t.guard_predicate);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`INVALID_TRANSITION_PREDICATE: ${msg}`);
      }
    }
  }

  // Validate bypasses
  for (const b of proposal.bypasses) {
    if (!phaseMap.has(b.from_phase) || !phaseMap.has(b.target_phase)) {
      errors.push(`INVALID_BYPASS: Bypass endpoints not found (${b.from_phase} -> ${b.target_phase})`);
      continue;
    }
    if (!b.guard_predicate) {
      errors.push(
        `UNGUARDED_BYPASS: Bypass from '${b.from_phase}' to '${b.target_phase}' must have an explicit guard predicate`,
      );
      continue;
    }
    try {
      validatePredicateAST(b.guard_predicate);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`INVALID_BYPASS_PREDICATE: ${msg}`);
    }
  }

  // Validate recovery loops (bounded iterations)
  const recoveryEdges = new Set<string>();
  for (const rec of proposal.recovery_loops) {
    if (!phaseMap.has(rec.from_phase) || !phaseMap.has(rec.target_phase)) {
      errors.push(`INVALID_RECOVERY: Recovery loop endpoints not found (${rec.from_phase} -> ${rec.target_phase})`);
      continue;
    }
    if (!Number.isInteger(rec.max_iterations) || rec.max_iterations <= 0) {
      errors.push(
        `UNBOUNDED_RECOVERY: Recovery loop '${rec.recovery_id}' must specify max_iterations > 0 (got ${rec.max_iterations})`,
      );
    }
    if (!rec.progress_condition || rec.progress_condition.trim() === "") {
      errors.push(`MISSING_PROGRESS_CONDITION: Recovery loop '${rec.recovery_id}' must specify a progress condition`);
    }
    recoveryEdges.add(`${rec.from_phase}->${rec.target_phase}`);
  }

  // Reachability analysis from entry
  const visitedFromEntry = new Set<string>();
  const queue: string[] = [proposal.entry_phase_id];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (visitedFromEntry.has(curr)) continue;
    visitedFromEntry.add(curr);
    for (const next of forwardAdj.get(curr) || []) {
      if (!visitedFromEntry.has(next)) {
        queue.push(next);
      }
    }
  }

  const unreachablePhases: string[] = [];
  for (const p of proposal.phases) {
    if (!visitedFromEntry.has(p.phase_id)) {
      unreachablePhases.push(p.phase_id);
      errors.push(`UNREACHABLE_PHASE: Phase '${p.phase_id}' cannot be reached from entry phase`);
    }
  }

  // Reverse reachability: every phase must reach at least one terminal
  const terminalSet = new Set(proposal.terminal_phase_ids);
  const reachesTerminal = new Set<string>();
  const revQueue: string[] = [...proposal.terminal_phase_ids];
  while (revQueue.length > 0) {
    const curr = revQueue.shift()!;
    if (reachesTerminal.has(curr)) continue;
    reachesTerminal.add(curr);
    for (const prev of reverseAdj.get(curr) || []) {
      if (!reachesTerminal.has(prev)) {
        revQueue.push(prev);
      }
    }
  }

  for (const p of proposal.phases) {
    if (!reachesTerminal.has(p.phase_id)) {
      errors.push(`DEAD_END_PHASE: Phase '${p.phase_id}' cannot reach any terminal phase`);
    }
  }

  // Context pointer chainability
  // Track context pointers available at each node
  const availablePointers = new Map<string, Set<string>>();
  for (const p of proposal.phases) {
    availablePointers.set(p.phase_id, new Set<string>());
  }

  // Entry phase receives initial task context
  availablePointers.get(proposal.entry_phase_id)?.add("TASK_PROMPT");
  const brokenTransitions: string[] = [];

  // Forward pass to check required pointers
  for (const t of proposal.transitions) {
    const fromPointers = availablePointers.get(t.from_phase) || new Set();
    const targetPointers = availablePointers.get(t.target_phase) || new Set();

    // Check if required output pointers were produced
    const fromPhaseDef = phaseMap.get(t.from_phase);
    const producedByFrom = new Set([...fromPointers, ...(fromPhaseDef?.output_pointers || [])]);

    for (const req of t.required_output_pointers) {
      if (!producedByFrom.has(req)) {
        brokenTransitions.push(`${t.from_phase}->${t.target_phase} missing pointer '${req}'`);
        errors.push(
          `CONTEXT_CHAIN_VIOLATION: Transition ${t.from_phase}->${t.target_phase} requires pointer '${req}' which was not produced`,
        );
      }
    }

    // Propagate pointers forward
    for (const p of producedByFrom) {
      targetPointers.add(p);
    }
  }

  // Practice accounting check: every practice in practice_accounting must have a valid disposition
  const accountingEntries = Object.entries(proposal.practice_accounting);
  if (accountingEntries.length === 0) {
    errors.push(`MISSING_PRACTICE_ACCOUNTING: Workflow proposal must account for source practices`);
  } else {
    for (const [key, item] of accountingEntries) {
      if (!item.disposition || !["retained", "shared", "combined", "conditional", "replaced", "excluded"].includes(item.disposition)) {
        errors.push(`INVALID_PRACTICE_DISPOSITION: Invalid disposition '${item.disposition}' for practice '${key}'`);
      }
      if (!item.rationale || item.rationale.trim() === "") {
        errors.push(`MISSING_PRACTICE_RATIONALE: Practice '${key}' lacks justification rationale`);
      }
      if (!item.source_contribution_refs || item.source_contribution_refs.length === 0) {
        errors.push(`MISSING_SOURCE_CONTRIBUTION: Practice '${key}' lacks source contribution references`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    reachability: {
      reachable_from_entry: [...visitedFromEntry],
      terminals_reachable: [...reachesTerminal],
      unreachable_phases: unreachablePhases,
    },
    context_chainability: {
      valid: brokenTransitions.length === 0,
      broken_transitions: brokenTransitions,
    },
  };
}

export function evaluateBypassCondition(
  bypass: WorkflowBypassRule,
  context: Record<string, unknown>,
): { can_bypass: boolean; evaluation: boolean | "unknown"; reason?: string } {
  try {
    validatePredicateAST(bypass.guard_predicate);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { can_bypass: false, evaluation: "unknown", reason: `INVALID_PREDICATE_AST: ${msg}` };
  }
  const result = evaluatePredicate(bypass.guard_predicate, context);
  if (result === true) {
    return { can_bypass: true, evaluation: true };
  }
  if (result === "unknown") {
    return {
      can_bypass: false,
      evaluation: "unknown",
      reason: "UNKNOWN_BYPASS_PREDICATE: Guard predicate evaluated to unknown; unknown predicates cannot create a bypass",
    };
  }
  return { can_bypass: false, evaluation: false, reason: "Bypass condition evaluated to false" };
}

export function compileWorkflowCandidateArtifact(
  proposal: WorkflowProposal,
): CompiledWorkflowCandidateArtifact {
  const artifact_ref: ObjectRef = {
    kind: "WorkflowCandidate",
    id: proposal.candidate_id,
    revision: proposal.candidate_digest,
  };

  const capabilities = new Set<string>();
  for (const p of proposal.phases) {
    capabilities.add(p.active_bundle_ref);
  }

  return {
    schema_version: "2.0.0",
    artifact_ref,
    candidate_id: proposal.candidate_id,
    candidate_digest: proposal.candidate_digest,
    proposal,
    total_phases: proposal.phases.length,
    terminal_states: proposal.terminal_phase_ids,
    required_capabilities: [...capabilities].sort(),
    accounted_practices_count: Object.keys(proposal.practice_accounting).length,
    compiled_at: new Date().toISOString(),
  };
}

export function prepareWorkflowProposalRequest(
  runStatus: RunStatus,
  acceptedCapabilities: string[],
): WorkRequest {
  const requestId = computeCanonicalDigest({
    run_id: runStatus.run_id,
    stage: "S07",
    kind: "workflow-proposals",
    capabilities: [...acceptedCapabilities].sort(),
  }, "ariadne.workflow.request");

  return {
    request_id: requestId,
    run_id: runStatus.run_id,
    run_revision: runStatus.run_revision,
    stage: "S07",
    kind: "workflow-proposals",
    scope: [...acceptedCapabilities].sort(),
    pending_keys: ["workflow-candidate-a", "workflow-candidate-b"],
    expected_schema: "WorkflowProposalInput",
    hard_constraints: [
      "two_materially_different_candidates_or_no_alternative_rationale",
      "complete_practice_accounting",
      "bounded_recovery_loops",
      "typed_guards_and_bypasses",
    ],
    created_at: new Date().toISOString(),
  };
}

export function validateCandidateSetOptions(
  candidates: WorkflowProposal[],
  noAlternativeRationale?: string,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (candidates.length < 2) {
    if (!noAlternativeRationale || noAlternativeRationale.trim() === "") {
      errors.push(
        "LACK_OF_ALTERNATIVES: Workflow proposal stage requires at least two materially different candidates where a real composition choice exists, or an explicit reviewed no-alternative rationale",
      );
    }
  } else {
    // Check if candidates are materially different (not identical digests or identical phase sets)
    const digests = new Set(candidates.map((c) => c.candidate_digest));
    if (digests.size !== candidates.length) {
      errors.push("DUPLICATE_CANDIDATE: Submitted candidates must be materially different");
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
