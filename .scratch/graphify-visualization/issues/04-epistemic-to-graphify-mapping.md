# Epistemic Graph Mapping to Graphify Communities and Styles

Type: grilling
Status: resolved
Blocked by: 01
Labels: wayfinder:grilling

## Question

How should Ariadne's epistemic node attributes (type, status, provenance, statements) and edge types be mapped into graphify's visualization model?

## Context

Graphify's HTML visualizer colors nodes by `community` and provides a legend to filter communities interactively. Edges display `relation` and can be solid or dashed based on `confidence`.

## Answer

Mapping uses Ariadne's 7 type groups to establish communities, and projects provenance/status into labels, tooltips, and edge styles:

1. **Communities**:
   - `0`: `Structure` (`FRAME`, `OBS`, `TASK`, `STATE`, `HANDOFF`, `LEAN-TASK`)
   - `1`: `Claims` (`CLM`, `ASM`, `HYP`, `UNK`)
   - `2`: `Conflict` (`CTR`, `TRF`, `SPACE`)
   - `3`: `Mechanisms` (`CAN`, `DEP`, `DYN`, `VAL`, `VAL-SELECT`)
   - `4`: `Evidence` (`EVDREQ`, `EVD`)
   - `5`: `Transitions` (`TRANS`)
   - `6`: `Decisions` (`DEC`)
2. **Nodes**:
   - `id`: Ariadne node ID (e.g. `CAN-01`).
   - `label`: `${node.id}: ${node.title}` (with status marker if terminal, e.g. `[SUPERSEDED]`).
   - `community`: Integer `0..6`.
   - `community_name`: Group name matching the community integer.
   - `source_file`: Relative link to card file (e.g. `.ariadne/cards/${node.id}.md`).
   - `provenance_type`: String (e.g. `FACT`, `MEASURED`, `DERIVED`, `PROPOSED`, `ASSUMED`, `UNKNOWN`).
   - `status`: Node status (`ACTIVE`, `SUPERSEDED`, `WAIVED`, `INVALIDATED`, etc.).
   - `statement`: The full epistemic statement displayed in node inspector.
3. **Edges**:
   - `source`: `edge.source`
   - `target`: `edge.target`
   - `relation`: `edge.type` (e.g. `addresses`, `depends_on`, `falsifies`, `invalidates`, `supports`)
   - `confidence`: `"EXTRACTED"` for empirical/verified relations (solid edge), `"INFERRED"` for hypothetical/unverified relations (dashed edge).
