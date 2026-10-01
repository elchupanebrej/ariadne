import type { NarrativePhase, NarrativeProjection, NarrativeStep } from "../core/schemas/narrative.js";
import { NARRATIVE_PHASES } from "../core/schemas/narrative.js";
import type { Node } from "../core/schemas/nodes.js";
import type { GraphEvent } from "./domain.js";
import { fold, type FoldedGraph } from "./traversal.js";

export type LinearizeOptions = {
  /** Restrict traversal to one frame scope; omit for forest mode. */
  frameId?: string;
  /** Storage root recorded on the projection (e.g. ".ariadne"). */
  storageRoot?: string;
  /** Card link prefix; defaults to "<storageRoot>/cards" or ".ariadne/cards". */
  cardsPrefix?: string;
  /** ISO timestamp override (tests); defaults to now. */
  generatedAt?: string;
};

type Extra = Record<string, unknown>;

const isEventList = (value: readonly GraphEvent[] | FoldedGraph): value is readonly GraphEvent[] =>
  Array.isArray(value);

const extra = (node: Node): Extra => node as unknown as Extra;

const DEAD_CANDIDATE_STATUSES = new Set(["REJECTED", "FALSIFIED", "DEFERRED", "REMOVED"]);
const WINNING_CANDIDATE_STATUSES = new Set(["SELECTED", "DECIDED"]);

const isWaivedUnknown = (node: Node): boolean =>
  node.status === "WAIVED" || typeof extra(node).waived_by === "string";

const isFalsifiedEvidence = (node: Node): boolean =>
  extra(node).verdict === "FALSIFIED" || node.status === "FALSIFIED";

const rejectionReasonOf = (node: Node): string | null => {
  const fields = extra(node);
  if (typeof fields.rejection_reason === "string" && fields.rejection_reason !== "")
    return fields.rejection_reason;
  if (typeof fields.known_harm === "string" && fields.known_harm !== "") return fields.known_harm;
  if (Array.isArray(fields.falsification_conditions) && fields.falsification_conditions.length > 0)
    return fields.falsification_conditions.map(String).join("; ");
  if (Array.isArray(node.falsification_conditions) && node.falsification_conditions.length > 0)
    return node.falsification_conditions.join("; ");
  return null;
};

const verdictOf = (node: Node): string | null => {
  const verdict = extra(node).verdict;
  if (typeof verdict === "string" && verdict !== "") return verdict;
  if (node.status === "FALSIFIED") return "FALSIFIED";
  return null;
};

/** Nodes reachable from one frame per spec section 3.1 (cycle-safe: visited sets). */
const scopedSubgraph = (graph: FoldedGraph, frameId: string): Set<string> => {
  const scope = new Set<string>([frameId]);
  for (const edge of graph.edges) {
    if (edge.source === frameId) scope.add(edge.target);
  }
  const frame = graph.nodes.get(frameId) as (Node & Extra) | undefined;
  for (const ref of [...((frame?.unknowns as string[] | undefined) ?? []),
    ...((frame?.contradictions as string[] | undefined) ?? []),
    ...((frame?.observations as string[] | undefined) ?? [])]) {
    if (typeof ref === "string" && graph.nodes.has(ref)) scope.add(ref);
  }
  // Downstream BFS. Child FRAMEs enter scope as continuation placeholders;
  // their subtrees belong to their own scope, so traversal stops at them.
  const expanded = new Set<string>([frameId]);
  const queue = [frameId];
  while (queue.length > 0) {
    const current = queue.shift() as string;
    for (const edge of graph.childrenOf.get(current) ?? []) {
      scope.add(edge.source);
      const child = graph.nodes.get(edge.source);
      if (child?.type === "FRAME" && child.id !== frameId) continue;
      if (!expanded.has(edge.source)) {
        expanded.add(edge.source);
        queue.push(edge.source);
      }
    }
  }
  // HYP/EVDREQ/VAL/VAL-SELECT/SPACE tested or referenced by in-scope nodes.
  for (const id of [...scope]) {
    for (const edge of graph.edges) {
      if (edge.source !== id) continue;
      const target = graph.nodes.get(edge.target);
      if (
        target &&
        (target.type === "HYP" ||
          target.type === "EVDREQ" ||
          target.type === "VAL" ||
          target.type === "VAL-SELECT" ||
          target.type === "SPACE")
      ) {
        scope.add(edge.target);
      }
    }
  }
  return scope;
};

const winningCandidateIds = (graph: FoldedGraph, scope: Set<string>): Set<string> => {
  const winners = new Set<string>();
  for (const id of scope) {
    const node = graph.nodes.get(id);
    if (!node) continue;
    if ((node.type === "CAN" || node.type === "TRF") && WINNING_CANDIDATE_STATUSES.has(node.status ?? "")) {
      winners.add(id);
    }
    if (node.type === "DEC") {
      for (const ref of [extra(node).candidate_ref, extra(node).candidate]) {
        if (typeof ref === "string" && scope.has(ref)) winners.add(ref);
      }
    }
  }
  return winners;
};

type Classification = { phase: NarrativePhase; relation: string };

const classify = (node: Node, scopeRoot: string, winners: Set<string>): Classification => {
  switch (node.type) {
    case "FRAME":
      return node.id === scopeRoot
        ? { phase: "framing", relation: "root" }
        : { phase: "continuation", relation: "child_frame" };
    case "OBS":
      return { phase: "framing", relation: "observed_trigger" };
    case "ASM":
      return { phase: "framing", relation: "baseline_assumption" };
    case "UNK":
      return isWaivedUnknown(node)
        ? { phase: "framing", relation: "waived_unknown" }
        : { phase: "framing", relation: "open_unknown" };
    case "CTR":
      return { phase: "contradiction", relation: "core_tension" };
    case "HYP":
      return { phase: "exploration", relation: "hypothesis" };
    case "CAN":
    case "TRF":
    case "SPACE":
      if (DEAD_CANDIDATE_STATUSES.has(node.status ?? ""))
        return { phase: "dead_end", relation: "falsified_or_rejected" };
      if (winners.has(node.id)) return { phase: "candidate_selected", relation: "winning_candidate" };
      return { phase: "exploration", relation: "explored_candidate" };
    case "EVD":
      return isFalsifiedEvidence(node)
        ? { phase: "dead_end", relation: "falsifying_evidence" }
        : { phase: "evidence", relation: "supporting_evidence" };
    case "EVDREQ":
      return { phase: "evidence", relation: "evidence_inquiry" };
    case "VAL":
    case "VAL-SELECT":
      return { phase: "evidence", relation: "validation_selection" };
    case "DEC":
      return { phase: "decision", relation: "locked_decision" };
    default:
      return { phase: "exploration", relation: "related_node" };
  }
};

const formatCritique = (value: unknown): string => {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(formatCritique).join("; ");
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.attack === "string" && typeof record.response === "string")
      return `Attack: "${record.attack}" -> Defense: "${record.response}"`;
    return JSON.stringify(value);
  }
  return String(value ?? "");
};

const narrativeBeat = (
  node: Node,
  relation: string,
  fields: { rejectionReason: string | null; waivedBy: string | null; verdict: string | null },
): string => {
  const title = node.title ?? node.id;
  const statement = node.statement ?? "";
  const status = node.status ?? "ACTIVE";
  const f = extra(node);
  switch (relation) {
    case "root":
      return `I began with the objective: "${title}". My premise was: ${statement || title}.`;
    case "observed_trigger":
      return `The trigger for this deliberation was observed behavior "${title}": ${statement}.`;
    case "baseline_assumption":
      return `I anchored on baseline assumption "${title}": ${statement}.`;
    case "open_unknown":
      return `I faced key unknown "${title}": ${statement}.`;
    case "waived_unknown":
      return `I acknowledged open question "${title}", but deliberately waived it (${fields.waivedBy ?? "accepted as non-blocking risk"}). Question: ${statement}.`;
    case "core_tension": {
      const params =
        typeof f.parameter_a === "string" && typeof f.parameter_b === "string"
          ? ` Tensions between [${f.parameter_a}] and [${f.parameter_b}].`
          : "";
      const sep =
        typeof f.separation_principle === "string" ? ` resolved via ${f.separation_principle}` : "";
      return `I recognized the core contradiction "${title}"${sep}: ${statement}.${params}`;
    }
    case "hypothesis":
      return `I formulated explanatory hypothesis "${title}": ${statement}.` +
        (typeof f.prediction === "string" ? ` Prediction: ${f.prediction}.` : "");
    case "explored_candidate":
      return `I explored candidate mechanism "${title}" (${status}): ${statement}.` +
        (typeof f.useful_effect === "string" ? ` Useful effect: ${f.useful_effect}.` : "");
    case "falsified_or_rejected":
      return `I evaluated and ruled out candidate "${title}" (${status}). Dead end rationale: ${fields.rejectionReason ?? "failed validation criteria"}. Statement: ${statement}.`;
    case "falsifying_evidence":
      return `Empirical evidence falsified "${title}" [FALSIFIED]: ${statement}.`;
    case "supporting_evidence":
      return `Empirical evidence arrived for "${title}" with verdict [${fields.verdict ?? "SUPPORTED"}]: ${statement}.`;
    case "evidence_inquiry":
      return `To discriminate between candidates, I established evidence inquiry "${title}": ${statement}.`;
    case "validation_selection":
      return `I verified the candidate selection via "${title}": ${statement}.`;
    case "winning_candidate":
      return `With evidence in hand, the winning mechanism emerged: "${title}" (${status}): ${statement}.`;
    case "locked_decision": {
      const basis = Array.isArray(f.decision_basis) ? f.decision_basis.map(String).join(", ") : "evaluated evidence and user confirmation";
      const critique = f.adversarial_critique ? ` Adversarial critique addressed: "${formatCritique(f.adversarial_critique)}".` : "";
      const risks =
        Array.isArray(f.unresolved_risks) && f.unresolved_risks.length > 0
          ? ` Accepted unresolved risks carried forward: ${f.unresolved_risks.map(String).join(", ")}.`
          : "";
      return `Therefore, I locked decision "${title}": "${statement}". Basis: ${basis}.${critique}${risks}`;
    }
    case "child_frame":
      return `This decision opened child exploration "${title}" (${status}): ${statement}.`;
    default:
      return `I noted related ${node.type} "${title}": ${statement}.`;
  }
};

/**
 * Deterministic deliberative linearization of the epistemic graph.
 * Accepts raw events or a pre-folded graph; emits schema-validated steps
 * in the 8-phase canonical order with revisit pointers and cycle safety.
 */
export function linearizeDeliberation(
  events: readonly GraphEvent[] | FoldedGraph,
  options: LinearizeOptions = {},
): NarrativeProjection {
  const graph = isEventList(events) ? fold(events) : events;
  const storageRoot = options.storageRoot;
  const cardsPrefix = options.cardsPrefix ?? (storageRoot ? `${storageRoot}/cards` : ".ariadne/cards");

  const steps: NarrativeStep[] = [];
  const visited = new Set<string>();
  const stepIndexByNodeId = new Map<string, number>();

  const emit = (node: Node, phase: NarrativePhase, relation: string): void => {
    const isRevisit = visited.has(node.id);
    const primary = stepIndexByNodeId.get(node.id) ?? null;
    const stepIndex = steps.length + 1;
    const waivedBy = typeof extra(node).waived_by === "string" ? (extra(node).waived_by as string) : null;
    const rejectionReason = rejectionReasonOf(node);
    const verdict = verdictOf(node);
    steps.push({
      step_index: stepIndex,
      phase,
      node_id: node.id,
      node_type: node.type,
      status: node.status ?? "ACTIVE",
      title: node.title ?? node.id,
      relation,
      is_revisit: isRevisit,
      primary_step_index: primary,
      card_path: `${cardsPrefix}/${node.id}.md`,
      statement: node.statement ?? "",
      evidence_verdict: verdict,
      rejection_reason: rejectionReason,
      waived_by: waivedBy,
      narrative_beat: isRevisit
        ? `I already introduced "${node.title ?? node.id}" at step ${primary} (referenced here as ${relation}).`
        : narrativeBeat(node, relation, { rejectionReason, waivedBy, verdict }),
    });
    if (!isRevisit) {
      visited.add(node.id);
      stepIndexByNodeId.set(node.id, stepIndex);
    }
  };

  const emitScope = (frameId: string): void => {
    const scope = scopedSubgraph(graph, frameId);
    const winners = winningCandidateIds(graph, scope);
    const buckets = new Map<NarrativePhase, Node[]>();
    for (const id of scope) {
      const node = graph.nodes.get(id);
      if (!node) continue;
      const { phase } = classify(node, frameId, winners);
      const bucket = buckets.get(phase);
      if (bucket) bucket.push(node);
      else buckets.set(phase, [node]);
    }
    for (const phase of NARRATIVE_PHASES) {
      const bucket = buckets.get(phase);
      if (!bucket) continue;
      bucket.sort((left, right) => left.id.localeCompare(right.id));
      for (const node of bucket) emit(node, phase, classify(node, frameId, winners).relation);
    }
  };

  let frameId: string | null = null;
  let title = "Deliberative Narrative Projection";

  if (options.frameId !== undefined) {
    const frame = graph.nodes.get(options.frameId);
    if (!frame || frame.type !== "FRAME") throw new Error(`Unknown FRAME: ${options.frameId}`);
    frameId = options.frameId;
    title = frame.title ?? options.frameId;
    emitScope(options.frameId);
  } else {
    const sources = new Set(graph.edges.map((edge) => edge.source));
    const roots = [...graph.nodes.values()]
      .filter((node) => node.type === "FRAME" && !sources.has(node.id))
      .map((node) => node.id)
      .sort();
    const covered = new Set<string>();
    for (const root of roots) {
      emitScope(root);
      for (const id of scopedSubgraph(graph, root)) covered.add(id);
    }
    // Non-root frames missed above (e.g. children whose parents were skipped)
    // get their own scope so their subtrees are not lost; then true orphans.
    const extraFrames = [...graph.nodes.values()]
      .filter((node) => node.type === "FRAME" && !covered.has(node.id))
      .map((node) => node.id)
      .sort();
    for (const frame of extraFrames) {
      emitScope(frame);
      for (const id of scopedSubgraph(graph, frame)) covered.add(id);
    }
    const remainder = [...graph.nodes.values()]
      .filter((node) => !covered.has(node.id))
      .sort((left, right) => left.id.localeCompare(right.id));
    if (remainder.length > 0) {
      const winners = winningCandidateIds(graph, new Set(remainder.map((node) => node.id)));
      const byPhase = new Map<NarrativePhase, Node[]>();
      for (const node of remainder) {
        const { phase } = classify(node, "", winners);
        const bucket = byPhase.get(phase);
        if (bucket) bucket.push(node);
        else byPhase.set(phase, [node]);
      }
      for (const phase of NARRATIVE_PHASES) {
        for (const node of byPhase.get(phase) ?? []) {
          emit(node, phase, classify(node, "", winners).relation);
        }
      }
    }
  }

  const phases: Record<string, number> = {};
  for (const step of steps) phases[step.phase] = (phases[step.phase] ?? 0) + 1;
  return {
    schema_version: "1.0.0",
    generated_at: options.generatedAt ?? new Date().toISOString(),
    frame_id: frameId,
    title,
    ...(storageRoot === undefined ? {} : { storage_root: storageRoot }),
    steps,
    summary: {
      total_steps: steps.length,
      dead_ends_count: steps.filter((step) => step.phase === "dead_end").length,
      decisions_count: steps.filter((step) => step.phase === "decision").length,
      unresolved_unknowns_count: steps.filter((step) => step.relation === "open_unknown").length,
      phases,
    },
  };
}

const PHASE_HEADINGS: Record<NarrativePhase, string> = {
  framing: "## 1. Problem Framing & Grounding",
  contradiction: "## 2. Core Contradictions & Trade-Offs",
  exploration: "## 3. Explored Candidates & Hypotheses",
  dead_end: "## 4. Falsified Directions & Dead Ends",
  evidence: "## 5. Discriminating Evidence & Inquiries",
  candidate_selected: "## 6. Winning Candidate Mechanism",
  decision: "## 7. Locked Decisions & Commitments",
  continuation: "## 8. Downstream Continuations",
};

/** Deterministic Markdown rendering per spec section 5. */
export function renderNarrativeMarkdown(projection: NarrativeProjection): string {
  const out: string[] = [
    `# Deliberative Narrative: ${projection.title}`,
    ``,
    `**Root Frame**: \`${projection.frame_id ?? "forest"}\` | **Deliberation Steps**: ${projection.steps.length}`,
    ``,
  ];
  let current: NarrativePhase | null = null;
  for (const step of projection.steps) {
    if (step.phase !== current) {
      current = step.phase;
      out.push(PHASE_HEADINGS[current], ``);
    }
    const revisit = step.is_revisit ? ` *(referenced from step ${step.primary_step_index})*` : "";
    out.push(`- **Step ${step.step_index}** — [${step.node_id}](${step.card_path}) \`[${step.status}]\`${revisit}`);
    out.push(`  ${step.narrative_beat}`);
    if (step.rejection_reason) out.push(`  > ⚠️ **Dead End Reason**: ${step.rejection_reason}`);
    if (step.waived_by) out.push(`  > ℹ️ **Waived**: ${step.waived_by}`);
    out.push(``);
  }
  return out.join("\n");
}
