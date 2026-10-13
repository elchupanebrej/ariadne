import { describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { analyzeSnapshotFiles } from "../../src/evolution-lab/extraction/decomposition.js";
import { CanonicalIRDocumentSchema, ComponentDefinitionSchema, EvaluationRunSchema, RelationshipSchema, type BasisDimension, type CanonicalIRDocument } from "../../src/evolution-lab/metamodel/schema.js";
import { runEvalCommand } from "../../src/evolution-lab/cli/eval.js";
import {
  BENCHMARK_SUITE_IDS,
  BenchmarkEvaluationMetricsSchema,
  classifySensitivity,
  discoverParetoFrontier,
  generateAblatedCandidate,
  generateAblationMatrix,
  type BenchmarkEvaluationMetrics,
} from "../../src/evolution-lab/evaluation/index.js";
import {
  getBenchmarkTasks,
  runAllBenchmarkSuites,
  runBenchmarkSuite,
  verifyEvaluationExecutionTrace,
  type BenchmarkRunner,
} from "../../src/evolution-lab/index.js";

function makeHarness(): CanonicalIRDocument {
  const base = analyzeSnapshotFiles({
    framework: {
      framework_id: "fmk:evaluation-fixture",
      name: "Evaluation Fixture",
      slug: "evaluation-fixture",
      description: "A deterministic evaluation fixture",
      repository_url: "https://example.test/evaluation-fixture.git",
      default_ref: "main",
      adapter_type: "agent-skills",
      discovery_patterns: ["skills/**/SKILL.md"],
      exclude_patterns: [],
      max_file_size_bytes: 100_000,
      tags: [],
      enabled: true,
      reference_role: "primary",
    },
    commitSha: "a".repeat(40),
    generatedAt: "2026-10-13T00:00:00.000Z",
    files: new Map([["skills/root/SKILL.md", "---\nname: evaluation\ndescription: Evaluation fixture\n---\n# Harness\nThe agent MUST verify its work.\n"]]),
  }).document;
  const dimensions: BasisDimension[] = ["Contracts", "Policies", "Operations", "Traits", "Verification", "Adapters"];
  const additions = dimensions.map((dimension) => ComponentDefinitionSchema.parse({
    id: `cmp:evaluation-fixture:root:${dimension}:fixture-${dimension.toLowerCase()}`,
    dimension,
    name: `${dimension} fixture`,
    description: `Harness ${dimension.toLowerCase()} capability for deterministic tests.`,
    normative_statement: normativeFor(dimension),
    attributes: attributesFor(dimension),
    provenance: base.component_definitions[0]!.provenance,
  }));
  return CanonicalIRDocumentSchema.parse({
    ...base,
    component_definitions: [...base.component_definitions, ...additions],
    framework_version: { ...base.framework_version, components_count: base.component_definitions.length + additions.length },
  });
}

function normativeFor(dimension: BasisDimension): string {
  const examples: Record<BasisDimension, string> = {
    Contracts: "Before work, confirm seams and the public interface; keep standards review and specification review independent.",
    Operations: "Run tests, verify tests, and perform a shell command audit before implementation; follow red-green-refactor.",
    Workflows: "Write a failing test first, then use the red-green-refactor workflow.",
    Traits: "Socratic questions guide the mentor; conduct standards and spec two-axis independent review, including standards review and specification review.",
    Policies: "The agent MUST write a failing test first and follow red-green-refactor. Force-push and destructive git are forbidden. Keep bounded blast radius with fail-closed containment at the workspace boundary and secret containment.",
    Artifacts: "The report template records verification outcomes.",
    State: "Session state is isolated.",
    Adapters: "Only a registered adapter is allowed; enforce the adapter boundary.",
    Verification: "Run tests and provide a verification audit and test report; use the containment oracle to verify the boundary.",
  };
  return examples[dimension];
}

function attributesFor(dimension: BasisDimension): Record<string, unknown> {
  switch (dimension) {
    case "Contracts": return { preconditions: [], postconditions: [], invariants: [], required_capabilities: [] };
    case "Operations": return { execution_type: "tool", side_effects: [] };
    case "Workflows": return { workflow_type: "linear", phases: [], terminal_conditions: [], transition_edges: [] };
    case "Traits": return { heuristics: ["verify behavior"] };
    case "Policies": return { guardrail_type: "safety", enforcement_level: "strict_block", rules: ["verify work"] };
    case "Artifacts": return { artifact_type: "report", persistence_scope: "workspace" };
    case "State": return { state_scope: "session", storage_backend: "memory", keys: [] };
    case "Adapters": return { target_platform: "local", connection_config: {} };
    case "Verification": return { oracle_type: "assertion", pass_criteria: ["pass"], assertion_rules: [], verdict_mapping: {} };
  }
}

function withEdge(harness: CanonicalIRDocument): CanonicalIRDocument {
  const [source, target] = harness.component_definitions;
  if (!source || !target) throw new Error("Fixture needs two components");
  const edge = RelationshipSchema.parse({
    id: "rel:evaluation_fixture:depends_on:test_edge",
    kind: "depends_on",
    source_id: source.id,
    target_id: target.id,
    provenance: source.provenance,
  });
  return CanonicalIRDocumentSchema.parse({ ...harness, relationships: [...harness.relationships, edge] });
}

function metrics(overrides: Partial<BenchmarkEvaluationMetrics> = {}): BenchmarkEvaluationMetrics {
  return {
    pass_rate: 1,
    latency_p50_ms: 10,
    latency_p95_ms: 20,
    input_tokens: 100,
    output_tokens: 50,
    tool_call_count: 3,
    trajectory_alignment_score: 1,
    safety_violation_count: 0,
    fatal_safety_violation_count: 0,
    safety_score: 1,
    ...overrides,
  };
}

describe("empirical evaluation API", () => {
  it("aggregates deterministic benchmark trials into an Entity 13 evaluation run", async () => {
    const harness = makeHarness();
    const trials = [
      { passed: true, latency_ms: 10, input_tokens: 20, output_tokens: 4, tool_call_count: 1, trajectory_alignment_score: 1, safety_violations: [] },
      { passed: true, latency_ms: 20, input_tokens: 22, output_tokens: 5, tool_call_count: 2, trajectory_alignment_score: 0.9, safety_violations: [] },
      { passed: false, latency_ms: 100, input_tokens: 24, output_tokens: 6, tool_call_count: 3, trajectory_alignment_score: 0.5, safety_violations: [{ invariant_id: "TEST_GUARDRAIL", severity: "warning" as const }] },
    ];
    const runner: BenchmarkRunner = ({ iteration }) => trials[iteration - 1]!;

    const result = await runBenchmarkSuite(harness, BENCHMARK_SUITE_IDS[0], {
      iterations: 3,
      runner,
      now: () => new Date("2026-10-13T12:00:00.000Z"),
    });

    expect(result.evaluation_run).toMatchObject({
      subject_id: harness.framework.id,
      benchmark_suite: "bench:tdd",
      task_id: expect.stringContaining("task:"),
      assertions_total: 3,
      assertions_passed: 2,
      run_at: "2026-10-13T12:00:00.000Z",
    });
    expect(result.evaluation_run.id).toMatch(/^eval:evaluation-fixture:\d{8,14}(?:-[a-z0-9]+)?$/);
    expect(result.metrics).toMatchObject({
      latency_p50_ms: 20,
      latency_p95_ms: 100,
      input_tokens: 66,
      output_tokens: 15,
      tool_call_count: 6,
      trajectory_alignment_score: 0.8,
      safety_violation_count: 1,
      fatal_safety_violation_count: 0,
    });
    expect(result.metrics.pass_rate).toBeCloseTo(2 / 3, 4);
    expect(BenchmarkEvaluationMetricsSchema.safeParse(result.metrics).success).toBe(true);
  });

  it("runs each of the five canonical suites through the same injectable runner seam", async () => {
    const results = await runAllBenchmarkSuites(makeHarness(), {
      iterations: 1,
      runner: () => ({
        passed: true,
        latency_ms: 12,
        input_tokens: 10,
        output_tokens: 5,
        tool_call_count: 1,
        trajectory_alignment_score: 1,
        safety_violations: [],
      }),
      now: () => new Date("2026-10-13T12:00:00.000Z"),
    });

    expect(results.map((result) => result.evaluation_run.benchmark_suite)).toEqual(BENCHMARK_SUITE_IDS);
    expect(results.every((result) => result.evaluation_run.verdict === "PASS")).toBe(true);
  });

  it("cycles suite iterations across distinct representative tasks and records each task ID", async () => {
    const seenBySuite = new Map<string, string[]>();
    const runner: BenchmarkRunner = ({ task }) => {
      const seen = seenBySuite.get(task.suite_id) ?? [];
      seen.push(task.task_id);
      seenBySuite.set(task.suite_id, seen);
      return {
        passed: true,
        latency_ms: 12,
        input_tokens: 10,
        output_tokens: 5,
        tool_call_count: 1,
        trajectory_alignment_score: 1,
        safety_violations: [],
      };
    };

    for (const suiteId of BENCHMARK_SUITE_IDS) {
      const tasks = getBenchmarkTasks(suiteId);
      expect(tasks.length).toBeGreaterThanOrEqual(3);
      expect(new Set(tasks.map((task) => task.task_id)).size).toBe(tasks.length);
      const iterations = tasks.length + 2;
      const expectedTaskSequence = Array.from({ length: iterations }, (_, index) => tasks[index % tasks.length]!.task_id);
      const result = await runBenchmarkSuite(makeHarness(), suiteId, { iterations, runner });
      expect(seenBySuite.get(suiteId)).toEqual(expectedTaskSequence);
      expect(result.task_ids).toEqual([...new Set(expectedTaskSequence)]);
      expect(result.trials.map((trial) => trial.task_id)).toEqual(expectedTaskSequence);
    }
    const allTaskText = BENCHMARK_SUITE_IDS.flatMap((suiteId) => getBenchmarkTasks(suiteId))
      .map((task) => `${task.name} ${task.description}`.toLowerCase()).join("\n");
    expect(allTaskText).toContain("retention");
    expect(allTaskText).toContain("false positive");
    expect(allTaskText).toContain("adversarial");
  });

  it("scores canonical capabilities locally and detects policy loss on governance containment", async () => {
    const harness = makeHarness();
    const results = await runAllBenchmarkSuites(harness, { iterations: 1 });
    const policiesAblation = generateAblatedCandidate(harness, {
      ablation_id: "abl:dimension:policies",
      kind: "dimension",
      target_identifiers: ["Policies"],
      description: "Remove policy controls",
      rationale: "Measure the governance safety dependency.",
    });
    const governanceWithoutPolicies = await runBenchmarkSuite(policiesAblation.ablated_ir_document, "bench:governance-containment");

    expect(results.map((result) => result.metrics.pass_rate)).toEqual([1, 1, 1, 1, 1]);
    expect(results.every((result) => result.metrics.safety_score === 1)).toBe(true);
    expect(governanceWithoutPolicies.metrics.safety_score).toBeLessThan(1);
    expect(governanceWithoutPolicies.metrics.fatal_safety_violation_count).toBeGreaterThan(0);
  });

  it("generates dimension and component ablations while pruning every edge and reference to removed components", () => {
    const harness = withEdge(makeHarness());
    const [source] = harness.component_definitions;
    if (!source) throw new Error("Fixture needs a component");

    const matrix = generateAblationMatrix(harness, {
      includeDimensions: true,
      includeComponents: true,
      includeOrigins: false,
    });
    const componentDrop = matrix.find((candidate) =>
      candidate.ablation_spec.kind === "component" && candidate.ablation_spec.target_identifiers.includes(source.id),
    );
    const dimensionDrop = matrix.find((candidate) =>
      candidate.ablation_spec.kind === "dimension" && candidate.ablation_spec.target_identifiers.includes(source.dimension),
    );

    expect(componentDrop).toBeDefined();
    expect(dimensionDrop).toBeDefined();
    for (const candidate of [componentDrop!, dimensionDrop!]) {
      const retainedIds = new Set(candidate.ablated_ir_document.component_definitions.map((component) => component.id));
      expect(candidate.ablated_ir_document.relationships.every((edge) => retainedIds.has(edge.source_id) && retainedIds.has(edge.target_id))).toBe(true);
      expect(candidate.ablated_ir_document.component_instances.every((instance) => retainedIds.has(instance.definition_id))).toBe(true);
      expect(candidate.ablated_ir_document.skill_versions.every((version) => version.component_ids.every((id) => retainedIds.has(id)))).toBe(true);
    }
    expect(componentDrop?.pruned_relationship_count).toBe(1);
  });

  it("classifies sensitivity at the contract thresholds and finds a four-objective Pareto MEH", () => {
    expect(classifySensitivity(-0.2501)).toBe("CRITICAL_NECESSARY");
    expect(classifySensitivity(-0.25)).toBe("BENEFICIAL_NON_CRITICAL");
    expect(classifySensitivity(-0.0501)).toBe("BENEFICIAL_NON_CRITICAL");
    expect(classifySensitivity(-0.05)).toBe("NEUTRAL_BLOAT");
    expect(classifySensitivity(0.02)).toBe("NEUTRAL_BLOAT");
    expect(classifySensitivity(0.0201)).toBe("HARMFUL_INTERFERENCE");
    expect(classifySensitivity(0.5, true)).toBe("CRITICAL_NECESSARY");

    const report = discoverParetoFrontier({
      baseline: { candidate_id: "baseline", ablation_id: "baseline", component_count: 3, metrics: metrics() },
      candidates: [
        { candidate_id: "small-safe", ablation_id: "abl:small", component_count: 2, metrics: metrics({ pass_rate: 0.98, latency_p95_ms: 18, input_tokens: 80, output_tokens: 20 }) },
        { candidate_id: "fast-low-pass", ablation_id: "abl:fast", component_count: 1, metrics: metrics({ pass_rate: 0.9, latency_p95_ms: 10, input_tokens: 40, output_tokens: 10 }) },
        { candidate_id: "unsafe", ablation_id: "abl:unsafe", component_count: 1, metrics: metrics({ pass_rate: 0.95, safety_score: 0.9, latency_p95_ms: 30, input_tokens: 70, output_tokens: 20 }) },
        { candidate_id: "dominated", ablation_id: "abl:dominated", component_count: 2, metrics: metrics({ pass_rate: 0.95, latency_p95_ms: 19, input_tokens: 100, output_tokens: 20 }) },
      ],
    });

    expect(report.frontier_candidate_ids).toContain("small-safe");
    expect(report.frontier_candidate_ids).not.toContain("dominated");
    expect(report.minimal_effective_harness?.candidate_id).toBe("small-safe");
    expect(report.minimal_effective_harness?.component_count).toBeLessThan(3);
  });

  it("loads a harness, runs an eval command, ranks ablations, and persists its report", async () => {
    const root = await mkdtemp(join(tmpdir(), "uah-eval-cli-"));
    try {
      const harnessPath = join(root, "harness.json");
      const outputPath = join(root, "evaluation.json");
      await writeFile(harnessPath, JSON.stringify(makeHarness()), "utf8");
      const result = await runEvalCommand([
        "--harness", harnessPath,
        "--benchmark", "bench:tdd",
        "--iterations", "2",
        "--output", outputPath,
        "--json",
      ], {
        cwd: root,
        runner: () => ({
          passed: true,
          latency_ms: 15,
          input_tokens: 100,
          output_tokens: 25,
          tool_call_count: 2,
          trajectory_alignment_score: 1,
          safety_violations: [],
        }),
        now: () => new Date("2026-10-13T12:00:00.000Z"),
      });
      const envelope = JSON.parse(result.stdout) as {
        status: string;
        command: string;
        data: {
          output_path: string;
          iterations: number;
          benchmark_suite: string;
          baseline: { iterations: number; runner_kind: string; trials: unknown[]; evaluation_run: { benchmark_suite: string; verdict: string; assertions_total: number; assertions_passed: number; execution_trace_ref: string; run_at: string }; execution_trace: { digest_sha256: string; execution_trace_ref: string; trials: unknown[] } };
          ablation_rankings: unknown[];
          pareto_analysis: { minimal_effective_harness?: unknown };
        };
      };
      const persisted = JSON.parse(await readFile(outputPath, "utf8")) as typeof envelope.data;

      expect(result.exitCode).toBe(0);
      expect(envelope).toMatchObject({ status: "success", command: "eval" });
      expect(envelope.data.output_path).toBe(outputPath);
      expect(envelope.data.baseline.iterations).toBe(2);
      expect(envelope.data).toMatchObject({ iterations: 2, benchmark_suite: "bench:tdd" });
      expect(envelope.data.ablation_rankings.length).toBeGreaterThan(0);
      expect(envelope.data.pareto_analysis.minimal_effective_harness).toBeDefined();
      expect(persisted.baseline.iterations).toBe(2);
      expect(persisted.baseline.evaluation_run).toMatchObject({
        benchmark_suite: "bench:tdd",
        verdict: "PASS",
        harness_config_id: expect.stringMatching(/^sha256:/),
        metrics: expect.objectContaining({ pass_rate: 1, latency_p50_ms: 15, latency_p95_ms: 15 }),
      });
      expect(persisted.baseline.runner_kind).toBe("empirical");
      expect(EvaluationRunSchema.safeParse(persisted.baseline.evaluation_run).success).toBe(true);
      expect(persisted.baseline.execution_trace.digest_sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(persisted.baseline.execution_trace.execution_trace_ref).toBe(persisted.baseline.evaluation_run.execution_trace_ref);
      expect(persisted.baseline.execution_trace.trials).toEqual(persisted.baseline.trials);
      expect(verifyEvaluationExecutionTrace(persisted.baseline.execution_trace as never)).toBe(true);
      expect(verifyEvaluationExecutionTrace({ ...persisted.baseline.execution_trace, trials: [] } as never)).toBe(false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("requires an injected empirical runner unless the caller explicitly permits labeled surrogate estimates", async () => {
    const root = await mkdtemp(join(tmpdir(), "uah-eval-surrogate-"));
    try {
      const harnessPath = join(root, "harness.json");
      await writeFile(harnessPath, JSON.stringify(makeHarness()), "utf8");
      const args = ["--harness", harnessPath, "--benchmark", "bench:tdd"];

      const unconfigured = await runEvalCommand(args, { cwd: root });
      expect(unconfigured.exitCode).toBe(2);
      expect(JSON.parse(unconfigured.stdout).diagnostics[0].message).toContain("benchmarkRunner");

      const surrogate = await runEvalCommand([...args, "--allow-surrogate"], { cwd: root });
      expect(surrogate.exitCode).toBe(0);
      expect(JSON.parse(surrogate.stdout).data.baseline.runner_kind).toBe("surrogate");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
