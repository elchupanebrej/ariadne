# Triage brief — epistemic-focus-improvements issues 02–11 (all `needs-info`)

Context captured 2026-10-02 from the cleanup session; the ten tickets themselves are unchanged. Triage question per ticket: supply the missing maintainer input and move to `ready-for-agent`, close as superseded (cite the superseding artifact), or `wontfix`.

## Sharpening leads (verify before treating as decisions)

- `06-source-bound-evidence-freshness` is plausibly SUPERSEDED: the freshness contract verified DONE in code (`src/graph/evidence.ts`, `src/graph/freshness.ts`, `submit-evidence`/`freshness` CLI, domain + CLI tests — see `.scratch/source-bound-evidence-freshness/spec.md` `## Verification (2026-09-30)`).
- `02-falsification-demonstration`, `08-decision-support-delta`, `09-claim-evidence-coverage` are plausibly covered by decision-based-closure, verified DONE (`waive`/`supersede`/`invalidate` CLI, `WAIVED`/`SUPERSEDED` projections, falsification cascade — `.scratch/decision-based-closure/spec.md` `## Verification (2026-09-30)`).
- `05-bounded-resume-briefing`, `07-read-only-ariadne-doctor`: check against current CLI (`status`, `freshness`, `report`) — may be coverable without new work.

## Genuinely maintainer-blocked (no code can answer)

- `04-host-onboarding-recipe` — blocked on "maintainer selects one host used by an intended adopter".
- `11-single-host-integration-pilot` — blocked on 04 + 05 + "maintainer selects one host and representative workflow".

These need a human choice or an explicit `wontfix`/deferral; an agent cannot resolve them.

## Dependencies among the tickets

03 blocked by 02; 10 blocked by 06 + 08; 11 blocked by 04 + 05 (+ host choice). Triage order that respects edges: 02 → 03, 06/08 → 10, 04/05 → 11.

## Standing constraints

- Records in English; conversation with the user in Russian.
- No commits without explicit user request. No edits to Matt Pocock skills or the harness.
