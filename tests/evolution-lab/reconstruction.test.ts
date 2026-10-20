import { describe, expect, it } from "vitest";
import { analyzeSnapshotFiles } from "../../src/evolution-lab/extraction/decomposition.js";
import {
  NativeReconstructor,
  PortableSkillsReconstructor,
} from "../../src/evolution-lab/reconstruction/reconstructors.js";
import { verifyStructuralFidelity } from "../../src/evolution-lab/reconstruction/structural-oracle.js";
import { compareDifferentialBehavior } from "../../src/evolution-lab/reconstruction/behavioral-oracle.js";

const commitSha = "0123456789abcdef0123456789abcdef01234567";

const framework = {
  framework_id: "fmk:example-harness",
  name: "Example Harness",
  slug: "example-harness",
  description: "A small fixture for reconstruction.",
  repository_url: "https://example.test/harness.git",
  default_ref: "main",
  adapter_type: "agent-skills",
  discovery_patterns: ["**/*"],
  exclude_patterns: [],
  max_file_size_bytes: 100_000,
  tags: [],
  enabled: true,
  reference_role: "primary" as const,
};

describe("native reconstruction API", () => {
  it("restores source files byte-for-byte and retains every remainder slice", () => {
    const sourceFiles = new Map<string, string | Buffer>([
      ["README.md", "# Example Harness\n\nThis exact source text must survive reconstruction.\n"],
      ["scripts/check.sh", Buffer.from("#!/bin/sh\nprintf 'ok\\n'\n", "utf8")],
    ]);
    const { document } = analyzeSnapshotFiles({
      framework,
      commitSha,
      files: sourceFiles,
      generatedAt: "2026-10-13T00:00:00.000Z",
    });

    const reconstructed = new NativeReconstructor().reconstruct(document, sourceFiles);

    expect(reconstructed.target_format).toBe("native");
    expect(reconstructed.files.map((file) => file.path)).toEqual([
      "README.md",
      "scripts/check.sh",
    ]);
    expect(Buffer.from(reconstructed.files[0]!.content, reconstructed.files[0]!.content_encoding)).toEqual(
      Buffer.from(sourceFiles.get("README.md")!),
    );
    expect(Buffer.from(reconstructed.files[1]!.content, reconstructed.files[1]!.content_encoding)).toEqual(
      Buffer.from(sourceFiles.get("scripts/check.sh")!),
    );
    expect(reconstructed.files[0]?.remainder_slice_ids).toEqual(
      document.remainder.slices
        .filter((slice) => slice.source_reference.file_path === "README.md")
        .map((slice) => slice.id),
    );
  });
});

describe("portable skills reconstruction API", () => {
  it("compiles canonical components into a skill, runnable scripts, and exact remainder text", () => {
    const sourceFiles = new Map([
      [
        "skills/tdd/SKILL.md",
        [
          "---",
          "name: tdd",
          "description: Test-driven development",
          "---",
          "# TDD",
          "The agent MUST write a failing test before implementation.",
          "",
          "```bash",
          "npm test",
          "```",
          "",
        ].join("\n"),
      ],
      ["README.md", "# Preserved notes\nKeep this unclassified text exactly.\n"],
    ]);
    const { document } = analyzeSnapshotFiles({ framework, commitSha, files: sourceFiles });

    const reconstructed = new PortableSkillsReconstructor().reconstruct(document);
    const skill = reconstructed.files.find((file) => file.path.endsWith("/SKILL.md"));
    const script = reconstructed.files.find((file) => file.path.endsWith(".sh"));

    expect(reconstructed.target_format).toBe("portable-skills");
    expect(skill?.content).toContain("portable_schema_version: \"1.0.0\"");
    expect(skill?.content).toContain("## Normative Contracts");
    expect(skill?.content).toContain("## Operational Actions");
    expect(skill?.content).toContain("## Workflow Procedures");
    expect(skill?.content).toContain("## Safety Policies & Guardrails");
    expect(skill?.content).toContain("## Verification Oracles");
    expect(skill?.content).toContain("Keep this unclassified text exactly.");
    expect(script?.content).toContain("npm test");
    expect(script?.content).toMatch(/^#!\/bin\/sh\n/);
  });

  it("passes structural fidelity when schemas, component connections, and remainders are retained", () => {
    const sourceFiles = new Map([
      ["skills/tdd/SKILL.md", "---\nname: tdd\ndescription: TDD\n---\n# TDD\nThe agent MUST keep tests green.\n"],
      ["README.md", "An unclassified paragraph stays intact.\n"],
    ]);
    const { document } = analyzeSnapshotFiles({ framework, commitSha, files: sourceFiles });
    const reconstructed = new PortableSkillsReconstructor().reconstruct(document);

    const report = verifyStructuralFidelity(document, reconstructed);

    expect(report.verdict).toBe("PASS");
    expect(report.metrics.remainder_retention_score).toBe(1);
    expect(report.metrics.orphan_component_ids).toEqual([]);
    expect(report.metrics.invalid_relationship_ids).toEqual([]);
  });

  it("emits discrete micro-skill files and scripts for multi-skill snapshots without monolithic bundling", () => {
    const sourceFiles = new Map([
      [
        "skills/engineering/tdd/SKILL.md",
        "---\nname: tdd\ndescription: TDD\n---\n# TDD\nThe agent MUST write a failing test first.\n\n```bash\nnpm test\n```\n",
      ],
      [
        "skills/engineering/code-review/SKILL.md",
        "---\nname: code-review\ndescription: Code Review\n---\n# Code Review\nReview standards and specifications.\n\n```bash\ngit diff\n```\n",
      ],
      ["README.md", "# Preserved notes\nKeep global notes intact.\n"],
    ]);
    const { document } = analyzeSnapshotFiles({ framework, commitSha, files: sourceFiles });
    const reconstructed = new PortableSkillsReconstructor().reconstruct(document);

    const paths = reconstructed.files.map((file) => file.path);
    expect(paths).toContain(".agents/skills/tdd/SKILL.md");
    expect(paths).toContain(".agents/skills/code-review/SKILL.md");
    expect(paths.some((p) => p.includes(".agents/skills/tdd/scripts/"))).toBe(true);
    expect(paths.some((p) => p.includes(".agents/skills/code-review/scripts/"))).toBe(true);

    const tddSkill = reconstructed.files.find((f) => f.path === ".agents/skills/tdd/SKILL.md");
    const reviewSkill = reconstructed.files.find((f) => f.path === ".agents/skills/code-review/SKILL.md");
    expect(tddSkill?.content).toContain("TDD");
    expect(tddSkill?.content).not.toContain("Review standards and specifications");
    expect(reviewSkill?.content).toContain("Code Review");
    expect(reviewSkill?.content).not.toContain("The agent MUST write a failing test first");

    const report = verifyStructuralFidelity(document, reconstructed);
    expect(report.verdict).toBe("PASS");
    expect(report.metrics.orphan_component_ids).toEqual([]);
  });

  it("fails structural fidelity for an orphan component and a dropped remainder", () => {
    const sourceFiles = new Map([
      ["skills/tdd/SKILL.md", "---\nname: tdd\ndescription: TDD\n---\n# TDD\nThe agent MUST verify changes.\n"],
      ["README.md", "An unclassified paragraph stays intact.\n"],
    ]);
    const { document } = analyzeSnapshotFiles({ framework, commitSha, files: sourceFiles });
    const reconstructed = new PortableSkillsReconstructor().reconstruct(document);
    const corrupted = {
      ...reconstructed,
      files: reconstructed.files.map((file) => file.path.endsWith("/SKILL.md")
        ? { ...file, component_ids: [], remainder_slice_ids: [] }
        : file),
    };

    const report = verifyStructuralFidelity(document, corrupted);

    expect(report.verdict).toBe("FAIL");
    expect(report.metrics.orphan_component_ids.length).toBeGreaterThan(0);
    expect(report.missing_remainder_ids.length).toBeGreaterThan(0);
  });

  it("passes differential behavioral fidelity when outcomes, tool traces, tokens, and contracts align", () => {
    const baseline = [{
      task_id: "bench:tdd:calc-factorial",
      outcome: "pass" as const,
      tool_invocations: ["inspect", "test", "implement", "verify"],
      token_count: 1_000,
      fatal_contract_violations: [],
    }];
    const reconstructed = [{
      task_id: "bench:tdd:calc-factorial",
      outcome: "pass" as const,
      tool_invocations: ["inspect", "test", "implement", "verify"],
      token_count: 1_100,
      fatal_contract_violations: [],
    }];

    const report = compareDifferentialBehavior(baseline, reconstructed);

    expect(report.verdict).toBe("PASS");
    expect(report.metrics.pass_rate_delta).toBe(0);
    expect(report.metrics.trajectory_similarity).toBe(1);
    expect(report.metrics.token_consumption_ratio).toBe(1.1);
    expect(report.fatal_contract_violations).toEqual([]);
  });

  it("fails differential behavioral fidelity on fatal contracts, outcome regression, trajectory drift, or token overrun", () => {
    const baseline = [{
      task_id: "bench:tdd:calc-factorial",
      outcome: "pass" as const,
      tool_invocations: ["inspect", "test", "implement", "verify"],
      token_count: 1_000,
      fatal_contract_violations: [],
    }];
    const reconstructed = [{
      task_id: "bench:tdd:calc-factorial",
      outcome: "fail" as const,
      tool_invocations: ["skip-tests"],
      token_count: 1_500,
      fatal_contract_violations: ["RED_BEFORE_GREEN"],
    }];

    const report = compareDifferentialBehavior(baseline, reconstructed);

    expect(report.verdict).toBe("FAIL");
    expect(report.fatal_contract_violations).toEqual(["bench:tdd:calc-factorial: RED_BEFORE_GREEN"]);
    expect(report.violations).toHaveLength(4);
  });
});
