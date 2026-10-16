import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "../..");
const skillPath = join(repoRoot, ".agents/skills/ariadne-integrate/SKILL.md");

describe("Ariadne Skill Integrator (Meta-Skill)", () => {
  it("publishes SKILL.md with valid manual activation frontmatter", () => {
    expect(existsSync(skillPath)).toBe(true);

    const content = readFileSync(skillPath, "utf-8");
    const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    expect(match).not.toBeNull();

    const fm = match![1];
    expect(fm).toMatch(/^name:\s*ariadne-integrate$/m);
    expect(fm).toMatch(/^disable-model-invocation:\s*true$/m);
    expect(fm).toMatch(/^description:\s*.+$/m);
  });

  it("documents manual activation and inherits governance.md", () => {
    const content = readFileSync(skillPath, "utf-8");

    expect(content).toContain("/ariadne-integrate");
    expect(content).toContain("governance.md");
    expect(content).toMatch(/Inherits core vocabulary, provenance lattice, and invariants/i);
  });

  it("defines comprehensive discovery across environment skill roots", () => {
    const content = readFileSync(skillPath, "utf-8").toLowerCase();

    expect(content).toContain("available skills");
    expect(content).toContain(".agents/skills");
    expect(content).toMatch(/config\/skills|builtin\/skills/);
  });

  it("defines an epistemic integration matrix across Ariadne dimensions", () => {
    const content = readFileSync(skillPath, "utf-8");

    expect(content).toContain("ariadne-frame");
    expect(content).toContain("ariadne-diagnose");
    expect(content).toContain("ariadne-explore");
    expect(content).toContain("ariadne-validate");
    expect(content).toContain("ariadne-user-challenge");
    expect(content).toContain("ariadne-narrative");
    expect(content).toMatch(/Evidentiary Ladder/i);
  });

  it("enforces the interactive user dialogue protocol", () => {
    const content = readFileSync(skillPath, "utf-8");

    expect(content).toMatch(/interactive user dialogue/i);
    expect(content).toMatch(/consulting the user|in dialogue with the user/i);
    expect(content).toMatch(/preferences|directives|scoping/i);
  });

  it("enforces the naming and description rewriting rules for automatic agent pickup", () => {
    const content = readFileSync(skillPath, "utf-8");

    // Naming rule: must not collide with base skill name
    expect(content).toMatch(/not use the exact name of the original base skill/i);
    expect(content).toMatch(/ariadne-<augmented-role>|ariadne-epistemic/i);

    // Description rewriting: reformulated triggers so agent picks it up automatically
    expect(content).toMatch(/automatic agent pick-up|automatically select/i);
    expect(content).toMatch(/reformulated description|trigger phrases/i);
  });

  it("includes CLI operations section with --help discoverability", () => {
    const content = readFileSync(skillPath, "utf-8");

    expect(content).toMatch(/## CLI Operations/i);
    expect(content).toContain("ariadne status");
    expect(content).toContain("--help");
  });
});
