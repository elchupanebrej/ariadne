#!/usr/bin/env node
/**
 * @file extract-product-context.mjs
 * Deterministic Phase 1 Collector for Product Epistemic Graph Extraction.
 * Zero external LLM or network dependencies. Fully compliant with ADR-0018.
 * Inspects Git history and codebase state, emitting a validated ProductContextBundle JSON.
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { resolve, join, dirname, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Reads the extraction manifest from disk if it exists.
 * @param {string} workspace
 * @param {string|null} [manifestPath=null]
 * @returns {{last_extracted_revision: string, branch: string, extracted_at: string, revision_chain: string[]}|null}
 */
export function readExtractManifest(workspace, manifestPath = null) {
  const targetPath = manifestPath
    ? (isAbsolute(manifestPath) ? manifestPath : resolve(workspace, manifestPath))
    : join(workspace, ".ariadne", "extract-manifest.json");

  if (!existsSync(targetPath)) return null;
  try {
    const raw = readFileSync(targetPath, "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Writes or updates the extraction manifest on disk.
 * @param {string} workspace
 * @param {object} manifestData
 * @param {string|null} [manifestPath=null]
 * @returns {string} Written path
 */
export function writeExtractManifest(workspace, manifestData, manifestPath = null) {
  const targetPath = manifestPath
    ? (isAbsolute(manifestPath) ? manifestPath : resolve(workspace, manifestPath))
    : join(workspace, ".ariadne", "extract-manifest.json");

  mkdirSync(dirname(targetPath), { recursive: true });
  writeFileSync(targetPath, JSON.stringify(manifestData, null, 2), "utf8");
  return targetPath;
}

/**
 * Parses CLI command line arguments.
 * @param {string[]} args
 * @returns {{workspace: string, since: string|null, until: string, output: string, limit: number, manifest: string|null, fullRebuild: boolean}}
 */
export function parseArgs(args = process.argv.slice(2)) {
  const options = {
    workspace: process.cwd(),
    since: null,
    until: "HEAD",
    output: ".ariadne/extract/context-bundle.json",
    limit: 100,
    manifest: null,
    fullRebuild: false
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--workspace" && args[i + 1]) {
      options.workspace = resolve(args[++i]);
    } else if (arg.startsWith("--workspace=")) {
      options.workspace = resolve(arg.slice("--workspace=".length));
    } else if (arg === "--since" && args[i + 1]) {
      options.since = args[++i];
    } else if (arg.startsWith("--since=")) {
      options.since = arg.slice("--since=".length);
    } else if (arg === "--until" && args[i + 1]) {
      options.until = args[++i];
    } else if (arg.startsWith("--until=")) {
      options.until = arg.slice("--until=".length);
    } else if (arg === "--output" && args[i + 1]) {
      options.output = args[++i];
    } else if (arg.startsWith("--output=")) {
      options.output = arg.slice("--output=".length);
    } else if (arg === "--limit" && args[i + 1]) {
      options.limit = parseInt(args[++i], 10);
    } else if (arg.startsWith("--limit=")) {
      options.limit = parseInt(arg.slice("--limit=".length), 10);
    } else if (arg === "--manifest" && args[i + 1]) {
      options.manifest = args[++i];
    } else if (arg.startsWith("--manifest=")) {
      options.manifest = arg.slice("--manifest=".length);
    } else if (arg === "--full-rebuild" || arg === "--full-rebuild=true") {
      options.fullRebuild = true;
    }
  }

  options.workspace = resolve(options.workspace);
  return options;
}

/**
 * Runs a git command in the target workspace safely.
 */
export function runGit(args, cwd) {
  try {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
      stdio: ["pipe", "pipe", "pipe"]
    }).trim();
  } catch (err) {
    const msg = err.stderr ? err.stderr.toString().trim() : err.message;
    const error = new Error(`Git execution failed: git ${args.join(" ")} -> ${msg}`);
    error.status = err.status;
    throw error;
  }
}

/**
 * Determines repository default branch name.
 */
export function getDefaultBranch(workspace) {
  try {
    const ref = execFileSync("git", ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"], {
      cwd: workspace,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "ignore"]
    }).trim();
    if (ref) return ref.replace(/^origin\//, "");
  } catch {}
  try {
    const branch = execFileSync("git", ["branch", "--show-current"], {
      cwd: workspace,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "ignore"]
    }).trim();
    if (branch) return branch;
  } catch {}
  return "main";
}

/**
 * Verifies Git ancestry using `git merge-base --is-ancestor`.
 * Returns true if `since` is an ancestor of `until`, false otherwise.
 */
export function checkAncestry(workspace, since, until = "HEAD") {
  try {
    execFileSync("git", ["merge-base", "--is-ancestor", since, until], {
      cwd: workspace,
      stdio: ["pipe", "pipe", "pipe"]
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Classifies a commit into 4 semantic relevance tiers:
 * CRITICAL, SIGNIFICANT, SUPPORTING, NOISE.
 *
 * Scoring model:
 * - CRITICAL: score >= 50, OR touches architectural documentation (docs/adr/**, CONTEXT.md, ARCHITECTURE.md, spec.md),
 *             OR BREAKING CHANGE / conventional break marker !, OR explicitly referencing ADRs in subject/body.
 * - SIGNIFICANT: score 25..49, OR conventional types feat, refactor, perf,
 *                OR core domain paths (src/core/, src/graph/, src/domain/).
 * - SUPPORTING: score 10..24, OR fix, minor docs, test suite updates.
 * - NOISE: routine chore, style, linter fixes, lockfile bumps, formatting (score < 10).
 */
export function classifyCommit(commit, files = []) {
  const subject = commit.subject || "";
  const body = commit.body || "";
  const fullText = subject + "\n" + body;

  const convMatch = subject.match(/^([a-zA-Z0-9_-]+)(?:\(([a-zA-Z0-9_.-]+)\))?(!)?:\s*(.+)$/);
  const type = convMatch ? convMatch[1].toLowerCase() : (commit.type || "other");
  const scope = convMatch ? (convMatch[2] || "").toLowerCase() : "";
  const hasExclamation = Boolean(convMatch && convMatch[3]);
  const isBreaking = hasExclamation || /\bBREAKING[ -]CHANGE\b/i.test(fullText);

  // Map files to architectural zones
  const changedFiles = files.map((f) => {
    const p = typeof f === "string" ? f : f.path;
    const s = (typeof f === "object" && f.status) ? f.status : "M";
    let zone = "OTHER";
    if (/(?:^|\/)(docs\/adr\/|doc\/adr\/|CONTEXT\.md|ARCHITECTURE\.md|.*spec\.md)/i.test(p)) {
      zone = "ARCH_DOCS";
    } else if (/(?:migrations\/|schema\.prisma|schema\.sql|\.proto|\.graphql)/i.test(p)) {
      zone = "DATA_SCHEMA";
    } else if (/(?:^|\/)src\/(?:core|graph|domain)\//i.test(p) || /(?:^|\/)lib\/(?:core|domain)\//i.test(p)) {
      zone = "DOMAIN_CORE";
    } else if (/(?:tests?\/|__tests__\/|\.test\.|\.spec\.)/i.test(p)) {
      zone = "TESTS";
    }
    return { path: p, status: s, zone };
  });

  const touchesArchDocs = changedFiles.some((f) => f.zone === "ARCH_DOCS") ||
    /(?:docs\/adr\/|CONTEXT\.md|ARCHITECTURE\.md|spec\.md)/i.test(fullText) ||
    scope === "adr" || (scope === "docs" && /adr/i.test(subject));

  const touchesDomainCore = changedFiles.some((f) => f.zone === "DOMAIN_CORE") ||
    /(?:src\/core\/|src\/graph\/|src\/domain\/)/i.test(fullText) ||
    ["core", "graph", "domain"].includes(scope);

  const touchesTests = changedFiles.some((f) => f.zone === "TESTS") ||
    /(?:tests\/|\.test\.|\.spec\.)/i.test(fullText) ||
    ["test", "tests"].includes(scope) || type === "test";

  const explicitlyReferencesAdr = /\bADR(?:-\d+)?\b/i.test(fullText);

  // Calculate score
  let score = 0;
  const typeScores = {
    feat: 20,
    refactor: 20,
    perf: 20,
    revert: 30,
    fix: 15,
    test: 15,
    docs: 10,
    chore: 0,
    style: 0,
    ci: 0,
    build: 0,
    other: 5
  };
  score += typeScores[type] ?? 5;

  if (isBreaking) score += 50;

  // Path weights
  let maxPathScore = 0;
  for (const f of changedFiles) {
    if (f.zone === "ARCH_DOCS") maxPathScore = Math.max(maxPathScore, 60);
    else if (f.zone === "DATA_SCHEMA") maxPathScore = Math.max(maxPathScore, 40);
    else if (f.zone === "DOMAIN_CORE") maxPathScore = Math.max(maxPathScore, 20);
    else if (f.zone === "TESTS") maxPathScore = Math.max(maxPathScore, 5);
  }
  if (touchesArchDocs) maxPathScore = Math.max(maxPathScore, 60);
  else if (touchesDomainCore) maxPathScore = Math.max(maxPathScore, 20);
  else if (touchesTests) maxPathScore = Math.max(maxPathScore, 5);
  score += maxPathScore;

  // Keywords
  if (/\b(tradeoff|decided|decision|alternative|rationale|supersedes|deprecated|replaces|invariant)\b/i.test(fullText)) {
    score += 25;
  }
  if (/\b(migration|dual-write|feature flag|backward compat|expand-contract|decommission)\b/i.test(fullText)) {
    score += 30;
  }
  if (/\b(benchmark|latency|throughput|rss|memory leak|bottleneck|p99|concurrency)\b/i.test(fullText)) {
    score += 20;
  }

  // Structural churn
  if (changedFiles.some((f) => f.status === "R")) score += 25;
  if (changedFiles.length >= 10) score += 10;

  // Tier classification
  let tier = "SUPPORTING";
  if (score >= 50 || touchesArchDocs || isBreaking || explicitlyReferencesAdr) {
    tier = "CRITICAL";
  } else if (
    ["feat", "refactor", "perf"].includes(type) ||
    touchesDomainCore ||
    (score >= 25 && !["test", "fix", "docs", "chore", "style"].includes(type))
  ) {
    tier = "SIGNIFICANT";
  } else if (score >= 10 || ["fix", "test", "docs"].includes(type) || touchesTests) {
    tier = "SUPPORTING";
  } else {
    tier = "NOISE";
  }

  // Epistemic Hints
  const suggestedNodeTypes = [];
  const suggestedEdges = [];
  let supersedesCandidate;

  if (tier === "CRITICAL" || touchesArchDocs || explicitlyReferencesAdr) {
    suggestedNodeTypes.push("DEC", "FRAME");
    suggestedEdges.push("resolves", "chooses");
  }
  if (["feat", "refactor"].includes(type) || touchesDomainCore) {
    suggestedNodeTypes.push("CAN", "CLM");
    suggestedEdges.push("fulfills", "depends_on");
  }
  if (type === "refactor" || /\b(tradeoff|contradiction)\b/i.test(fullText)) {
    suggestedNodeTypes.push("CTR");
  }
  if (touchesTests) {
    suggestedNodeTypes.push("EVD");
    suggestedEdges.push("supports");
  }
  if (isBreaking) {
    suggestedNodeTypes.push("TRANS");
    suggestedEdges.push("transitions_to");
  }
  const explicitDecMatch = fullText.match(/\b(?:supersedes|replaces)[:\s]+(DEC-[a-zA-Z0-9_-]+)/i);
  if (explicitDecMatch) {
    supersedesCandidate = explicitDecMatch[1].toUpperCase();
  } else {
    const supersedesMatch = fullText.match(/\b(?:supersedes|replaces)[:\s]+(?:ADR-)?([a-zA-Z0-9_-]+)/i);
    if (supersedesMatch) {
      supersedesCandidate = supersedesMatch[1].startsWith("ADR-")
        ? supersedesMatch[1]
        : `ADR-${supersedesMatch[1]}`;
    }
  }

  return {
    tier,
    score,
    type,
    changedFiles,
    epistemicHints: {
      suggestedNodeTypes: Array.from(new Set(suggestedNodeTypes)),
      suggestedEdges: Array.from(new Set(suggestedEdges)),
      ...(supersedesCandidate ? { supersedesCandidate } : {})
    }
  };
}

/**
 * Extracts and classifies commits from the repository Git log.
 */
export function extractCommitChain(workspace, since = null, until = "HEAD", limit = 100) {
  if (since && !checkAncestry(workspace, since, until)) {
    const err = new Error(`DIVERGED_HISTORY: ${since} is not an ancestor of ${until}. Full rebuild required.`);
    err.code = "DIVERGED_HISTORY";
    err.exitCode = 2;
    throw err;
  }

  const defaultBranch = getDefaultBranch(workspace);
  const currentHead = runGit(["rev-parse", until], workspace);

  const range = since ? `${since}..${until}` : until;
  const format = "%x1e%H%x1f%h%x1f%P%x1f%an%x1f%ae%x1f%aI%x1f%s%x1f%b%x1f";

  const gitArgs = [
    "log",
    "-n", String(limit),
    `--format=${format}`,
    "--name-status",
    range,
    "--",
    ".",
    ":(exclude)node_modules/*",
    ":(exclude)dist/*",
    ":(exclude)*-lock.*",
    ":(exclude)build/*"
  ];
  if (since) {
    gitArgs.splice(1, 0, "--reverse", "--topo-order");
  }

  const rawLog = runGit(gitArgs, workspace);

  if (!rawLog || !rawLog.trim()) {
    return {
      schemaVersion: "ariadne-commit-chain-v1",
      repository: {
        root: workspace,
        defaultBranch,
        currentHead
      },
      summary: {
        totalScanned: 0,
        retainedCommits: 0,
        tierCounts: { CRITICAL: 0, SIGNIFICANT: 0, SUPPORTING: 0, NOISE: 0 }
      },
      commits: []
    };
  }

  const rawEntries = rawLog.split("\x1e").filter((entry) => entry.trim().length > 0);
  const allCommits = rawEntries.map((entry) => {
    const fields = entry.split("\x1f");
    const sha = fields[0]?.trim() || "";
    const shortSha = fields[1]?.trim() || "";
    const parents = fields[2] ? fields[2].trim().split(/\s+/).filter(Boolean) : [];
    const authorName = fields[3]?.trim() || "";
    const email = fields[4]?.trim() || "";
    const author = email ? `${authorName} <${email}>` : authorName;
    const date = fields[5]?.trim() || "";
    const subject = fields[6]?.trim() || "";
    const body = fields[7]?.trim() || "";
    const statusBlock = fields[8]?.trim() || "";

    const fileList = [];
    if (statusBlock) {
      for (const line of statusBlock.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const parts = trimmed.split("\t");
        const statusCode = parts[0]?.trim() || "M";
        let filePath = parts[1]?.trim() || "";
        let status = "M";
        if (statusCode.startsWith("A")) status = "A";
        else if (statusCode.startsWith("D")) status = "D";
        else if (statusCode.startsWith("R")) {
          status = "R";
          filePath = parts[2]?.trim() || filePath;
        }
        if (filePath) fileList.push({ path: filePath, status });
      }
    }

    const classification = classifyCommit({ subject, body, type: "" }, fileList);

    return {
      sha,
      shortSha,
      parents,
      author,
      date,
      subject,
      body,
      tier: classification.tier,
      type: classification.type,
      diffstat: {
        filesChanged: fileList.length,
        insertions: 0,
        deletions: 0
      },
      changedFiles: classification.changedFiles,
      epistemicHints: classification.epistemicHints
    };
  });

  const tierCounts = { CRITICAL: 0, SIGNIFICANT: 0, SUPPORTING: 0, NOISE: 0 };
  for (const c of allCommits) {
    tierCounts[c.tier] = (tierCounts[c.tier] || 0) + 1;
  }
  const retainedCommits = allCommits.filter((c) => c.tier !== "NOISE");

  return {
    schemaVersion: "ariadne-commit-chain-v1",
    repository: {
      root: workspace,
      defaultBranch,
      currentHead
    },
    summary: {
      totalScanned: allCommits.length,
      retainedCommits: retainedCommits.length,
      tierCounts
    },
    commits: retainedCommits
  };
}

/**
 * Extracts communities and god nodes from graphify-out/graph.json if present.
 */
export function extractGraphifyData(workspace) {
  const graphifyPath = join(workspace, "graphify-out", "graph.json");
  if (!existsSync(graphifyPath)) return null;

  try {
    const rawGraph = JSON.parse(readFileSync(graphifyPath, "utf8"));
    const degreeMap = new Map();
    for (const link of rawGraph.links || []) {
      if (link.source) degreeMap.set(link.source, (degreeMap.get(link.source) || 0) + 1);
      if (link.target) degreeMap.set(link.target, (degreeMap.get(link.target) || 0) + 1);
    }

    const commMap = new Map();
    const noiseLabels = new Set([
      "Error", "String", "Promise", "Object", "Array", "Boolean", "Number",
      "Function", "Symbol", "RegExp", "Map", "Set", "WeakMap", "WeakSet",
      "Date", "Math", "JSON", "Mock", "Dict", "List", "Path", "os", "json",
      "fs", "path", "url", "assert", "child_process", "crypto", "any", "unknown", "never"
    ]);

    const godNodeCandidates = [];

    for (const node of rawGraph.nodes || []) {
      const id = node.id || "";
      const label = node.label || id;
      const sourceFile = node.source_file || "";
      const deg = degreeMap.get(id) || 0;

      // Group by community_name
      if (node.community_name) {
        if (!commMap.has(node.community_name)) {
          commMap.set(node.community_name, { name: node.community_name, memberCount: 0, symbols: [] });
        }
        const comm = commMap.get(node.community_name);
        comm.memberCount++;
        if (label && !label.includes(".") && !label.endsWith(".ts")) {
          comm.symbols.push({ label, degree: deg });
        }
      }

      // Filter god nodes: remove external ref nodes, file hubs, method stubs, and noise labels
      if (id.startsWith("ref_") || !sourceFile) continue;
      if (label.endsWith(".ts") || label.endsWith(".js") || label.endsWith(".json") || label.endsWith(".md") || label.endsWith(".mjs")) continue;
      if (label.startsWith(".") || label.endsWith(".constructor()")) continue;
      if (noiseLabels.has(label) || label.startsWith("Error")) continue;
      if (deg > 0) {
        godNodeCandidates.push({
          id,
          label,
          sourceFile,
          degree: deg
        });
      }
    }

    godNodeCandidates.sort((a, b) => b.degree - a.degree);
    const godNodes = godNodeCandidates.slice(0, 10);

    const subsystems = Array.from(commMap.values()).map((c) => {
      c.symbols.sort((a, b) => b.degree - a.degree);
      return {
        name: c.name,
        memberCount: c.memberCount,
        keySymbols: c.symbols.slice(0, 5).map((s) => s.label)
      };
    });

    return { subsystems, godNodes };
  } catch {
    return null;
  }
}

/**
 * Discovers existing architectural and context documentation.
 */
export function scanDocs(workspace) {
  const docs = [];

  for (const adrDir of ["docs/adr", "doc/adr"]) {
    const fullAdrDir = join(workspace, adrDir);
    if (existsSync(fullAdrDir)) {
      try {
        const files = readdirSync(fullAdrDir);
        for (const f of files) {
          if (f.endsWith(".md")) {
            const relPath = join(adrDir, f).replaceAll("\\", "/");
            const content = readFileSync(join(fullAdrDir, f), "utf8");
            const titleMatch = content.match(/^#\s+(.+)$/m);
            const title = titleMatch ? titleMatch[1].trim() : f.replace(/\.md$/, "");
            docs.push({ path: relPath, type: "ADR", title });
          }
        }
      } catch {}
    }
  }

  const contextPath = join(workspace, "CONTEXT.md");
  if (existsSync(contextPath)) {
    try {
      const content = readFileSync(contextPath, "utf8");
      const titleMatch = content.match(/^#\s+(.+)$/m);
      docs.push({
        path: "CONTEXT.md",
        type: "CONTEXT",
        title: titleMatch ? titleMatch[1].trim() : "Project Context"
      });
    } catch {}
  }

  const readmePath = join(workspace, "README.md");
  if (existsSync(readmePath)) {
    try {
      const content = readFileSync(readmePath, "utf8");
      const titleMatch = content.match(/^#\s+(.+)$/m);
      docs.push({
        path: "README.md",
        type: "README",
        title: titleMatch ? titleMatch[1].trim() : "README"
      });
    } catch {}
  }

  function scanSpecs(dir, relPrefix = "") {
    if (!existsSync(dir)) return;
    try {
      const entries = readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory()) {
          if (!["node_modules", ".git", "dist", "build"].includes(entry.name)) {
            scanSpecs(join(dir, entry.name), join(relPrefix, entry.name));
          }
        } else if (entry.isFile() && entry.name === "spec.md") {
          const fullPath = join(dir, entry.name);
          const relPath = join(relPrefix, entry.name).replaceAll("\\", "/");
          const content = readFileSync(fullPath, "utf8");
          const titleMatch = content.match(/^#\s+(.+)$/m);
          docs.push({
            path: relPath,
            type: "SPEC",
            title: titleMatch ? titleMatch[1].trim() : relPath
          });
        }
      }
    } catch {}
  }

  scanSpecs(join(workspace, ".scratch"), ".scratch");
  scanSpecs(join(workspace, "specs"), "specs");

  return docs;
}

/**
 * Discovers test suites and derives evidentiary rungs.
 */
export function scanEvidenceCandidates(workspace) {
  const candidates = [];

  function walkTests(dir, relPrefix = "") {
    if (!existsSync(dir)) return;
    try {
      const entries = readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory()) {
          if (!["node_modules", ".git", "dist", "build", "coverage"].includes(entry.name)) {
            walkTests(join(dir, entry.name), join(relPrefix, entry.name));
          }
        } else if (entry.isFile()) {
          const name = entry.name;
          const isTest = /\.(?:test|spec)\.[a-zA-Z0-9]+$/.test(name) ||
            name.startsWith("test_") ||
            name.endsWith("_test.go");
          if (isTest) {
            const relPath = join(relPrefix, entry.name).replaceAll("\\", "/");
            let testRunner = "vitest";
            if (relPath.endsWith(".py")) testRunner = "pytest";
            else if (relPath.endsWith(".rs")) testRunner = "cargo";
            else if (relPath.endsWith(".go")) testRunner = "custom";
            else {
              try {
                const header = readFileSync(join(dir, entry.name), "utf8").slice(0, 500);
                if (header.includes("jest")) testRunner = "jest";
                else if (header.includes("vitest")) testRunner = "vitest";
              } catch {}
            }

            const lower = relPath.toLowerCase();
            let category = "FunctionalBehavior";
            let evidentiaryRung = 3;

            if (/(?:bench|perf|throughput|capacity)/.test(lower)) {
              category = "ThroughputCapacity";
              evidentiaryRung = 8;
            } else if (/(?:concurren|worker|lock|race|parallel)/.test(lower)) {
              category = "ConcurrencyInvariance";
              evidentiaryRung = 5;
            } else if (/(?:resilien|fault|recovery|crash|tolerance)/.test(lower)) {
              category = "FaultResilience";
              evidentiaryRung = 6;
            } else if (/(?:integration|e2e|scenario|harness|bdd|smoke)/.test(lower)) {
              category = "FunctionalBehavior";
              evidentiaryRung = 5;
            } else {
              category = "FunctionalBehavior";
              evidentiaryRung = 3;
            }

            candidates.push({
              filePath: relPath,
              testRunner,
              evidentiaryRung,
              category
            });
          }
        }
      }
    } catch {}
  }

  for (const tDir of ["tests", "test", "__tests__", "eval"]) {
    walkTests(join(workspace, tDir), tDir);
  }

  return candidates;
}

/**
 * Derives architectural subsystems from directory structure in fallback mode.
 */
export function scanFallbackSubsystems(workspace) {
  const subsystems = [];
  const srcDir = join(workspace, "src");
  const targetDir = existsSync(srcDir) ? srcDir : workspace;
  const prefix = existsSync(srcDir) ? "src/" : "";

  try {
    const entries = readdirSync(targetDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory() && !["node_modules", ".git", "dist", "build", "coverage", ".ariadne"].includes(entry.name)) {
        const subPath = join(targetDir, entry.name);
        let memberCount = 0;
        const keySymbols = [];
        try {
          const files = readdirSync(subPath, { withFileTypes: true });
          for (const f of files) {
            if (f.isFile() && /\.[jt]sx?$/.test(f.name)) {
              memberCount++;
              if (keySymbols.length < 5) {
                keySymbols.push(f.name.replace(/\.[jt]sx?$/, ""));
              }
            } else if (f.isDirectory()) {
              memberCount++;
            }
          }
        } catch {}

        subsystems.push({
          name: prefix + entry.name,
          memberCount: Math.max(memberCount, 1),
          keySymbols
        });
      }
    }
  } catch {}

  return subsystems;
}

/**
 * Extracts manifest package information.
 */
export function extractPackageInfo(workspace) {
  const pkgPath = join(workspace, "package.json");
  if (!existsSync(pkgPath)) return undefined;
  try {
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
    return {
      name: pkg.name,
      version: pkg.version,
      scripts: Object.keys(pkg.scripts || {})
    };
  } catch {
    return undefined;
  }
}

/**
 * Extracts current codebase state snapshot.
 */
export function extractProjectState(workspace) {
  const graphifyData = extractGraphifyData(workspace);
  const hasGraphify = Boolean(graphifyData);
  const packageInfo = extractPackageInfo(workspace);
  const evidenceCandidates = scanEvidenceCandidates(workspace);
  const existingDocs = scanDocs(workspace);

  let subsystems = [];
  let godNodes = [];

  if (hasGraphify && graphifyData) {
    subsystems = graphifyData.subsystems;
    godNodes = graphifyData.godNodes;
  } else {
    subsystems = scanFallbackSubsystems(workspace);
    godNodes = [];
  }

  return {
    schemaVersion: "ariadne-project-state-v1",
    hasGraphify,
    ...(packageInfo ? { packageInfo } : {}),
    subsystems,
    godNodes,
    evidenceCandidates,
    existingDocs,
    extractedAt: new Date().toISOString()
  };
}

/**
 * Builds the complete ProductContextBundle envelope.
 */
export function buildContextBundle(workspace, options = {}) {
  const resolvedWorkspace = resolve(workspace || process.cwd());
  const until = options.until || "HEAD";
  const limit = options.limit ? parseInt(options.limit, 10) : 100;
  const fullRebuild = Boolean(options.fullRebuild);

  const manifestPath = options.manifest
    ? (isAbsolute(options.manifest) ? options.manifest : resolve(resolvedWorkspace, options.manifest))
    : join(resolvedWorkspace, ".ariadne", "extract-manifest.json");

  let since = options.since || null;

  // When manifest exists and --full-rebuild is false:
  if (!fullRebuild && !since && existsSync(manifestPath)) {
    const manifest = readExtractManifest(resolvedWorkspace, manifestPath);
    if (manifest && manifest.last_extracted_revision) {
      const isAncestor = checkAncestry(resolvedWorkspace, manifest.last_extracted_revision, until);
      if (isAncestor) {
        since = manifest.last_extracted_revision;
      } else {
        const err = new Error(
          `DIVERGED_HISTORY: ${manifest.last_extracted_revision} is not an ancestor of ${until}. Full rebuild required (--full-rebuild).`
        );
        err.code = "DIVERGED_HISTORY";
        err.exitCode = 2;
        throw err;
      }
    }
  }

  const currentHead = runGit(["rev-parse", until], resolvedWorkspace);
  const commitChain = extractCommitChain(resolvedWorkspace, since, until, limit);
  const projectState = extractProjectState(resolvedWorkspace);

  return {
    schemaVersion: "ariadne-product-context-v1",
    workspaceRoot: resolvedWorkspace,
    currentHead,
    fullRebuild,
    manifestPath,
    commitChain,
    projectState
  };
}

// CLI Execution Entrypoint
const isMain = process.argv[1] && (
  resolve(process.argv[1]) === fileURLToPath(import.meta.url) ||
  process.argv[1].endsWith("extract-product-context.mjs")
);

if (isMain) {
  try {
    const options = parseArgs();
    const bundle = buildContextBundle(options.workspace, options);
    const outPath = resolve(options.workspace, options.output);
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, JSON.stringify(bundle, null, 2), "utf8");
    console.log(`[OK] ProductContextBundle generated at: ${outPath}`);
    console.log(`     Total Scanned Commits: ${bundle.commitChain.summary.totalScanned}`);
    console.log(`     Retained Commits: ${bundle.commitChain.summary.retainedCommits}`);
    console.log(`     Tiers: CRITICAL=${bundle.commitChain.summary.tierCounts.CRITICAL}, SIGNIFICANT=${bundle.commitChain.summary.tierCounts.SIGNIFICANT}, SUPPORTING=${bundle.commitChain.summary.tierCounts.SUPPORTING}, NOISE=${bundle.commitChain.summary.tierCounts.NOISE}`);
    console.log(`     Graphify detected: ${bundle.projectState.hasGraphify}`);
    process.exit(0);
  } catch (err) {
    if (err.code === "DIVERGED_HISTORY" || err.exitCode === 2) {
      console.error(`[ERROR] DIVERGED_HISTORY: ${err.message}`);
      process.exit(2);
    }
    console.error(`[ERROR] ${err.message}`);
    process.exit(1);
  }
}
