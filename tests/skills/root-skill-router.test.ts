import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const skillPath = fileURLToPath(
  new URL("../../.agents/skills/ariadne/SKILL.md", import.meta.url),
);

const operations = {
  uncertainty: "ariadne-uncertainty",
  frame: "ariadne-frame",
  diagnose: "ariadne-diagnose",
  transform: "ariadne-transform",
  explore: "ariadne-explore",
  knowledge: "ariadne-knowledge",
  dependencies: "ariadne-dependencies",
  dynamics: "ariadne-dynamics",
  value: "ariadne-value",
  validate: "ariadne-validate",
};

describe("Ariadne root skill", () => {
  it("is a concise model-invoked router", () => {
    const skill = readFileSync(skillPath, "utf8");

    expect(skill.split(/\s+/u).filter(Boolean).length).toBeLessThan(1200);
    expect(skill).toMatch(/^---[\s\S]*?description:\s*\S+[\s\S]*?---/u);
    expect(skill).not.toMatch(/^disable-model-invocation:/mu);
  });

  it("contains core vocabulary and provenance lattice inlined", () => {
    const skill = readFileSync(skillPath, "utf8");

    expect(skill).toContain("Problem State Tuple");
    expect(skill).toContain("Provenance Lattice");
    expect(skill).toContain("Weakest-Precondition Rule");
    for (const prefix of ["FRAME-*", "INV-*", "CLM-*", "ASM-*", "HYP-*", "CTR-*", "UNK-*", "CAN-*", "EVDREQ-*", "EVD-*", "DEC-*"]) {
      expect(skill).toContain(prefix);
    }
  });

  it("points each operation trigger to its dedicated sub-skill", () => {
    const skill = readFileSync(skillPath, "utf8");

    for (const [operation, subSkill] of Object.entries(operations)) {
      expect(skill.toLowerCase()).toContain(operation);
      expect(skill).toContain(subSkill);
    }
  });
});
