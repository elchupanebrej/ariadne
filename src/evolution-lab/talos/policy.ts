import { z } from "zod";
import { computeCanonicalDigest } from "../composition/canonical-serialization.js";
import type { ObjectRef } from "../composition/types.js";
import type { ExecutionReceipt } from "../composition/trial-receipts.js";

export const GATE_STATUSES = [
  "passed",
  "failed",
  "pending",
  "unavailable",
  "not_applicable",
] as const;
export type GateStatus = (typeof GATE_STATUSES)[number];
export const GateStatusSchema = z.enum(GATE_STATUSES);

export const CLAIM_CLASSES = [
  "structural",
  "behavioral",
  "architecture",
  "contract",
  "comparative_quality",
] as const;
export type ClaimClass = (typeof CLAIM_CLASSES)[number];
export const ClaimClassSchema = z.enum(CLAIM_CLASSES);

export const TALOS_GATE_NAMES = [
  "SCHEMA_AND_AST_GATE",
  "KAHN_DAG_CHAINABILITY_GATE",
  "B7_AUTONOMOUS_TESTS_GATE",
  "ARCHITECTURE_ORACLE_AND_BENCHMARK_GATE",
] as const;
export type TalosGateName = (typeof TALOS_GATE_NAMES)[number];
export const TalosGateNameSchema = z.enum(TALOS_GATE_NAMES);

export interface GateRequirement {
  id: string;
  requirement_ids: string[];
  claim: string;
  claim_class: ClaimClass;
  subject_ref: ObjectRef;
  applicable_predicate?: {
    field?: string;
    operator?: string;
    value?: unknown;
  };
  required_method: string;
  minimum_rung?: number;
  rubric_ref?: string;
  allowed_nonapplicability?: boolean;
  mandatory: boolean;
}

export interface GateOutcome {
  id: string;
  requirement_id: string;
  claim: string;
  claim_class: ClaimClass;
  subject_ref: ObjectRef;
  status: GateStatus;
  applicability: "applicable" | "not_applicable" | "unknown";
  demonstrated_method?: string;
  demonstrated_rung?: number;
  receipt_refs: string[];
  assertion_coverage: {
    total_assertions: number;
    passed_assertions: number;
    failed_assertions: number;
    tautological_assertions: number;
  };
  reasons: string[];
}

export interface TalosGateGroupResult {
  gate_name: TalosGateName;
  status: GateStatus;
  passed: boolean;
  duration_ms: number;
  assertions_evaluated: number;
  outcomes: GateOutcome[];
  violations: string[];
}

export interface EvidenceAwareAttestation {
  schema_version: "2.0.0";
  attestation_id: string;
  session_id: string;
  evaluated_at: string;
  all_gates_passed: boolean;
  approval_status: "approved" | "unapproved" | "rejected";
  gates: TalosGateGroupResult[];
  tested_subjects: string[];
  derived_rungs: Record<string, number>;
  unresolved_obligations: string[];
  weak_evidence_notes: string[];
  hysteresis_delta?: number | null;
}

/**
 * Checks whether a given test content is tautological (e.g. expect(true).toBe(true)
 * without exercising actual behavioral units or functions).
 */
export function isTautologicalTestContent(content: string): boolean {
  const trimmed = content.trim();
  if (trimmed.length === 0) return true;

  // Patterns for trivial tautologies
  const tautologyPatterns = [
    /expect\s*\(\s*true\s*\)\s*\.toBe\s*\(\s*true\s*\)/i,
    /expect\s*\(\s*1\s*\)\s*\.toBe\s*\(\s*1\s*\)/i,
    /assert\s*\(\s*true\s*\)/i,
    /expect\s*\(\s*"ok"\s*\)\s*\.toBe\s*\(\s*"ok"\s*\)/i,
  ];

  const hasTautology = tautologyPatterns.some((p) => p.test(content));

  // Count total expect / assert statements
  const expectMatches = content.match(/expect\s*\(/g) || [];
  const assertMatches = content.match(/assert\s*\(/g) || [];
  const totalAssertions = expectMatches.length + assertMatches.length;

  // If there are only tautological assertions or zero assertions
  if (totalAssertions === 0) return true;
  if (hasTautology && totalAssertions === 1) return true;

  return false;
}

/**
 * Derives the evidentiary ladder rung matching actual executed method and claim class.
 * Rejects coarse ranks, invented maximums or placeholder provenance.
 */
export function deriveEvidentiaryRung(
  method: string,
  claimClass: ClaimClass,
  receipt?: ExecutionReceipt,
): number {
  const normMethod = method.toLowerCase();

  if (normMethod.includes("canary") || normMethod.includes("dark_launch")) {
    if (!receipt || receipt.evidence_provenance !== "live_host_execution") {
      throw new Error(`UNSUPPORTED_RUNG: Canary rung 9 requires verified live host execution receipt`);
    }
    return 9;
  }

  if (normMethod.includes("production_observability")) {
    if (!receipt || receipt.evidence_provenance !== "live_host_execution") {
      throw new Error(`UNSUPPORTED_RUNG: Production observability rung 10 requires live host execution`);
    }
    return 10;
  }

  if (normMethod.includes("fault_injection") || normMethod.includes("chaos")) {
    return 8;
  }

  if (normMethod.includes("benchmark") || normMethod.includes("empirical_trial") || normMethod.includes("comparative_trial")) {
    return 7;
  }

  if (normMethod.includes("integration") || normMethod.includes("contract_test") || normMethod.includes("contract_chainability")) {
    return 6;
  }

  if (normMethod.includes("mutation")) {
    return 5;
  }

  if (normMethod.includes("property_based") || normMethod.includes("invariant_probe")) {
    return 4;
  }

  if (normMethod.includes("unit_test") || normMethod.includes("example_test") || normMethod.includes("b7_autonomous_tests")) {
    return 3;
  }

  if (normMethod.includes("compilation") || normMethod.includes("static_analysis") || normMethod.includes("schema_ast")) {
    return 2;
  }

  if (normMethod.includes("plausibility") || normMethod.includes("frontmatter_check")) {
    return 1;
  }

  return 1;
}

/**
 * Evaluates whether an applicability predicate applies.
 * Invariant: Unknown applicability remains applicable!
 */
export function evaluateApplicability(
  predicate: GateRequirement["applicable_predicate"] | undefined,
  contextFacts: Record<string, unknown>,
): "applicable" | "not_applicable" | "unknown" {
  if (!predicate || Object.keys(predicate).length === 0) {
    return "applicable";
  }

  if (!predicate.field) {
    return "applicable";
  }

  if (!(predicate.field in contextFacts)) {
    // Unknown applicability remains applicable!
    return "applicable";
  }

  const factVal = contextFacts[predicate.field];
  if (predicate.operator === "equals") {
    return factVal === predicate.value ? "applicable" : "not_applicable";
  }
  if (predicate.operator === "not_equals") {
    return factVal !== predicate.value ? "applicable" : "not_applicable";
  }

  return "applicable";
}

/**
 * Aggregates a set of GateOutcome records into a TalosGateGroupResult.
 */
export function aggregateGateGroup(
  gate_name: TalosGateName,
  outcomes: GateOutcome[],
  duration_ms: number,
): TalosGateGroupResult {
  const violations: string[] = [];
  let assertions_evaluated = 0;

  for (const outcome of outcomes) {
    assertions_evaluated += outcome.assertion_coverage.total_assertions;
    if (outcome.status === "failed") {
      violations.push(...outcome.reasons);
    } else if (outcome.status === "unavailable") {
      violations.push(...outcome.reasons);
    }
  }

  let status: GateStatus = "passed";
  if (outcomes.some((o) => o.status === "failed")) {
    status = "failed";
  } else if (outcomes.some((o) => o.status === "unavailable")) {
    status = "unavailable";
  } else if (outcomes.some((o) => o.status === "pending")) {
    status = "pending";
  } else if (outcomes.length > 0 && outcomes.every((o) => o.status === "not_applicable")) {
    status = "not_applicable";
  }

  const passed = status === "passed";

  return {
    gate_name,
    status,
    passed,
    duration_ms,
    assertions_evaluated: Math.max(1, assertions_evaluated),
    outcomes,
    violations,
  };
}

/**
 * Computes an EvidenceAwareAttestation over gate groups.
 */
export function composeEvidenceAwareAttestation(
  sessionId: string,
  gateGroups: TalosGateGroupResult[],
  testedSubjects: string[],
  hysteresisDelta?: number | null,
): EvidenceAwareAttestation {
  const derived_rungs: Record<string, number> = {};
  const unresolved_obligations: string[] = [];
  const weak_evidence_notes: string[] = [];

  for (const group of gateGroups) {
    for (const outcome of group.outcomes) {
      if (outcome.demonstrated_rung) {
        derived_rungs[`${outcome.subject_ref.id}:${outcome.requirement_id}`] = outcome.demonstrated_rung;
      }
      if (outcome.status === "failed" || outcome.status === "unavailable" || outcome.status === "pending") {
        unresolved_obligations.push(`ob:${group.gate_name}:${outcome.id}`);
      }
      if (outcome.status === "passed" && outcome.demonstrated_rung && outcome.demonstrated_rung <= 2) {
        weak_evidence_notes.push(
          `Subject ${outcome.subject_ref.id} for requirement ${outcome.requirement_id} has only static rung ${outcome.demonstrated_rung} evidence`,
        );
      }
    }
  }

  // All mandatory applicable outcomes must pass
  const allMandatoryPassed = gateGroups.every((g) => {
    return g.outcomes.every((o) => {
      if (o.applicability === "not_applicable") return true;
      return o.status === "passed";
    });
  });

  const hasFailures = gateGroups.some((g) => g.outcomes.some((o) => o.status === "failed"));
  const approval_status = hasFailures
    ? "rejected"
    : allMandatoryPassed && gateGroups.length > 0
    ? "approved"
    : "unapproved";

  return {
    schema_version: "2.0.0",
    attestation_id: computeCanonicalDigest({
      sessionId,
      gateGroups: gateGroups.map((g) => ({ name: g.gate_name, status: g.status, violations: g.violations })),
    }, "ariadne.talos.attestation"),
    session_id: sessionId,
    evaluated_at: new Date().toISOString(),
    all_gates_passed: allMandatoryPassed,
    approval_status,
    gates: gateGroups,
    tested_subjects: [...testedSubjects].sort(),
    derived_rungs,
    unresolved_obligations,
    weak_evidence_notes,
    hysteresis_delta: hysteresisDelta,
  };
}
