import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const skillsRoot = fileURLToPath(
  new URL("../../.agents/skills/", import.meta.url),
);

const readSubSkill = (name: string) =>
  readFileSync(`${skillsRoot}/${name}/SKILL.md`, "utf8");

describe("Ariadne solution-space skills", () => {
  it("publishes transform, explore, and knowledge sub-skill entrypoints", () => {
    for (const name of ["ariadne-transform", "ariadne-explore", "ariadne-knowledge"]) {
      expect(existsSync(`${skillsRoot}/${name}/SKILL.md`)).toBe(true);
    }
  });

  it("keeps the complete 36-technique index and trimming contract", () => {
    const transform = readSubSkill("ariadne-transform");

    for (const operation of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      for (let technique = 1; technique <= (operation === 3 ? 5 : operation === 6 ? 3 : 4); technique += 1) {
        expect(transform).toMatch(new RegExp(`Technique ${operation}\\.${technique}\\b`));
      }
    }
    expect(transform).toContain("Trimming");
    expect(transform).toContain("Separation in Time");
    expect(transform).toContain("Separation in State/Data");
    expect(transform).toContain("Separation in Operating Condition");
    expect(transform).toContain("Separation across System Boundary");
  });

  it("defines diverse candidate generation and the nine-box operator", () => {
    const explore = readSubSkill("ariadne-explore");

    for (const principle of [
      "Time",
      "State/Data",
      "Operating Condition",
      "System Boundary",
    ]) {
      expect(explore).toContain(principle);
    }
    expect(explore).toContain("9-Box");
    expect(explore).toContain("SPACE-");
    expect(explore).toContain("CAN-01");
    expect(explore).toContain("CAN-02");
    expect(explore).toContain("CAN-03");
  });

  it("defines low-cost discriminating tests for unknowns", () => {
    const knowledge = readSubSkill("ariadne-knowledge");

    for (const contract of [
      "UNK-",
      "EVDREQ-",
      "discriminating",
      "Lowest-Cost",
      "research",
    ]) {
      expect(knowledge.toLowerCase()).toContain(contract.toLowerCase());
    }
  });
});
