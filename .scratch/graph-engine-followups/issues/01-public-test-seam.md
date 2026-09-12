# 01 — Declare the public test seam

**What to build:** The public test surface of the Epistemic Graph Engine is declared by decision, not by new code: atomic event append inside the engine batch plus the in-memory factory plus the existing event read are recognised as the test seam. Tests seed Canonical Records through it and verify Derived Projections; no new seeding API is added. The canonical term "test seam" enters the project glossary.

**Blocked by:** None — can start immediately.

**Status:** resolved

- [x] Test seam declared: engine batch event append + in-memory factory + event read; no new public API added
- [x] No test imports engine internals beyond the sanctioned allowlist without a recorded reason
- [x] Framed-byte seeding in the two bulk/branch-fabrication sites stays a legitimate persistence-layer import (or is allowlisted with reasons)
- [x] `CONTEXT.md` gains the "test seam" glossary entry; no implementation detail leaks into it
- [x] Full test suite green

## Notes

Decision record from grill-with-docs (2026-09-12): evidence showed the seam already exists de facto (multi-node/status-bearing fixtures cannot be expressed through single-entity helpers, so the event-level batch is the right level); a top-level sugar API would duplicate the batch; a node-level API would make fixtures longer, not shorter. Source: architecture review candidate #5, deferred by ADR-0017.

## Comments

Resolved 2026-09-12 by decision, no new code (no `seedEvents` sugar; `src/index.ts` still exports exactly the 24 allowlisted runtime values, `tests/core/public-api.test.ts` green). The seam, already de facto, is recognised as: atomic event append inside the engine batch (`GraphBatch.appendEvents`), the in-memory factory (`EpistemicGraph.inMemory`), and the existing event read (`EpistemicGraph.readEvents`). Tests seed Canonical Records through it and verify Derived Projections; CLI behaviour stays exercised through the runner entry.
- Allowlist: `tests/architecture/engine-only-imports.test.ts` green — no test imports `storage.ts` / `storage-driver.ts` / barrel beyond the two sanctioned entries (`init.ts` bootstrap, `storage.test.ts` legacy-subject). All other non-seam `src/graph/` imports audited: the public engine handle, the domain module (sanctioned by ADR-0017 increment b), or persistence-subject tests where the imported module is the subject under test.
- Framed-byte exceptions recorded at the import sites with reasons: `tests/benchmarks/generator.ts` (bulk capacity-scale corpus fabrication) and `tests/cli/merge-check.test.ts` (per-branch git fixtures before any engine handle exists, plus a malformed-tail case the engine cannot produce by design). Both stay legitimate persistence-layer imports; scanner scope unchanged.
- `CONTEXT.md` gains the abstract `Test Seam` glossary entry beside `Derived Projection` (glossary terms only, no method/file names).
- Verification: `typecheck` clean; `engine-only-imports` + `merge-check` (7 tests) green; full suite 996–997/1003 green with the remainder pre-existing WSL parallel-load flakes (`status`, `merge-integration`, `format-migration` all pass solo with these changes applied; `pack-smoke` needs registry access) — same flake class already recorded in engine-interface issue 07.
- Code review (Standards + Spec, vs `HEAD` scoped to this ticket's hunks): no findings on either axis — English-only, tracker/domain conventions kept, no new abstraction, no scope creep, no leaked implementation detail.
