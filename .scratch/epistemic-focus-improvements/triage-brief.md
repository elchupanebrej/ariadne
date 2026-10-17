# Triage brief — epistemic-focus-improvements issues 02–11

Context captured 2026-10-02 before triage. The selected route is already specified and delivered in `../source-bound-evidence-freshness/spec.md`. These issue files remain candidate inputs, not canonical implementation tickets; do not duplicate the completed spec or mark unselected ideas ready-for-agent. Close separately completed work as `wontfix` with a pointer to its superseding artifact.

## Sharpening leads (verify before treating as decisions)

- `06-source-bound-evidence-freshness` is superseded: the freshness contract is verified DONE in code (`src/graph/evidence.ts`, `src/graph/freshness.ts`, `submit-evidence`/`freshness` CLI, domain + CLI tests — see `.scratch/source-bound-evidence-freshness/spec.md` `## Verification (2026-09-30)`).
- `03-real-agent-behavioural-pilot`, `04-host-onboarding-recipe`, and `11-single-host-integration-pilot` are delivered by canonical tickets 05 and 06 in the completed source-bound freshness spec.
- `02-falsification-demonstration` still asks for a public, clean-workspace falsification example; the completed pilot/evaluation do not link that example from the introduction. Issues 08–10 remain unselected future candidates and are explicitly out of scope in the completed spec.
- `05-bounded-resume-briefing`, `07-read-only-ariadne-doctor` were checked against `status`, `freshness`, and `report`; those commands and the pilot entry document cover portions, but not either complete requested view.

## Maintainer inputs now recorded in Wayfinding

- `04-host-onboarding-recipe` — the current Codex environment and representative changed-source workflow were selected in Wayfinding ticket 04; the host contract is in ticket 07 and the recipe is delivered by source-bound freshness ticket 05.
- `11-single-host-integration-pilot` — the host workflow was piloted by source-bound freshness ticket 05; its unverified TUI/full in-Codex limits remain documented.

These decisions and delivered artifacts do not make the remaining candidate files canonical implementation tickets.

## Dependencies among the tickets

10 remains blocked by 08; the old dependencies for 03 and 11 are closed with their superseding pilot/evaluation work.

## Standing constraints

- Records in English; conversation with the user in Russian.
- No commits without explicit user request. No edits to Matt Pocock skills or the harness.

## Triage outcome (2026-10-02)

- Issues 03, 04, 06, and 11 are `wontfix` as separate candidates because the
  behavioral evaluation, onboarding recipe, freshness implementation, and
  bounded Codex pilot are delivered in
  `../source-bound-evidence-freshness/spec.md` and its resolved issues 01–06.
- Issues 02, 05, 07, 08, 09, and 10 remain `needs-triage` as unselected
  candidates. The completed source-bound spec records the missing or out-of-
  scope work; none is ready for direct implementation from this backlog.
- The resolved Wayfinding map supplies the host choice, evaluation protocol,
  and test seam. Its selected route is complete; this backlog is retained only
  for future selection and must not be implemented directly.
