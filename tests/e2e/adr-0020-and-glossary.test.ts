import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const adr0020Path = join(
  repoRoot,
  "docs/adr/0020-evidence-request-resolution-asymmetry.md",
);
const contextPath = join(repoRoot, "CONTEXT.md");

describe("Scenario: ADR-0020 and Glossary Sharpening", () => {
  describe("Given the ADR registry in docs/adr/", () => {
    it("When inspecting docs/adr/0020-evidence-request-resolution-asymmetry.md, Then it is accepted, documents the resolution asymmetry, discusses the rejected alternatives (strict fail-closed, symmetric rung-gating, ungated closure), records gate neutrality, and notes zero release ceremony", () => {
      expect(existsSync(adr0020Path)).toBe(true);
      const adrContent = readFileSync(adr0020Path, "utf8");

      // Title and accepted status
      expect(adrContent).toMatch(/^# Evidence Request Resolution Asymmetry/m);
      expect(adrContent).toMatch(/\*\*Status:\s*accepted\.\*\*/i);

      // Conforms to ADR format (Context & Decision, Considered Options, Consequences)
      expect(adrContent).toContain("## Context and Decision");
      expect(adrContent).toContain("## Considered Options");
      expect(adrContent).toContain("## Consequences");

      // Documents resolution asymmetry
      // 1. Live falsifying answer resolves at any rung
      expect(adrContent).toMatch(
        /(?:live\s+)?falsifying\s+(?:answer\s+)?resolves.*(?:at\s+any\s+rung|any\s+rung)/i,
      );
      // 2. Live supporting answer resolves only at or above Rung Floor
      expect(adrContent).toMatch(
        /(?:live\s+)?supporting\s+(?:answer\s+)?resolves.*(?:at\s+or\s+above\s+(?:the\s+)?Rung\s+Floor|minimum_rung|required_rung)/i,
      );
      // 3. Inconclusive answer never resolves
      expect(adrContent).toMatch(/inconclusive.*never\s+resolves/i);
      // 4. Stale, invalidated, tombstoned, waived, or superseded evidence never resolves
      expect(adrContent).toMatch(
        /(?:stale.*invalidated.*tombstoned.*waived.*superseded|non-live\s+evidence).*never\s+resolves/i,
      );

      // Discusses rejected alternatives and reasons each was rejected
      // 1. Strict fail-closed
      expect(adrContent).toMatch(/strict fail-closed/i);
      expect(adrContent).toMatch(/logically definitive|counterexample/i);

      // 2. Symmetric rung-gating
      expect(adrContent).toMatch(/symmetric rung-gating/i);
      expect(adrContent).toMatch(/Popperian asymmetry|equating evidentiary burdens/i);

      // 3. Ungated closure
      expect(adrContent).toMatch(/ungated closure/i);
      expect(adrContent).toMatch(/eviscerates the Rung Floor/i);

      // Records gate neutrality:
      // Epistemic gate checks graph invariants and monotonicity, deliberately does not encode resolution
      expect(adrContent).toMatch(/epistemic gate/i);
      expect(adrContent).toMatch(/deliberately does not encode/i);
      expect(adrContent).toMatch(/neutral.*resolution/i);

      // Notes zero release-compatibility ceremony at current 0.x package version
      expect(adrContent).toMatch(/0\.x|pre-1\.0/i);
      expect(adrContent).toMatch(/release-compatibility ceremony/i);
    });
  });

  describe("Given CONTEXT.md", () => {
    it("When inspecting CONTEXT.md, Then the Evidence Request Resolution glossary entry explicitly defines \"live\" and enumerates non-live states", () => {
      expect(existsSync(contextPath)).toBe(true);
      const contextContent = readFileSync(contextPath, "utf8");

      expect(contextContent).toContain("**Evidence Request Resolution**:");

      const match = contextContent.match(
        /\*\*Evidence Request Resolution\*\*:\s*\n([^\n]+(?:\n[^\n]+)*)/,
      );
      expect(match).not.toBeNull();
      const entryText = match![1];

      // Explicitly defines "live" Evidence Result
      expect(entryText).toMatch(/live Evidence Result/i);

      // Enumerates non-live states matching isLiveEvidence
      expect(entryText).toMatch(/tombstoned/i);
      expect(entryText).toMatch(/invalidated/i);
      expect(entryText).toMatch(/removed/i);
      expect(entryText).toMatch(/superseded/i);
      expect(entryText).toMatch(/waived/i);
      expect(entryText).toMatch(/stale/i);
      expect(entryText).toMatch(/falsified/i);
      expect(entryText).toMatch(/revalidation/i);
      expect(entryText).toMatch(/revaluation/i);

      // References isLiveEvidence
      expect(entryText).toContain("isLiveEvidence");
    });
  });
});
