import { describe, expect, it } from "vitest";
import { EdgeSchema, type EdgeType } from "../../../src/core/schemas/edges.js";

const valid = (type: EdgeType, source: string, target: string): boolean =>
  EdgeSchema.safeParse({ source, target, type }).success;

describe("directed edge endpoint contracts", () => {
  it.each([
    ["supports", "EVD-1", "HYP-1"],
    ["contradicts", "HYP-1", "ASM-1"],
    ["depends_on", "CAN-1", "ASM-1"],
    ["derived_from", "CLM-1", "OBS-1"],
    ["depends_on", "VAL-SELECT-1", "UNK-1"],
    ["derived_from", "TRF-1", "EVD-1"],
    ["falsifies", "EVD-1", "ASM-1"],
    ["invalidates", "ASM-1", "CAN-1"],
    ["satisfies", "CAN-1", "CLM-1"],
    ["violates", "EVD-1", "CLM-1"],
    ["references", "DEC-1", "OBS-1"],
    ["answers", "EVD-1", "EVDREQ-1"],
    ["tests", "EVD-1", "CAN-1"],
    ["supersedes", "DEC-1", "DEC-2"],
  ] as const)("accepts the canonical %s pair", (type, source, target) => {
    expect(valid(type, source, target)).toBe(true);
  });

  it.each([
    ["supports", "EVDREQ-1", "HYP-1"],
    ["contradicts", "EVD-1", "EVDREQ-1"],
    ["depends_on", "EVD-1", "ASM-1"],
    ["derived_from", "EVDREQ-1", "EVD-1"],
    ["falsifies", "EVDREQ-1", "ASM-1"],
    ["invalidates", "EVDREQ-1", "CAN-1"],
    ["satisfies", "EVDREQ-1", "EVD-1"],
    ["violates", "EVDREQ-1", "EVD-1"],
    ["references", "TASK-1", "TASK-1"],
    ["answers", "EVDREQ-1", "EVD-1"],
    ["tests", "CLM-1", "CAN-1"],
    ["supersedes", "DEC-1", "CAN-1"],
  ] as const)("rejects the invalid %s pair", (type, source, target) => {
    expect(valid(type, source, target)).toBe(false);
  });

  it("keeps unresolved premises valid so the epistemic gate can diagnose them", () => {
    expect(valid("depends_on", "DEC-1", "ASM-1")).toBe(true);
    expect(valid("depends_on", "DEC-1", "UNK-1")).toBe(true);
  });

  it("accepts semantic aliases such as explained_by and tracks as derived_from", () => {
    const explainedBy = EdgeSchema.parse({
      source: "OBS-1",
      target: "HYP-1",
      type: "explained_by",
    });
    expect(explainedBy).toEqual({
      source: "OBS-1",
      target: "HYP-1",
      type: "derived_from",
    });

    const tracks = EdgeSchema.parse({
      source: "FRAME-1",
      target: "OBS-1",
      relation: "tracks",
    });
    expect(tracks).toEqual({
      source: "FRAME-1",
      target: "OBS-1",
      type: "derived_from",
    });

    const fulfills = EdgeSchema.parse({
      source: "CAN-1",
      target: "FRAME-1",
      type: "fulfills",
    });
    expect(fulfills).toEqual({
      source: "CAN-1",
      target: "FRAME-1",
      type: "satisfies",
    });

    const resolves = EdgeSchema.parse({
      source: "DEC-1",
      target: "CTR-1",
      type: "resolves",
    });
    expect(resolves).toEqual({
      source: "DEC-1",
      target: "CTR-1",
      type: "satisfies",
    });

    const chooses = EdgeSchema.parse({
      source: "DEC-1",
      target: "CAN-1",
      relation: "chooses",
    });
    expect(chooses).toEqual({
      source: "DEC-1",
      target: "CAN-1",
      type: "supports",
    });
  });
});
