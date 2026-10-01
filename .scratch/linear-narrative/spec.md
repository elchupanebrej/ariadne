# Linearized First-Person Deliberative Narrative Projection

Status: ready-for-agent

## 1. Problem Statement

Ariadne's primary projections (`ariadne report` and `ariadne viz`) represent the epistemic graph as hierarchical decision trees or visual graph networks. While these structural projections effectively convey dependencies and leaf statuses, they do not communicate the **deliberative journey** that led to a decision.

Human engineers, code reviewers, and autonomous agents reviewing an architectural decision need answers to sequential, reflective questions:
- What triggered the inquiry and what premises or assumptions were established first?
- What fundamental trade-offs or contradictions were encountered?
- What alternative candidate mechanisms or hypotheses were explored?
- **Why did specific alternatives fail?** (Dead ends, falsifications, rejected candidate mechanisms).
- What empirical evidence discriminated between options?
- What locked the winning mechanism into a firm decision, and what unresolved risks were consciously accepted?
- What follow-up horizons or downstream child investigations were opened?

Under the **Epistemic Focus Boundary** ([ADR-0018](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0018-epistemic-focus-and-host-owned-operations.md)) and the **Trusted-Host Model**, Ariadne must not embed external LLM API calls, prompt chains, or nondeterministic prose generation into its runtime. Instead, Ariadne must deterministically compute the topological traversal and structured step projection, exposing both machine-readable JSON and readable templated Markdown, while delegating fluent first-person conversational voicing to the host agent ([ADR-0019](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0019-deterministic-narrative-projection-and-host-voicing.md)).

---

## 2. Architecture & Seams

The deliberative narrative projection is structured into three clean layers:

```
┌─────────────────────────────────────────────────────────────┐
│ 1. Schema Layer: src/core/schemas/narrative.ts              │
│    - NarrativePhaseSchema & NarrativePhase enum (8 phases)  │
│    - NarrativeStepSchema / DeliberationStep                 │
│    - NarrativeProjectionSchema / DeliberationNarrative      │
└─────────────────────────────────────────────────────────────┘
                               ▲
                               │
┌─────────────────────────────────────────────────────────────┐
│ 2. Core Engine Layer: src/graph/narrative-engine.ts         │
│    - linearizeDeliberation(events, options): Projection     │
│    - renderNarrativeMarkdown(projection): string            │
│    - Scoping, phase grouping, cycle detection, dead-end     │
│      preservation, multi-parent revisit indexing            │
└─────────────────────────────────────────────────────────────┘
                               ▲
                               │
┌─────────────────────────────────────────────────────────────┐
│ 3. CLI Command Surface: src/cli/commands/narrate.ts         │
│    - ariadne narrate [FRAME-id] [--frame <id>]              │
│      [--format (json|markdown)] [--json] [--out <path>]     │
│    - Alias: ariadne narrative                               │
│    - Stdio output and file receipt generation               │
└─────────────────────────────────────────────────────────────┘
```

---

## 3. Deliberative Traversal Algorithm & Ordering Rules

### 3.1 Subgraph Scoping

Ariadne models epistemic decisions as an append-only directed acyclic graph folded from `GraphEvent[]` via `fold(events)`. In Ariadne's graph model:
- Edges read: `source` depends on / derives from / is answered by `target`. Thus, `target` is upstream (parent) and `source` is downstream (child).
- Traversal begins from a **Frame Scope**:
  1. **Single Frame Mode**: When a `FRAME-id` is provided (via positional argument or `--frame`), traversal is restricted to the subgraph scoped to that frame.
  2. **Forest Mode (Default)**: When no frame is specified, traversal processes every root `FRAME` (frames that do not appear as a child `source` of any other node) in alphabetical ID order. After all frame-rooted trees are processed, any orphaned nodes are linearized in an appended **Remainder** section.

#### Scoped Subgraph Invariants
For a given frame root `frameId`:
1. Include `frameId`.
2. Include direct upstream prerequisites of the frame (edges where `source === frameId`).
3. Include referenced nodes declared on the frame (`frame.unknowns`, `frame.contradictions`, `frame.observations`).
4. Include all downstream reachable nodes via child edges (`childrenOf.get(target)`), *excluding* disconnected top-level `FRAME` roots.
5. Include hypothesis (`HYP`), evidence request (`EVDREQ`), validation (`VAL`, `VAL-SELECT`), and solution space (`SPACE`) nodes directly referenced or tested by candidates in scope.

### 3.2 The 8-Phase Deliberative Sequence

The linearized narrative maps the non-linear DAG into 8 canonical phases executed in strict sequence:

| Phase Index | Phase Name | Primary Node Types | Semantic Edge Relations | Narrative Function |
|:---|:---|:---|:---|:---|
| 1 | `framing` | `FRAME`, `OBS`, `ASM`, `UNK` | `root`, `observed_trigger`, `baseline_assumption`, `open_unknown`, `waived_unknown` | Establishes the inquiry objective, initial triggers, foundational assumptions, and initial knowns/unknowns. |
| 2 | `contradiction` | `CTR` | `core_tension` | Surfaces the core architectural tension, conflicting parameters, and separation principles. |
| 3 | `exploration` | `HYP`, `SPACE`, `CAN`, `TRF` | `hypothesis`, `explored_candidate` | Formulates explanatory hypotheses and surveys candidate mechanisms before elimination. |
| 4 | `dead_end` | `CAN`, `TRF`, `EVD` | `falsified_or_rejected`, `falsifying_evidence` | **First-class dead ends**: exposes rejected, deferred, or falsified candidates and falsifying evidence with reasons *before* declaring the winner. |
| 5 | `evidence` | `EVDREQ`, `EVD`, `VAL`, `VAL-SELECT` | `evidence_inquiry`, `supporting_evidence`, `validation_selection` | Presents empirical tests, inquiries, supporting findings, and selection validation checks. |
| 6 | `candidate_selected` | `CAN`, `TRF` | `winning_candidate` | Identifies the selected candidate mechanism with its verified useful effect. |
| 7 | `decision` | `DEC` | `locked_decision` | Locks the decision, articulating the decision basis, addressed adversarial critique, and accepted unresolved risks. |
| 8 | `continuation` | `FRAME` (child) | `child_frame` | Follow-up horizons and child investigations spawned by the locked decision. |

### 3.3 Epistemic Edge Case Invariants

The linearizer must adhere to four strict invariants when navigating the graph:

#### Invariant 1: First-Class Dead Ends (Never Pruned)
- Standard DAG-to-tree projections prune non-winning branches. The Deliberative Linearizer **never** drops dead ends.
- Any candidate node (`CAN`, `TRF`, `SPACE`) whose status is in `["REJECTED", "FALSIFIED", "DEFERRED", "REMOVED"]` is routed to Phase 4 (`dead_end`).
- Any evidence node (`EVD`) with `verdict === "FALSIFIED"` or `status === "FALSIFIED"` is classified as `falsifying_evidence` in Phase 4.
- Dead end steps must populate `rejection_reason` (derived from `rejection_reason`, `known_harm`, or falsification conditions).

#### Invariant 2: Multi-Parent DAG Nodes (Introduction & Revisit Pointers)
- Epistemic nodes frequently have multiple parents (e.g. baseline assumptions referenced across several decisions, or evidence evaluating multiple candidates).
- Nodes are tracked in a `visited: Set<string>` registry.
- **Primary encounter**:
  - `is_revisit = false`
  - `primary_step_index = null`
  - Register `stepIndexByNodeId.set(node.id, step.step_index)`
- **Subsequent encounters** (if reachable via another path or cross-referenced):
  - `is_revisit = true`
  - `primary_step_index = stepIndexByNodeId.get(node.id)`
  - Output concise reference beat rather than duplicating full statement.

#### Invariant 3: Waived Unknowns as Conscious Concessions
- Unknowns (`UNK`) with `status === "WAIVED"` or possessing a non-empty `waived_by` field must not block deliberation or be silently ignored.
- Emitted in Phase 1 with `relation: "waived_unknown"`.
- Step populates `waived_by: unk.waived_by` and renders a distinct narrative beat declaring the conscious acceptance of non-blocking debt.

#### Invariant 4: Cycle Protection and Stack Detection
- Graph cycles (e.g. mutual references between competing hypotheses or circular contradiction links) must never cause infinite recursion.
- Traversal employs an active DFS stack detector.
- Back-edges to nodes currently in the active traversal stack terminate that branch and express reciprocal constraints.

---

## 4. Schema Specification (`--json`)

The structured JSON output emitted by `ariadne narrate --json` conforms strictly to `NarrativeProjectionSchema` defined in [src/core/schemas/narrative.ts](file:///home/elchupanebrej/winhome/Projects/ariadne/src/core/schemas/narrative.ts).

### 4.1 TypeScript Types & Aliases

```typescript
export const NARRATIVE_PHASES = [
  "framing",
  "contradiction",
  "exploration",
  "dead_end",
  "evidence",
  "candidate_selected",
  "decision",
  "continuation",
] as const;

export type NarrativePhase = (typeof NARRATIVE_PHASES)[number];

export type NarrativeStep = {
  step_index: number;                        // 1-based sequential index
  phase: NarrativePhase;                     // One of the 8 canonical phases
  node_id: string;                           // Canonical NodeId (e.g. "FRAME-01", "DEC-02")
  node_type: NodeType;                       // "FRAME" | "CAN" | "DEC" | "EVD" | etc.
  status: string;                            // Node status (e.g. "ACTIVE", "REJECTED", "DECIDED")
  title: string;                             // Human-readable node title
  relation: string;                          // Semantic relationship role
  is_revisit: boolean;                       // True if node was introduced in an earlier step
  primary_step_index: number | null;         // Step index where this node was first introduced
  card_path: string;                         // Project-root-relative path (.ariadne/cards/<id>.md)
  statement: string;                         // Node statement text
  evidence_verdict?: string | null;          // "SUPPORTED" | "FALSIFIED" | "INCONCLUSIVE" | null
  rejection_reason?: string | null;          // Explicit reason for rejected/falsified directions
  waived_by?: string | null;                 // Decision or rationale waiving this unknown
  narrative_beat: string;                    // Deterministic templated first-person sentence
  meta?: Record<string, unknown>;            // Supplemental node-specific attributes
};

// Aliases
export type DeliberationStep = NarrativeStep;

export type NarrativeProjectionSummary = {
  total_steps: number;
  dead_ends_count: number;
  decisions_count: number;
  unresolved_unknowns_count: number;
  phases?: Record<string, number>;
};

export type NarrativeProjection = {
  schema_version: "1.0.0";
  generated_at: string;                      // ISO 8601 timestamp
  frame_id: string | null;                   // Target root FRAME ID (or null in multi-frame forest mode)
  title: string;                             // Frame title or overall projection title
  storage_root?: string;                     // e.g. ".ariadne"
  steps: NarrativeStep[];                    // Ordered deliberation steps
  summary: NarrativeProjectionSummary;       // Aggregated counts and phase distribution
};

// Aliases
export type DeliberationNarrative = NarrativeProjection;
```

### 4.2 JSON Example

```json
{
  "schema_version": "1.0.0",
  "generated_at": "2026-09-19T08:30:00.000Z",
  "frame_id": "FRAME-linear-narrative",
  "title": "Deliberative Narrative Projection",
  "storage_root": ".ariadne",
  "steps": [
    {
      "step_index": 1,
      "phase": "framing",
      "node_id": "FRAME-linear-narrative",
      "node_type": "FRAME",
      "status": "ACTIVE",
      "title": "Deliberative Narrative Projection",
      "relation": "root",
      "is_revisit": false,
      "primary_step_index": null,
      "card_path": ".ariadne/cards/FRAME-linear-narrative.md",
      "statement": "Produce a linearized first-person reflective narrative from the epistemic graph.",
      "narrative_beat": "I began with the objective: \"Deliberative Narrative Projection\". My premise was: Produce a linearized first-person reflective narrative from the epistemic graph."
    },
    {
      "step_index": 2,
      "phase": "dead_end",
      "node_id": "CAN-in-cli-llm",
      "node_type": "CAN",
      "status": "REJECTED",
      "title": "In-CLI LLM Prose Generation",
      "relation": "falsified_or_rejected",
      "is_revisit": false,
      "primary_step_index": null,
      "card_path": ".ariadne/cards/CAN-in-cli-llm.md",
      "statement": "Call Anthropic/OpenAI API directly inside the Ariadne CLI command.",
      "rejection_reason": "Violates Epistemic Focus Boundary (ADR-0018) and Trusted-Host Model.",
      "narrative_beat": "I evaluated and ruled out candidate \"In-CLI LLM Prose Generation\" (REJECTED). Dead end rationale: Violates Epistemic Focus Boundary (ADR-0018) and Trusted-Host Model."
    },
    {
      "step_index": 3,
      "phase": "candidate_selected",
      "node_id": "CAN-deterministic-projection",
      "node_type": "CAN",
      "status": "SELECTED",
      "title": "Deterministic Projection with Host Voicing",
      "relation": "winning_candidate",
      "is_revisit": false,
      "primary_step_index": null,
      "card_path": ".ariadne/cards/CAN-deterministic-projection.md",
      "statement": "Ariadne emits deterministic JSON/Markdown; host agent voices prose.",
      "narrative_beat": "With evidence in hand, the winning mechanism emerged: \"Deterministic Projection with Host Voicing\" (SELECTED)."
    },
    {
      "step_index": 4,
      "phase": "decision",
      "node_id": "DEC-narrative-boundary",
      "node_type": "DEC",
      "status": "DECIDED",
      "title": "Lock deterministic CLI narrative projection",
      "relation": "locked_decision",
      "is_revisit": false,
      "primary_step_index": null,
      "card_path": ".ariadne/cards/DEC-narrative-boundary.md",
      "statement": "Ariadne CLI generates structured JSON and Markdown without internal LLM calls.",
      "narrative_beat": "Therefore, I locked decision \"Lock deterministic CLI narrative projection\": \"Ariadne CLI generates structured JSON and Markdown without internal LLM calls.\". Basis: Evaluated ADR-0018 and ADR-0019."
    }
  ],
  "summary": {
    "total_steps": 4,
    "dead_ends_count": 1,
    "decisions_count": 1,
    "unresolved_unknowns_count": 0,
    "phases": {
      "framing": 1,
      "dead_end": 1,
      "candidate_selected": 1,
      "decision": 1
    }
  }
}
```

---

## 5. Default Markdown Template Specification

When run in default mode (or with `--format markdown`), `ariadne narrate` renders a deterministic Markdown document structured by numbered phase headings.

### 5.1 Template Rules
1. **Title**: `# Deliberative Narrative: <title>`
2. **Metadata header**: `**Root Frame**: \`<frame_id>\` | **Deliberation Steps**: <total_steps>`
3. **Phase Headings**: Rendered only if that phase contains steps:
   - `## 1. Problem Framing & Grounding`
   - `## 2. Core Contradictions & Trade-Offs`
   - `## 3. Explored Candidates & Hypotheses`
   - `## 4. Falsified Directions & Dead Ends`
   - `## 5. Discriminating Evidence & Inquiries`
   - `## 6. Winning Candidate Mechanism`
   - `## 7. Locked Decisions & Commitments`
   - `## 8. Downstream Continuations`
4. **Step Format**:
   ```markdown
   - **Step <step_index>** — [<node_id>](<card_path>) `[<status>]`<revisit_note>
     <narrative_beat>
     > ⚠️ **Dead End Reason**: <rejection_reason>   [included only if rejection_reason exists]
     > ℹ️ **Waived**: <waived_by>                   [included only if waived_by exists]
   ```
5. **Revisit Note**: If `is_revisit` is `true`, append ` *(referenced from step <primary_step_index>)*`.
6. **Card Links**: Always project-root-relative markdown links: `[.ariadne/cards/<node_id>.md](.ariadne/cards/<node_id>.md)`.

---

## 6. CLI Command Interface

### 6.1 Command Signature & Aliases

```bash
# Primary Command
ariadne narrate [FRAME-id] [options]

# Canonical Alias (per ADR-0019)
ariadne narrative [FRAME-id] [options]
```

### 6.2 Arguments and Options

| Argument / Option | Type | Default | Description |
|:---|:---|:---|:---|
| `[FRAME-id]` | Positional string | `undefined` (Forest mode) | Restrict narrative to specified root `FRAME`. If omitted, traverses all frames in forest order. |
| `--frame <id>` | Value option | `undefined` | Alternative flag to specify target frame ID. |
| `--format (json\|markdown)` | Value option | `markdown` | Desired output serialization. |
| `--json` | Flag | `false` | Convenience flag, shorthand for `--format json`. |
| `--out <path>` / `--output <path>` / `-o <path>` | Value option | `undefined` | File destination to write output to. If omitted, writes directly to `stdout`. |

### 6.3 Execution & Output Conventions

1. **Stdout Mode** (when no `--out` is specified):
   - Markdown mode: Emits rendered markdown to `stdout`.
   - JSON mode: Emits formatted JSON string to `stdout`.
2. **File Output Mode** (when `--out <path>` or `--output <path>` is specified):
   - Creates parent directories if necessary.
   - Writes the full markdown or JSON payload to `<path>`.
   - Writes a concise receipt line to `stdout`:
     - Markdown: `wrote <root-relative-path>\n`
     - JSON: `{"file": "<root-relative-path>", "total_steps": N, ...}\n`
3. **Workspace Resolution**:
   - Uses `resolveCliWorkspace(io)` to respect standalone mode (`.ariadne/`) and GSD mode (`.planning/epistemic/`).
4. **Exit Codes**:
   - `0`: Success.
   - `1`: Syntax error (invalid options, unknown flags, multiple mutually exclusive flags).
   - `2`: Data error (specified `FRAME-id` not found in graph).

---

## 7. Host Agent & Skill Interaction Contract

Under the **Trusted-Host Model**:

```
 ┌────────────────────────────────────────────────────────┐
 │ Host Agent (Claude Code / Antigravity / GSD Agent)     │
 │                                                        │
 │ 1. Executes CLI: ariadne narrate [FRAME-id] --json     │
 │ 2. Ingests structured DeliberationStep array           │
 │ 3. Synthesizes fluent first-person reflective voice:   │
 │    "When tackling X, I first considered Y, but..."     │
 │ 4. Embeds project card links:                          │
 │    [.ariadne/cards/CAN-01.md](.ariadne/cards/CAN-01.md)│
 └────────────────────────────────────────────────────────┘
                            ▲
                            │ Deterministic JSON projection
                            ▼
 ┌────────────────────────────────────────────────────────┐
 │ Ariadne CLI Runtime                                    │
 │ - Zero LLM API calls                                   │
 │ - Zero external network dependencies                   │
 │ - Pure topological traversal & schema validation       │
 └────────────────────────────────────────────────────────┘
```

### Host Voicing Rules
1. **Fact Fidelity**: The host agent must voice *only* facts present in the projection steps. It must not hallucinate unverified causal links or unrecorded candidates.
2. **Dead-End Prominence**: The agent must explicitly narrate why rejected candidates failed, highlighting the `rejection_reason` or `falsifying_evidence`.
3. **Card Links**: The agent must retain clickable links to card files `[.ariadne/cards/<id>.md](file://...)` in its response.
4. **Scope Integrity**: Unresolved unknowns and waived risks must be stated candidly.

---

## 8. Acceptance Criteria & Test Plan

### 8.1 Ticket 04 Test Plan: Pure Linearizer Engine (`tests/graph/narrative-engine.test.ts`)
- **Unit 1: Linear Deliberation Path**:
  Verify a clean single-branch progression (`FRAME -> CTR -> CAN -> EVD -> DEC`) emits all steps in proper 1-based order with correct phases.
- **Unit 2: Dead Ends & Falsifications**:
  Verify candidates with `status: REJECTED` or `EVD` with `verdict: FALSIFIED` land in Phase 4 (`dead_end`) and preserve `rejection_reason`.
- **Unit 3: Multi-Parent Revisit Indexing**:
  Verify nodes referenced across multiple paths have `is_revisit = false` on primary visit and `is_revisit = true` with `primary_step_index` on subsequent encounters.
- **Unit 4: Waived Unknowns**:
  Verify `UNK` nodes with `waived_by` are placed in Phase 1 with relation `"waived_unknown"`.
- **Unit 5: Cycle Safety**:
  Verify cyclic graphs do not cause stack overflow and terminate gracefully.
- **Unit 6: Remainder Handling**:
  Verify nodes outside any frame root are collected into the remainder section.
- **Unit 7: Markdown Rendering**:
  Verify markdown output contains numbered phase headers, card links, dead-end callouts, and badge formatting.

### 8.2 Ticket 05 Test Plan: CLI Subcommand (`tests/cli/commands/narrate.test.ts`)
- **Integration 1: Stdout Markdown Output**:
  `ariadne narrate` prints markdown to stdout with exit code 0.
- **Integration 2: Stdout JSON Output**:
  `ariadne narrate --json` (and `ariadne narrate --format json`) outputs valid JSON matching `NarrativeProjectionSchema`.
- **Integration 3: Frame Filtering**:
  `ariadne narrate FRAME-foo` and `ariadne narrate --frame FRAME-foo` restrict output to `FRAME-foo`.
- **Integration 4: File Writing**:
  `ariadne narrate --out ./out.md` writes the file and outputs the receipt.
- **Integration 5: Alias Support**:
  `ariadne narrative` behaves identically to `ariadne narrate`.
- **Integration 6: Error Handling**:
  Unknown frame returns diagnostic exit code; invalid flag combinations return syntax error code.

### 8.3 Ticket 06 Verification: Skill Rules Integration
- Ensure `.agents/skills/ariadne/` and rules instruct reasoning agents to run `ariadne narrate --json` when concluding an inquiry or presenting a first-person decision summary.

## Verification (2026-09-30)

Verified READY 2026-09-30: tickets 04–06 open (04 unblocked), no linearizer/narrate implementation in `src/`/`skills/`.
