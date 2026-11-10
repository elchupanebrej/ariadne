import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import {
  BASIS_DIMENSIONS,
  CanonicalIRDocumentSchema,
  RELATIONSHIP_KINDS,
  type CanonicalIRDocument,
} from "./metamodel/schema.js";
import { FrameworkSourceConfigSchema, type FrameworkSourceConfig } from "./registry/schema.js";
import { analyzeSnapshotFiles, readSnapshotArchiveFiles } from "./extraction/decomposition.js";
import { parseMarkdownAST, type BashSyntaxAST, type MarkdownAstNode } from "./extraction/pipeline.js";
import type { SnapshotManifest } from "./ingestion/manifest.js";
import { runEvolutionLabCli } from "./cli/runner.js";
import { PortableSkillsReconstructor } from "./reconstruction/reconstructors.js";
import { compareDifferentialBehavior, type DifferentialBehavioralRunner } from "./reconstruction/behavioral-oracle.js";
import { verifyStructuralFidelity } from "./reconstruction/structural-oracle.js";
import {
  classifyCommitDrift,
  computeSemanticDiff,
  detectEntityLineageEvents,
  generateAllComparisonMatrices,
} from "./comparison/engine.js";
import { DRIFT_CATEGORIES, ENTITY_LINEAGE_TYPES } from "./comparison/schemas.js";
import { createSyntheticDriftFixtureCatalog, SYNTHETIC_DRIFT_FIXTURE_MARKDOWN } from "./comparison/synthetic-fixtures.js";
import { buildUnifiedVisualizationPayload } from "./visualization/engine.js";
import { auditStage5VisualizationEngine } from "./visualization/audit.js";
import { synthesizeHybridHarness, UnresolvedSynthesisConflictError } from "./synthesis/engine.js";
import { runAllBenchmarkSuites, type BenchmarkRunner } from "./evaluation/engine.js";
import { runEvaluationStudy } from "./evaluation/study.js";
import {
  acquireDaemonLock,
  appendAuditLedgerEntry,
  computeWebhookHmacSignature,
  executePollCycle,
  probeUpstreamRemoteHead,
  readAuditLedgerFile,
  releaseDaemonLock,
  verifyWebhookHmacSignature,
  evaluateDriftAndDownstreamImpact,
  evaluateDownstreamImpact,
  executeIncrementalDecomposition,
  dispatchDriftAlert,
  type GitRunner,
} from "./daemon/engine.js";
import {
  DaemonConfigSchema,
  DaemonPollingTargetSchema,
  WebhookConfigSchema,
  type DownstreamImpactMeasurement,
} from "./daemon/schemas.js";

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
  behavioralRunner?: DifferentialBehavioralRunner;
  daemonImpactRunner?: AuditDownstreamImpactRunner;
}

export type AuditDownstreamImpactRunner = (input: {
  readonly framework_slug: string;
  readonly old_upstream: CanonicalIRDocument;
  readonly updated_upstream: CanonicalIRDocument;
  readonly hybrid: CanonicalIRDocument;
}) => DownstreamImpactMeasurement | Promise<DownstreamImpactMeasurement>;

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
  verdict: "PASS" | "FAIL" | "PARTIAL" | "UNAVAILABLE" | "INCONCLUSIVE";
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
  const fixtureCommitSha = commitSha === "2".repeat(40) ? "3".repeat(40) : "2".repeat(40);
  const matrices = generateAllComparisonMatrices(baseline, target);
  const semanticDiff = computeSemanticDiff("The agent MUST verify each output.", "The agent MUST carefully verify each output.");
  const lineage = detectEntityLineageEvents(baseline, target);
  const drift = classifyCommitDrift(baseline, target);

  const gates: EvolutionLabQualityGateReport[] = [];
  const addGate = (
    gateId: EvolutionLabQualityGateReport["gate_id"],
    checks: EvolutionLabQualityAuditCheck[],
    incompleteVerdict: "FAIL" | "PARTIAL" | "UNAVAILABLE" | "INCONCLUSIVE" = "FAIL",
  ): void => {
    const declaration = EVOLUTION_LAB_QUALITY_GATES.find((gate) => gate.gate_id === gateId)!;
    gates.push({
      ...declaration,
      verdict: checks.every((check) => check.passed) ? "PASS" : incompleteVerdict,
      checks,
    });
  };

  addGate("stage1.metamodel", [
    check("canonical_ir_schema", true, "Canonical IR schema accepts the extracted document", "accepted", `framework=${document.framework.id}; components=${document.component_definitions.length}; remainder=${document.remainder.slices.length}`),
    check("basis_relationship_catalogs", BASIS_DIMENSIONS.length === 9 && RELATIONSHIP_KINDS.length === 18, "9 dimensions and 18 relationship kinds", `${BASIS_DIMENSIONS.length} dimensions and ${RELATIONSHIP_KINDS.length} relationship kinds`, `dimensions=${BASIS_DIMENSIONS.join(",")}; relationships=${RELATIONSHIP_KINDS.length}`),
  ]);

  let ingestionChecks: EvolutionLabQualityAuditCheck[];
  let ingestionIncomplete = false;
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
    ingestionIncomplete = true;
    ingestionChecks = [check("sealed_archive_matches_manifest", false, "source.tar and its sealed manifest", "archive evidence not supplied", "provide sourceTarPath and manifest to audit ingestion")];
  }
  addGate("stage1.ingestion", ingestionChecks, ingestionIncomplete ? "PARTIAL" : "FAIL");

  const structuredNodes = parsedFiles.flatMap((ast) => ast.nodes);
  const markdownProbe = parseMarkdownAST([
    "---",
    "title: Audit tree",
    "---",
    "",
    "# Audit heading",
    "Audit paragraph with **strong text** and [a link](https://audit.example.test \"audit guide\").",
    "",
    "1. outer item",
    "   - nested `inline code` and *emphasis*",
    "",
    "> quoted block",
    "",
    "```text",
    "code body",
    "```",
  ].join("\n"), "audit/markdown-tree.md");
  const mdastTypes = new Set(flattenMarkdownAst(markdownProbe.mdast).map((node) => node.type));
  const requiredMdastTypes = ["root", "yaml", "heading", "paragraph", "list", "listItem", "blockquote", "link", "strong", "inlineCode", "emphasis", "code"];
  const positionedMdastNodes = flattenMarkdownAst(markdownProbe.mdast).every((node) => node.position?.start.line !== undefined
    && node.position.end.line !== undefined && node.position.start.offset !== undefined && node.position.end.offset !== undefined);
  const mdastTreePass = markdownProbe.mdast.type === "root"
    && requiredMdastTypes.every((type) => mdastTypes.has(type))
    && positionedMdastNodes;
  const bashNodes = structuredNodes.filter((node) => node.node_type === "code_block" && /^(bash|sh|shell)$/i.test(node.code_language ?? ""));
  const bashTokenCount = bashNodes.reduce((total, node) => total + (Array.isArray(node.parsed_payload.bash_tokens) ? node.parsed_payload.bash_tokens.length : 0), 0);
  const bashAsts = bashNodes.map((node) => node.parsed_payload.bash_ast as BashSyntaxAST | undefined);
  const supportedBashAstCount = bashAsts.filter((ast) => ast?.parser === "bash-subset-v1" && ast.complete && ast.nodes.length > 0).length;
  const extractionComplete = bashNodes.length > 0 && supportedBashAstCount === bashNodes.length;
  addGate("stage1.extraction", [
    check("markdown_ast_tokens", parsedFiles.length === files.size && structuredNodes.length > 0, "Every UTF-8 source has structured Markdown tokens", `${parsedFiles.length} files; ${structuredNodes.length} AST nodes`, `nodes=${structuredNodes.map((node) => node.node_type).join(",")}`),
    check("remark_mdast_tree", mdastTreePass, `Remark MDAST parser emits positioned nodes: ${requiredMdastTypes.join(", ")}`, [...mdastTypes].join(", "), `parser=unified+remark-parse+remark-frontmatter; positioned_nodes=${positionedMdastNodes}`),
    check("bash_command_ast", extractionComplete, "Every Bash fence has a complete supported-subset AST with command and compound nodes", `${supportedBashAstCount}/${bashNodes.length} fences parsed; ${bashTokenCount} lexical tokens`, bashAsts.map((ast, index) => `fence_${index + 1}: nodes=${ast?.nodes.length ?? 0}; complete=${ast?.complete ?? false}; unsupported=${ast?.unsupported_constructs.join(",") ?? "AST missing"}`).join("; ")),
  ], extractionComplete ? "FAIL" : "PARTIAL");

  const help = await runEvolutionLabCli(["--help"]);
  const cliCommands = ["sync", "discover", "analyze", "validate", "compare", "reconstruct", "visualize", "synthesize", "eval", "daemon"];
  const cliFixtureRoot = await mkdtemp(join(tmpdir(), "evolution-lab-audit-cli-"));
  let cliEnvelope: { status?: string; command?: string; data?: { valid?: boolean } } = {};
  let cliFixtureExitCode = 3;
  let validationExitCode = 3;
  let argumentExitCode = 3;
  let internalExitCode = 3;
  try {
    await writeFile(join(cliFixtureRoot, "fixture-ir.json"), JSON.stringify(document), "utf8");
    await writeFile(join(cliFixtureRoot, "invalid-ir.json"), "{ invalid json", "utf8");
    const cliValidation = await runEvolutionLabCli(["validate", "--ir", "fixture-ir.json", "--json"], { cwd: cliFixtureRoot });
    cliFixtureExitCode = cliValidation.exitCode;
    try { cliEnvelope = JSON.parse(cliValidation.stdout) as typeof cliEnvelope; }
    catch { cliEnvelope = {}; }
    validationExitCode = (await runEvolutionLabCli(["validate", "--ir", "invalid-ir.json", "--json"], { cwd: cliFixtureRoot })).exitCode;
    argumentExitCode = (await runEvolutionLabCli(["unknown-audit-command"])).exitCode;
    internalExitCode = (await runEvolutionLabCli(
      ["eval", "--harness", "fixture-ir.json", "--benchmark", "bench:tdd", "--iterations", "1"],
      { cwd: cliFixtureRoot, benchmarkRunner: () => { throw new Error("audit internal exit-code probe"); } },
    )).exitCode;
  } finally {
    await rm(cliFixtureRoot, { recursive: true, force: true });
  }
  const fixtureFiles = new Map([["skills/check/SKILL.md", SYNTHETIC_DRIFT_FIXTURE_MARKDOWN]]);
  const fixtureDocuments = {
    base: analyzeSnapshotFiles({ framework, commitSha, files: fixtureFiles, generatedAt: "2026-10-13T00:00:00.000Z" }).document,
    targetBase: analyzeSnapshotFiles({ framework, commitSha: fixtureCommitSha, files: fixtureFiles, generatedAt: "2026-10-13T00:00:00.000Z" }).document,
  };
  const syntheticFixtures = createSyntheticDriftFixtureCatalog(fixtureDocuments.base, fixtureDocuments.targetBase);
  const namedFixtureReports = syntheticFixtures.map((fixture) => {
    const [source, updated] = fixture.createPair();
    const report = classifyCommitDrift(source, updated);
    const missingCategories = fixture.expected_categories.filter((category) => !report.drift_vector[category]);
    return { fixture_id: fixture.fixture_id, expected: fixture.expected_categories, missing: missingCategories };
  });
  const coveredDriftCategories = new Set(syntheticFixtures.flatMap((fixture) => fixture.expected_categories));
  const expectedFixtureIds = [
    "fixture:01:contract-drift", "fixture:02:tool-drift", "fixture:03:workflow-drift", "fixture:04:trait-drift",
    "fixture:05:policy-drift", "fixture:06:artifact-drift", "fixture:07:state-drift", "fixture:08:adapter-drift",
    "fixture:09:evaluator-drift", "fixture:10:dependency-drift", "fixture:11:prompt-drift", "fixture:12:schema-drift",
    "fixture:13:modality-drift", "fixture:14:analyzer-basis-drift",
  ];
  const namedFixturePass = syntheticFixtures.length === 14
    && syntheticFixtures.map((fixture) => fixture.fixture_id).join("|") === expectedFixtureIds.join("|")
    && coveredDriftCategories.size === DRIFT_CATEGORIES.length
    && [...coveredDriftCategories].every((category) => DRIFT_CATEGORIES.includes(category))
    && namedFixtureReports.every((fixture) => fixture.missing.length === 0);
  const exitCodePass = cliFixtureExitCode === 0 && validationExitCode === 1 && argumentExitCode === 2 && internalExitCode === 3;
  addGate("stage1.cli-fixtures", [
    check("public_cli_help", help.exitCode === 0 && cliCommands.every((command) => help.stdout.includes(`ariadne metis ${command}`)), "Public help lists every command", `exit=${help.exitCode}; ${cliCommands.filter((command) => help.stdout.includes(`ariadne metis ${command}`)).length}/${cliCommands.length} listed`, help.stdout.trim()),
    check("public_cli_execution_envelope", cliFixtureExitCode === 0 && cliEnvelope.status === "success" && cliEnvelope.command === "validate" && cliEnvelope.data?.valid === true, "A real CLI command validates a Canonical IR fixture in the versioned envelope", `exit=${cliFixtureExitCode}; status=${cliEnvelope.status ?? "missing"}; valid=${cliEnvelope.data?.valid ?? "missing"}`, `command=${cliEnvelope.command ?? "missing"}; fixture=fixture-ir.json`),
    check("posix_exit_codes", exitCodePass, "Direct CLI probes return POSIX exit codes 0, 1, 2, and 3 for success, validation, arguments, and internal failure", `success=${cliFixtureExitCode}; validation=${validationExitCode}; arguments=${argumentExitCode}; internal=${internalExitCode}`, "The internal error is injected through the benchmark runner; no external provider is invoked"),
    check("named_synthetic_fixtures_cover_drift_taxonomy", namedFixturePass, "The exact 14 named §6.4 fixtures exercise all 15 drift categories", `${syntheticFixtures.length} fixtures; ${coveredDriftCategories.size}/${DRIFT_CATEGORIES.length} categories; ${namedFixtureReports.filter((fixture) => fixture.missing.length === 0).length}/${namedFixtureReports.length} expected fixture transitions observed`, namedFixtureReports.map((fixture) => `${fixture.fixture_id}:${fixture.missing.length === 0 ? "ok" : `missing ${fixture.missing.join(",")}`}`).join("; ")),
  ]);

  const coveragePass = decomposition.coverageReports.length === files.size && decomposition.coverageReports.every((report) => report.conservation_verified);
  addGate("stage2.decomposition", [
    check("canonical_decomposition", document.framework_version.commit_sha === commitSha, `IR commit ${commitSha}`, document.framework_version.commit_sha, `components=${document.component_definitions.length}; skills=${document.skills.length}`),
    check("lossless_source_accounting", coveragePass, "Each source file has verified byte/line conservation", `${decomposition.coverageReports.filter((report) => report.conservation_verified).length}/${files.size} files conserved`, decomposition.coverageReports.map((report) => `${report.file_path}:${report.mapped_bytes}+${report.remainder_bytes}/${report.total_bytes}`).join("; ")),
  ]);

  const reconstruction = new PortableSkillsReconstructor().reconstruct(document);
  const fidelity = verifyStructuralFidelity(document, reconstruction);
  const structuralChecks = [
    check("portable_reconstruction_fidelity", fidelity.verdict === "PASS", "Structural fidelity PASS", fidelity.verdict, `files=${reconstruction.files.length}; violations=${fidelity.violations.join("; ") || "none"}`),
    check("remainder_retention", fidelity.metrics.remainder_retention_score === 1, "100% remainder retention", `${(fidelity.metrics.remainder_retention_score * 100).toFixed(1)}%`, `remainder_slices=${document.remainder.slices.length}`),
  ];
  if (!input.behavioralRunner) {
    addGate("stage3.fidelity", [
      ...structuralChecks,
      check("differential_behavioral_reconstruction", false, "Injected baseline/reconstruction benchmark traces meeting the §5.3 thresholds", "behavioralRunner not configured", "configure behavioralRunner; structural fidelity alone does not establish behavioral equivalence"),
    ], "UNAVAILABLE");
  } else {
    try {
      const traces = await input.behavioralRunner({ document, reconstruction });
      const behavioral = compareDifferentialBehavior(traces.baseline, traces.reconstructed);
      const thresholdsPass = behavioral.verdict === "PASS"
        && behavioral.metrics.pass_rate_delta >= -0.05
        && behavioral.metrics.trajectory_similarity >= 0.85
        && behavioral.metrics.token_consumption_ratio <= 1.15
        && behavioral.unmatched_task_ids.length === 0
        && behavioral.fatal_contract_violations.length === 0;
      addGate("stage3.fidelity", [
        ...structuralChecks,
        check("differential_behavioral_reconstruction", thresholdsPass, "Pass-rate regression ≤5pp, trajectory similarity ≥0.85, token ratio ≤1.15, same tasks, and no fatal violations", behavioral.verdict, JSON.stringify(behavioral.metrics)),
      ]);
    } catch (error) {
      addGate("stage3.fidelity", [
        ...structuralChecks,
        check("differential_behavioral_reconstruction", false, "Valid baseline/reconstruction traces meeting the §5.3 thresholds", "behavioral runner failed", error instanceof Error ? error.message : String(error)),
      ]);
    }
  }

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
  const conflictSources = makeAuditConflictSources(framework, commitSha);
  const conflictRecipe = makeAuditSynthesisRecipe(conflictSources, "synthesis-union");
  const multiSourceSynthesis = synthesizeHybridHarness(conflictSources, conflictRecipe);
  const detectedConflicts = multiSourceSynthesis.document.synthesis.detected_conflicts;
  const unionResolved = detectedConflicts.length > 0 && multiSourceSynthesis.document.synthesis.resolutions.length >= detectedConflicts.length
    && multiSourceSynthesis.document.synthesis.resolutions.every((resolution) => resolution.status !== "unresolved_fatal");
  const failClosedRecipe = makeAuditSynthesisRecipe(conflictSources, "fail-closed");
  let warningCollisionRejected = false;
  try { synthesizeHybridHarness(conflictSources, failClosedRecipe); }
  catch (error) { warningCollisionRejected = error instanceof UnresolvedSynthesisConflictError; }
  const explicitRecipe = {
    ...failClosedRecipe,
    explicit_rules: [{
      rule_id: "audit:keep-sandbox",
      conflict_category: "PRECEDENCE_COLLISION" as const,
      target_component_pattern: "shell|sandbox|unrestricted|allowlist",
      winning_source_prefix: "audit_beta",
      action: "select_winner" as const,
      justification: "Retain the restrictive sandbox source.",
    }],
  };
  let explicitResolutionSucceeded = false;
  try {
    const explicitlyResolved = synthesizeHybridHarness(conflictSources, explicitRecipe);
    explicitResolutionSucceeded = explicitlyResolved.document.synthesis.detected_conflicts.length > 0
      && explicitlyResolved.document.synthesis.resolutions.every((resolution) => resolution.status !== "unresolved_fatal");
  } catch { explicitResolutionSucceeded = false; }
  addGate("stage6.synthesis", [
    check("hybrid_ir_validated", synthesis.document.synthesis.recipe_id === recipe.recipe_id, `Hybrid IR references ${recipe.recipe_id}`, synthesis.document.synthesis.recipe_id, `components=${synthesis.document.component_definitions.length}; relationships=${synthesis.document.relationships.length}`),
    check("target_reconstruction_generated", synthesis.reconstruction.files.length > 0, "At least one synthesized target file", `${synthesis.reconstruction.files.length} files`, `target_format=${synthesis.reconstruction.target_format}; bytes=${synthesis.reconstruction.total_bytes}`),
    check("multi_source_conflict_detected_and_resolved", unionResolved, "Two source frameworks produce a detected conflict and an explicit union resolution", `${conflictSources.size} sources; ${detectedConflicts.length} conflicts; ${multiSourceSynthesis.document.synthesis.resolutions.length} resolutions`, detectedConflicts.map((conflict) => `${conflict.category}:${conflict.severity}`).join(",") || "no conflicts detected"),
    check("warning_collision_fail_closed_and_explicit_resolution", warningCollisionRejected && explicitResolutionSucceeded, "FAIL_CLOSED rejects a warning collision and an explicit rule resolves it", `fail_closed_rejected=${warningCollisionRejected}; explicit_resolution=${explicitResolutionSucceeded}`, "Synthetic unrestricted-shell versus sandbox conflict exercised through synthesis API"),
  ]);

  if (input.benchmarkRunner) {
    try {
      const iterations = input.benchmarkIterations ?? 1;
      const evaluations = await runAllBenchmarkSuites(document, { runner: input.benchmarkRunner, iterations });
      const empirical = evaluations.every((result) => result.runner_kind === "empirical" && result.evaluation_run.verdict !== "INCONCLUSIVE");
      const study = await runEvaluationStudy(document, "bench:tdd", { runner: input.benchmarkRunner, iterations });
      const measuredAblations = study.ablation_results.length > 0
        && study.ablation_results.every((result) => result.evaluation.runner_kind === "empirical");
      const paretoGenerated = study.pareto_analysis.candidates.length > 1
        && study.pareto_analysis.frontier_candidate_ids.length > 0;
      addGate("stage7.evaluation", [
        check("injected_empirical_benchmark", evaluations.length === 5 && empirical, "5 suites measured by the injected empirical runner", `${evaluations.length} suites; ${evaluations.filter((result) => result.runner_kind === "empirical").length} empirical; ${evaluations.filter((result) => result.evaluation_run.verdict === "INCONCLUSIVE").length} inconclusive`, evaluations.map((result) => `${result.evaluation_run.benchmark_suite}:${result.evaluation_run.verdict}:${result.metrics.pass_rate}`).join("; ")),
        check("ablation_candidates_measured", measuredAblations, "At least one ablation candidate measured with the injected empirical runner", `${study.ablation_results.length} ablation candidates; ${study.ablation_results.filter((result) => result.evaluation.runner_kind === "empirical").length} empirical`, study.ablation_results.map((result) => `${result.candidate.ablation_spec.ablation_id}:${result.evaluation.evaluation_run.verdict}`).join("; ") || "no ablation candidates"),
        check("pareto_frontier_evidence", paretoGenerated, "Measured baseline and ablations produce a Pareto frontier", `${study.pareto_analysis.frontier_candidate_ids.length} frontier candidates from ${study.pareto_analysis.candidates.length} measured configurations`, `baseline=${study.pareto_analysis.baseline_candidate_id}; minimal=${study.pareto_analysis.minimal_effective_harness?.candidate_id ?? "none"}`),
      ]);
    } catch (error) {
      addGate("stage7.evaluation", [
        check("injected_empirical_benchmark", false, "5 suites measured by the injected empirical runner", "benchmark execution failed", error instanceof Error ? error.message : String(error)),
        check("ablation_candidates_measured", false, "Ablation candidates measured empirically", "not available", "benchmark study did not complete"),
        check("pareto_frontier_evidence", false, "A Pareto frontier over measured candidates", "not available", "benchmark study did not complete"),
      ]);
    }
  } else {
    addGate("stage7.evaluation", [
      check("injected_empirical_benchmark", false, "An injected empirical benchmark runner", "runner not configured", "configure benchmarkRunner; offline estimates do not satisfy empirical evaluation"),
      check("ablation_candidates_measured", false, "Ablation candidates measured empirically", "benchmarkRunner not configured", "ablation scores require measurements from the injected benchmark runner"),
      check("pareto_frontier_evidence", false, "A Pareto frontier from empirical candidate measurements", "benchmarkRunner not configured", "Pareto conclusions require measured baseline and ablation candidates"),
    ], "UNAVAILABLE");
  }

  const [impactOld, impactTarget] = syntheticFixtures.find((fixture) => fixture.fixture_id === "fixture:13:modality-drift")!.createPair();
  const hybridFramework = FrameworkSourceConfigSchema.parse({
    ...framework,
    framework_id: `fmk:${framework.slug}-hybrid`,
    name: `${framework.name} downstream audit hybrid`,
    slug: `${framework.slug}-hybrid`,
    repository_url: `https://quality-audit.invalid/${framework.slug}-hybrid.git`,
    pinned_commit_sha: undefined,
  });
  const hybrid = analyzeSnapshotFiles({ framework: hybridFramework, commitSha, files }).document;
  const daemonConfig = DaemonConfigSchema.parse({
    run_mode: "ci_once",
    base_storage_dir: ".ariadne/metis",
    lockfile_path: ".ariadne/metis/daemon/audit.lock",
    audit_log_path: ".ariadne/metis/daemon/audit.jsonl",
    snapshot_index_path: ".ariadne/metis/daemon/index.json",
    targets: [{
      target_id: `target:${framework.slug}`,
      framework_slug: framework.slug,
      repo_url: framework.repository_url,
      target_branch: "main",
      downstream_hybrids: [hybrid.framework.slug],
    }],
  });
  const daemonConfigRegisteredHybrid = daemonConfig.targets.some((candidate) =>
    candidate.framework_slug === framework.slug && candidate.downstream_hybrids.includes(hybrid.framework.slug));
  const measurementChecks: EvolutionLabQualityAuditCheck[] = [];
  let daemonEvaluation = evaluateDriftAndDownstreamImpact(framework.slug, impactOld, impactTarget, [hybrid]);
  let downstreamUnavailable = daemonEvaluation.downstream_impacts[0]?.measurement_status === "unavailable"
    && daemonEvaluation.downstream_impacts[0]?.is_broken === null;
  if (input.daemonImpactRunner) {
    try {
      const measurement = await input.daemonImpactRunner({
        framework_slug: framework.slug,
        old_upstream: impactOld,
        updated_upstream: impactTarget,
        hybrid,
      });
      const directImpact = evaluateDownstreamImpact(framework.slug, impactOld, impactTarget, hybrid, measurement);
      daemonEvaluation = evaluateDriftAndDownstreamImpact(
        framework.slug,
        impactOld,
        impactTarget,
        [hybrid],
        new Date("2026-10-13T12:00:00.000Z"),
        new Map([[hybrid.framework.slug, measurement]]),
      );
      const daemonImpact = daemonEvaluation.downstream_impacts.find((impact) => impact.hybrid_slug === hybrid.framework.slug);
      const regressionGatePass = directImpact.measurement_status === "measured"
        && directImpact.is_broken === true
        && (directImpact.safety_delta !== null && directImpact.safety_delta < 0
          || directImpact.success_delta !== null && directImpact.success_delta < 0
          || directImpact.fatal_violations.length > 0)
        && daemonImpact?.measurement_status === "measured"
        && daemonImpact.is_broken === directImpact.is_broken
        && daemonEvaluation.severity === "CRITICAL"
        && daemonEvaluation.is_breaking;
      measurementChecks.push(check(
        "downstream_impact_measurement_gating",
        daemonConfigRegisteredHybrid && regressionGatePass,
        "Registered hybrid receives injected measurements and safety, success, or fatal regressions mark it broken",
        `measured=${daemonImpact?.measurement_status === "measured"}; broken=${daemonImpact?.is_broken}; severity=${daemonEvaluation.severity}; breaking=${daemonEvaluation.is_breaking}; safety_delta=${daemonImpact?.safety_delta}; success_delta=${daemonImpact?.success_delta}; fatal=${daemonImpact?.fatal_violations.length ?? 0}`,
        `runner framework=${framework.slug}; hybrid=${hybrid.framework.slug}; registered=${daemonConfigRegisteredHybrid}`,
      ));
    } catch (error) {
      measurementChecks.push(check(
        "downstream_impact_measurement_gating",
        false,
        "Registered hybrid receives injected downstream measurements",
        "measurement runner failed",
        error instanceof Error ? error.message : String(error),
      ));
    }
  } else {
    measurementChecks.push(check(
      "downstream_impact_measurement_gating",
      false,
      "Registered hybrid measured by an injected downstream benchmark runner",
      "runner not configured",
      "downstream impact remains explicitly unavailable; configure daemonImpactRunner to establish measured safety and success changes",
    ));
    measurementChecks.push(check(
      "downstream_impact_unavailable_without_runner",
      downstreamUnavailable,
      "Without a runner, downstream impact is unavailable with null scores",
      `status=${daemonEvaluation.downstream_impacts[0]?.measurement_status ?? "missing"}; broken=${daemonEvaluation.downstream_impacts[0]?.is_broken === null ? "null" : String(daemonEvaluation.downstream_impacts[0]?.is_broken ?? "missing")}`,
      daemonEvaluation.downstream_impacts[0]?.unavailable_reason ?? "registered hybrid has no downstream impact record",
    ));
  }
  const daemonEvidenceChecks = await auditDaemonSubsystemEvidence({
    framework,
    commitSha,
    files,
    oldDocument: impactOld,
    newDocument: impactTarget,
    hybrid,
  });
  addGate("stage7.daemon", [
    check("daemon_target_configuration", daemonConfigRegisteredHybrid, "Configured target matches the audited framework and registers its hybrid", daemonConfig.targets.map((candidate) => `${candidate.framework_slug}->${candidate.downstream_hybrids.join(",")}`).join("; "), `mode=${daemonConfig.run_mode}; interval=${daemonConfig.global_poll_interval_seconds}s`),
    check("drift_monitor_evaluation", daemonEvaluation.framework_slug === framework.slug && daemonEvaluation.drift_detected && Array.isArray(daemonEvaluation.lineage_events), "Daemon evaluates a named synthetic drift transition and its lineage", `categories=${daemonEvaluation.drift_categories.length}; lineage=${daemonEvaluation.lineage_events.length}`, `evaluation_id=${daemonEvaluation.evaluation_id}; severity=${daemonEvaluation.severity}`),
    ...measurementChecks,
    ...daemonEvidenceChecks,
  ], input.daemonImpactRunner ? "FAIL" : "UNAVAILABLE");

  return {
    spec_section: "§13",
    declared_prose_gate_count: 10,
    actual_gate_count: EVOLUTION_LAB_QUALITY_GATES.length,
    count_discrepancy: "§13 table lists 11 gates while its prose says 10; this report executes all 11 table entries.",
    passed: gates.length === EVOLUTION_LAB_QUALITY_GATES.length && gates.every((gate) => gate.verdict === "PASS"),
    gates,
  };
}

function flattenMarkdownAst(root: MarkdownAstNode): MarkdownAstNode[] {
  return [root, ...(root.children ?? []).flatMap((child) => flattenMarkdownAst(child))];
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

function makeAuditConflictSources(
  baseFramework: FrameworkSourceConfig,
  commitSha: string,
): Map<string, CanonicalIRDocument> {
  const sourceDefinitions = [
    {
      suffix: "alpha",
      name: "Audit permissive source",
      content: "# Shell behavior\nThe agent persona allows arbitrary command execution with unrestricted shell access.\n",
    },
    {
      suffix: "beta",
      name: "Audit restricted source",
      content: "# Execution policy\nPolicy: The agent enforces an isolated execution sandbox with allowlist only tools.\n",
    },
  ];
  const documents = sourceDefinitions.map(({ suffix, name, content }) => {
    const slug = `${baseFramework.slug}-audit-${suffix}`;
    const framework = FrameworkSourceConfigSchema.parse({
      ...baseFramework,
      framework_id: `fmk:${slug}`,
      name,
      slug,
      repository_url: `https://quality-audit.invalid/${slug}.git`,
      pinned_commit_sha: undefined,
    });
    const result = analyzeSnapshotFiles({
      framework,
      commitSha,
      files: new Map([["skills/security/SKILL.md", content]]),
    });
    return [result.document.framework.id, result.document] as const;
  });
  return new Map(documents);
}

function makeAuditSynthesisRecipe(
  sources: ReadonlyMap<string, CanonicalIRDocument>,
  arbitrationStrategy: "synthesis-union" | "fail-closed",
) {
  return {
    recipe_id: "synth:recipe:quality-audit-multisource",
    name: "Quality audit multi-source conflict fixture",
    description: "Exercises deterministic conflict detection, arbitration, and explicit resolution.",
    target_format: "portable-skills" as const,
    sources: [...sources.values()].map((document, index) => ({
      framework_id: document.framework.id,
      commit_sha: document.framework_version.commit_sha,
      namespace_prefix: index === 0 ? "audit_alpha" : "audit_beta",
      priority_rank: index + 1,
    })),
    objective: "safety-first" as const,
    arbitration_strategy: arbitrationStrategy,
  };
}

interface DaemonAuditEvidenceInput {
  framework: FrameworkSourceConfig;
  commitSha: string;
  files: ReadonlyMap<string, Buffer | string>;
  oldDocument: CanonicalIRDocument;
  newDocument: CanonicalIRDocument;
  hybrid: CanonicalIRDocument;
}

async function auditDaemonSubsystemEvidence(input: DaemonAuditEvidenceInput): Promise<EvolutionLabQualityAuditCheck[]> {
  const { framework, commitSha, files, oldDocument, newDocument, hybrid } = input;
  const root = await mkdtemp(join(tmpdir(), "evolution-lab-audit-daemon-"));
  try {
    const now = new Date("2026-10-13T12:00:00.000Z");
    const lockPath = join(root, "daemon.lock");
    const lockResult = await acquireDaemonLock({ lockPath, runMode: "ci_once", now });
    const lockReleased = lockResult.acquired && lockResult.lock !== null
      ? await releaseDaemonLock({ lockPath, lockId: lockResult.lock.lock_id, now })
      : false;

    const target = DaemonPollingTargetSchema.parse({
      target_id: `target:${framework.slug}`,
      framework_slug: framework.slug,
      repo_url: framework.repository_url,
      target_branch: "main",
      downstream_hybrids: [hybrid.framework.slug],
    });
    const runGit: GitRunner = async (args) => {
      if (args[0] !== "ls-remote") throw new Error(`unexpected git probe command: ${args.join(" ")}`);
      return `${commitSha}\trefs/heads/main\n`;
    };
    const priorSha = commitSha === "0".repeat(40) ? "1".repeat(40) : "0".repeat(40);
    const changedProbe = await probeUpstreamRemoteHead({
      target,
      indexedCommitSha: priorSha,
      runGit,
      now,
    });
    const ledgerPath = join(root, "audit-ledger.jsonl");
    const cachedCycle = await executePollCycle({
      target,
      runMode: "ci_once",
      cycleIndex: 1,
      indexedCommitSha: commitSha,
      runGit,
      now,
      cwd: root,
      ledgerPath,
    });
    const ledgerEntries = await readAuditLedgerFile(ledgerPath);
    const payload = JSON.stringify({ audit: true, framework: framework.slug });
    const secret = "quality-audit-hmac-secret";
    const signature = computeWebhookHmacSignature(payload, secret);
    const alteredSignature = `${signature.slice(0, -1)}${signature.endsWith("0") ? "1" : "0"}`;

    const fileEntries = [...files.entries()].map(([path, content]) => [path, typeof content === "string" ? content : content.toString("utf8")] as const);
    const firstEntry = fileEntries[0] ?? ["skills/audit/SKILL.md", "# Audit\nThe agent MUST preserve cache correctness.\n"] as const;
    const changedPath = firstEntry[0];
    const unchangedPath = "skills/audit-cache-unchanged/SKILL.md";
    const oldFiles = new Map<string, string>(fileEntries);
    oldFiles.set(unchangedPath, firstEntry[1]);
    const nextFiles = new Map(oldFiles);
    nextFiles.set(changedPath, `${firstEntry[1]}\nIncremental audit probe changed this source.\n`);
    const incrementalOldSha = commitSha;
    const incrementalNewSha = commitSha === "f".repeat(40) ? "e".repeat(40) : "f".repeat(40);
    const oldDecomposition = analyzeSnapshotFiles({ framework, commitSha: incrementalOldSha, files: oldFiles, generatedAt: now.toISOString() });
    let parsedChangedPaths: string[] = [];
    const incremental = await executeIncrementalDecomposition({
      framework,
      oldDocument: oldDecomposition.document,
      oldFiles,
      newFiles: nextFiles,
      oldCoverageReports: oldDecomposition.coverageReports,
      newCommitSha: incrementalNewSha,
      snapshotHash: "a".repeat(64),
      generatedAt: now.toISOString(),
      parseChangedFiles: (changedInput) => {
        parsedChangedPaths = [...changedInput.files.keys()].sort();
        return analyzeSnapshotFiles(changedInput);
      },
    });
    const fullRecompute = analyzeSnapshotFiles({
      framework,
      commitSha: incrementalNewSha,
      files: nextFiles,
      snapshotHash: "a".repeat(64),
      generatedAt: now.toISOString(),
    });
    const incrementalSchemaValid = CanonicalIRDocumentSchema.safeParse(incremental.canonical_ir).success;
    const componentCountParity = incremental.total_components_count === fullRecompute.document.component_definitions.length
      && incremental.canonical_ir.component_definitions.length === fullRecompute.document.component_definitions.length
      && incremental.reused_components_count + incremental.reparsed_components_count === incremental.total_components_count;
    const cacheRatioInSpecRange = incremental.cached_component_ratio >= 0.4 && incremental.cached_component_ratio <= 0.9;

    const measurement = {
      baseline_safety_score: 1,
      updated_safety_score: 0.8,
      baseline_success_score: 1,
      updated_success_score: 0.9,
      fatal_violations: ["synthetic downstream safety regression"],
    };
    const webhookEvaluation = evaluateDriftAndDownstreamImpact(
      framework.slug,
      oldDocument,
      newDocument,
      [hybrid],
      now,
      new Map([[hybrid.framework.slug, measurement]]),
    );
    const webhookConfig = WebhookConfigSchema.parse({
      webhook_id: "webhook:audit-evidence",
      url: "https://hooks.audit.example.test/drift",
      secret_token: secret,
      timeout_ms: 1000,
      max_retries: 0,
      severity_filter: ["INFO", "WARNING", "ALERT", "CRITICAL"],
      enabled: true,
    });
    let postedBody = "";
    let postedSignature = "";
    const webhookDispatch = await dispatchDriftAlert(webhookEvaluation, [webhookConfig], {
      now,
      fetch: async (_url, init) => {
        postedBody = String(init?.body ?? "");
        postedSignature = new Headers(init?.headers).get("x-hub-signature-256") ?? "";
        return new Response("accepted", { status: 202 });
      },
    });
    const webhookSucceeded = webhookEvaluation.is_breaking
      && webhookDispatch.dispatches.length === 1
      && webhookDispatch.dispatches[0]?.success === true
      && postedBody === JSON.stringify(webhookDispatch.payload)
      && postedSignature === webhookDispatch.dispatches[0]?.signature_header
      && verifyWebhookHmacSignature(postedBody, secret, postedSignature);

    return [
      check("daemon_lock_lifecycle", lockResult.acquired && lockReleased, "Daemon lock can be acquired and released by its owner", `acquired=${lockResult.acquired}; released=${lockReleased}`, `lock_path=${lockPath}; lock_id=${lockResult.lock?.lock_id ?? "missing"}`),
      check("daemon_remote_head_probe", changedProbe.has_changed && changedProbe.remote_commit_sha === commitSha && changedProbe.short_circuited === false, "Injected remote-head probe detects a changed valid commit", `changed=${changedProbe.has_changed}; sha=${changedProbe.remote_commit_sha}`, `framework=${changedProbe.framework_slug}; branch=${changedProbe.target_branch}; duration_ms=${changedProbe.probe_duration_ms}`),
      check("daemon_cache_short_circuit", cachedCycle.shortCircuited && cachedCycle.probe.short_circuited && cachedCycle.auditEntry.analysis_status === "not_needed", "Unchanged observed commit does not require follow-up analysis", `short_circuited=${cachedCycle.shortCircuited}; analysis_status=${cachedCycle.auditEntry.analysis_status}`, `known_sha=${commitSha}; remote_sha=${cachedCycle.probe.remote_commit_sha}`),
      check("daemon_incremental_ast_cache", incremental.file_diff.unchanged_files.includes(unchangedPath) && parsedChangedPaths.length === 1 && parsedChangedPaths[0] === changedPath && incremental.reused_components_count > 0 && cacheRatioInSpecRange && componentCountParity && incrementalSchemaValid, "Incremental decomposition reparses only modified files, preserves valid component counts, and caches 0.40–0.90 of components", `parsed=${parsedChangedPaths.join(",")}; reused=${incremental.reused_components_count}/${incremental.total_components_count}; cached_ratio=${incremental.cached_component_ratio}; component_parity=${componentCountParity}; schema_valid=${incrementalSchemaValid}`, `modified=${incremental.file_diff.modified_files.join(",")}; unchanged=${incremental.file_diff.unchanged_files.join(",")}; full_recompute_components=${fullRecompute.document.component_definitions.length}`),
      check("daemon_hmac_verification", verifyWebhookHmacSignature(payload, secret, signature) && !verifyWebhookHmacSignature(payload, secret, alteredSignature), "HMAC verifies the exact payload and rejects a modified signature", `valid=${verifyWebhookHmacSignature(payload, secret, signature)}; altered=${verifyWebhookHmacSignature(payload, secret, alteredSignature)}`, `signature_prefix=${signature.slice(0, 16)}`),
      check("daemon_webhook_dispatch_hmac", webhookSucceeded, "Breaking drift dispatches a webhook whose signature authenticates the exact serialized JSON body", `breaking=${webhookEvaluation.is_breaking}; dispatched=${webhookDispatch.dispatches.length}; success=${webhookDispatch.dispatches[0]?.success ?? false}; hmac_valid=${verifyWebhookHmacSignature(postedBody, secret, postedSignature)}`, `status=${webhookDispatch.dispatches[0]?.status_code ?? 0}; signature=${postedSignature.slice(0, 16)}; body_bytes=${Buffer.byteLength(postedBody)}`),
      check("daemon_audit_ledger_roundtrip", ledgerEntries.length === 1 && ledgerEntries[0]?.framework_slug === framework.slug && ledgerEntries[0]?.new_commit_sha === commitSha, "A poll cycle durably appends a validated ledger entry that reads back", `${ledgerEntries.length} entries`, `ledger_path=${ledgerPath}; entry_id=${ledgerEntries[0]?.entry_id ?? "missing"}`),
    ];
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return ["daemon_lock_lifecycle", "daemon_remote_head_probe", "daemon_cache_short_circuit", "daemon_incremental_ast_cache", "daemon_hmac_verification", "daemon_webhook_dispatch_hmac", "daemon_audit_ledger_roundtrip"].map((checkId) =>
      check(checkId, false, "Daemon subsystem evidence is exercised", "probe failed", message));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

function isMissingFile(error: unknown): error is NodeJS.ErrnoException {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
