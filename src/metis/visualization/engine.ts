import {
  BASIS_VERSION,
  METAMODEL_VERSION,
  BASIS_DIMENSIONS,
  RELATIONSHIP_KINDS,
  type BasisDimension,
  type CanonicalIRDocument,
  type RelationshipKind,
} from "../metamodel/schema.js";
import { DRIFT_CATEGORIES, DRIFT_SEVERITIES, ENTITY_LINEAGE_TYPES, MATRIX_TYPES, overlapBand, type CommitTransitionDrift, type ComparisonMatrix, type DriftCategory, type DriftSeverity, type EntityLineageGraph, type EntityLineageType, type MatrixType, type NormativeChangeType, type SemanticDiffResult } from "../comparison/schemas.js";
import {
  OVERLAP_BAND_COLORS,
  BASIS_COLOR_PALETTE,
  DRIFT_SEVERITY_COLORS,
  DiffAndLineageVisualSchema,
  DriftTimelineVisualSchema,
  MatrixVisualizerSchema,
  MetamodelGraphVisualSchema,
  RELATIONSHIP_VISUAL_META,
  VisualizationPayloadSchema,
  type GraphEdgeVisual,
  type GraphNodeVisual,
  type DriftTimelineVisual,
  type DiffAndLineageVisual,
  type MatrixVisualizer,
  type MetamodelGraphVisual,
  type VisualizationPayload,
} from "./schemas.js";

/** Builds a stable, basis-colored graph and computes directed degree centrality. */
export function buildMetamodelGraphView(
  document: CanonicalIRDocument,
  title = "Metamodel Graph Explorer",
  description = "Structural and behavioral topology across basis dimensions and typed relationships",
): MetamodelGraphVisual {
  const centerX = 500;
  const centerY = 400;
  const nodes: GraphNodeVisual[] = [];
  const edges: GraphEdgeVisual[] = [];
  const basisDistribution = Object.fromEntries(BASIS_DIMENSIONS.map((dimension) => [dimension, 0])) as Record<BasisDimension, number>;
  const componentsByDimension = new Map<BasisDimension, number>(BASIS_DIMENSIONS.map((dimension) => [dimension, 0]));
  const relationshipDistribution = Object.fromEntries(RELATIONSHIP_KINDS.map((kind) => [kind, 0])) as Record<RelationshipKind, number>;

  const skills = [...document.skills].sort((left, right) => left.id.localeCompare(right.id));
  skills.forEach((skill, index) => {
    const angle = (2 * Math.PI * index) / Math.max(skills.length, 1) - Math.PI / 2;
    nodes.push({
      id: skill.id,
      label: skill.name,
      entity_type: "skill",
      basis_dimension: null,
      color: "#1E293B",
      radius: 12,
      x: Math.round(centerX + 110 * Math.cos(angle)),
      y: Math.round(centerY + 110 * Math.sin(angle)),
      in_degree: 0,
      out_degree: 0,
      metadata: { slug: skill.slug, framework_id: skill.framework_id },
    });
  });

  const components = [...document.component_definitions].sort((left, right) => {
    const basisOrder = BASIS_DIMENSIONS.indexOf(left.dimension) - BASIS_DIMENSIONS.indexOf(right.dimension);
    return basisOrder || left.id.localeCompare(right.id);
  });
  for (const component of components) componentsByDimension.set(component.dimension, (componentsByDimension.get(component.dimension) ?? 0) + 1);
  const withinDimensionIndex = new Map<BasisDimension, number>();
  components.forEach((component) => {
    const dimensionIndex = BASIS_DIMENSIONS.indexOf(component.dimension);
    const index = withinDimensionIndex.get(component.dimension) ?? 0;
    withinDimensionIndex.set(component.dimension, index + 1);
    basisDistribution[component.dimension] += 1;
    const groupCount = componentsByDimension.get(component.dimension) ?? 1;
    const sector = (2 * Math.PI * dimensionIndex) / BASIS_DIMENSIONS.length - Math.PI / 2;
    const spread = Math.min(0.7, Math.max(0.16, groupCount * 0.045));
    const offset = groupCount <= 1 ? 0 : ((index / (groupCount - 1)) - 0.5) * spread;
    const angle = sector + offset;
    const radius = 245 + (Math.floor(index / 12) * 48);
    nodes.push({
      id: component.id,
      label: component.name,
      entity_type: "component",
      basis_dimension: component.dimension,
      color: BASIS_COLOR_PALETTE[component.dimension],
      radius: 9,
      x: Math.round(centerX + radius * Math.cos(angle)),
      y: Math.round(centerY + radius * Math.sin(angle)),
      in_degree: 0,
      out_degree: 0,
      metadata: {
        dimension: component.dimension,
        description: component.description,
        provenance_file: component.provenance.file_path,
      },
    });
  });

  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const addEdge = (id: string, source: string, target: string, kind: RelationshipKind): void => {
    const sourceNode = nodeById.get(source);
    const targetNode = nodeById.get(target);
    if (!sourceNode || !targetNode) return;
    const visual = RELATIONSHIP_VISUAL_META[kind];
    edges.push({
      id,
      source,
      target,
      relationship_kind: kind,
      stroke: visual.stroke,
      ...(visual.dasharray ? { dasharray: visual.dasharray } : {}),
      weight: 1,
      category: visual.category,
    });
    sourceNode.out_degree += 1;
    targetNode.in_degree += 1;
    relationshipDistribution[kind] += 1;
  };

  const skillVersions = [...document.skill_versions].sort((left, right) => left.id.localeCompare(right.id));
  for (const skillVersion of skillVersions) {
    if (!nodeById.has(skillVersion.skill_id)) continue;
    for (const componentId of [...skillVersion.component_ids].sort()) {
      addEdge(`edge:${skillVersion.skill_id}:composes:${componentId}`, skillVersion.skill_id, componentId, "composes");
    }
  }
  for (const relationship of [...document.relationships].sort((left, right) => left.id.localeCompare(right.id))) {
    addEdge(relationship.id, relationship.source_id, relationship.target_id, relationship.kind);
  }

  for (const node of nodes) {
    node.radius = 8 + Math.min(8, Math.round(Math.sqrt(node.in_degree + node.out_degree) * 2));
  }
  const padding = 45;
  const bounds = nodes.length === 0
    ? { min_x: 0, max_x: 800, min_y: 0, max_y: 600 }
    : {
      min_x: Math.min(...nodes.map((node) => Math.min(node.x - node.radius, node.x - Math.min(node.label.length, 28) * 3.3))) - padding,
      max_x: Math.max(...nodes.map((node) => Math.max(node.x + node.radius, node.x + Math.min(node.label.length, 28) * 3.3))) + padding,
      min_y: Math.min(...nodes.map((node) => node.y - node.radius)) - padding,
      max_y: Math.max(...nodes.map((node) => node.y + node.radius + 28)) + padding,
    };

  return MetamodelGraphVisualSchema.parse({
    view_type: "metamodel_graph",
    title,
    description,
    nodes,
    edges,
    basis_distribution: basisDistribution,
    relationship_distribution: relationshipDistribution,
    bounds,
  });
}

/** Builds six comparison grids and preserves the score breakdown for cell inspection. */
export function buildMatrixVisualizerView(
  matrices: Record<MatrixType, ComparisonMatrix>,
  activeMatrix: MatrixType = "skill_x_skill",
): MatrixVisualizer {
  const visualMatrices = Object.fromEntries(MATRIX_TYPES.map((matrixType) => {
    const matrix = matrices[matrixType];
    const cells = matrix.cells.map((cell) => ({
      row_id: cell.source_id,
      col_id: cell.target_id,
      row_label: displayEntityId(cell.source_id),
      col_label: displayEntityId(cell.target_id),
      composite_overlap: cell.diagnostic_overlap,
      component_overlap: cell.component_overlap,
      structural_overlap: cell.structural_overlap,
      behavioral_overlap: cell.behavioral_overlap,
      overlap_band: overlapBand(cell.diagnostic_overlap),
      color: OVERLAP_BAND_COLORS[overlapBand(cell.diagnostic_overlap)],
      drilldown_summary: {
        basis_overlap: cell.basis_overlap,
        missing_in_target: [...new Set(cell.differences.flatMap((difference) =>
          difference.type === "missing_in_target" && difference.dimension ? [difference.dimension] : []
        ))],
        key_differences: cell.differences.map((difference) => difference.description),
        trace_alignment_passed: cell.behavioral_overlap >= 0.5,
      },
    }));
    return [matrixType, {
      matrix_type: matrixType,
      title: `${matrixType.replaceAll("_", " ").toUpperCase()} Diagnostic Overlap Heatmap`,
      row_headers: matrix.row_ids,
      col_headers: matrix.col_ids,
      cells,
      density: matrix.density,
      mean_overlap: matrix.mean_overlap,
    }];
  })) as MatrixVisualizer["matrices"];

  return MatrixVisualizerSchema.parse({
    view_type: "matrix_visualizer",
    title: "Multi-Level Comparison Matrix Visualizer",
    description: "Six comparison permutations with component, structural, behavioral, and composite cell details",
    matrices: visualMatrices,
    active_matrix: activeMatrix,
  });
}

function displayEntityId(id: string): string {
  return id.replace(/^(?:skill|comp|fmk-ver|fmk):/, "");
}

/** Builds a stable commit-sequence timeline and severity/category summaries. */
export function buildDriftTimelineView(
  transitions: readonly CommitTransitionDrift[],
  title = "Historical Evolution Drift Timeline",
): DriftTimelineVisual {
  const driftDistribution = Object.fromEntries(DRIFT_CATEGORIES.map((category) => [category, 0])) as Record<DriftCategory, number>;
  const severityDistribution = Object.fromEntries(DRIFT_SEVERITIES.map((severity) => [severity, 0])) as Record<DriftSeverity, number>;
  const severityRank: Record<DriftSeverity, number> = { benign: 0, warning: 1, breaking: 2 };
  const visualTransitions = transitions.map((transition, index) => {
    const categories = [...new Set(transition.detected_drifts.map((drift) => drift.drift_category))];
    const severity = transition.detected_drifts.reduce<DriftSeverity>(
      (current, drift) => severityRank[drift.severity] > severityRank[current] ? drift.severity : current,
      transition.is_breaking ? "breaking" : "benign",
    );
    for (const category of categories) driftDistribution[category] += 1;
    severityDistribution[severity] += 1;
    return {
      commit_index: index,
      from_sha: transition.commit_from,
      to_sha: transition.commit_to,
      // The comparator does not supply commit timestamps; the sequence index is the reliable axis.
      timestamp: `sequence:${String(index + 1).padStart(4, "0")}`,
      message: `Transition ${transition.commit_from.slice(0, 7)} → ${transition.commit_to.slice(0, 7)}`,
      author: "ariadne-metis",
      drift_categories: categories,
      severity,
      severity_color: DRIFT_SEVERITY_COLORS[severity],
      drift_vector: Object.fromEntries(DRIFT_CATEGORIES.map((category) => [
        category,
        transition.detected_drifts.some((drift) => drift.drift_category === category),
      ])) as Record<DriftCategory, boolean>,
      summary: transition.detected_drifts.map((drift) => drift.evidence_summary).join("; ") || "No drift detected",
    };
  });

  return DriftTimelineVisualSchema.parse({
    view_type: "drift_timeline",
    title,
    description: "Commit sequence with drift category tags and breaking severity highlights",
    transitions: visualTransitions,
    drift_distribution: driftDistribution,
    severity_distribution: severityDistribution,
  });
}

export interface TextualDiffSource {
  left: string;
  right: string;
}

/** Builds the normative delta inspector and a deterministic, layered lineage DAG. */
export function buildDiffAndLineageView(
  semanticDiff: SemanticDiffResult | readonly SemanticDiffResult[],
  lineageGraph: EntityLineageGraph,
  leftTitle = "Reference V1",
  rightTitle = "Reference V2",
  textualSource?: TextualDiffSource,
): DiffAndLineageVisual {
  const diffs: readonly SemanticDiffResult[] = Array.isArray(semanticDiff)
    ? semanticDiff as SemanticDiffResult[]
    : [semanticDiff as SemanticDiffResult];
  const normativeDeltas = diffs.flatMap((diff) => diff.normative_deltas.map((delta) => {
    const keyword = delta.modality_after ?? delta.modality_before ?? "MUST";
    return {
      entity_id: delta.target_id,
      keyword,
      change_type: delta.change_type,
      previous_clause: delta.provision_text_before ?? null,
      current_clause: delta.provision_text_after ?? null,
      is_binding_violation: delta.change_type === "strengthened" || delta.change_type === "removed",
      color: normativeChangeColor(delta.change_type),
    };
  }));
  const diffLines = textualSource
    ? compareTextLines(textualSource.left, textualSource.right)
    : normativeDeltas.flatMap((delta) => [
      ...(delta.previous_clause ? [{ type: "delete" as const, text: delta.previous_clause }] : []),
      ...(delta.current_clause ? [{ type: "add" as const, text: delta.current_clause }] : []),
    ]).map((line, index) => ({ ...line, line_num: index + 1 }));

  const eventDistribution = Object.fromEntries(ENTITY_LINEAGE_TYPES.map((eventType) => [
    eventType,
    lineageGraph.event_counts[eventType] ?? 0,
  ])) as Record<EntityLineageType, number>;
  const eventForNode = new Map<string, EntityLineageType>();
  for (const edge of lineageGraph.edges) {
    if (!eventForNode.has(edge.target)) eventForNode.set(edge.target, edge.event_type);
    if (!eventForNode.has(edge.source)) eventForNode.set(edge.source, edge.event_type);
  }
  const depths = calculateLineageDepths(lineageGraph.nodes.map((node) => node.id), lineageGraph.edges.map((edge) => [edge.source, edge.target] as const));
  const layerOffsets = new Map<number, number>();
  const dagNodes = lineageGraph.nodes.map((node) => {
    const depth = depths.get(node.id) ?? 0;
    const row = layerOffsets.get(depth) ?? 0;
    layerOffsets.set(depth, row + 1);
    const state = eventForNode.get(node.id) ?? "created";
    return {
      id: node.id,
      label: node.name || displayEntityId(node.entity_id),
      entity_id: node.entity_id,
      commit_sha: node.commit_sha,
      lifecycle_state: state,
      x: 90 + depth * 210,
      y: 70 + row * 100,
      color: lineageColor(state),
    };
  });
  const validNodes = new Set(dagNodes.map((node) => node.id));
  const dagEdges = lineageGraph.edges.flatMap((edge, index) => validNodes.has(edge.source) && validNodes.has(edge.target) ? [{
    id: `lineage-edge-${index}`,
    from_node: edge.source,
    to_node: edge.target,
    event_type: edge.event_type,
    confidence: edge.confidence,
  }] : []);

  return DiffAndLineageVisualSchema.parse({
    view_type: "lineage_diff",
    title: "Semantic Diff & Lineage DAG Viewer",
    description: "Text changes, RFC 2119 obligation shifts, and entity lifecycle transitions",
    textual_diff: {
      left_title: leftTitle,
      right_title: rightTitle,
      has_textual_changes: textualSource
        ? textualSource.left !== textualSource.right
        : diffs.some((diff) => diff.text_distance > 0),
      textual_variance_only: diffs.some((diff) => diff.textual_variance_only) && normativeDeltas.length === 0,
      diff_lines: diffLines,
    },
    normative_deltas: normativeDeltas,
    lineage_dag: {
      nodes: dagNodes,
      edges: dagEdges,
      total_events: Object.values(eventDistribution).reduce((sum, count) => sum + count, 0),
      event_distribution: eventDistribution,
    },
  });
}

function normativeChangeColor(changeType: NormativeChangeType): string {
  switch (changeType) {
    case "strengthened":
    case "removed": return "#EF4444";
    case "weakened": return "#F59E0B";
    case "added": return "#10B981";
    case "altered": return "#8B5CF6";
    case "unmodified": return "#64748B";
  }
}

function lineageColor(eventType: EntityLineageType): string {
  if (eventType === "removed" || eventType === "deprecated") return "#EF4444";
  if (["modified", "renamed", "moved"].includes(eventType)) return "#3B82F6";
  if (["split", "merged", "specialized"].includes(eventType)) return "#8B5CF6";
  return "#10B981";
}

function calculateLineageDepths(nodeIds: string[], edges: ReadonlyArray<readonly [string, string]>): Map<string, number> {
  const nodeSet = new Set(nodeIds);
  const incomingCount = new Map(nodeIds.map((id) => [id, 0]));
  const outgoing = new Map(nodeIds.map((id) => [id, [] as string[]]));
  for (const [source, target] of edges) {
    if (!nodeSet.has(source) || !nodeSet.has(target)) continue;
    outgoing.get(source)!.push(target);
    incomingCount.set(target, incomingCount.get(target)! + 1);
  }
  const depths = new Map(nodeIds.map((id) => [id, 0]));
  const queue = nodeIds.filter((id) => incomingCount.get(id) === 0).sort();
  const visited = new Set<string>();
  while (queue.length > 0) {
    const source = queue.shift()!;
    visited.add(source);
    for (const target of outgoing.get(source) ?? []) {
      depths.set(target, Math.max(depths.get(target) ?? 0, (depths.get(source) ?? 0) + 1));
      const remaining = incomingCount.get(target)! - 1;
      incomingCount.set(target, remaining);
      if (remaining === 0) queue.push(target);
    }
  }
  let fallbackDepth = Math.max(0, ...depths.values()) + 1;
  for (const id of [...nodeIds].sort()) {
    if (!visited.has(id)) {
      depths.set(id, fallbackDepth);
      fallbackDepth += 1;
    }
  }
  return depths;
}

function compareTextLines(leftText: string, rightText: string): Array<{ type: "add" | "delete" | "context"; text: string; line_num?: number }> {
  const left = leftText.split(/\r?\n/);
  const right = rightText.split(/\r?\n/);
  const output: Array<{ type: "add" | "delete" | "context"; text: string; line_num?: number }> = [];
  if (left.length * right.length > 40_000) {
    left.forEach((text, index) => output.push({ type: "delete", text, line_num: index + 1 }));
    right.forEach((text, index) => output.push({ type: "add", text, line_num: index + 1 }));
    return output;
  }
  const lcs = Array.from({ length: left.length + 1 }, () => new Uint16Array(right.length + 1));
  for (let i = left.length - 1; i >= 0; i -= 1) {
    for (let j = right.length - 1; j >= 0; j -= 1) {
      lcs[i]![j] = left[i] === right[j]
        ? lcs[i + 1]![j + 1]! + 1
        : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }
  let i = 0;
  let j = 0;
  while (i < left.length || j < right.length) {
    if (i < left.length && j < right.length && left[i] === right[j]) {
      output.push({ type: "context", text: left[i]!, line_num: j + 1 });
      i += 1;
      j += 1;
    } else if (i < left.length && (j >= right.length || lcs[i + 1]![j]! >= lcs[i]![j + 1]!)) {
      output.push({ type: "delete", text: left[i]!, line_num: i + 1 });
      i += 1;
    } else {
      output.push({ type: "add", text: right[j]!, line_num: j + 1 });
      j += 1;
    }
  }
  return output;
}

export function buildUnifiedVisualizationPayload(options: {
  docA: CanonicalIRDocument;
  docB: CanonicalIRDocument;
  matrices: Record<MatrixType, ComparisonMatrix>;
  transitions: readonly CommitTransitionDrift[];
  semanticDiff: SemanticDiffResult | readonly SemanticDiffResult[];
  lineageGraph: EntityLineageGraph;
  generatedAt?: string;
  textualSource?: TextualDiffSource;
}): VisualizationPayload {
  const versionLabel = (document: CanonicalIRDocument): string =>
    document.framework_version.version_tag ?? document.framework_version.commit_sha.slice(0, 12);
  return VisualizationPayloadSchema.parse({
    schema_version: "1.0.0",
    generated_at: options.generatedAt ?? new Date().toISOString(),
    source_context: {
      framework_a: `${options.docA.framework.name} (${versionLabel(options.docA)})`,
      framework_b: `${options.docB.framework.name} (${versionLabel(options.docB)})`,
      metamodel_version: METAMODEL_VERSION,
      basis_version: BASIS_VERSION,
    },
    metamodel_graph: buildMetamodelGraphView(options.docA),
    matrix_visualizer: buildMatrixVisualizerView(options.matrices),
    drift_timeline: buildDriftTimelineView(options.transitions),
    lineage_diff: buildDiffAndLineageView(
      options.semanticDiff,
      options.lineageGraph,
      options.docA.framework.name,
      options.docB.framework.name,
      options.textualSource,
    ),
  });
}
