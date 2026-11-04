import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { materializedSkillPaths, resolveMaterializedSkill, resolveNavigatorSkill } from "../../scripts/lib/generation-skills.mjs";

const id = `generation:${"a".repeat(64)}`;
const roots: string[] = [];

function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), "ariadne-generation-skills-"));
  roots.push(root);
  const navigation = join(root, id.slice("generation:".length), "projection", ".harness-lab", "navigation");
  mkdirSync(navigation, { recursive: true });
  writeFileSync(join(navigation, "skill-catalog.json"), JSON.stringify({
    skills: [
      {
        skill_id: "bundle:shared:testing-core",
        bundle_ref: "bundle:shared:testing-core",
        slug: "tdd-core",
        task_capabilities: ["master-phase:phase:tdd-implementation"],
        capability_metadata: { task_type: "testing" },
      },
      {
        skill_id: "bundle:shared:debugging-core",
        bundle_ref: "bundle:shared:debugging-core",
        slug: "diagnosis-core",
        task_capabilities: ["master-phase:phase:root-cause-diagnosis"],
        capability_metadata: { task_type: "debugging" },
      },
    ],
  }));
  writeFileSync(join(navigation, "generation-manifest.json"), JSON.stringify({
    namespace: { managed_skill_slugs: ["tdd-core", "diagnosis-core"] },
    expected_outputs: [
      ".agents/skills/ariadne-navigator/SKILL.md",
      ".agents/skills/tdd-core/SKILL.md",
      ".agents/skills/diagnosis-core/SKILL.md",
    ],
  }));
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("generation skill resolution", () => {
  it("resolves discovery skills by capability rather than a fixed slug", () => {
    const root = fixture();
    expect(resolveMaterializedSkill(root, id, { capabilityId: "master-phase:phase:tdd-implementation" }).slug).toBe("tdd-core");
    expect(resolveMaterializedSkill(root, id, { taskType: "debugging" }).slug).toBe("diagnosis-core");
    expect(materializedSkillPaths(root, id)).toEqual([
      "projection/.agents/skills/tdd-core/SKILL.md",
      "projection/.agents/skills/diagnosis-core/SKILL.md",
    ]);
  });

  it("derives the navigator from the manifest instead of a constant", () => {
    const root = fixture();
    expect(resolveNavigatorSkill(root, id)).toEqual({
      slug: "ariadne-navigator",
      path: "projection/.agents/skills/ariadne-navigator/SKILL.md",
    });
  });

  it("fails clearly when the manifest has no matching skill", () => {
    const root = fixture();
    expect(() => resolveMaterializedSkill(root, id, { capabilityId: "capability:missing" })).toThrow(/no materialized skill matches/);
  });
});
