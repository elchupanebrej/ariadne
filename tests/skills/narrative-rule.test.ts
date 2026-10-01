import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const skillRoot = fileURLToPath(
  new URL("../../.agents/skills/ariadne/", import.meta.url),
);

const readSkill = (rel: string) =>
  readFileSync(`${skillRoot}/${rel}`, "utf8");

describe("Ariadne narrative rule", () => {
  it("publishes rules/narrative.md and routes it from SKILL.md", () => {
    expect(existsSync(`${skillRoot}/rules/narrative.md`)).toBe(true);
    expect(readSkill("rules/narrative.md").trim().length).toBeGreaterThan(0);
    expect(readSkill("SKILL.md")).toContain("rules/narrative.md");
  });

  it("stays registered in example/check.mjs", () => {
    expect(readSkill("example/check.mjs")).toContain("narrative.md");
  });

  it("runs ariadne narrate and voices first-person prose on request or conclusion", () => {
    const rule = readSkill("rules/narrative.md").toLowerCase();

    expect(rule).toContain("ariadne narrate");
    expect(rule).toContain("--json");
    expect(rule).toContain("first-person");
    expect(rule).toMatch(/on request|when.*request/);
    expect(rule).toMatch(/conclud/);
  });

  it("enforces host voicing, dead ends, card links, and scope integrity", () => {
    const rule = readSkill("rules/narrative.md").toLowerCase();

    expect(rule).toMatch(/zero llm|no llm|deterministic/);
    expect(rule).toContain("host");
    expect(rule).toMatch(/dead end|rejection_reason/);
    expect(rule).toContain(".ariadne/cards/");
    expect(rule).toMatch(/waiv/);
  });

  it("honors the epistemic focus boundary", () => {
    const rule = readSkill("rules/narrative.md");

    expect(rule).toMatch(/Epistemic Focus Boundary|ADR-0018|ADR-0019/);
    expect(rule).toMatch(/[Hh]allucinat|only facts|fact fidelity/);
  });
});
