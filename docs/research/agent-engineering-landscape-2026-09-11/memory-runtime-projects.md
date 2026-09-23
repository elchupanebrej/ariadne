# Memory, work graphs, and durable runtimes near Ariadne

Research date: 2026-09-11. This is a bounded companion to the [main landscape report](../agent-engineering-landscape-2026-09-11.md). External evidence comes from current official repositories, source files, and product documentation. Ariadne comparisons use the repository baseline collected for that report; they are architectural judgments, not measured head-to-head results.

## Selection and popularity

These are popular projects in adjacent categories, not a claim that a complete market census identified the five largest competitors. Stars indicate developer attention, not active installations, quality, revenue, or suitability. Counts below are the rounded values displayed by GitHub during this research; they are not historical counts reconstructed for another date.

| Project | Observed stars | Relevance to Ariadne | Inclusion decision |
| --- | ---: | --- | --- |
| [Mem0](https://github.com/mem0ai/mem0) | 65.1k | Agent memory, retrieval, personalization | Broad comparator; less direct than Graphiti for epistemic dependencies |
| [LangGraph](https://github.com/langchain-ai/langgraph) | 41.5k | Persistent state, recovery, execution graphs | Main adjacent runtime comparator; potential host for Ariadne |
| [Graphiti](https://github.com/getzep/graphiti) | 30.8k | Facts, provenance, contradictions, temporal graph updates | Main semantic comparator |
| [Beads](https://github.com/gastownhall/beads) | 27.1k | Persistent agent work graph and actionable continuation | Main workflow and adoption comparator |
| [Letta](https://github.com/letta-ai/letta) | 24.7k | Stateful agents and memory | Broad comparator; current implementation moved repositories |

Important source changes: `steveyegge/beads` redirected to `gastownhall/beads`. Beads currently uses Dolt as canonical storage; JSONL is an export/interchange format. Letta's original repository now directs development to `letta-ai/letta-code`, with the retired V1 server on an archive branch. Its historical star count should not be presented as the popularity of the new code repository. These observations come from the current [Beads README](https://github.com/gastownhall/beads) and [Letta README](https://github.com/letta-ai/letta).

## Beads: the clearest workflow and onboarding comparison

**What Beads does better for its intended job.** A short issue lifecycle connects dependency-aware ready work, atomic task claiming, and completion. Versioned SQL storage supplies branching and remote synchronization. Embedded storage serves a single writer; server mode supports concurrent writers. This offers a more complete task-coordination product than Ariadne's epistemic layer. It does not establish that Beads' merge behavior is stronger for reasoning records. [Beads README](https://github.com/gastownhall/beads).

The particularly transferable advantage is onboarding: a generated compact context briefing, integrations for multiple agent hosts, managed instruction sections, installation freshness checks, and a doctor command. Setup supports repeatable updates and removal of its own sections. This reduces the amount of product knowledge each new agent needs to reconstruct. [Official agent and IDE setup](https://github.com/gastownhall/beads/blob/main/docs/getting-started/ide-setup.md).

**Where Ariadne has a better fit.** An unblocked task is not necessarily supported by valid evidence. Ariadne's claims, evidence, decisions, falsification propagation, and fail-closed gates address that additional question. For investigating a design assumption that has become false, this is a more explicit domain model than a task dependency graph. Beads is complementary as the work queue; this research did not find an equivalent epistemic gate contract in the inspected Beads overview/setup material. That is a scoped finding, not proof of absence across its entire source tree.

**Cheap transfers — engineering estimates, not commitments:**

| Transfer | Smallest useful version | Estimate | Acceptance signal |
| --- | --- | ---: | --- |
| Compact orientation | Format existing Ariadne continuation and validation information into a short briefing with active question, blockers, relevant IDs, and next action; reuse the existing next-operation computation | 0.5–1 day | A fresh agent finds the correct next operation without reading a long manual; output fits a declared context budget |
| Read-only doctor | Aggregate existing validation checks with workspace location, schema compatibility, and integration presence; provide one actionable repair hint per failure | 1–2 days | A broken workspace or stale integration produces a precise diagnosis without mutation |
| Integration freshness check | Start with one supported host: a versioned managed snippet and a check-only comparison; keep installation opt-in | 1–2 days | Repeating setup does not duplicate content; checking it detects stale guidance |

These are proposed user-facing views and packaging improvements. The local audit confirmed that Ariadne already exposes full continuation when `status` receives an explicit frame ID, including the next action and command/template. It also has `merge-doctor`, `merge-check`, `merge-sync`, and `verify`. The remaining opportunity is a compact orientation and a general workspace/integration diagnosis. Adding a second scheduler or duplicating merge diagnostics would repeat existing functionality.

## Graphiti: the closest comparison for evolving knowledge

**What Graphiti does better for its intended job.** It ingests structured and unstructured episodes, builds entities and relationships, resolves facts, and retrieves relevant context through semantic, keyword, and graph search. Temporal validity and provenance are product concepts. It therefore offers a more complete ingestion-and-retrieval path for large conversational or enterprise memory than Ariadne's explicit reasoning records. [Graphiti README](https://github.com/getzep/graphiti).

Its implementation distinguishes storage time from fact validity using fields including `created_at`, `expired_at`, `valid_at`, and `invalid_at`. The edge-resolution prompt identifies duplicates and contradictions; source code validates the returned indices and uses the results to expire relationships. This is a real implemented mechanism, not just a marketing claim. [Edge model](https://github.com/getzep/graphiti/blob/main/graphiti_core/edges.py), [resolution prompt](https://github.com/getzep/graphiti/blob/main/graphiti_core/prompts/dedupe_edges.py), [edge maintenance](https://github.com/getzep/graphiti/blob/main/graphiti_core/utils/maintenance/edge_operations.py).

The MCP server exposes fact search with temporal filters, direct fact insertion, episode provenance lookup, and status checks. These lower integration effort for hosts that already consume MCP. [Graphiti MCP server](https://github.com/getzep/graphiti/blob/main/mcp_server/README.md).

**Where Ariadne has a better fit.** Both projects have provenance and invalidation, so neither is a defensible novelty claim by itself. Ariadne's distinctive emphasis is explicit epistemic dependency: falsifying a premise changes dependent reasoning, decision validity, the frontier, and permitted next transitions. The inspected Graphiti sources focus on resolving and retrieving temporal relationships. A claim that Ariadne gives more correct final answers still requires behavioral evaluation. Its explicit commands also avoid requiring an extraction model or graph database for the narrow reasoning workflow.

**Cheap transfers:**

| Transfer | Smallest useful version | Estimate | Acceptance signal |
| --- | --- | ---: | --- |
| Source freshness | First document a source locator plus revision convention. Then warn when a referenced local source revision differs; treat this as a request to recheck, not automatic falsification | 0.5 day for convention; 2–3 days for warning | Changing the referenced file makes affected evidence discoverably stale without asserting that its claim is false |
| Compact provenance display | A read-only view traces decision → premise → evidence → source, with current status and invalidation reason, using existing records | 1–2 days | A reviewer can locate why a decision became blocked from one output |
| Temporal counterexamples | Add three small behavioral cases: duplicate evidence, a fact true at a different time, and an actual refutation; score correct routing and dependent invalidation | 1–2 days | The agent does not confuse temporal change with logical contradiction |

The local schema/gate audit found evidence method, rung, receipt, environment, and verdict fields, but no explicit source revision, content hash, observation/expiry times, or freshness enforcement. Passthrough metadata may carry such information without enforcing it. This makes revision-aware warnings a plausible gap; implementation should first reuse available receipt/environment information. Full bitemporal modeling, automatic extraction, a vector store, and a graph database are substantially larger choices and are unnecessary for the first experiment.

## LangGraph: runtime infrastructure that Ariadne can complement

**What LangGraph does better for its intended job.** Persistent checkpoints are organized by thread and execution step. Recovery can retain successful sibling-node writes when another node fails. Separate stores provide cross-thread application memory. The runtime therefore addresses continuing actual agent execution, beyond deciding which reasoning operation should happen next. [Persistence](https://docs.langchain.com/oss/python/langgraph/persistence), [checkpointers](https://docs.langchain.com/oss/python/langgraph/checkpointers).

Interrupts suspend execution for external input and resume through persisted state. Replay and forking can explore different trajectories. Replay after a checkpoint can execute LLM and API calls again; interruption also restarts the interrupted node. Thus a runtime checkpoint is not, on its own, an exactly-once guarantee for external side effects. [Interrupts](https://docs.langchain.com/oss/python/langgraph/interrupts), [time travel](https://docs.langchain.com/oss/python/langgraph/use-time-travel).

**Where Ariadne has a better fit.** LangGraph supplies execution mechanics; its application defines what constitutes sufficient evidence. Ariadne supplies a reusable vocabulary and transition rules for epistemic validity. A recorded runtime checkpoint can preserve an unsupported conclusion perfectly; Ariadne's relevant advantage is making that support question explicit. It is reasonable to position Ariadne as a layer used inside a LangGraph workflow. This is an architectural inference, not an existing integration claim.

**Cheap transfers:**

| Transfer | Smallest useful version | Estimate | Acceptance signal |
| --- | --- | ---: | --- |
| Host boundary recipe | Document one cycle: read Ariadne continuation → host executes the requested operation → record result → recompute continuation; define who owns retries and side effects | 0.5–1 day | A host author can integrate without duplicating epistemic rules |
| Interrupted-host example | Extend an existing recovery fixture or example with a host restart and replayed completion; keep core continuation unchanged | 1–2 days | Restart does not duplicate accepted evidence or reuse an obsolete decision |
| Structured blocking payload | Present existing blocking records as reason, relevant IDs, required evidence, and resumption condition so a host can render the pause | 1–2 days | A host can explain and resolve a block without parsing prose |

These estimates cover a thin recipe/example and serialization of existing concepts. A supported LangGraph adapter with compatibility testing is a separate scope. Ariadne already has substantial crash/recovery tests; duplicating them under another name would not improve the project.

## Mem0 and Letta: popularity context and one useful borrowing

Mem0 primarily targets memory retrieval and personalization. Its current README describes ADD-only extraction, entity linking, and temporal hybrid retrieval; an older description based on repeated UPDATE/DELETE decisions would misstate this snapshot. It is useful for judging ease of adoption, but Graphiti offers a closer mechanism comparison to Ariadne. [Mem0 README](https://github.com/mem0ai/mem0).

One high-value engineering practice is to publish the evaluation recipe and per-case results. Mem0's benchmark project separates ingestion, retrieval, and answer evaluation and explains that model choice and retrieval depth change scores. Ariadne should borrow reproducibility, using its own outcomes: unsupported decisions accepted, false-premise descendants missed, correct next operations, and context/token cost against a plain-markdown baseline. A first small case pack is plausibly 1–3 days; robust superiority claims need repeated controlled runs. Its current teaching tests use deterministic fixtures, so an actual-agent comparison adds information beyond existing crash and handcrafted mutation coverage. [Memory Benchmarks](https://github.com/mem0ai/memory-benchmarks).

Letta's current overview points to an integrated agent harness, terminal UI, app server, channels, desktop/web applications, and persistent memory/identity. That breadth makes it a broader agent-product comparator. Its moved repository also makes casual comparisons against the retired Python V1 implementation unsafe. This bounded study did not audit the new runtime, so it makes no detailed claims about Letta's contradiction handling. [Letta README](https://github.com/letta-ai/letta).

## Evidence limits and recommended order

For the smallest useful improvement, start with a compact orientation over existing state, then one reproducible behavioral case pack, then read-only doctor output. Next evaluate source freshness and a thin host recipe. These recommendations prioritize discoverability and evidence of benefit while preserving Ariadne's narrow core.

This study did not install or benchmark the external systems. GitHub API access was inconsistent, so popularity uses rounded HTML counts. Sources are mutable main-branch/documentation snapshots; moved repositories and documentation redirects were checked, but this note does not claim a release-pinned audit. Feature judgments are specific to the inspected sources; lack of an observed feature is not proof that no extension or example implements it. Effort estimates assume familiarity with Ariadne and exclude publication, production rollout, or a new database/runtime.
