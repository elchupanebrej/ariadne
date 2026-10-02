# 04: Issue files drift between Status: and **Status:** formats, and production-readiness runs two colliding number series in one directory

**What to build:** One documented status-line convention that every issue file and every skill template follows, plus unique ticket ids within an `issues/` directory — so `grep '^Status:'` style inventories stop lying and new tickets cannot collide with existing ones.

Blocked by: None (can start immediately).

Status: needs-triage

- [ ] Conventional form chosen (plain `Status:` per `docs/agents/issue-tracker.md`, or the bold form — one, documented)
- [ ] Existing issue files normalised (or the doc updated to accept both — but then say so explicitly)
- [ ] Skill templates that emit issue files (to-tickets local template) emit the chosen form
- [ ] Ticket ids unique within each `issues/` directory (series separation documented or files renumbered)

## Evidence (captured 2026-10-02)

- Format drift: `.scratch/production-readiness/issues/13-*.md`…`25-*.md`, all wayfinder tickets, and `epistemic-graph-engine-interface/issues/07` use `**Status:**` (bold); decide-series tickets (`production-readiness/issues/01-12`), triage-labeled specs, and most others use plain `Status:`. A `grep '^Status:'` inventory therefore missed the entire 13–25 implementation series.
- Consequence: a cleanup pass this session created duplicate tickets `production-readiness/issues/13…17` colliding with the existing 13–17 implementation tickets; the duplicates were deleted and reissued as 26–27 + engine-interface 08. The collision was only caught on final verification.
- Id collision: `production-readiness/issues/` holds two numbering sequences side by side — 01–12 (research/decide series) and 01–25 (implementation series, overlapping 01–12 by number-in-filename only because slugs differ). References like "Blocked by: 12" are ambiguous between the two series.
- Drift source: `docs/agents/issue-tracker.md` specifies a plain `Status:` line near the top; the `to-tickets` local template emits `**Status:** ready-for-agent` — the templates themselves disagree.

## Fix directions for triage

Normalise to the tracker-doc form (plain `Status:`) and fix the to-tickets template; or bless bold everywhere and fix the doc + tooling greps. For the colliding series: split into subdirectories (`issues/decide/`, `issues/implement/`), prefix filenames (`d01-`, `i13-`), or renumber the implementation series from 13 as unique (it already starts at 13 — the collision is with decide 01–12 only if referenced by bare number; document "series prefix required in Blocked by").
