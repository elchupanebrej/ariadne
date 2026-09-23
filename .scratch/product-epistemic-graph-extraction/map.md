# Map: Product Epistemic Graph Extraction

## Destination

An engineering specification (`spec.md` in `.scratch/product-epistemic-graph-extraction/`) defining the architecture, data schemas, epistemic mapping rules, and execution interfaces for extracting a product Ariadne epistemic graph from a git commit chain and current project state.

## Notes

- **Domain & Vocab**: Follows [CONTEXT.md](file:///home/elchupanebrej/winhome/Projects/ariadne/CONTEXT.md). Key entities: `FRAME`, `DEC`, `CAN`, `CTR`, `HYP`, `CLM`, `EVD`.
- **Epistemic Focus Boundary**: Governed by [ADR-0018](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0018-epistemic-focus-and-host-owned-operations.md). Ariadne owns the graph and its validation; LLM orchestration and repository walking belong to the host/agent layer.
- **Public Graph Interface**: Governed by [ADR-0017](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0017-epistemic-graph-as-sole-public-interface.md). Graph mutations use `EpistemicGraph` atomic batches.
- **Strict Provenance**: Governed by [ADR-0007](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0007-provenance-algebra-and-claim-compatibility-gates.md). Commit messages yield `PROPOSED` or `ASSUMED` claims; `MEASURED` is reserved for claims verified by concrete tests (`EVD`).
- **Graceful Degradation**: If `graphify` is present, consume `graphify-out/`; if absent, gracefully degrade to direct codebase inspection.
- **Consulted Skills**: `ariadne`, `codebase-design`, `domain-modeling`, `grilling`, `prototype`, `research`.

## Decisions so far

<!-- the index: one line per closed ticket, enough to judge relevance, then zoom the link for the detail the ticket holds -->

- [01 — Git Commit Extraction and Semantic Filtering](issues/01-git-commit-extraction-and-filtering.md): Defined the `CommitChainSnapshot` JSON schema, ASCII delimited extraction (`\x1e`/`\x1f`), pathspec pruning, and 4-tier semantic relevance filtering.
- [02 — Codebase State Inspection and Optional Graphify Adapter](issues/02-codebase-state-and-optional-graphify-adapter.md): Defined the `ProjectStateSnapshot` JSON schema and `CodebaseStateAdapter` with first-class `graphify-out/` AST community/god-node consumption and a deterministic zero-dependency fallback scanner for arbitrary repos.
- [03 — Epistemic Mapping Schema and Provenance Lattice Enforcement](issues/03-epistemic-mapping-and-provenance-rules.md): Defined cluster-level mapping to `FRAME`/`CAN`, explicit `CTR` tradeoff modeling for refactors, strict `MEASURED` clamping backed by real test paths, and evolutionary `SUPERSEDED` preservation.
- [04 — Incremental Revision Updates and Decision Supersession Lifecycle](issues/04-incremental-updates-and-supersession.md): Prototyped the incremental revision tracking state machine (`git merge-base --is-ancestor`), divergence policy forcing full rebuilds, and stale evidence signaling on test deletion.
- [05 — Two-Phase Pipeline Seam and CLI/Skill Execution Interface](issues/05-two-phase-pipeline-seam-and-cli-skill-interface.md): Prototyped the two-phase pipeline with deterministic Phase 1 collector CLI (`extract-product-context.mjs`) emitting `context-bundle.json` and agent synthesizer skill (`SKILL-product-graph.md`) using `EpistemicGraph.batch()`.
- [06 — Assemble Extraction Specification (spec.md)](issues/06-specification-assembly.md): Assembled the comprehensive, authoritative engineering specification in `spec.md`, consolidating data contracts, mapping schemas, and the execution seam.

## Not yet specified

<!-- in-scope fog you can't ticket yet; graduates as the frontier advances -->

- End-to-end evaluation benchmark: Scoring extracted product graphs against open-source repositories with documented ADRs and established test suites.
- Latent contradiction discovery: Algorithmic detection of architectural divergence where later commits silently violate invariants established in earlier decisions.
- Interactive operator review: An interactive review loop allowing engineers to approve or adjust candidate epistemic nodes before atomic commit into `.ariadne/`.

## Out of scope

<!-- work ruled beyond the destination; closed, never graduates -->

- Embedding LLM API clients directly into core `ariadne` package dependencies (violates ADR-0018 Epistemic Focus Boundary).
- Git mutation operations: Writing commits or altering git history in the target project.
- Replacing external AST engines: Building a bespoke full-codebase AST parser when graphify and standard tools exist.
