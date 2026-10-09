import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const agentsMdPath = join(repoRoot, "AGENTS.md");
const scratchDir = join(repoRoot, ".scratch");

describe("Scenario: Verification recipes and stale status flips", () => {
  describe("Scenario 1: Verification section provides working test recipes, flakes, and timeout notes", () => {
    it("Given AGENTS.md, When reading the verification section, Then it includes the worker cap, testTimeout, the two environmental flakes (pack-smoke, 9p git porcelain), and the test:arch first-run note", () => {
      expect(existsSync(agentsMdPath)).toBe(true);
      const agentsContent = readFileSync(agentsMdPath, "utf8");

      // Verify the ### Verification section exists
      expect(agentsContent).toContain("### Verification");
      const verificationSection = agentsContent.split("### Verification")[1];
      expect(verificationSection).toBeDefined();

      // Invariant intact: npm run test:arch and ADR-0017 note
      expect(verificationSection).toMatch(/npm run test:arch/);
      expect(verificationSection).toMatch(/tests\/architecture\//);
      expect(verificationSection).toMatch(/ADR-0017 engine-only imports/);
      expect(verificationSection).toMatch(/never land on targeted-only green/);

      // Working test invocations: worker cap, testTimeout
      expect(verificationSection).toMatch(/vitest run <file> --testTimeout 15000/);
      expect(verificationSection).toMatch(/npm test <file>/);
      expect(verificationSection).toMatch(/threads\.maxThreads=4|--maxWorkers=4/);
      expect(verificationSection).toMatch(/process exhaustion and spawn timeouts/);

      // Architecture suite first-run timeout note
      expect(verificationSection).toMatch(/npm run test:arch/);
      expect(verificationSection).toMatch(/scans all `src\/` files across 9p/);
      expect(verificationSection).toMatch(/cold first run/);
      expect(verificationSection).toMatch(/subsequent runs are fast/);

      // Environmental flake 1: tests/pack/pack-smoke.test.ts
      expect(verificationSection).toMatch(/tests\/pack\/pack-smoke\.test\.ts/);
      expect(verificationSection).toMatch(/ETIMEDOUT/);
      expect(verificationSection).toMatch(/npm run pack:smoke/);

      // Environmental flake 2: git porcelain hangs on 9p mounts
      expect(verificationSection).toMatch(/Git porcelain hangs on 9p mounts/);
      expect(verificationSection).toMatch(/porcelain commands/);
      expect(verificationSection).toMatch(/status.*diff.*commit.*update-index --refresh/);
      expect(verificationSection).toMatch(/git plumbing/);
      expect(verificationSection).toMatch(/git add <explicit>/);
      expect(verificationSection).toMatch(/git write-tree/);
      expect(verificationSection).toMatch(/git commit-tree/);
      expect(verificationSection).toMatch(/git update-ref/);
      expect(verificationSection).toMatch(/docs\/agents\/git-plumbing\.md/);
    });
  });

  describe("Scenario 2: Spec status lines tell the truth to an inventory", () => {
    it("Given .scratch directory, When inventorying specs whose issues are all resolved, Then their status is resolved, and specs with open issues remain non-resolved", () => {
      expect(existsSync(scratchDir)).toBe(true);

      const flippedSpecs = [
        "epistemic-branch-merge",
        "evidence-request-resolution",
        "graphify-visualization",
        "graphify-visualization-delivery",
        "linear-narrative",
        "review-disposition",
      ];

      for (const slug of flippedSpecs) {
        const specPath = join(scratchDir, slug, "spec.md");
        const issuesDir = join(scratchDir, slug, "issues");

        expect(existsSync(specPath), `Spec should exist: ${specPath}`).toBe(true);
        expect(existsSync(issuesDir), `Issues dir should exist: ${issuesDir}`).toBe(true);

        // Spec status line must be plain Status: resolved
        const specContent = readFileSync(specPath, "utf8");
        const specStatusMatch = specContent.match(/^Status:\s*(.+)$/m);
        expect(specStatusMatch, `Spec ${slug} must have a Status line`).not.toBeNull();
        expect(specStatusMatch![1].trim()).toBe("resolved");

        // And not have bold forbidden status
        expect(specContent).not.toMatch(/^\s*\*\*Status:?\*\*/m);

        // Every issue in its directory must be resolved
        const issueFiles = readdirSync(issuesDir).filter((f) => f.endsWith(".md"));
        expect(issueFiles.length).toBeGreaterThan(0);

        for (const issueFile of issueFiles) {
          const issueContent = readFileSync(join(issuesDir, issueFile), "utf8");
          const issueStatusMatch = issueContent.match(/^Status:\s*(.+)$/m);
          expect(
            issueStatusMatch,
            `Issue ${issueFile} in ${slug} must have a Status line`,
          ).not.toBeNull();
          expect(
            issueStatusMatch![1].trim(),
            `Issue ${issueFile} in ${slug} must be resolved`,
          ).toBe("resolved");
        }
      }

      // Specs with open issues must remain non-resolved
      const unflippedSpecsWithReasons: Record<string, string[]> = {
        "ariadne-uncertainty-ingress": [
          "05-semantic-gate-preflight-diagnostics.md",
          "06-semantic-preflight-candidate-cardinality.md",
        ],
        "ariadne-user-challenge": ["09-challenge-in-inherited-context.md"],
        "epistemic-graph-engine-interface": [
          "08-close-storage-package-boundary.md",
        ],
        "installable-skills": [
          "07-npm-first-publish.md",
          "11-install-bundle.md",
          "12-conflict-policy.md",
          "13-install-check.md",
          "14-status-bundle-block.md",
          "15-skill-guard.md",
          "16-channel-copy.md",
        ],
        "parallel-worktree-executor": [
          "06-harness-core-lifecycle-and-mutex-locking.md",
          "07-safe-merge-gauntlet-and-teardown.md",
          "08-non-destructive-rebase-and-scope-guard.md",
          "09-parallel-worktree-executor-skill-definition.md",
          "10-multi-task-orchestration-e2e-verification.md",
        ],
      };

      for (const [slug, openIssues] of Object.entries(unflippedSpecsWithReasons)) {
        const specPath = join(scratchDir, slug, "spec.md");
        const issuesDir = join(scratchDir, slug, "issues");

        expect(existsSync(specPath)).toBe(true);
        expect(existsSync(issuesDir)).toBe(true);

        const specContent = readFileSync(specPath, "utf8");
        const specStatusMatch = specContent.match(/^Status:\s*(.+)$/m);
        expect(specStatusMatch).not.toBeNull();
        expect(specStatusMatch![1].trim()).not.toBe("resolved");
        expect(specStatusMatch![1].trim()).toBe("ready-for-agent");

        // Verify that the open issues are indeed in non-resolved states
        for (const openIssue of openIssues) {
          const issueContent = readFileSync(join(issuesDir, openIssue), "utf8");
          const issueStatusMatch = issueContent.match(/^Status:\s*(.+)$/m);
          expect(issueStatusMatch).not.toBeNull();
          expect(issueStatusMatch![1].trim()).not.toBe("resolved");
        }
      }

      // General inventory invariant: No spec marked resolved has open issues
      const featureDirs = readdirSync(scratchDir, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name);

      for (const feature of featureDirs) {
        const specPath = join(scratchDir, feature, "spec.md");
        const issuesDir = join(scratchDir, feature, "issues");

        if (existsSync(specPath) && existsSync(issuesDir)) {
          const specContent = readFileSync(specPath, "utf8");
          const specStatusMatch = specContent.match(/^Status:\s*(.+)$/m);
          if (specStatusMatch && specStatusMatch[1].trim() === "resolved") {
            const issueFiles = readdirSync(issuesDir).filter((f) => f.endsWith(".md"));
            for (const issueFile of issueFiles) {
              const issueContent = readFileSync(join(issuesDir, issueFile), "utf8");
              const issueStatusMatch = issueContent.match(/^Status:\s*(.+)$/m);
              if (issueStatusMatch) {
                expect(
                  issueStatusMatch[1].trim(),
                  `Spec ${feature} is marked resolved, but issue ${issueFile} is ${issueStatusMatch[1]}`,
                ).toBe("resolved");
              }
            }
          }
        }
      }
    });
  });
});
