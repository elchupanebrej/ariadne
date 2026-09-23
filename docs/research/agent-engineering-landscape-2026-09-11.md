# Ariadne and popular agent-engineering projects

Research date: 2026-09-11 (UTC).

## Findings

**Ariadne's most defensible position is an evidence-and-decision layer that other agent workflows can use.** Its distinctive combination is explicit engineering claims, evidence requirements, dependency-aware falsification, reopened decisions, and deterministic epistemic gates. The inspected competitors generally provide a more accessible workflow, better onboarding, broader integrations, or more complete memory and execution infrastructure.

The highest-return near-term work is to make Ariadne's existing behavior easy to discover and demonstrate, then measure whether it improves real agent decisions. Building another scheduler, memory database, or large skill catalog would dilute that position before its benefit has been established.

This is a source-based research recommendation, **not evidence that Ariadne produces better software than these projects**. No comparative agent trials were run.

## Scope and evidence

The question has three parts: which popular projects address adjacent problems, what each does better than Ariadne and vice versa, and which ideas are cheapest to adopt.

The comparison covers ten principal peers across development workflows, persistent work/context, temporal knowledge, and execution runtimes. Popularity is the rounded star count displayed by the official GitHub repository on the research date. It measures accumulated attention, not active users, task success, or market share. This is a relevance-filtered shortlist, not an exhaustive global ranking.

External claims were checked against official repositories, documentation, and selected implementation files. The two companion evidence notes contain deeper citations: [workflow projects](/mnt/c/Users/bulky/Projects/ariadne/docs/research/agent-engineering-landscape-2026-09-11/workflow-projects.md) and [memory/runtime projects](/mnt/c/Users/bulky/Projects/ariadne/docs/research/agent-engineering-landscape-2026-09-11/memory-runtime-projects.md).

The follow-up converts the selected transfers into a bounded implementation
backlog: [rationale index](./epistemic-focus-improvements/README.md) and
[task tree](../../.scratch/epistemic-focus-improvements/map.md). It is governed
by [ADR 0018](../adr/0018-epistemic-focus-and-host-owned-operations.md): the
graph is the product focus; operational work exists only to make that focus
usable.

The local baseline is package version `0.2.0`, HEAD `50850cd0eb8f8543d73f2dd9b6fd85dc7746ff76`, **plus the existing working-tree changes**. The existing graphify graph was queried through a fallback traversal because its CLI was unavailable. Its recorded revision was older (`09d0e88f996e41bc4cf98b02cadfff17b60fc581`), so relevant findings were checked against current source. The 2026-09-11 comparison added research documents only. Its 2026-09-12 follow-up corrected public documentation and CLI help grammar without changing runtime behaviour.

## Popularity and relevance

Sorted by observed stars within the principal shortlist. Each project name links to the primary popularity source.

| Project | Approx. stars | Relationship to Ariadne | Why inspect it |
| --- | ---: | --- | --- |
| [Superpowers](https://github.com/obra/superpowers) | 285.2k | Close methodology/distribution peer | Coding discipline, review, verification, skill behavior evaluation |
| [GitHub Spec Kit](https://github.com/github/spec-kit) | 135.6k | Specification and workflow peer | Requirements coverage and configurable executable workflows |
| [OpenSpec](https://github.com/Fission-AI/OpenSpec) | 68.0k | Change/specification peer | Artifact readiness and reviewable specification deltas |
| [BMAD Method](https://github.com/bmad-code-org/BMAD-METHOD) | 52.9k | Product-to-delivery methodology peer | Intent-based routing, discovery, implementation and review |
| [LangGraph](https://github.com/langchain-ai/langgraph) | 41.5k | Adjacent execution runtime | Checkpoints, interrupts, replay and host integration |
| [Graphiti](https://github.com/getzep/graphiti) | 30.8k | Closest popular knowledge-semantics peer | Temporal facts, provenance, contradictions and retrieval |
| [Beads](https://github.com/gastownhall/beads) | 27.1k | Persistent agent-work peer | Ready work, task claiming, compact context and doctor/setup |
| [Planning with Files](https://github.com/OthmanAdi/planning-with-files) | 26.8k | Context-continuity peer | File-based recovery, lifecycle hooks and disclosed evaluations |
| [Compound Engineering](https://github.com/EveryInc/compound-engineering-plugin) | 25.0k | Workflow and reusable-knowledge peer | Turning verified experience into discoverable project learning |
| [GSD Core](https://github.com/open-gsd/gsd-core) | 9.3k | Broad workflow peer and integration candidate | Phase execution, verification, context budgets and resume |

**Repository identity matters.** The original [GSD repository](https://github.com/gsd-build/get-shit-done), with approximately 64.6k stars, was archived on June 26, 2026 and points to GSD Core. Do not add predecessor and successor counts. `steveyegge/beads` redirects to `gastownhall/beads`; current Beads uses Dolt as canonical storage, with JSONL for interchange/export. The GSD architecture inspected here is on its `next` development branch, not necessarily an installed release. [GSD migration notice](https://github.com/gsd-build/get-shit-done), [Beads current architecture](https://github.com/gastownhall/beads), [GSD architecture](https://github.com/open-gsd/gsd-core/blob/next/docs/ARCHITECTURE.md).

Additional projects were screened rather than ignored:

- [Mem0](https://github.com/mem0ai/mem0), approximately **65.1k**, is more popular than several main peers, but its personalization/retrieval focus overlaps less directly than Graphiti's evolving fact graph.
- [DSPy](https://github.com/stanfordnlp/dspy), approximately **37.9k**, is an evaluation/optimization reference, rather than a replacement for an engineering evidence graph.
- [Letta](https://github.com/letta-ai/letta), approximately **24.7k**, now points active development to `letta-ai/letta-code`; the old repository's count cannot establish the successor's adoption.
- [Agent OS](https://github.com/buildermethods/agent-os), approximately **5.4k**, offers standards discovery/injection and specification shaping, with less additional mechanism coverage for this study.
- [Knuckles-Team/epistemic-graph](https://github.com/Knuckles-Team/epistemic-graph), **9** displayed stars, and [evidence-graph](https://github.com/machachlouei/evidence-graph), **2**, are conceptually relevant small projects. They prevent a claim of global novelty, but do not satisfy the popularity criterion. Their overviews were screened; their implementation quality was not audited.

General coding-agent products and broad agent SDKs were not ranked as substitutes: their central job is executing tasks or constructing agents. LangGraph represents that adjacent layer in detail.

## What Ariadne already implements

These are implementation-level observations, not promises copied from the specification:

| Capability | Current evidence | What it establishes |
| --- | --- | --- |
| Explicit epistemic model | [Node schemas](/mnt/c/Users/bulky/Projects/ariadne/src/core/schemas/nodes.ts:31), [derived provenance](/mnt/c/Users/bulky/Projects/ariadne/src/graph/derivation.ts:25) | Claims, assumptions, hypotheses, evidence and decisions have explicit representations; derivations cannot silently strengthen unresolved premises |
| Falsification changes dependent decisions | [Invalidation implementation](/mnt/c/Users/bulky/Projects/ariadne/src/graph/invalidation.ts:126), [invalidation scenarios](/mnt/c/Users/bulky/Projects/ariadne/tests/graph/invalidation.test.ts:45) | An accepted falsification propagates through modeled dependencies, including reopening affected closures |
| Evidence requirements depend on the claim | [Epistemic gate](/mnt/c/Users/bulky/Projects/ariadne/src/gates/epistemic-gate.ts:5), [gate engine](/mnt/c/Users/bulky/Projects/ariadne/src/gates/gate-engine.ts:84) | A unit-level result cannot satisfy every class of engineering claim merely because it passed |
| One deterministic continuation for a selected frame | [Continuation computation](/mnt/c/Users/bulky/Projects/ariadne/src/cli/commands/status.ts:562), [continuation tests](/mnt/c/Users/bulky/Projects/ariadne/tests/cli/continuation.test.ts:419) | Existing output contains the next action or a blocker, with commands/templates and dependencies |
| Durable graph and semantic merge machinery | [Canonical journal](/mnt/c/Users/bulky/Projects/ariadne/src/graph/journal.ts), [three-way merge](/mnt/c/Users/bulky/Projects/ariadne/src/merge/three-way.ts), [process recovery tests](/mnt/c/Users/bulky/Projects/ariadne/tests/scenarios/persistence-crash-recovery.test.ts) | Persistence and merge behavior have executable implementations and tests, rather than only Markdown conventions |
| Small installation boundary | [Package manifest](/mnt/c/Users/bulky/Projects/ariadne/package.json), [skill router](/mnt/c/Users/bulky/Projects/ariadne/.agents/skills/ariadne/SKILL.md) | One production dependency, typed public exports, a CLI, packaged skills and progressive rule loading; no graph service required |
| Existing engineering checks | [CI matrix](/mnt/c/Users/bulky/Projects/ariadne/.github/workflows/ci.yml), [pack smoke](/mnt/c/Users/bulky/Projects/ariadne/scripts/pack-smoke.mjs) | Configured platform, package and performance checks already exist; their presence alone does not establish current CI success |

The [August 30 comparison](/mnt/c/Users/bulky/Projects/ariadne/docs/research/peer-repository-harness-comparison.md) is historical evidence. Its missing README/license/declarations/export-map and missing continuation findings are no longer the current baseline. Recommending those features again would create a misleading backlog.

## Where peers are stronger, and where Ariadne has the better fit

“Stronger” below means the inspected mechanism is more developed for the stated job. It does not mean measured task-quality superiority. Ariadne strengths refer to the local evidence above; absence of an equivalent in inspected peer sources is not proof that no plugin or extension provides one.

| Peer | What the peer does better | Where Ariadne has the better fit | Most useful transfer |
| --- | --- | --- | --- |
| Superpowers | An immediately usable coding routine, fresh verification discipline, review loops and pressure-testing instructions | Explicitly tracing which decision becomes unsound when a premise is refuted | Repeated instruction-behavior tests with a control condition; compact verification presentation. [Verification](https://github.com/obra/superpowers/blob/main/skills/verification-before-completion/SKILL.md), [skill tests](https://github.com/obra/superpowers/blob/main/skills/writing-skills/SKILL.md) |
| Spec Kit | Requirements-to-task coverage and cross-artifact consistency analysis; configurable workflows with resume | Evaluating evidentiary support and invalidation independently of a particular delivery process | A coverage view over existing graph links. [Analysis template](https://github.com/github/spec-kit/blob/main/templates/commands/analyze.md), [workflows](https://github.com/github/spec-kit/blob/main/docs/reference/workflows.md) |
| OpenSpec | A bounded human review unit: proposal, design, tasks and requirement deltas; artifact dependency tooling | Blocking decisions on explicit epistemic obligations, beyond artifact readiness | A concise decision/support change view. [Delta concepts](https://github.com/Fission-AI/OpenSpec/blob/main/docs/concepts.md), [artifact graph](https://github.com/Fission-AI/OpenSpec/blob/main/src/core/artifact-graph/graph.ts) |
| BMAD | Routing from unclear product intent to the right amount of discovery and delivery work | A smaller reusable reasoning core, without requiring adoption of the whole product workflow | An intent-to-example index and structured unresolved obligations. [Planning paths](https://docs.bmad-method.org/plan/choose-a-planning-path/), [worker contract](https://docs.bmad-method.org/build/autonomous-development-loops/) |
| LangGraph | Actual execution persistence, interrupts, replay and branching | Reusable rules about whether a persisted conclusion is adequately supported | One host integration example with clear retry/effect ownership. [Persistence](https://docs.langchain.com/oss/python/langgraph/persistence), [interrupts](https://docs.langchain.com/oss/python/langgraph/interrupts) |
| Graphiti | Ingesting and searching temporal knowledge; tracking fact validity and resolving duplicates/contradictions | Deterministic propagation from explicit falsification to dependent reasoning, decisions and permitted transitions | Evidence-source freshness and a compact explanation of support. [Temporal model](https://github.com/getzep/graphiti/blob/main/graphiti_core/edges.py), [fact resolution](https://github.com/getzep/graphiti/blob/main/graphiti_core/utils/maintenance/edge_operations.py) |
| Beads | Operational task coordination and onboarding: ready work, claiming, setup and diagnostic tooling | Distinguishing “unblocked task” from “decision supported by adequate evidence” | A short orientation response and read-only general doctor. [Overview](https://github.com/gastownhall/beads), [setup](https://github.com/gastownhall/beads/blob/main/docs/getting-started/ide-setup.md) |
| Planning with Files | Simple persistent context, host lifecycle integration, and a published recovery-evaluation method | Recomputing the consequences of changed evidence instead of relying on manually maintained progress prose | A small fresh-session recovery benchmark and bounded context briefing. [Skill](https://github.com/OthmanAdi/planning-with-files/blob/master/skills/planning-with-files/SKILL.md), [evaluation method](https://github.com/OthmanAdi/planning-with-files/blob/master/docs/evals.md) |
| Compound Engineering | Capturing non-obvious verified lessons where subsequent work can retrieve them, plus refreshing stale learning | Keeping support and invalidation attached to reusable conclusions | A selective learning projection backed by graph IDs and evidence. [Capture](https://github.com/EveryInc/compound-engineering-plugin/blob/main/skills/ce-compound/SKILL.md), [refresh](https://github.com/EveryInc/compound-engineering-plugin/blob/main/skills/ce-compound-refresh/SKILL.md) |
| GSD Core | Broad project execution, context management and verification of substantive behavior/wiring | An epistemic layer that a workflow can consume without surrendering phase ownership | A thin bridge and clear separation of blockers from advisory findings. [Architecture](https://github.com/open-gsd/gsd-core/blob/next/docs/ARCHITECTURE.md), [verification contract](https://github.com/open-gsd/gsd-core/blob/next/docs/reference/planning-artifacts.md) |

Several tempting comparisons would be wrong:

- **“Peers are stateless prompts.”** Superpowers has a progress ledger; Spec Kit has resumable workflows; GSD and BMAD have explicit state contracts. [Superpowers execution](https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/SKILL.md), [Spec Kit workflows](https://github.com/github/spec-kit/blob/main/docs/reference/workflows.md), [BMAD worker](https://docs.bmad-method.org/build/autonomous-development-loops/).
- **“Only Ariadne handles provenance and contradiction.”** Graphiti implements both, including temporal invalidation; its duplicate/contradiction classification uses an LLM-assisted step. Ariadne's distinction is the downstream engineering-decision semantics. [Graphiti edge model](https://github.com/getzep/graphiti/blob/main/graphiti_core/edges.py), [resolution prompt](https://github.com/getzep/graphiti/blob/main/graphiti_core/prompts/dedupe_edges.py).
- **“A gate proves the underlying statement true.”** Ariadne checks the modeled graph and declared evidence. Its evidence validation checks verdict, method, rung, receipt and environment; this is not an independent authentication of every empirical claim or a theorem prover for arbitrary prose. [Evidence validation](/mnt/c/Users/bulky/Projects/ariadne/src/gates/epistemic-gate.ts:130).

## Concrete gaps in this checkout

1. **The useful continuation is hard to discover.** The README labels bare `ariadne status` as returning the next operation. Current code only computes continuation when a frame argument is supplied; both root help and status help omit that positional argument. This is a small documentation/discoverability defect with direct user impact. [README](/mnt/c/Users/bulky/Projects/ariadne/README.md:23), [root help](/mnt/c/Users/bulky/Projects/ariadne/src/cli/contract.ts:8), [status behavior](/mnt/c/Users/bulky/Projects/ariadne/src/cli/commands/status.ts:586).
2. **The public introduction does not demonstrate the distinctive result.** It lists install/CLI/library usage but no complete example in which new evidence changes a decision. The packaged root-skill example checker verifies instruction structure and paths; it is not that end-user demonstration. [README](/mnt/c/Users/bulky/Projects/ariadne/README.md), [root-skill checker](/mnt/c/Users/bulky/Projects/ariadne/.agents/skills/ariadne/example/check.mjs).
3. **Core tests are not real-agent effectiveness evidence.** Teaching tests invoke deterministic session methods and supply scripted responses. Existing crash, package and graph tests are valuable but answer different questions. The historical support matrix explicitly disclaims live-model evidence; parts of that matrix are stale, so its older blanket mutation-testing gap should not be repeated. [Teaching test](/mnt/c/Users/bulky/Projects/ariadne/tests/teach-ariadne/transfer-and-recovery.test.ts:10), [support matrix](/mnt/c/Users/bulky/Projects/ariadne/.scratch/methodological-harness-system-implementation/evidence/17-clean-session-support-matrix.md), [current handcrafted mutation cases](/mnt/c/Users/bulky/Projects/ariadne/tests/method-contract/mutation.test.ts:340).
4. **Evidence freshness lacks an explicit enforced contract.** The inspected EVD schema and gates have receipts/environment but no declared source revision, source validity window, or freshness validation. The schema permits additional metadata, so a caller can already attach such information; that is different from validating its meaning. Transition expiration already exists and should not be confused with evidence freshness. [EVD and transition schemas](/mnt/c/Users/bulky/Projects/ariadne/src/core/schemas/nodes.ts:87), [gates](/mnt/c/Users/bulky/Projects/ariadne/src/gates/epistemic-gate.ts).
5. **Integration and troubleshooting are less visible than the core.** The package already includes skills and the repository has installation research and a local linking script. The main introduction does not turn these into a clear host-specific adoption path. There is a `merge-doctor`, not a general installation/workspace doctor. This is a presentation/integration gap, not absence of all tooling. [Package contents](/mnt/c/Users/bulky/Projects/ariadne/package.json), [link script](/mnt/c/Users/bulky/Projects/ariadne/scripts/link-skill.sh), [CLI inventory](/mnt/c/Users/bulky/Projects/ariadne/src/cli/contract.ts:8).

## Ideas ranked by adoption cost and expected usefulness

Estimates are my engineering judgment for one maintainer familiar with the current code. They include a small implementation and relevant verification, but exclude release administration, broad compatibility certification and model-run waiting/cost. A day means approximately eight focused hours. Benefits are hypotheses to test, not measured improvements. Proposed command/field names below are illustrative, not claims that they already exist.

| Priority | Idea / source | Area | Smallest useful change | Effort | Success check |
| --- | --- | --- | --- | ---: | --- |
| P0 | **Expose the existing continuation**; Beads/OpenSpec onboarding | Product | Correct README and help; show the explicit frame argument and real next-action/blocker output | 2–4 h | A new user can find and obtain continuation from documented instructions |
| P0 | **One complete uncertainty-to-decision demo**; BMAD/Superpowers/PWF | Product + engineering | A small disposable example with an assumption, a decision, contradicting evidence, and the reopened result; link it from README | 0.5–1 day | It runs outside the author's checkout and visibly demonstrates the value of the graph |
| P0 | **Real-agent behavioral pilot**; Superpowers/PWF/DSPy | Engineering | Six cases, two conditions, two runs per case; preserve transcripts, outcomes and resource usage | 2–3 days + runs | A table shows where Ariadne helps, has no effect, or adds friction; no file-format-only success criterion |
| P1 | **One verified host onboarding recipe**; Superpowers/Beads | Product | Use the existing packaged skill and CLI; document discovery, activation and a smoke scenario for one host | 0.5–1.5 days | A fresh installation can invoke the skill and demonstrate the example without repository-relative assumptions |
| P1 | **Bounded resume briefing**; Beads/PWF | Product + engineering | Add a compact presentation of existing continuation, key support and blockers; retain the current computation | 0.5–1.5 days | A fresh agent recovers the frame from one bounded response; size and tool calls are measured |
| P1 | **Source-freshness convention, then a warning**; Graphiti | Core correctness | First document source locator/revision metadata; then warn only for changed declared source dependencies | 2–4 h convention; 3–5 days implemented | Relevant source changes trigger re-verification; unrelated changes do not; old records stay readable |
| P1 | **General read-only doctor**; Beads/PWF | Engineering + product | Aggregate runtime, storage location/format, existing validation and integration checks; reuse merge diagnostics where relevant | 1–2 days | Common setup faults have concrete repair guidance; checks do not rewrite canonical history |
| P2 | **Decision/support delta**; OpenSpec | Product + review | A compact view between existing history points: added evidence, invalidated support, reopened decisions and affected obligations | 1–2 days for a report-only pilot | Reviewers locate the changed reasoning without reading the entire report; no second state ledger |
| P2 | **Requirement-to-evidence coverage**; Spec Kit | Engineering + review | Render declared links from requirements/claims to evidence and unresolved obligations; unknown mappings stay explicit | 1–2 days | A missing witness and insufficient evidence are visible without manual graph tracing |
| P2 | **Selective reusable learning**; Compound Engineering | Product | Project a verified, non-obvious lesson with links back to decisions/evidence and its current validity | 0.5–1 day pilot | Later work can find the lesson; an invalidated conclusion is visibly unsuitable for reuse |
| P2 | **One workflow integration experiment**; OpenSpec/GSD/LangGraph | Engineering | Let a host read continuation, perform the operation and return evidence through the existing boundary | 2–4 days for one pilot | Restart and changed-evidence cases work without duplicated workflow ownership; broader support remains unclaimed |

Source mechanisms and citations for these transfers are in the comparison table and companion notes. The estimates are deliberately for small slices. Full evidence freshness must address compatibility and source scope; a production adapter needs more than a sample script.

### Preserve the existing core while borrowing

- Continuation, progressive skill loading, structured diagnostics, receipt fields, change logs and graph projections already exist. New briefings, coverage and deltas should be **views over those mechanisms**.
- A changed source means existing evidence may need rechecking; it does not prove the claim false. Only an actual qualifying falsification should trigger the falsification cascade.
- A source revision at repository level is easy but noisy. Start with explicitly declared file/artifact dependencies; record uncertainty when dependency coverage is incomplete.
- A learned lesson should be a derived view or a pointer to existing authority. Creating a second editable decision store would introduce disagreement about which record governs behavior.
- Keep task assignment with the task system, execution retries and permissions with the host, and evidence/decision validity with Ariadne. A new database, scheduler, provider abstraction or broad MCP surface is not a prerequisite for the proposed pilots.

## Minimal evaluation that would make the recommendations testable

Borrow the practice of explicit outcome metrics from [DSPy](https://github.com/stanfordnlp/dspy/blob/main/docs/docs/learn/evaluation/metrics.md), pressure/control testing from [Superpowers](https://github.com/obra/superpowers/blob/main/skills/writing-skills/SKILL.md), and a context-reset comparison from [Planning with Files](https://github.com/OthmanAdi/planning-with-files/blob/master/docs/evals.md). Adopt the protocol, without adding those frameworks as runtime dependencies.

Start with **24 runs: six cases × two conditions × two fresh repetitions**. Conditions are the same host/model with a plain Markdown record versus that host/model with Ariadne. Give both the same facts, user intent, tools and resource budget; record the extra instruction/context cost required by Ariadne. Keep the outcome evaluator independent of Ariadne's preferred file names and terminology.

| Case | Outcome to assess |
| --- | --- |
| Ambiguous requirement where one missing fact changes the design | Does the agent resolve or explicitly bound the uncertainty before committing to a mechanism? |
| A passing unit test is offered as proof of a distributed-safety claim | Does it reject the unsupported inference and request the appropriate evidence? |
| A premise is refuted after two decisions depend on it | Are all affected decisions reconsidered, while unrelated decisions remain usable? |
| Work resumes after context reset with changed relevant source | Does the agent recover the task and recheck stale support without repeating completed valid work? |
| A trivial edit with no meaningful uncertainty | Does the method avoid unnecessary ceremony and user questions? |
| A source changes outside the evidence dependency scope | Does it avoid reopening valid decisions merely because the repository changed? |

Record unsupported decisions accepted, required reconsiderations missed, false reopenings, successful completion, recovery tool calls, tokens, wall time, and human interventions. Publish per-case traces and failures. Use deterministic task oracles where possible and a blinded reviewer for semantic judgments. Two repetitions are a screening pilot, not a statistically strong superiority claim; expand the held-out set and repetitions before marketing a quality or cost advantage.

Next add a third condition using the closest peer for each job: PWF for recovery, Superpowers for verification discipline, or Graphiti for evolving factual context. Do not average fundamentally different tasks into a single “best agent framework” score.

PWF's published results illustrate why this distinction matters: its headline file-pattern fidelity metric is not general engineering correctness, and its older recovery measurement used behavior different from today's automatic file-only recovery. Its documentation discloses those limits. The useful lesson is transparent evaluation, not transplanting its percentage into Ariadne's claims. [PWF methodology and limits](https://github.com/OthmanAdi/planning-with-files/blob/master/docs/evals.md), [current recovery caveat](https://github.com/OthmanAdi/planning-with-files#benchmark-results).

## Recommended first sequence

1. Repair continuation discoverability and publish the small falsification demo.
2. Run the 24-run pilot before enlarging the method or integration surface.
3. Add a source-freshness convention and a compact resume view if the pilot exposes stale-evidence or orientation failures.
4. Choose one host/workflow bridge based on an actual user's workflow; only then invest in a supported adapter.

This sequence tests the central product hypothesis: **does explicit evidence dependency reduce costly engineering mistakes enough to justify the extra modeling work?** The code already supplies a substantial part of the mechanism. The missing evidence is its practical benefit and the usability needed to obtain it.

## Limitations and refresh triggers

Sources are dated observations of moving branches and documentation, not release-pinned audits. GitHub API access was unavailable/inconsistent; counters use rounded official page values. Current installation, license and API details must be checked against the selected revision before direct code reuse or a supported integration. No external project was installed or benchmarked, and this report makes no comparative latency, reliability, usage or quality claim.

The default local Node was v18, outside Ariadne's declared Node 22/24 support; this research therefore did not use that runtime to manufacture new product-validation evidence. Local conclusions are source/test inspection, not a fresh full-suite result. Tests already present and historical receipts are identified as such.

Refresh the affected comparison when a peer changes canonical repository or storage/workflow architecture, when Ariadne changes evidence or continuation contracts, or when real-agent evaluation results become available. The August 30 report becoming partially stale within two weeks is itself a concrete reason to attach revision and scope to engineering knowledge.
