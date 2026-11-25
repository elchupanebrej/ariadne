import { createHash } from "node:crypto";
import type { MatrixType } from "../comparison/schemas.js";
import {
  ExportResultSchema,
  type DiffAndLineageVisual,
  type DriftTimelineVisual,
  type ExportFormat,
  type ExportResult,
  type MatrixVisualizer,
  type MetamodelGraphVisual,
  type ViewType,
  type VisualizationPayload,
} from "./schemas.js";

const MATRIX_TITLES: Record<MatrixType, string> = {
  skill_x_skill: "Skill × Skill",
  skill_x_component: "Skill × Component",
  framework_x_component: "Framework × Component",
  framework_x_framework: "Framework × Framework",
  framework_version_x_component: "Framework Version × Component",
  framework_version_x_framework_version: "Framework Version × Framework Version",
};

function escapeXml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function svgDocument(viewBox: string, width: number, height: number, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${width}" height="${height}" role="img">${body}</svg>`;
}

export function renderMetamodelGraphSVG(view: MetamodelGraphVisual): string {
  const width = Math.max(800, view.bounds.max_x - view.bounds.min_x);
  const height = Math.max(600, view.bounds.max_y - view.bounds.min_y);
  const nodes = new Map(view.nodes.map((node) => [node.id, node]));
  const edgeMarkup = view.edges.map((edge) => {
    const source = nodes.get(edge.source);
    const target = nodes.get(edge.target);
    if (!source || !target) return "";
    return `<line class="graph-edge" data-source="${escapeXml(edge.source)}" data-target="${escapeXml(edge.target)}" x1="${source.x}" y1="${source.y}" x2="${target.x}" y2="${target.y}" stroke="${escapeXml(edge.stroke)}" stroke-width="${edge.weight}"${edge.dasharray ? ` stroke-dasharray="${escapeXml(edge.dasharray)}"` : ""}><title>${escapeXml(edge.relationship_kind)}: ${escapeXml(source.label)} → ${escapeXml(target.label)}</title></line>`;
  }).join("");
  const nodeMarkup = view.nodes.map((node) => `<g class="graph-node" data-node-id="${escapeXml(node.id)}" data-basis="${escapeXml(node.basis_dimension ?? "")}" data-label="${escapeXml(node.label)}" transform="translate(${node.x} ${node.y})" role="button" tabindex="0"><title>${escapeXml(node.label)} (${node.entity_type}${node.basis_dimension ? `, ${escapeXml(node.basis_dimension)}` : ""}); in ${node.in_degree}, out ${node.out_degree}</title><circle r="${node.radius}" fill="${escapeXml(node.color)}" stroke="#fff" stroke-width="2"/><text y="${node.radius + 15}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="11" fill="#0f172a">${escapeXml(node.label.slice(0, 28))}</text></g>`).join("");
  const body = `<title>${escapeXml(view.title)}</title><rect x="${view.bounds.min_x}" y="${view.bounds.min_y}" width="${width}" height="${height}" fill="#f8fafc"/><g class="edges">${edgeMarkup}</g><g class="nodes">${nodeMarkup}</g>`;
  return svgDocument(`${view.bounds.min_x} ${view.bounds.min_y} ${width} ${height}`, width, height, body);
}

export function renderMatrixVisualizerSVG(view: MatrixVisualizer, matrixType: MatrixType = view.active_matrix): string {
  const matrix = view.matrices[matrixType];
  const cellSize = 38;
  const margin = { top: 110, left: 170, right: 30, bottom: 40 };
  const width = margin.left + Math.max(1, matrix.col_headers.length) * cellSize + margin.right;
  const height = margin.top + Math.max(1, matrix.row_headers.length) * cellSize + margin.bottom;
  const cellByPair = new Map(matrix.cells.map((cell) => [`${cell.row_id}\u0000${cell.col_id}`, cell]));
  const cells = matrix.row_headers.flatMap((rowId, rowIndex) => matrix.col_headers.flatMap((colId, colIndex) => {
    const cell = cellByPair.get(`${rowId}\u0000${colId}`);
    if (!cell) return [];
    const x = margin.left + colIndex * cellSize;
    const y = margin.top + rowIndex * cellSize;
    return [`<g transform="translate(${x} ${y})"><title>${escapeXml(cell.row_label)} versus ${escapeXml(cell.col_label)}: ${(cell.composite_overlap * 100).toFixed(1)}%, ${cell.overlap_band}; component ${(cell.component_overlap * 100).toFixed(1)}%, structural ${(cell.structural_overlap * 100).toFixed(1)}%, behavioral ${(cell.behavioral_overlap * 100).toFixed(1)}%</title><rect width="${cellSize - 3}" height="${cellSize - 3}" rx="3" fill="${escapeXml(cell.color)}"/><text x="${(cellSize - 3) / 2}" y="${cellSize / 2 + 3}" text-anchor="middle" font-family="monospace" font-size="10" fill="#fff">${Math.round(cell.composite_overlap * 100)}</text></g>`];
  })).join("");
  const rowLabels = matrix.row_headers.map((id, index) => `<text x="${margin.left - 8}" y="${margin.top + index * cellSize + 22}" text-anchor="end" font-family="system-ui,sans-serif" font-size="10" fill="#334155">${escapeXml(shortLabel(id))}</text>`).join("");
  const columnLabels = matrix.col_headers.map((id, index) => {
    const x = margin.left + index * cellSize + cellSize / 2;
    const y = margin.top - 8;
    return `<text x="${x}" y="${y}" transform="rotate(-45 ${x} ${y})" text-anchor="start" font-family="system-ui,sans-serif" font-size="10" fill="#334155">${escapeXml(shortLabel(id))}</text>`;
  }).join("");
  const body = `<title>${escapeXml(matrix.title)}</title><rect width="${width}" height="${height}" fill="#fff"/><text x="${width / 2}" y="32" text-anchor="middle" font-family="system-ui,sans-serif" font-size="17" font-weight="bold" fill="#0f172a">${escapeXml(MATRIX_TITLES[matrixType].toUpperCase())}</text><text x="${width / 2}" y="56" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" fill="#475569">Density ${(matrix.density * 100).toFixed(1)}% · Mean diagnostic overlap ${(matrix.mean_overlap * 100).toFixed(1)}%</text><g class="row-labels">${rowLabels}</g><g class="column-labels">${columnLabels}</g><g class="cells">${cells}</g>`;
  return svgDocument(`0 0 ${width} ${height}`, width, height, body);
}

export function renderDriftTimelineSVG(view: DriftTimelineVisual): string {
  const stepWidth = 175;
  const margin = { left: 80, right: 60, top: 88, bottom: 80 };
  const width = Math.max(600, margin.left + Math.max(1, view.transitions.length - 1) * stepWidth + margin.right + 80);
  const height = 340;
  const lineY = 170;
  const markers = view.transitions.map((transition, index) => {
    const x = margin.left + index * stepWidth;
    const tags = transition.drift_categories.slice(0, 3).map((category, tagIndex) => `<text x="${x}" y="${lineY + 55 + tagIndex * 14}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="9" fill="#334155">${escapeXml(category)}</text>`).join("");
    return `<g data-timeline-severity="${escapeXml(transition.severity)}"><title>${escapeXml(transition.summary)}</title><circle cx="${x}" cy="${lineY}" r="13" fill="${escapeXml(transition.severity_color)}" stroke="#fff" stroke-width="2"/><text x="${x}" y="${lineY - 28}" text-anchor="middle" font-family="monospace" font-size="11" font-weight="bold" fill="#0f172a">${escapeXml(transition.to_sha.slice(0, 8))}</text><text x="${x}" y="${lineY + 36}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="10" fill="#475569">${escapeXml(transition.severity.toUpperCase())}</text>${tags}</g>`;
  }).join("");
  const body = `<title>${escapeXml(view.title)}</title><rect width="${width}" height="${height}" fill="#f8fafc"/><text x="${width / 2}" y="34" text-anchor="middle" font-family="system-ui,sans-serif" font-size="17" font-weight="bold" fill="#0f172a">${escapeXml(view.title)}</text><line x1="${margin.left - 30}" y1="${lineY}" x2="${width - margin.right}" y2="${lineY}" stroke="#cbd5e1" stroke-width="4"/>${markers || `<text x="${width / 2}" y="${lineY + 5}" text-anchor="middle" font-family="system-ui,sans-serif" fill="#64748b">No recorded drift transitions</text>`}`;
  return svgDocument(`0 0 ${width} ${height}`, width, height, body);
}

export function renderDriftVelocitySVG(view: DriftTimelineVisual): string {
  const width = Math.max(480, 80 + view.transitions.length * 72);
  const height = 190;
  const chartTop = 42;
  const chartBottom = 142;
  const maxCount = Math.max(1, ...view.transitions.map((transition) => transition.drift_categories.length));
  const bars = view.transitions.map((transition, index) => {
    const count = transition.drift_categories.length;
    const barHeight = (count / maxCount) * (chartBottom - chartTop);
    const x = 56 + index * 72;
    const y = chartBottom - barHeight;
    return `<g data-velocity-bar="${escapeXml(transition.to_sha)}"><title>${escapeXml(transition.to_sha.slice(0, 8))}: ${count} drift categories</title><rect x="${x}" y="${y}" width="38" height="${barHeight}" rx="4" fill="${escapeXml(transition.severity_color)}"/><text x="${x + 19}" y="${chartBottom + 18}" text-anchor="middle" font-family="monospace" font-size="9" fill="#334155">${escapeXml(transition.to_sha.slice(0, 7))}</text><text x="${x + 19}" y="${Math.max(chartTop - 5, y - 6)}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="10" fill="#0f172a">${count}</text></g>`;
  }).join("");
  const body = `<title>Drift velocity by commit transition</title><rect width="${width}" height="${height}" fill="#fff"/><text x="${width / 2}" y="22" text-anchor="middle" font-family="system-ui,sans-serif" font-size="14" font-weight="bold" fill="#0f172a">Aggregate drift velocity · categories per transition</text><line x1="42" y1="${chartBottom}" x2="${width - 24}" y2="${chartBottom}" stroke="#94a3b8"/>${bars || `<text x="${width / 2}" y="94" text-anchor="middle" font-family="system-ui,sans-serif" fill="#64748b">No recorded drift transitions</text>`}`;
  return svgDocument(`0 0 ${width} ${height}`, width, height, `<g id="drift-velocity-chart">${body}</g>`);
}

export function renderLineageDAGSVG(view: DiffAndLineageVisual): string {
  const dag = view.lineage_dag;
  const width = Math.max(800, ...dag.nodes.map((node) => node.x + 150));
  const height = Math.max(420, ...dag.nodes.map((node) => node.y + 105));
  const nodeMap = new Map(dag.nodes.map((node) => [node.id, node]));
  const edges = dag.edges.map((edge) => {
    const from = nodeMap.get(edge.from_node);
    const to = nodeMap.get(edge.to_node);
    if (!from || !to) return "";
    return `<line x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}" stroke="#64748b" stroke-width="2" marker-end="url(#lineage-arrow)"><title>${escapeXml(edge.event_type)} (${(edge.confidence * 100).toFixed(0)}%)</title></line>`;
  }).join("");
  const nodes = dag.nodes.map((node) => `<g transform="translate(${node.x} ${node.y})"><title>${escapeXml(node.entity_id)} · ${escapeXml(node.lifecycle_state)} · ${escapeXml(node.commit_sha)}</title><rect x="-65" y="-20" width="130" height="40" rx="7" fill="${escapeXml(node.color)}" stroke="#fff" stroke-width="2"/><text text-anchor="middle" y="4" font-family="system-ui,sans-serif" font-size="11" fill="#fff">${escapeXml(node.label.slice(0, 20))}</text><text text-anchor="middle" y="34" font-family="system-ui,sans-serif" font-size="9" fill="#475569">${escapeXml(node.lifecycle_state)}</text></g>`).join("");
  const body = `<title>Entity Lineage DAG</title><defs><marker id="lineage-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b"/></marker></defs><rect width="${width}" height="${height}" fill="#fff"/><text x="${width / 2}" y="30" text-anchor="middle" font-family="system-ui,sans-serif" font-size="16" font-weight="bold" fill="#0f172a">Entity Lineage DAG · ${dag.total_events} events</text><g class="lineage-edges">${edges}</g><g class="lineage-nodes">${nodes}</g>`;
  return svgDocument(`0 0 ${width} ${height}`, width, height, body);
}

export function generateSelfContainedHTMLReport(payload: VisualizationPayload): string {
  const matrixView = payload.matrix_visualizer;
  const matrices = Object.entries(matrixView.matrices).map(([key, matrix]) => {
    const matrixType = key as MatrixType;
    const rows = matrix.row_headers.map((rowId) => {
      const cells = matrix.col_headers.map((colId) => {
        const cellIndex = matrix.cells.findIndex((cell) => cell.row_id === rowId && cell.col_id === colId);
        const cell = cellIndex >= 0 ? matrix.cells[cellIndex] : undefined;
        if (!cell) return "<td><span class=\"empty-cell\">·</span></td>";
        const label = `${cell.row_label} vs ${cell.col_label}: ${(cell.composite_overlap * 100).toFixed(1)}% ${cell.overlap_band}`;
        return `<td><button type="button" class="heat-cell" style="--cell-color:${escapeHtml(cell.color)}" aria-label="${escapeHtml(label)}" data-matrix-cell="" data-matrix="${matrixType}" data-cell="${cellIndex}">${Math.round(cell.composite_overlap * 100)}</button></td>`;
      }).join("");
      return `<tr><th scope="row">${escapeHtml(shortLabel(rowId))}</th>${cells}</tr>`;
    }).join("");
    const columns = matrix.col_headers.map((id) => `<th scope="col">${escapeHtml(shortLabel(id))}</th>`).join("");
    return `<div class="matrix-table" data-matrix-table="${matrixType}"${matrixType === matrixView.active_matrix ? "" : " hidden"}><p class="matrix-stats">Density ${(matrix.density * 100).toFixed(1)}% · Mean diagnostic overlap ${(matrix.mean_overlap * 100).toFixed(1)}%</p><div class="table-scroll"><table><thead><tr><th></th>${columns}</tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }).join("");
  const diffLines = payload.lineage_diff.textual_diff.diff_lines.map((line) => `<span class="diff-${line.type}"><span class="line-number">${line.line_num ?? ""}</span>${escapeHtml(line.text)}</span>`).join("\n") || "<span class=\"empty-cell\">No textual changes recorded.</span>";
  const normativeDeltas = payload.lineage_diff.normative_deltas.map((delta) => `<li class="normative-delta" data-binding="${delta.is_binding_violation}"><strong>${escapeHtml(delta.keyword)} · ${escapeHtml(delta.change_type)}</strong><span>${escapeHtml(delta.entity_id)}</span><p>${escapeHtml(delta.previous_clause ?? "∅")} → ${escapeHtml(delta.current_clause ?? "∅")}</p></li>`).join("") || "<li class=\"empty-cell\">No normative changes recorded.</li>";
  const embeddedJson = JSON.stringify(payload).replaceAll("<", "\\u003c").replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029");
  const script = `const payload = JSON.parse(document.getElementById("ariadne-metis-data").textContent);\nfor (const button of document.querySelectorAll("[data-tab]")) { button.addEventListener("click", () => { for (const tab of document.querySelectorAll("[data-tab]")) { tab.setAttribute("aria-selected", String(tab === button)); } for (const panel of document.querySelectorAll("[data-panel]")) { panel.hidden = panel.dataset.panel !== button.dataset.tab; } }); }\nconst graphFilter = document.getElementById("graph-filter"); const graphNodes = [...document.querySelectorAll(".graph-node")]; const graphEdges = [...document.querySelectorAll(".graph-edge")]; let focusedNode = null;\nfunction updateGraph() { const query = graphFilter.value.trim().toLowerCase(); const matches = graphNodes.filter((node) => !query || (node.dataset.label + " " + node.dataset.basis).toLowerCase().includes(query)); const visibleIds = new Set(focusedNode ? [] : matches.map((node) => node.dataset.nodeId)); if (focusedNode && matches.some((node) => node.dataset.nodeId === focusedNode)) { visibleIds.add(focusedNode); for (const edge of graphEdges) { if (edge.dataset.source === focusedNode || edge.dataset.target === focusedNode) { visibleIds.add(edge.dataset.source); visibleIds.add(edge.dataset.target); } } } for (const node of graphNodes) node.style.display = visibleIds.has(node.dataset.nodeId) ? "" : "none"; for (const edge of graphEdges) edge.style.display = visibleIds.has(edge.dataset.source) && visibleIds.has(edge.dataset.target) ? "" : "none"; }\ngraphFilter.addEventListener("input", updateGraph); for (const node of graphNodes) { node.addEventListener("click", () => { focusedNode = focusedNode === node.dataset.nodeId ? null : node.dataset.nodeId; updateGraph(); }); node.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); node.click(); } }); }\nconst matrixSelect = document.getElementById("matrix-select");\nfunction showMatrix(type) { for (const table of document.querySelectorAll("[data-matrix-table]")) table.hidden = table.dataset.matrixTable !== type; }\nmatrixSelect.addEventListener("change", () => showMatrix(matrixSelect.value));\nfor (const cellButton of document.querySelectorAll("[data-matrix-cell]")) { cellButton.addEventListener("click", () => { const matrix = payload.matrix_visualizer.matrices[cellButton.dataset.matrix]; const cell = matrix.cells[Number(cellButton.dataset.cell)]; document.getElementById("matrix-detail").textContent = JSON.stringify({ source: cell.row_label, target: cell.col_label, composite: cell.composite_overlap, component: cell.component_overlap, structural: cell.structural_overlap, behavioral: cell.behavioral_overlap, overlap_band: cell.overlap_band, ...cell.drilldown_summary }, null, 2); }); }\nconst severityFilter = document.getElementById("severity-filter");\nseverityFilter.addEventListener("change", () => { for (const event of document.querySelectorAll("[data-timeline-severity]")) event.style.display = severityFilter.value === "all" || event.dataset.timelineSeverity === severityFilter.value ? "" : "none"; });`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Universal Agent Harness · Ariadne Metis</title>
<style>
:root{color-scheme:light;--ink:#172033;--muted:#596579;--surface:#fff;--canvas:#f1f5f9;--line:#d7dee8;--accent:#315ed5}*{box-sizing:border-box}body{margin:0;background:var(--canvas);color:var(--ink);font:15px/1.5 system-ui,sans-serif}header,main{max-width:1440px;margin:auto;padding:24px}header{display:flex;justify-content:space-between;gap:24px;border-bottom:1px solid var(--line)}h1{font-size:1.5rem;margin:0 0 8px}.meta,.subtle{color:var(--muted);font-size:.88rem}.tabs{display:flex;gap:8px;flex-wrap:wrap;padding:0 24px;margin:20px auto;max-width:1440px}.tabs button,select{border:1px solid var(--line);border-radius:6px;background:var(--surface);padding:9px 12px;color:var(--ink);cursor:pointer}.tabs button[aria-selected=true]{background:var(--accent);color:white}.panel{max-width:1440px;margin:0 auto 24px;padding:20px;background:var(--surface);border:1px solid var(--line);border-radius:10px;overflow:auto}.panel h2{margin-top:0}.chart{overflow:auto;background:#fff;padding:12px;border:1px solid var(--line);border-radius:8px}.chart svg{display:block;max-width:100%;height:auto}.matrix-toolbar{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.matrix-stats{color:var(--muted)}.table-scroll{overflow:auto}table{border-collapse:separate;border-spacing:4px}th{font-size:12px;text-align:center;padding:4px;max-width:140px;overflow-wrap:anywhere}.heat-cell{width:48px;height:38px;border:0;border-radius:5px;color:#fff;background:var(--cell-color);font-weight:700;cursor:pointer}.heat-cell:hover,.heat-cell:focus{outline:3px solid #172033;outline-offset:1px}.empty-cell{color:var(--muted)}#matrix-detail{white-space:pre-wrap;background:#f8fafc;border:1px solid var(--line);border-radius:6px;padding:12px;min-height:48px}.split{display:grid;grid-template-columns:1fr 1fr;gap:18px}.diff{white-space:pre-wrap;overflow:auto;padding:12px;background:#101827;color:#edf2f7;border-radius:6px}.diff-add{display:block;color:#9df2bb}.diff-delete{display:block;color:#ffaaaa}.diff-context{display:block;color:#cbd5e1}.line-number{display:inline-block;min-width:34px;color:#8491a5}.normative-delta{list-style:none;padding:12px;margin:8px 0;border-left:4px solid #dd4455;background:#fff7f7}.normative-delta p{margin:5px 0 0;color:var(--muted)}.normative-delta span{margin-left:10px;color:var(--muted);font-size:.85rem}[hidden]{display:none!important}@media(max-width:800px){header{display:block}.split{grid-template-columns:1fr}main,header{padding:16px}}
</style></head><body>
<header><div><h1>Universal Agent Harness · Ariadne Metis</h1><div class="meta">Metamodel ${escapeHtml(payload.source_context.metamodel_version)} · Basis ${escapeHtml(payload.source_context.basis_version)} · Generated ${escapeHtml(payload.generated_at)}</div></div><div class="meta">${escapeHtml(payload.source_context.framework_a)} ↔ ${escapeHtml(payload.source_context.framework_b)}</div></header>
<nav class="tabs" aria-label="Visualization views"><button type="button" data-tab="graph" aria-selected="true">1 · Basis graph</button><button type="button" data-tab="matrix" aria-selected="false">2 · Comparison matrices</button><button type="button" data-tab="timeline" aria-selected="false">3 · Drift timeline</button><button type="button" data-tab="diff" aria-selected="false">4 · Diff and lineage</button></nav>
<main>
<section id="tab-graph" class="panel" data-panel="graph"><h2>${escapeHtml(payload.metamodel_graph.title)}</h2><p class="subtle">${payload.metamodel_graph.nodes.length} nodes · ${payload.metamodel_graph.edges.length} relationships</p><div class="matrix-toolbar"><label for="graph-filter">Filter nodes</label><input id="graph-filter" type="search" placeholder="Name or basis dimension"><span class="subtle">Select a node to focus its immediate neighborhood.</span></div><div class="chart">${renderMetamodelGraphSVG(payload.metamodel_graph)}</div></section>
<section id="tab-matrix" class="panel" data-panel="matrix" hidden><h2>${escapeHtml(matrixView.title)}</h2><p>${escapeHtml(matrixView.description)}</p><div class="matrix-toolbar"><label for="matrix-select">Permutation</label><select id="matrix-select">${Object.keys(matrixView.matrices).map((key) => `<option value="${key}"${key === matrixView.active_matrix ? " selected" : ""}>${escapeHtml(MATRIX_TITLES[key as MatrixType])}</option>`).join("")}</select></div>${matrices}<h3>Cell drill-down</h3><pre id="matrix-detail" aria-live="polite">Select a cell to inspect its component, structural, behavioral, and basis details.</pre></section>
<section id="tab-timeline" class="panel" data-panel="timeline" hidden><h2>${escapeHtml(payload.drift_timeline.title)}</h2><p>${escapeHtml(payload.drift_timeline.description)}</p><div class="matrix-toolbar"><label for="severity-filter">Severity</label><select id="severity-filter"><option value="all">All</option><option value="benign">Benign</option><option value="warning">Warning</option><option value="breaking">Breaking</option></select></div><div class="chart">${renderDriftTimelineSVG(payload.drift_timeline)}</div><h3>Aggregate drift velocity</h3><p class="subtle">Count of detected drift categories per commit transition.</p><div class="chart">${renderDriftVelocitySVG(payload.drift_timeline)}</div></section>
<section id="tab-diff" class="panel" data-panel="diff" hidden><h2>${escapeHtml(payload.lineage_diff.title)}</h2><div class="split"><div><h3>${escapeHtml(payload.lineage_diff.textual_diff.left_title)} → ${escapeHtml(payload.lineage_diff.textual_diff.right_title)}</h3><pre class="diff">${diffLines}</pre><h3>Normative RFC 2119 shifts</h3><ul>${normativeDeltas}</ul></div><div><h3>Entity lineage · ${payload.lineage_diff.lineage_dag.total_events} events</h3><div class="chart">${renderLineageDAGSVG(payload.lineage_diff)}</div></div></div></section>
</main><script id="ariadne-metis-data" type="application/json">${embeddedJson}</script><script>${script}</script></body></html>`;
}

export function renderTerminalTUI(payload: VisualizationPayload, viewType: ViewType = "matrix_visualizer"): string {
  const ansi = { reset: "\x1b[0m", bold: "\x1b[1m", cyan: "\x1b[36m", green: "\x1b[32m", yellow: "\x1b[33m", red: "\x1b[31m", magenta: "\x1b[35m", dim: "\x1b[2m" };
  if (viewType === "matrix_visualizer") {
    const matrix = payload.matrix_visualizer.matrices[payload.matrix_visualizer.active_matrix];
    const columns = matrix.col_headers.map((id) => shortLabel(id).slice(0, 11).padEnd(11));
    const cells = new Map(matrix.cells.map((cell) => [`${cell.row_id}\u0000${cell.col_id}`, cell]));
    const lines = [`${ansi.bold}${ansi.cyan}UNIVERSAL AGENT HARNESS · ${terminalText(matrix.title)}${ansi.reset}`, `Density: ${(matrix.density * 100).toFixed(1)}% · Mean Diagnostic Overlap: ${(matrix.mean_overlap * 100).toFixed(1)}%`, "", `${" ".repeat(18)}${columns.join(" ")}`, "─".repeat(18 + columns.length * 12)];
    for (const rowId of matrix.row_headers) {
      const row = matrix.col_headers.map((colId) => {
        const cell = cells.get(`${rowId}\u0000${colId}`);
        if (!cell) return "     ·      ";
        const color = cell.composite_overlap >= 0.85 ? ansi.green : cell.composite_overlap >= 0.5 ? ansi.yellow : ansi.dim;
        return `${color}${String(Math.round(cell.composite_overlap * 100)).padStart(3)}% ${cell.overlap_band.slice(0, 3).padEnd(3)}${ansi.reset}`;
      });
      lines.push(`${terminalText(shortLabel(rowId).slice(0, 16).padEnd(16))} │ ${row.join(" ")}`);
    }
    return lines.join("\n");
  }
  if (viewType === "metamodel_graph") {
    const graph = payload.metamodel_graph;
    const lines = [`${ansi.bold}${ansi.cyan}METAMODEL GRAPH EXPLORER${ansi.reset}`, `Nodes: ${graph.nodes.length} · Edges: ${graph.edges.length}`, "", `${ansi.bold}Basis Dimensions Breakdown${ansi.reset}`];
    for (const [dimension, count] of Object.entries(graph.basis_distribution)) lines.push(`  ${ansi.magenta}${dimension.padEnd(14)}${ansi.reset} ${count}`);
    lines.push("", `${ansi.bold}Relationship Kinds Breakdown${ansi.reset}`);
    for (const [kind, count] of Object.entries(graph.relationship_distribution)) if (count > 0) lines.push(`  ${kind.padEnd(18)} ${count}`);
    lines.push("", "Highest degree nodes:");
    for (const node of [...graph.nodes].sort((a, b) => b.in_degree + b.out_degree - a.in_degree - a.out_degree).slice(0, 8)) {
      lines.push(`  ${terminalText(node.label)} · in ${node.in_degree}, out ${node.out_degree} ${"●".repeat(Math.min(8, node.in_degree + node.out_degree))}`);
    }
    return lines.join("\n");
  }
  if (viewType === "drift_timeline") {
    const timeline = payload.drift_timeline;
    const lines = [`${ansi.bold}${ansi.cyan}HISTORICAL EVOLUTION DRIFT TIMELINE${ansi.reset}`, `Transitions: ${timeline.transitions.length}`, ""];
    for (const transition of timeline.transitions) {
      const color = transition.severity === "breaking" ? ansi.red : transition.severity === "warning" ? ansi.yellow : ansi.green;
      lines.push(`${color}${transition.severity.toUpperCase().padEnd(8)}${ansi.reset} ${transition.from_sha.slice(0, 8)} → ${transition.to_sha.slice(0, 8)}`);
      lines.push(`  ${terminalText(transition.drift_categories.join(", ")) || "No drift"}`);
      lines.push(`  ${terminalText(transition.summary)}`);
    }
    return lines.join("\n");
  }
  const diff = payload.lineage_diff;
  const lines = [`${ansi.bold}${ansi.cyan}SEMANTIC DIFF & LINEAGE DAG VIEWER${ansi.reset}`, "", `${ansi.bold}Normative RFC 2119 Deltas${ansi.reset}`];
  if (diff.normative_deltas.length === 0) lines.push("  No normative changes recorded.");
  for (const delta of diff.normative_deltas) {
    const color = delta.is_binding_violation ? ansi.red : ansi.yellow;
    lines.push(`  ${color}${delta.keyword} [${delta.change_type}]${ansi.reset} · ${terminalText(delta.entity_id)}`);
    if (delta.previous_clause) lines.push(`    − ${terminalText(delta.previous_clause)}`);
    if (delta.current_clause) lines.push(`    + ${terminalText(delta.current_clause)}`);
  }
  lines.push("", `${ansi.bold}Lineage lifecycle events (${diff.lineage_dag.total_events})${ansi.reset}`);
  for (const [event, count] of Object.entries(diff.lineage_dag.event_distribution)) if (count > 0) lines.push(`  ${event.padEnd(14)} ${count}`);
  return lines.join("\n");
}

export function exportVisualization(payload: VisualizationPayload, viewType: ViewType, format: ExportFormat): ExportResult {
  let content: string;
  let mimeType: string;
  if (format === "html") {
    content = generateSelfContainedHTMLReport(payload);
    mimeType = "text/html";
  } else if (format === "json") {
    content = JSON.stringify(payload, null, 2);
    mimeType = "application/json";
  } else if (format === "terminal") {
    content = renderTerminalTUI(payload, viewType);
    mimeType = "text/plain";
  } else {
    content = viewType === "metamodel_graph" ? renderMetamodelGraphSVG(payload.metamodel_graph)
      : viewType === "matrix_visualizer" ? renderMatrixVisualizerSVG(payload.matrix_visualizer)
        : viewType === "drift_timeline" ? renderDriftTimelineSVG(payload.drift_timeline)
          : renderLineageDAGSVG(payload.lineage_diff);
    mimeType = "image/svg+xml";
  }
  return ExportResultSchema.parse({
    view_type: viewType,
    format,
    content,
    mime_type: mimeType,
    size_bytes: Buffer.byteLength(content, "utf8"),
    sha256: createHash("sha256").update(content, "utf8").digest("hex"),
  });
}

function shortLabel(id: string): string {
  return id.replace(/^(?:skill|comp|fmk-ver|fmk):/, "");
}

function terminalText(text: string): string {
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, "");
}
