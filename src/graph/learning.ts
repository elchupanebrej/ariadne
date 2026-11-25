/**
 * Validated learning projection.
 *
 * Read-only Derived Projection (ADR-0018) over the canonical Epistemic Graph:
 * exports each live decision under an explicit FRAME root whose claim/evidence
 * coverage is `supported`, together with the supporting evidence and that
 * evidence's source freshness.
 *
 * Selection and freshness reuse the existing coverage and source-freshness
 * projections; this module invents no parallel notion of support or liveness.
 * A stale lesson stays in the export with its changed paths and a
 * revalidation requirement. The projection writes nothing and grants no
 * authority to act on a decision.
 */
import type { Node } from "../core/schemas/nodes.js";
import { actualEvidenceRung } from "../gates/epistemic-gate.js";
import { readClaimEvidenceCoverage } from "./coverage.js";
import { evidenceRung, type MaterializedGraph } from "./domain.js";
import {
  readSourceFreshness,
  type CurrentSourceObservations,
  type SourceComparison,
  type SourceFreshness,
} from "./freshness.js";

export type LessonEvidence = {
  evidence_id: string;
  verdict: string | null;
  rung: number | null;
  freshness: SourceFreshness;
  requires_revalidation: boolean;
  sources: SourceComparison[];
};

export type ValidatedLesson = {
  decision_id: string;
  statement: string;
  decision_scope: string | null;
  status: string | null;
  coverage: { required_rung: number; observed_rung: number | null };
  freshness: SourceFreshness;
  requires_revalidation: boolean;
  evidence: LessonEvidence[];
};

export type ValidatedLearningReport = {
  frame_id: string;
  lessons: ValidatedLesson[];
  summary: {
    decisions: number;
    coverage: {
      supported: number;
      under_rung: number;
      open_request: number;
      unknown_coverage: number;
    };
    freshness: { current: number; stale: number; unknown: number };
  };
};

const FRESHNESS_RANK: Record<SourceFreshness, number> = {
  current: 0,
  unknown: 1,
  stale: 2,
};

const worstFreshness = (states: readonly SourceFreshness[]): SourceFreshness => {
  let worst: SourceFreshness = "current";
  for (const state of states) {
    if (FRESHNESS_RANK[state] > FRESHNESS_RANK[worst]) worst = state;
  }
  return worst;
};

const textOrNull = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value : null;

/**
 * Export the validated lessons under an explicit FRAME root. Pure and
 * deterministic: repeated reads of unchanged graph and observations return
 * equal output and mutate nothing.
 */
export const readValidatedLearning = (
  graph: MaterializedGraph,
  frameId: string,
  observations: CurrentSourceObservations = {},
): ValidatedLearningReport => {
  const coverage = readClaimEvidenceCoverage(graph, frameId);
  const freshness = readSourceFreshness(graph, frameId, observations);
  const obligations = new Map(
    freshness.obligations.map((obligation) => [obligation.evidence_id, obligation]),
  );
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));

  const decisions = coverage.subjects.filter((subject) => subject.type === "DEC");

  const lessons: ValidatedLesson[] = [];
  for (const decision of decisions) {
    if (decision.status !== "supported") continue;
    const node = nodes.get(decision.subject_id);
    if (!node) continue;

    const evidence: LessonEvidence[] = decision.support_ids.map((evidenceId) => {
      const evidenceNode = nodes.get(evidenceId);
      const obligation = obligations.get(evidenceId);
      return {
        evidence_id: evidenceId,
        verdict: textOrNull((evidenceNode as { verdict?: unknown } | undefined)?.verdict),
        rung: evidenceNode ? evidenceRung(evidenceNode) ?? actualEvidenceRung(evidenceNode) ?? null : null,
        freshness: obligation?.freshness ?? "unknown",
        requires_revalidation: obligation?.requires_revalidation ?? false,
        sources: obligation?.sources ?? [],
      };
    });

    lessons.push({
      decision_id: decision.subject_id,
      statement: node.statement,
      decision_scope: textOrNull((node as { decision_scope?: unknown }).decision_scope),
      status: textOrNull(node.status),
      coverage: {
        required_rung: decision.required_rung,
        observed_rung: decision.observed_rung,
      },
      freshness: worstFreshness(evidence.map((entry) => entry.freshness)),
      requires_revalidation: evidence.some((entry) => entry.requires_revalidation),
      evidence,
    });
  }

  const coverageCount = (status: (typeof decisions)[number]["status"]): number =>
    decisions.filter((decision) => decision.status === status).length;

  return {
    frame_id: frameId,
    lessons,
    summary: {
      decisions: decisions.length,
      coverage: {
        supported: coverageCount("supported"),
        under_rung: coverageCount("under_rung"),
        open_request: coverageCount("open_request"),
        unknown_coverage: coverageCount("unknown_coverage"),
      },
      freshness: {
        current: lessons.filter((lesson) => lesson.freshness === "current").length,
        stale: lessons.filter((lesson) => lesson.freshness === "stale").length,
        unknown: lessons.filter((lesson) => lesson.freshness === "unknown").length,
      },
    },
  };
};
