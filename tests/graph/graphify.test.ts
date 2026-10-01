import { describe, expect, it } from "vitest";
import type { GraphEvent } from "../../src/graph/domain.js";
import { buildGraphifyJson } from "../../src/graph/graphify.js";

const node = (id: string, fields: Record<string, unknown> = {}): GraphEvent => ({
  kind: "node",
  node: {
    provenance_type: "PROPOSED",
    statement: `Statement of ${id}.`,
    title: `Title of ${id}`,
    ...fields,
    id,
    type: id.split("-")[0],
  } as never,
});

const edge = (source: string, type: string, target: string): GraphEvent => ({
  kind: "edge",
  edge: { source, target, type } as never,
});

const events: GraphEvent[] = [
  node("FRAME-gf-1", { provenance_type: "FACT", status: "ACTIVE" }),
  node("CLM-gf-1", { provenance_type: "DERIVED" }),
  node("CTR-gf-1", { title: "Tension" }),
  node("CAN-gf-1", {
    title: "Candidate one",
    falsification_conditions: ["Cache hit rate stays flat"],
    adversarial_critique: "Risk: eviction policy hides the win.",
  }),
  node("EVDREQ-gf-1"),
  node("EVD-gf-1", { provenance_type: "MEASURED", status: "OBSERVED" }),
  node("TRANS-gf-1"),
  node("DEC-gf-1", { provenance_type: "DECIDED" }),
  node("HYP-gf-sup", { status: "SUPERSEDED" }),
  node("UNK-gf-waiv", { status: "WAIVED" }),
  node("ASM-gf-inv", { status: "INVALIDATED" }),
  node("CLM-gf-rej", { status: "REJECTED" }),
  edge("EVD-gf-1", "supports", "CAN-gf-1"),
  edge("EVD-gf-1", "falsifies", "HYP-gf-sup"),
  edge("EVD-gf-1", "proves", "CLM-gf-1"),
  edge("CAN-gf-1", "depends_on", "FRAME-gf-1"),
  edge("DEC-gf-1", "derived_from", "FRAME-gf-1"),
  edge("CTR-gf-1", "contradicts", "CLM-gf-1"),
];

const data = buildGraphifyJson(events, { cardsPrefix: ".ariadne/cards" });
const nodeById = new Map(data.nodes.map((entry) => [entry.id, entry]));

describe("buildGraphifyJson (pure node-link projection)", () => {
  it("emits a NetworkX node-link structure", () => {
    expect(data.directed).toBe(true);
    expect(data.multigraph).toBe(false);
    expect(data.graph).toEqual({
      name: "Ariadne Epistemic Graph",
      description: "Interactive epistemic knowledge graph exported for Graphify",
    });
    const ids = data.nodes.map((entry) => entry.id);
    expect(ids).toEqual([...ids].sort((left, right) => left.localeCompare(right)));
    expect(new Set(ids)).toEqual(
      new Set(events.flatMap((event) => (event.kind === "node" ? [event.node.id] : []))),
    );
    expect(buildGraphifyJson(events, { cardsPrefix: "cards", name: "Custom" }).graph.name).toBe(
      "Custom",
    );
  });

  it("maps every type group to communities 0..6", () => {
    expect(nodeById.get("FRAME-gf-1")).toMatchObject({ community: 0, community_name: "Structure" });
    expect(nodeById.get("CLM-gf-1")).toMatchObject({ community: 1, community_name: "Claims" });
    expect(nodeById.get("CTR-gf-1")).toMatchObject({ community: 2, community_name: "Conflict" });
    expect(nodeById.get("CAN-gf-1")).toMatchObject({ community: 3, community_name: "Mechanisms" });
    expect(nodeById.get("EVDREQ-gf-1")).toMatchObject({
      community: 4,
      community_name: "Evidence",
    });
    expect(nodeById.get("TRANS-gf-1")).toMatchObject({
      community: 5,
      community_name: "Transitions",
    });
    expect(nodeById.get("DEC-gf-1")).toMatchObject({ community: 6, community_name: "Decisions" });
    expect([...new Set(data.nodes.map((entry) => entry.community))].sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("marks terminal statuses in labels and keeps status in metadata", () => {
    expect(nodeById.get("HYP-gf-sup")?.label).toBe("HYP-gf-sup: Title of HYP-gf-sup [SUPERSEDED]");
    expect(nodeById.get("UNK-gf-waiv")?.label).toBe("UNK-gf-waiv: Title of UNK-gf-waiv [WAIVED]");
    expect(nodeById.get("ASM-gf-inv")?.label).toBe("ASM-gf-inv: Title of ASM-gf-inv [INVALIDATED]");
    expect(nodeById.get("CLM-gf-rej")?.label).toBe("CLM-gf-rej: Title of CLM-gf-rej [REJECTED]");
    expect(nodeById.get("EVD-gf-1")?.label).toBe("EVD-gf-1: Title of EVD-gf-1");
    expect(nodeById.get("FRAME-gf-1")?.label).toBe("FRAME-gf-1: Title of FRAME-gf-1");
    expect(nodeById.get("HYP-gf-sup")?.status).toBe("SUPERSEDED");
  });

  it("attaches card links, provenance, and statement metadata", () => {
    expect(nodeById.get("CAN-gf-1")).toMatchObject({
      file_type: "epistemic",
      source_file: ".ariadne/cards/CAN-gf-1.md",
      provenance_type: "PROPOSED",
      statement: "Statement of CAN-gf-1.",
      falsification: ["Cache hit rate stays flat"],
      critique: "Risk: eviction policy hides the win.",
    });
    expect(nodeById.get("FRAME-gf-1")).toMatchObject({ provenance_type: "FACT" });
  });

  it("classifies edge confidence by empirical relation", () => {
    const relation = (source: string, target: string) =>
      data.links.find((link) => link.source === source && link.target === target);
    expect(relation("EVD-gf-1", "CAN-gf-1")).toEqual({
      source: "EVD-gf-1",
      target: "CAN-gf-1",
      relation: "supports",
      confidence: "EXTRACTED",
    });
    expect(relation("EVD-gf-1", "HYP-gf-sup")?.confidence).toBe("EXTRACTED");
    expect(relation("EVD-gf-1", "CLM-gf-1")).toMatchObject({ relation: "proves", confidence: "EXTRACTED" });
    expect(relation("CAN-gf-1", "FRAME-gf-1")?.confidence).toBe("INFERRED");
    expect(relation("DEC-gf-1", "FRAME-gf-1")?.confidence).toBe("INFERRED");
    expect(relation("CTR-gf-1", "CLM-gf-1")?.confidence).toBe("INFERRED");
    expect(data.links).toHaveLength(events.filter((event) => event.kind === "edge").length);
  });

  it("survives JSON round-trip as valid node-link data", () => {
    expect(JSON.parse(JSON.stringify(data))).toEqual(data);
  });
});
