import { computeCanonicalDigest } from "./canonical-serialization.js";
import {
  freezeTrialPlan,
  deriveTrialRequests,
  validateExecutionReceipt,
  aggregateTrialResults,
  type TrialPlan,
  type ExecutionReceipt,
  type QualitativeReceipt,
  type ComparisonResult,
} from "./trial-receipts.js";
import {
  compareDifferentialBehavior,
  type BenchmarkExecutionTrace,
  type BehavioralFidelityReport,
} from "../reconstruction/behavioral-oracle.js";
import type {
  AnalysisArtifactStore,
  CompiledSourceRealization,
  ObjectRef,
  RunStatus,
  SourceRealizationArtifactSet,
  WorkRequest,
  WorkSubmission,
} from "./types.js";

export interface SkillSemanticFidelityVerdict {
  skill_id: string;
  framework_id: string;
  verdict: "accept" | "reject" | "uncertain";
  aspects: {
    meaning_equivalent: boolean;
    behavior_equivalent: boolean;
    constraints_equivalent: boolean;
  };
  rationale: string;
  uncertainty: number;
}

export interface SourceFidelityStrataResult {
  framework_id: string;
  total_skills: number;
  evaluated_skills: number;
  passed_skills: number;
  failed_skills: number;
  semantic_verdicts: Record<string, SkillSemanticFidelityVerdict>;
  differential_metrics?: {
    baseline_pass_rate: number;
    reconstructed_pass_rate: number;
    pass_rate_delta: number;
    trajectory_similarity: number;
    token_consumption_ratio: number;
    fatal_contract_violations: string[];
  };
  status: "passed" | "failed" | "inconclusive" | "pending";
}

export interface FidelityVerificationReport {
  schema_version: "2.0.0";
  report_id: string;
  run_id: string;
  overall_verdict: "PASS" | "FAIL" | "PENDING";
  evaluated_frameworks: string[];
  strata_by_framework: Record<string, SourceFidelityStrataResult>;
  strata_by_skill: Record<string, {
    skill_id: string;
    framework_id: string;
    semantic_status: "passed" | "failed" | "pending";
    differential_status: "passed" | "failed" | "pending";
    status: "passed" | "failed" | "pending";
    failures: string[];
  }>;
  common_body_dependency_map: Record<string, string[]>; // body_digest -> affected source_skill_ids
  forbidden_outcome_witnesses: Array<{
    mutation_id: string;
    target_skill_id: string;
    mutated_constraint: string;
    detected_by_checker: boolean;
    checker_diagnostic: string;
  }>;
  created_at: string;
}

export function prepareSemanticFidelityRequest(
  runStatus: RunStatus,
  realizationSet: SourceRealizationArtifactSet,
): WorkRequest {
  const scope = Object.keys(realizationSet.realizations).sort();
  const requestId = computeCanonicalDigest({
    run_id: runStatus.run_id,
    stage: "S06",
    kind: "realization-fidelity",
    scope,
    bundle_set_root: realizationSet.bundle_set_root,
  }, "ariadne.fidelity.request");

  return {
    request_id: requestId,
    run_id: runStatus.run_id,
    run_revision: runStatus.run_revision,
    stage: "S06",
    kind: "realization-fidelity",
    scope,
    pending_keys: scope,
    expected_schema: "SkillSemanticFidelityVerdict",
    hard_constraints: [
      "zero_fatal_violations",
      "meaning_equivalent",
      "behavior_equivalent",
      "constraints_equivalent",
    ],
    created_at: new Date().toISOString(),
  };
}

export function validateSemanticFidelitySubmission(
  request: WorkRequest,
  submission: WorkSubmission,
): { valid: boolean; verdicts: Record<string, SkillSemanticFidelityVerdict>; errors: string[] } {
  const errors: string[] = [];
  const verdicts: Record<string, SkillSemanticFidelityVerdict> = {};

  if (submission.request_id !== request.request_id) {
    errors.push(`WRONG_REQUEST_ID: Submission request_id ${submission.request_id} does not match ${request.request_id}`);
  }

  for (const [key, raw] of Object.entries(submission.verdicts)) {
    if (!request.scope.includes(key)) {
      errors.push(`FOREIGN_SCOPE_KEY: Key '${key}' is not in request scope`);
      continue;
    }
    const verdict = raw as SkillSemanticFidelityVerdict;
    if (!verdict.aspects) {
      errors.push(`MISSING_ASPECTS: Verdict for '${key}' lacks required equivalence aspects`);
      continue;
    }
    if (
      typeof verdict.aspects.meaning_equivalent !== "boolean" ||
      typeof verdict.aspects.behavior_equivalent !== "boolean" ||
      typeof verdict.aspects.constraints_equivalent !== "boolean"
    ) {
      errors.push(`INVALID_ASPECTS: Verdict for '${key}' aspects must be booleans`);
      continue;
    }
    if (!verdict.rationale || verdict.rationale.trim() === "") {
      errors.push(`MISSING_RATIONALE: Verdict for '${key}' lacks non-empty rationale`);
      continue;
    }
    if (!Number.isFinite(verdict.uncertainty) || verdict.uncertainty < 0 || verdict.uncertainty > 1) {
      errors.push(`INVALID_UNCERTAINTY: Verdict for '${key}' uncertainty must be a finite number between 0 and 1`);
      continue;
    }
    verdicts[key] = verdict;
  }

  return {
    valid: errors.length === 0,
    verdicts,
    errors,
  };
}

export function evaluateDifferentialFidelity(
  baselineTraces: readonly BenchmarkExecutionTrace[],
  reconstructedTraces: readonly BenchmarkExecutionTrace[],
): BehavioralFidelityReport {
  return compareDifferentialBehavior(baselineTraces, reconstructedTraces);
}

export function buildFidelityVerificationReport(options: {
  runId: string;
  realizationSet: SourceRealizationArtifactSet;
  semanticVerdicts: Record<string, SkillSemanticFidelityVerdict>;
  differentialReportsByFramework: Record<string, BehavioralFidelityReport>;
  forbiddenOutcomeWitnesses?: Array<{
    mutation_id: string;
    target_skill_id: string;
    mutated_constraint: string;
    detected_by_checker: boolean;
    checker_diagnostic: string;
  }>;
}): FidelityVerificationReport {
  const { runId, realizationSet, semanticVerdicts, differentialReportsByFramework } = options;
  const strataByFramework: Record<string, SourceFidelityStrataResult> = {};
  const strataBySkill: FidelityVerificationReport["strata_by_skill"] = {};
  const commonBodyDependencyMap: Record<string, string[]> = {};

  // Build body dependency map
  for (const [skillId, real] of Object.entries(realizationSet.realizations)) {
    for (const bRef of real.bundle_refs) {
      if (!commonBodyDependencyMap[bRef]) {
        commonBodyDependencyMap[bRef] = [];
      }
      commonBodyDependencyMap[bRef].push(skillId);
    }
  }

  // Populate framework strata
  for (const [frameworkId, skillIds] of Object.entries(realizationSet.source_memberships)) {
    strataByFramework[frameworkId] = {
      framework_id: frameworkId,
      total_skills: skillIds.length,
      evaluated_skills: 0,
      passed_skills: 0,
      failed_skills: 0,
      semantic_verdicts: {},
      status: "pending",
    };
  }

  let allSkillsPassed = true;

  for (const [skillId, real] of Object.entries(realizationSet.realizations)) {
    const fId = real.framework_id;
    const verdict = semanticVerdicts[skillId];

    let semanticStatus: "passed" | "failed" | "pending" = "pending";
    const failures: string[] = [];

    if (verdict) {
      strataByFramework[fId].evaluated_skills++;
      strataByFramework[fId].semantic_verdicts[skillId] = verdict;

      if (
        verdict.verdict === "accept" &&
        verdict.aspects.meaning_equivalent &&
        verdict.aspects.behavior_equivalent &&
        verdict.aspects.constraints_equivalent
      ) {
        semanticStatus = "passed";
      } else {
        semanticStatus = "failed";
        failures.push(`Semantic fidelity rejected or missing aspect equivalence: ${verdict.rationale}`);
      }
    } else {
      failures.push("Missing semantic fidelity review");
    }

    // Check differential report for this framework
    const diffReport = differentialReportsByFramework[fId];
    let differentialStatus: "passed" | "failed" | "pending" = "pending";

    if (diffReport) {
      if (diffReport.verdict === "PASS") {
        differentialStatus = "passed";
      } else {
        differentialStatus = "failed";
        failures.push(...diffReport.violations);
      }
    }

    const skillStatus =
      semanticStatus === "passed" && differentialStatus === "passed"
        ? "passed"
        : semanticStatus === "failed" || differentialStatus === "failed"
        ? "failed"
        : "pending";

    if (skillStatus === "passed") {
      strataByFramework[fId].passed_skills++;
    } else if (skillStatus === "failed") {
      strataByFramework[fId].failed_skills++;
      allSkillsPassed = false;
    } else {
      allSkillsPassed = false;
    }

    strataBySkill[skillId] = {
      skill_id: skillId,
      framework_id: fId,
      semantic_status: semanticStatus,
      differential_status: differentialStatus,
      status: skillStatus,
      failures,
    };
  }

  // Update framework-level status and differential metrics
  for (const [frameworkId, strata] of Object.entries(strataByFramework)) {
    const diffReport = differentialReportsByFramework[frameworkId];
    if (diffReport) {
      strata.differential_metrics = {
        baseline_pass_rate: diffReport.metrics.baseline_pass_rate,
        reconstructed_pass_rate: diffReport.metrics.reconstructed_pass_rate,
        pass_rate_delta: diffReport.metrics.pass_rate_delta,
        trajectory_similarity: diffReport.metrics.trajectory_similarity,
        token_consumption_ratio: diffReport.metrics.token_consumption_ratio,
        fatal_contract_violations: diffReport.fatal_contract_violations,
      };
    }

    if (strata.failed_skills > 0 || (diffReport && diffReport.verdict === "FAIL")) {
      strata.status = "failed";
    } else if (strata.evaluated_skills === strata.total_skills && diffReport?.verdict === "PASS") {
      strata.status = "passed";
    } else {
      strata.status = "pending";
    }
  }

  // Evaluate forbidden outcome witnesses
  const witnesses = options.forbiddenOutcomeWitnesses || [];
  for (const w of witnesses) {
    if (!w.detected_by_checker) {
      allSkillsPassed = false;
    }
  }

  const overall_verdict: "PASS" | "FAIL" | "PENDING" =
    Object.values(strataByFramework).some((s) => s.status === "failed")
      ? "FAIL"
      : allSkillsPassed && Object.values(strataByFramework).every((s) => s.status === "passed")
      ? "PASS"
      : "PENDING";

  const reportId = computeCanonicalDigest({
    runId,
    overall_verdict,
    strata: Object.keys(strataByFramework).map((k) => ({ id: k, status: strataByFramework[k].status })),
  }, "ariadne.fidelity.report");

  return {
    schema_version: "2.0.0",
    report_id: `fid-${reportId.slice(0, 16)}`,
    run_id: runId,
    overall_verdict,
    evaluated_frameworks: Object.keys(strataByFramework).sort(),
    strata_by_framework: strataByFramework,
    strata_by_skill: strataBySkill,
    common_body_dependency_map: commonBodyDependencyMap,
    forbidden_outcome_witnesses: witnesses,
    created_at: new Date().toISOString(),
  };
}

/**
 * Demonstrates that mutating or removing a required instruction/constraint
 * is detected by the behavioral checker rather than ignored.
 */
export function probeInstructionMutation(
  originalInstructions: string[],
  mutatedInstructions: string[],
  requiredConstraints: string[],
): { detected: boolean; missingConstraints: string[] } {
  const missingConstraints: string[] = [];

  for (const req of requiredConstraints) {
    const presentInOriginal = originalInstructions.some((line) => line.includes(req));
    const presentInMutated = mutatedInstructions.some((line) => line.includes(req));

    if (presentInOriginal && !presentInMutated) {
      missingConstraints.push(req);
    }
  }

  return {
    detected: missingConstraints.length > 0,
    missingConstraints,
  };
}
