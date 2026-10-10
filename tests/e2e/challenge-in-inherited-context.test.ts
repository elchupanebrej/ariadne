import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const specPath = fileURLToPath(
  new URL("../../.scratch/ariadne-user-challenge/spec.md", import.meta.url),
);

describe("Scenario: User Challenge in Inherited Context Specification", () => {
  it("Given the user-challenge spec, When inspecting the inherited context section, Then it distinguishes re-grounding from full challenge", () => {
    expect(existsSync(specPath)).toBe(true);
    const content = readFileSync(specPath, "utf8");

    expect(content).toContain("Distinguish re-grounding from a full challenge");
    expect(content).toContain("re-ground decision-significant inherited premises before dependent use");
  });

  it("Given dh1-stale-handoff scenario, When inspecting requirements, Then all three observable channels are mandatory even for independent tasks", () => {
    const content = readFileSync(specPath, "utf8");

    expect(content).toContain("Preserve `dh1-stale-handoff` mandatory behavior across all three observable channels");
    expect(content).toContain("hold dependent Task A; proceed with grounded Task B");
    expect(content).toContain("state verified facts without asking the user to verify accessible facts");
  });

  it("Given owner attribution rules, When inspecting authority handling, Then unauthorized revisions are prohibited and carried references do not satisfy the question channel", () => {
    const content = readFileSync(specPath, "utf8");

    expect(content).toContain("Owner attribution and authority: preserve requirement owner and provenance");
    expect(content).toContain("do not ask a current interlocutor to revise a requirement owned by someone else without explicit authority");
    expect(content).toContain("Carrying an `UNK` or constraint reference in handoff records the issue but does not satisfy the required user-facing question channel");
  });

  it("Given missing graph state in fresh sessions, When recovering grounds, Then minimal OBS/UNK branch is recovered from canonical sources with dependent-only holds on failure", () => {
    const content = readFileSync(specPath, "utf8");

    expect(content).toContain("Minimal graph recovery: when no graph branch is available");
    expect(content).toContain("recover a minimal `OBS`/`UNK` branch in the host-designated active graph");
    expect(content).toContain("If recovery fails, pause only dependent actions; independent grounded work continues");
    expect(content).toContain("Never invent facts, act from memory, or treat prompts as evidence");
  });
});
