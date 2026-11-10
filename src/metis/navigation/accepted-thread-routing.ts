import { z } from "zod";
import { evaluatePredicate, validatePredicateAST } from "../composition/composition-plan.js";
import { computeCanonicalDigest } from "../composition/canonical-serialization.js";
import { evaluateWorkflowTransitions, type TransitionCondition } from "../composition/workflow-proposals.js";
import type { PredicateNode } from "../composition/types.js";
import { acceptedCatalogMatchesMasterPath, AcceptedThreadNavigationCatalogSchema, AcceptedWorkflowProposalSchema, type AcceptedThreadNavigationCatalog, type AcceptedThreadRoute, type AcceptedThreadRouteDecision } from "./accepted-thread-projection.js";
import { RouteTaskSchema, planTaskRoute } from "./route-planner.js";
import { CONTEXT_POINTER_TYPES } from "../substrate/manifest-schema.js";

const AcceptedRouteRequestSchema = z.object({
  requirements: z.array(z.string().min(1)).min(1),
  context: z.record(z.string(), z.string()).default({}),
  transition_outcomes: z.array(z.object({
    phase_id: z.string().min(1),
    condition: z.enum(["ON_SUCCESS", "ON_FALSIFICATION", "ON_INVARIANT_BREACH", "ON_CHECKPOINT_RECOVERY"]),
  }).strict()).default([]),
  max_routes: z.number().int().min(1).max(32).default(8),
  guard_context: z.record(z.string(), z.unknown()).default({}),
  host: z.object({
    runtime_id: z.string().min(1),
    capabilities: z.array(z.string().min(1)),
    available_bins: z.array(z.string().min(1)).default([]),
    target_profiles: z.array(z.string().min(1)).default([]),
  }).strict(),
}).strict();

const WorkflowGraphSchema = AcceptedWorkflowProposalSchema.superRefine((graph, context) => {
  const phaseIds = graph.phases.map((phase) => phase.phase_id);
  const phaseSet = new Set(phaseIds);
  if (new Set(phaseIds).size !== phaseIds.length) {
    context.addIssue({ code: "custom", path: ["phases"], message: "Thread v3 phase IDs must be unique" });
  }
  if (!phaseSet.has(graph.entry_phase_id) || new Set(graph.terminal_phase_ids).size !== graph.terminal_phase_ids.length ||
    graph.terminal_phase_ids.some((id) => !phaseSet.has(id))) {
    context.addIssue({ code: "custom", path: ["entry_phase_id"], message: "Thread v3 entry and terminal references must resolve to unique phases" });
  }
  for (const [index, edge] of graph.transitions.entries()) {
    if (!phaseSet.has(edge.from_phase) || !phaseSet.has(edge.target_phase)) {
      context.addIssue({ code: "custom", path: ["transitions", index], message: "Thread v3 transition references a missing phase" });
    }
    if (edge.guard_predicate !== undefined && !isValidPredicate(edge.guard_predicate)) {
      context.addIssue({ code: "custom", path: ["transitions", index, "guard_predicate"], message: "Thread v3 transition guard is invalid" });
    }
  }
  for (const [index, bypass] of graph.bypasses.entries()) {
    if (!phaseSet.has(bypass.from_phase) || !phaseSet.has(bypass.target_phase) || bypass.bypassed_phase_ids.some((id) => !phaseSet.has(id))) {
      context.addIssue({ code: "custom", path: ["bypasses", index], message: "Thread v3 bypass references a missing phase" });
    }
    if (!isValidPredicate(bypass.guard_predicate)) {
      context.addIssue({ code: "custom", path: ["bypasses", index, "guard_predicate"], message: "Thread v3 bypass guard is invalid" });
    }
  }
  for (const [index, recovery] of graph.recovery_loops.entries()) {
    if (!phaseSet.has(recovery.from_phase) || !phaseSet.has(recovery.target_phase)) {
      context.addIssue({ code: "custom", path: ["recovery_loops", index], message: "Thread v3 recovery rule references a missing phase" });
    }
  }
  for (const [index, phase] of graph.phases.entries()) {
    if (phase.gate?.not_applicable_when !== undefined && !isValidPredicate(phase.gate.not_applicable_when)) {
      context.addIssue({ code: "custom", path: ["phases", index, "gate", "not_applicable_when"], message: "Thread v3 gate guard is invalid" });
    }
  }
});
type WorkflowGraph = z.infer<typeof WorkflowGraphSchema>;

interface SelectedEdge {
  kind: "transition" | "bypass";
  target_phase: string;
  condition: "ON_SUCCESS" | "ON_FALSIFICATION" | "ON_INVARIANT_BREACH" | "ON_CHECKPOINT_RECOVERY";
  required_output_pointers: string[];
  bypassed_phase_ids: string[];
  guard_predicate?: PredicateNode;
}

interface PathOccurrence {
  phase_id: string;
  alias: string;
  edge?: SelectedEdge;
  mode_binding?: {
    mode_id: string;
    mode_name: string;
    rendered_body: string;
  };
}

function failure(reason: string, violations: string[] = []): AcceptedThreadRouteDecision {
  return { status: "no-route", reason, violations, uncovered_requirements: [] };
}

function canonicalEqual(left: unknown, right: unknown): boolean {
  return computeCanonicalDigest(left, "ariadne.navigation.compare") ===
    computeCanonicalDigest(right, "ariadne.navigation.compare");
}

function isValidPredicate(value: unknown): boolean {
  try {
    validatePredicateAST(value as never);
    return true;
  } catch {
    return false;
  }
}

function evaluateGuard(value: unknown, context: Record<string, unknown>): boolean | "unknown" {
  if (!isValidPredicate(value)) return "unknown";
  try {
    return evaluatePredicate(value as never, context);
  } catch {
    return "unknown";
  }
}

function chooseEdge(
  graph: WorkflowGraph,
  fromPhase: string,
  condition: SelectedEdge["condition"],
  guardContext: Record<string, unknown>,
): { edge?: SelectedEdge; error?: string } {
  const transitionGroup = graph.transitions.filter((edge) => edge.from_phase === fromPhase && edge.condition === condition);
  const evaluatedTransition = condition === "ON_CHECKPOINT_RECOVERY"
    ? (() => {
        if (transitionGroup.length === 0) return { target_phase: null, evaluation: false as const, reason: "NO_MATCHING_TRANSITION" };
        if (transitionGroup.some((transition) => transition.guard_predicate === undefined || transition.is_default)) {
          return { target_phase: null, evaluation: "unknown" as const, reason: "INVALID_RECOVERY_TRANSITION_GROUP" };
        }
        const evaluations = transitionGroup.map((transition) => ({ transition, result: evaluateGuard(transition.guard_predicate, guardContext) }));
        if (evaluations.some(({ result }) => result === "unknown")) {
          return { target_phase: null, evaluation: "unknown" as const, reason: "UNKNOWN_RECOVERY_GUARD" };
        }
        const matched = evaluations.filter(({ result }) => result === true);
        if (matched.length > 1) return { target_phase: null, evaluation: "unknown" as const, reason: "AMBIGUOUS_RECOVERY_GUARDS" };
        return { target_phase: matched[0]?.transition.target_phase ?? null, evaluation: matched.length === 1 };
      })()
    : evaluateWorkflowTransitions(transitionGroup, fromPhase, condition as TransitionCondition, guardContext);
  if (evaluatedTransition.evaluation === "unknown") return { error: evaluatedTransition.reason ?? "Transition guard could not be resolved" };

  const bypassGroup = graph.bypasses.filter((edge) => edge.from_phase === fromPhase && edge.condition === condition);
  const trueBypasses = [] as typeof bypassGroup;
  for (const bypass of bypassGroup) {
    const result = evaluateGuard(bypass.guard_predicate, guardContext);
    if (result === "unknown") return { error: "Bypass guard context is missing or invalid for phase '" + fromPhase + "'" };
    if (result) trueBypasses.push(bypass);
  }

  const trueTransitionGroup = transitionGroup.filter((edge) => !edge.is_default &&
    (edge.guard_predicate === undefined || evaluateGuard(edge.guard_predicate, guardContext) === true));
  if (trueBypasses.length > 1 || trueTransitionGroup.length > 1 || (trueBypasses.length > 0 && trueTransitionGroup.length > 0)) {
    return { error: "More than one declared transition or bypass is selected from phase '" + fromPhase + "'" };
  }
  if (trueBypasses.length === 1) {
    const bypass = trueBypasses[0]!;
    return {
      edge: {
        kind: "bypass",
        target_phase: bypass.target_phase,
        condition,
        required_output_pointers: bypass.required_output_pointers,
        bypassed_phase_ids: bypass.bypassed_phase_ids,
        guard_predicate: bypass.guard_predicate,
      },
    };
  }
  if (evaluatedTransition.target_phase) {
    const transition = transitionGroup.find((edge) => edge.target_phase === evaluatedTransition.target_phase && edge.condition === condition);
    if (!transition) return { error: "Selected transition does not exist in the accepted Thread graph" };
    return {
      edge: {
        kind: "transition",
        target_phase: transition.target_phase,
        condition,
        required_output_pointers: transition.required_output_pointers,
        bypassed_phase_ids: [],
        ...(transition.guard_predicate ? { guard_predicate: transition.guard_predicate } : {}),
      },
    };
  }
  return {};
}

function exactCatalogMatchesGraph(
  catalog: AcceptedThreadNavigationCatalog,
  masterPath: Record<string, unknown>,
  graph: WorkflowGraph,
): boolean {
  return acceptedCatalogMatchesMasterPath(catalog, masterPath) &&
    canonicalEqual(masterPath.workflow_graph, graph);
}

function predicateFields(predicate: PredicateNode): string[] {
  switch (predicate.kind) {
    case "constant": return [];
    case "field_exists":
    case "equals":
    case "in": return [predicate.field];
    case "and":
    case "or": return predicate.children.flatMap(predicateFields);
    case "not": return predicateFields(predicate.child);
  }
}

function unavailablePredicateFields(predicate: PredicateNode, availablePointers: ReadonlySet<string>): string[] {
  return [...new Set(predicateFields(predicate))].filter((field) => !availablePointers.has(field));
}

function validateGuardContextBindings(
  graph: WorkflowGraph,
  context: Record<string, string>,
  guardContext: Record<string, unknown>,
): string[] {
  const declaredInputs = new Set<string>(graph.phases.flatMap((phase) => phase.input_pointers));
  const declaredPointers = new Set<string>([
    ...declaredInputs,
    ...graph.phases.flatMap((phase) => phase.output_pointers),
  ]);
  for (const edge of [...graph.transitions, ...graph.bypasses]) {
    edge.required_output_pointers.forEach((pointer) => declaredPointers.add(pointer));
  }
  const declaredFields = new Set<string>(declaredPointers);
  if (graph.recovery_loops.length > 0 || graph.transitions.some((edge) => edge.condition === "ON_CHECKPOINT_RECOVERY")) {
    declaredFields.add("checkpoint_available");
  }
  const predicates = [
    ...graph.phases.flatMap((phase) => [
      ...(phase.gate?.not_applicable_when ? [phase.gate.not_applicable_when] : []),
      ...(phase.mode_bindings ?? []).flatMap((binding) => binding.guard_predicate ? [binding.guard_predicate] : []),
    ]),
    ...graph.transitions.flatMap((edge) => edge.guard_predicate ? [edge.guard_predicate] : []),
    ...graph.bypasses.map((edge) => edge.guard_predicate),
  ];
  const unboundFields = [...new Set(predicates.flatMap(predicateFields).filter((field) => !declaredFields.has(field)))];
  if (unboundFields.length > 0) return [`Guard fields are not declared task/context pointers: ${unboundFields.join(", ")}`];
  const unboundValues = Object.keys(guardContext).filter((field) => !declaredFields.has(field));
  if (unboundValues.length > 0) return [`Guard context contains undeclared task/context facts: ${unboundValues.join(", ")}`];
  const undeclaredTaskContext = Object.keys(context).filter((field) => !declaredPointers.has(field));
  if (undeclaredTaskContext.length > 0) return [`Task context facts are not declared Thread pointers: ${undeclaredTaskContext.join(", ")}`];
  const conflicts = Object.entries(guardContext).filter(([field, value]) =>
    Object.hasOwn(context, field) && !canonicalEqual(value, context[field]),
  ).map(([field]) => field);
  if (conflicts.length > 0) return [`Guard context conflicts with task context for: ${conflicts.join(", ")}`];
  return [];
}

/**
 * Selects a single route from an accepted Thread v3 graph, then sends that
 * complete route through the existing planner for context, gate, dependency,
 * task coverage, and dependency-placement checks. Guard values and transition
 * outcomes are explicit; unknown or unused branch decisions never yield a
 * partial route.
 */
export function planAcceptedThreadRoute(
  catalogValue: unknown,
  masterPathValue: unknown,
  requestValue: unknown,
): AcceptedThreadRouteDecision {
  try {
  const catalogParse = AcceptedThreadNavigationCatalogSchema.safeParse(catalogValue);
  if (!catalogParse.success) return failure("INVALID_CANDIDATE_CATALOG", catalogParse.error.issues.map((issue) => issue.message));
  const requestParse = AcceptedRouteRequestSchema.safeParse(requestValue);
  if (!requestParse.success) return failure("INVALID_ROUTE_REQUEST", requestParse.error.issues.map((issue) => issue.message));
  if (!masterPathValue || typeof masterPathValue !== "object" || Array.isArray(masterPathValue)) {
    return failure("INVALID_MASTER_PATH", ["Candidate Master Path must be an object"]);
  }
  const masterPath = masterPathValue as Record<string, unknown>;
  const graphParse = WorkflowGraphSchema.safeParse(masterPath.workflow_graph);
  if (!graphParse.success || !exactCatalogMatchesGraph(catalogParse.data, masterPath, graphParse.data)) {
    return failure("THREAD_CATALOG_MISMATCH", ["Master Path, catalog, and selected Thread graph identities must match"]);
  }
  const graph = graphParse.data;

  const catalog = catalogParse.data;
  const request = requestParse.data;
  const guardBindingErrors = validateGuardContextBindings(graph, request.context, request.guard_context);
  if (guardBindingErrors.length > 0) return failure("UNBOUND_GUARD_CONTEXT", guardBindingErrors);
  const guardContext = { ...request.context, ...request.guard_context };
  const availablePointers = new Set<string>(Object.keys(request.context));
  if (request.guard_context.checkpoint_available !== undefined) {
    availablePointers.add("checkpoint_available");
  }
  const hostCapabilities = new Set(request.host.capabilities);
  const availableBins = new Set(request.host.available_bins);
  const availableProfiles = new Set(request.host.target_profiles.length > 0
    ? request.host.target_profiles
    : [request.host.runtime_id]);
  const unavailableBundle = (bundleRef: string): string | undefined => {
    const skill = catalog.skills.find((entry) => entry.bundle_ref === bundleRef);
    if (!skill) return `Selected Thread phase bundle '${bundleRef}' is not eligible in the accepted catalog`;
    const requiredCapabilities = skill.capability_metadata.supported_tools ?? [];
    const missingCapabilities = requiredCapabilities.filter((capability) => !hostCapabilities.has(capability));
    if (missingCapabilities.length > 0) return `Host lacks required capabilities for bundle '${bundleRef}': ${missingCapabilities.join(", ")}`;
    const requiredBins = skill.runtime_requirements?.required_bins ?? [];
    const missingBins = requiredBins.filter((bin) => !availableBins.has(bin));
    if (missingBins.length > 0) return `Host lacks required binaries for bundle '${bundleRef}': ${missingBins.join(", ")}`;
    const targetProfiles = skill.runtime_requirements?.target_profiles ?? [];
    if (targetProfiles.length > 0 && !targetProfiles.some((profile) => availableProfiles.has(profile))) {
      return `Host does not support a target profile required by bundle '${bundleRef}': ${targetProfiles.join(", ")}`;
    }
    return undefined;
  };
  const phaseById = new Map(graph.phases.map((phase) => [phase.phase_id, phase]));
  const outcomeQueues = new Map<string, Array<{ condition: typeof request.transition_outcomes[number]["condition"]; index: number }>>();
  request.transition_outcomes.forEach((outcome, index) => {
    outcomeQueues.set(outcome.phase_id, [
      ...(outcomeQueues.get(outcome.phase_id) ?? []),
      { condition: outcome.condition, index },
    ]);
  });
  const occurrenceCounts = new Map<string, number>();
  const consumedOutcomes = new Set<number>();
  const recoveryCounts = new Map<string, number>();
  const path: PathOccurrence[] = [];
  const recoveryRequirements: AcceptedThreadRoute["recovery_requirements"] = [];
  let currentPhaseId = graph.entry_phase_id;
  const stepLimit = graph.phases.length + graph.recovery_loops.reduce((sum, item) => sum + item.max_iterations, 0) + 1;
  let reachedTerminal = false;

  for (let step = 0; step < stepLimit; step += 1) {
    const phase = phaseById.get(currentPhaseId);
    if (!phase) return failure("INVALID_THREAD_ROUTE", ["Selected route references missing phase '" + currentPhaseId + "'"]);
    const occurrenceIndex = occurrenceCounts.get(currentPhaseId) ?? 0;
    occurrenceCounts.set(currentPhaseId, occurrenceIndex + 1);
    const node: PathOccurrence = { phase_id: currentPhaseId, alias: "thread-route-step-" + path.length };
    const phaseSkill = catalog.skills.find((skill) => skill.bundle_ref === phase.active_bundle_ref);
    if (!phaseSkill) return failure("INELIGIBLE_PHASE_BUNDLE", [`Selected Thread phase '${phase.phase_id}' has no eligible bundle entry`]);
    const hostError = unavailableBundle(phase.active_bundle_ref);
    if (hostError) return failure("HOST_INCOMPATIBLE_PHASE_BUNDLE", [hostError]);
    const modeBindings = phase.mode_bindings ?? [];
    const modeGuards = modeBindings.flatMap((binding) => binding.guard_predicate ? [binding.guard_predicate] : []);
    const unavailableModeFacts = [...new Set(modeGuards.flatMap((predicate) => unavailablePredicateFields(predicate, availablePointers)))];
    if (unavailableModeFacts.length > 0) {
      return failure("UNRESOLVED_MODE_CONTEXT", [`Mode guards in phase '${phase.phase_id}' depend on facts unavailable on the selected path: ${unavailableModeFacts.join(", ")}`]);
    }
    if (phase.gate?.not_applicable_when) {
      const unavailableGateFacts = unavailablePredicateFields(phase.gate.not_applicable_when, availablePointers);
      if (unavailableGateFacts.length > 0) {
        return failure("UNRESOLVED_GATE_CONTEXT", [`Gate applicability in phase '${phase.phase_id}' depends on facts unavailable on the selected path: ${unavailableGateFacts.join(", ")}`]);
      }
      if (evaluateGuard(phase.gate.not_applicable_when, guardContext) === "unknown") {
        return failure("UNRESOLVED_GATE_CONTEXT", [`Gate applicability in phase '${phase.phase_id}' cannot be evaluated from available path facts`]);
      }
    }
    if (modeBindings.length > 0) {
      const guardedModes = modeBindings.filter((binding) => !binding.is_default);
      const selectedModes: typeof guardedModes = [];
      for (const binding of guardedModes) {
        if (!binding.guard_predicate) return failure("INVALID_MODE_BINDING", [`Non-default mode '${binding.mode_id}' has no guard`]);
        const evaluation = evaluateGuard(binding.guard_predicate, guardContext);
        if (evaluation === "unknown") return failure("UNRESOLVED_MODE_CONTEXT", [`Mode guard for '${binding.mode_id}' in phase '${phase.phase_id}' is unknown`]);
        if (evaluation) selectedModes.push(binding);
      }
      if (selectedModes.length > 1) return failure("AMBIGUOUS_MODE_BINDING", [`More than one mode is selected for phase '${phase.phase_id}'`]);
      const selectedMode = selectedModes[0] ?? modeBindings.find((binding) => binding.is_default);
      if (!selectedMode) return failure("UNRESOLVED_MODE_BINDING", [`Phase '${phase.phase_id}' has no selected mode or default`]);
      const renderedMode = phaseSkill.modes[selectedMode.mode_id];
      if (!renderedMode) return failure("INVALID_MODE_BINDING", [`Selected mode '${selectedMode.mode_id}' is missing from the exact accepted bundle`]);
      node.mode_binding = {
        mode_id: selectedMode.mode_id,
        mode_name: renderedMode.mode_name,
        rendered_body: renderedMode.rendered_body,
      };
    }
    path.push(node);
    for (const pointer of phase.output_pointers) availablePointers.add(pointer);

    if (graph.terminal_phase_ids.includes(currentPhaseId)) {
      if (consumedOutcomes.size !== request.transition_outcomes.length) {
        return failure("UNUSED_TRANSITION_OUTCOME", ["Route request includes a transition outcome after the selected terminal phase"]);
      }
      reachedTerminal = true;
      break;
    }

    const requestedOutcome = outcomeQueues.get(currentPhaseId)?.[occurrenceIndex];
    const condition = requestedOutcome?.condition ?? "ON_SUCCESS";
    if (requestedOutcome) consumedOutcomes.add(requestedOutcome.index);
    const selectedTransitionPredicates = [
      ...graph.transitions.filter((edge) => edge.from_phase === currentPhaseId && edge.condition === condition)
        .flatMap((edge) => edge.guard_predicate ? [edge.guard_predicate] : []),
      ...graph.bypasses.filter((edge) => edge.from_phase === currentPhaseId && edge.condition === condition)
        .map((edge) => edge.guard_predicate),
    ];
    const unavailableTransitionFacts = [...new Set(selectedTransitionPredicates.flatMap((predicate) => unavailablePredicateFields(predicate, availablePointers)))];
    if (unavailableTransitionFacts.length > 0) {
      return failure("UNRESOLVED_GUARD_CONTEXT", [`Branches from phase '${currentPhaseId}' depend on facts unavailable on the selected path: ${unavailableTransitionFacts.join(", ")}`]);
    }
    const selection = chooseEdge(graph, currentPhaseId, condition, guardContext);
    if (selection.error) {
      const reason = selection.error.includes("More than one") ? "AMBIGUOUS_THREAD_ROUTE" : "UNRESOLVED_GUARD_CONTEXT";
      return failure(reason, [selection.error]);
    }
    const selected = selection.edge;
    if (!selected) return failure("NO_DECLARED_THREAD_BRANCH", ["No declared route branch satisfies '" + condition + "' from phase '" + currentPhaseId + "'"]);
    if (!phaseById.has(selected.target_phase)) return failure("INVALID_THREAD_ROUTE", ["Selected branch targets missing phase '" + selected.target_phase + "'"]);
    if (selected.kind === "bypass") {
      for (const skippedPhaseId of selected.bypassed_phase_ids) {
        const skipped = phaseById.get(skippedPhaseId);
        if (!skipped) return failure("INVALID_THREAD_ROUTE", ["Selected bypass references missing phase '" + skippedPhaseId + "'"]);
        if (!skipped.gate?.mandatory) continue;
        if (!skipped.gate.not_applicable_when || !selected.guard_predicate ||
          !canonicalEqual(skipped.gate.not_applicable_when, selected.guard_predicate)) {
          return failure("MANDATORY_GATE_BYPASS", ["Bypass cannot skip mandatory gate phase '" + skippedPhaseId + "' without the exact gate non-applicability guard"]);
        }
        const unavailableGateFacts = unavailablePredicateFields(skipped.gate.not_applicable_when, availablePointers);
        if (unavailableGateFacts.length > 0 || evaluateGuard(skipped.gate.not_applicable_when, guardContext) !== true) {
          return failure("MANDATORY_GATE_BYPASS", [`Bypass cannot skip mandatory gate phase '${skippedPhaseId}' because its non-applicability condition is not available and true on the selected path`]);
        }
      }
    }

    if (condition === "ON_CHECKPOINT_RECOVERY") {
      const rule = graph.recovery_loops.find((item) => item.from_phase === currentPhaseId && item.target_phase === selected.target_phase);
      if (!rule) return failure("UNDECLARED_RECOVERY", ["Checkpoint recovery has no matching bounded recovery rule"]);
      const iteration = (recoveryCounts.get(rule.recovery_id) ?? 0) + 1;
      if (iteration > rule.max_iterations) return failure("RECOVERY_BOUND_EXCEEDED", ["Recovery '" + rule.recovery_id + "' exceeds its accepted iteration limit"]);
      recoveryCounts.set(rule.recovery_id, iteration);
      recoveryRequirements.push({
        recovery_id: rule.recovery_id,
        from_phase: rule.from_phase,
        target_phase: rule.target_phase,
        iteration,
        max_iterations: rule.max_iterations,
        progress_condition: rule.progress_condition,
        checkpoint_required: rule.checkpoint_required,
      });
    }
    node.edge = selected;
    currentPhaseId = selected.target_phase;
  }
  if (!reachedTerminal) return failure("ROUTE_STEP_LIMIT", ["No terminal Thread route was found within the recovery bounds"]);
  const unavailableGuardFacts = Object.keys(request.guard_context).filter((field) => !availablePointers.has(field));
  if (unavailableGuardFacts.length > 0) {
    return failure("UNBOUND_GUARD_CONTEXT", [`Guard facts are not produced or supplied on the selected path: ${unavailableGuardFacts.join(", ")}`]);
  }

  const aliasToPhase = new Map(path.map((item) => [item.alias, item.phase_id]));
  const phaseToAlias = new Map<string, string>();
  for (const occurrence of path) {
    if (!phaseToAlias.has(occurrence.phase_id)) phaseToAlias.set(occurrence.phase_id, occurrence.alias);
  }
  const aliasToBundle = new Map<string, string>();
  const phasesForPlanner: Array<Record<string, unknown>> = [];
  const bypassesForPlanner: Array<Record<string, unknown>> = [];
  const appendGate = (phaseId: string): Record<string, unknown> | undefined => {
    const phase = phaseById.get(phaseId)!;
    if (!phase.gate?.mandatory) return undefined;
    let applicability: "applicable" | "not_applicable" = "applicable";
    if (phase.gate.not_applicable_when) {
      const evaluation = evaluateGuard(phase.gate.not_applicable_when, guardContext);
      if (evaluation === "unknown") throw new Error("UNRESOLVED_GATE_CONTEXT: Gate applicability for phase '" + phaseId + "' is unknown");
      if (evaluation) applicability = "not_applicable";
    }
    return { kind: phase.gate.kind, applicability };
  };

  try {
    for (let index = 0; index < path.length; index += 1) {
      const occurrence = path[index]!;
      const phase = phaseById.get(occurrence.phase_id)!;
      const activeSkill = catalog.skills.find((skill) => skill.bundle_ref === phase.active_bundle_ref);
      if (!activeSkill) return failure("INELIGIBLE_PHASE_BUNDLE", ["Selected Thread phase '" + phase.phase_id + "' has no eligible bundle entry"]);
      const phaseSkillId = "thread-phase-skill:" + occurrence.alias;
      aliasToBundle.set(phaseSkillId, activeSkill.bundle_ref);
      const next = path[index + 1];
      const gate = appendGate(occurrence.phase_id);
      phasesForPlanner.push({
        id: occurrence.alias,
        name: phase.name,
        description: phase.description,
        active_micro_skill_id: phaseSkillId,
        evidentiary_rung: phase.evidentiary_rung,
        input_pointers: phase.input_pointers,
        output_pointers: phase.output_pointers,
        ...(phase.context_fallbacks ? { context_fallbacks: phase.context_fallbacks } : {}),
        ...(gate ? { gate } : {}),
        transitions: occurrence.edge?.kind === "transition" && next ? [{
          target_phase: next.alias,
          condition: "ON_SUCCESS",
          required_output_pointers: occurrence.edge.required_output_pointers,
        }] : [],
        invariants: [],
      });
      if (occurrence.edge?.kind === "bypass" && next) {
        const skippedAliases = occurrence.edge.bypassed_phase_ids.map((skippedPhaseId, skippedIndex) => {
          const alias = "thread-route-bypass-" + index + "-" + skippedIndex;
          aliasToPhase.set(alias, skippedPhaseId);
          const skipped = phaseById.get(skippedPhaseId)!;
          const skippedGate = appendGate(skippedPhaseId);
          phasesForPlanner.push({
            id: alias,
            name: skipped.name,
            description: skipped.description,
            active_micro_skill_id: skipped.active_bundle_ref,
            evidentiary_rung: skipped.evidentiary_rung,
            input_pointers: skipped.input_pointers,
            output_pointers: skipped.output_pointers,
            ...(skippedGate ? { gate: skippedGate } : {}),
            transitions: [],
            invariants: [],
          });
          return alias;
        });
        bypassesForPlanner.push({
          from_phase: occurrence.alias,
          target_phase: next.alias,
          condition: "ON_SUCCESS",
          required_output_pointers: occurrence.edge.required_output_pointers,
          bypassed_phase_ids: skippedAliases,
        });
      }
    }
  } catch (error) {
    return failure("UNRESOLVED_GATE_CONTEXT", [error instanceof Error ? error.message : String(error)]);
  }

  const manifest = {
    version: "thread-v3-candidate",
    schema_revision: "2.0.0",
    last_reweaved_at: graph.created_at,
    entry_phase_id: path[0]!.alias,
    phases: phasesForPlanner,
    bypasses: bypassesForPlanner,
    provenance_digests: {},
  };
  const pointerTypeSet = new Set<string>(CONTEXT_POINTER_TYPES);
  const routeSkillFromCatalog = (skill: AcceptedThreadNavigationCatalog["skills"][number], id = skill.bundle_ref) => {
    const phaseInputs = graph.phases
      .filter((phase) => phase.active_bundle_ref === skill.bundle_ref)
      .flatMap((phase) => phase.input_pointers);
    const phaseOutputs = graph.phases
      .filter((phase) => phase.active_bundle_ref === skill.bundle_ref)
      .flatMap((phase) => phase.output_pointers);
    const inputTypes = [...new Set([
      ...Object.keys(skill.typed_contracts.inputs).filter((type) => pointerTypeSet.has(type)),
      ...phaseInputs.filter((type) => pointerTypeSet.has(type)),
    ])];
    const outputTypes = [...new Set([
      ...Object.keys(skill.typed_contracts.outputs).filter((type) => pointerTypeSet.has(type)),
      ...phaseOutputs.filter((type) => pointerTypeSet.has(type)),
    ])];
    return {
      id,
      gate_approved: !unavailableBundle(skill.bundle_ref),
      task_capabilities: skill.task_capabilities.filter((capability) => !capability.startsWith("master-phase:")),
      gate_kinds: graph.phases.flatMap((phase) =>
        phase.active_bundle_ref === skill.bundle_ref && phase.gate?.mandatory ? [phase.gate.kind] : [],
      ),
      standalone: !graph.phases.some((phase) => phase.active_bundle_ref === skill.bundle_ref),
      dependencies: skill.dependencies.map((dependency) => ({
        id: dependency.target_bundle_ref,
        kind: dependency.kind,
        required: dependency.required,
        ...(dependency.invocation_site ? { invocation_phase_id: dependency.invocation_site } : {}),
      })),
      context_in: inputTypes.map((type) => ({ type, required: true })),
      context_out: outputTypes.map((type) => ({ type, required: true })),
    };
  };
  const routeSkills: Array<Record<string, unknown>> = catalog.skills.map((skill) => routeSkillFromCatalog(skill));
  for (const occurrence of path) {
    const phase = phaseById.get(occurrence.phase_id)!;
    const skill = catalog.skills.find((candidate) => candidate.bundle_ref === phase.active_bundle_ref)!;
    const phaseSkillId = "thread-phase-skill:" + occurrence.alias;
    const routeSkill = routeSkillFromCatalog(skill, phaseSkillId);
    routeSkill.context_in = phase.input_pointers
      .filter((type) => pointerTypeSet.has(type))
      .map((type) => ({ type, required: true }));
    routeSkill.context_out = phase.output_pointers
      .filter((type) => pointerTypeSet.has(type))
      .map((type) => ({ type, required: true }));
    routeSkill.task_capabilities = [...new Set([
      ...routeSkill.task_capabilities,
      "master-phase:" + phase.phase_id,
    ])];
    routeSkill.standalone = false;
    routeSkill.gate_kinds = phase.gate?.mandatory ? [phase.gate.kind] : [];
    routeSkill.dependencies = skill.dependencies.map((dependency) => ({
      id: dependency.target_bundle_ref,
      kind: dependency.kind,
      required: dependency.required,
      ...(dependency.invocation_site ? {
        invocation_phase_id: dependency.invocation_site === occurrence.phase_id
          ? occurrence.alias
          : phaseToAlias.get(dependency.invocation_site) ?? dependency.invocation_site,
      } : {}),
    }));
    routeSkills.push(routeSkill);
  }
  const task = RouteTaskSchema.safeParse({
    requirements: [...new Set([
      ...request.requirements,
      ...path.map((occurrence) => "master-phase:" + occurrence.phase_id),
    ])],
    context: request.context,
    max_routes: request.max_routes,
    transition_outcomes: [],
  });
  if (!task.success) return failure("INVALID_ROUTE_REQUEST", task.error.issues.map((issue) => issue.message));
  const decision = planTaskRoute(manifest, routeSkills, task.data);
  if (decision.status === "no-route") {
    return { status: "no-route", reason: decision.reason, violations: decision.violations, uncovered_requirements: decision.uncovered_requirements };
  }
  const expectedTransitions = path.slice(0, -1).map((occurrence) => ({
    from_phase_id: occurrence.phase_id,
    target_phase_id: occurrence.edge!.target_phase,
    condition: occurrence.edge!.condition,
    edge_kind: occurrence.edge!.kind,
    required_output_pointers: occurrence.edge!.required_output_pointers,
    bypassed_phase_ids: occurrence.edge!.bypassed_phase_ids,
  }));
  const expectedRouteAliases = path.map((occurrence) => occurrence.alias);
  const enrich = (route: Omit<AcceptedThreadRoute, "workflow_transitions" | "recovery_requirements" | "phase_mode_bindings">): AcceptedThreadRoute => ({
    ...route,
    covered_requirements: route.covered_requirements.filter((requirement) => request.requirements.includes(requirement)),
    phase_ids: route.phase_ids.map((id) => aliasToPhase.get(id) ?? id),
    steps: route.steps.map((step) => ({
      ...step,
      skill_id: aliasToBundle.get(step.skill_id) ?? step.skill_id,
      ...(step.phase_id ? { phase_id: aliasToPhase.get(step.phase_id) ?? step.phase_id } : {}),
      ...(path.find((occurrence) => occurrence.alias === step.phase_id)?.mode_binding
        ? { mode_binding: path.find((occurrence) => occurrence.alias === step.phase_id)!.mode_binding }
        : {}),
    })),
    phase_mode_bindings: path.flatMap((occurrence) => occurrence.mode_binding
      ? [{ phase_id: occurrence.phase_id, ...occurrence.mode_binding }]
      : []),
    transition_path: route.transition_path.map((edge, index) => ({
      ...edge,
      from_phase_id: aliasToPhase.get(edge.from_phase_id) ?? edge.from_phase_id,
      target_phase_id: aliasToPhase.get(edge.target_phase_id) ?? edge.target_phase_id,
      bypassed_phase_ids: edge.bypassed_phase_ids.map((id) => aliasToPhase.get(id) ?? id),
      condition: expectedTransitions[index]?.condition ?? edge.condition,
    })),
    workflow_transitions: expectedTransitions,
    recovery_requirements: recoveryRequirements,
  });
  const routes = decision.status === "routed" ? [decision.route] : decision.routes;
  if (routes.some((route) => route.phase_ids.length !== expectedRouteAliases.length ||
    route.phase_ids.some((phaseId, index) => phaseId !== expectedRouteAliases[index]))) {
    return failure("INCOMPLETE_THREAD_ROUTE", ["Existing route planner did not preserve the complete selected Thread v3 phase path"]);
  }
  if (decision.status === "routed") return { status: "routed", route: enrich(decision.route) };
  return { status: "shortlist", routes: decision.routes.map(enrich) };
  } catch (error) {
    return failure("INVALID_THREAD_ROUTE", [error instanceof Error ? error.message : String(error)]);
  }
}
