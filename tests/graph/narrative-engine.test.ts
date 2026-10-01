import { describe, expect, it } from "vitest";
import { NarrativeProjectionSchema } from "../../src/core/schemas/narrative.js";
import type { GraphEvent } from "../../src/graph/domain.js";
import {
  linearizeDeliberation,
  renderNarrativeMarkdown,
} from "../../src/graph/narrative-engine.js";
import { fold } from "../../src/graph/traversal.js";

const node = (id: string, type: string, fields: Record<string, unknown> = {}): GraphEvent => ({
  kind: "node",
  node: {
    provenance_type: "PROPOSED",
    statement: `Statement of ${id}.`,
    title: `Title of ${id}`,
    status: "ACTIVE",
    ...fields,
    id,
    type,
  } as never,
});

const edge = (source: string, type: string, target: string): GraphEvent => ({
  kind: "edge",
  edge: { source, target, type } as never,
});

const linearEvents = (): GraphEvent[] => [
  node("FRAME-t1", "FRAME", { title: "Linear inquiry" }),
  node("CTR-t1", "CTR", { title: "Core tension" }),
  node("CAN-t1", "CAN", { title: "Candidate mechanism" }),
  node("EVD-t1", "EVD", { title: "Supporting finding", verdict: "SUPPORTED" }),
  node("DEC-t1", "DEC", { title: "Locked decision", status: "DECIDED" }),
  edge("CTR-t1", "references", "FRAME-t1"),
  edge("CAN-t1", "derived_from", "CTR-t1"),
  edge("EVD-t1", "supports", "CAN-t1"),
  edge("DEC-t1", "derived_from", "CAN-t1"),
];

describe("linearizeDeliberation", () => {
  it("emits a linear path in 1-based phase order", () => {
    const projection = linearizeDeliberation(linearEvents(), { frameId: "FRAME-t1" });

    expect(projection.frame_id).toBe("FRAME-t1");
    expect(projection.schema_version).toBe("1.0.0");
    expect(projection.steps.map((step) => step.step_index)).toEqual([1, 2, 3, 4, 5]);
    expect(projection.steps.map((step) => step.phase)).toEqual([
      "framing",
      "contradiction",
      "exploration",
      "evidence",
      "decision",
    ]);
    expect(projection.steps.map((step) => step.relation)).toEqual([
      "root",
      "core_tension",
      "explored_candidate",
      "supporting_evidence",
      "locked_decision",
    ]);
    expect(NarrativeProjectionSchema.parse(projection)).toBeTruthy();
  });

  it("routes rejected candidates and falsified evidence to dead_end with reasons", () => {
    const events: GraphEvent[] = [
      ...linearEvents(),
      node("CAN-rej-1", "CAN", {
        title: "Rejected approach",
        status: "REJECTED",
        rejection_reason: "Violates the focus boundary.",
      }),
      node("EVD-fals-1", "EVD", { title: "Falsifying finding", verdict: "FALSIFIED" }),
      node("CAN-win-1", "CAN", { title: "Winning mechanism", status: "SELECTED" }),
      edge("CAN-rej-1", "derived_from", "CTR-t1"),
      edge("EVD-fals-1", "supports", "CAN-rej-1"),
      edge("CAN-win-1", "derived_from", "CTR-t1"),
    ];
    const projection = linearizeDeliberation(events, { frameId: "FRAME-t1" });
    const byId = new Map(projection.steps.map((step) => [step.node_id, step]));

    expect(byId.get("CAN-rej-1")?.phase).toBe("dead_end");
    expect(byId.get("CAN-rej-1")?.relation).toBe("falsified_or_rejected");
    expect(byId.get("CAN-rej-1")?.rejection_reason).toBe("Violates the focus boundary.");
    expect(byId.get("EVD-fals-1")?.phase).toBe("dead_end");
    expect(byId.get("EVD-fals-1")?.relation).toBe("falsifying_evidence");
    expect(byId.get("EVD-fals-1")?.evidence_verdict).toBe("FALSIFIED");
    expect(byId.get("CAN-win-1")?.phase).toBe("candidate_selected");
    expect(byId.get("CAN-win-1")?.relation).toBe("winning_candidate");
    expect(projection.summary.dead_ends_count).toBe(2);
    expect(NarrativeProjectionSchema.parse(projection)).toBeTruthy();
  });

  it("marks multi-parent nodes as revisits with primary step pointers", () => {
    const events: GraphEvent[] = [
      node("FRAME-m1", "FRAME", { title: "First inquiry" }),
      node("FRAME-m2", "FRAME", { title: "Second inquiry" }),
      node("ASM-shared-1", "ASM", { title: "Shared assumption" }),
      edge("ASM-shared-1", "references", "FRAME-m1"),
      edge("ASM-shared-1", "references", "FRAME-m2"),
    ];
    const projection = linearizeDeliberation(events);
    const shared = projection.steps.filter((step) => step.node_id === "ASM-shared-1");

    expect(projection.frame_id).toBeNull();
    expect(shared).toHaveLength(2);
    expect(shared[0]?.is_revisit).toBe(false);
    expect(shared[0]?.primary_step_index).toBeNull();
    expect(shared[1]?.is_revisit).toBe(true);
    expect(shared[1]?.primary_step_index).toBe(shared[0]?.step_index);
    expect(NarrativeProjectionSchema.parse(projection)).toBeTruthy();
  });

  it("places waived unknowns in framing as conscious concessions", () => {
    const events: GraphEvent[] = [
      node("FRAME-w1", "FRAME", { title: "Waiver inquiry" }),
      node("UNK-w1", "UNK", {
        title: "Accepted risk",
        status: "WAIVED",
        waived_by: "DEC-w1",
      }),
      edge("UNK-w1", "references", "FRAME-w1"),
    ];
    const projection = linearizeDeliberation(events, { frameId: "FRAME-w1" });
    const waived = projection.steps.find((step) => step.node_id === "UNK-w1");

    expect(waived?.phase).toBe("framing");
    expect(waived?.relation).toBe("waived_unknown");
    expect(waived?.waived_by).toBe("DEC-w1");
    expect(NarrativeProjectionSchema.parse(projection)).toBeTruthy();
  });

  it("terminates on cyclic graphs without duplicating nodes", () => {
    const events: GraphEvent[] = [
      node("FRAME-c1", "FRAME", { title: "Cyclic inquiry" }),
      node("HYP-ca-1", "HYP", { title: "Hypothesis A" }),
      node("HYP-cb-1", "HYP", { title: "Hypothesis B" }),
      edge("HYP-ca-1", "references", "FRAME-c1"),
      edge("HYP-cb-1", "references", "HYP-ca-1"),
      edge("HYP-ca-1", "references", "HYP-cb-1"),
    ];
    const projection = linearizeDeliberation(events, { frameId: "FRAME-c1" });
    const ids = projection.steps.map((step) => step.node_id);

    expect(ids).toContain("HYP-ca-1");
    expect(ids).toContain("HYP-cb-1");
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("appends orphaned nodes after frame-rooted trees in forest mode", () => {
    const events: GraphEvent[] = [
      ...linearEvents(),
      node("CAN-orphan-1", "CAN", { title: "Orphaned candidate" }),
    ];
    const projection = linearizeDeliberation(events);
    const ids = projection.steps.map((step) => step.node_id);

    expect(ids.at(-1)).toBe("CAN-orphan-1");
    expect(ids.indexOf("FRAME-t1")).toBeLessThan(ids.indexOf("CAN-orphan-1"));
  });

  it("accepts a pre-folded graph", () => {
    const projection = linearizeDeliberation(fold(linearEvents()), { frameId: "FRAME-t1" });

    expect(projection.steps.map((step) => step.node_id)).toEqual([
      "FRAME-t1",
      "CTR-t1",
      "CAN-t1",
      "EVD-t1",
      "DEC-t1",
    ]);
    expect(NarrativeProjectionSchema.parse(projection)).toBeTruthy();
  });

  it("throws for an unknown frame id", () => {
    expect(() => linearizeDeliberation(linearEvents(), { frameId: "FRAME-nope" })).toThrow(
      "Unknown FRAME: FRAME-nope",
    );
  });
});

describe("renderNarrativeMarkdown", () => {
  it("renders phase headings, card links, dead-end and waived callouts", () => {
    const events: GraphEvent[] = [
      ...linearEvents(),
      node("CAN-rej-1", "CAN", {
        title: "Rejected approach",
        status: "REJECTED",
        rejection_reason: "Too risky.",
      }),
      node("UNK-w1", "UNK", {
        title: "Accepted risk",
        status: "WAIVED",
        waived_by: "DEC-t1",
      }),
      edge("CAN-rej-1", "derived_from", "CTR-t1"),
      edge("UNK-w1", "references", "FRAME-t1"),
    ];
    const projection = linearizeDeliberation(events, { frameId: "FRAME-t1" });
    const markdown = renderNarrativeMarkdown(projection);

    expect(markdown).toContain("# Deliberative Narrative: Linear inquiry");
    expect(markdown).toContain("`FRAME-t1`");
    expect(markdown).toContain("## 1. Problem Framing & Grounding");
    expect(markdown).toContain("## 4. Falsified Directions & Dead Ends");
    expect(markdown).toContain("## 7. Locked Decisions & Commitments");
    expect(markdown).toContain("[FRAME-t1](.ariadne/cards/FRAME-t1.md)");
    expect(markdown).toContain("**Dead End Reason**: Too risky.");
    expect(markdown).toContain("**Waived**: DEC-t1");
  });

  it("annotates revisits with their primary step index", () => {
    const events: GraphEvent[] = [
      node("FRAME-m1", "FRAME", { title: "First inquiry" }),
      node("FRAME-m2", "FRAME", { title: "Second inquiry" }),
      node("ASM-shared-1", "ASM", { title: "Shared assumption" }),
      edge("ASM-shared-1", "references", "FRAME-m1"),
      edge("ASM-shared-1", "references", "FRAME-m2"),
    ];
    const markdown = renderNarrativeMarkdown(linearizeDeliberation(events));

    expect(markdown).toMatch(/referenced from step \d+/);
  });
});
