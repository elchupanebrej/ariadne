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

  it("states the core provenance, problem state tuple, and invalidation contracts", () => {
    const governance = readRule("governance.md");
    const rootSkill = readFileSync(rootSkillPath, "utf8");

    expect(governance).toContain("Problem State Tuple");
    expect(governance).toContain("Provenance Lattice");
    expect(governance).toContain("Weakest-Precondition Rule");
    expect(rootSkill).toContain("rules/governance.md");

    for (const prefix of [
      "FRAME-*",
      "INV-*",
      "CLM-*",
      "ASM-*",
      "HYP-*",
      "CTR-*",
      "UNK-*",
      "CAN-*",
      "EVDREQ-*",
      "EVD-*",
      "DEC-*",
    ]) {
      expect(governance).toContain(prefix);
    }

    for (const provenance of [
      "UNKNOWN",
      "ASSUMED",
      "PROPOSED",
      "DERIVED",
      "MEASURED",
      "FACT",
      "DECIDED",
    ]) {
      expect(governance).toContain(provenance);
    }
    expect(governance).toContain("FALSIFIED");
    expect(governance).toContain("NEEDS_REVIEW");
    expect(governance).toContain("Operational Notice");
  });

  it("ensures all 15 ariadne skills reference governance.md", () => {
    const ariadneSkills = [
      "ariadne",
      "ariadne-prime",
      "ariadne-uncertainty",
      "ariadne-frame",
      "ariadne-diagnose",
      "ariadne-transform",
      "ariadne-explore",
      "ariadne-knowledge",
      "ariadne-dependencies",
      "ariadne-dynamics",
      "ariadne-value",
      "ariadne-validate",
      "ariadne-narrative",
      "ariadne-user-challenge",
      "ariadne-integrate",
    ];

    for (const skill of ariadneSkills) {
      const skillFile = fileURLToPath(
        new URL(`../../.agents/skills/${skill}/SKILL.md`, import.meta.url),
      );
      const content = readFileSync(skillFile, "utf8");
      expect(content, `${skill} must reference governance.md`).toContain("governance.md");
    }
  });
});
