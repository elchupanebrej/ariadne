import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const skillsRoot = fileURLToPath(
  new URL("../../.agents/skills/", import.meta.url),
);

const readSubSkill = (name: string) =>
  readFileSync(`${skillsRoot}/${name}/SKILL.md`, "utf8");

describe("Ariadne system operation skills", () => {
  it("publishes dependencies, dynamics, value, and validate entrypoints", () => {
    for (const name of [
      "ariadne-dependencies",
      "ariadne-dynamics",
      "ariadne-value",
      "ariadne-validate",
    ]) {
      expect(existsSync(`${skillsRoot}/${name}/SKILL.md`)).toBe(true);
    }
  });

  it("defines change-radius coupling and dependency records", () => {
    const dependencies = readSubSkill("ariadne-dependencies");

    for (const contract of [
      "DEP-",
      "change radius",
      "schema coupling",
      "deployment coupling",
      "event coupling",
      "migration coupling",
      "data ownership",
    ]) {
      expect(dependencies.toLowerCase()).toContain(contract.toLowerCase());
    }
  });

  it("defines dynamic queues, retries, and metastable failures", () => {
    const dynamics = readSubSkill("ariadne-dynamics");

    for (const contract of [
      "DYN-",
      "Little's Law",
      "p99",
      "retry storm",
      "metastable",
      "version skew",
      "backpressure",
    ]) {
      expect(dynamics.toLowerCase()).toContain(contract.toLowerCase());
    }
  });

  it("defines hard-requirement filtering and transition lifecycle gates", () => {
    const value = readSubSkill("ariadne-value");
    const validate = readSubSkill("ariadne-validate");

    for (const contract of [
      "VAL-SELECT-",
      "hard requirement",
      "non-compensatory",
      "Adversarial Critique",
      "uncertainty",
    ]) {
      expect(value.toLowerCase()).toContain(contract.toLowerCase());
    }
    for (const state of [
      "PROPOSED",
      "EXPANDED",
      "DUAL_RUNNING",
      "MIGRATING",
      "CONTRACTED",
      "RETIRED",
    ]) {
      expect(validate).toContain(state);
    }
    for (const field of [
      "target_mechanism_ref",
      "retirement_predicate",
      "expiration_deadline",
      "cleanup_verification_test",
    ]) {
      expect(validate).toContain(field);
    }
  });
});
