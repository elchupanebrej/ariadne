# 01: Graphify Node-Link Projection & JSON Export

**What to build:** A pure epistemic graph projection function and CLI output option (`ariadne viz --format graphify-json`) that converts folded Ariadne events into standard NetworkX node-link JSON, mapping nodes to 7 distinct epistemic community groups, attaching provenance/status metadata and markdown card links, and classifying edges with empirical vs hypothetical confidence markers, without requiring Python or external packages.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [ ] `buildGraphifyJson` transforms folded graph events into a valid NetworkX node-link structure (`directed: true`, `multigraph: false`, `graph`, `nodes`, `links`).
- [ ] Nodes are grouped into integer communities `0..6` (`Structure`, `Claims`, `Conflict`, `Mechanisms`, `Evidence`, `Transitions`, `Decisions`) matching `TYPE_GROUPS`.
- [ ] Terminal node statuses (`SUPERSEDED`, `WAIVED`, `INVALIDATED`, `REJECTED`) are clearly distinguished in labels and metadata.
- [ ] Nodes contain relative card links (`source_file: .ariadne/cards/<ID>.md`), provenance type, and statement fields.
- [ ] Edges carry `relation` set to the edge type, with `confidence` marked `"EXTRACTED"` for empirical connections (`supports`, `falsifies`, `proves`) and `"INFERRED"` for others.
- [ ] `ariadne viz --format graphify-json` outputs the valid JSON structure to stdout without requiring Python.
- [ ] Automated unit tests verify projection structure and edge/node mappings against fixture events without subprocesses or external dependencies.

## Implementation (2026-09-30)

All checklist items landed; ticket scope was kept to the pure projection + `--format graphify-json` (no `--format graphify` pipeline, no default-viz enhancement — those are tickets 02/03).

- `src/graph/graphify.ts` (new): `buildGraphifyJson(events, { cardsPrefix, name? })` per the issue 06 contract — `GraphifyNodeLinkData` types, `GRAPHIFY_COMMUNITIES` (0..6 plus `other: 7` fallback), `TYPE_GROUPS`/`typeGroup` (moved here from `viz.ts`, single source for both the HTML report and the projection). Terminal label marker uses `{SUPERSEDED, WAIVED, INVALIDATED, REJECTED}` per this ticket's checklist (the issue 06 prototype's `TOMBSTONE_STATUSES` was too narrow). `source_file` is `${cardsPrefix}/${id}.md`; CLI passes root-relative `toRootRelative(..., cards)` so default storage yields `.ariadne/cards/<ID>.md`.
- `src/cli/commands/viz.ts`: `--format graphify-json` branch writes compact node-link JSON to `io.stdout` (unconditional on `--json`, writes no files, no Python/graphify probing); `parseOutputFormat` allows `graphify-json`; usage strings updated (`src/cli/contract.ts` `CLI_HELP` + two test expectations).
- Tests: `tests/graph/graphify.test.ts` (pure, fixture events: structure, communities 0..6, terminal labels, card/provenance/statement metadata, `EXTRACTED` vs `INFERRED` confidence incl. `proves`, JSON round-trip) and one CLI case in `tests/cli/viz.test.ts` (stdout JSON contract + no artifacts written).
- Verified: `npx tsc --noEmit` clean; `tests/graph/graphify.test.ts`, `tests/cli/viz.test.ts`, `tests/cli/contract.test.ts`, `tests/architecture/engine-only-imports.test.ts` all green. Full `tests/cli/` has 4 pre-existing git-subprocess timeout failures (merge/merge-check/merge-integration) on this filesystem, unrelated to this change.
