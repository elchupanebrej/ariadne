import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "../..");

describe("Scenario: Skill Guard in bundled skills", () => {
  it("Scenario: Frontmatter of bundled skills states CLI is required and remains valid YAML", () => {
    for (const skill of ["ariadne", "ariadne-prime"]) {
      const skillPath = join(repoRoot, ".agents/skills", skill, "SKILL.md");
      expect(existsSync(skillPath), `${skill}/SKILL.md must exist`).toBe(true);

      const content = readFileSync(skillPath, "utf-8");
      const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      expect(match, `${skill}/SKILL.md must contain valid YAML frontmatter delimiters`).not.toBeNull();

      const fm = match![1];

      // Valid name matching skill directory
      const nameMatch = fm.match(/^name:\s*([^\r\n]+)$/m);
      expect(nameMatch, `${skill} frontmatter must contain 'name'`).not.toBeNull();
      expect(nameMatch![1].trim()).toBe(skill);

      // Non-empty description
      const descMatch = fm.match(/^description:\s*([^\r\n]+)/m);
      expect(descMatch, `${skill} frontmatter must contain 'description'`).not.toBeNull();
      expect(descMatch![1].trim().length).toBeGreaterThan(0);

      // Explicit statement that the CLI is required
      expect(
        fm,
        `${skill} frontmatter must state that the ariadne-reasoning CLI is required`,
      ).toMatch(/Requires the `ariadne-reasoning` CLI\./);

      // Only valid fields for third-party discovery: name, description, and optional disable-model-invocation
      const lines = fm.split(/\r?\n/).filter((line) => line.trim().length > 0 && !line.startsWith("#"));
      const allowedKeys = ["name", "description", "disable-model-invocation"];
      for (const line of lines) {
        if (/^\s+/.test(line)) {
          // Multiline continuation is permitted for description
          continue;
        }
        const keyMatch = line.match(/^([a-z0-9_-]+):/);
        expect(keyMatch, `Line '${line}' must be a valid YAML key-value mapping`).not.toBeNull();
        expect(
          allowedKeys,
          `Frontmatter key '${keyMatch![1]}' in ${skill} must be one of ${allowedKeys.join(", ")}`,
        ).toContain(keyMatch![1]);
      }
    }
  });

  it("Scenario: CLI guard precedes graph artifact operations with binary resolution order", () => {
    for (const skill of ["ariadne", "ariadne-prime"]) {
      const skillPath = join(repoRoot, ".agents/skills", skill, "SKILL.md");
      const content = readFileSync(skillPath, "utf-8");

      // Verify CLI guard exists
      const guardMatch = content.match(/\*\*CLI guard\.\*\*/);
      expect(guardMatch, `${skill}/SKILL.md must declare **CLI guard.**`).not.toBeNull();
      const guardIndex = content.indexOf(guardMatch![0]);

      // Verify binary resolution order: tries `ariadne`, then `npx ariadne`
      const resolutionPattern = /resolve the binary:\s*`ariadne`,\s*then\s*`npx ariadne`/i;
      expect(content, `${skill}/SKILL.md must declare binary resolution order: ariadne then npx ariadne`).toMatch(
        resolutionPattern,
      );

      const ariadnePos = content.indexOf("`ariadne`", guardIndex);
      const npxAriadnePos = content.indexOf("`npx ariadne`", guardIndex);
      expect(ariadnePos).toBeGreaterThan(-1);
      expect(npxAriadnePos).toBeGreaterThan(ariadnePos);

      // Verify CLI guard precedes graph artifact operations
      if (skill === "ariadne") {
        const freshnessPos = content.indexOf("`ariadne freshness`");
        const reportPos = content.indexOf("`ariadne report`");
        const vizPos = content.indexOf("`ariadne viz`");
        const narratePos = content.indexOf("`ariadne narrate`");

        expect(freshnessPos, "ariadne freshness must be present").toBeGreaterThan(-1);
        expect(reportPos, "ariadne report must be present").toBeGreaterThan(-1);
        expect(vizPos, "ariadne viz must be present").toBeGreaterThan(-1);
        expect(narratePos, "ariadne narrate must be present").toBeGreaterThan(-1);

        expect(guardIndex, "CLI guard must precede ariadne freshness").toBeLessThan(freshnessPos);
        expect(guardIndex, "CLI guard must precede ariadne report").toBeLessThan(reportPos);
        expect(guardIndex, "CLI guard must precede ariadne viz").toBeLessThan(vizPos);
        expect(guardIndex, "CLI guard must precede ariadne narrate").toBeLessThan(narratePos);
      } else if (skill === "ariadne-prime") {
        const reportPos = content.indexOf("`ariadne report <FRAME-id>`");
        const statusPos = content.indexOf("`ariadne status`");
        const nodeGetPos = content.indexOf("`ariadne node get <id>`");
        const freshnessPos = content.indexOf("`ariadne freshness`");
        const nodeMutatePos = content.indexOf("`ariadne node`");

        expect(reportPos, "ariadne report must be present in cycle").toBeGreaterThan(-1);
        expect(statusPos, "ariadne status must be present in cycle").toBeGreaterThan(-1);
        expect(nodeGetPos, "ariadne node get must be present in cycle").toBeGreaterThan(-1);
        expect(freshnessPos, "ariadne freshness must be present in cycle").toBeGreaterThan(-1);
        expect(nodeMutatePos, "ariadne node persistence must be present in cycle").toBeGreaterThan(-1);

        expect(guardIndex, "CLI guard must precede ariadne report in prime cycle").toBeLessThan(reportPos);
        expect(guardIndex, "CLI guard must precede ariadne status in prime cycle").toBeLessThan(statusPos);
        expect(guardIndex, "CLI guard must precede ariadne node get in prime cycle").toBeLessThan(nodeGetPos);
        expect(guardIndex, "CLI guard must precede ariadne freshness in prime cycle").toBeLessThan(freshnessPos);
        expect(guardIndex, "CLI guard must precede ariadne node mutate in prime cycle").toBeLessThan(nodeMutatePos);
      }
    }
  });

  it("Scenario: Missing CLI contract enforces first-line declaration and project-scoped options", () => {
    for (const skill of ["ariadne", "ariadne-prime"]) {
      const skillPath = join(repoRoot, ".agents/skills", skill, "SKILL.md");
      const content = readFileSync(skillPath, "utf-8");

      // First line of reply states the CLI is missing
      expect(
        content,
        `${skill}/SKILL.md must mandate stating CLI is missing in first line of reply`,
      ).toMatch(/state\s+that\s+in\s+the\s+first\s+line\s+of\s+your\s+reply/i);

      // Offers project-scoped install options by default
      expect(
        content,
        `${skill}/SKILL.md must specify npm install ariadne-reasoning then npx ariadne install`,
      ).toMatch(/`npm\s+install\s+ariadne-reasoning`\s+then\s+`npx\s+ariadne\s+install`/);

      expect(
        content,
        `${skill}/SKILL.md must specify project-scoped by default`,
      ).toMatch(/project-scoped\s+by\s+default/i);
    }
  });

  it("Scenario: Skill prohibits autonomous installation and mandates asking the user", () => {
    for (const skill of ["ariadne", "ariadne-prime"]) {
      const skillPath = join(repoRoot, ".agents/skills", skill, "SKILL.md");
      const content = readFileSync(skillPath, "utf-8");

      // Mandates asking the user which option to run
      expect(
        content,
        `${skill}/SKILL.md must mandate asking the user which option to run`,
      ).toMatch(/ask\s+the\s+user\s+which\s+to\s+run/i);

      // Prohibits autonomous installation: Never run the install yourself
      expect(
        content,
        `${skill}/SKILL.md must strictly forbid running the install autonomously`,
      ).toMatch(/Never\s+run\s+the\s+install\s+yourself/i);

      // Explicit Command boundary: the skill offers, the agent executes only with the user's word
      expect(
        content,
        `${skill}/SKILL.md must declare Explicit Command boundary (skill offers, agent executes only with user's word)`,
      ).toMatch(/the\s+skill\s+offers,\s+the\s+agent\s+executes\s+only\s+with\s+the\s+user's\s+word/i);
    }
  });

  it("Scenario: Skill prohibits fabrication of decision trees, card IDs, or graph state when CLI is absent", () => {
    for (const skill of ["ariadne", "ariadne-prime"]) {
      const skillPath = join(repoRoot, ".agents/skills", skill, "SKILL.md");
      const content = readFileSync(skillPath, "utf-8");

      // Prohibits inventing decision trees, change logs, card IDs, or .ariadne/ state
      expect(
        content,
        `${skill}/SKILL.md must prohibit fabricating decision trees, change logs, card IDs, or .ariadne/ state`,
      ).toMatch(/Never\s+fabricate\s+a\s+decision\s+tree,\s+change\s+log,\s+card\s+ID,\s+or\s+`?\.ariadne\/?`?\s+state/i);

      // Marks artifacts unavailable and continues with rule-based reasoning only
      expect(
        content,
        `${skill}/SKILL.md must mandate marking artifacts unavailable and continuing with rule-based reasoning only`,
      ).toMatch(/mark\s+artifacts\s+unavailable\s+and\s+continue\s+with\s+rule-based\s+reasoning\s+only/i);
    }
  });
});
