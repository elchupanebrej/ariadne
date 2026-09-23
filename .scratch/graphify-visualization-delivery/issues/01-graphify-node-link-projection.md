# 01: Graphify Node-Link Projection & JSON Export

**What to build:** A pure epistemic graph projection function and CLI output option (`ariadne viz --format graphify-json`) that converts folded Ariadne events into standard NetworkX node-link JSON, mapping nodes to 7 distinct epistemic community groups, attaching provenance/status metadata and markdown card links, and classifying edges with empirical vs hypothetical confidence markers, without requiring Python or external packages.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `buildGraphifyJson` transforms folded graph events into a valid NetworkX node-link structure (`directed: true`, `multigraph: false`, `graph`, `nodes`, `links`).
- [ ] Nodes are grouped into integer communities `0..6` (`Structure`, `Claims`, `Conflict`, `Mechanisms`, `Evidence`, `Transitions`, `Decisions`) matching `TYPE_GROUPS`.
- [ ] Terminal node statuses (`SUPERSEDED`, `WAIVED`, `INVALIDATED`, `REJECTED`) are clearly distinguished in labels and metadata.
- [ ] Nodes contain relative card links (`source_file: .ariadne/cards/<ID>.md`), provenance type, and statement fields.
- [ ] Edges carry `relation` set to the edge type, with `confidence` marked `"EXTRACTED"` for empirical connections (`supports`, `falsifies`, `proves`) and `"INFERRED"` for others.
- [ ] `ariadne viz --format graphify-json` outputs the valid JSON structure to stdout without requiring Python.
- [ ] Automated unit tests verify projection structure and edge/node mappings against fixture events without subprocesses or external dependencies.
