#!/usr/bin/env node
/**
 * @file run-product-lifecycle.mjs
 * End-to-end Incremental Lifecycle Engine for Product Epistemic Graph Extraction.
 * Coordinates Phase 1 deterministic context extraction, Phase 2 graph synthesis,
 * evolutionary decision supersession (ADR-0016), stale evidence invalidation (ADR-0014),
 * and extraction state manifest tracking (.ariadne/extract-manifest.json).
 */

import { writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname, join, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";

import { buildContextBundle } from "./extract-product-context.mjs";
import { synthesizeProductGraph } from "./synthesize-product-graph.mjs";
import { assertDistFresh } from "../bin/lib/build-freshness.mjs";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

let buildViz;
try {
  ({ buildViz } = await import("../src/cli/commands/viz.js"));
} catch {
  assertDistFresh({ repoRoot, label: "product lifecycle runner" });
  ({ buildViz } = await import("../dist/cli/commands/viz.js"));
}

/**
 * Parses CLI command line arguments for the lifecycle runner.
 * @param {string[]} args
 * @returns {{workspace: string, fullRebuild: boolean, manifest?: string, storageRoot?: string, output?: string, since?: string, until: string, limit: number}}
 */
export function parseLifecycleArgs(args = process.argv.slice(2)) {
  const options = {
    workspace: process.cwd(),
    fullRebuild: false,
    manifest: undefined,
    storageRoot: undefined,
    output: undefined,
    since: undefined,
    until: "HEAD",
    limit: 100,
    viz: false,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if ((arg === "--workspace" || arg === "-w") && args[i + 1]) {
      options.workspace = resolve(args[++i]);
    } else if (arg.startsWith("--workspace=")) {
      options.workspace = resolve(arg.slice("--workspace=".length));
    } else if (arg === "--full-rebuild" || arg === "--full-rebuild=true") {
      options.fullRebuild = true;
    } else if (arg === "--viz" || arg === "--viz=true") {
      options.viz = true;
    } else if (arg === "--manifest" && args[i + 1]) {
      options.manifest = args[++i];
    } else if (arg.startsWith("--manifest=")) {
      options.manifest = arg.slice("--manifest=".length);
    } else if (arg === "--storage-root" && args[i + 1]) {
      options.storageRoot = args[++i];
    } else if (arg.startsWith("--storage-root=")) {
      options.storageRoot = arg.slice("--storage-root=".length);
    } else if (arg === "--output" && args[i + 1]) {
      options.output = args[++i];
    } else if (arg.startsWith("--output=")) {
      options.output = arg.slice("--output=".length);
    } else if (arg === "--since" && args[i + 1]) {
      options.since = args[++i];
    } else if (arg.startsWith("--since=")) {
      options.since = arg.slice("--since=".length);
    } else if (arg === "--until" && args[i + 1]) {
      options.until = args[++i];
    } else if (arg.startsWith("--until=")) {
      options.until = arg.slice("--until=".length);
    } else if (arg === "--limit" && args[i + 1]) {
      options.limit = parseInt(args[++i], 10);
    } else if (arg.startsWith("--limit=")) {
      options.limit = parseInt(arg.slice("--limit=".length), 10);
    } else if (arg === "--help" || arg === "-h") {
      console.log(`Usage: node scripts/run-product-lifecycle.mjs [options]

Options:
  --workspace, -w <dir>     Workspace directory root (default: current directory)
  --full-rebuild            Force a full graph extraction rebuild ignoring previous manifest
  --manifest <path>         Path to extract manifest (default: <workspace>/.ariadne/extract-manifest.json)
  --storage-root <dir>      Ariadne storage root (default: <workspace>/.ariadne)
  --output <path>           Destination path for bundle (default: <workspace>/.ariadne/extract/context-bundle.json)
  --since <rev>             Explicit base revision
  --until <rev>             Target head revision (default: HEAD)
  --limit <num>             Maximum commits to scan (default: 100)
  --viz                     Generate HTML visualization (.ariadne/viz/index.html)
  --help, -h                Show this help message
`);
      process.exit(0);
    }
  }

  options.workspace = resolve(options.workspace);
  return options;
}

/**
 * Runs the complete product epistemic graph extraction lifecycle.
 * Deterministically coordinates:
 * 1. Fast-forward vs. diverged history check
 * 2. Incremental or full context extraction
 * 3. Epistemic graph synthesis with causal decisions, CLMs, and EVDs
 * 4. Evolutionary supersession of superseded decisions (ADR-0016)
 * 5. Stale evidence invalidation (ADR-0014)
 * 6. Extraction state manifest update (.ariadne/extract-manifest.json)
 *
 * @param {object} [options={}]
 * @returns {Promise<{
 *   workspace: string,
 *   bundle: object,
 *   synthesisResult: object,
 *   graph: object,
 *   nodes: Array<object>,
 *   edges: Array<object>,
 *   manifest: object
 * }>}
 */
export async function runProductLifecycle(options = {}) {
  const workspace = resolve(options.workspace || process.cwd());
  const fullRebuild = Boolean(options.fullRebuild);
  const manifestPath = options.manifest
    ? (isAbsolute(options.manifest) ? options.manifest : resolve(workspace, options.manifest))
    : join(workspace, ".ariadne", "extract-manifest.json");
  const storageRoot = options.storageRoot
    ? (isAbsolute(options.storageRoot) ? options.storageRoot : resolve(workspace, options.storageRoot))
    : join(workspace, ".ariadne");
  const outputPath = options.output
    ? (isAbsolute(options.output) ? options.output : resolve(workspace, options.output))
    : join(workspace, ".ariadne", "extract", "context-bundle.json");

  // Step 1: Context Extraction
  const bundle = buildContextBundle(workspace, {
    manifest: manifestPath,
    fullRebuild,
    output: outputPath,
    limit: options.limit || 100,
    since: options.since || null,
    until: options.until || "HEAD",
  });

  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, JSON.stringify(bundle, null, 2), "utf8");

  // Step 2: Synthesis, Decision Supersession, Stale Evidence, and Manifest Update
  const synthesisResult = await synthesizeProductGraph(bundle, storageRoot, {
    workspace,
    manifestPath,
  });

  // Step 3: Optional HTML Visualization (.ariadne/viz/index.html)
  let vizPath;
  if (options.viz && buildViz) {
    const events = await synthesisResult.graph.readEvents();
    const vizOutput = buildViz(events, {
      cardsPrefix: "../cards",
      graphPath: "../GRAPH.jsonl",
    });
    const vizDir = join(storageRoot, "viz");
    mkdirSync(vizDir, { recursive: true });
    vizPath = join(vizDir, "index.html");
    writeFileSync(vizPath, vizOutput.html, "utf8");
  }

  return {
    workspace,
    bundle,
    synthesisResult,
    graph: synthesisResult.graph,
    nodes: synthesisResult.nodes,
    edges: synthesisResult.edges,
    manifest: synthesisResult.manifest,
    vizPath,
  };
}

// CLI Execution Entrypoint
const isMain = process.argv[1] && (
  resolve(process.argv[1]) === fileURLToPath(import.meta.url) ||
  process.argv[1].endsWith("run-product-lifecycle.mjs")
);

if (isMain) {
  try {
    const options = parseLifecycleArgs();
    const result = await runProductLifecycle(options);
    console.log(`[OK] Product epistemic graph lifecycle run completed successfully.`);
    console.log(`     Last Revision: ${result.manifest?.last_extracted_revision}`);
    console.log(`     Revision Chain Length: ${result.manifest?.revision_chain?.length}`);
    console.log(`     Synthesized Nodes: ${result.nodes.length}`);
    console.log(`     Synthesized Edges: ${result.edges.length}`);
    if (result.vizPath) {
      console.log(`     Visualization: ${result.vizPath}`);
    }
    process.exit(0);
  } catch (err) {
    if (err.code === "DIVERGED_HISTORY" || err.exitCode === 2) {
      console.error(`[ERROR] DIVERGED_HISTORY: ${err.message}`);
      process.exit(2);
    }
    console.error(`[ERROR] Lifecycle run failed: ${err.message}`);
    process.exit(1);
  }
}
