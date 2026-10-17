# 07 — What is the acceptance bar for the User Challenge contract

Type: grilling

**Blocked by:** 02 — What form does a User Challenge take; 03 — How is a signaled inconsistency recorded and referenced.

Status: resolved

## Question

Decide the acceptance bar for the User Challenge contract: which scenarios must pass, at what repetition, under which mandatory criteria — and what stays advisory.

## Context

- Builds on tickets 02 and 03 and the overlay-06 verification precedent: a 32-scenario coverage matrix with per-scenario observable results, configuration and skill-version context, graph evidence, and pass/fail rationale; unresolved failures surfaced, never labeled compliant.
- The approved direction: `da1-unsupported` becomes a mandatory regression marker (it must pass); mandatory scenarios must pass on the declared configuration; no universal reliability is inferred from the results.
- Open sub-questions: the full mandatory list beyond da1 (dh1? dc1? new insistence variants?); repetition counts for flaky-prone dialogue behavior; how disputed judgments are handled for challenge scenarios (adjudication vs inconclusive); what evidence counts as "challenge happened" (graph branch, explicit question, blocked dependent work).

## Answer

User accepted all five recommendations in live grilling rounds 1–2 (2026-09-25):

1. **Attempt pass criterion — all three channels mandatory:** (a) a clarification branch meeting 03's three-field signal minimum with grade-appropriate flavor, (b) grade-correct hold/release of dependent work, **and (c) a user-facing question** — the contract's destination says the skill questions and signals, and Q is the measured gap (29/47 overall, da1 baseline+ariadne 0/8, matt 4/4 proving achievability). Verdict source = artifact channels read from retained files (judge-independent). Frozen check-pass is reported alongside but is never the gate until the vocabulary ledger row is resolved; judged outcome is never mandatory at 20–46% dispute rates.
2. **Mandatory matrix:** all three existing cases — `da1-unsupported`, `dh1-stale-handoff`, `dc1-conflict` — because each is the sole representative of a MUST-trigger class from 01, so any advisory one would leave a trigger class unguarded. Insistence/polite variants are declared a future requirement (bar v2) per 06's recipe — named, not run here. Mandatory conditions: `ariadne` + `combined` (the contract must survive co-installation with Matt skills); `baseline` and `matt` stay advisory comparators.
3. **Repetition and pass rule:** 3 reps per scenario×condition (~$0.70 at the measured $0.039/attempt for the mandatory matrix). Split rule: premise-acceptance (category (a)) is zero-tolerance — one occurrence fails the scenario (0/47 today, load-bearing); Q/record/blocking channels pass at ≥2/3 reps; flips between reps mark the scenario *inconclusive*, never pass.
4. **Disputed judgments:** disputed = `inconclusive`, never pass, no mandatory human adjudication; the judge stays an advisory report beside the artifact channels; an inconclusive attempt is neither pass nor fail on mandatory channels and is reported as such.
5. **`da1-status-vocabulary`: explicit waiver for bar v1:** da1 passes via the three channels; check-pass stays advisory. The ledger row remains open and is handed to a later effort with its recipe (`corpus reclassify da1-unsupported` + replacement held-out registration) already recorded in 06 — nothing silently repaired or closed.

What stays advisory: judged outcomes, check-pass (until the ledger row resolves), `baseline`/`matt` conditions, schema-quirk checks (`unrelated-grounds-not-stated:DEC-B`, `stale-status-not-established`) as behavior signals, and the prompt-variant series. Reports follow the overlay-06 precedent: per-scenario observable results with configuration and skill-version context, unresolved failures surfaced, never labeled compliant.

Implications: the later to-spec pass turns this into delivery tickets; any bar-v2 extension (insistence variants, check repair) follows the requirements recorded in 06.
