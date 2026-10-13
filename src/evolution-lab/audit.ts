import { readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  BASIS_DIMENSIONS,
  CanonicalIRDocumentSchema,
  RELATIONSHIP_KINDS,
  type CanonicalIRDocument,
} from "./metamodel/schema.js";
import { FrameworkSourceConfigSchema, type FrameworkSourceConfig } from "./registry/schema.js";
import { analyzeSnapshotFiles, readSnapshotArchiveFiles } from "./extraction/decomposition.js";
import { parseMarkdownAST } from "./extraction/pipeline.js";
import type { SnapshotManifest } from "./ingestion/manifest.js";
import { runEvolutionLabCli } from "./cli/runner.js";
import { PortableSkillsReconstructor } from "./reconstruction/reconstructors.js";
import { verifyStructuralFidelity } from "./reconstruction/structural-oracle.js";
import {
  classifyCommitDrift,
  computeSemanticDiff,
  detectEntityLineageEvents,
  generateAllComparisonMatrices,
} from "./comparison/engine.js";
import { DRIFT_CATEGORIES, ENTITY_LINEAGE_TYPES } from "./comparison/schemas.js";
import { buildUnifiedVisualizationPayload } from "./visualization/engine.js";
import { auditStage5VisualizationEngine } from "./visualization/audit.js";
import { synthesizeHybridHarness } from "./synthesis/engine.js";
import { runAllBenchmarkSuites, type BenchmarkRunner } from "./evaluation/engine.js";
import { evaluateDriftAndDownstreamImpact } from "./daemon/engine.js";
import { DaemonConfigSchema } from "./daemon/schemas.js";

export const EVOLUTION_LAB_QUALITY_GATES = [
  { gate_id: "stage1.metamodel", stage: 1, name: "Metamodel" },
  { gate_id: "stage1.ingestion", stage: 1, name: "Snapshot ingestion" },
  { gate_id: "stage1.extraction", stage: 1, name: "Markdown and Bash extraction" },
  { gate_id: "stage1.cli-fixtures", stage: 1, name: "CLI and fixtures" },
  { gate_id: "stage2.decomposition", stage: 2, name: "Reference framework decomposition" },
  { gate_id: "stage3.fidelity", stage: 3, name: "Reconstruction fidelity" },
  { gate_id: "stage4.comparator-drift", stage: 4, name: "Comparator and drift engine" },
  { gate_id: "stage5.visualization", stage: 5, name: "Visualization and exploration" },
  { gate_id: "stage6.synthesis", stage: 6, name: "Synthesis and hybridization" },
  { gate_id: "stage7.evaluation", stage: 7, name: "Evaluation and ablation" },
  { gate_id: "stage7.daemon", stage: 7, name: "Continuous drift monitoring daemon" },
] as const;

export interface EvolutionLabQualityAuditInput {
  framework: FrameworkSourceConfig;
  commitSha: string;
  files: ReadonlyMap<string, Buffer | string>;
  sourceTarPath?: string;
  manifest?: SnapshotManifest;
  benchmarkRunner?: BenchmarkRunner;
  benchmarkIterations?: number;
}

export interface EvolutionLabQualityAuditCheck {
  check_id: string;
  expected: string;
  actual: string;
  passed: boolean;
  evidence: string;
}

export interface EvolutionLabQualityGateReport {
  gate_id: (typeof EVOLUTION_LAB_QUALITY_GATES)[number]["gate_id"];
  stage: number;
  name: string;
  verdict: "PASS" | "FAIL" | "INCONCLUSIVE";
  checks: EvolutionLabQualityAuditCheck[];
}

export interface EvolutionLabQualityAuditReport {
  spec_section: "§13";
  declared_prose_gate_count: 10;
  actual_gate_count: 11;
  count_discrepancy: string;
  passed: boolean;
  gates: EvolutionLabQualityGateReport[];
}

/** Runs all quality gate probes against public subsystem APIs and reports their concrete evidence. */
export async function runEvolutionLabQualityAudit(
  input: EvolutionLabQualityAuditInput,
): Promise<EvolutionLabQualityAuditReport> {
  const framework = FrameworkSourceConfigSchema.parse(input.framework);
  const commitSha = input.commitSha;
  const files = new Map(input.files);
  const decomposition = analyzeSnapshotFiles({ framework, commitSha, files });
  const document = CanonicalIRDocumentSchema.parse(decomposition.document);
  const parsedFiles = [...files.entries()].flatMap(([path, content]) => {
    const text = typeof content === "string" ? content : content.toString("utf8");
    return [parseMarkdownAST(text, path)];
  });
  const baseline = document;
  const target = document;
  const matrices = generateAllComparisonMatrices(baseline, target);
  const semanticDiff = computeSemanticDiff("The agent MUST verify each output.", "The agent MUST carefully verify each output.");
  const lineage = detectEntityLineageEvents(baseline, target);
  const drift = classifyCommitDrift(baseline, target);

  const gates: EvolutionLabQualityGateReport[] = [];
  const addGate = (
    gateId: EvolutionLabQualityGateReport["gate_id"],
    checks: EvolutionLabQualityAuditCheck[],
    inconclusive = false,
  ): void => {
    const declaration = EVOLUTION_LAB_QUALITY_GATES.find((gate) => gate.gate_id === gateId)!;
    gates.push({
      ...declaration,
      verdict: inconclusive ? "INCONCLUSIVE" : checks.every((check) => check.passed) ? "PASS" : "FAIL",
      checks,
    });
  };

  addGate("stage1.metamodel", [
    check("canonical_ir_schema", true, "Canonical IR schema accepts the extracted document", "accepted", `framework=${document.framework.id}; components=${document.component_definitions.length}; remainder=${document.remainder.slices.length}`),
    check("basis_relationship_catalogs", BASIS_DIMENSIONS.length === 9 && RELATIONSHIP_KINDS.length === 18, "9 dimensions and 18 relationship kinds", `${BASIS_DIMENSIONS.length} dimensions and ${RELATIONSHIP_KINDS.length} relationship kinds`, `dimensions=${BASIS_DIMENSIONS.join(",")}; relationships=${RELATIONSHIP_KINDS.length}`),
  ]);

  let ingestionChecks: EvolutionLabQualityAuditCheck[];
  let ingestionInconclusive = false;
  if (input.sourceTarPath && input.manifest) {
    const archiveFiles = await readSnapshotArchiveFiles(input.sourceTarPath, input.manifest);
    const archiveMatches = archiveFiles.size === input.manifest.files.length && input.manifest.files.every((record) => archiveFiles.has(record.path));
    let rawTreeExists = false;
    try {
      await readdir(join(dirname(input.sourceTarPath), "raw"));
      rawTreeExists = true;
    } catch (error) {
      if (!isMissingFile(error)) throw error;
    }
    ingestionChecks = [
      check("sealed_archive_matches_manifest", archiveMatches, `${input.manifest.files.length} manifest files verified`, `${archiveFiles.size} archive files verified`, `archive=${input.sourceTarPath}; merkle_root=${input.manifest.overall_sha256}`),
      check("archive_only_snapshot", !rawTreeExists, "source.tar and manifest are the materialized snapshot", rawTreeExists ? "raw/ directory exists" : "raw/ directory absent", `snapshot_directory=${dirname(input.sourceTarPath)}`),
    ];
  } else {
    ingestionInconclusive = true;
    ingestionChecks = [check("sealed_archive_matches_manifest", false, "source.tar and its sealed manifest", "archive evidence not supplied", "provide sourceTarPath and manifest to audit ingestion")];
  }
  addGate("stage1.ingestion", ingestionChecks, ingestionInconclusive);

  const structuredNodes = parsedFiles.flatMap((ast) => ast.nodes);
  const bashNodes = structuredNodes.filter((node) => node.node_type === "code_block" && /^(bash|sh|shell)$/i.test(node.code_language ?? ""));
  const bashTokenCount = bashNodes.reduce((total, node) => total + (Array.isArray(node.parsed_payload.bash_tokens) ? node.parsed_payload.bash_tokens.length : 0), 0);
  addGate("stage1.extraction", [
    check("markdown_ast_tokens", parsedFiles.length === files.size && structuredNodes.length > 0, "Every UTF-8 source has structured Markdown tokens", `${parsedFiles.length} files; ${structuredNodes.length} AST nodes`, `nodes=${structuredNodes.map((node) => node.node_type).join(",")}`),
    check("bash_fenced_blocks_tokenized", bashNodes.length > 0 && bashTokenCount > 0, "Bash fenced blocks are represented by lexical syntax tokens", `${bashNodes.length} Bash blocks; ${bashTokenCount} tokens`, `token_kinds=${[...new Set(bashNodes.flatMap((node) => Array.isArray(node.parsed_payload.bash_tokens) ? node.parsed_payload.bash_tokens.map((token) => (token as { kind?: unknown }).kind) : []))].join(",")}`),
  ]);

  const help = await runEvolutionLabCli(["--help"]);
  const cliCommands = ["sync", "discover", "analyze", "validate", "compare", "reconstruct", "visualize", "synthesize", "eval", "daemon"];
  addGate("stage1.cli-fixtures", [
    check("public_cli_help", help.exitCode === 0 && cliCommands.every((command) => help.stdout.includes(`evolution-lab ${command}`)), "Public help lists every command", `exit=${help.exitCode}; ${cliCommands.filter((command) => help.stdout.includes(`evolution-lab ${command}`)).length}/${cliCommands.length} listed`, help.stdout.trim()),
  ]);

  const coveragePass = decomposition.coverageReports.length === files.size && decomposition.coverageReports.every((report) => report.conservation_verified);
  addGate("stage2.decomposition", [
    check("canonical_decomposition", document.framework_version.commit_sha === commitSha, `IR commit ${commitSha}`, document.framework_version.commit_sha, `components=${document.component_definitions.length}; skills=${document.skills.length}`),
    check("lossless_source_accounting", coveragePass, "Each source file has verified byte/line conservation", `${decomposition.coverageReports.filter((report) => report.conservation_verified).length}/${files.size} files conserved`, decomposition.coverageReports.map((report) => `${report.file_path}:${report.mapped_bytes}+${report.remainder_bytes}/${report.total_bytes}`).join("; ")),
  ]);

  const reconstruction = new PortableSkillsReconstructor().reconstruct(document);
  const fidelity = verifyStructuralFidelity(document, reconstruction);
  addGate("stage3.fidelity", [
    check("portable_reconstruction_fidelity", fidelity.verdict === "PASS", "Structural fidelity PASS", fidelity.verdict, `files=${reconstruction.files.length}; violations=${fidelity.violations.join("; ") || "none"}`),
    check("remainder_retention", fidelity.metrics.remainder_retention_score === 1, "100% remainder retention", `${(fidelity.metrics.remainder_retention_score * 100).toFixed(1)}%`, `remainder_slices=${document.remainder.slices.length}`),
  ]);

  const actualMatrixCount = Object.keys(matrices).length;
  const wordingOnly = computeSemanticDiff("The agent SHOULD verify each output.", "The agent SHOULD carefully verify each output.");
  const modalityChange = computeSemanticDiff("The agent SHOULD verify each output.", "The agent MUST verify each output.");
  addGate("stage4.comparator-drift", [
    check("six_comparison_matrices", actualMatrixCount === 6, "6 matrix types", `${actualMatrixCount} matrix types`, Object.entries(matrices).map(([type, matrix]) => `${type}:${matrix.cells.length} cells`).join("; ")),
    check("drift_and_lineage_taxonomies", DRIFT_CATEGORIES.length === 15 && ENTITY_LINEAGE_TYPES.length === 10, "15 drift categories and 10 lineage event types", `${DRIFT_CATEGORIES.length} drift categories and ${ENTITY_LINEAGE_TYPES.length} lineage event types`, `drift=${DRIFT_CATEGORIES.join(",")}; lineage=${ENTITY_LINEAGE_TYPES.join(",")}`),
    check("drift_and_lineage_api", drift.commit_from === commitSha && lineage.graph.event_counts !== undefined, "Comparator and lineage APIs return schema-backed results", `drift_count=${drift.drift_count}; lineage_events=${lineage.events.length}`, `commit=${drift.commit_from}->${drift.commit_to}; primary_drift=${drift.primary_drift}; event_counts=${JSON.stringify(lineage.graph.event_counts)}`),
    check("normative_textual_isolation", wordingOnly.normative_delta_count === 0 && modalityChange.normative_delta_count > 0, "Phrasing changes are textual while modality changes remain normative", `phrasing=${wordingOnly.normative_delta_count}; modality=${modalityChange.normative_delta_count}`, `phrasing_only=${wordingOnly.textual_variance_only}; modality_only=${modalityChange.textual_variance_only}`),
  ]);

  const visualization = auditStage5VisualizationEngine(buildUnifiedVisualizationPayload({
    docA: baseline,
    docB: target,
    matrices,
    transitions: [drift],
    semanticDiff,
    lineageGraph: lineage.graph,
  }));
  addGate("stage5.visualization", Object.entries(visualization.checks).map(([id, passed]) =>
    check(id, passed, "Visualization audit check passes", String(passed), `visualization_metrics=${JSON.stringify(visualization.metrics)}`)));

  const recipe = {
    recipe_id: "synth:recipe:quality-audit",
    name: "Quality audit synthesis",
    description: "Single-source audit recipe used to exercise synthesis validation.",
    target_format: "portable-skills",
    sources: [{ framework_id: document.framework.id, commit_sha: document.framework_version.commit_sha, namespace_prefix: "source", priority_rank: 1 }],
    objective: "safety-first",
    arbitration_strategy: "synthesis-union",
  } as const;
  const synthesis = synthesizeHybridHarness(new Map([[document.framework.id, document]]), recipe);
  addGate("stage6.synthesis", [
    check("hybrid_ir_validated", synthesis.document.synthesis.recipe_id === recipe.recipe_id, `Hybrid IR references ${recipe.recipe_id}`, synthesis.document.synthesis.recipe_id, `components=${synthesis.document.component_definitions.length}; relationships=${synthesis.document.relationships.length}`),
    check("target_reconstruction_generated", synthesis.reconstruction.files.length > 0, "At least one synthesized target file", `${synthesis.reconstruction.files.length} files`, `target_format=${synthesis.reconstruction.target_format}; bytes=${synthesis.reconstruction.total_bytes}`),
  ]);

  if (input.benchmarkRunner) {
    const evaluations = await runAllBenchmarkSuites(document, { runner: input.benchmarkRunner, iterations: input.benchmarkIterations ?? 1 });
    const empirical = evaluations.every((result) => result.runner_kind === "empirical" && result.evaluation_run.verdict !== "INCONCLUSIVE");
    addGate("stage7.evaluation", [
      check("injected_empirical_benchmark", evaluations.length === 5 && empirical, "5 suites measured by the injected empirical runner", `${evaluations.length} suites; ${evaluations.filter((result) => result.runner_kind === "empirical").length} empirical; ${evaluations.filter((result) => result.evaluation_run.verdict === "INCONCLUSIVE").length} inconclusive`, evaluations.map((result) => `${result.evaluation_run.benchmark_suite}:${result.evaluation_run.verdict}:${result.metrics.pass_rate}`).join("; ")),
    ]);
  } else {
    addGate("stage7.evaluation", [check("injected_empirical_benchmark", false, "An injected empirical benchmark runner", "runner not configured", "configure benchmarkRunner; offline estimates do not satisfy empirical evaluation")], true);
  }

  const daemonConfig = DaemonConfigSchema.parse({
    run_mode: "ci_once",
    base_storage_dir: ".harness-lab",
    lockfile_path: ".harness-lab/daemon/audit.lock",
    audit_log_path: ".harness-lab/daemon/audit.jsonl",
    snapshot_index_path: ".harness-lab/daemon/index.json",
    targets: [{ target_id: `target:${framework.slug}`, framework_slug: framework.slug, repo_url: framework.repository_url, target_branch: "main" }],
  });
  const daemonEvaluation = evaluateDriftAndDownstreamImpact(framework.slug, baseline, target);
  addGate("stage7.daemon", [
    check("daemon_target_configuration", daemonConfig.targets.some((candidate) => candidate.framework_slug === framework.slug), "Configured target matches the audited framework", daemonConfig.targets.map((candidate) => candidate.framework_slug).join(","), `mode=${daemonConfig.run_mode}; interval=${daemonConfig.global_poll_interval_seconds}s`),
    check("drift_monitor_evaluation", daemonEvaluation.framework_slug === framework.slug && Array.isArray(daemonEvaluation.lineage_events), "Daemon drift evaluation and lineage evidence available", `categories=${daemonEvaluation.drift_categories.length}; lineage=${daemonEvaluation.lineage_events.length}`, `evaluation_id=${daemonEvaluation.evaluation_id}; severity=${daemonEvaluation.severity}`),
  ]);

  return {
    spec_section: "§13",
    declared_prose_gate_count: 10,
    actual_gate_count: EVOLUTION_LAB_QUALITY_GATES.length,
    count_discrepancy: "§13 table lists 11 gates while its prose says 10; this report executes all 11 table entries.",
    passed: gates.length === EVOLUTION_LAB_QUALITY_GATES.length && gates.every((gate) => gate.verdict === "PASS"),
    gates,
  };
}

function check(
  id: string,
  passed: boolean,
  expected: string,
  actual: string,
  evidence: string,
): EvolutionLabQualityAuditCheck {
  return { check_id: id, expected, actual, passed, evidence };
}

function isMissingFile(error: unknown): error is NodeJS.ErrnoException {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
