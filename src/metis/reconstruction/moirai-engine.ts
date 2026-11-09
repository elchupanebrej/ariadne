import {
  type MasterPhaseDefinition,
  type MasterThreadManifest,
  type CandidatePhaseEvaluation,
  type DisplacementDecision,
  type ReweaveThreadResult,
  MasterThreadManifestSchema,
} from "./moirai-schema.js";
import { type ContextPointerType } from "../substrate/manifest-schema.js";

export interface ReweaveThreadOptions {
  allowParityDisplacement?: boolean;
}

/**
 * Increments the patch version of a semver string (e.g. "1.0.0" -> "1.0.1").
 */
export function incrementManifestVersion(version: string): string {
  const parts = version.split(".");
  if (parts.length === 3 && parts.every((p) => /^\d+$/.test(p))) {
    const patch = Number.parseInt(parts[2], 10) + 1;
    return `${parts[0]}.${parts[1]}.${patch}`;
  }
  return `${version}.1`;
}

/**
 * Evaluates whether an incoming candidate phase displaces an incumbent phase
 * using Moirai's Two-Tiered Hysteresis Objective Function.
 *
 * Tier 1 (Epistemic hard gate):
 * - Talos Test Invariant: Candidate must achieve 100% pass rate (talos_pass_rate === 1.0).
 * - Epistemic Downgrade Prohibited: candidate.evidentiary_rung cannot be lower than incumbent.evidentiary_rung.
 * - Unconditional Upgrade: If candidate.evidentiary_rung > incumbent.evidentiary_rung, displacement is UNCONDITIONAL.
 *
 * Tier 2 (Hysteresis token gate at parity):
 * - When evidentiary rungs are equal, displacement requires a prompt token reduction of at least 15% (Delta >= 0.15).
 * - Candidates with Delta < 0.15 are rejected to prevent pipeline flapping and churn.
 */
export function evaluateCandidateDisplacement(
  candidate: CandidatePhaseEvaluation,
  incumbent: MasterPhaseDefinition,
): DisplacementDecision {
  const epistemicDelta = candidate.evidentiary_rung - incumbent.evidentiary_rung;

  // Tier 1 Hard Gate: Talos Test Invariant
  if (candidate.talos_pass_rate !== 1.0) {
    return {
      displaced: false,
      reason: "TALOS_TEST_SUITE_FAILED",
      candidate_rung: candidate.evidentiary_rung,
      incumbent_rung: incumbent.evidentiary_rung,
      epistemic_delta: epistemicDelta,
    };
  }

  // Tier 1 Hard Gate: Epistemic Downgrade Prohibited
  if (candidate.evidentiary_rung < incumbent.evidentiary_rung) {
    return {
      displaced: false,
      reason: "EVIDENTIARY_DOWNGRADE_PROHIBITED",
      candidate_rung: candidate.evidentiary_rung,
      incumbent_rung: incumbent.evidentiary_rung,
      epistemic_delta: epistemicDelta,
    };
  }

  // Tier 1: Unconditional Evidentiary Upgrade
  if (candidate.evidentiary_rung > incumbent.evidentiary_rung) {
    return {
      displaced: true,
      reason: "UNCONDITIONAL_EVIDENTIARY_UPGRADE",
      candidate_rung: candidate.evidentiary_rung,
      incumbent_rung: incumbent.evidentiary_rung,
      epistemic_delta: epistemicDelta,
    };
  }

  // Tier 2: Parity with Hysteresis Token Efficiency Gate (Delta >= 15%)
  const incumbentTokens =
    candidate.incumbent_tokens ??
    incumbent.baseline_prompt_tokens ??
    incumbent.prompt_tokens ??
    0;
  const candidateTokens =
    candidate.prompt_tokens_measured ??
    candidate.prompt_tokens ??
    0;

  let tokenDelta = 0;
  if (incumbentTokens > 0) {
    tokenDelta = (incumbentTokens - candidateTokens) / incumbentTokens;
  }

  // Hysteresis threshold: 15% (0.15) with float tolerance
  if (tokenDelta >= 0.15 - 1e-9) {
    return {
      displaced: true,
      reason: "HYSTERESIS_THRESHOLD_EXCEEDED",
      token_delta: Number(tokenDelta.toFixed(4)),
      epistemic_delta: 0,
      candidate_rung: candidate.evidentiary_rung,
      incumbent_rung: incumbent.evidentiary_rung,
    };
  }

  return {
    displaced: false,
    reason: "INSUFFICIENT_TOKEN_SAVINGS_AT_PARITY",
    token_delta: Number(tokenDelta.toFixed(4)),
    epistemic_delta: 0,
    candidate_rung: candidate.evidentiary_rung,
    incumbent_rung: incumbent.evidentiary_rung,
  };
}

/**
 * Validates the Contract Chainability Invariant and topological ordering across
 * lifecycle phases in Ariadne's Thread.
 *
 * Asserts that:
 * 1. All target phases in transitions exist.
 * 2. All transition required_output_pointers are declared by the originating phase.
 * 3. The forward progression graph (ON_SUCCESS transitions) forms an acyclic DAG.
 * 4. For every transition from P_a to P_b, the output context pointers of P_a
 *    (plus accumulated outputs from preceding completed phases) strictly satisfy
 *    the required input context pointers of P_b (Output(P_a) >= Input(P_b)).
 */
export function validateContractChainability(phases: MasterPhaseDefinition[]): {
  valid: boolean;
  violations: string[];
} {
  const violations: string[] = [];

  if (phases.length === 0) {
    return {
      valid: false,
      violations: ["Master thread manifest must contain at least one phase"],
    };
  }

  const phaseMap = new Map<string, MasterPhaseDefinition>();
  for (const phase of phases) {
    if (phaseMap.has(phase.id)) {
      violations.push(`Duplicate phase ID "${phase.id}" detected in manifest`);
    }
    phaseMap.set(phase.id, phase);
  }

  // 1. Check target phase existence and declared output pointers
  for (const phase of phases) {
    for (const transition of phase.transitions) {
      if (!phaseMap.has(transition.target_phase)) {
        violations.push(
          `Phase "${phase.id}" transitions to non-existent target phase "${transition.target_phase}"`,
        );
      }

      for (const req of transition.required_output_pointers) {
        if (!phase.output_pointers.includes(req)) {
          violations.push(
            `Phase "${phase.id}" transition to "${transition.target_phase}" requires output pointer "${req}" which is not declared in output_pointers`,
          );
        }
      }
    }
  }

  // 2. Check for topological cycles in forward (ON_SUCCESS) transitions using Kahn's algorithm
  const inDegree = new Map<string, number>();
  const forwardAdj = new Map<string, string[]>();
  for (const phase of phases) {
    inDegree.set(phase.id, 0);
    forwardAdj.set(phase.id, []);
  }

  for (const phase of phases) {
    for (const t of phase.transitions) {
      if (t.condition === "ON_SUCCESS" && phaseMap.has(t.target_phase)) {
        forwardAdj.get(phase.id)!.push(t.target_phase);
        inDegree.set(t.target_phase, (inDegree.get(t.target_phase) ?? 0) + 1);
      }
    }
  }

  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }

  let visitedCount = 0;
  while (queue.length > 0) {
    const current = queue.shift()!;
    visitedCount++;
    for (const neighbor of forwardAdj.get(current) ?? []) {
      const nextDeg = (inDegree.get(neighbor) ?? 1) - 1;
      inDegree.set(neighbor, nextDeg);
      if (nextDeg === 0) {
        queue.push(neighbor);
      }
    }
  }

  if (visitedCount < phases.length) {
    violations.push("Topological cycle detected in forward (ON_SUCCESS) phase transitions");
  }

  // 3. Contract Chainability: For every transition from P_a to P_b, verify that
  // available context pointers (P_a.output_pointers + accumulated from predecessors)
  // contain all of P_b.input_pointers.

  // Build reverse adjacency for reachability
  const reverseAdj = new Map<string, Set<string>>();
  for (const phase of phases) {
    reverseAdj.set(phase.id, new Set());
  }
  for (const phase of phases) {
    for (const t of phase.transitions) {
      if (phaseMap.has(t.target_phase)) {
        reverseAdj.get(t.target_phase)!.add(phase.id);
      }
    }
  }

  const getAncestors = (startId: string): Set<string> => {
    const ancestors = new Set<string>();
    const stack = Array.from(reverseAdj.get(startId) ?? []);
    while (stack.length > 0) {
      const curr = stack.pop()!;
      if (!ancestors.has(curr)) {
        ancestors.add(curr);
        for (const parent of reverseAdj.get(curr) ?? []) {
          stack.push(parent);
        }
      }
    }
    return ancestors;
  };

  // Determine whether any transitions are declared
  const hasAnyTransitions = phases.some((p) => p.transitions.length > 0);

  if (hasAnyTransitions) {
    for (let i = 0; i < phases.length; i++) {
      const phase = phases[i];
      // Predecessors = graph ancestors + preceding elements in ordered phases array
      const predecessorIds = getAncestors(phase.id);
      for (let j = 0; j < i; j++) {
        predecessorIds.add(phases[j].id);
      }

      const accumulated = new Set<ContextPointerType>();
      for (const predId of predecessorIds) {
        const pred = phaseMap.get(predId);
        if (pred) {
          for (const ptr of pred.output_pointers) {
            accumulated.add(ptr);
          }
        }
      }

      // Available at transition = phase outputs + accumulated predecessor outputs
      const availableAtTransition = new Set<ContextPointerType>([
        ...accumulated,
        ...phase.output_pointers,
      ]);

      for (const transition of phase.transitions) {
        const target = phaseMap.get(transition.target_phase);
        if (!target) continue;

        for (const inputPtr of target.input_pointers) {
          if (!availableAtTransition.has(inputPtr)) {
            violations.push(
              `Contract chainability violation: transition from "${phase.id}" to "${target.id}" requires input pointer "${inputPtr}" which is not satisfied by preceding outputs`,
            );
          }
        }
      }
    }
  } else if (phases.length > 1) {
    // If no explicit transitions declared, validate sequential adjacency
    const accumulated = new Set<ContextPointerType>();
    for (let i = 0; i < phases.length - 1; i++) {
      const phase = phases[i];
      const target = phases[i + 1];

      for (const ptr of phase.output_pointers) {
        accumulated.add(ptr);
      }

      for (const inputPtr of target.input_pointers) {
        if (!accumulated.has(inputPtr)) {
          violations.push(
            `Contract chainability violation: sequential transition from "${phase.id}" to "${target.id}" requires input pointer "${inputPtr}" which is not satisfied by preceding outputs`,
          );
        }
      }
    }
  }

  return {
    valid: violations.length === 0,
    violations,
  };
}

/**
 * Re-weaves Ariadne's Thread manifest when an assimilated candidate phase
 * qualifies to displace an incumbent phase under Moirai's objective function.
 */
export function reweaveMasterThread(
  manifest: MasterThreadManifest,
  candidate: CandidatePhaseEvaluation,
  options: ReweaveThreadOptions = {},
): ReweaveThreadResult {
  const parsedManifest = MasterThreadManifestSchema.parse(manifest);

  const incumbentIndex = parsedManifest.phases.findIndex((p) => p.id === candidate.phase_id);
  if (incumbentIndex === -1) {
    return {
      success: false,
      reweaved: false,
      reason: "PHASE_NOT_FOUND",
      manifest: parsedManifest,
      decision: {
        displaced: false,
        reason: `Phase "${candidate.phase_id}" not found in master thread manifest`,
      },
    };
  }

  const incumbent = parsedManifest.phases[incumbentIndex];

  // 1. Evaluate displacement via objective function
  const decision = evaluateCandidateDisplacement(candidate, incumbent);
  if (!decision.displaced) {
    return {
      success: false,
      reweaved: false,
      reason: decision.reason,
      manifest: parsedManifest,
      decision,
    };
  }

  // 2. Synthesize candidate phase definition
  const updatedPhase: MasterPhaseDefinition = candidate.candidate_phase
    ? {
        ...candidate.candidate_phase,
        gate: candidate.candidate_phase.gate ?? incumbent.gate,
        context_fallbacks:
          candidate.candidate_phase.context_fallbacks ?? incumbent.context_fallbacks,
      }
    : {
        ...incumbent,
        ...(candidate.phase_definition ?? {}),
        active_micro_skill_id: candidate.candidate_skill_id,
        evidentiary_rung: candidate.evidentiary_rung,
      };

  if (candidate.prompt_tokens_measured !== undefined || candidate.prompt_tokens !== undefined) {
    const tokens = candidate.prompt_tokens_measured ?? candidate.prompt_tokens;
    updatedPhase.baseline_prompt_tokens = tokens;
    updatedPhase.prompt_tokens = tokens;
  }

  const proposedPhases = parsedManifest.phases.map((p, idx) =>
    idx === incumbentIndex ? updatedPhase : p,
  );

  // 3. Enforce Contract Chainability Invariant
  const chainability = validateContractChainability(proposedPhases);
  if (!chainability.valid) {
    return {
      success: false,
      reweaved: false,
      reason: "BROKEN_CONTEXT_CHAIN",
      violations: chainability.violations,
      manifest: parsedManifest,
      decision,
    };
  }

  // 4. Update manifest version, timestamp, and provenance digests
  const nextVersion = incrementManifestVersion(parsedManifest.version);
  const updatedDigests = {
    ...parsedManifest.provenance_digests,
    [candidate.phase_id]: {
      active_skill_id: candidate.candidate_skill_id,
      canonical_ast_hash: candidate.canonical_ast_hash ?? "sha256-reweaved-ast",
      source_commit_sha: candidate.source_commit_sha ?? "head",
    },
  };

  const newManifest: MasterThreadManifest = {
    ...parsedManifest,
    version: nextVersion,
    schema_revision: "2.0.0",
    last_reweaved_at: new Date().toISOString(),
    phases: proposedPhases,
    provenance_digests: updatedDigests,
  };

  return {
    success: true,
    reweaved: true,
    reason: decision.reason,
    manifest: newManifest,
    decision,
    displaced_skill_id: incumbent.active_micro_skill_id,
    promoted_skill_id: candidate.candidate_skill_id,
  };
}
