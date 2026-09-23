# 01: Macro Template Scaffolders

**What to build:** Add macro template scaffolding commands (`ariadne template diagnose`, `contradict`, `transition`, `freshness`) to the CLI so that developers and agents can initialize end-to-end epistemic patterns with a single invocation instead of multiple manual node and edge creations.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `ariadne template diagnose` scaffolds a `FRAME`, an initial `OBS`, and two competing `HYP` nodes with `explained_by` edges.
- [ ] `ariadne template contradict` scaffolds a `CTR` node, a `TRF` node with the 4 TRIZ separation principles, and candidate stubs.
- [ ] `ariadne template transition` scaffolds a `TRANS` node with required decommissioning contract fields (`retirement_predicate`, `expiration_deadline`, `cleanup_verification_test`).
- [ ] `ariadne template freshness` generates a pre-commit check script verifying all `sources[].content_digest` against current files.
- [ ] CLI contract unit tests verify all four template commands generate valid, schema-compliant epistemic structures.
