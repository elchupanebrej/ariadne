import { z } from "zod";
import {
  ContextInContractSchema,
  ContextOutContractSchema,
  DependencyKindSchema,
  type ContextFallback,
  type ContextPointerType,
} from "../substrate/manifest-schema.js";
import {
  MasterThreadManifestSchema,
  type MasterPhaseDefinition,
  type MasterPathGateKind,
  type TransitionCondition,
} from "../reconstruction/moirai-schema.js";

export const ROUTE_CONFORMANCE_VERSION = "1.0.0";

export const RouteSkillDependencySchema = z.object({
  id: z.string().min(1),
  kind: DependencyKindSchema,
  required: z.boolean().default(true),
  invocation_phase_id: z.string().min(1).optional(),
});
export type RouteSkillDependency = z.infer<typeof RouteSkillDependencySchema>;

export const RouteSkillSchema = z.object({
  id: z.string().min(1),
  gate_approved: z.boolean(),
  task_capabilities: z.array(z.string().min(1)).default([]),
  gate_kinds: z.array(z.enum(["review", "validation"])).default([]),
  standalone: z.boolean().default(true),
  dependencies: z.array(RouteSkillDependencySchema).default([]),
  context_in: z.array(ContextInContractSchema).default([]),
  context_out: z.array(ContextOutContractSchema).default([]),
});
export type RouteSkill = z.infer<typeof RouteSkillSchema>;

export const RouteTransitionOutcomeSchema = z.object({
  phase_id: z.string().min(1),
  condition: z.enum(["ON_SUCCESS", "ON_FALSIFICATION", "ON_INVARIANT_BREACH"]),
});

export const RouteTaskSchema = z.object({
  requirements: z.array(z.string().min(1)).min(1),
  context: z.record(z.string(), z.string()).default({}),
  transition_outcomes: z.array(RouteTransitionOutcomeSchema).default([]),
  max_routes: z.number().int().min(1).max(32).default(8),
});
export type RouteTask = z.infer<typeof RouteTaskSchema>;

type RouteTransitionCondition = TransitionCondition | "ON_CHECKPOINT_RECOVERY";

export interface RouteTransitionStep {
  from_phase_id: string;
  target_phase_id: string;
  condition: RouteTransitionCondition;
  bypassed_phase_ids: string[];
}

export interface RouteContextResolution {
  pointer: ContextPointerType;
  source: "task" | "earlier_step" | "fallback";
  fallback?: ContextFallback;
}

export interface RoutePlanStep {
  step_id: string;
  skill_id: string;
  kind: "phase" | "standalone" | "dependency";
  phase_id?: string;
  dependency_kind?: RouteSkillDependency["kind"];
  applies_through_skill_id?: string;
  context_resolutions: RouteContextResolution[];
}

export interface TaskRoute {
  route_id: string;
  phase_ids: string[];
  steps: RoutePlanStep[];
  transition_path: RouteTransitionStep[];
  covered_requirements: string[];
  required_gates: MasterPathGateKind[];
  rationale: string[];
}

export type TaskRouteDecision =
  | { status: "routed"; route: TaskRoute }
  | { status: "shortlist"; routes: TaskRoute[] }
  | {
      status: "no-route";
      reason: string;
      violations: string[];
      uncovered_requirements: string[];
      closest_skill_ids: string[];
    };

interface RouteEdge {
  from: string;
  target: string;
  condition: TransitionCondition;
  bypassedPhaseIds: string[];
}

interface PhaseOccurrence {
  phase: MasterPhaseDefinition;
}

interface SearchState {
  path: PhaseOccurrence[];
  transitionPath: RouteTransitionStep[];
  consumedOutcomes: number[];
}

interface PlannedNode {
  key: string;
  skill: RouteSkill;
  kind: RoutePlanStep["kind"];
  phaseId?: string;
  phaseDefinition?: MasterPhaseDefinition;
  dependencyKind?: RouteSkillDependency["kind"];
  parentSkillId?: string;
  appliesThroughSkillId?: string;
  position: number;
  coreIndex?: number;
  edges: Set<string>;
  indegree: number;
}

const ROUTE_SEARCH_LIMIT = 512;
const DEPENDENCY_SEARCH_LIMIT = 4096;
const POINTERS = new Set([
  "TASK_PROMPT",
  "DIFF_RANGE",
  "PLAN_POINTER",
  "TARGET_PATHS",
  "WORKTREE_ROOT",
  "DOMAIN_CONTEXT",
]);

/**
 * Compose complete, branch-local routes from a validated Master Thread and an
 * approved skill catalog. The planner returns no route instead of exposing a
 * partial path when any declared contract cannot be satisfied.
 */
export function planTaskRoute(
  manifestInput: unknown,
  catalogInput: unknown,
  taskInput: unknown,
): TaskRouteDecision {
  const violations: string[] = [];
  const parsedManifest = MasterThreadManifestSchema.safeParse(manifestInput);
  if (!parsedManifest.success) {
    return noRoute(
      "INVALID_MANIFEST",
      parsedManifest.error.issues.map((issue) => issue.message),
      [],
      [],
    );
  }

  const parsedTask = RouteTaskSchema.safeParse(taskInput);
  if (!parsedTask.success) {
    return noRoute(
      "INVALID_TASK",
      parsedTask.error.issues.map((issue) => issue.message),
      [],
      [],
    );
  }

  if (!Array.isArray(catalogInput)) {
    return noRoute("INVALID_CATALOG", ["Route skill catalog must be an array"], [], []);
  }

  const catalog: RouteSkill[] = [];
  for (const [index, item] of catalogInput.entries()) {
    const parsed = RouteSkillSchema.safeParse(item);
    if (!parsed.success) {
      violations.push(
        ...parsed.error.issues.map((issue) => `Catalog entry ${index}: ${issue.message}`),
      );
    } else {
      catalog.push(parsed.data);
    }
  }
  if (violations.length > 0) {
    return noRoute("INVALID_CATALOG", violations, [], closestSkills(parsedTask.data.requirements, catalog));
  }

  const skills = new Map<string, RouteSkill>();
  for (const item of catalog) {
    if (skills.has(item.id)) {
      violations.push(`Duplicate route skill ID "${item.id}"`);
    }
    skills.set(item.id, item);
  }
  if (violations.length > 0) {
    return noRoute("INVALID_CATALOG", violations, [], closestSkills(parsedTask.data.requirements, catalog));
  }

  for (const pointer of Object.keys(parsedTask.data.context)) {
    if (!POINTERS.has(pointer)) {
      violations.push(`Task context contains unknown pointer "${pointer}"`);
    }
  }
  const manifest = parsedManifest.data;
  const phaseById = new Map(manifest.phases.map((phase) => [phase.id, phase]));
  for (const outcome of parsedTask.data.transition_outcomes) {
    if (!phaseById.has(outcome.phase_id)) {
      violations.push(`Transition outcome refers to unknown phase "${outcome.phase_id}"`);
    }
  }
  if (violations.length > 0) {
    return noRoute("INVALID_TASK", violations, [], closestSkills(parsedTask.data.requirements, catalog));
  }

  const edgesBySource = new Map<string, RouteEdge[]>();
  for (const phase of manifest.phases) {
    const edges: RouteEdge[] = phase.transitions.map((transition) => ({
      from: phase.id,
      target: transition.target_phase,
      condition: transition.condition,
      bypassedPhaseIds: [],
    }));
    for (const bypass of manifest.bypasses.filter((item) => item.from_phase === phase.id)) {
      const source = phaseById.get(bypass.from_phase)!;
      for (const pointer of bypass.required_output_pointers) {
        if (!source.output_pointers.includes(pointer)) {
          violations.push(
            `Bypass from "${phase.id}" requires undeclared output "${pointer}"`,
          );
        }
      }
      edges.push({
        from: bypass.from_phase,
        target: bypass.target_phase,
        condition: bypass.condition,
        bypassedPhaseIds: bypass.bypassed_phase_ids,
      });
    }
    edgesBySource.set(phase.id, edges);
  }
  if (violations.length > 0) {
    return noRoute("INVALID_MANIFEST", violations, [], closestSkills(parsedTask.data.requirements, catalog));
  }

  const requiredGatePhases = manifest.phases.filter(
    (phase) => phase.gate && phase.gate.applicability !== "not_applicable",
  );
  const requiredGatePhaseIds = new Set(requiredGatePhases.map((phase) => phase.id));
  const requiredGateKinds = new Set(requiredGatePhases.map((phase) => phase.gate!.kind));
  const outcomeQueues = new Map<string, TransitionCondition[]>();
  const outcomeIndexes = new Map<string, number[]>();
  for (const [index, item] of parsedTask.data.transition_outcomes.entries()) {
    outcomeQueues.set(item.phase_id, [...(outcomeQueues.get(item.phase_id) ?? []), item.condition]);
    outcomeIndexes.set(item.phase_id, [...(outcomeIndexes.get(item.phase_id) ?? []), index]);
  }
  const maxVisitsPerPhase = Math.max(1, parsedTask.data.transition_outcomes.length + 1);
  const routeCandidates: TaskRoute[] = [];
  let searchSteps = 0;
  let sawGateGap = false;
  let sawCoverageGap: string[] = [];
  let sawRouteContractErrors: string[] = [];

  const visit = (state: SearchState, visits: Map<string, number>): void => {
    if (searchSteps++ >= ROUTE_SEARCH_LIMIT) return;
    const current = state.path[state.path.length - 1]!;
    const visitedGates = new Set(
      state.path
        .filter((occurrence) => requiredGatePhaseIds.has(occurrence.phase.id))
        .map((occurrence) => occurrence.phase.id),
    );
    const phaseSkillResult = skillsForPath(state.path, skills);
    if (phaseSkillResult.violations.length > 0) {
      sawRouteContractErrors.push(...phaseSkillResult.violations);
      return;
    }

    const requiredClosure = collectRequiredDependencyClosure(phaseSkillResult.skills, skills);
    if (requiredClosure.violations.length > 0) {
      sawRouteContractErrors.push(...requiredClosure.violations);
      return;
    }
    const phaseCapabilities = collectCapabilities(requiredClosure.skills);
    for (const capability of collectPotentialOptionalCapabilities(phaseSkillResult.skills, skills)) {
      phaseCapabilities.add(capability);
    }
    const missingGates = [...requiredGatePhaseIds].filter((id) => !visitedGates.has(id));
    const coverageOptions = findMinimalCoverageSets(
      parsedTask.data.requirements,
      phaseCapabilities,
      catalog,
      skills,
      parsedTask.data.max_routes,
    );
    const outcomesRemain = state.consumedOutcomes.length < parsedTask.data.transition_outcomes.length;
    if (missingGates.length === 0 && coverageOptions.length > 0 && !outcomesRemain) {
      for (const standaloneSkillIds of coverageOptions) {
        const built = buildTaskRoute(
          state,
          standaloneSkillIds,
          requiredClosure.skills,
          skills,
          requiredGateKinds,
          parsedTask.data.requirements,
          parsedTask.data.context,
        );
        if (built.route) routeCandidates.push(built.route);
        else sawRouteContractErrors.push(...built.violations);
      }
      return;
    }

    if (missingGates.length > 0) sawGateGap = true;
    if (coverageOptions.length === 0) {
      sawCoverageGap = parsedTask.data.requirements.filter(
        (requirement) => !phaseCapabilities.has(requirement),
      );
    }

    const phaseOutcomeIndex = state.path.filter((item) => item.phase.id === current.phase.id).length - 1;
    const explicitOutcomes = outcomeQueues.get(current.phase.id) ?? [];
    const explicitCondition = explicitOutcomes[phaseOutcomeIndex];
    const explicitOutcomeIndex = outcomeIndexes.get(current.phase.id)?.[phaseOutcomeIndex];
    const desiredCondition = explicitCondition ?? "ON_SUCCESS";
    const matchingEdges = (edgesBySource.get(current.phase.id) ?? []).filter(
      (edge) => edge.condition === desiredCondition,
    );
    if (matchingEdges.length === 0) {
      if (explicitCondition) {
        sawRouteContractErrors.push(
          `No declared ${explicitCondition} transition from phase "${current.phase.id}"`,
        );
      }
      return;
    }

    for (const edge of matchingEdges) {
      const skippedGates = edge.bypassedPhaseIds.filter((id) => requiredGatePhaseIds.has(id));
      if (skippedGates.length > 0) {
        sawRouteContractErrors.push(
          `Bypass from "${edge.from}" omits applicable gate phase(s): ${skippedGates.join(", ")}`,
        );
        continue;
      }
      const nextVisits = visits.get(edge.target) ?? 0;
      if (nextVisits >= maxVisitsPerPhase) continue;
      const target = phaseById.get(edge.target);
      if (!target) continue;
      const nextConsumed = explicitCondition && explicitOutcomeIndex !== undefined
        ? [...state.consumedOutcomes, explicitOutcomeIndex]
        : state.consumedOutcomes;
      const nextVisitsMap = new Map(visits);
      nextVisitsMap.set(edge.target, nextVisits + 1);
      visit(
        {
          path: [...state.path, { phase: target }],
          transitionPath: [
            ...state.transitionPath,
            {
              from_phase_id: edge.from,
              target_phase_id: edge.target,
              condition: edge.condition,
              bypassed_phase_ids: edge.bypassedPhaseIds,
            },
          ],
          consumedOutcomes: nextConsumed,
        },
        nextVisitsMap,
      );
    }
  };

  const entry = phaseById.get(manifest.entry_phase_id)!;
  visit(
    {
      path: [{ phase: entry }],
      transitionPath: [],
      consumedOutcomes: [],
    },
    new Map([[entry.id, 1]]),
  );

  if (searchSteps >= ROUTE_SEARCH_LIMIT) {
    return noRoute(
      "ROUTE_SEARCH_LIMIT",
      ["Route search reached its fixed bound; no incomplete shortlist was returned"],
      [],
      closestSkills(parsedTask.data.requirements, catalog),
    );
  }

  const uniqueCandidates = new Map<string, TaskRoute>();
  for (const candidate of routeCandidates) {
    const key = `${candidate.phase_ids.join(">")}|${candidate.steps.map((step) => step.skill_id).join(">")}|${candidate.transition_path.map((edge) => edge.condition).join(",")}`;
    if (!uniqueCandidates.has(key)) uniqueCandidates.set(key, candidate);
  }
  const routes = [...uniqueCandidates.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .slice(0, parsedTask.data.max_routes)
    .map(([, route], index) => ({ ...route, route_id: `route-${index + 1}` }));

  if (routes.length === 1) return { status: "routed", route: routes[0]! };
  if (routes.length > 1) return { status: "shortlist", routes };

  const closest = closestSkills(parsedTask.data.requirements, catalog);
  const finalViolations = dedupe([
    ...sawRouteContractErrors,
    ...(sawGateGap ? [`No complete declared route includes every applicable gate phase`] : []),
    ...(sawCoverageGap.length > 0
      ? [`Uncovered task requirement(s): ${sawCoverageGap.join(", ")}`]
      : []),
    ...(searchSteps >= ROUTE_SEARCH_LIMIT ? ["Route search limit reached; no partial route was returned"] : []),
  ]);
  if (finalViolations.length === 0) {
    finalViolations.push("No complete declared route satisfies the task and manifest contracts");
  }
  const reason = sawRouteContractErrors.some((item) => item.includes("context pointer"))
    ? "UNAVAILABLE_CONTEXT"
    : sawRouteContractErrors.some((item) => item.includes("dependency"))
      ? "INVALID_DEPENDENCY"
      : sawGateGap
        ? "UNSATISFIED_GATE"
        : "INCOMPLETE_COVERAGE";
  return noRoute(reason, finalViolations, sawCoverageGap, closest);
}

function skillsForPath(
  path: PhaseOccurrence[],
  skills: Map<string, RouteSkill>,
): { skills: RouteSkill[]; violations: string[] } {
  const resolved: RouteSkill[] = [];
  const violations: string[] = [];
  for (const occurrence of path) {
    const skill = skills.get(occurrence.phase.active_micro_skill_id);
    if (!skill) {
      violations.push(
        `Phase "${occurrence.phase.id}" references missing skill "${occurrence.phase.active_micro_skill_id}"`,
      );
    } else if (!skill.gate_approved) {
      violations.push(
        `Phase "${occurrence.phase.id}" references skill "${skill.id}" that has not passed its gate`,
      );
    } else {
      resolved.push(skill);
    }
  }
  return { skills: resolved, violations };
}

function collectCapabilities(skills: RouteSkill[]): Set<string> {
  return new Set(skills.flatMap((skill) => skill.task_capabilities));
}

function collectRequiredDependencyClosure(
  seeds: RouteSkill[],
  skills: Map<string, RouteSkill>,
): { skills: RouteSkill[]; violations: string[] } {
  const resolved = new Map<string, RouteSkill>();
  const violations: string[] = [];
  const active = new Set<string>();

  const visit = (skill: RouteSkill): void => {
    if (active.has(skill.id)) {
      violations.push(`Micro-skill dependency cycle includes "${skill.id}"`);
      return;
    }
    if (resolved.has(skill.id)) return;
    active.add(skill.id);
    resolved.set(skill.id, skill);
    for (const dependency of skill.dependencies) {
      if (!dependency.required) continue;
      const target = skills.get(dependency.id);
      if (!target) {
        violations.push(`Skill "${skill.id}" requires missing dependency "${dependency.id}"`);
      } else if (!target.gate_approved) {
        violations.push(`Dependency "${dependency.id}" has not passed its gate`);
      } else {
        visit(target);
      }
    }
    active.delete(skill.id);
  };

  for (const seed of seeds) visit(seed);
  return { skills: [...resolved.values()], violations: dedupe(violations) };
}

function collectPotentialOptionalCapabilities(
  seeds: RouteSkill[],
  skills: Map<string, RouteSkill>,
): Set<string> {
  const capabilities = new Set<string>();
  const visited = new Set<string>();
  const visit = (skill: RouteSkill, reachedThroughOptionalDependency = false): void => {
    if (visited.has(skill.id)) return;
    visited.add(skill.id);
    for (const dependency of skill.dependencies) {
      const target = skills.get(dependency.id);
      if (!target || !target.gate_approved) continue;
      const optionalClosure = reachedThroughOptionalDependency || !dependency.required;
      if (optionalClosure) {
        for (const capability of target.task_capabilities) capabilities.add(capability);
      }
      visit(target, optionalClosure);
    }
  };
  for (const seed of seeds) visit(seed);
  return capabilities;
}

function collectDependencyCapabilityClosure(
  seed: RouteSkill,
  skills: Map<string, RouteSkill>,
): Set<string> {
  const capabilities = new Set<string>();
  const visited = new Set<string>();
  const visit = (skill: RouteSkill): void => {
    if (visited.has(skill.id)) return;
    visited.add(skill.id);
    for (const capability of skill.task_capabilities) capabilities.add(capability);
    for (const dependency of skill.dependencies) {
      const target = skills.get(dependency.id);
      if (target?.gate_approved) visit(target);
    }
  };
  visit(seed);
  return capabilities;
}

function findMinimalCoverageSets(
  requirements: string[],
  existingCoverage: Set<string>,
  catalog: RouteSkill[],
  skills: Map<string, RouteSkill>,
  maxResults: number,
): string[][] {
  const uncovered = requirements.filter((requirement) => !existingCoverage.has(requirement));
  if (uncovered.length === 0) return [[]];
  const candidateCapabilities = new Map(
    catalog
      .filter((skill) => skill.gate_approved && skill.standalone)
      .map((skill) => [skill.id, collectDependencyCapabilityClosure(skill, skills)]),
  );
  const candidates = catalog
    .filter(
      (skill) => {
        const capabilities = candidateCapabilities.get(skill.id);
        return capabilities
          ? uncovered.some((capability) => capabilities.has(capability))
          : false;
      },
    )
    .sort((a, b) => a.id.localeCompare(b.id));
  const solutions: string[][] = [];
  let searches = 0;

  const search = (selected: Set<string>): void => {
    if (searches++ >= DEPENDENCY_SEARCH_LIMIT || solutions.length >= maxResults * 8) return;
    const coverage = new Set(existingCoverage);
    for (const candidate of candidates) {
      if (selected.has(candidate.id)) {
        for (const capability of candidateCapabilities.get(candidate.id) ?? []) {
          coverage.add(capability);
        }
      }
    }
    const nextRequirement = uncovered.find((requirement) => !coverage.has(requirement));
    if (!nextRequirement) {
      const ids = [...selected].sort();
      if (
        !solutions.some((existing) => existing.every((id) => ids.includes(id))) &&
        !solutions.some((existing) => ids.every((id) => existing.includes(id)))
      ) {
        solutions.push(ids);
      }
      return;
    }
    for (const candidate of candidates) {
      if (
        !candidateCapabilities.get(candidate.id)?.has(nextRequirement) ||
        selected.has(candidate.id)
      ) continue;
      const next = new Set(selected);
      next.add(candidate.id);
      search(next);
    }
  };

  search(new Set());
  return solutions.slice(0, maxResults);
}

function buildTaskRoute(
  state: SearchState,
  standaloneSkillIds: string[],
  phaseSkills: RouteSkill[],
  skills: Map<string, RouteSkill>,
  requiredGateKinds: Set<MasterPathGateKind>,
  requirements: string[],
  taskContext: Record<string, string>,
): { route?: TaskRoute; violations: string[] } {
  const violations: string[] = [];
  const phaseOccurrences = state.path;
  const phaseIds = phaseOccurrences.map((item) => item.phase.id);
  const firstGateIndex = phaseOccurrences.findIndex(
    (item) => item.phase.gate && item.phase.gate.applicability !== "not_applicable",
  );
  const insertionIndex = firstGateIndex < 0 ? phaseOccurrences.length : firstGateIndex;
  const core: PlannedNode[] = [];
  let coreSequence = 0;
  const addCore = (
    skill: RouteSkill,
    kind: PlannedNode["kind"],
    phaseId?: string,
    phaseDefinition?: MasterPhaseDefinition,
  ): PlannedNode => {
    const node: PlannedNode = {
      key: `core:${coreSequence++}:${skill.id}:${phaseId ?? "standalone"}`,
      skill,
      kind,
      phaseId,
      phaseDefinition,
      position: core.length,
      coreIndex: core.length,
      edges: new Set(),
      indegree: 0,
    };
    core.push(node);
    return node;
  };

  const pathSkillByOccurrence = new Map<string, RouteSkill>();
  for (let index = 0; index < phaseOccurrences.length; index++) {
    if (index === insertionIndex) {
      for (const skillId of standaloneSkillIds) {
        const standalone = skills.get(skillId);
        if (!standalone || !standalone.gate_approved) {
          violations.push(`Standalone skill "${skillId}" is missing or not gate-approved`);
          continue;
        }
        addCore(standalone, "standalone");
      }
    }
    const occurrence = phaseOccurrences[index]!;
    const skill = skills.get(occurrence.phase.active_micro_skill_id);
    if (!skill) continue;
    addCore(skill, "phase", occurrence.phase.id, occurrence.phase);
  }
  if (insertionIndex === phaseOccurrences.length) {
    for (const skillId of standaloneSkillIds) {
      const standalone = skills.get(skillId);
      if (!standalone || !standalone.gate_approved) {
        violations.push(`Standalone skill "${skillId}" is missing or not gate-approved`);
        continue;
      }
      addCore(standalone, "standalone");
    }
  }
  if (violations.length > 0) return { violations };

  const nodes = new Map(core.map((node) => [node.key, node]));
  for (let index = 0; index < core.length - 1; index++) addOrderEdge(core[index]!, core[index + 1]!);
  let dependencyCount = 0;
  const dependencyPath = new Set<string>();
  const baseCapabilities = collectCapabilities([
    ...phaseSkills,
    ...standaloneSkillIds.flatMap((id) => (skills.has(id) ? [skills.get(id)!] : [])),
  ]);

  const addDependencies = (parent: PlannedNode): void => {
    if (dependencyPath.has(parent.skill.id)) {
      violations.push(`Micro-skill dependency cycle includes "${parent.skill.id}"`);
      return;
    }
    dependencyPath.add(parent.skill.id);
    for (const dependency of parent.skill.dependencies) {
      const target = skills.get(dependency.id);
      const isNeededForGate = target?.gate_kinds.some((kind) => requiredGateKinds.has(kind)) ?? false;
      const isNeededForCoverage =
        target?.task_capabilities.some(
          (capability) => requirements.includes(capability) && !baseCapabilities.has(capability),
        ) ?? false;
      if (!dependency.required && !isNeededForGate && !isNeededForCoverage) continue;
      if (!target) {
        if (dependency.required || isNeededForGate || isNeededForCoverage) {
          violations.push(
            `Skill "${parent.skill.id}" requires missing dependency "${dependency.id}"`,
          );
        }
        continue;
      }
      if (!target.gate_approved) {
        violations.push(`Dependency "${dependency.id}" has not passed its gate`);
        continue;
      }
      if (!dependency.required) {
        for (const capability of target.task_capabilities) baseCapabilities.add(capability);
      }
      const dependencyKey = `dependency:${parent.key}:${dependency.id}:${dependencyCount++}`;
      let position = parent.position - 0.1;
      let invocationAnchor: PlannedNode | undefined;
      if (dependency.kind === "verification") position = parent.position + 0.1;
      if (dependency.kind === "subskill") {
        if (!dependency.invocation_phase_id) {
          violations.push(
            `Subskill dependency "${dependency.id}" has no declared invocation phase`,
          );
          continue;
        }
        const candidates = core.filter((node) => node.phaseId === dependency.invocation_phase_id);
        invocationAnchor = candidates.find((node) => node.position <= parent.position) ?? candidates[0];
        if (!invocationAnchor || invocationAnchor.position > parent.position) {
          violations.push(
            `Subskill dependency "${dependency.id}" cannot be placed at phase "${dependency.invocation_phase_id}" before "${parent.skill.id}"`,
          );
          continue;
        }
        position = invocationAnchor.position - 0.05;
      }
      const node: PlannedNode = {
        key: dependencyKey,
        skill: target,
        kind: "dependency",
        dependencyKind: dependency.kind,
        parentSkillId: parent.skill.id,
        appliesThroughSkillId: dependency.kind === "policy" ? parent.skill.id : undefined,
        position,
        edges: new Set(),
        indegree: 0,
      };
      nodes.set(node.key, node);
      const anchor = invocationAnchor ?? parent;
      if (dependency.kind === "verification") {
        addOrderEdge(parent, node);
        const nextCore = core.find((candidate) => candidate.coreIndex === Math.floor(parent.position) + 1);
        if (nextCore) addOrderEdge(node, nextCore);
      } else {
        addOrderEdge(node, parent);
        if (invocationAnchor) addOrderEdge(node, invocationAnchor);
        const previousCore = core.find(
          (candidate) => candidate.coreIndex === (anchor.coreIndex ?? 0) - 1,
        );
        if (previousCore) addOrderEdge(previousCore, node);
      }
      if (dependencyPath.has(target.id)) {
        violations.push(`Micro-skill dependency cycle includes "${target.id}"`);
      } else {
        addDependencies(node);
      }
    }
    dependencyPath.delete(parent.skill.id);
  };

  for (const node of core) addDependencies(node);
  if (violations.length > 0) return { violations: dedupe(violations) };

  const sorted = topologicalNodes(nodes);
  if (!sorted) {
    return {
      violations: ["A dependency cannot be placed consistently with the declared route order"],
    };
  }

  const available = new Set(Object.keys(taskContext));
  const steps: RoutePlanStep[] = [];
  for (const node of sorted) {
    const resolutions: RouteContextResolution[] = [];
    const inputs: Array<{ pointer: ContextPointerType; required: boolean; fallback?: ContextFallback }> = [];
    if (node.phaseDefinition) {
      for (const pointer of node.phaseDefinition.input_pointers) {
        inputs.push({
          pointer,
          required: true,
          fallback: node.phaseDefinition.context_fallbacks?.[pointer],
        });
      }
    }
    for (const input of node.skill.context_in) {
      inputs.push({ pointer: input.type, required: input.required, fallback: input.fallback });
    }
    for (const input of inputs) {
      if (Object.hasOwn(taskContext, input.pointer)) {
        resolutions.push({ pointer: input.pointer, source: "task" });
      } else if (available.has(input.pointer)) {
        resolutions.push({ pointer: input.pointer, source: "earlier_step" });
      } else if (input.fallback) {
        resolutions.push({ pointer: input.pointer, source: "fallback", fallback: input.fallback });
        available.add(input.pointer);
      } else if (input.required) {
        violations.push(
          `Required context pointer "${input.pointer}" is unavailable on this execution branch for skill "${node.skill.id}"`,
        );
      }
    }
    if (violations.length > 0) return { violations: dedupe(violations) };
    steps.push({
      step_id: node.key,
      skill_id: node.skill.id,
      kind: node.kind,
      phase_id: node.phaseId,
      dependency_kind: node.dependencyKind,
      applies_through_skill_id: node.appliesThroughSkillId,
      context_resolutions: resolutions,
    });
    for (const output of node.skill.context_out) available.add(output.type);
    for (const output of node.phaseDefinition?.output_pointers ?? []) available.add(output);
  }

  const covered = new Set<string>();
  for (const step of steps) {
    const selected = skills.get(step.skill_id);
    for (const capability of selected?.task_capabilities ?? []) covered.add(capability);
  }
  const uncovered = requirements.filter((requirement) => !covered.has(requirement));
  if (uncovered.length > 0) {
    return { violations: [`Uncovered task requirement(s): ${uncovered.join(", ")}`] };
  }

  const gateKinds = [...new Set(
    phaseOccurrences
      .filter((occurrence) => occurrence.phase.gate && occurrence.phase.gate.applicability !== "not_applicable")
      .map((occurrence) => occurrence.phase.gate!.kind),
  )];
  const usesBypass = state.transitionPath.some((edge) => edge.bypassed_phase_ids.length > 0);
  const rationale = [
    `Covers all task requirements: ${requirements.join(", ")}`,
    `Follows declared phase sequence: ${phaseIds.join(" → ")}`,
    ...(gateKinds.length > 0 ? [`Retains applicable gates: ${gateKinds.join(", ")}`] : []),
    ...(standaloneSkillIds.length > 0
      ? [`Adds standalone skills: ${standaloneSkillIds.join(", ")}`]
      : []),
    ...(usesBypass ? ["Uses only bypasses declared by the Master Thread manifest"] : []),
  ];
  return {
    violations: [],
    route: {
      route_id: "route-pending",
      phase_ids: phaseIds,
      steps,
      transition_path: state.transitionPath,
      covered_requirements: requirements,
      required_gates: gateKinds,
      rationale,
    },
  };
}

function addOrderEdge(from: PlannedNode, to: PlannedNode): void {
  if (from.key === to.key || from.edges.has(to.key)) return;
  from.edges.add(to.key);
  to.indegree++;
}

function topologicalNodes(nodes: Map<string, PlannedNode>): PlannedNode[] | undefined {
  const queue = [...nodes.values()]
    .filter((node) => node.indegree === 0)
    .sort(compareNodePosition);
  const ordered: PlannedNode[] = [];
  while (queue.length > 0) {
    const next = queue.shift()!;
    ordered.push(next);
    for (const targetKey of next.edges) {
      const target = nodes.get(targetKey)!;
      target.indegree--;
      if (target.indegree === 0) {
        queue.push(target);
        queue.sort(compareNodePosition);
      }
    }
  }
  return ordered.length === nodes.size ? ordered : undefined;
}

function compareNodePosition(left: PlannedNode, right: PlannedNode): number {
  const byPosition = left.position - right.position;
  return byPosition || left.key.localeCompare(right.key);
}

function closestSkills(requirements: string[], catalog: RouteSkill[]): string[] {
  return catalog
    .filter((skill) => skill.gate_approved)
    .map((skill) => ({
      id: skill.id,
      overlap: skill.task_capabilities.filter((capability) => requirements.includes(capability)).length,
    }))
    .filter((item) => item.overlap > 0)
    .sort((left, right) => right.overlap - left.overlap || left.id.localeCompare(right.id))
    .map((item) => item.id);
}

function noRoute(
  reason: string,
  violations: string[],
  uncoveredRequirements: string[],
  closestSkillIds: string[],
): TaskRouteDecision {
  return {
    status: "no-route",
    reason,
    violations: dedupe(violations),
    uncovered_requirements: uncoveredRequirements,
    closest_skill_ids: closestSkillIds,
  };
}

function dedupe(items: string[]): string[] {
  return [...new Set(items)];
}
