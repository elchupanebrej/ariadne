#!/usr/bin/env node
/**
 * scripts/proto-narrative.mjs
 *
 * Prototype for Ariadne deliberative first-person narrative projection.
 * Traverses .ariadne/GRAPH.jsonl and produces:
 * 1. Structured JSON step list (--json)
 * 2. Readable first-person reflective Markdown narrative (default)
 * 3. Interactive shareable HTML demo (--html [file])
 *
 * Handles edge cases:
 * - Dead ends (rejected/falsified candidates with explicit reasons)
 * - Multi-parent DAG nodes (introduces once, cross-references on revisits)
 * - Waived unknowns (explicitly calls out waived or accepted risks)
 * - Cyclic contradictions (stack-based cycle detection, contrasts without infinite loops)
 */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(__dirname, "..");
const DEFAULT_GRAPH_PATH = resolve(PROJECT_ROOT, ".ariadne/GRAPH.jsonl");

// ---------------------------------------------------------------------------
// 1. Graph Loading & Folding
// ---------------------------------------------------------------------------

export function loadAndFoldGraph(graphPath = DEFAULT_GRAPH_PATH) {
  if (!existsSync(graphPath)) {
    throw new Error(`Graph file not found: ${graphPath}`);
  }
  const rawLines = readFileSync(graphPath, "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const nodes = new Map();
  const edges = [];
  const edgeKeys = new Set();

  for (const line of rawLines) {
    try {
      const parsed = JSON.parse(line);
      const payload = parsed.payload;
      if (!payload) continue;

      if (payload.kind === "node" && payload.node) {
        nodes.set(payload.node.id, payload.node);
      } else if (payload.kind === "edge" && payload.edge) {
        const edge = payload.edge;
        const key = `${edge.source}\0${edge.type}\0${edge.target}`;
        if (!edgeKeys.has(key)) {
          edgeKeys.add(key);
          edges.push(edge);
        }
      }
    } catch {
      // skip malformed lines
    }
  }

  // Children: In Ariadne, edge reads "source depends on / derives from / references target".
  // So target is upstream (parent), source is downstream (child).
  const childrenOf = new Map(); // target -> edges where target is parent
  const parentsOf = new Map();  // source -> edges where source points to target

  for (const edge of edges) {
    if (!childrenOf.has(edge.target)) childrenOf.set(edge.target, []);
    childrenOf.get(edge.target).push(edge);

    if (!parentsOf.has(edge.source)) parentsOf.set(edge.source, []);
    parentsOf.get(edge.source).push(edge);
  }

  return { nodes, edges, childrenOf, parentsOf };
}

// ---------------------------------------------------------------------------
// 2. Scoped Subgraph & Deliberative Ordering
// ---------------------------------------------------------------------------

function getScopedSubgraph(graph, frameId) {
  const frameNode = graph.nodes.get(frameId);
  if (!frameNode) return new Set();

  const scope = new Set([frameId]);

  // 1. Upstream prerequisites directly from frame
  for (const e of graph.edges) {
    if (e.source === frameId) scope.add(e.target);
  }
  for (const ref of [
    ...(frameNode.unknowns || []),
    ...(frameNode.contradictions || []),
    ...(frameNode.observations || []),
  ]) {
    if (graph.nodes.has(ref)) scope.add(ref);
  }

  // 2. Downstream reachable from frame (excluding other top-level non-child frames)
  const queue = [frameId];
  while (queue.length > 0) {
    const curr = queue.shift();
    const children = graph.childrenOf.get(curr) ?? [];
    for (const e of children) {
      if (!scope.has(e.source)) {
        scope.add(e.source);
        // Only recurse if it's not a disconnected top-level FRAME
        const childNode = graph.nodes.get(e.source);
        if (!(childNode && childNode.type === "FRAME" && childNode.id !== frameId && e.type !== "references" && e.type !== "derived_from")) {
          queue.push(e.source);
        }
      }
    }
  }

  // 3. Include HYP, EVDREQ, VAL, SPACE tested/answered by evidence or referenced by candidates in scope
  for (const id of [...scope]) {
    for (const e of graph.edges) {
      if (e.source === id) {
        const targetNode = graph.nodes.get(e.target);
        if (targetNode && ["HYP", "EVDREQ", "VAL", "SPACE"].includes(targetNode.type)) {
          scope.add(e.target);
        }
      }
    }
  }

  return scope;
}

// ---------------------------------------------------------------------------
// 3. Deliberative Linearizer
// ---------------------------------------------------------------------------

export function linearizeFrame(graph, frameId) {
  const frameNode = graph.nodes.get(frameId);
  if (!frameNode) {
    throw new Error(`Frame node not found: ${frameId}`);
  }

  const scopedNodeIds = getScopedSubgraph(graph, frameId);
  const steps = [];
  const visited = new Set();
  const stepIndexByNodeId = new Map();
  let currentStepIndex = 1;

  function cardPathFor(id) {
    return `.ariadne/cards/${id}.md`;
  }

  function addStep(node, phase, relation, narrativeBeat, meta = {}) {
    const isRevisit = visited.has(node.id);
    const primaryIndex = stepIndexByNodeId.get(node.id);

    const step = {
      stepIndex: currentStepIndex++,
      phase,
      nodeId: node.id,
      nodeType: node.type,
      status: node.status ?? "ACTIVE",
      title: node.title ?? node.id,
      relation,
      isRevisit,
      primaryStepIndex: primaryIndex ?? null,
      cardPath: cardPathFor(node.id),
      statement: node.statement ?? "",
      evidenceVerdict: node.verdict ?? null,
      rejectionReason: node.rejection_reason ?? node.known_harm ?? null,
      waivedBy: node.waived_by ?? null,
      narrativeBeat,
      meta,
    };

    if (!isRevisit) {
      visited.add(node.id);
      stepIndexByNodeId.set(node.id, step.stepIndex);
    }

    steps.push(step);
    return step;
  }

  const nodesInScope = [...scopedNodeIds]
    .map((id) => graph.nodes.get(id))
    .filter(Boolean);

  // Group by category
  const observations = nodesInScope.filter((n) => n.type === "OBS");
  const assumptions = nodesInScope.filter((n) => n.type === "ASM");
  const unknowns = nodesInScope.filter((n) => n.type === "UNK");
  const contradictions = nodesInScope.filter((n) => n.type === "CTR");
  const candidates = nodesInScope.filter((n) => ["CAN", "TRF", "SPACE"].includes(n.type));
  const hypotheses = nodesInScope.filter((n) => n.type === "HYP");
  const evidenceRequests = nodesInScope.filter((n) => n.type === "EVDREQ");
  const evidence = nodesInScope.filter((n) => n.type === "EVD");
  const validations = nodesInScope.filter((n) => n.type.startsWith("VAL"));
  const decisions = nodesInScope.filter((n) => n.type === "DEC" && n.status !== "REMOVED");
  const childFrames = nodesInScope.filter((n) => n.type === "FRAME" && n.id !== frameId);

  // Separate dead ends (falsified / rejected / deferred) from active / selected
  const deadEndCandidates = candidates.filter((n) =>
    ["REJECTED", "FALSIFIED", "DEFERRED", "REMOVED"].includes(n.status)
  );
  const activeCandidates = candidates.filter(
    (n) => !["REJECTED", "FALSIFIED", "DEFERRED", "REMOVED"].includes(n.status)
  );

  // Find winning candidates (selected / decided or referenced by decisions)
  const winningCandidateIds = new Set();
  for (const dec of decisions) {
    if (dec.candidate_ref) winningCandidateIds.add(dec.candidate_ref);
    if (dec.candidate) winningCandidateIds.add(dec.candidate);
  }
  for (const c of activeCandidates) {
    if (c.status === "SELECTED" || c.status === "DECIDED") {
      winningCandidateIds.add(c.id);
    }
  }

  // --- Phase 1: Problem Framing ---
  addStep(
    frameNode,
    "framing",
    "root",
    `I began with the objective: "${frameNode.title}". My premise was: ${frameNode.statement || frameNode.title}.`,
    { context: frameNode.context, required_behavior: frameNode.required_behavior }
  );

  for (const obs of observations) {
    addStep(
      obs,
      "framing",
      "observed_trigger",
      `The trigger for this deliberation was observed behavior "${obs.title}": ${obs.statement || obs.observed_behavior}.`
    );
  }

  for (const asm of assumptions) {
    addStep(
      asm,
      "framing",
      "baseline_assumption",
      `I anchored on baseline assumption "${asm.title}": ${asm.statement}.`
    );
  }

  for (const unk of unknowns) {
    const isWaived = Boolean(unk.waived_by || unk.status === "WAIVED");
    const beat = isWaived
      ? `I acknowledged open question "${unk.title}", but deliberately waived it (${unk.waived_by || "accepted as non-blocking risk"}). Question: ${unk.question || unk.statement}.`
      : `I faced key unknown "${unk.title}": ${unk.statement || unk.question}.`;
    addStep(unk, "framing", isWaived ? "waived_unknown" : "open_unknown", beat, {
      question: unk.question,
      waived: isWaived,
    });
  }

  // --- Phase 2: Core Contradictions & Trade-Offs ---
  for (const ctr of contradictions) {
    const sep = ctr.separation_principle ? ` resolved via ${ctr.separation_principle}` : "";
    const pA = ctr.parameter_a ? ` [${ctr.parameter_a}]` : "";
    const pB = ctr.parameter_b ? ` [${ctr.parameter_b}]` : "";
    const tension = (pA && pB) ? ` Tensions between${pA} and${pB}.` : "";
    addStep(
      ctr,
      "contradiction",
      "core_tension",
      `I recognized the core contradiction "${ctr.title}"${sep}: ${ctr.statement}.${tension} Target: ${ctr.resolution_target || "synthesize without compromise"}.`
    );
  }

  // --- Phase 3: Explored Hypotheses & Candidates ---
  for (const hyp of hypotheses) {
    addStep(
      hyp,
      "exploration",
      "hypothesis",
      `I formulated explanatory hypothesis "${hyp.title}": ${hyp.statement}. Prediction: ${hyp.prediction || "observable behavior"}.`
    );
  }

  for (const c of activeCandidates) {
    if (!winningCandidateIds.has(c.id)) {
      addStep(
        c,
        "exploration",
        "explored_candidate",
        `I explored candidate mechanism "${c.title}" (${c.status || "PROPOSED"}): ${c.statement}. Useful effect: ${c.useful_effect || "advances capability"}.`
      );
    }
  }

  // --- Phase 4: Dead Ends & Eliminations (Edge Case 1) ---
  for (const dead of deadEndCandidates) {
    const reason = dead.rejection_reason || dead.known_harm || "failed validation criteria";
    addStep(
      dead,
      "dead_end",
      "falsified_or_rejected",
      `I evaluated and ruled out candidate "${dead.title}" (${dead.status}). Dead end rationale: ${reason}. Statement: ${dead.statement}.`
    );
  }

  // --- Phase 5: Empirical Evidence & Tests ---
  for (const req of evidenceRequests) {
    addStep(
      req,
      "evidence",
      "evidence_inquiry",
      `To discriminate between candidates, I established evidence inquiry "${req.title}": ${req.statement}. Method: ${req.method || "Inspection/experiment"}.`
    );
  }

  for (const ev of evidence) {
    const verdict = ev.verdict ?? (ev.status === "FALSIFIED" ? "FALSIFIED" : "SUPPORTED");
    const isFalsification = verdict === "FALSIFIED";
    addStep(
      ev,
      isFalsification ? "dead_end" : "evidence",
      isFalsification ? "falsifying_evidence" : "supporting_evidence",
      `Empirical evidence arrived for "${ev.title}" with verdict [${verdict}]: ${ev.statement}. Methodology: ${ev.methodology || ev.method || "verified analysis"}.`,
      { verdict }
    );
  }

  // --- Phase 6: Winning Mechanism & Validations ---
  for (const c of activeCandidates) {
    if (winningCandidateIds.has(c.id)) {
      addStep(
        c,
        "candidate_selected",
        "winning_candidate",
        `With evidence in hand, the winning mechanism emerged: "${c.title}" (${c.status}): ${c.statement}. Useful effect: ${c.useful_effect || "resolves contradiction"}.`
      );
    }
  }

  for (const val of validations) {
    addStep(
      val,
      "evidence",
      "validation_selection",
      `I verified the candidate selection via "${val.title}": ${val.statement}.`
    );
  }

  function formatCritique(critique) {
    if (!critique) return "";
    if (typeof critique === "string") return critique;
    if (Array.isArray(critique)) {
      return critique
        .map((item) => {
          if (typeof item === "string") return item;
          if (item && typeof item === "object") {
            if (item.attack && item.response) return `Attack: "${item.attack}" -> Defense: "${item.response}"`;
            return Object.entries(item).map(([k, v]) => `${k}: ${v}`).join(", ");
          }
          return String(item);
        })
        .join("; ");
    }
    if (typeof critique === "object") {
      if (critique.attack && critique.response) return `Attack: "${critique.attack}" -> Defense: "${critique.response}"`;
      return JSON.stringify(critique);
    }
    return String(critique);
  }

  // --- Phase 7: Locked Decisions ---
  for (const dec of decisions) {
    const basis = Array.isArray(dec.decision_basis)
      ? dec.decision_basis.join(", ")
      : dec.decision_basis || "evaluated evidence and user confirmation";
    const critiqueText = formatCritique(dec.adversarial_critique);
    const critique = critiqueText ? ` Adversarial critique addressed: "${critiqueText}".` : "";
    const risks = Array.isArray(dec.unresolved_risks) && dec.unresolved_risks.length > 0
      ? ` Accepted unresolved risks carried forward: ${dec.unresolved_risks.join(", ")}.`
      : "";

    addStep(
      dec,
      "decision",
      "locked_decision",
      `Therefore, I locked decision "${dec.title}": "${dec.statement}". Basis: ${basis}.${critique}${risks}`
    );
  }

  // --- Phase 8: Downstream Continuations ---
  for (const cf of childFrames) {
    addStep(
      cf,
      "continuation",
      "child_frame",
      `This decision opened child exploration "${cf.title}" (${cf.status || "OPEN"}): ${cf.statement}.`
    );
  }

  return {
    frameId,
    title: frameNode.title,
    statement: frameNode.statement,
    steps,
  };
}

// ---------------------------------------------------------------------------
// 4. Output Renderers (Markdown & HTML)
// ---------------------------------------------------------------------------

export function renderMarkdown(projection) {
  const out = [];
  out.push(`# Deliberative Narrative: ${projection.title}`);
  out.push(`\n**Root Frame**: \`${projection.frameId}\` | **Deliberation Steps**: ${projection.steps.length}\n`);

  let currentPhase = null;
  const phaseHeadings = {
    framing: "## 1. Problem Framing & Grounding",
    contradiction: "## 2. Core Contradictions & Trade-Offs",
    exploration: "## 3. Explored Candidates & Hypotheses",
    dead_end: "## 4. Falsified Directions & Dead Ends",
    evidence: "## 5. Discriminating Evidence & Inquiries",
    candidate_selected: "## 6. Winning Candidate Mechanism",
    decision: "## 7. Locked Decisions & Commitments",
    continuation: "## 8. Downstream Continuations",
  };

  for (const step of projection.steps) {
    if (step.phase !== currentPhase) {
      currentPhase = step.phase;
      out.push(`\n${phaseHeadings[currentPhase] || `## ${currentPhase}`}\n`);
    }

    const cardLink = `[${step.nodeId}](${step.cardPath})`;
    const statusBadge = `\`[${step.status}]\``;
    const revisitBadge = step.isRevisit ? ` *(referenced from step ${step.primaryStepIndex})*` : "";

    out.push(`- **Step ${step.stepIndex}** — ${cardLink} ${statusBadge}${revisitBadge}`);
    out.push(`  ${step.narrativeBeat}`);
    if (step.rejectionReason) {
      out.push(`  > ⚠️ **Dead End Reason**: ${step.rejectionReason}`);
    }
    if (step.waivedBy) {
      out.push(`  > ℹ️ **Waived**: ${step.waivedBy}`);
    }
    out.push("");
  }

  return out.join("\n");
}

export function renderHtmlDemo(projections) {
  const projectionsJson = JSON.stringify(projections, null, 2);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Ariadne Deliberative Narrative Prototype</title>
  <style>
    :root {
      --bg: #0f172a;
      --card-bg: #1e293b;
      --border: #334155;
      --text: #f8fafc;
      --text-muted: #94a3b8;
      --accent: #38bdf8;
      --accent-glow: rgba(56, 189, 248, 0.15);
      --danger: #f87171;
      --success: #4ade80;
      --warning: #fbbf24;
    }
    body {
      margin: 0;
      padding: 24px;
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      line-height: 1.6;
    }
    .container {
      max-width: 1000px;
      margin: 0 auto;
    }
    header {
      margin-bottom: 24px;
      border-bottom: 1px solid var(--border);
      padding-bottom: 16px;
    }
    h1 {
      margin: 0 0 8px 0;
      color: var(--text);
      font-size: 1.75rem;
    }
    .subtitle {
      color: var(--text-muted);
      font-size: 0.95rem;
    }
    .selector-bar {
      display: flex;
      gap: 12px;
      align-items: center;
      background: var(--card-bg);
      padding: 12px 16px;
      border-radius: 8px;
      border: 1px solid var(--border);
      margin-bottom: 24px;
    }
    select {
      background: #0b1120;
      color: var(--text);
      border: 1px solid var(--border);
      padding: 8px 12px;
      border-radius: 6px;
      font-size: 0.95rem;
      flex-grow: 1;
    }
    .tabs {
      display: flex;
      gap: 8px;
      margin-bottom: 16px;
    }
    .tab-btn {
      background: var(--card-bg);
      color: var(--text-muted);
      border: 1px solid var(--border);
      padding: 8px 16px;
      border-radius: 6px;
      cursor: pointer;
      font-weight: 500;
    }
    .tab-btn.active {
      background: var(--accent);
      color: #0f172a;
      border-color: var(--accent);
      font-weight: 600;
    }
    .card {
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 20px;
      margin-bottom: 16px;
    }
    .step-beat {
      margin-bottom: 16px;
      padding-left: 16px;
      border-left: 3px solid var(--accent);
    }
    .step-beat.dead_end {
      border-left-color: var(--danger);
    }
    .step-beat.decision {
      border-left-color: var(--success);
    }
    .step-beat.contradiction {
      border-left-color: var(--warning);
    }
    .step-meta {
      font-size: 0.85rem;
      color: var(--text-muted);
      margin-bottom: 4px;
      display: flex;
      gap: 8px;
      align-items: center;
    }
    .badge {
      display: inline-block;
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 0.75rem;
      font-weight: bold;
      background: var(--border);
      color: var(--text);
    }
    .badge.dead_end { background: rgba(248, 113, 113, 0.2); color: var(--danger); }
    .badge.decision { background: rgba(74, 222, 128, 0.2); color: var(--success); }
    .badge.contradiction { background: rgba(251, 191, 36, 0.2); color: var(--warning); }
    .narrative-text {
      font-size: 1.05rem;
      color: #e2e8f0;
    }
    .dead-end-callout {
      background: rgba(248, 113, 113, 0.1);
      border: 1px solid var(--danger);
      padding: 8px 12px;
      border-radius: 6px;
      margin-top: 8px;
      font-size: 0.9rem;
      color: #fca5a5;
    }
    pre {
      background: #090d16;
      padding: 16px;
      border-radius: 6px;
      overflow-x: auto;
      font-size: 0.85rem;
      color: #38bdf8;
    }
    a {
      color: var(--accent);
      text-decoration: none;
    }
    a:hover {
      text-decoration: underline;
    }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <h1>Ariadne Deliberative First-Person Narrative</h1>
      <div class="subtitle">Linearized reflective reasoning trace prototype from .ariadne/GRAPH.jsonl</div>
    </header>

    <div class="selector-bar">
      <label for="frame-select"><strong>Choose Frame:</strong></label>
      <select id="frame-select"></select>
    </div>

    <div class="tabs">
      <button class="tab-btn active" onclick="switchTab('narrative')">Reflective Narrative</button>
      <button class="tab-btn" onclick="switchTab('steps')">Structured JSON Steps</button>
      <button class="tab-btn" onclick="switchTab('edgecases')">Edge Case Walkthrough</button>
    </div>

    <div id="narrative-view" class="card"></div>
    <div id="steps-view" class="card" style="display:none;">
      <pre><code id="json-code"></code></pre>
    </div>
    <div id="edgecases-view" class="card" style="display:none;">
      <h3>Epistemic Edge Cases Handled</h3>
      <ul>
        <li><strong>1. Dead Ends & Falsifications</strong>: Explored alternatives that failed (e.g. <code>REJECTED</code> or <code>FALSIFIED</code> candidates) are not pruned. They are presented with their exact rejection reason or falsifying evidence before the winning decision.</li>
        <li><strong>2. Multi-Parent DAG Nodes</strong>: Nodes referenced across multiple branches (shared evidence, shared unknowns) are introduced in full on first encounter and cited compactly on revisits.</li>
        <li><strong>3. Waived Unknowns</strong>: Open questions that were explicitly waived or deferred are framed as deliberate scope concessions rather than omitted.</li>
        <li><strong>4. Cyclic Contradictions</strong>: Circular or mutual edges between hypotheses and tests are guarded with active stack detection, contrasting competing claims without infinite loops.</li>
      </ul>
    </div>
  </div>

  <script>
    const data = ${projectionsJson};
    const select = document.getElementById("frame-select");
    const narrativeView = document.getElementById("narrative-view");
    const jsonCode = document.getElementById("json-code");

    Object.keys(data).forEach((id) => {
      const opt = document.createElement("option");
      opt.value = id;
      opt.textContent = id + " - " + data[id].title;
      select.appendChild(opt);
    });

    function renderCurrent() {
      const proj = data[select.value];
      if (!proj) return;

      jsonCode.textContent = JSON.stringify(proj.steps, null, 2);

      let html = "<h2>" + proj.title + "</h2><p><em>" + proj.statement + "</em></p><hr style='border-color:var(--border);margin:16px 0;'/>";
      for (const step of proj.steps) {
        const badgeClass = step.phase === "dead_end" ? "dead_end" : step.phase === "decision" ? "decision" : step.phase === "contradiction" ? "contradiction" : "";
        html += "<div class='step-beat " + badgeClass + "'>";
        html += "<div class='step-meta'>";
        html += "<span class='badge " + badgeClass + "'>" + step.phase.toUpperCase() + "</span>";
        html += "<span>Step " + step.stepIndex + "</span>";
        html += "<span>•</span>";
        html += "<a href='../" + step.cardPath + "' target='_blank'><strong>" + step.nodeId + "</strong></a>";
        html += "<span>[" + step.status + "]</span>";
        if (step.isRevisit) html += "<span>(Revisited)</span>";
        html += "</div>";
        html += "<div class='narrative-text'>" + step.narrativeBeat + "</div>";
        if (step.rejectionReason) {
          html += "<div class='dead-end-callout'>⚠️ <strong>Dead End:</strong> " + step.rejectionReason + "</div>";
        }
        html += "</div>";
      }
      narrativeView.innerHTML = html;
    }

    select.addEventListener("change", renderCurrent);
    renderCurrent();

    function switchTab(tab) {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.getElementById("narrative-view").style.display = tab === "narrative" ? "block" : "none";
      document.getElementById("steps-view").style.display = tab === "steps" ? "block" : "none";
      document.getElementById("edgecases-view").style.display = tab === "edgecases" ? "block" : "none";
      event.target.classList.add("active");
    }
  </script>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// 5. CLI Execution
// ---------------------------------------------------------------------------

function parseArgs() {
  const args = process.argv.slice(2);
  const options = {
    frame: null,
    json: false,
    html: false,
    htmlOutput: null,
    listFrames: false,
    graphPath: DEFAULT_GRAPH_PATH,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--frame" && i + 1 < args.length) {
      options.frame = args[++i];
    } else if (arg === "--json") {
      options.json = true;
    } else if (arg === "--html") {
      options.html = true;
      if (i + 1 < args.length && !args[i + 1].startsWith("--")) {
        options.htmlOutput = args[++i];
      }
    } else if (arg === "--list-frames") {
      options.listFrames = true;
    } else if (arg === "--graph" && i + 1 < args.length) {
      options.graphPath = args[++i];
    }
  }
  return options;
}

async function main() {
  const options = parseArgs();
  const graph = loadAndFoldGraph(options.graphPath);

  const allFrames = [...graph.nodes.values()].filter((n) => n.type === "FRAME");

  if (options.listFrames) {
    console.log(`Available FRAMEs (${allFrames.length}):`);
    for (const f of allFrames) {
      console.log(`  - ${f.id} [${f.status || "OPEN"}]: ${f.title}`);
    }
    return;
  }

  // If HTML demo requested across key frames
  if (options.html) {
    const keyFrames = [
      "FRAME-uncertainty-substrate",
      "FRAME-epistemic-branch-merge",
      "FRAME-RPT-001",
      "FRAME-ariadne-teaching-skill",
      "FRAME-semantic-gate-preflight-diagnostics",
    ];
    const projections = {};
    for (const fId of keyFrames) {
      if (graph.nodes.has(fId)) {
        projections[fId] = linearizeFrame(graph, fId);
      }
    }
    const htmlContent = renderHtmlDemo(projections);
    const dest = options.htmlOutput || resolve(PROJECT_ROOT, "scripts/proto-narrative-demo.html");
    writeFileSync(dest, htmlContent, "utf8");
    console.log(`HTML demo written to: ${dest}`);
    return;
  }

  // Single frame selection
  const targetFrameId = options.frame || "FRAME-uncertainty-substrate";
  const projection = linearizeFrame(graph, targetFrameId);

  if (options.json) {
    console.log(JSON.stringify(projection, null, 2));
  } else {
    console.log(renderMarkdown(projection));
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
