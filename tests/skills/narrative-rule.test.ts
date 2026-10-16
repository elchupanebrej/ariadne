import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const narrativeSkillRoot = fileURLToPath(
  new URL("../../.agents/skills/ariadne-narrative/", import.meta.url),
);
const rootSkillPath = fileURLToPath(
  new URL("../../.agents/skills/ariadne/SKILL.md", import.meta.url),
);

const readNarrativeSkill = (rel = "SKILL.md") =>
  readFileSync(`${narrativeSkillRoot}/${rel}`, "utf8");

describe("Ariadne narrative sub-skill", () => {
  it("publishes SKILL.md and routes it from root SKILL.md", () => {
    expect(existsSync(`${narrativeSkillRoot}/SKILL.md`)).toBe(true);
    expect(readNarrativeSkill("SKILL.md").trim().length).toBeGreaterThan(0);
    expect(readFileSync(rootSkillPath, "utf8")).toContain("ariadne-narrative");
  });

  it("references governance.md", () => {
    expect(readNarrativeSkill("SKILL.md")).toContain("governance.md");
  });

  it("runs ariadne narrate and voices first-person prose on request or conclusion", () => {
    const rule = readNarrativeSkill("SKILL.md").toLowerCase();

    expect(rule).toContain("ariadne narrate");
    expect(rule).toContain("--json");
    expect(rule).toContain("first-person");
    expect(rule).toMatch(/on request|when.*request/);
    expect(rule).toMatch(/conclud/);
  });

  it("enforces host voicing, dead ends, card links, and scope integrity", () => {
    const rule = readNarrativeSkill("SKILL.md").toLowerCase();

    expect(rule).toMatch(/zero llm|no llm|deterministic/);
    expect(rule).toContain("host");
    expect(rule).toMatch(/dead end|rejection_reason/);
    expect(rule).toContain(".ariadne/cards/");
    expect(rule).toMatch(/waiv/);
  });

  it("honors the epistemic focus boundary", () => {
    const rule = readNarrativeSkill("SKILL.md");

    expect(rule).toMatch(/Epistemic Focus Boundary|ADR-0018|ADR-0019/);
    expect(rule).toMatch(/[Hh]allucinat|only facts|fact fidelity/);
  });
});
