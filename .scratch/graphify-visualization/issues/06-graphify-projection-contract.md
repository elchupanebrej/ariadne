# Graphify Projection Adapter and Test Specification

Type: prototype
Status: resolved
Blocked by: 02, 03, 04, 05
Labels: wayfinder:prototype

## Question

What is the precise interface contract for the Graphify projection builder in `src/graph/` and how is it verified by automated tests?

## Context

Once the CLI UX (Ticket 02), storage location (Ticket 03), data mapping (Ticket 04), and dependency detection (Ticket 05) are settled, we need a concrete prototype or specification for:
1. `buildGraphifyJson(events: readonly GraphEvent[], options: { cardsPrefix: string }): GraphifyNodeLinkData`
2. CLI execution flow in `src/cli/commands/viz.ts`
3. Test seam and fixture testing without requiring external Python/graphify in core CI

## Answer

### 1. Data Contract and Adapter Function

In `src/graph/graphify.ts` (or alongside visualization builders in `src/cli/commands/viz.ts`):

```typescript
export type GraphifyConfidence = "EXTRACTED" | "INFERRED" | "AMBIGUOUS";

export interface GraphifyNode {
  id: string;
  label: string;
  community: number;
  community_name: string;
  file_type: "epistemic";
  source_file: string;
  provenance_type: string;
  status: string;
  statement: string;
  falsification?: string[];
  critique?: string;
  degree?: number;
}

export interface GraphifyLink {
  source: string;
  target: string;
  relation: string;
  confidence: GraphifyConfidence;
}

export interface GraphifyNodeLinkData {
  directed: true;
  multigraph: false;
  graph: {
    name: string;
    description: string;
  };
  nodes: GraphifyNode[];
  links: GraphifyLink[];
}

export const GRAPHIFY_COMMUNITIES: Record<string, { id: number; name: string }> = {
  structure: { id: 0, name: "Structure" },
  claims: { id: 1, name: "Claims" },
  conflict: { id: 2, name: "Conflict" },
  mechanism: { id: 3, name: "Mechanisms" },
  evidence: { id: 4, name: "Evidence" },
  transition: { id: 5, name: "Transitions" },
  decision: { id: 6, name: "Decisions" },
  other: { id: 7, name: "Other" },
};

export const TERMINAL_STATUSES = new Set(["SUPERSEDED", "WAIVED", "INVALIDATED", "REJECTED"]);

export function buildGraphifyJson(
  events: readonly GraphEvent[],
  options: { cardsPrefix: string; name?: string },
): GraphifyNodeLinkData {
  const graph = fold(events);
  const nodes: GraphifyNode[] = [];
  const links: GraphifyLink[] = [];

  for (const node of graph.nodes.values()) {
    const groupKey = typeGroup(node.type);
    const comm = GRAPHIFY_COMMUNITIES[groupKey] ?? GRAPHIFY_COMMUNITIES.other;
    const status = String(node.status ?? "ACTIVE");
    const isTerminal = TERMINAL_STATUSES.has(status);

    nodes.push({
      id: node.id,
      label: `${node.id}: ${node.title}${isTerminal ? ` [${status}]` : ""}`,
      community: comm.id,
      community_name: comm.name,
      file_type: "epistemic",
      source_file: `${options.cardsPrefix}/${node.id}.md`,
      provenance_type: node.provenance_type,
      status,
      statement: node.statement,
      falsification: node.falsification_conditions,
      critique: (node as unknown as { adversarial_critique?: string }).adversarial_critique,
    });
  }

  for (const edge of graph.edges) {
    const confidence: GraphifyConfidence =
      edge.type === "supports" || edge.type === "proves" || edge.type === "falsifies"
        ? "EXTRACTED"
        : "INFERRED";

    links.push({
      source: edge.source,
      target: edge.target,
      relation: edge.type,
      confidence,
    });
  }

  return {
    directed: true,
    multigraph: false,
    graph: {
      name: options.name ?? "Ariadne Epistemic Graph",
      description: "Interactive epistemic knowledge graph exported for Graphify",
    },
    nodes: nodes.sort((a, b) => a.id.localeCompare(b.id)),
    links,
  };
}
```

### 2. CLI Execution Flow in `src/cli/commands/viz.ts`

- Extend formats: `parseOutputFormat<"dot" | "svg" | "mermaid" | "html" | "graphify" | "graphify-json">`
- Detection helper:
  ```typescript
  export function findGraphifyBinary(): string | null {
    try {
      const result = execFileSync("which", ["graphify"], { stdio: ["ignore", "pipe", "ignore"], encoding: "utf8" });
      const bin = result.trim();
      return bin.length > 0 ? bin : null;
    } catch {
      return null;
    }
  }
  ```
- Handling:
  1. `output.format === "graphify-json"`:
     Outputs JSON directly to stdout (or file if requested).
  2. `output.format === "graphify"`:
     Checks `findGraphifyBinary()`. If missing, throws user-friendly error with exit code 1.
     Writes `.ariadne/reports/graphify/graph.json`.
     Spawns `graphify export html --graph <path>/graph.json`.
     Outputs `wrote .ariadne/reports/graphify/graph.html`.
  3. Default `html`:
     Produces the canonical report `.ariadne/reports/<ordinal>-<slug>.html`.
     Probes `findGraphifyBinary()`. If present, creates `.ariadne/reports/graphify/graph.html` and adds an "Interactive Graphify View" link to the report header.

### 3. Test Plan and Test Seams

- `tests/unit/graphify-projection.test.ts`:
  - Validates `buildGraphifyJson` output schema against sample epistemic graph fixtures.
  - Tests community assignments, edge confidence mapping, and terminal status indicators.
  - Runs in Node.js CI without Python or Graphify installed.
- `tests/cli/viz-graphify.test.ts`:
  - Tests CLI flag parsing and output for `--format graphify-json`.
  - Tests failure output when `graphify` is simulated as absent.
  - Tests subprocess execution when `graphify` is stubbed/mocked.

## Correction (2026-10-04)

The prototype above originally named the terminal set `TOMBSTONE_STATUSES` without defining it. The shipped `src/graph/graphify.ts` defines `TERMINAL_STATUSES = {"SUPERSEDED", "WAIVED", "INVALIDATED", "REJECTED"}` and the snippet above now records that vocabulary. `TOMBSTONE_STATUSES` is superseded — do not reimplement the narrower variant. See the authoritative deviation note in `.scratch/graphify-visualization-delivery/issues/01-graphify-node-link-projection.md` (`## Implementation (2026-09-30)`).
