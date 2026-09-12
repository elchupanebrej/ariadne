# 03 — One source of truth for node types

**What to build:** Node types are defined exactly once: the validation schemas are canonical and the TypeScript types are inferred from them. The hand-written hierarchy is removed via expand–contract (inferred aliases beside the old names, then migration of the few remaining importers, then deletion), so adding a node type touches one place.

**Blocked by:** None — can start immediately.

**Status:** resolved

- [x] Exactly one canonical definition per node concept; types inferred from schemas
- [x] Hand-written hierarchy deleted; no drift possible between the two dialects
- [x] All consumers compile against the inferred types
- [x] Validation behaviour unchanged (retype only, no semantic change)
- [x] Full test suite green

## Notes

Source: architecture review candidate #3. Wide-refactor shape (expand–contract) because the shared symbol fans out across schema and type importers; only a handful of importers use the hand-written layer, so this stays one ticket. ADR-0005 governs validation strategy, not the types/schemas split — no conflict.

## Comments

Resolved 2026-09-12 on branch `codex/first-version`. `src/core/schemas/nodes.ts` is now canonical: `NODE_TYPES`/`PROVENANCE_TYPES`/`TRANSITION_LIFECYCLE` defined there, all TS types (`NodeType`, `NodeId`, per-type nodes, `CanonicalNode`/`EpistemicNode`/`NodeOfType`) via `z.infer`. `src/core/types/nodes.ts` deleted; 9 importer files repointed to schemas; `src/core/types/provenance.ts` kept (owns the rank lattice) re-exporting consts from schemas. Regression test `tests/core/schemas/node-types-source-of-truth.test.ts` guards absence of the old module/importers plus schema coverage. `tsc` clean, full suite 92 files / 1012 tests green (slow-FS timeouts only under default 15s parallel load; green in isolation).
