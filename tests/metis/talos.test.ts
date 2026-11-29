import { mkdtemp, mkdir, rm, writeFile, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  TalosVerificationHarness,
  TalosVerificationReportSchema,
} from "../../src/metis/talos/index.js";
import {
  FEATURE_DELIVERY_PIPELINE,
  CRITICAL_BUGFIX_PIPELINE,
  renderMacroWorkflow,
  emitDefaultMacroWorkflows,
} from "../../src/metis/reconstruction/workflows.js";
import { MetisSubstrateEngine } from "../../src/metis/substrate/index.js";
import { ChimeraSynthesizer } from "../../src/metis/synthesis/chimera.js";
import { analyzeSnapshotFiles } from "../../src/metis/extraction/decomposition.js";
import { runCli } from "../../src/cli/index.js";

function createMemoryWritable(): { stream: Writable; read: () => string } {
  let content = "";
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      content += chunk.toString();
      callback();
    },
  });
  return { stream, read: () => content };
}

describe("Macro-Workflow Matrices & Context Pointer Protocol", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "talos-workflows-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("renders feature-delivery-pipeline with Given-When-Then and Context Pointer Protocol", () => {
    const markdown = renderMacroWorkflow(FEATURE_DELIVERY_PIPELINE);

    expect(markdown).toContain("name: \"Feature Delivery Pipeline\"");
    expect(markdown).toContain("type: \"macro-workflow\"");
    expect(markdown).toContain("protocol: \"context-pointer-v1\"");
    expect(markdown).toContain("## State Transition Matrix");
    expect(markdown).toContain("| Exploration & Ideation | `IDLE` | `USER_REQUEST_RECEIVED` | `explore` | `standard` | `REQUIREMENTS_FRAMED` | `file:.scratch/context.md` |");
    expect(markdown).toContain("## Given-When-Then Transition Specifications");
    expect(markdown).toContain("- **Given**: System is in state `IDLE` with context pointers: `file:.scratch/context.md`");
    expect(markdown).toContain("## Context Pointer Protocol");
  });

  it("renders critical-bugfix-pipeline with Given-When-Then and Context Pointer Protocol", () => {
    const markdown = renderMacroWorkflow(CRITICAL_BUGFIX_PIPELINE);

    expect(markdown).toContain("name: \"Critical Bugfix Pipeline\"");
    expect(markdown).toContain("type: \"macro-workflow\"");
    expect(markdown).toContain("protocol: \"context-pointer-v1\"");
    expect(markdown).toContain("## State Transition Matrix");
    expect(markdown).toContain("| Causal Diagnosis | `BUG_REPORTED` | `REPRODUCER_PROVIDED` | `diagnose` | `fast-inline` | `ROOT_CAUSE_ISOLATED` | `file:.scratch/diagnosis.md`, `file:tests/repro.test.ts` |");
    expect(markdown).toContain("## Context Pointer Protocol");
  });

  it("emits default macro-workflows to target directory", async () => {
    const workflowsDir = join(tempDir, ".agent", "workflows");
    const emitted = await emitDefaultMacroWorkflows(workflowsDir);

    expect(emitted).toHaveLength(2);
    expect(existsSync(join(workflowsDir, "feature-delivery-pipeline.md"))).toBe(true);
    expect(existsSync(join(workflowsDir, "critical-bugfix-pipeline.md"))).toBe(true);
  });
});

describe("Talos Verification Harness & Oracle", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "talos-harness-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("validates a compliant substrate and macro-workflows with PASS verdict", async () => {
    const storageRoot = join(tempDir, "substrate-root");
    const workflowsDir = join(tempDir, ".agent", "workflows");
    const skillDir = join(storageRoot, "substrate", "skills", "tdd");

    // 1. Materialize a compliant skill into the Metis Substrate layout
    await mkdir(join(skillDir, "tests"), { recursive: true });
    await writeFile(
      join(skillDir, "SKILL.md"),
      [
        "---",
        "name: tdd",
        "description: Test driven development",
        'version: "1.0.0"',
        "compatibility:",
        "  - claude-code",
        "dependencies: []",
        "---",
        "# TDD",
        "Red green refactor cycle.",
      ].join("\n"),
      "utf8",
    );
    await writeFile(
      join(skillDir, "tests", "verify.test.ts"),
      "test('tdd', () => { expect(runTddCycle()).toBeDefined(); });\n",
      "utf8",
    );

    // 2. Emit macro-workflows
    await emitDefaultMacroWorkflows(workflowsDir);

    // 3. Run Talos verification
    const talos = new TalosVerificationHarness({ storageRoot, workflowsDir });
    const report = await talos.verifySubstrate();

    expect(report.verdict).toBe("PASS");
    expect(report.skills_evaluated).toBe(1);
    expect(report.skills_passed).toBe(1);
    expect(report.workflows_evaluated).toBe(2);
    expect(report.workflows_passed).toBe(2);
    expect(report.structural_fidelity_score).toBe(1.0);
    expect(report.violations.filter((v) => v.severity === "fatal")).toHaveLength(0);
  });

  it("detects and flags monolithic line limit and missing verification suite violations", async () => {
    const storageRoot = join(tempDir, "substrate-root");
    const skillsDir = join(storageRoot, "substrate", "skills");
    await mkdir(join(skillsDir, "bloated-skill"), { recursive: true });

    // Generate a monolithic 600-line skill without verification suite
    const bloatedLines = ["---", "name: bloated-skill", "description: Too large", "---"];
    for (let i = 0; i < 600; i++) {
      bloatedLines.push(`Line content ${i}`);
    }
    await writeFile(join(skillsDir, "bloated-skill", "SKILL.md"), bloatedLines.join("\n"), "utf8");

    const talos = new TalosVerificationHarness({ storageRoot });
    const report = await talos.verifySubstrate();

    expect(report.verdict).toBe("FAIL");
    const bloatedReport = report.skills.find((s) => s.slug === "bloated-skill")!;
    expect(bloatedReport.status).toBe("FAIL");
    expect(bloatedReport.violations.some((v) => v.code === "MONOLITHIC_LINE_LIMIT_EXCEEDED")).toBe(true);
    expect(bloatedReport.violations.some((v) => v.code === "VERIFICATION_SUITE_MISSING")).toBe(true);
  });
});

describe("End-to-End Multi-Harness Digestion & Synthesis (Matt Pocock + Superpowers)", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "talos-e2e-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("digests mattpocock-skills and superpowers, synthesizes modal core, and passes Talos verification with 0 fatal conflicts", async () => {
    const storageRoot = join(tempDir, "substrate-storage");
    const workflowsDir = join(tempDir, ".agent", "workflows");

    // 1. Ingest Matt Pocock skills package
    const mattDir = join(tempDir, "mattpocock-repo");
    await mkdir(join(mattDir, "skills", "tdd"), { recursive: true });
    await mkdir(join(mattDir, "skills", "code-review"), { recursive: true });
    await writeFile(
      join(mattDir, "skills", "tdd", "SKILL.md"),
      [
        "---",
        "name: tdd",
        "description: Fast feedback TDD loop",
        "---",
        "# TDD",
        "Red-green-refactor loop.",
        "## Policy: Fast Inline Feedback",
        "Execute quick tests inline without isolated worktree ceremony.",
      ].join("\n"),
      "utf8",
    );
    await writeFile(
      join(mattDir, "skills", "code-review", "SKILL.md"),
      [
        "---",
        "name: code-review",
        "description: Standards code review",
        "---",
        "# Code Review",
        "Review changes against standards and spec.",
      ].join("\n"),
      "utf8",
    );

    const metis = new MetisSubstrateEngine({ storageRoot });
    const resultMatt = await metis.digestSource(mattDir, { frameworkName: "mattpocock-skills" });
    expect(resultMatt.skill_ids).toContain("skill:mattpocock-skills:tdd");
    expect(resultMatt.skill_ids).toContain("skill:mattpocock-skills:code-review");

    // 2. Ingest Superpowers skills package
    const superDir = join(tempDir, "superpowers-repo");
    await mkdir(join(superDir, "skills", "test-driven-development"), { recursive: true });
    await mkdir(join(superDir, "skills", "systematic-debugging"), { recursive: true });
    await writeFile(
      join(superDir, "skills", "test-driven-development", "SKILL.md"),
      [
        "---",
        "name: test-driven-development",
        "description: Isolated TDD discipline",
        "---",
        "# Test Driven Development",
        "Strict test-driven loop.",
        "## Policy: Strict Worktree Isolation",
        "Always isolate work in dedicated git worktree with subagent review.",
      ].join("\n"),
      "utf8",
    );
    await writeFile(
      join(superDir, "skills", "systematic-debugging", "SKILL.md"),
      [
        "---",
        "name: systematic-debugging",
        "description: Four-phase bug diagnosis loop",
        "---",
        "# Systematic Debugging",
        "Investigate root causes systematically.",
      ].join("\n"),
      "utf8",
    );

    const resultSuper = await metis.digestSource(superDir, { frameworkName: "obra-superpowers" });
    expect(resultSuper.skill_ids).toContain("skill:obra-superpowers:test-driven-development");
    expect(resultSuper.skill_ids).toContain("skill:obra-superpowers:systematic-debugging");

    // 3. Dialectical synthesis of overlapping TDD skills via Chimera
    const docMatt = analyzeSnapshotFiles({
      framework: {
        framework_id: "fmk:mattpocock-skills",
        name: "Matt Pocock Skills",
        slug: "mattpocock-skills",
        description: "Matt Pocock skills",
        repository_url: "local://mattpocock",
        default_ref: "main",
        adapter_type: "agent-skills",
        discovery_patterns: ["**/*"],
        exclude_patterns: [],
        max_file_size_bytes: 100_000,
        tags: [],
        enabled: true,
        reference_role: "primary",
      },
      commitSha: "1111111111111111111111111111111111111111",
      files: new Map([
        [
          "skills/tdd/SKILL.md",
          await readFile(join(mattDir, "skills", "tdd", "SKILL.md"), "utf8"),
        ],
      ]),
    }).document;

    const docSuper = analyzeSnapshotFiles({
      framework: {
        framework_id: "fmk:obra-superpowers",
        name: "Obra Superpowers",
        slug: "obra-superpowers",
        description: "Obra Superpowers",
        repository_url: "local://superpowers",
        default_ref: "main",
        adapter_type: "agent-skills",
        discovery_patterns: ["**/*"],
        exclude_patterns: [],
        max_file_size_bytes: 100_000,
        tags: [],
        enabled: true,
        reference_role: "primary",
      },
      commitSha: "2222222222222222222222222222222222222222",
      files: new Map([
        [
          "skills/test-driven-development/SKILL.md",
          await readFile(join(superDir, "skills", "test-driven-development", "SKILL.md"), "utf8"),
        ],
      ]),
    }).document;

    const chimera = new ChimeraSynthesizer();
    const sharedComponents = [...docMatt.component_definitions, ...docSuper.component_definitions]
      .filter((component) => component.dimension !== "Policies")
      .slice(0, 1);
    const modalSynthesis = chimera.synthesizeModalSemanticCore({
      targetSkillSlug: "tdd",
      targetSkillName: "Test Driven Development",
      sourceDocuments: [docMatt, docSuper],
      equivalenceClassId: "eq:tdd-discipline",
      sharedComponents,
      modeComponents: {
        "fast-inline": docMatt.component_definitions.filter((component) => component.dimension === "Policies"),
        "strict-isolated": docSuper.component_definitions.filter((component) => component.dimension === "Policies"),
      },
      modes: [
        { name: "standard", description: "Balanced standard workflow.", default: true },
        { name: "fast-inline", description: "Lightweight single-process loop." },
        { name: "strict-isolated", description: "Quarantined git worktree." },
      ],
    });

    // Record the synthesized modal core as an unaccepted proposal
    await metis.digestDocument(modalSynthesis.canonical_document, {
      modes: modalSynthesis.manifest.modes,
    });

    // 4. Emit Proteus macro-workflows
    await emitDefaultMacroWorkflows(workflowsDir);

    // 5. Run Talos verification oracle
    const talos = new TalosVerificationHarness({ storageRoot, workflowsDir });
    const report = await talos.verifySubstrate();

    expect(report.verdict).toBe("PASS");
    expect(report.skills_evaluated).toBe(0);
    expect(report.workflows_evaluated).toBe(2);
    expect(report.workflows_passed).toBe(2);
    expect(report.structural_fidelity_score).toBe(1.0);
    expect(report.violations.filter((v) => v.severity === "fatal")).toHaveLength(0);
  });
});

describe("Ariadne CLI metis verify command", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "talos-cli-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("executes ariadne metis verify in human and json format", async () => {
    const storageRoot = join(tempDir, "storage");
    const workflowsDir = join(tempDir, "workflows");
    await emitDefaultMacroWorkflows(workflowsDir);

    // Human format
    const stdoutHuman = createMemoryWritable();
    const stderrHuman = createMemoryWritable();
    const codeHuman = await runCli(
      ["metis", "verify", "--storage", storageRoot, "--workflows", workflowsDir],
      {
        cwd: tempDir,
        stdout: stdoutHuman.stream,
        stderr: stderrHuman.stream,
      },
    );
    expect(codeHuman).toBe(0);
    expect(stdoutHuman.read()).toContain("Talos Verification Oracle: PASS");
    expect(stdoutHuman.read()).toContain("Workflows Evaluated: 2/2 PASS");

    // JSON format
    const stdoutJson = createMemoryWritable();
    const stderrJson = createMemoryWritable();
    const codeJson = await runCli(
      ["metis", "verify", "--format", "json", "--storage", storageRoot, "--workflows", workflowsDir],
      {
        cwd: tempDir,
        stdout: stdoutJson.stream,
        stderr: stderrJson.stream,
      },
    );
    expect(codeJson).toBe(0);
    const parsed = JSON.parse(stdoutJson.read());
    expect(parsed.status).toBe("success");
    expect(parsed.command).toBe("metis");
    expect(parsed.subcommand).toBe("verify");
    expect(parsed.data.verdict).toBe("PASS");
  });
});
