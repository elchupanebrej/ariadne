import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const rulesRoot = fileURLToPath(
  new URL("../../.agents/skills/ariadne/rules/", import.meta.url),
);
const rootSkillPath = fileURLToPath(
  new URL("../../.agents/skills/ariadne/SKILL.md", import.meta.url),
);

const readRule = (name: string) =>
  readFileSync(`${rulesRoot}/${name}`, "utf8");

describe("Ariadne governance rules", () => {
  it("publishes the consolidated governance.md file", () => {
    expect(existsSync(`${rulesRoot}/governance.md`)).toBe(true);
  });

  it("contains the complete v5 evidence ladder and claim gate", () => {
    const governance = readRule("governance.md");

    for (let rung = 1; rung <= 10; rung += 1) {
      expect(governance).toMatch(new RegExp(`Rung ${rung}\\b`));
    }
    for (const claimClass of [
      "Syntactic structure",
      "Algorithmic logic",
      "Test suite quality",
      "Boundary contract",
      "Throughput & Latency",
      "Distributed safety",
      "Migration safety",
      "Sustained reliability",
    ]) {
      expect(governance).toContain(claimClass);
    }
    expect(governance).toContain("MSI >= 85%");
  });

  it("defines all v5 roles, depth modes, and invariant rules", () => {
    const governance = readRule("governance.md");

    for (const role of [
      "FramingAgent",
      "DiagnosticAgent",
      "ExplorationAgent",
      "ArchitectureAgent",
      "DynamicsAgent",
      "ImplementationAgent",
      "VerificationAgent",
      "AdversarialReviewerAgent",
    ]) {
      expect(governance).toContain(role);
    }
    for (const mode of ["Fast", "Standard", "Deep"]) {
      expect(governance).toMatch(new RegExp(`\\b${mode}\\b`));
    }
    for (let rule = 1; rule <= 12; rule += 1) {
      expect(governance).toMatch(new RegExp(`Rule ${rule}\\b`));
    }
  });

  it("states the core provenance and invalidation contracts", () => {
    const rootSkill = readFileSync(rootSkillPath, "utf8");
    const governance = readRule("governance.md");

    for (const provenance of [
      "UNKNOWN",
      "ASSUMED",
      "PROPOSED",
      "DERIVED",
      "MEASURED",
      "FACT",
      "DECIDED",
    ]) {
      expect(rootSkill).toContain(provenance);
    }
    expect(rootSkill).toContain("Weakest-Precondition Rule");
    expect(governance).toContain("FALSIFIED");
    expect(governance).toContain("NEEDS_REVIEW");
    expect(governance).toContain("Operational Notice");
  });
});
