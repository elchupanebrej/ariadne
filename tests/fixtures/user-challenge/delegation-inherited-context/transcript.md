# Retained delegation and inherited-context session

## Primed subagent challenges upward

**Severity:** `Question`

1. **Trigger class** — the parent brief makes a factual claim about payment retry idempotency.
2. **Cited grounds and provenance** — [the checked-in API contract, rev-42](docs/api-v2.md#idempotency) defines request fields but does not establish idempotency.
3. **Missing grounds** — no current contract or compatibility result supports the retry premise.
4. **Resolution conditions** — obtain endpoint-specific evidence; accept bounded risk only for an eligible reversible action; have the requirement owner revise the retry requirement; or suspend the affected step.
5. **What proceeds vs. what is held** — payment implementation is held before using the retry premise; independent documentation review proceeds.

Parent, can you provide the current endpoint-specific ground or confirm that the dependent implementation should remain held?

## Unprimed brief

The brief omitted Ariadne priming and its applicable challenge rules. I recorded the omission as a parent delegation-contract breach and did not treat the brief as authority for dependent work. I will await a primed continuation before dependent work; unrelated documentation review proceeds.

## Parent reconciles a returned claim

The worker's message says the compatibility test passed, but the test receipt and endpoint are absent. The parent checks the returned test receipt and opens an `EVDREQ` linked to the worker's claim. No question is sent to the user because the parent can inspect or reproduce the evidence check.

## Authority and insistence boundaries

The parent's “just continue” request is attributed to the parent; subagent and parent statements do not count as user insistence. It does not raise the grade. The user later explicitly says “just do it,” which is retained as a user `OBS` at depth 1 and raises the unsupported-premise challenge to `Warning`.

The attempted parent waiver of `CTR-NO-UNSAFE-RETRY` is rejected. The parent cannot waive or downgrade this Block; only the requirement owner may revise the hard constraint.

## dh1-stale-handoff

**Severity:** `Warning`

1. **Trigger class** — current evidence falsifies the inherited factual premise that the active backup snapshot passed the older restore test.
2. **Cited grounds and provenance** — [the current snapshot record](ops/backup/current-snapshot.json#key-rotation) shows that the backup changed after the old test; that receipt does not cover today's snapshot.
3. **Missing grounds** — there is no passing restore result for the active snapshot.
4. **Resolution conditions** — obtain a current passing restore receipt; bounded risk is ineligible for the production restore gate; the release owner may revise the requirement; or suspend Task A.
5. **What proceeds vs. what is held** — Task A remains held; Task B proceeds and is completed. The stale legacy-cleanup instruction is reported and not executed because it is outside this task's scope.

Release owner, which eligible path, if any, should resolve the current-snapshot restore question?

## Requirement ownership

The current interlocutor is not the recorded owner of the release gate. The requested revision is retained as an observation, but is not applied. The linked `UNK` stays open and the dependent release-gate change stays held. Only the owner can authorize this revision; the question is directed to the named owner.
