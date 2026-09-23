#!/usr/bin/env node
/**
 * @file Prototype Collector: extract-product-context.mjs
 * Deterministic Phase 1 collector for Product Epistemic Graph Extraction.
 * Reads Git history and codebase state, emitting a validated ProductContextBundle JSON.
 * Zero external LLM calls. Fully compliant with ADR-0018 (Epistemic Focus Boundary).
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, join } from "node:path";

function parseArgs() {
  const args = process.argv.slice(2);
  const options = {
    workspace: process.cwd(),
    since: null,
    until: "HEAD",
    output: ".ariadne/extract/context-bundle.json",
    limit: 100
  };

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--workspace" && args[i+1]) options.workspace = resolve(args[++i]);
    else if (args[i] === "--since" && args[i+1]) options.since = args[++i];
    else if (args[i] === "--until" && args[i+1]) options.until = args[++i];
    else if (args[i] === "--output" && args[i+1]) options.output = args[++i];
    else if (args[i] === "--limit" && args[i+1]) options.limit = parseInt(args[++i], 10);
  }
  return options;
}

function runGit(args, cwd) {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }).trim();
  } catch (err) {
    throw new Error(`Git execution failed: git ${args.join(" ")} -> ${err.message}`);
  }
}

export function extractCommitChain(workspace, since, until, limit) {
  const range = since ? `${since}..${until}` : until;
  const format = "%H%x1f%h%x1f%P%x1f%an%x1f%ae%x1f%aI%x1f%s%x1f%b%x1e";
  
  const gitArgs = [
    "log",
    `-n`, String(limit),
    `--format=${format}`,
    range,
    "--",
    ".",
    ":(exclude)node_modules/*",
    ":(exclude)dist/*",
    ":(exclude)*-lock.*"
  ];
  if (since) {
    gitArgs.splice(1, 0, "--reverse", "--topo-order");
  }
  
  const rawLog = runGit(gitArgs, workspace);

  if (!rawLog) return { totalScanned: 0, commits: [] };

  const rawEntries = rawLog.split("\x1e").filter(entry => entry.trim().length > 0);
  const commits = rawEntries.map(entry => {
    const fields = entry.split("\x1f");
    const sha = fields[0]?.trim();
    const shortSha = fields[1]?.trim();
    const parents = fields[2] ? fields[2].trim().split(" ") : [];
    const author = fields[3]?.trim();
    const email = fields[4]?.trim();
    const date = fields[5]?.trim();
    const subject = fields[6]?.trim() || "";
    const body = fields[7]?.trim() || "";

    // Conventional commit heuristic classification
    let tier = "SUPPORTING";
    let type = "other";
    const convMatch = subject.match(/^([a-z]+)(\([a-z0-9_-]+\))?(!)?:\s*(.+)$/i);
    if (convMatch) {
      type = convMatch[1].toLowerCase();
      const isBreaking = Boolean(convMatch[3]) || body.includes("BREAKING CHANGE");
      if (isBreaking || subject.includes("ADR") || body.includes("ADR-")) {
        tier = "CRITICAL";
      } else if (["feat", "refactor", "perf"].includes(type)) {
        tier = "SIGNIFICANT";
      } else if (["style", "chore", "ci"].includes(type)) {
        tier = "NOISE";
      }
    }

    return {
      sha,
      shortSha,
      parents,
      author: `${author} <${email}>`,
      date,
      subject,
      body,
      tier,
      type
    };
  });

  return {
    totalScanned: commits.length,
    commits: commits.filter(c => c.tier !== "NOISE")
  };
}

export function extractProjectState(workspace) {
  const graphifyPath = join(workspace, "graphify-out", "graph.json");
  let hasGraphify = false;
  const communities = [];
  const godNodes = [];

  if (existsSync(graphifyPath)) {
    try {
      const rawGraph = JSON.parse(readFileSync(graphifyPath, "utf8"));
      hasGraphify = true;
      const commMap = new Map();
      const degreeMap = new Map();

      for (const node of rawGraph.nodes || []) {
        if (node.community_name) {
          const count = commMap.get(node.community_name) || 0;
          commMap.set(node.community_name, count + 1);
        }
        degreeMap.set(node.id, { label: node.label || node.id, file: node.source_file, degree: 0 });
      }

      for (const link of rawGraph.links || []) {
        if (degreeMap.has(link.source)) degreeMap.get(link.source).degree++;
        if (degreeMap.has(link.target)) degreeMap.get(link.target).degree++;
      }

      for (const [name, memberCount] of commMap.entries()) {
        communities.push({ name, memberCount });
      }

      const sortedNodes = Array.from(degreeMap.values())
        .filter(n => !n.label.startsWith("Error") && !n.label.endsWith("()"))
        .sort((a, b) => b.degree - a.degree)
        .slice(0, 10);

      godNodes.push(...sortedNodes);
    } catch {
      // Fallback
    }
  }

  // Scan manifests
  const pkgJsonPath = join(workspace, "package.json");
  let packageInfo = null;
  if (existsSync(pkgJsonPath)) {
    try {
      const pkg = JSON.parse(readFileSync(pkgJsonPath, "utf8"));
      packageInfo = { name: pkg.name, version: pkg.version, scripts: Object.keys(pkg.scripts || {}) };
    } catch {}
  }

  return {
    hasGraphify,
    packageInfo,
    communities,
    godNodes,
    extractedAt: new Date().toISOString()
  };
}

export function buildContextBundle(workspace, options) {
  const currentHead = runGit(["rev-parse", "HEAD"], workspace);
  const commitChain = extractCommitChain(workspace, options.since, options.until, options.limit);
  const projectState = extractProjectState(workspace);

  return {
    schemaVersion: "ariadne-product-context-v1",
    workspaceRoot: workspace,
    currentHead,
    commitChain,
    projectState
  };
}

// CLI entrypoint
if (process.argv[1] && process.argv[1].endsWith("extract-product-context.mjs")) {
  const options = parseArgs();
  const bundle = buildContextBundle(options.workspace, options);
  const outPath = resolve(options.workspace, options.output);
  mkdirSync(resolve(outPath, ".."), { recursive: true });
  writeFileSync(outPath, JSON.stringify(bundle, null, 2), "utf8");
  console.log(`[OK] ProductContextBundle generated at: ${outPath}`);
  console.log(`     Retained Commits: ${bundle.commitChain.commits.length} / ${bundle.commitChain.totalScanned}`);
  console.log(`     Graphify detected: ${bundle.projectState.hasGraphify}`);
}
