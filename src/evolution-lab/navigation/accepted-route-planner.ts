import { z } from "zod";
import { ContextFallbackSchema, ContextPointerTypeSchema } from "../substrate/manifest-schema.js";
import { MasterThreadManifestSchema, MasterThreadManifestV3Schema, type MasterThreadManifestV3 } from "../reconstruction/moirai-schema.js";
import { compileSelectedThread } from "../reconstruction/moirai-engine.js";
import type { ObjectRef } from "../composition/types.js";
import { AcceptedBundleCatalogSchema, type AcceptedBundleCatalog, type AcceptedBundleCatalogEntry } from "./accepted-bundle-catalog.js";
import {
  planTaskRoute,
  RouteTaskSchema,
  type RoutePlanStep,
  type RouteTask,
  type TaskRoute,
  type TaskRouteDecision,
} from "./route-planner.js";
import { canonicalSerialize } from "../composition/canonical-serialization.js";

const CapabilityRequirementSchema = z.object({
  capability_id: z.string().min(1),
  mandatory: z.boolean(),
  applicability_facts: z.record(z.string(), z.unknown()).default({}),
}).strict();

export const AcceptedNavigationTaskSchema = z.object({
  schema_version: z.literal("1.0.0"),
  task_id: z.string().min(1),
  requirements: z.array(CapabilityRequirementSchema).min(1),
  hard_constraints: z.object({
    required_context_inputs: z.array(ContextPointerTypeSchema).default([]),
    required_context_outputs: z.array(ContextPointerTypeSchema).default([]),
    required_dependencies: z.array(z.string().min(1)).default([]),
    required_modes: z.array(z.string().min(1)).default([]),
    runtime_profile: z.string().min(1).optional(),
  }).default({
    required_context_inputs: [],
    required_context_outputs: [],
    required_dependencies: [],
    required_modes: [],
  }),
  host_capabilities: z.array(z.string().min(1)),
  context: z.record(z.string(), z.string()).default({}),
  preferred_modes: z.array(z.string().min(1)).default([]),
  verification_claims: z.array(z.string().min(1)).default([]),
  operation: z.enum(["recommend", "automatic"]).default("recommend"),
  transition_outcomes: z.array(z.object({
    phase_id: z.string().min(1),
    condition: z.enum(["ON_SUCCESS", "ON_FALSIFICATION", "ON_INVARIANT_BREACH", "ON_CHECKPOINT_RECOVERY"]),
  })).default([]),
  facts: z.record(z.string(), z.unknown()).default({}),
  max_routes: z.number().int().min(1).max(32).default(8),
}).strict().superRefine((task, context) => {
  const capabilityIds = task.requirements.map(({ capability_id }) => capability_id);
  if (new Set(capabilityIds).size !== capabilityIds.length) {
    context.addIssue({ code: "custom", path: ["requirements"], message: "Capability requirement IDs must be unique" });
  }
});
export type AcceptedNavigationTask = z.infer<typeof AcceptedNavigationTaskSchema>;

export interface AcceptedRouteStep extends RoutePlanStep {
  bundle_ref: ObjectRef;
  definition_refs: ObjectRef[];
  mode_bindings: Array<{
    mode_ref: ObjectRef;
    bundle_guard: unknown;
    selection_guard?: unknown;
    typed_parameters: Record<string, string>;
  }>;
  source_skill_ids: string[];
  claim_refs: string[];
  asset_refs: string[];
}

export interface AcceptedTaskRoute extends Omit<TaskRoute, "steps"> {
  steps: AcceptedRouteStep[];
  thread_ref: ObjectRef;
  selection_ref: ObjectRef;
  selected_candidate_ref: ObjectRef;
  terminal_phase_id: string;
  recovery_conditions: Array<{
    recovery_id: string;
    from_phase: string;
    target_phase: string;
    max_iterations: number;
    progress_condition: string;
    checkpoint_required: boolean;
  }>;
}

export type AcceptedNavigationRouteDecision =
  | { status: "routed"; route: AcceptedTaskRoute }
  | { status: "shortlist"; routes: AcceptedTaskRoute[] }
  | Extract<TaskRouteDecision, { status: "no-route" }>;

export function planAcceptedNavigationRoute(
  manifestInput: unknown,
  catalogInput: unknown,
  taskInput: unknown,
): AcceptedNavigationRouteDecision {
  const parsedManifest = MasterThreadManifestV3Schema.safeParse(manifestInput);
  if (!parsedManifest.success) {
    return noRoute("INVALID_MANIFEST", parsedManifest.error.issues.map((issue) => issue.message), [], []);
  }
  const parsedCatalog = AcceptedBundleCatalogSchema.safeParse(catalogInput);
  if (!parsedCatalog.success) {
    return noRoute("INVALID_CATALOG", parsedCatalog.error.issues.map((issue) => issue.message), [], []);
  }
  const parsedTask = parseRouteTask(taskInput);
  const acceptedTask = AcceptedNavigationTaskSchema.safeParse(taskInput);
  if (!parsedTask.task) {
    return noRoute("INVALID_TASK", parsedTask.errors, [], []);
  }

  const manifest = parsedManifest.data;
  try {
    compileSelectedThread(manifest);
  } catch (error) {
    return noRoute("INVALID_MANIFEST", [error instanceof Error ? error.message : "Thread reference does not bind its compiled content"], [], []);
  }
  const catalog = parsedCatalog.data;
  const task = parsedTask.task;
  const factsResult = mergeTaskFacts(taskInput, parsedTask.facts);
  if (factsResult.errors.length > 0) return noRoute("INVALID_TASK", factsResult.errors, [], []);
  const threadErrors = validateThreadBindings(manifest, catalog);
  if (threadErrors.length > 0) return noRoute("INVALID_MANIFEST", threadErrors, [], closestBundles(task.requirements, catalog));
  const recoveryErrors = recoveryLimitErrors(manifest, task.transition_outcomes);
  if (recoveryErrors.length > 0) return noRoute("INVALID_ROUTE", recoveryErrors, task.requirements, closestBundles(task.requirements, catalog));

  const guardedManifest = toRouteManifest(manifest, factsResult.facts);
  if (guardedManifest.unresolvedGuards.length > 0) {
    return noRoute(
      "UNRESOLVED_GUARD",
      guardedManifest.unresolvedGuards.map((field) => `Transition guard has unresolved task fact '${field}'`),
      task.requirements,
      closestBundles(task.requirements, catalog),
    );
  }
  const internalTask = RouteTaskSchema.safeParse({
    requirements: [...task.requirements, terminalCapability(manifest)],
    context: task.context,
    transition_outcomes: task.transition_outcomes,
    max_routes: task.max_routes,
  });
  if (!internalTask.success) return noRoute("INVALID_TASK", internalTask.error.issues.map((issue) => issue.message), [], closestBundles(task.requirements, catalog));
  const routeSkills = toRouteSkills(catalog, manifest);
  const result = planTaskRoute(guardedManifest.manifest, routeSkills, internalTask.data);
  if (result.status === "no-route") {
    return result;
  }

  const terminalIds = new Set(manifest.terminal_phase_ids);
  const rawRoutes = result.status === "routed" ? [result.route] : result.routes;
  const violations: string[] = [];
  const acceptedRoutes: AcceptedTaskRoute[] = [];
  for (const route of rawRoutes) {
    const terminalPhaseId = route.phase_ids[route.phase_ids.length - 1];
    if (!terminalPhaseId || !terminalIds.has(terminalPhaseId)) continue;
    const enhanced = enhanceRoute(route, terminalPhaseId, manifest, catalog, factsResult.facts);
    if (enhanced.errors.length > 0) violations.push(...enhanced.errors);
    else if (acceptedTask.success) {
      const constraintErrors = validateAcceptedRouteConstraints(enhanced.route!, acceptedTask.data, catalog, manifest);
      if (constraintErrors.length > 0) violations.push(...constraintErrors);
      else acceptedRoutes.push(enhanced.route!);
    } else acceptedRoutes.push(enhanced.route!);
  }
  const uniqueRoutes = dedupeRoutes(acceptedRoutes);
  if (uniqueRoutes.length === 0) {
    return noRoute(
      violations.length > 0 ? "INVALID_ROUTE" : "INCOMPLETE_TASK_COVERAGE",
      violations.length > 0 ? [...new Set(violations)] : ["No complete declared route reaches a Thread terminal phase"],
      task.requirements,
      closestBundles(task.requirements, catalog),
    );
  }
  if (uniqueRoutes.length === 1) return { status: "routed", route: uniqueRoutes[0]! };
  return { status: "shortlist", routes: uniqueRoutes.slice(0, task.max_routes) };
}

function parseRouteTask(value: unknown): {
  task?: RouteTask;
  errors: string[];
  facts: Record<string, unknown>;
} {
  const accepted = AcceptedNavigationTaskSchema.safeParse(value);
  if (accepted.success) {
    return {
      task: {
        requirements: accepted.data.requirements.filter(({ mandatory }) => mandatory).map(({ capability_id }) => capability_id)
          .concat(accepted.data.requirements.some(({ mandatory }) => mandatory) ? [] : accepted.data.requirements.map(({ capability_id }) => capability_id)),
        context: accepted.data.context,
        transition_outcomes: accepted.data.transition_outcomes,
        max_routes: accepted.data.max_routes,
      },
      errors: [],
      facts: accepted.data.facts,
    };
  }
  const routeTask = RouteTaskSchema.safeParse(value);
  if (!routeTask.success) return { errors: accepted.error.issues.map((issue) => issue.message), facts: {} };
  return {
    task: routeTask.data,
    errors: [],
    facts: value && typeof value === "object" && "facts" in value && isRecord((value as Record<string, unknown>).facts)
      ? (value as Record<string, unknown>).facts as Record<string, unknown>
      : {},
  };
}

function mergeTaskFacts(taskInput: unknown, explicitFacts: Record<string, unknown>): { facts: Record<string, unknown>; errors: string[] } {
  const facts = { ...explicitFacts };
  if (taskInput && typeof taskInput === "object") {
    const parsed = AcceptedNavigationTaskSchema.safeParse(taskInput);
    if (parsed.success) {
      for (const { applicability_facts } of parsed.data.requirements) {
        for (const [key, value] of Object.entries(applicability_facts)) {
          if (!mergeFact(facts, key, value)) return { facts, errors: [`Conflicting task applicability fact '${key}'`] };
        }
      }
      for (const [key, value] of Object.entries(parsed.data.context)) {
        if (!mergeFact(facts, key, value)) return { facts, errors: [`Conflicting task context fact '${key}'`] };
      }
    }
  }
  return { facts, errors: [] };
}

function mergeFact(facts: Record<string, unknown>, key: string, value: unknown): boolean {
  if (Object.hasOwn(facts, key) && canonicalSerialize(facts[key]) !== canonicalSerialize(value)) return false;
  facts[key] = value;
  return true;
}

function validateThreadBindings(thread: MasterThreadManifestV3, catalog: AcceptedBundleCatalog): string[] {
  const errors: string[] = [];
  if (!sameRef(catalog.selection_ref, thread.selection_ref)) {
    errors.push("Accepted catalog selection reference does not match the selected Thread");
  }
  if (!sameRef(catalog.selected_candidate_ref, thread.selected_candidate_ref)) {
    errors.push("Accepted catalog candidate reference does not match the selected Thread");
  }
  if (canonicalSerialize(catalog.thread_evidence) !== canonicalSerialize(thread.evidence_vector)) {
    errors.push("Accepted catalog workflow evidence does not match the selected Thread evidence vector");
  }
  const bundleById = new Map(catalog.bundles.map((bundle) => [bundle.bundle_ref.id, bundle] as const));
  const phaseIds = new Set(thread.phases.map((phase) => phase.phase_id));
  const terminalIds = new Set(thread.terminal_phase_ids);
  const privateCapability = terminalCapability(thread);
  for (const bundle of catalog.bundles) {
    if (bundle.bundle_ref.id.startsWith("__ariadne_thread_phase__:")) {
      errors.push(`Accepted bundle '${bundle.bundle_ref.id}' conflicts with the private Thread phase namespace`);
    }
    if (bundle.task_capabilities.includes(privateCapability)) {
      errors.push(`Accepted bundle '${bundle.bundle_ref.id}' declares a private Thread terminal capability`);
    }
  }
  for (const phase of thread.phases) {
    const bundle = bundleById.get(phase.bundle_ref.id);
    if (!bundle || !sameRef(bundle.bundle_ref, phase.bundle_ref)) {
      errors.push(`Thread phase '${phase.phase_id}' references missing or stale bundle '${phase.bundle_ref.id}'`);
      continue;
    }
    for (const pointer of [...phase.input_pointers, ...phase.output_pointers]) {
      if (!ContextPointerTypeSchema.safeParse(pointer).success) errors.push(`Thread phase '${phase.phase_id}' references unknown context pointer '${pointer}'`);
    }
    for (const [pointer, fallback] of Object.entries(phase.context_fallbacks ?? {})) {
      if (!ContextPointerTypeSchema.safeParse(pointer).success || !ContextFallbackSchema.safeParse(fallback).success) {
        errors.push(`Thread phase '${phase.phase_id}' has invalid context fallback '${pointer}'`);
      }
    }
    const knownClaims = new Set([
      ...(bundle.definition.evaluation_claims ?? []),
      ...bundle.verification_evidence.map(({ claim_id }) => claim_id),
      ...thread.evidence_vector
        .filter((evidence) => evidence.scope.kind === "whole-workflow" || evidence.scope.phase_id === phase.phase_id)
        .map(({ claim_ref }) => claim_ref),
    ]);
    for (const claimRef of phase.claim_refs) {
      if (!knownClaims.has(claimRef)) errors.push(`Thread phase '${phase.phase_id}' references unknown claim '${claimRef}'`);
    }
    for (const definitionRef of phase.definition_refs) {
      const suffix = refSuffix(definitionRef, bundle.bundle_ref.id, "BundleDefinition", bundle.bundle_ref.revision);
      if (!suffix || !Object.hasOwn(bundle.compiled_bundle.canonical_bodies, suffix)) {
        errors.push(`Thread phase '${phase.phase_id}' references missing bundle definition '${definitionRef.id}'`);
      }
    }
    for (const binding of phase.mode_bindings) {
      const suffix = refSuffix(binding.mode_ref, bundle.bundle_ref.id, "BundleMode", bundle.bundle_ref.revision);
      const mode = suffix ? bundle.compiled_bundle.rendered_modes[suffix] : undefined;
      if (!mode) {
        errors.push(`Thread phase '${phase.phase_id}' references missing bundle mode '${binding.mode_ref.id}'`);
        continue;
      }
      if (canonicalSerialize(binding.bundle_guard) !== canonicalSerialize(mode.predicate)) {
        errors.push(`Thread phase '${phase.phase_id}' has a bundle guard that does not match mode '${binding.mode_ref.id}'`);
      }
      if (canonicalSerialize(binding.typed_parameters) !== canonicalSerialize(mode.typed_parameters)) {
        errors.push(`Thread phase '${phase.phase_id}' has parameters that do not match mode '${binding.mode_ref.id}'`);
      }
    }
  }
  for (const terminal of terminalIds) {
    if (!phaseIds.has(terminal)) errors.push(`Thread terminal '${terminal}' is not a declared phase`);
    if (thread.transitions.some((edge) => edge.from_phase === terminal) ||
        thread.bypasses.some((edge) => edge.from_phase === terminal) ||
        thread.recovery_loops.some((edge) => edge.from_phase === terminal)) {
      errors.push(`Thread terminal phase '${terminal}' declares an outgoing route`);
    }
  }
  for (const edge of [...thread.transitions, ...thread.bypasses]) {
    const source = thread.phases.find((phase) => phase.phase_id === edge.from_phase);
    if (!source) continue;
    for (const pointer of edge.required_output_pointers) {
      if (!source.output_pointers.includes(pointer)) errors.push(`Thread edge '${edge.from_phase}->${edge.target_phase}' requires undeclared output '${pointer}'`);
    }
  }
  for (const edge of [...thread.transitions, ...thread.bypasses]) {
    if (edge.condition === "ON_CHECKPOINT_RECOVERY" && !thread.recovery_loops.some((loop) =>
      loop.from_phase === edge.from_phase && loop.target_phase === edge.target_phase,
    )) {
      errors.push(`Checkpoint transition '${edge.from_phase}->${edge.target_phase}' has no bounded recovery declaration`);
    }
  }
  for (const loop of thread.recovery_loops) {
    if (loop.max_iterations < 1 || !loop.progress_condition.trim()) errors.push(`Recovery loop '${loop.recovery_id}' has no valid progress bound`);
  }
  return [...new Set(errors)];
}

function toRouteManifest(
  thread: MasterThreadManifestV3,
  facts: Record<string, unknown>,
): { manifest: ReturnType<typeof MasterThreadManifestSchema.parse>; unresolvedGuards: string[] } {
  const unresolvedGuards = new Set<string>();
  const transitionsByPhase = new Map<string, Array<{ target_phase: string; condition: string; required_output_pointers: string[] }>>();
  for (const edge of thread.transitions) {
    if (edge.guard_predicate) {
      const guard = evaluatePredicate(edge.guard_predicate, facts);
      if (guard === false) continue;
      if (guard === "unknown") {
        collectUnknownFields(edge.guard_predicate, facts, unresolvedGuards);
        continue;
      }
    }
    transitionsByPhase.set(edge.from_phase, [
      ...(transitionsByPhase.get(edge.from_phase) ?? []),
      { target_phase: edge.target_phase, condition: edge.condition, required_output_pointers: edge.required_output_pointers },
    ]);
  }
  const bypasses = [] as Array<{
    from_phase: string;
    target_phase: string;
    condition: string;
    required_output_pointers: string[];
    bypassed_phase_ids: string[];
  }>;
  for (const edge of thread.bypasses) {
    const guard = evaluatePredicate(edge.guard_predicate, facts);
    if (guard === false) continue;
    if (guard === "unknown") {
      collectUnknownFields(edge.guard_predicate, facts, unresolvedGuards);
      continue;
    }
    bypasses.push({
      from_phase: edge.from_phase,
      target_phase: edge.target_phase,
      condition: edge.condition,
      required_output_pointers: edge.required_output_pointers,
      bypassed_phase_ids: edge.bypassed_phase_ids,
    });
  }
  for (const loop of thread.recovery_loops) {
    transitionsByPhase.set(loop.from_phase, [
      ...(transitionsByPhase.get(loop.from_phase) ?? []),
      { target_phase: loop.target_phase, condition: "ON_CHECKPOINT_RECOVERY", required_output_pointers: [] },
    ]);
  }
  const phases = thread.phases.map((phase) => ({
    id: phase.phase_id,
    name: phase.name,
    description: phase.description,
    active_micro_skill_id: phaseSkillId(phase.phase_id),
    evidentiary_rung: 1,
    input_pointers: phase.input_pointers,
    output_pointers: phase.output_pointers,
    context_fallbacks: phase.context_fallbacks,
    gate: phase.gate ? { kind: phase.gate.kind, applicability: phase.gate.mandatory ? "applicable" : "not_applicable" } : undefined,
    transitions: transitionsByPhase.get(phase.phase_id) ?? [],
    invariants: [],
  }));
  const manifest = MasterThreadManifestSchema.parse({
    version: "thread-v3-route-adapter",
    schema_revision: "2.0.0",
    last_reweaved_at: "2000-01-01T00:00:00.000Z",
    entry_phase_id: thread.entry_phase_id,
    phases,
    bypasses,
    provenance_digests: Object.fromEntries(phases.map((phase) => [phase.id, {
      active_skill_id: phase.active_micro_skill_id,
      canonical_ast_hash: "internal-route-adapter",
      source_commit_sha: "internal-route-adapter",
    }])),
  });
  return { manifest, unresolvedGuards: [...unresolvedGuards].sort((left, right) => left.localeCompare(right)) };
}

function toRouteSkills(catalog: AcceptedBundleCatalog, thread: MasterThreadManifestV3) {
  const phaseIds = new Set(thread.phases.map((phase) => phase.phase_id));
  const terminalIds = new Set(thread.terminal_phase_ids);
  const phaseBundleIds = new Set(thread.phases.map((phase) => phase.bundle_ref.id));
  const baseSkills = catalog.bundles.map((bundle) => routeSkillForBundle(
    bundle,
    !phaseBundleIds.has(bundle.bundle_ref.id),
    [],
  ));
  const phaseSkills = thread.phases.map((phase) => {
    const bundle = catalog.bundles.find((entry) => entry.bundle_ref.id === phase.bundle_ref.id)!;
    return routeSkillForBundle(
      bundle,
      false,
      phase.gate?.mandatory ? [phase.gate.kind] : [],
      phaseSkillId(phase.phase_id),
      [...phase.input_pointers, ...Object.keys(bundle.definition.typed_contracts.inputs)],
      [...phase.output_pointers, ...Object.keys(bundle.definition.typed_contracts.outputs)],
      terminalIds.has(phase.phase_id) ? [terminalCapability(thread)] : [],
      phaseIds,
    );
  });
  return [...baseSkills, ...phaseSkills];
}

function routeSkillForBundle(
  bundle: AcceptedBundleCatalogEntry,
  standalone: boolean,
  gateKinds: Array<"review" | "validation">,
  id = bundle.bundle_ref.id,
  inputNames: string[] = Object.keys(bundle.definition.typed_contracts.inputs),
  outputNames: string[] = Object.keys(bundle.definition.typed_contracts.outputs),
  extraCapabilities: string[] = [],
  phaseIds = new Set<string>(),
) {
  const inputPointers = [...new Set(inputNames)].filter((name) => ContextPointerTypeSchema.safeParse(name).success);
  const outputPointers = [...new Set(outputNames)].filter((name) => ContextPointerTypeSchema.safeParse(name).success);
  return {
    id,
    gate_approved: bundle.gate_state.status === "passed",
    task_capabilities: [...bundle.task_capabilities, ...extraCapabilities],
    gate_kinds: gateKinds,
    standalone,
    dependencies: bundle.definition.dependencies.map((dependency) => ({
      id: dependency.target_bundle_ref,
      kind: dependency.kind,
      required: dependency.required,
      ...(dependency.invocation_site && phaseIds.has(dependency.invocation_site)
        ? { invocation_phase_id: dependency.invocation_site }
        : {}),
    })),
    context_in: inputPointers.map((type) => ({ type, required: true })),
    context_out: outputPointers.map((type) => ({ type, required: true })),
  };
}

function enhanceRoute(
  route: TaskRoute,
  terminalPhaseId: string,
  thread: MasterThreadManifestV3,
  catalog: AcceptedBundleCatalog,
  facts: Record<string, unknown>,
): { route?: AcceptedTaskRoute; errors: string[] } {
  const errors: string[] = [];
  const bundleById = new Map(catalog.bundles.map((bundle) => [bundle.bundle_ref.id, bundle] as const));
  const phaseById = new Map(thread.phases.map((phase) => [phase.phase_id, phase] as const));
  const steps: AcceptedRouteStep[] = [];
  for (const [stepIndex, step] of route.steps.entries()) {
    const phase = step.phase_id ? phaseById.get(step.phase_id) : undefined;
    const bundle = phase ? bundleById.get(phase.bundle_ref.id) : bundleById.get(step.skill_id);
    if (!bundle) {
      errors.push(`Route step '${step.step_id}' references missing bundle '${step.skill_id}'`);
      continue;
    }
    const modeBindings: AcceptedRouteStep["mode_bindings"] = phase
      ? phase.mode_bindings
      : Object.entries(bundle.compiled_bundle.rendered_modes).map(([modeId, mode]) => ({
        mode_ref: { kind: "BundleMode", id: `${bundle.bundle_ref.id}#${modeId}`, revision: bundle.bundle_ref.revision },
        bundle_guard: mode.predicate,
        typed_parameters: mode.typed_parameters,
      }));
    const applicableModes = modeBindings.filter((binding) => {
      const bundleGuard = evaluatePredicate(binding.bundle_guard, facts);
      const selectionGuard = binding.selection_guard === undefined ? true : evaluatePredicate(binding.selection_guard, facts);
      if (bundleGuard === "unknown" || selectionGuard === "unknown") {
        const missing = new Set<string>();
        if (bundleGuard === "unknown") collectUnknownFields(binding.bundle_guard, facts, missing);
        if (selectionGuard === "unknown") collectUnknownFields(binding.selection_guard, facts, missing);
        errors.push(`Route step '${step.step_id}' has unresolved mode fact(s): ${[...missing].sort().join(", ") || "unknown"}`);
      }
      return bundleGuard === true && selectionGuard === true;
    });
    if (applicableModes.length === 0) errors.push(`Route step '${step.step_id}' has no applicable declared mode`);
    steps.push({
      ...step,
      step_id: `${step.kind}:${phase?.phase_id ?? "standalone"}:${bundle.bundle_ref.id}:${stepIndex + 1}`,
      skill_id: bundle.bundle_ref.id,
      applies_through_skill_id: step.applies_through_skill_id
        ? publicSkillId(step.applies_through_skill_id, thread)
        : undefined,
      bundle_ref: bundle.bundle_ref,
      definition_refs: phase?.definition_refs ?? Object.keys(bundle.compiled_bundle.canonical_bodies).map((key) => ({
        kind: "BundleDefinition", id: `${bundle.bundle_ref.id}#${key}`, revision: bundle.bundle_ref.revision,
      })),
      mode_bindings: applicableModes,
      source_skill_ids: bundle.source_skill_ids,
      claim_refs: phase?.claim_refs ?? (bundle.definition.evaluation_claims ?? []),
      asset_refs: bundle.compiled_bundle.localized_assets.map((asset) => asset.asset_ref),
    });
  }
  if (errors.length > 0) return { errors: [...new Set(errors)] };
  const selectedTransitions = route.transition_path.map((step) => ({
    from_phase: step.from_phase_id,
    target_phase: step.target_phase_id,
    condition: step.condition,
  }));
  const recoveryConditions = thread.recovery_loops.filter((loop) => selectedTransitions.some((step) =>
    step.from_phase === loop.from_phase && step.target_phase === loop.target_phase && step.condition === "ON_CHECKPOINT_RECOVERY",
  ));
  return {
    errors: [],
    route: {
      ...route,
      covered_requirements: route.covered_requirements.filter((requirement) => requirement !== terminalCapability(thread)),
      rationale: [
        `Covers all task requirements: ${route.covered_requirements.filter((requirement) => requirement !== terminalCapability(thread)).join(", ")}`,
        `Follows declared phase sequence: ${route.phase_ids.join(" → ")}`,
        ...(route.required_gates.length > 0 ? [`Retains applicable gates: ${route.required_gates.join(", ")}`] : []),
        ...(route.transition_path.some((edge) => edge.bypassed_phase_ids.length > 0)
          ? ["Uses only bypasses declared by the Thread v3 graph"]
          : []),
        ...(route.steps.some((step) => step.kind === "standalone") ? ["Adds eligible standalone bundles"] : []),
      ],
      steps,
      thread_ref: thread.thread_ref,
      selection_ref: thread.selection_ref,
      selected_candidate_ref: thread.selected_candidate_ref,
      terminal_phase_id: terminalPhaseId,
      recovery_conditions: recoveryConditions,
    },
  };
}

function phaseSkillId(phaseId: string): string {
  return `__ariadne_thread_phase__:${phaseId}`;
}

function terminalCapability(thread: MasterThreadManifestV3): string {
  return `__ariadne_terminal__:${thread.thread_ref.revision}`;
}

function publicSkillId(skillId: string, thread: MasterThreadManifestV3): string {
  const prefix = "__ariadne_thread_phase__:";
  if (!skillId.startsWith(prefix)) return skillId;
  const phaseId = skillId.slice(prefix.length);
  return thread.phases.find((phase) => phase.phase_id === phaseId)?.bundle_ref.id ?? skillId;
}

function evaluatePredicate(node: unknown, facts: Record<string, unknown>): boolean | "unknown" {
  if (!node || typeof node !== "object" || !("kind" in node)) return "unknown";
  const predicate = node as Record<string, unknown>;
  const field = typeof predicate.field === "string" ? predicate.field : undefined;
  switch (predicate.kind) {
    case "constant": return typeof predicate.value === "boolean" ? predicate.value : "unknown";
    case "field_exists": return field ? Object.hasOwn(facts, field) : "unknown";
    case "equals": return field && Object.hasOwn(facts, field) ? facts[field] === predicate.value : "unknown";
    case "in": return field && Object.hasOwn(facts, field) && Array.isArray(predicate.values)
      ? predicate.values.includes(facts[field])
      : "unknown";
    case "and": {
      if (!Array.isArray(predicate.children)) return "unknown";
      const results = predicate.children.map((child) => evaluatePredicate(child, facts));
      if (results.includes(false)) return false;
      return results.includes("unknown") ? "unknown" : true;
    }
    case "or": {
      if (!Array.isArray(predicate.children)) return "unknown";
      const results = predicate.children.map((child) => evaluatePredicate(child, facts));
      if (results.includes(true)) return true;
      return results.includes("unknown") ? "unknown" : false;
    }
    case "not": {
      const value = evaluatePredicate(predicate.child, facts);
      return value === "unknown" ? value : !value;
    }
    default: return "unknown";
  }
}

function collectUnknownFields(node: unknown, facts: Record<string, unknown>, target: Set<string>): void {
  if (!node || typeof node !== "object" || !("kind" in node)) return;
  const predicate = node as Record<string, unknown>;
  if (typeof predicate.field === "string" && !Object.hasOwn(facts, predicate.field)) target.add(predicate.field);
  if (Array.isArray(predicate.children)) for (const child of predicate.children) collectUnknownFields(child, facts, target);
  if (predicate.child) collectUnknownFields(predicate.child, facts, target);
}

function recoveryLimitErrors(
  thread: MasterThreadManifestV3,
  outcomes: RouteTask["transition_outcomes"],
): string[] {
  const errors: string[] = [];
  for (const recovery of thread.recovery_loops) {
    const requested = outcomes.filter((outcome) => outcome.phase_id === recovery.from_phase && outcome.condition === "ON_CHECKPOINT_RECOVERY").length;
    if (requested > recovery.max_iterations) errors.push(`Recovery loop '${recovery.recovery_id}' exceeds its ${recovery.max_iterations} iteration limit`);
  }
  return errors;
}

function validateAcceptedRouteConstraints(
  route: AcceptedTaskRoute,
  task: AcceptedNavigationTask,
  catalog: AcceptedBundleCatalog,
  thread: MasterThreadManifestV3,
): string[] {
  const errors: string[] = [];
  const bundleById = new Map(catalog.bundles.map((bundle) => [bundle.bundle_ref.id, bundle] as const));
  const selectedBundleIds = new Set(route.steps.map((step) => step.bundle_ref.id));
  const inputPointers = new Set(route.steps.flatMap((step) => {
    const bundle = bundleById.get(step.bundle_ref.id);
    return [
      ...(bundle ? Object.keys(bundle.definition.typed_contracts.inputs) : []),
      ...(step.phase_id ? thread.phases.find((phase) => phase.phase_id === step.phase_id)?.input_pointers ?? [] : []),
    ];
  }));
  const outputPointers = new Set(route.steps.flatMap((step) => {
    const bundle = bundleById.get(step.bundle_ref.id);
    return [
      ...(bundle ? Object.keys(bundle.definition.typed_contracts.outputs) : []),
      ...(step.phase_id ? thread.phases.find((phase) => phase.phase_id === step.phase_id)?.output_pointers ?? [] : []),
    ];
  }));
  const availableModes = new Set(route.steps.flatMap((step) => step.mode_bindings.flatMap(({ mode_ref }) => {
    const suffix = mode_ref.id.slice(mode_ref.id.indexOf("#") + 1);
    return [mode_ref.id, suffix];
  })));
  const requiredDependencies = new Set(route.steps.flatMap((step) =>
    (bundleById.get(step.bundle_ref.id)?.definition.dependencies ?? []).map(({ target_bundle_ref }) => target_bundle_ref),
  ));
  for (const pointer of task.hard_constraints.required_context_inputs) {
    if (!inputPointers.has(pointer)) errors.push(`Route does not declare required context input '${pointer}'`);
  }
  for (const pointer of task.hard_constraints.required_context_outputs) {
    if (!outputPointers.has(pointer)) errors.push(`Route does not declare required context output '${pointer}'`);
  }
  for (const dependency of task.hard_constraints.required_dependencies) {
    if (!requiredDependencies.has(dependency) && !selectedBundleIds.has(dependency)) {
      errors.push(`Route does not include required dependency '${dependency}'`);
    }
  }
  for (const mode of task.hard_constraints.required_modes) {
    if (!availableModes.has(mode)) errors.push(`Route does not include required mode '${mode}'`);
  }
  for (const step of route.steps) {
    const bundle = bundleById.get(step.bundle_ref.id);
    if (!bundle) continue;
    const missingHostCapabilities = [
      ...(bundle.definition.runtime_requirements?.required_bins ?? []),
      ...bundle.compiled_bundle.package_dependencies,
    ].filter((capability) => !task.host_capabilities.includes(capability));
    if (missingHostCapabilities.length > 0) {
      errors.push(`Route step '${step.step_id}' requires unavailable host capabilities: ${[...new Set(missingHostCapabilities)].sort().join(", ")}`);
    }
    const profiles = bundle.definition.runtime_requirements?.target_profiles ?? [];
    if (task.hard_constraints.runtime_profile && profiles.length > 0 && !profiles.includes(task.hard_constraints.runtime_profile)) {
      errors.push(`Route step '${step.step_id}' does not support runtime profile '${task.hard_constraints.runtime_profile}'`);
    }
  }
  for (const recovery of thread.recovery_loops) {
    const traversals = route.transition_path.filter((transition) =>
      transition.from_phase_id === recovery.from_phase && transition.target_phase_id === recovery.target_phase &&
      transition.condition === "ON_CHECKPOINT_RECOVERY",
    ).length;
    if (traversals > recovery.max_iterations) {
      errors.push(`Route exceeds recovery loop '${recovery.recovery_id}' iteration limit ${recovery.max_iterations}`);
    }
  }
  return [...new Set(errors)];
}

function refSuffix(ref: ObjectRef, bundleId: string, kind: string, revision: string): string | undefined {
  if (ref.kind !== kind || ref.revision !== revision) return undefined;
  const prefix = `${bundleId}#`;
  return ref.id.startsWith(prefix) && ref.id.length > prefix.length ? ref.id.slice(prefix.length) : undefined;
}

function sameRef(left: ObjectRef, right: ObjectRef): boolean {
  return left.kind === right.kind && left.id === right.id && left.revision === right.revision;
}

function closestBundles(requirements: string[], catalog: AcceptedBundleCatalog): string[] {
  const missing = new Set(requirements);
  return catalog.bundles
    .map((bundle) => ({
      id: bundle.bundle_ref.id,
      overlap: bundle.task_capabilities.filter((capability) => missing.has(capability)).length,
    }))
    .sort((left, right) => right.overlap - left.overlap || left.id.localeCompare(right.id))
    .slice(0, 5)
    .map(({ id }) => id);
}

function noRoute(
  reason: string,
  violations: string[],
  uncoveredRequirements: string[],
  closestSkillIds: string[],
): AcceptedNavigationRouteDecision {
  return {
    status: "no-route",
    reason,
    violations: [...new Set(violations)],
    uncovered_requirements: [...new Set(uncoveredRequirements)],
    closest_skill_ids: [...new Set(closestSkillIds)],
  };
}

function dedupeRoutes(routes: AcceptedTaskRoute[]): AcceptedTaskRoute[] {
  const seen = new Set<string>();
  return routes.filter((route) => {
    const key = `${route.phase_ids.join("\u0000")}\u0001${route.steps.map(({ skill_id, kind }) => `${kind}:${skill_id}`).join("\u0000")}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((left, right) => left.route_id.localeCompare(right.route_id));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
