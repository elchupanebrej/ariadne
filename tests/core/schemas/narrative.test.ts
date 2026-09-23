import { describe, expect, it } from "vitest";
import {
  NARRATIVE_PHASES,
  NarrativePhaseSchema,
  NarrativeProjectionSchema,
  NarrativeStepSchema,
  type NarrativeProjection,
} from "../../../src/core/schemas/narrative.js";

describe("Narrative Projection Schemas", () => {
  it("defines all 8 canonical narrative phases", () => {
    expect(NARRATIVE_PHASES).toEqual([
      "framing",
      "contradiction",
      "exploration",
      "dead_end",
      "evidence",
      "candidate_selected",
      "decision",
      "continuation",
    ]);

    for (const phase of NARRATIVE_PHASES) {
      expect(NarrativePhaseSchema.parse(phase)).toBe(phase);
    }
  });

  it("rejects unknown narrative phases", () => {
    expect(() => NarrativePhaseSchema.parse("invalid_phase")).toThrow();
  });

  it("validates a complete NarrativeStep", () => {
    const validStep = {
      step_index: 1,
      phase: "framing",
      node_id: "FRAME-problem-01",
      node_type: "FRAME",
      status: "ACTIVE",
      title: "Problem Framing",
      relation: "root",
      is_revisit: false,
      primary_step_index: null,
      card_path: ".ariadne/cards/FRAME-problem-01.md",
      statement: "Initial premise statement",
      narrative_beat: "I began with the objective: Problem Framing.",
      meta: { required_behavior: "Zero regressions" },
    };

    const parsed = NarrativeStepSchema.parse(validStep);
    expect(parsed.step_index).toBe(1);
    expect(parsed.phase).toBe("framing");
    expect(parsed.node_id).toBe("FRAME-problem-01");
  });

  it("validates a full NarrativeProjection payload", () => {
    const projection: NarrativeProjection = {
      schema_version: "1.0.0",
      generated_at: new Date().toISOString(),
      frame_id: "FRAME-problem-01",
      title: "Problem Framing",
      storage_root: ".ariadne",
      steps: [
        {
          step_index: 1,
          phase: "framing",
          node_id: "FRAME-problem-01",
          node_type: "FRAME",
          status: "ACTIVE",
          title: "Problem Framing",
          relation: "root",
          is_revisit: false,
          primary_step_index: null,
          card_path: ".ariadne/cards/FRAME-problem-01.md",
          statement: "Initial premise statement",
          narrative_beat: "I began with the objective: Problem Framing.",
        },
        {
          step_index: 2,
          phase: "dead_end",
          node_id: "CAN-bad-approach",
          node_type: "CAN",
          status: "REJECTED",
          title: "Naive Approach",
          relation: "dead_end_alternative",
          is_revisit: false,
          primary_step_index: null,
          card_path: ".ariadne/cards/CAN-bad-approach.md",
          statement: "Try naive approach",
          rejection_reason: "Excessive complexity and data loss risk",
          narrative_beat: "I considered Naive Approach, but rejected it because: Excessive complexity and data loss risk.",
        },
        {
          step_index: 3,
          phase: "decision",
          node_id: "DEC-locked-path",
          node_type: "DEC",
          status: "DECIDED",
          title: "Adopt robust path",
          relation: "locked_decision",
          is_revisit: false,
          primary_step_index: null,
          card_path: ".ariadne/cards/DEC-locked-path.md",
          statement: "Commit to robust path",
          narrative_beat: "Therefore, I decided to: Adopt robust path.",
        },
      ],
      summary: {
        total_steps: 3,
        dead_ends_count: 1,
        decisions_count: 1,
        unresolved_unknowns_count: 0,
        phases: {
          framing: 1,
          dead_end: 1,
          decision: 1,
        },
      },
    };

    const parsed = NarrativeProjectionSchema.parse(projection);
    expect(parsed.schema_version).toBe("1.0.0");
    expect(parsed.steps.length).toBe(3);
    expect(parsed.summary.dead_ends_count).toBe(1);
  });
});
