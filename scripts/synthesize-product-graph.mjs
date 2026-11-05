#!/usr/bin/env node
/**
 * @file synthesize-product-graph.mjs
 * Phase 2 Batch Transformer & Synthesizer for Product Epistemic Graph Extraction.
 * Transforms a ProductContextBundle into canonical Ariadne Epistemic Graph events
 * and commits them atomically via EpistemicGraph.batch().
 * Fully compliant with ADR-0007, ADR-0014, ADR-0016, ADR-0017, and ADR-0018.
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve, dirname, basename, extname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { assertDistFresh } from "../bin/lib/build-freshness.mjs";
let EpistemicGraph;
try {
  ({ EpistemicGraph } = await import("../src/graph/epistemic-graph.js"));
} catch {
  assertDistFresh({ repoRoot: fileURLToPath(new URL("..", import.meta.url)), label: "product graph synthesizer" });
  ({ EpistemicGraph } = await import("../dist/graph/epistemic-graph.js"));
}

/**
 * Normalizes any string into a clean, valid Ariadne node ID slug.
 * @param {string} text
 * @returns {string}
 */
export function slugify(text) {
  if (!text) return "unknown";
  return String(text)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "item";
}

/**
 * Extracts backing test file path from an EVD node.
 * @param {object} evdNode
 * @returns {string|null}
 */
export function getBackingTestFile(evdNode) {
  if (!evdNode) return null;
  if (evdNode.filePath) return evdNode.filePath;
  if (evdNode.test_target) return evdNode.test_target;
  if (evdNode.sources && evdNode.sources[0]?.path) return evdNode.sources[0].path;
  if (evdNode.statement) {
    const m = evdNode.statement.match(/via\s+([^\s()]+\.(?:test|spec)\.[a-zA-Z0-9]+)/i) ||
              evdNode.statement.match(/via\s+([^\s()]+\.[a-zA-Z0-9]+)/i);
    if (m) return m[1];
  }
  if (evdNode.title) {
    const m = evdNode.title.match(/Test evidence:\s*([^\s()]+\.[a-zA-Z0-9]+)/i);
    if (m) return m[1];
  }
  return null;
}

/**
 * Parses CLI command line arguments.
 * @param {string[]} args
 * @returns {{input: string, workspace: string, storageRoot?: string, manifest?: string}}
 */
export function parseArgs(args = process.argv.slice(2)) {
  const options = {
    workspace: process.cwd(),
    input: ".ariadne/extract/context-bundle.json",
    storageRoot: undefined,
    manifest: undefined,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if ((arg === "--workspace" || arg === "-w") && args[i + 1]) {
      options.workspace = resolve(args[++i]);
    } else if ((arg === "--input" || arg === "-i") && args[i + 1]) {
      options.input = args[++i];
    } else if (arg === "--storage-root" && args[i + 1]) {
      options.storageRoot = args[++i];
    } else if (arg === "--manifest" && args[i + 1]) {
      options.manifest = args[++i];
    } else if (arg.startsWith("--manifest=")) {
      options.manifest = arg.slice("--manifest=".length);
    } else if (arg === "--help" || arg === "-h") {
      console.log(`Usage: node scripts/synthesize-product-graph.mjs [options]

Options:
  --input, -i <path>        Path to ProductContextBundle JSON (default: .ariadne/extract/context-bundle.json)
  --workspace, -w <dir>     Workspace directory root (default: current directory)
  --storage-root <dir>      Ariadne storage root (default: <workspace>/.ariadne)
  --manifest <path>         Path to extract manifest JSON (default: <workspace>/.ariadne/extract-manifest.json)
  --help, -h                Show this help message
`);
      process.exit(0);
    }
  }

  options.workspace = resolve(options.workspace);
  return options;
}

/**
 * Transforms a ProductContextBundle into canonical Ariadne nodes, edges, and events.
 * Performs semantic frame generation, mechanism mapping, contradiction/decision synthesis,
 * commit claim clamping (ADR-0007), and empirical evidence binding.
 *
 * @param {import("./extract-product-context.d.mts").ProductContextBundle} bundle
 * @returns {{
 *   nodes: Array<any>,
 *   edges: Array<any>,
 *   events: Array<{ kind: "node" | "edge", node?: any, edge?: any }>
 * }}
 */
export function transformContextBundle(bundle) {
  if (!bundle || typeof bundle !== "object") {
    throw new Error("Invalid ProductContextBundle: bundle must be an object");
  }

  const projectState = bundle.projectState || {};
  const commitChain = bundle.commitChain || {};
  const subsystems = projectState.subsystems || [];
  const godNodes = projectState.godNodes || [];
  const evidenceCandidates = projectState.evidenceCandidates || [];
  const commits = commitChain.commits || [];

  const allocatedNodeIds = new Set();
  const allocateUniqueId = (prefix, rawSlug) => {
    const baseSlug = slugify(rawSlug);
    let id = `${prefix}-${baseSlug}`;
    let counter = 2;
    while (allocatedNodeIds.has(id)) {
      id = `${prefix}-${baseSlug}-${counter}`;
      counter++;
    }
    allocatedNodeIds.add(id);
    return id;
  };

  const frameNodes = [];
  const canNodes = [];
  const ctrNodes = [];
  const decNodes = [];
  const clmNodes = [];
  const evdNodes = [];
  const edges = [];

  // 1. Frame Generation: Subsystems & Communities -> FRAME nodes
  if (subsystems.length > 0) {
    for (const sub of subsystems) {
      const id = allocateUniqueId("FRAME", sub.name);
      const symbolsDesc = sub.keySymbols && sub.keySymbols.length > 0
        ? sub.keySymbols.slice(0, 5).join(", ")
        : "subsystem components";
      frameNodes.push({
        id,
        type: "FRAME",
        title: sub.name,
        statement: `Domain frame for subsystem ${sub.name}: manages ${symbolsDesc}.`,
        provenance_type: "PROPOSED",
        status: "ACTIVE",
      });
    }
  } else {
    const id = allocateUniqueId("FRAME", "core");
    frameNodes.push({
      id,
      type: "FRAME",
      title: "Core Domain",
      statement: "Primary architectural domain and capability boundary for the project.",
      provenance_type: "PROPOSED",
      status: "ACTIVE",
    });
  }

  // 2. Mechanism Generation: God Nodes & Entrypoints -> CAN nodes (fulfills -> FRAME)
  if (godNodes.length > 0) {
    for (const gn of godNodes) {
      const id = allocateUniqueId("CAN", gn.label || gn.id);
      const degree = typeof gn.degree === "number" ? gn.degree : 0;
      canNodes.push({
        id,
        type: "CAN",
        title: gn.label || gn.id,
        statement: `Architectural mechanism for ${gn.label || gn.id} (${gn.sourceFile || "entry point"}, degree ${degree}).`,
        provenance_type: "PROPOSED",
        status: "ACTIVE",
      });

      // Correlate to best matching FRAME
      let targetFrame = frameNodes[0];
      if (gn.sourceFile || gn.label) {
        // Priority 1: Key symbols match
        let matched = frameNodes.find((f) => {
          const sub = subsystems.find((s) => slugify(s.name) === slugify(f.title));
          return sub?.keySymbols?.some(
            (sym) => sym.toLowerCase() === (gn.label || "").toLowerCase() || sym.toLowerCase() === (gn.id || "").toLowerCase(),
          );
        });

        // Priority 2: Path segment match (e.g. src/schemas/ matches schemas)
        if (!matched && gn.sourceFile) {
          const normalizedPath = gn.sourceFile.toLowerCase().replace(/\\/g, "/");
          const segments = normalizedPath.split("/").map((seg) => seg.replace(/\.[^.]+$/, ""));
          const matchedSub = subsystems.find((s) => {
            const subName = s.name.toLowerCase();
            return segments.includes(subName) || normalizedPath.includes(`/${subName}/`);
          });
          if (matchedSub) {
            matched = frameNodes.find((f) => slugify(f.title) === slugify(matchedSub.name));
          }
        }

        if (matched) targetFrame = matched;
      }

      edges.push({
        source: id,
        target: targetFrame.id,
        type: "fulfills", // Resolves to 'satisfies' via semantic alias
      });
    }
  } else {
    const id = allocateUniqueId("CAN", "primary-engine");
    canNodes.push({
      id,
      type: "CAN",
      title: "Primary Engine",
      statement: "Core operational mechanism fulfilling the primary domain frame.",
      provenance_type: "PROPOSED",
      status: "ACTIVE",
    });
    edges.push({
      source: id,
      target: frameNodes[0].id,
      type: "fulfills",
    });
  }

  // 3. Causal Decision & Contradiction Synthesis (Chronological Commit Trajectory)
  for (const commit of commits) {
    const shortSha = commit.shortSha || commit.sha?.slice(0, 7) || "";
    const subject = commit.subject || "Architectural change";
    const body = commit.body ? commit.body.trim() : "";

    const isTradeoff =
      commit.type === "refactor" ||
      commit.type === "perf" ||
      commit.type === "breaking" ||
      commit.tier === "CRITICAL" ||
      commit.epistemicHints?.suggestedNodeTypes?.includes("CTR") ||
      commit.epistemicHints?.suggestedNodeTypes?.includes("DEC") ||
      /refactor|tradeoff|conflict|supersede|breaking|perf/i.test(subject);

    if (isTradeoff) {
      const ctrId = allocateUniqueId("CTR", shortSha || subject);
      ctrNodes.push({
        id: ctrId,
        type: "CTR",
        title: `Tradeoff: ${subject}`,
        statement: `Technical contradiction identified in commit ${shortSha}: ${subject}. Resolves competing engineering constraints.`,
        provenance_type: "PROPOSED",
        status: "ACTIVE",
      });

      const decId = allocateUniqueId("DEC", shortSha || subject);
      const decNode = {
        id: decId,
        type: "DEC",
        title: `Decision: ${subject}`,
        statement: `Settled architectural policy in commit ${shortSha}: ${subject}.${body ? ` ${body}` : ""}`.trim(),
        provenance_type: "DECIDED",
        status: "ACTIVE",
      };

      // DEC resolves CTR
      edges.push({
        source: decId,
        target: ctrId,
        type: "resolves", // Resolves to 'satisfies' via semantic alias
      });

      // CTR arises in the context of domain FRAME
      let targetFrame = frameNodes[0];
      if (commit.changedFiles && commit.changedFiles.length > 0) {
        const fileMatch = frameNodes.find((frame) =>
          subsystems.some((sub) =>
            slugify(sub.name) === slugify(frame.title) &&
            sub.keySymbols?.some((sym) =>
              commit.changedFiles.some((cf) => {
                const p = typeof cf === "string" ? cf : cf.path;
                return p && p.toLowerCase().includes(sym.toLowerCase());
              })
            )
          )
        );
        if (fileMatch) targetFrame = fileMatch;
      }
      if (targetFrame) {
        edges.push({
          source: ctrId,
          target: targetFrame.id,
          type: "depends_on",
        });
      }

      // DEC chooses CAN
      let targetCan = canNodes[0];
      if (commit.changedFiles && commit.changedFiles.length > 0) {
        const fileMatch = canNodes.find((can) =>
          commit.changedFiles.some((cf) => cf.path && can.statement.includes(cf.path))
        );
        if (fileMatch) targetCan = fileMatch;
      }
      if (targetCan) {
        edges.push({
          source: decId,
          target: targetCan.id,
          type: "chooses", // Resolves to 'supports' via semantic alias
        });
      }

      // Evolutionary Supersession (ADR-0016)
      let supersedesCandidate = commit.epistemicHints?.supersedesCandidate;
      if (!supersedesCandidate) {
        const supersedesMatch = (subject + "\n" + body).match(/\b(?:supersedes|replaces)[:\s]+(?:(?:ADR|DEC)[-_])?([a-zA-Z0-9_-]+)/i);
        if (supersedesMatch) {
          supersedesCandidate = supersedesMatch[1];
        }
      }
      if (supersedesCandidate) {
        decNode.supersedesCandidate = supersedesCandidate;
        const targetOldDec = decNodes.find((d) =>
          d.id !== decId && (
            d.id.toLowerCase() === supersedesCandidate.toLowerCase() ||
            d.id.toLowerCase().includes(supersedesCandidate.toLowerCase()) ||
            d.title?.toLowerCase().includes(supersedesCandidate.toLowerCase()) ||
            d.statement?.toLowerCase().includes(supersedesCandidate.toLowerCase())
          )
        );
        if (targetOldDec) {
          targetOldDec.superseded_by = decId;
          targetOldDec.status = "SUPERSEDED";
          edges.push({
            source: decId,
            target: targetOldDec.id,
            type: "supersedes",
          });
        }
      }

      decNodes.push(decNode);
    }

    // 4. Commit Message Claims & Strict Provenance Clamping (ADR-0007)
    const isClaim =
      commit.type === "feat" ||
      commit.epistemicHints?.suggestedNodeTypes?.includes("CLM") ||
      /assert|support|enforce|claim|feat|implement|guarantee/i.test(subject);

    if (isClaim) {
      const clmId = allocateUniqueId("CLM", shortSha || subject);
      
      // ADR-0007 Strict Clamping Gate:
      // Author commit statements cannot claim FACT or MEASURED provenance.
      // Clamped strictly to PROPOSED or ASSUMED.
      let clampedProvenance = "PROPOSED";
      const rawProvenance = commit.epistemicHints?.suggestedProvenance;
      if (rawProvenance === "ASSUMED" || /assum/i.test(subject)) {
        clampedProvenance = "ASSUMED";
      } else {
        clampedProvenance = "PROPOSED";
      }

      clmNodes.push({
        id: clmId,
        type: "CLM",
        title: `Claim: ${subject}`,
        statement: `Asserted capability from commit ${shortSha}: ${subject}.`,
        provenance_type: clampedProvenance,
        status: "ACTIVE",
      });

      if (canNodes[0]) {
        edges.push({
          source: clmId,
          target: canNodes[0].id,
          type: "depends_on",
        });
      }
    }
  }

  // 5. Evidence Binding: Evidence Candidates -> EVD nodes (supports -> CLM)
  if (evidenceCandidates.length > 0) {
    // If no claims exist yet, synthesize an operational capability claim for the evidence to bind to
    if (clmNodes.length === 0) {
      const baseClaimId = allocateUniqueId("CLM", "system-capabilities");
      clmNodes.push({
        id: baseClaimId,
        type: "CLM",
        title: "System Behavioral Specifications",
        statement: "Asserted functional behavioral specifications for core capabilities.",
        provenance_type: "PROPOSED",
        status: "ACTIVE",
      });
      if (canNodes[0]) {
        edges.push({
          source: baseClaimId,
          target: canNodes[0].id,
          type: "depends_on",
        });
      }
    }

    for (const cand of evidenceCandidates) {
      const fileStem = basename(cand.filePath, extname(cand.filePath));
      const evdId = allocateUniqueId("EVD", fileStem || cand.filePath);
      const rawRung = cand.evidentiaryRung;
      const rung = typeof rawRung === "number" ? Math.min(9, Math.max(1, rawRung)) : 5;

      evdNodes.push({
        id: evdId,
        type: "EVD",
        title: `Test evidence: ${cand.filePath}`,
        statement: `Empirical test verification via ${cand.filePath} (${cand.category || "FunctionalBehavior"}).`,
        provenance_type: "MEASURED",
        status: "ACTIVE",
        verdict: "SUPPORTED",
        rung,
        evidentiary_rung: rung,
        method: `${cand.testRunner || "vitest"} suite`,
        filePath: cand.filePath,
        test_target: cand.filePath,
      });

      // Bind evidence to relevant claim
      const matchedClaim = clmNodes.find((c) =>
        cand.filePath.toLowerCase().includes(slugify(c.title)) ||
        (cand.category && c.statement.toLowerCase().includes(cand.category.toLowerCase()))
      ) || clmNodes[0];

      edges.push({
        source: evdId,
        target: matchedClaim.id,
        type: "supports",
      });
    }
  }

  // Deduplicate and filter edges to guarantee endpoint integrity
  const allNodes = [...frameNodes, ...canNodes, ...ctrNodes, ...decNodes, ...clmNodes, ...evdNodes];
  const allNodeIds = new Set(allNodes.map((n) => n.id));
  const seenEdgeSignatures = new Set();
  const validEdges = [];

  for (const edge of edges) {
    if (!allNodeIds.has(edge.source) || !allNodeIds.has(edge.target)) continue;
    if (edge.source === edge.target) continue;

    const signature = `${edge.source}:${edge.type}:${edge.target}`;
    if (seenEdgeSignatures.has(signature)) continue;
    seenEdgeSignatures.add(signature);
    validEdges.push(edge);
  }

  const events = [
    ...allNodes.map((node) => ({ kind: "node", node })),
    ...validEdges.map((edge) => ({ kind: "edge", edge })),
  ];

  return {
    nodes: allNodes,
    edges: validEdges,
    events,
  };
}

/**
 * Updates or creates the extraction state manifest (.ariadne/extract-manifest.json).
 * @param {string} workspace
 * @param {object} bundle
 * @param {string|null} [manifestPath=null]
 * @returns {object} Updated manifest object
 */
export function updateExtractionManifest(workspace, bundle, manifestPath = null) {
  const targetPath = manifestPath
    ? (isAbsolute(manifestPath) ? manifestPath : resolve(workspace, manifestPath))
    : (bundle.manifestPath
      ? (isAbsolute(bundle.manifestPath) ? bundle.manifestPath : resolve(workspace, bundle.manifestPath))
      : join(workspace, ".ariadne", "extract-manifest.json"));

  let existingManifest = null;
  if (existsSync(targetPath)) {
    try {
      existingManifest = JSON.parse(readFileSync(targetPath, "utf8"));
    } catch {}
  }

  const currentHead = bundle.currentHead || "";
  const branch = bundle.commitChain?.repository?.defaultBranch || "main";
  const extractedAt = new Date().toISOString();

  let revisionChain = [];
  if (!bundle.fullRebuild && existingManifest && Array.isArray(existingManifest.revision_chain)) {
    revisionChain = [...existingManifest.revision_chain];
  }

  const commits = bundle.commitChain?.commits || [];
  const sortedCommits = [...commits].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  const sortedShas = sortedCommits.map((c) => c.sha).filter(Boolean);

  for (const sha of sortedShas) {
    if (!revisionChain.includes(sha)) {
      revisionChain.push(sha);
    }
  }

  if (currentHead) {
    revisionChain = revisionChain.filter((sha) => sha !== currentHead);
    revisionChain.push(currentHead);
  }

  const newManifest = {
    last_extracted_revision: currentHead,
    branch,
    extracted_at: extractedAt,
    revision_chain: revisionChain,
  };

  mkdirSync(dirname(targetPath), { recursive: true });
  writeFileSync(targetPath, JSON.stringify(newManifest, null, 2), "utf8");
  return newManifest;
}

/**
 * Commits the synthesized ProductContextBundle into the Ariadne epistemic graph.
 * Commits all events atomically via EpistemicGraph.batch().
 * Handles evolutionary decision supersession (ADR-0016), stale evidence invalidation (ADR-0014),
 * and updates .ariadne/extract-manifest.json.
 *
 * @param {import("./extract-product-context.d.mts").ProductContextBundle | string} contextBundle
 * @param {string} [storageRoot=".ariadne"]
 * @param {object} [options={}]
 * @returns {Promise<{
 *   graph: EpistemicGraph,
 *   nodes: Array<any>,
 *   edges: Array<any>,
 *   events: Array<any>,
 *   manifest: object
 * }>}
 */
export async function synthesizeProductGraph(contextBundle, storageRoot = ".ariadne", options = {}) {
  let bundle = contextBundle;
  if (typeof contextBundle === "string") {
    const raw = readFileSync(resolve(contextBundle), "utf8");
    bundle = JSON.parse(raw);
  }

  const workspace = bundle.workspaceRoot || options.workspace || process.cwd();
  const resolvedStorageRoot = isAbsolute(storageRoot)
    ? storageRoot
    : resolve(workspace, storageRoot);

  const manifestPath = options.manifestPath || options.manifest || bundle.manifestPath || join(workspace, ".ariadne", "extract-manifest.json");

  const { nodes, edges, events } = transformContextBundle(bundle);

  const graph = EpistemicGraph.open(resolvedStorageRoot);
  await graph.init();

  const current = await graph.materialize();

  // 1. Stale Evidence Detection & Invalidation (ADR-0014)
  const staleEvents = [];
  const existingEvdNodes = current.nodes.filter((n) => n.type === "EVD");

  if (existingEvdNodes.length > 0) {
    for (const evdNode of existingEvdNodes) {
      const backingFile = getBackingTestFile(evdNode);
      if (!backingFile) continue;

      const fullBackingPath = isAbsolute(backingFile) ? backingFile : resolve(workspace, backingFile);
      const fileExists = existsSync(fullBackingPath);

      let isStale = !fileExists;
      if (fileExists) {
        const modifiedInCommits = (bundle.commitChain?.commits || []).some((c) =>
          c.changedFiles?.some((f) => {
            const p = typeof f === "string" ? f : f.path;
            return p === backingFile || fullBackingPath.endsWith(p);
          })
        );
        const updatedInCandidates = (bundle.projectState?.evidenceCandidates || []).some(
          (c) => c.filePath === backingFile || fullBackingPath.endsWith(c.filePath)
        );
        if (modifiedInCommits && !updatedInCandidates) {
          isStale = true;
        }
      }

      if (isStale) {
        const updatedEvd = {
          ...evdNode,
          status: "POTENTIALLY_STALE",
        };
        staleEvents.push({ kind: "node", node: updatedEvd });

        // Find dependent CLM nodes connected via supports edges
        const dependentClaimIds = new Set();
        for (const edge of current.edges) {
          if (edge.source === evdNode.id && edge.type === "supports") {
            dependentClaimIds.add(edge.target);
          } else if (edge.target === evdNode.id && edge.type === "supports") {
            dependentClaimIds.add(edge.source);
          }
        }

        for (const claimId of dependentClaimIds) {
          const clmNode = current.nodes.find((n) => n.id === claimId);
          if (clmNode && clmNode.status !== "NEEDS_REVIEW") {
            const updatedClm = {
              ...clmNode,
              status: "NEEDS_REVIEW",
            };
            staleEvents.push({ kind: "node", node: updatedClm });
          }
        }
      }
    }
  }

  // 2. Identify supersessions of existing DEC nodes (ADR-0016)
  const supersessionsToExecute = [];
  const existingDecs = current.nodes.filter((n) => n.type === "DEC" && n.status !== "SUPERSEDED");
  const newDecs = nodes.filter((n) => n.type === "DEC");

  for (const newDec of newDecs) {
    const candidate = newDec.supersedesCandidate;
    if (!candidate) continue;

    const targetOldDec = existingDecs.find((d) =>
      d.id !== newDec.id &&
      (
        d.id.toLowerCase() === candidate.toLowerCase() ||
        d.id.toLowerCase().includes(candidate.toLowerCase()) ||
        d.title?.toLowerCase().includes(candidate.toLowerCase()) ||
        d.statement?.toLowerCase().includes(candidate.toLowerCase())
      )
    );

    if (targetOldDec) {
      supersessionsToExecute.push({
        oldDecId: targetOldDec.id,
        newDecId: newDec.id,
      });
    }
  }

  // 3. Commit batch to graph
  await graph.batch(async (batch) => {
    const existing = await graph.getState();
    if (!existing || !existing.depth_mode) {
      const frontierCandidates = nodes
        .filter((n) => n.type === "CAN" || n.type === "FRAME")
        .map((n) => n.id)
        .slice(0, 5);
      batch.writeStateProjection(
        JSON.stringify({
          schema_version: 1,
          depth_mode: "Deep",
          frontier: frontierCandidates,
          open_unknowns: [],
        }),
      );
    }
    batch.appendEvents([...events, ...staleEvents]);
  });

  // 4. Execute supersessions via graph.supersede
  for (const { oldDecId, newDecId } of supersessionsToExecute) {
    try {
      await graph.supersede(oldDecId, newDecId);
    } catch (err) {
      if (!err.message?.includes("already superseded")) {
        console.warn(`[WARN] Supersession failed for ${oldDecId} -> ${newDecId}: ${err.message}`);
      }
    }
  }

  // 5. Update Extraction Manifest
  const manifest = updateExtractionManifest(workspace, bundle, manifestPath);

  return {
    graph,
    nodes,
    edges,
    events: [...events, ...staleEvents],
    manifest,
  };
}

// CLI Execution Entrypoint
const isMain = process.argv[1] && (
  resolve(process.argv[1]) === fileURLToPath(import.meta.url) ||
  process.argv[1].endsWith("synthesize-product-graph.mjs")
);

if (isMain) {
  try {
    const options = parseArgs();
    const bundlePath = isAbsolute(options.input)
      ? options.input
      : resolve(options.workspace, options.input);

    if (!existsSync(bundlePath)) {
      console.error(`[ERROR] ProductContextBundle not found at: ${bundlePath}`);
      process.exit(1);
    }

    const storageRoot = options.storageRoot
      ? (isAbsolute(options.storageRoot) ? options.storageRoot : resolve(options.workspace, options.storageRoot))
      : resolve(options.workspace, ".ariadne");

    console.log(`[INFO] Synthesizing Epistemic Graph from: ${bundlePath}`);
    console.log(`[INFO] Ariadne storage root: ${storageRoot}`);

    const result = await synthesizeProductGraph(bundlePath, storageRoot, options);

    console.log(`[OK] Epistemic graph synthesis committed successfully.`);
    console.log(`     Synthesized Nodes: ${result.nodes.length}`);
    console.log(`     Synthesized Edges: ${result.edges.length}`);
    console.log(`     Events Batched: ${result.events.length}`);
    console.log(`     Last Extracted Revision: ${result.manifest?.last_extracted_revision}`);
    process.exit(0);
  } catch (err) {
    console.error(`[ERROR] Synthesis failed: ${err.message}`);
    process.exit(1);
  }
}
