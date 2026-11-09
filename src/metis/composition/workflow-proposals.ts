import { computeCanonicalDigest } from "./canonical-serialization.js";
import { recordResultDependencies } from "./invalidation.js";
import { evaluatePredicate, validatePredicateAST } from "./composition-plan.js";
import type {
  AcceptedComposition,
  AcceptedSharedCore,
  AnalysisArtifactStore,
  BundleArtifactSet,
  CompiledBundle,
  ObjectRef,
  PredicateNode,
  RunStatus,
  SourceRealizationArtifactSet,
  SourceIRSet,
  SubmitResult,
  WorkRequest,
  WorkRequestSet,
  WorkSubmission,
} from "./types.js";
import {
  CONTEXT_POINTER_TYPES,
  type ContextFallback,
  type ContextPointerType,
} from "../substrate/manifest-schema.js";

function workflowRunError(message: string, code: string): Error & { code: string } {
  return Object.assign(new Error(message), { code });
}

function nextRunRevision(current: string): string {
  const parsed = /^rev-(\d+)$/.exec(current);
  const next = parsed ? Number(parsed[1]) + 1 : 2;
  return `rev-${String(next).padStart(3, "0")}`;
}

async function withCurrentWorkflowRun<T>(
  snapshot: RunStatus,
  store: AnalysisArtifactStore,
  operation: (current: RunStatus) => Promise<T>,
): Promise<T> {
  if (!store.withRunLock) {
    throw workflowRunError("Workflow mutations require the shared run lock", "RUN_LOCK_UNAVAILABLE");
  }
  return store.withRunLock(snapshot.run_id, async () => {
    const current = await store.loadRunStatus(snapshot.run_id);
    if (!current) throw workflowRunError(`Composition run '${snapshot.run_id}' not found`, "RUN_NOT_FOUND");
    if (current.superseded_by) {
      throw workflowRunError(
        `Composition run '${snapshot.run_id}' is superseded by '${current.superseded_by}'`,
        "RUN_SUPERSEDED",
      );
    }
    if (
      snapshot.run_revision !== current.run_revision ||
      snapshot.base_generation !== current.base_generation ||
      snapshot.next_request?.request_id !== current.next_request?.request_id ||
      snapshot.next_request?.run_revision !== current.next_request?.run_revision ||
      computeCanonicalDigest(snapshot.stage_roots) !== computeCanonicalDigest(current.stage_roots)
    ) {
      throw workflowRunError(
        `Run '${snapshot.run_id}' changed from expected revision ${snapshot.run_revision} to ${current.run_revision}`,
        "RUN_CHANGED",
      );
    }
    return operation(current);
  });
}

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
  input_pointers: ContextPointerType[];
  output_pointers: ContextPointerType[];
  context_fallbacks?: Partial<Record<ContextPointerType, ContextFallback>>;
  definition_refs?: string[];
  claim_refs?: string[];
  mode_bindings?: Array<{
    mode_id: string;
    guard_predicate?: PredicateNode;
    is_default?: boolean;
  }>;
  gate?: {
    kind: "review" | "validation";
    mandatory: boolean;
    not_applicable_when?: PredicateNode;
  };
  timeout_ms?: number;
}

export interface WorkflowTransitionRule {
  from_phase: string;
  target_phase: string;
  condition: TransitionCondition;
  guard_predicate?: PredicateNode;
  is_default?: boolean;
  required_output_pointers: ContextPointerType[];
}

export interface WorkflowBypassRule {
  from_phase: string;
  target_phase: string;
  condition: TransitionCondition;
  guard_predicate: PredicateNode; // Guard predicate is mandatory for bypasses!
  required_output_pointers: ContextPointerType[];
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
  input_roots?: Record<string, string>;
  created_at: string;
}

export interface WorkflowProposalIdentityContext {
  input_roots?: Record<string, string>;
  created_at?: string;
}

export interface WorkflowProposalValidationContext {
  practice_universe?: Record<string, { source_frameworks: string[] }>;
  source_frameworks?: string[];
  source_contribution_refs?: string[];
  source_contribution_owners?: Record<string, string[]>;
  quarantined_practices?: string[];
}

/** Recomputes the immutable S07 identity from an accepted proposal payload. */
export function computeWorkflowProposalDigest(proposal: WorkflowProposal): string {
  const canonicalPayload = {
    schema_version: "2.0.0",
    candidate_id: proposal.candidate_id,
    name: proposal.name,
    description: proposal.description,
    entry_phase_id: proposal.entry_phase_id,
    terminal_phase_ids: [...proposal.terminal_phase_ids].sort(),
    phases: [...proposal.phases].sort((a, b) => a.phase_id.localeCompare(b.phase_id)),
    transitions: [...proposal.transitions].sort((a, b) =>
      `${a.from_phase}->${a.target_phase}`.localeCompare(`${b.from_phase}->${b.target_phase}`),
    ),
    bypasses: [...proposal.bypasses].sort((a, b) =>
      `${a.from_phase}->${a.target_phase}`.localeCompare(`${b.from_phase}->${b.target_phase}`),
    ),
    recovery_loops: [...proposal.recovery_loops].sort((a, b) => a.recovery_id.localeCompare(b.recovery_id)),
    practice_accounting: proposal.practice_accounting,
    edit_plan: proposal.edit_plan,
    no_alternative_rationale: proposal.no_alternative_rationale,
    input_roots: proposal.input_roots,
  };
  return computeCanonicalDigest(canonicalPayload, "ariadne.workflow.proposal");
}

export interface WorkflowCandidateSet {
  schema_version: "2.0.0";
  input_roots: Record<string, string>;
  candidates: CompiledWorkflowCandidateArtifact[];
  no_alternative_review?: { reviewer_id: string; rationale: string };
  submitted_by: string;
  submission_ref: string;
  structural_validation: "passed";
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

export function compileWorkflowProposal(
  input: WorkflowProposalInput,
  identityContext: WorkflowProposalIdentityContext = {},
): WorkflowProposal {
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
    input_roots: identityContext.input_roots,
  };

  const candidate_digest = computeCanonicalDigest(canonicalPayload, "ariadne.workflow.proposal");

  return {
    ...canonicalPayload,
    schema_version: "2.0.0",
    candidate_digest,
    input_roots: identityContext.input_roots,
    created_at: identityContext.created_at ?? new Date().toISOString(),
  };
}

function hasPath(adjacency: Map<string, string[]>, from: string, to: string): boolean {
  if (!adjacency.has(from) || !adjacency.has(to)) return false;
  const seen = new Set<string>();
  const queue = [from];
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current === to) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    queue.push(...(adjacency.get(current) ?? []));
  }
  return false;
}

function hasCycle(adjacency: Map<string, string[]>, nodes: string[]): boolean {
  const indegree = new Map(nodes.map((node) => [node, 0]));
  for (const targets of adjacency.values()) {
    for (const target of targets) indegree.set(target, (indegree.get(target) ?? 0) + 1);
  }
  const queue = nodes.filter((node) => indegree.get(node) === 0);
  let visited = 0;
  while (queue.length > 0) {
    const current = queue.shift()!;
    visited += 1;
    for (const target of adjacency.get(current) ?? []) {
      const next = (indegree.get(target) ?? 0) - 1;
      indegree.set(target, next);
      if (next === 0) queue.push(target);
    }
  }
  return visited !== nodes.length;
}

function equalStringSets(left: Set<string>, right: Set<string>): boolean {
  return left.size === right.size && [...left].every((value) => right.has(value));
}

function phaseOutputContext(phase: WorkflowPhaseDefinition): Set<ContextPointerType> {
  return new Set(phase.output_pointers);
}

function validatePredicate(predicate: PredicateNode, prefix: string, errors: string[]): void {
  try {
    validatePredicateAST(predicate);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    errors.push(`${prefix}: ${message}`);
  }
}

export function validateWorkflowProposal(
  proposal: WorkflowProposal,
  acceptedBundles?: Record<string, CompiledBundle>,
  quarantinedPractices: string[] = [],
  context: WorkflowProposalValidationContext = {},
): WorkflowValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const phaseMap = new Map<string, WorkflowPhaseDefinition>();
  const contextPointerSet = new Set<string>(CONTEXT_POINTER_TYPES);
  const fallbackSet = new Set<string>(["INFER_FROM_GIT", "INFER_FROM_WORKSPACE", "PROMPT_USER"]);
  const quarantine = new Set([
    ...quarantinedPractices,
    ...(context.quarantined_practices ?? []),
  ]);

  for (const phase of proposal.phases) {
    if (!phase.phase_id || phase.phase_id.trim() === "") {
      errors.push("INVALID_PHASE_ID: Phase IDs must be non-empty");
    }
    if (phaseMap.has(phase.phase_id)) {
      errors.push(`DUPLICATE_PHASE: Duplicate phase id '${phase.phase_id}'`);
    }
    phaseMap.set(phase.phase_id, phase);

    if (!phase.name.trim() || !phase.description.trim()) {
      errors.push(`INVALID_PHASE_DESCRIPTION: Phase '${phase.phase_id}' requires a name and description`);
    }
    if (!Number.isSafeInteger(phase.evidentiary_rung) || phase.evidentiary_rung < 0) {
      errors.push(`INVALID_PHASE_EVIDENCE_LABEL: Phase '${phase.phase_id}' has an invalid diagnostic rung label`);
    }
    if (phase.timeout_ms !== undefined && (!Number.isSafeInteger(phase.timeout_ms) || phase.timeout_ms <= 0)) {
      errors.push(`INVALID_PHASE_TIMEOUT: Phase '${phase.phase_id}' timeout must be a positive safe integer`);
    }

    for (const [field, values] of [["input", phase.input_pointers], ["output", phase.output_pointers]] as const) {
      if (new Set(values).size !== values.length) {
        errors.push(`DUPLICATE_CONTEXT_POINTER: Phase '${phase.phase_id}' repeats a ${field} pointer`);
      }
      for (const pointer of values) {
        if (!contextPointerSet.has(pointer)) {
          errors.push(`UNTYPED_CONTEXT_POINTER: Phase '${phase.phase_id}' has unknown ${field} pointer '${pointer}'`);
        }
      }
    }
    for (const [pointer, fallback] of Object.entries(phase.context_fallbacks ?? {})) {
      if (!contextPointerSet.has(pointer) || !fallbackSet.has(fallback)) {
        errors.push(`INVALID_CONTEXT_FALLBACK: Phase '${phase.phase_id}' has an invalid fallback for '${pointer}'`);
      }
    }

    if (acceptedBundles) {
      const bundle = acceptedBundles[phase.active_bundle_ref];
      if (!bundle) {
        errors.push(`UNKNOWN_BUNDLE_REF: Phase '${phase.phase_id}' references unaccepted bundle '${phase.active_bundle_ref}'`);
      } else {
        if (bundle.bundle_ref !== phase.active_bundle_ref) {
          errors.push(`IMMUTABLE_BUNDLE_REF_MISMATCH: Phase '${phase.phase_id}' bundle key does not match its immutable bundle reference`);
        }
        for (const definitionRef of phase.definition_refs ?? []) {
          if (!(definitionRef in bundle.canonical_bodies)) {
            errors.push(`UNKNOWN_DEFINITION_REF: Phase '${phase.phase_id}' references missing bundle definition '${definitionRef}'`);
          }
        }
        for (const binding of phase.mode_bindings ?? []) {
          if (!(binding.mode_id in bundle.rendered_modes)) {
            errors.push(`UNKNOWN_MODE_REF: Phase '${phase.phase_id}' references missing bundle mode '${binding.mode_id}'`);
          } else if (Boolean(bundle.rendered_modes[binding.mode_id]?.is_default) !== Boolean(binding.is_default)) {
            errors.push(`MODE_DEFAULT_MISMATCH: Phase '${phase.phase_id}' default binding for mode '${binding.mode_id}' differs from its immutable accepted mode`);
          }
          if (binding.guard_predicate) validatePredicate(binding.guard_predicate, `INVALID_MODE_PREDICATE: Phase '${phase.phase_id}' mode '${binding.mode_id}'`, errors);
        }
        for (const definitionRef of Object.keys(bundle.canonical_bodies)) {
          if (quarantine.has(definitionRef)) {
            errors.push(`QUARANTINED_PRACTICE: Quarantined definition '${definitionRef}' entered bundle '${phase.active_bundle_ref}'`);
          }
        }
      }
    }

    const modeBindings = phase.mode_bindings ?? [];
    if (modeBindings.length > 0) {
      const defaults = modeBindings.filter((binding) => binding.is_default === true);
      if (defaults.length !== 1) {
        errors.push(`MODE_DEFAULT_REQUIRED: Phase '${phase.phase_id}' must declare exactly one default mode binding`);
      }
      for (const binding of modeBindings) {
        if (binding.is_default && binding.guard_predicate) {
          errors.push(`GUARDED_DEFAULT_MODE: Phase '${phase.phase_id}' default mode cannot depend on a guard`);
        }
      }
    }

    if (phase.gate?.not_applicable_when) {
      validatePredicate(phase.gate.not_applicable_when, `INVALID_GATE_PREDICATE: Phase '${phase.phase_id}'`, errors);
    }
    if (phase.gate && typeof phase.gate.mandatory !== "boolean") {
      errors.push(`INVALID_GATE: Phase '${phase.phase_id}' gate must declare mandatory applicability`);
    }

    for (const ref of [...(phase.definition_refs ?? []), ...(phase.claim_refs ?? [])]) {
      if (quarantine.has(ref)) {
        errors.push(`QUARANTINED_PRACTICE: Quarantined source contribution '${ref}' entered phase '${phase.phase_id}'`);
      }
    }
    if (context.source_contribution_refs) {
      for (const ref of phase.claim_refs ?? []) {
        if (!context.source_contribution_refs.includes(ref)) {
          errors.push(`UNKNOWN_SOURCE_CONTRIBUTION: Phase '${phase.phase_id}' cites unknown source contribution '${ref}'`);
        }
      }
    }
    if (quarantine.has(phase.phase_id) || quarantine.has(phase.active_bundle_ref)) {
      errors.push(`QUARANTINED_PRACTICE: Quarantined practice '${phase.phase_id}' cannot enter canonical workflow path`);
    }
  }

  if (!phaseMap.has(proposal.entry_phase_id)) {
    errors.push(`INVALID_ENTRY: Entry phase '${proposal.entry_phase_id}' not found in phases`);
  }
  if (proposal.terminal_phase_ids.length === 0) {
    errors.push("NO_TERMINAL_PHASES: Workflow must declare at least one terminal phase");
  }
  if (new Set(proposal.terminal_phase_ids).size !== proposal.terminal_phase_ids.length) {
    errors.push("DUPLICATE_TERMINAL: Workflow terminal phase IDs must be unique");
  }
  for (const terminal of proposal.terminal_phase_ids) {
    if (!phaseMap.has(terminal)) errors.push(`INVALID_TERMINAL: Terminal phase '${terminal}' not found in phases`);
  }

  const ordinaryAdj = new Map<string, string[]>(proposal.phases.map((phase) => [phase.phase_id, []]));
  const reachAdj = new Map<string, string[]>(proposal.phases.map((phase) => [phase.phase_id, []]));
  const reverseAdj = new Map<string, string[]>(proposal.phases.map((phase) => [phase.phase_id, []]));
  const contextEdges: Array<{ from: string; to: string; required: ContextPointerType[]; label: string }> = [];
  const recoveryEdgeKeys = new Set<string>();
  const transitionGroups = new Map<string, WorkflowTransitionRule[]>();

  for (const transition of proposal.transitions) {
    const sourceExists = phaseMap.has(transition.from_phase);
    const targetExists = phaseMap.has(transition.target_phase);
    if (!sourceExists || !targetExists) {
      errors.push(`INVALID_TRANSITION: Transition endpoints not found (${transition.from_phase} -> ${transition.target_phase})`);
      continue;
    }
    const edgeKey = `${transition.from_phase}\u0000${transition.target_phase}`;
    if (transition.condition === "ON_CHECKPOINT_RECOVERY") {
      recoveryEdgeKeys.add(edgeKey);
    } else {
      ordinaryAdj.get(transition.from_phase)!.push(transition.target_phase);
    }
    reachAdj.get(transition.from_phase)!.push(transition.target_phase);
    reverseAdj.get(transition.target_phase)!.push(transition.from_phase);
    contextEdges.push({ from: transition.from_phase, to: transition.target_phase, required: transition.required_output_pointers, label: `${transition.from_phase}->${transition.target_phase}` });

    if (transition.guard_predicate) {
      validatePredicate(transition.guard_predicate, "INVALID_TRANSITION_PREDICATE", errors);
    }
    for (const pointer of transition.required_output_pointers) {
      if (!contextPointerSet.has(pointer)) {
        errors.push(`UNTYPED_CONTEXT_POINTER: Transition '${transition.from_phase}->${transition.target_phase}' requires unknown pointer '${pointer}'`);
      }
    }
    if (transition.is_default && transition.guard_predicate) {
      errors.push(`GUARDED_DEFAULT_TRANSITION: Default transition '${transition.from_phase}->${transition.target_phase}' cannot depend on a guard`);
    }
    if (transition.condition !== "ON_CHECKPOINT_RECOVERY") {
      const groupKey = `${transition.from_phase}\u0000${transition.condition}`;
      const group = transitionGroups.get(groupKey) ?? [];
      group.push(transition);
      transitionGroups.set(groupKey, group);
    }
  }

  for (const [groupKey, group] of transitionGroups) {
    const guarded = group.some((transition) => transition.guard_predicate !== undefined);
    const defaults = group.filter((transition) => transition.is_default === true);
    if (guarded && defaults.length !== 1) {
      errors.push(`MISSING_DEFAULT_TRANSITION: Guarded transition group '${groupKey.replace("\u0000", "/")}' requires exactly one explicit default`);
    }
    if (!guarded && defaults.length > 0) {
      errors.push(`UNUSED_DEFAULT_TRANSITION: Transition group '${groupKey.replace("\u0000", "/")}' has a default without guarded alternatives`);
    }
    if (!guarded && group.length > 1) {
      errors.push(`AMBIGUOUS_TRANSITIONS: Unguarded transition group '${groupKey.replace("\u0000", "/")}' has multiple targets`);
    }
    if (guarded && group.some((transition) => !transition.guard_predicate && !transition.is_default)) {
      errors.push(`UNGUARDED_TRANSITION: Every guarded alternative in '${groupKey.replace("\u0000", "/")}' requires a typed predicate or explicit default`);
    }
    if (defaults.length > 1) {
      errors.push(`MULTIPLE_DEFAULT_TRANSITIONS: Guarded transition group '${groupKey.replace("\u0000", "/")}' has more than one default`);
    }
    const predicateDigests = group.filter((transition) => transition.guard_predicate).map((transition) => computeCanonicalDigest(transition.guard_predicate, "ariadne.workflow.guard"));
    if (new Set(predicateDigests).size !== predicateDigests.length) {
      errors.push(`DUPLICATE_TRANSITION_GUARD: Transition group '${groupKey.replace("\u0000", "/")}' repeats a guard`);
    }
  }

  const bypassEdges: Array<{ from: string; to: string }> = [];
  for (const bypass of proposal.bypasses) {
    if (!phaseMap.has(bypass.from_phase) || !phaseMap.has(bypass.target_phase)) {
      errors.push(`INVALID_BYPASS: Bypass endpoints not found (${bypass.from_phase} -> ${bypass.target_phase})`);
      continue;
    }
    if (!bypass.guard_predicate) {
      errors.push(`UNGUARDED_BYPASS: Bypass from '${bypass.from_phase}' to '${bypass.target_phase}' must have an explicit guard predicate`);
    } else {
      validatePredicate(bypass.guard_predicate, "INVALID_BYPASS_PREDICATE", errors);
    }
    for (const pointer of bypass.required_output_pointers) {
      if (!contextPointerSet.has(pointer)) {
        errors.push(`UNTYPED_CONTEXT_POINTER: Bypass '${bypass.from_phase}->${bypass.target_phase}' requires unknown pointer '${pointer}'`);
      }
    }
    if (bypass.bypassed_phase_ids.length === 0 || new Set(bypass.bypassed_phase_ids).size !== bypass.bypassed_phase_ids.length) {
      errors.push(`INVALID_BYPASS_SCOPE: Bypass '${bypass.from_phase}->${bypass.target_phase}' must name each bypassed phase once`);
    }
    const bypassedPhases = new Set(bypass.bypassed_phase_ids);
    for (const phaseId of bypass.bypassed_phase_ids) {
      const skipped = phaseMap.get(phaseId);
      if (!skipped) {
        errors.push(`INVALID_BYPASS_SCOPE: Bypass references missing phase '${phaseId}'`);
        continue;
      }
      if (!hasPath(ordinaryAdj, bypass.from_phase, phaseId) || !hasPath(ordinaryAdj, phaseId, bypass.target_phase)) {
        errors.push(`INVALID_BYPASS_SCOPE: Phase '${phaseId}' is not on the ordinary route skipped by '${bypass.from_phase}->${bypass.target_phase}'`);
      }
      if (skipped.gate?.mandatory) {
        const allowedPredicate = skipped.gate.not_applicable_when;
        if (!allowedPredicate || !bypass.guard_predicate || computeCanonicalDigest(allowedPredicate, "ariadne.workflow.guard") !== computeCanonicalDigest(bypass.guard_predicate, "ariadne.workflow.guard")) {
          errors.push(`MANDATORY_GATE_BYPASS: Bypass cannot skip mandatory gate '${phaseId}' unless the exact gate non-applicability predicate guards it`);
        }
      }
    }
    for (const terminal of proposal.terminal_phase_ids) {
      if (bypassedPhases.has(terminal)) errors.push(`TERMINAL_BYPASS: Bypass cannot skip terminal phase '${terminal}'`);
    }
    bypassEdges.push({ from: bypass.from_phase, to: bypass.target_phase });
    reachAdj.get(bypass.from_phase)!.push(bypass.target_phase);
    reverseAdj.get(bypass.target_phase)!.push(bypass.from_phase);
    contextEdges.push({ from: bypass.from_phase, to: bypass.target_phase, required: bypass.required_output_pointers, label: `bypass:${bypass.from_phase}->${bypass.target_phase}` });
  }

  const recoveryIds = new Set<string>();
  const recoveryPairKeys = new Set<string>();
  for (const recovery of proposal.recovery_loops) {
    if (!recovery.recovery_id || recoveryIds.has(recovery.recovery_id)) {
      errors.push(`DUPLICATE_RECOVERY_ID: Recovery IDs must be unique and non-empty ('${recovery.recovery_id}')`);
    }
    recoveryIds.add(recovery.recovery_id);
    const edgeKey = `${recovery.from_phase}\u0000${recovery.target_phase}`;
    recoveryPairKeys.add(edgeKey);
    if (!phaseMap.has(recovery.from_phase) || !phaseMap.has(recovery.target_phase)) {
      errors.push(`INVALID_RECOVERY: Recovery loop endpoints not found (${recovery.from_phase} -> ${recovery.target_phase})`);
      continue;
    }
    if (!Number.isSafeInteger(recovery.max_iterations) || recovery.max_iterations <= 0 || recovery.max_iterations > 100) {
      errors.push(`UNBOUNDED_RECOVERY: Recovery loop '${recovery.recovery_id}' must specify a bounded max_iterations from 1 through 100`);
    }
    if (!recovery.progress_condition || recovery.progress_condition.trim() === "") {
      errors.push(`MISSING_PROGRESS_CONDITION: Recovery loop '${recovery.recovery_id}' must specify a progress condition`);
    }
    if (recovery.checkpoint_required !== true) {
      errors.push(`RECOVERY_CHECKPOINT_REQUIRED: Recovery loop '${recovery.recovery_id}' must require a checkpoint`);
    }
    if (!recoveryEdgeKeys.has(edgeKey)) {
      errors.push(`MISSING_RECOVERY_TRANSITION: Recovery loop '${recovery.recovery_id}' must match an ON_CHECKPOINT_RECOVERY transition`);
    }
  }
  for (const transition of proposal.transitions) {
    if (transition.condition === "ON_CHECKPOINT_RECOVERY") {
      const edgeKey = `${transition.from_phase}\u0000${transition.target_phase}`;
      if (!recoveryPairKeys.has(edgeKey)) {
        errors.push(`UNBOUNDED_RECOVERY_TRANSITION: Recovery transition '${transition.from_phase}->${transition.target_phase}' has no bounded recovery rule`);
      }
      if (!transition.guard_predicate) {
        errors.push(`UNGUARDED_RECOVERY: Recovery transition '${transition.from_phase}->${transition.target_phase}' requires a checkpoint guard`);
      }
    }
  }

  for (const bypass of bypassEdges) ordinaryAdj.get(bypass.from)!.push(bypass.to);
  if (hasCycle(ordinaryAdj, [...phaseMap.keys()])) {
    errors.push("UNBOUNDED_WORKFLOW_CYCLE: Every workflow cycle must be an explicitly bounded recovery loop");
  }
  for (const transition of proposal.transitions) {
    if (transition.condition !== "ON_SUCCESS") continue;
    for (const phase of proposal.phases) {
      if (phase.gate?.mandatory && phase.phase_id !== transition.from_phase && phase.phase_id !== transition.target_phase &&
        hasPath(ordinaryAdj, transition.from_phase, phase.phase_id) && hasPath(ordinaryAdj, phase.phase_id, transition.target_phase)) {
        errors.push(`IMPLICIT_GATE_BYPASS: Success transition '${transition.from_phase}->${transition.target_phase}' skips mandatory gate '${phase.phase_id}'; declare a guarded bypass`);
      }
    }
  }

  const visitedFromEntry = new Set<string>();
  const queue = phaseMap.has(proposal.entry_phase_id) ? [proposal.entry_phase_id] : [];
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visitedFromEntry.has(current)) continue;
    visitedFromEntry.add(current);
    queue.push(...(reachAdj.get(current) ?? []));
  }
  const unreachablePhases: string[] = [];
  for (const phase of proposal.phases) {
    if (!visitedFromEntry.has(phase.phase_id)) {
      unreachablePhases.push(phase.phase_id);
      errors.push(`UNREACHABLE_PHASE: Phase '${phase.phase_id}' cannot be reached from entry phase`);
    }
  }

  const terminalSet = new Set(proposal.terminal_phase_ids);
  const reachesTerminal = new Set<string>();
  const reverseQueue = proposal.terminal_phase_ids.filter((terminal) => phaseMap.has(terminal));
  while (reverseQueue.length > 0) {
    const current = reverseQueue.shift()!;
    if (reachesTerminal.has(current)) continue;
    reachesTerminal.add(current);
    reverseQueue.push(...(reverseAdj.get(current) ?? []));
  }
  for (const phase of proposal.phases) {
    if (!reachesTerminal.has(phase.phase_id)) errors.push(`DEAD_END_PHASE: Phase '${phase.phase_id}' cannot reach any terminal phase`);
    if (terminalSet.has(phase.phase_id) && (reachAdj.get(phase.phase_id)?.length ?? 0) > 0) {
      errors.push(`TERMINAL_HAS_OUTGOING_EDGE: Terminal phase '${phase.phase_id}' cannot transition to another phase`);
    }
  }
  for (const terminal of proposal.terminal_phase_ids) {
    if (phaseMap.has(terminal) && !visitedFromEntry.has(terminal)) {
      errors.push(`UNREACHABLE_TERMINAL: Terminal phase '${terminal}' cannot be reached from entry phase`);
    }
  }

  const brokenTransitions: string[] = [];
  const allPointers = new Set<ContextPointerType>(["TASK_PROMPT"]);
  for (const phase of proposal.phases) {
    for (const pointer of [...phase.input_pointers, ...phase.output_pointers]) {
      if (contextPointerSet.has(pointer)) allPointers.add(pointer);
    }
  }
  const mustIncoming = new Map<string, Set<ContextPointerType>>();
  for (const phase of proposal.phases) mustIncoming.set(phase.phase_id, new Set(allPointers));
  if (phaseMap.has(proposal.entry_phase_id)) mustIncoming.set(proposal.entry_phase_id, new Set(["TASK_PROMPT"]));

  const maxIterations = Math.max(1, proposal.phases.length * (allPointers.size + 1));
  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    let changed = false;
    for (const phase of proposal.phases) {
      if (phase.phase_id === proposal.entry_phase_id) continue;
      const predecessors = contextEdges.filter((edge) => edge.to === phase.phase_id && phaseMap.has(edge.from));
      if (predecessors.length === 0) continue;
      const predecessorOutputs = predecessors.map((edge) => {
        const source = phaseMap.get(edge.from)!;
        return new Set<ContextPointerType>([
          ...(mustIncoming.get(edge.from) ?? []),
          ...phaseOutputContext(source),
        ]);
      });
      const intersection = new Set(predecessorOutputs[0]);
      for (const output of predecessorOutputs.slice(1)) {
        for (const pointer of intersection) if (!output.has(pointer)) intersection.delete(pointer);
      }
      const current = mustIncoming.get(phase.phase_id)!;
      if (!equalStringSets(current as Set<string>, intersection as Set<string>)) {
        mustIncoming.set(phase.phase_id, intersection);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const entry = phaseMap.get(proposal.entry_phase_id);
  if (entry) {
    for (const pointer of entry.input_pointers) {
      if (pointer !== "TASK_PROMPT" && !entry.context_fallbacks?.[pointer]) {
        brokenTransitions.push(`${entry.phase_id} entry missing pointer '${pointer}'`);
        errors.push(`CONTEXT_CHAIN_VIOLATION: Entry phase '${entry.phase_id}' requires unavailable pointer '${pointer}' without a typed fallback`);
      }
    }
  }
  for (const edge of contextEdges) {
    const source = phaseMap.get(edge.from);
    const target = phaseMap.get(edge.to);
    if (!source || !target) continue;
    const available = new Set<ContextPointerType>([
      ...(mustIncoming.get(edge.from) ?? []),
      ...phaseOutputContext(source),
    ]);
    for (const required of edge.required) {
      if (!available.has(required)) {
        brokenTransitions.push(`${edge.label} missing pointer '${required}'`);
        errors.push(`CONTEXT_CHAIN_VIOLATION: Transition ${edge.label} requires pointer '${required}' which was not produced`);
      }
    }
    for (const requiredInput of target.input_pointers) {
      if (!available.has(requiredInput) && !target.context_fallbacks?.[requiredInput]) {
        brokenTransitions.push(`${edge.label} cannot provide input '${requiredInput}'`);
        errors.push(`BRANCH_CONTEXT_VIOLATION: Transition ${edge.label} cannot provide '${requiredInput}' to phase '${target.phase_id}' on this branch`);
      }
    }
  }

  const accountingEntries = Object.entries(proposal.practice_accounting);
  if (accountingEntries.length === 0) {
    errors.push("MISSING_PRACTICE_ACCOUNTING: Workflow proposal must account for source practices");
  }
  const knownContributions = new Set(context.source_contribution_refs ?? []);
  const owners = context.source_contribution_owners ?? {};
  const registeredSources = new Set(context.source_frameworks ?? []);
  const expectedPracticeIds = context.practice_universe ? new Set(Object.keys(context.practice_universe)) : undefined;
  const actualPracticeIds = new Set(Object.keys(proposal.practice_accounting));
  if (expectedPracticeIds) {
    for (const expected of expectedPracticeIds) {
      if (!actualPracticeIds.has(expected)) errors.push(`UNACCOUNTED_SOURCE_PRACTICE: Source practice '${expected}' is missing a disposition`);
    }
    for (const actual of actualPracticeIds) {
      if (!expectedPracticeIds.has(actual)) errors.push(`UNKNOWN_SOURCE_PRACTICE: Proposal accounts for unaccepted source practice '${actual}'`);
    }
  }

  const phaseContributionRefs = new Set<string>();
  for (const phase of proposal.phases) {
    for (const ref of [...(phase.definition_refs ?? []), ...(phase.claim_refs ?? [])]) phaseContributionRefs.add(ref);
  }
  const representedSources = new Set<string>();
  for (const [key, item] of accountingEntries) {
    if (item.source_practice_id !== key) {
      errors.push(`PRACTICE_ID_MISMATCH: Accounting key '${key}' does not match source practice ID '${item.source_practice_id}'`);
    }
    if (!item.disposition || !["retained", "shared", "combined", "conditional", "replaced", "excluded"].includes(item.disposition)) {
      errors.push(`INVALID_PRACTICE_DISPOSITION: Invalid disposition '${item.disposition}' for practice '${key}'`);
    }
    if (!item.rationale || item.rationale.trim().length < (context.practice_universe ? 20 : 1)) {
      errors.push(`MISSING_PRACTICE_RATIONALE: Practice '${key}' requires a domain-specific rationale`);
    }
    if (!item.source_contribution_refs || item.source_contribution_refs.length === 0 || new Set(item.source_contribution_refs).size !== item.source_contribution_refs.length) {
      errors.push(`MISSING_SOURCE_CONTRIBUTION: Practice '${key}' requires unique source contribution references`);
    }
    if (registeredSources.size > 0 && !registeredSources.has(item.source_framework)) {
      errors.push(`UNKNOWN_SOURCE_FRAMEWORK: Practice '${key}' references unregistered source '${item.source_framework}'`);
    }
    const expectedOwners = context.practice_universe?.[key]?.source_frameworks ?? [];
    if (context.practice_universe && expectedOwners.length === 0) {
      errors.push(`SOURCE_PRACTICE_NO_OWNER: Accepted source practice '${key}' has no registered source framework owner`);
    } else if (expectedOwners.length > 0 && !expectedOwners.includes(item.source_framework)) {
      errors.push(`PRACTICE_SOURCE_MISMATCH: Practice '${key}' is attributed to '${item.source_framework}', expected one of ${expectedOwners.join(", ")}`);
    }
    for (const ref of item.source_contribution_refs ?? []) {
      if (context.source_contribution_refs && !knownContributions.has(ref)) {
        errors.push(`UNKNOWN_SOURCE_CONTRIBUTION: Practice '${key}' references unknown source contribution '${ref}'`);
      }
      if (quarantine.has(ref) && item.disposition !== "excluded") {
        errors.push(`QUARANTINED_PRACTICE: Quarantined practice '${ref}' must be excluded from the canonical workflow`);
      }
    }
    const contributionOwners = new Set((item.source_contribution_refs ?? []).flatMap((ref) => owners[ref] ?? []));
    if (context.source_contribution_owners && contributionOwners.size > 0 && !contributionOwners.has(item.source_framework)) {
      errors.push(`PRACTICE_SOURCE_MISMATCH: Practice '${key}' source framework does not own any cited contribution`);
    }
    if (item.disposition === "shared" && context.source_contribution_owners && contributionOwners.size < 2) {
      errors.push(`SHARED_PRACTICE_PROVENANCE: Shared practice '${key}' must cite contributions from at least two source frameworks`);
    }
    if (item.disposition !== "excluded") {
      const unlinkedRefs = (item.source_contribution_refs ?? []).filter((ref) => !phaseContributionRefs.has(ref));
      if (unlinkedRefs.length === 0) representedSources.add(item.source_framework);
      else if (context.practice_universe) errors.push(`UNAPPLIED_SOURCE_PRACTICE: Non-excluded practice '${key}' has contribution refs not linked from a workflow phase: ${unlinkedRefs.join(", ")}`);
    } else if (item.source_contribution_refs?.some((ref) => phaseContributionRefs.has(ref))) {
      errors.push(`EXCLUDED_PRACTICE_USED: Excluded practice '${key}' is still referenced by a workflow phase`);
    }
  }
  if (context.source_frameworks && context.practice_universe) {
    for (const framework of context.source_frameworks) {
      const sourcePractices = [...expectedPracticeIds!].filter((id) => (context.practice_universe![id]?.source_frameworks ?? []).includes(framework));
      if (sourcePractices.length === 0) {
        errors.push(`SOURCE_HAS_NO_PRACTICE_SCOPE: No accepted source practice is attributed to '${framework}'`);
      } else if (!representedSources.has(framework)) {
        errors.push(`SOURCE_NOT_REFLECTED: No non-excluded source practice from '${framework}' is represented in the workflow graph`);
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
    compiled_at: proposal.created_at,
  };
}

function materialGraphFingerprint(proposal: WorkflowProposal): string {
  const phaseSignatures = new Map<string, string>();
  for (const phase of proposal.phases) {
    phaseSignatures.set(phase.phase_id, computeCanonicalDigest({
      active_bundle_ref: phase.active_bundle_ref,
      evidentiary_rung: phase.evidentiary_rung,
      input_pointers: [...phase.input_pointers].sort(),
      output_pointers: [...phase.output_pointers].sort(),
      context_fallbacks: phase.context_fallbacks,
      definition_refs: [...(phase.definition_refs ?? [])].sort(),
      claim_refs: [...(phase.claim_refs ?? [])].sort(),
      mode_bindings: phase.mode_bindings,
      gate: phase.gate,
      timeout_ms: phase.timeout_ms,
    }, "ariadne.workflow.phase-material"));
  }
  const phaseRef = (id: string) => phaseSignatures.get(id) ?? `missing:${id}`;

  return computeCanonicalDigest({
    entry: phaseRef(proposal.entry_phase_id),
    terminals: proposal.terminal_phase_ids.map(phaseRef).sort(),
    phases: [...phaseSignatures.values()].sort(),
    transitions: proposal.transitions.map((transition) => ({
      from: phaseRef(transition.from_phase),
      to: phaseRef(transition.target_phase),
      condition: transition.condition,
      guard_predicate: transition.guard_predicate,
      is_default: transition.is_default,
      required_output_pointers: [...transition.required_output_pointers].sort(),
    })).sort((a, b) => computeCanonicalDigest(a).localeCompare(computeCanonicalDigest(b))),
    bypasses: proposal.bypasses.map((bypass) => ({
      from: phaseRef(bypass.from_phase),
      to: phaseRef(bypass.target_phase),
      condition: bypass.condition,
      guard_predicate: bypass.guard_predicate,
      required_output_pointers: [...bypass.required_output_pointers].sort(),
      bypassed_phases: bypass.bypassed_phase_ids.map(phaseRef).sort(),
    })).sort((a, b) => computeCanonicalDigest(a).localeCompare(computeCanonicalDigest(b))),
    recovery_loops: proposal.recovery_loops.map((recovery) => ({
      from: phaseRef(recovery.from_phase),
      to: phaseRef(recovery.target_phase),
      max_iterations: recovery.max_iterations,
      progress_condition: recovery.progress_condition,
      checkpoint_required: recovery.checkpoint_required,
    })).sort((a, b) => computeCanonicalDigest(a).localeCompare(computeCanonicalDigest(b))),
    practice_accounting: Object.fromEntries(Object.entries(proposal.practice_accounting).map(([id, practice]) => [id, {
      source_framework: practice.source_framework,
      disposition: practice.disposition,
      source_contribution_refs: [...practice.source_contribution_refs].sort(),
    }])),
  }, "ariadne.workflow.graph-material");
}

export function validateCandidateSetOptions(
  candidates: WorkflowProposal[],
  noAlternativeRationale?: string,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (candidates.length === 0) {
    errors.push("EMPTY_CANDIDATE_SET: At least one whole workflow candidate is required");
  } else if (candidates.length < 2) {
    if (!noAlternativeRationale || noAlternativeRationale.trim().length < 20) {
      errors.push("LACK_OF_ALTERNATIVES: One candidate requires an explicit reviewed no-alternative rationale of at least 20 characters");
    }
  } else {
    const fingerprints = new Set(candidates.map(materialGraphFingerprint));
    if (fingerprints.size !== candidates.length) {
      errors.push("NON_MATERIAL_CANDIDATE_SET: Candidate differences must change workflow topology, capability use, guards, context, gates, recovery, or practice disposition");
    }
  }
  const ids = new Set(candidates.map((candidate) => candidate.candidate_id));
  if (ids.size !== candidates.length) errors.push("DUPLICATE_CANDIDATE_ID: Candidate IDs must be unique");
  return { valid: errors.length === 0, errors };
}

export function evaluateWorkflowTransitions(
  transitions: readonly WorkflowTransitionRule[],
  fromPhase: string,
  condition: TransitionCondition,
  context: Record<string, unknown>,
): { target_phase: string | null; evaluation: boolean | "unknown"; reason?: string } {
  const group = transitions.filter((transition) => transition.from_phase === fromPhase && transition.condition === condition);
  if (group.length === 0) return { target_phase: null, evaluation: false, reason: "NO_MATCHING_TRANSITION" };
  const guarded = group.filter((transition) => transition.guard_predicate && !transition.is_default);
  const defaults = group.filter((transition) => transition.is_default);
  if (guarded.length === 0) {
    if (group.length !== 1 || defaults.length > 0) return { target_phase: null, evaluation: "unknown", reason: "AMBIGUOUS_UNGUARDED_TRANSITIONS" };
    return { target_phase: group[0].target_phase, evaluation: true };
  }
  if (defaults.length !== 1 || group.some((transition) => !transition.guard_predicate && !transition.is_default)) {
    return { target_phase: null, evaluation: "unknown", reason: "INVALID_GUARDED_TRANSITION_GROUP" };
  }

  const evaluations = guarded.map((transition) => {
    try {
      validatePredicateAST(transition.guard_predicate!);
      return { transition, result: evaluatePredicate(transition.guard_predicate!, context) };
    } catch {
      return { transition, result: "unknown" as const };
    }
  });
  if (evaluations.some(({ result }) => result === "unknown")) {
    return { target_phase: null, evaluation: "unknown", reason: "UNKNOWN_TRANSITION_GUARD" };
  }
  const matched = evaluations.filter(({ result }) => result === true);
  if (matched.length > 1) return { target_phase: null, evaluation: "unknown", reason: "AMBIGUOUS_TRANSITION_GUARDS" };
  if (matched.length === 1) return { target_phase: matched[0].transition.target_phase, evaluation: true };
  return { target_phase: defaults[0].target_phase, evaluation: false };
}

interface WorkflowStageInputs {
  input_roots: Record<string, string>;
  accepted_core: AcceptedSharedCore;
  accepted_composition: AcceptedComposition;
  bundle_set: BundleArtifactSet;
  realization_set: SourceRealizationArtifactSet;
  source_ir: SourceIRSet;
  source_fidelity: unknown;
  practice_context: WorkflowProposalValidationContext;
}

function frameworkForSkill(skillId: string, frameworkIds: string[]): string {
  const slug = skillId.split(":")[1];
  const exact = frameworkIds.find(
    (frameworkId) =>
      frameworkId === `fmk:${slug}` ||
      frameworkId.endsWith(`:${slug}`) ||
      frameworkId.endsWith(`-${slug}`),
  );
  return exact ?? `fmk:${slug || "unknown"}`;
}

export function createWorkflowProposalValidationContext(
  sourceFrameworkIds: readonly string[],
  acceptedCore: AcceptedSharedCore,
  acceptedComposition: AcceptedComposition,
  sourceIR: SourceIRSet,
): WorkflowProposalValidationContext {
  const sourceFrameworks = [...sourceFrameworkIds].sort();
  const ownersByContribution: Record<string, string[]> = {};
  const addOwner = (contribution: string, framework: string) => {
    ownersByContribution[contribution] = [...new Set([...(ownersByContribution[contribution] ?? []), framework])];
  };
  const contributionRefs = new Set<string>([
    ...Object.keys(sourceIR.atoms ?? {}),
    ...Object.keys(sourceIR.obligations ?? {}),
    ...Object.keys(sourceIR.skills ?? {}),
  ]);

  for (const [skillId, skill] of Object.entries(sourceIR.skills ?? {})) {
    const framework = frameworkForSkill(skillId, sourceFrameworks);
    for (const contribution of [
      ...(skill.atoms ?? []).map((atom) => atom.ref),
      ...(skill.obligations ?? []).map((obligation) => obligation.ref),
    ]) {
      contributionRefs.add(contribution);
      addOwner(contribution, framework);
    }
  }
  for (const [atomRef, atom] of Object.entries(sourceIR.atoms ?? {})) {
    for (const span of atom.spans ?? []) {
      const owner = sourceFrameworks.find((framework) => framework === span.source_ref) ?? frameworkForSkill(span.source_ref, sourceFrameworks);
      if (sourceFrameworks.includes(owner)) addOwner(atomRef, owner);
    }
    for (const framework of sourceFrameworks) {
      const slug = framework.replace("fmk:", "");
      if (atomRef.includes(framework) || atomRef.includes(slug)) {
        addOwner(atomRef, framework);
      }
    }
  }
  for (const [obligationRef, obligation] of Object.entries(sourceIR.obligations ?? {})) {
    const owner = frameworkForSkill(obligation.skill_membership, sourceFrameworks);
    if (sourceFrameworks.includes(owner)) addOwner(obligationRef, owner);
    for (const framework of sourceFrameworks) {
      const slug = framework.replace("fmk:", "");
      if (
        obligationRef.includes(framework) ||
        obligationRef.includes(slug) ||
        obligation.skill_membership?.includes(framework) ||
        obligation.skill_membership?.includes(slug)
      ) {
        addOwner(obligationRef, framework);
      }
    }
  }
  for (const practiceId of Object.keys(acceptedComposition.plan.practice_dispositions ?? {})) {
    contributionRefs.add(practiceId);
    for (const framework of sourceFrameworks) {
      addOwner(practiceId, framework);
    }
  }

  const practiceUniverse: NonNullable<WorkflowProposalValidationContext["practice_universe"]> = {};
  const acceptedPracticeIds = new Set([
    ...Object.keys(sourceIR.atoms ?? {}),
    ...Object.keys(sourceIR.obligations ?? {}),
    ...Object.keys(acceptedCore.atom_dispositions ?? {}),
    ...Object.keys(acceptedComposition.plan.practice_dispositions ?? {}),
  ]);
  for (const practiceId of acceptedPracticeIds) {
    practiceUniverse[practiceId] = { source_frameworks: ownersByContribution[practiceId] ?? [] };
  }
  const quarantined = new Set(acceptedCore.quarantined_atoms ?? []);
  for (const [practiceId, disposition] of Object.entries(acceptedComposition.plan.practice_dispositions ?? {})) {
    if (disposition.action === "exclude" || disposition.action === "quarantine") quarantined.add(practiceId);
  }
  return {
    practice_universe: practiceUniverse,
    source_frameworks: sourceFrameworks,
    source_contribution_refs: [...contributionRefs].sort(),
    source_contribution_owners: ownersByContribution,
    quarantined_practices: [...quarantined],
  };
}

async function loadWorkflowStageInputs(runStatus: RunStatus, store: AnalysisArtifactStore): Promise<WorkflowStageInputs> {
  const rootKeys = ["S00", "S01", "S03", "S04", "S05_bundles", "S05_realizations", "S06"];
  const input_roots: Record<string, string> = {};
  for (const key of rootKeys) {
    const value = runStatus.stage_roots[key];
    if (!value) throw new Error(`S07 prerequisites are incomplete: missing accepted input root '${key}'`);
    input_roots[key] = value;
  }

  const [sourceIR, acceptedCore, acceptedComposition, bundleSet, realizationSet, sourceFidelity] = await Promise.all([
    store.getJson<SourceIRSet>(input_roots.S01),
    store.getJson<AcceptedSharedCore>(input_roots.S03),
    store.getJson<AcceptedComposition>(input_roots.S04),
    store.getJson<BundleArtifactSet>(input_roots.S05_bundles),
    store.getJson<SourceRealizationArtifactSet>(input_roots.S05_realizations),
    store.getJson<unknown>(input_roots.S06),
  ]);
  if (!sourceIR || !acceptedCore || !acceptedComposition || !bundleSet || !realizationSet || sourceFidelity === null) {
    throw new Error("S07 prerequisites could not be resolved from immutable accepted roots");
  }
  if (bundleSet.stage !== "S05" || realizationSet.stage !== "S05" || realizationSet.bundle_set_root !== input_roots.S05_bundles) {
    throw new Error("S07 prerequisites contain a mismatched bundle or source-realization closure");
  }
  for (const skillId of Object.keys(sourceIR.skills)) {
    const realization = realizationSet.realizations[skillId];
    if (!realization) throw new Error(`S07 prerequisites are incomplete: source skill '${skillId}' has no accepted S05 realization`);
    for (const bundleRef of realization.bundle_refs) {
      if (!bundleSet.bundles[bundleRef]) throw new Error(`S07 source realization '${skillId}' references unaccepted bundle '${bundleRef}'`);
    }
  }
  return {
    input_roots,
    accepted_core: acceptedCore,
    accepted_composition: acceptedComposition,
    bundle_set: bundleSet,
    realization_set: realizationSet,
    source_ir: sourceIR,
    source_fidelity: sourceFidelity,
    practice_context: createWorkflowProposalValidationContext(
      runStatus.sources.map((source) => source.framework_id),
      acceptedCore,
      acceptedComposition,
      sourceIR,
    ),
  };
}

export async function prepareWorkflowProposalRequest(
  runStatus: RunStatus,
  store: AnalysisArtifactStore,
): Promise<WorkRequestSet> {
  return withCurrentWorkflowRun(runStatus, store, (current) => prepareWorkflowProposalRequestLocked(current, store));
}

async function prepareWorkflowProposalRequestLocked(
  runStatus: RunStatus,
  store: AnalysisArtifactStore,
): Promise<WorkRequestSet> {
  if (runStatus.stage_roots.S07) throw new Error("S07 candidate set is immutable and already submitted");
  const stageInputs = await loadWorkflowStageInputs(runStatus, store);
  const practiceIds = Object.keys(stageInputs.practice_context.practice_universe ?? {}).sort();
  const bundleRefs = Object.keys(stageInputs.bundle_set.bundles).sort();
  const scope = [...new Set([...bundleRefs, ...practiceIds])].sort();
  const hardConstraints = [
    "propose_complete_external_workflow_candidate_graphs_without_a_preseeded_thread",
    "account_for_every_accepted_source_practice_with_rationale_and_contribution_refs",
    "submit_two_materially_different_graphs_or_an_independently_reviewed_no_alternative_rationale",
    "use_only_immutable_accepted_bundle_and_mode_refs",
    "preserve_reachable_topology_branch_local_context_mandatory_gates_and_bounded_recovery",
    "unknown_predicates_never_enable_bypasses_or_defaults",
    "exclude_quarantined_or_unsupported_practices_from_canonical_paths",
  ];
  const requestId = computeCanonicalDigest({
    run_id: runStatus.run_id,
    stage: "S07",
    kind: "workflow-proposals",
    schema_version: "2.0.0",
    input_roots: stageInputs.input_roots,
    source_revisions: runStatus.sources.map((source) => ({ framework_id: source.framework_id, commit_sha: source.commit_sha })).sort((a, b) => a.framework_id.localeCompare(b.framework_id)),
    scope,
    hard_constraints: hardConstraints,
  }, "ariadne.work.request");

  if (runStatus.stage_roots.S07_request) {
    const existing = await store.getJson<WorkRequestSet>(runStatus.stage_roots.S07_request);
    if (existing?.request.request_id === requestId &&
      existing.request.run_revision === runStatus.run_revision &&
      runStatus.next_request?.request_id === requestId &&
      runStatus.next_request.run_revision === runStatus.run_revision) {
      return existing;
    }
  }

  runStatus.run_revision = nextRunRevision(runStatus.run_revision);

  const request: WorkRequest = {
    request_id: requestId,
    run_id: runStatus.run_id,
    run_revision: runStatus.run_revision,
    stage: "S07",
    kind: "workflow-proposals",
    scope,
    pending_keys: ["candidate-set"],
    expected_schema: "WorkflowProposalSetInput@2.0.0",
    hard_constraints: hardConstraints,
    created_at: runStatus.updated_at,
  };
  const sourcePractices = Object.fromEntries(practiceIds.map((id) => [id, {
    accepted_composition_disposition: stageInputs.accepted_composition.plan.practice_dispositions[id] ?? null,
    source_frameworks: stageInputs.practice_context.practice_universe?.[id]?.source_frameworks ?? [],
    contribution_ref: id,
    quarantined: stageInputs.practice_context.quarantined_practices?.includes(id) ?? false,
  }]));
  const workSet: WorkRequestSet = {
    request,
    evidence_chunks: {
      input_roots: stageInputs.input_roots,
      source_revisions: runStatus.sources,
      accepted_core: { core_ref: stageInputs.accepted_core.core_ref, quarantined_atoms: stageInputs.accepted_core.quarantined_atoms },
      accepted_capabilities: stageInputs.bundle_set.bundles,
      accepted_modes: stageInputs.accepted_composition.plan.modes,
      source_realizations: stageInputs.realization_set.realizations,
      source_practices: sourcePractices,
      source_constraints: {
        obligations: stageInputs.source_ir.obligations,
        atoms: stageInputs.source_ir.atoms,
        capability_contracts: stageInputs.accepted_composition.plan.capability_contracts,
      },
      source_fidelity: stageInputs.source_fidelity,
      incumbent_thread: null,
    },
  };
  const requestRoot = await store.putJson(workSet, "ariadne.work.set");
  runStatus.stage_roots.S07_request = requestRoot;
  recordResultDependencies(runStatus, requestRoot, [
    ...Object.keys(stageInputs.input_roots).sort().map((rootKey) => `root:${rootKey}`),
    "rubric:workflow-proposals:v1",
  ]);
  runStatus.stage = "S07";
  runStatus.status = "awaiting_judgment";
  runStatus.next_request = request;
  runStatus.pending_obligations = runStatus.pending_obligations.filter((obligation) => obligation.stage !== "S07");
  runStatus.pending_obligations.push({
    id: "ob:s07:workflow-candidate-set",
    stage: "S07",
    scope_key: "candidate-set",
    requirement_ids: ["R06"],
    claim_ref: "clm:whole-workflow-candidates",
    required_method: "external-workflow-proposal",
    minimum_evidence: "complete-graph-and-source-practice-accounting",
    reason: "Requires externally submitted complete candidate graphs bound to accepted capabilities, source constraints, and fidelity evidence",
    predecessor_refs: Object.values(stageInputs.input_roots),
    prepared_request_ref: requestRoot,
  });
  runStatus.updated_at = new Date().toISOString();
  await store.saveRunStatus(runStatus);
  return workSet;
}

export async function showWorkflowProposalRequest(requestId: string, store: AnalysisArtifactStore, page = 1, pageSize = 20) {
  for (const runId of await store.listRuns()) {
    const runStatus = await store.loadRunStatus(runId);
    if (!runStatus || runStatus.next_request?.request_id !== requestId || runStatus.next_request.stage !== "S07") continue;
    const root = runStatus.stage_roots.S07_request;
    const workSet = root ? await store.getJson<WorkRequestSet>(root) : null;
    if (!workSet) throw new Error(`Workflow proposal request '${requestId}' is missing its evidence set`);
    const totalItems = workSet.request.scope.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const currentPage = Math.max(1, Math.min(page, totalPages));
    const start = (currentPage - 1) * pageSize;
    const items = workSet.request.scope.slice(start, start + pageSize).map((key) => ({ key }));
    return {
      request: workSet.request,
      page: currentPage,
      page_size: pageSize,
      total_pages: totalPages,
      total_items: totalItems,
      items,
      evidence_chunks: workSet.evidence_chunks,
    };
  }
  throw new Error(`Workflow proposal request '${requestId}' not found`);
}

function parseNoAlternativeReview(value: unknown): { reviewer_id: string; rationale: string } | undefined {
  if (!value || typeof value !== "object") return undefined;
  const review = value as { reviewer_id?: unknown; rationale?: unknown };
  if (typeof review.reviewer_id !== "string" || typeof review.rationale !== "string") return undefined;
  return { reviewer_id: review.reviewer_id, rationale: review.rationale };
}

export async function submitWorkflowProposals(
  runStatus: RunStatus,
  submission: WorkSubmission,
  store: AnalysisArtifactStore,
): Promise<SubmitResult> {
  return withCurrentWorkflowRun(runStatus, store, (current) => submitWorkflowProposalsLocked(current, submission, store));
}

async function submitWorkflowProposalsLocked(
  runStatus: RunStatus,
  submission: WorkSubmission,
  store: AnalysisArtifactStore,
): Promise<SubmitResult> {
  if (submission.kind !== "workflow-proposals") throw new Error(`Expected kind 'workflow-proposals', got '${submission.kind}'`);
  if (submission.run_id !== runStatus.run_id) throw new Error("FOREIGN_RUN: Workflow proposal submission belongs to another run");
  if (!submission.submitter_id?.trim()) throw new Error("MISSING_SUBMITTER: Workflow proposal submission requires a submitter identity");
  if (!submission.rationale?.trim()) throw new Error("MISSING_SUBMISSION_RATIONALE: Workflow proposal submission requires a rationale");

  const existingSubmissionRoot = runStatus.stage_roots.S07_submission;
  if (existingSubmissionRoot) {
    const existingSubmission = await store.getJson<WorkSubmission>(existingSubmissionRoot);
    if (existingSubmission && computeCanonicalDigest(existingSubmission, "ariadne.work.submission") === computeCanonicalDigest(submission, "ariadne.work.submission")) {
      const previousResultRoot = runStatus.stage_roots.S07_result;
      const previousResult = previousResultRoot ? await store.getJson<SubmitResult>(previousResultRoot) : null;
      if (previousResult) return previousResult;
    }
    throw new Error("IMMUTABLE_S07_RESULT: A different workflow proposal submission cannot replace the accepted candidate set");
  }

  const requestRoot = runStatus.stage_roots.S07_request;
  const workSet = requestRoot ? await store.getJson<WorkRequestSet>(requestRoot) : null;
  if (!workSet || !runStatus.next_request || runStatus.next_request.stage !== "S07") {
    throw new Error("S07 request must be prepared before workflow proposals can be submitted");
  }
  if (submission.request_id !== workSet.request.request_id || submission.request_id !== runStatus.next_request.request_id) {
    throw new Error("STALE_REQUEST: Submission is not bound to the current S07 workflow proposal request");
  }
  if (
    submission.request_id !== runStatus.next_request.request_id ||
    submission.run_revision !== runStatus.run_revision ||
    workSet.request.run_revision !== runStatus.run_revision
  ) {
    throw new Error("STALE_RUN_REVISION: Workflow proposal request was prepared for a different run revision");
  }
  const stageInputs = await loadWorkflowStageInputs(runStatus, store);
  const preparedRoots = workSet.evidence_chunks.input_roots as Record<string, string> | undefined;
  if (!preparedRoots || computeCanonicalDigest(preparedRoots) !== computeCanonicalDigest(stageInputs.input_roots)) {
    throw new Error("STALE_INPUT_ROOTS: Accepted source/capability/fidelity inputs changed after S07 preparation");
  }
  const requiredEvidenceRefs = Object.values(stageInputs.input_roots);
  const evidenceRefs = new Set(submission.evidence_refs ?? []);
  if (evidenceRefs.size !== (submission.evidence_refs ?? []).length) throw new Error("DUPLICATE_EVIDENCE_REF: Submission evidence references must be unique");
  for (const root of requiredEvidenceRefs) {
    if (!evidenceRefs.has(root)) throw new Error(`MISSING_INPUT_EVIDENCE: Submission must cite accepted input root '${root}'`);
  }

  const rawCandidates = submission.verdicts?.candidates;
  if (!Array.isArray(rawCandidates)) throw new Error("MISSING_CANDIDATES: Submission must include a candidates array of complete workflow graphs");
  const noAlternativeReview = parseNoAlternativeReview(submission.verdicts.no_alternative_review);
  if (noAlternativeReview && (noAlternativeReview.reviewer_id.trim() === "" || noAlternativeReview.reviewer_id === submission.submitter_id || noAlternativeReview.rationale.trim().length < 20)) {
    throw new Error("INVALID_NO_ALTERNATIVE_REVIEW: Review requires a distinct reviewer and a substantive rationale");
  }

  let proposals: WorkflowProposal[];
  try {
    proposals = rawCandidates.map((candidate) => compileWorkflowProposal(candidate as WorkflowProposalInput, {
      input_roots: stageInputs.input_roots,
      created_at: workSet.request.created_at,
    }));
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`INVALID_WORKFLOW_CANDIDATE: ${message}`);
  }
  const candidateOptions = validateCandidateSetOptions(proposals, noAlternativeReview?.rationale);
  if (!candidateOptions.valid) throw new Error(candidateOptions.errors.join("; "));

  const acceptedBundles: Record<string, CompiledBundle> = stageInputs.bundle_set.bundles;
  for (const proposal of proposals) {
    const validation = validateWorkflowProposal(
      proposal,
      acceptedBundles,
      stageInputs.practice_context.quarantined_practices,
      stageInputs.practice_context,
    );
    if (!validation.valid) {
      throw new Error(`INVALID_WORKFLOW_GRAPH '${proposal.candidate_id}': ${validation.errors.join("; ")}`);
    }
  }

  const submissionRoot = await store.putJson(submission, "ariadne.work.submission");
  recordResultDependencies(runStatus, submissionRoot, [
    ...Object.values(stageInputs.input_roots),
    "root:S07_request",
    "rubric:workflow-proposals:v1",
  ]);
  const candidateSet: WorkflowCandidateSet = {
    schema_version: "2.0.0",
    input_roots: stageInputs.input_roots,
    candidates: proposals.map(compileWorkflowCandidateArtifact),
    no_alternative_review: noAlternativeReview,
    submitted_by: submission.submitter_id,
    submission_ref: submissionRoot,
    structural_validation: "passed",
    created_at: workSet.request.created_at,
  };
  const candidateSetRoot = await store.putJson(candidateSet, "ariadne.workflow.candidate-set");
  recordResultDependencies(runStatus, candidateSetRoot, [
    ...Object.keys(candidateSet.input_roots).sort().map((rootKey) => `root:${rootKey}`),
    "root:S07_request",
    "root:S07_submission",
    "rubric:workflow-proposals:v1",
  ]);
  const result: SubmitResult = {
    accepted_submission_ref: submissionRoot,
    resolved_keys: ["candidate-set", ...proposals.map((proposal) => proposal.candidate_id)],
    pending_keys: [],
    conflicts: [],
    invalidated_refs: [],
    next_requests: [],
    stage_status: "awaiting_judgment",
  };
  const resultRoot = await store.putJson(result, "ariadne.workflow.submit-result");
  recordResultDependencies(runStatus, resultRoot, [
    candidateSetRoot,
    submissionRoot,
    requestRoot,
    ...Object.values(stageInputs.input_roots),
    "rubric:workflow-proposals:v1",
  ]);

  runStatus.stage_roots.S07 = candidateSetRoot;
  runStatus.stage_roots.S07_candidates = candidateSetRoot;
  runStatus.stage_roots.S07_submission = submissionRoot;
  runStatus.stage_roots.S07_result = resultRoot;
  runStatus.stage = "S07";
  runStatus.status = "awaiting_judgment";
  runStatus.run_complete = false;
  runStatus.approval_state = "unapproved";
  runStatus.activation_state = "inactive";
  runStatus.pending_obligations = runStatus.pending_obligations.filter((obligation) => obligation.stage !== "S07");
  runStatus.pending_obligations.push({
    id: "ob:s08:comparative-trials",
    stage: "S08",
    scope_key: candidateSetRoot,
    requirement_ids: ["R06", "R07"],
    claim_ref: "clm:workflow-quality-comparison",
    required_method: "host-execution-and-independent-qualitative-evaluation",
    minimum_evidence: "exact-candidate-trial-and-baseline-receipts",
    reason: "Workflow candidates are proposal artifacts only; comparative trials and selection are still required before any Thread or completion result exists",
    predecessor_refs: [candidateSetRoot, ...Object.values(stageInputs.input_roots)],
  });
  runStatus.next_request = undefined;
  runStatus.run_revision = nextRunRevision(runStatus.run_revision);
  runStatus.updated_at = new Date().toISOString();
  await store.saveRunStatus(runStatus);
  return result;
}
