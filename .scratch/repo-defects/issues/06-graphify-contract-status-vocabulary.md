# 06: Graphify projection contract (design issue 06) names a narrower terminal-status vocabulary than the shipped behaviour

**What to build:** The graphify projection contract record matches what `buildGraphifyJson` actually does — one terminal-status set, recorded once — so future readers of the design issue do not reimplement the narrower variant.

Blocked by: None (can start immediately; record-fix, not code).

Status: resolved

- [x] `.scratch/graphify-visualization/issues/06-graphify-projection-contract.md` states the shipped four-status terminal set (or explicitly supersedes its `TOMBSTONE_STATUSES` vocabulary)
- [x] The delivery ticket 01 implementation note's deviation is either folded into the contract or linked as the authoritative correction

## Evidence (captured 2026-10-02)

- Design issue 06 (`06-graphify-projection-contract.md`) defines terminal/tombstone labelling via a `TOMBSTONE_STATUSES` vocabulary.
- The delivery ticket `graphify-visualization-delivery/issues/01-graphify-node-link-projection.md` checklist required terminal-label marking for `{SUPERSEDED, WAIVED, INVALIDATED, REJECTED}` — strictly wider.
- The implement agent resolved the conflict toward the checklist and recorded the deviation in its `## Implementation (2026-09-30)` note ("issue 06's `TOMBSTONE_STATUSES` was too narrow vs. the checklist — use the four"); the shipped `src/graph/graphify.ts` marks all four. The design issue itself was left unedited.

## Why this is a defect

The design issues 01–06 are the decided record the map points at ("do not re-litigate them, implement them"). A contract that contradicts shipped behaviour will be followed by the next reader — and the current correction lives only in a delivery ticket note.

## Fix directions for triage

One-line vocabulary fix in issue 06 with a pointer to the delivery note, or a `supersedes` note; no code change needed (shipped behaviour is the agreed one).

## Comments

### Triage (2026-10-02)

Ready for an agent. This is a bounded documentation correction; the shipped four-status behavior and the authoritative delivery note are identified.

### Implement (2026-10-04)

Resolved as a record-fix: contract `06-graphify-projection-contract.md` now defines `TERMINAL_STATUSES = {SUPERSEDED, WAIVED, INVALIDATED, REJECTED}` matching `src/graph/graphify.ts`, marks `TOMBSTONE_STATUSES` superseded, and links the delivery ticket 01 `## Implementation (2026-09-30)` deviation note. UAT: `tests/e2e/repo-defects-06-graphify-contract-status-vocabulary.test.ts` (contract-vs-shipped vocabulary + `buildGraphifyJson` terminal labelling) green; `tests/graph/graphify.test.ts` green.
