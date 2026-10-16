import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const skillsRoot = fileURLToPath(
  new URL("../../.agents/skills/", import.meta.url),
);

const readSubSkill = (name: string) =>
  readFileSync(`${skillsRoot}/${name}/SKILL.md`, "utf8");

describe("Ariadne operation skills", () => {
  it("publishes frame and diagnose sub-skill entrypoints", () => {
    expect(existsSync(`${skillsRoot}/ariadne-frame/SKILL.md`)).toBe(true);
    expect(existsSync(`${skillsRoot}/ariadne-diagnose/SKILL.md`)).toBe(true);
  });

  it("defines the public frame artifact and separation contract", () => {
    const frame = readSubSkill("ariadne-frame").toLowerCase();

    for (const contract of [
      "FRAME-",
      "Behavioral Requirement",
      "Proposed Mechanism",
      "Hoare",
      "observable",
      "technology-agnostic",
    ]) {
      expect(frame).toContain(contract.toLowerCase());
    }
  });

  it("defines falsifiable diagnosis and differential hypotheses", () => {
    const diagnose = readSubSkill("ariadne-diagnose");

    for (const contract of [
      "HYP-",
      "Causal Hypothesis",
      "causal DAG",
      "differential",
      "falsification",
      "EVDREQ-",
    ]) {
      expect(diagnose).toContain(contract);
    }
  });
});
