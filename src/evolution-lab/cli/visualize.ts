import { mkdir, readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { ZodError } from "zod";
import { redactSecrets } from "../../core/exec.js";
import {
  ANALYZER_VERSION,
  BASIS_VERSION,
  CanonicalIRDocumentSchema,
  METAMODEL_VERSION,
  type CanonicalIRDocument,
  type ComponentDefinition,
} from "../metamodel/schema.js";
import {
  classifyCommitDrift,
  computeSemanticDiff,
  detectEntityLineageEvents,
  generateAllComparisonMatrices,
  type EntityLineageGraph,
  type EntityLineageType,
  type SemanticDiffResult,
} from "../comparison/index.js";
import {
  buildUnifiedVisualizationPayload,
  exportVisualization,
  renderTerminalTUI,
  type TextualDiffSource,
} from "../visualization/index.js";

export interface VisualizeCommandOptions {
  cwd?: string;
}

export interface VisualizeCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

type VisualizeMode = "html" | "tui" | "svg" | "json";

interface VisualizeArguments {
  ir: string;
  matrixWith?: string;
  mode: VisualizeMode;
  out: string;
  json: boolean;
}

interface VisualizeEnvelope {
  status: "success" | "error";
  command: "visualize";
  metamodel_version: typeof METAMODEL_VERSION;
  basis_version: string;
  analyzer_version: string;
  execution_time_ms: number;
  data: unknown;
  diagnostics: Array<{ code: string; message: string }>;
}

class VisualizeCommandError extends Error {
  constructor(message: string, readonly exitCode: 1 | 2 | 3 = 3) { super(message); }
}

/** Creates an offline report or terminal/vector export without exiting its host process. */
export async function runVisualizeCommand(
  argv: readonly string[],
  options: VisualizeCommandOptions = {},
): Promise<VisualizeCommandResult> {
  const startedAt = Date.now();
  let basisVersion: string = BASIS_VERSION;
  let analyzerVersion: string = ANALYZER_VERSION;
  try {
    const args = parseArguments(argv);
    const cwd = options.cwd ?? process.cwd();
    const inputPath = resolveInputPath(cwd, args.ir);
    const base = await readCanonicalIR(inputPath, "--ir");
    const target = args.matrixWith
      ? await readCanonicalIR(resolveInputPath(cwd, args.matrixWith), "--matrix-with")
      : base;
    basisVersion = target.basis_version;
    analyzerVersion = target.analyzer_version;

    const matrices = generateAllComparisonMatrices(base, target);
    const sameDocument = stableJson(base) === stableJson(target);
    const transitions = sameDocument ? [] : [classifyCommitDrift(base, target)];
    const semantic = collectChangedComponentDiffs(base, target);
    const lineage = sameDocument ? buildStaticLineageGraph(target) : detectEntityLineageEvents(base, target).graph;
    const payload = buildUnifiedVisualizationPayload({
      docA: base,
      docB: target,
      matrices,
      transitions,
      semanticDiff: semantic.diffs,
      lineageGraph: lineage,
      textualSource: semantic.textualSource,
    });

    const outputDirectory = resolveInputPath(cwd, args.out);
    await mkdir(outputDirectory, { recursive: true });
    const files = await writeModeArtifacts(outputDirectory, args.mode, payload);
    if (args.mode === "tui") {
      const terminalOutput = ["metamodel_graph", "matrix_visualizer", "drift_timeline", "lineage_diff"]
        .map((viewType) => renderTerminalTUI(payload, viewType as "metamodel_graph" | "matrix_visualizer" | "drift_timeline" | "lineage_diff"))
        .join("\n\n");
      if (!args.json) return { exitCode: 0, stdout: `${terminalOutput}\n`, stderr: "" };
      return envelopeResult(0, {
        status: "success",
        command: "visualize",
        metamodel_version: METAMODEL_VERSION,
        basis_version: basisVersion,
        analyzer_version: analyzerVersion,
        execution_time_ms: Math.max(0, Date.now() - startedAt),
        data: { mode: args.mode, files, views: 4, matrix_permutations: 6, terminal_output: terminalOutput },
        diagnostics: [],
      });
    }
    return envelopeResult(0, {
      status: "success",
      command: "visualize",
      metamodel_version: METAMODEL_VERSION,
      basis_version: basisVersion,
      analyzer_version: analyzerVersion,
      execution_time_ms: Math.max(0, Date.now() - startedAt),
      data: { mode: args.mode, files, views: 4, matrix_permutations: 6 },
      diagnostics: [],
    });
  } catch (error) {
    const exitCode: 1 | 2 | 3 = error instanceof VisualizeCommandError ? error.exitCode
      : error instanceof ZodError || error instanceof SyntaxError ? 1
        : isMissingFile(error) ? 2 : 3;
    const code = exitCode === 1 ? "VALIDATION_FAILURE"
      : error instanceof VisualizeCommandError && exitCode === 2 ? "INVALID_ARGUMENTS"
        : exitCode === 2 ? "IR_NOT_FOUND" : "EXPORT_FAILURE";
    const message = error instanceof ZodError
      ? error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")
      : error instanceof SyntaxError ? "Canonical IR input is not valid JSON"
        : error instanceof Error ? error.message : String(error);
    return envelopeResult(exitCode, {
      status: "error",
      command: "visualize",
      metamodel_version: METAMODEL_VERSION,
      basis_version: basisVersion,
      analyzer_version: analyzerVersion,
      execution_time_ms: Math.max(0, Date.now() - startedAt),
      data: null,
      diagnostics: [{ code, message: redactSecrets(message) }],
    });
  }
}

function parseArguments(argv: readonly string[]): VisualizeArguments {
  let ir: string | undefined;
  let matrixWith: string | undefined;
  let mode: VisualizeMode = "html";
  let modeSet = false;
  let out: string | undefined;
  let json = false;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]!;
    if (argument === "--json") {
      json = true;
      continue;
    }
    if (["--ir", "--matrix-with", "--mode", "--out"].includes(argument)) {
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) throw new VisualizeCommandError(`${argument} requires a value`, 2);
      index += 1;
      if (argument === "--ir") {
        if (ir !== undefined) throw new VisualizeCommandError("--ir may only be supplied once", 2);
        ir = value;
      } else if (argument === "--matrix-with") {
        if (matrixWith !== undefined) throw new VisualizeCommandError("--matrix-with may only be supplied once", 2);
        matrixWith = value;
      } else if (argument === "--mode") {
        if (modeSet) throw new VisualizeCommandError("--mode may only be supplied once", 2);
        if (!["html", "tui", "svg", "json"].includes(value)) throw new VisualizeCommandError(`Unsupported visualization mode '${value}'`, 2);
        mode = value as VisualizeMode;
        modeSet = true;
      } else {
        if (out !== undefined) throw new VisualizeCommandError("--out may only be supplied once", 2);
        out = value;
      }
      continue;
    }
    throw new VisualizeCommandError(`Unknown visualize argument '${argument}'`, 2);
  }
  if (!ir) throw new VisualizeCommandError("visualize requires --ir <canonical-ir.json>", 2);
  if (!out) throw new VisualizeCommandError("visualize requires --out <directory>", 2);
  return { ir, matrixWith, mode, out, json };
}

function resolveInputPath(cwd: string, path: string): string {
  return isAbsolute(path) ? path : resolve(cwd, path);
}

async function readCanonicalIR(path: string, argument: string): Promise<CanonicalIRDocument> {
  let content: string;
  try {
    content = await readFile(path, "utf8");
  } catch (error) {
    if (isMissingFile(error)) throw new VisualizeCommandError(`${argument} Canonical IR file does not exist: ${path}`, 2);
    throw error;
  }
  try {
    return CanonicalIRDocumentSchema.parse(JSON.parse(content) as unknown);
  } catch (error) {
    if (error instanceof SyntaxError) throw new VisualizeCommandError(`${argument} file is not valid JSON`, 1);
    throw error;
  }
}

function collectChangedComponentDiffs(base: CanonicalIRDocument, target: CanonicalIRDocument): {
  diffs: SemanticDiffResult[];
  textualSource: TextualDiffSource;
} {
  const sourceById = new Map(base.component_definitions.map((component) => [component.id, component]));
  const targetById = new Map(target.component_definitions.map((component) => [component.id, component]));
  const ids = [...new Set([...sourceById.keys(), ...targetById.keys()])].sort();
  const changedSource: ComponentDefinition[] = [];
  const changedTarget: ComponentDefinition[] = [];
  const diffs: SemanticDiffResult[] = [];
  for (const id of ids) {
    const before = sourceById.get(id);
    const after = targetById.get(id);
    if (stableJson(componentMeaning(before)) === stableJson(componentMeaning(after))) continue;
    if (before) changedSource.push(before);
    if (after) changedTarget.push(after);
    diffs.push(computeSemanticDiff(before?.normative_statement ?? "", after?.normative_statement ?? "", id));
  }
  const toText = (components: ComponentDefinition[]) => components.map((component) => [
    `${component.name} (${component.dimension})`,
    component.description,
    component.normative_statement,
  ].join("\n")).join("\n\n");
  return { diffs, textualSource: { left: toText(changedSource), right: toText(changedTarget) } };
}

function componentMeaning(component: ComponentDefinition | undefined): unknown {
  if (!component) return undefined;
  return {
    id: component.id,
    dimension: component.dimension,
    name: component.name,
    description: component.description,
    normative_statement: component.normative_statement,
    attributes: component.attributes,
  };
}

function buildStaticLineageGraph(document: CanonicalIRDocument): EntityLineageGraph {
  const eventCounts = Object.fromEntries([
    "created", "modified", "removed", "renamed", "moved", "split", "merged", "specialized", "deprecated", "reintroduced",
  ].map((event) => [event, 0])) as Record<EntityLineageType, number>;
  const nodes = [
    ...document.skills.map((skill) => ({ id: `snapshot:${skill.id}`, entity_id: skill.id, commit_sha: document.framework_version.commit_sha, kind: "Skill", name: skill.name })),
    ...document.component_definitions.map((component) => ({ id: `snapshot:${component.id}`, entity_id: component.id, commit_sha: document.framework_version.commit_sha, kind: component.dimension, name: component.name })),
    ...document.artifact_definitions.map((artifact) => ({ id: `snapshot:${artifact.id}`, entity_id: artifact.id, commit_sha: document.framework_version.commit_sha, kind: "ArtifactDefinition", name: artifact.name })),
    ...document.workflow_definitions.map((workflow) => ({ id: `snapshot:${workflow.id}`, entity_id: workflow.id, commit_sha: document.framework_version.commit_sha, kind: "WorkflowDefinition", name: workflow.name })),
  ];
  const ids = nodes.map((node) => node.entity_id);
  return { nodes, edges: [], root_entities: ids, leaf_entities: ids, event_counts: eventCounts };
}

async function writeModeArtifacts(outputDirectory: string, mode: VisualizeMode, payload: ReturnType<typeof buildUnifiedVisualizationPayload>): Promise<string[]> {
  if (mode === "html") {
    const path = join(outputDirectory, "report.html");
    const exported = exportVisualization(payload, "metamodel_graph", "html");
    await writeFile(path, exported.content, "utf8");
    return [path];
  }
  if (mode === "tui") {
    const path = join(outputDirectory, "report.txt");
    const content = ["metamodel_graph", "matrix_visualizer", "drift_timeline", "lineage_diff"]
      .map((viewType) => renderTerminalTUI(payload, viewType as "metamodel_graph" | "matrix_visualizer" | "drift_timeline" | "lineage_diff"))
      .join("\n\n");
    await writeFile(path, `${content}\n`, "utf8");
    return [path];
  }
  if (mode === "json") {
    const path = join(outputDirectory, "visualization.json");
    const exported = exportVisualization(payload, "metamodel_graph", "json");
    await writeFile(path, `${exported.content}\n`, "utf8");
    return [path];
  }
  const exports = [
    ["metamodel-graph.svg", "metamodel_graph"],
    ["comparison-matrix.svg", "matrix_visualizer"],
    ["drift-timeline.svg", "drift_timeline"],
    ["lineage-diff.svg", "lineage_diff"],
  ] as const;
  const paths: string[] = [];
  for (const [filename, viewType] of exports) {
    const path = join(outputDirectory, filename);
    const exported = exportVisualization(payload, viewType, "svg");
    await writeFile(path, exported.content, "utf8");
    paths.push(path);
  }
  return paths;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${stableJson(child)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function envelopeResult(exitCode: number, envelope: VisualizeEnvelope): VisualizeCommandResult {
  return { exitCode, stdout: `${JSON.stringify(envelope)}\n`, stderr: "" };
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
