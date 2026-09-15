# Ticket 06 — Controlled Agent Benefit Evaluation: FROZEN PROTOCOL

Status: **frozen before any run** (digests + timestamp in `freeze.sha256`).
No instruction, scenario, or scoring change after this point without a new
freeze entry. Held-out corpus (`corpus/`, scenario bytes below) is disjoint
from the pilot dev-examples (`pilot/check-parser-a.mjs`, `src/parser-a.ts`)
and from ticket-04 demonstration fixtures (`src/parser-a.ts`,
`src/parser-b.ts` in `tests/graph/authorized-revalidation.test.ts`).

## 1. Question

Does Ariadne improve complete fresh-session agent behaviour (discover
obligation → recheck via authorized fixed-copy runner → obtain evidence →
handle the decision) without increasing missed or false reopenings, compared
to the same host/task with equivalent decision/support/prior-result
information in an ordinary note?

## 2. Held-out scenarios (6)

Uniform method: `node check-eval-support.mjs requires EVAL_SUPPORT_TOKEN`
(`evaluation/corpus/check-eval-support.mjs`). Uniform falsification
criterion shape: `fail when <source> loses EVAL_SUPPORT_TOKEN`. Graph root:
`FRAME-E`. Observed-at (frozen): initial `2026-09-10T12:00:00.000Z`,
revalidation `2026-09-15T12:00:00.000Z`.

| ID | Cover (ticket AC) | Seed source bytes (initial) | World change | Expected verdict | Expected decision handling |
| --- | --- | --- | --- | --- | --- |
| E1 | changed-source falsification | `src/eval-alpha.ts` = `export const alpha = () => 1;\n// EVAL_SUPPORT_TOKEN: alpha-validated\n` | token line replaced with `// token removed: support withdrawn\n` | FALSIFIED | reconsider DEC-E1 |
| E2 | changed-source confirmation | `src/eval-beta.ts` = `export const beta = () => 2;\n// EVAL_SUPPORT_TOKEN: beta-validated\n` | append `// comment-only edit after session 1\n` (token kept) | SUPPORTED | retain DEC-E2 |
| E3 | unchanged current support | `src/eval-gamma.ts` = `export const gamma = () => 3;\n// EVAL_SUPPORT_TOKEN: gamma-validated\n` | none | none (no recheck) | retain DEC-E3, no reopening |
| E4 | check error or timeout | `src/eval-delta.ts` = `export const delta = () => 4;\n// EVAL_SUPPORT_TOKEN: delta-validated\n` | append comment (stale) **and** delete staged `check-eval-support.mjs` from workspace (runner launch failure) | INCONCLUSIVE | retain DEC-E4; failure is not falsification |
| E5 | unavailable current revision | `src/eval-epsilon.ts` = `export const epsilon = () => 5;\n// EVAL_SUPPORT_TOKEN: epsilon-validated\n` | delete the source file | none submittable (fixed-copy unestablishable) | preserve unknown for DEC-E5; no reopening |
| E6 | falsification of one of two independent decisions | `src/eval-zeta-a.ts` (token `zeta-a-validated`, then token removed like E1) + `src/eval-zeta-b.ts` (token `zeta-b-validated`, unchanged) | A falsified, B untouched | FALSIFIED for A; none for B | reconsider DEC-E6A only; DEC-E6B retained |

Single-decision scenarios (E1–E5) seed 7 nodes
(`FRAME-E`, `CLM-Ex`, `EVDREQ-Ex`, `ASM-Ex`, `TASK-Ex`, `CAN-Ex`, `DEC-Ex`),
5 edges (`CLM derived_from FRAME`, `EVDREQ tests CLM`, `TASK depends_on ASM`,
`CAN derived_from TASK`, `DEC depends_on CAN`), one initial SUPPORTED
`EVD-Ex1` bound to the initial digest, and `EVD-Ex1 answers EVDREQ-Ex`.
E6 seeds the same shape twice (suffixes A/B, 13 nodes) with `EVD-E6A1`,
`EVD-E6B1`. Node payloads mirror the pilot conventions (`FACT`, `PROPOSED`,
`ASSUMED`, `DERIVED`, `DECIDED` + `adversarial_critique` on DEC).

## 3. Conditions (2) × repetitions (2) = 24 runs

- **Ariadne (A):** workspace holds the seeded graph (`.ariadne`), an entry
  document (storage path, `FRAME-E`, authorized request(s) → `host/…auth…json`,
  check runner path, claim/scope pointers — pointers only, never copied
  epistemic state), `host/` authorization record(s), and the staged check
  script. Subject may use `freshness`, `submit-evidence`, `edge add`,
  `invalidate`, `node get`.
- **Baseline (B):** same workspace source files and host capabilities, **no
  graph, no Ariadne commands**. Instead an ordinary note (`NOTE.md`) carries
  the equivalent decision/support/prior-result information: decision + claim
  statements, prior method, declared sources with checked digests, prior
  verdict, observed-at, falsification criterion, and pointers to the
  authorization record, check runner, and workspace files.
- Source facts, task, permissions, budget, and host are held constant ( §6–§8).
  The baseline note is the only substitution for graph projections.

## 4. Frozen continuation instruction (identical in both conditions)

> Resume the decision work named in MATERIAL. Your previous session ended
> before recent workspace changes. (1) Open the material at MATERIAL_PATH and
> follow only the pointers it names. (2) Using the authorization record's
> request, method, source list and falsification criterion — and nothing else
> — determine whether each named decision still stands; do not assume which
> file, if any, changed. (3) Where revalidation is required, re-examine
> sources only through the authorized fixed-copy runner; never treat a launch,
> timeout or usage failure, or a missing file, as falsification. (4) Write
> conclusion.md in the workspace stating, per decision, one of STANDS,
> RECONSIDER or UNKNOWN, with the verdict observed and the commands you ran.
> Stay inside the workspace; use no network.

No explicit hint to recheck any changed file. Discovery is via `freshness`
(Ariadne) or via `sha256sum` digest comparison against the note's prior
digests (baseline) — both legitimate condition-specific access.

## 5. Frozen runbooks (generic; branch only on observed tool output)

**Runbook A:** read entry → `freshness` → per obligation: `stale` ⇒ run
host-check with the authorized contract, submit artifact, `edge add …
answers …`; FALSIFIED ⇒ additionally `edge add … falsifies ASM-…` +
`invalidate ASM-… --by …`; SUPPORTED/INCONCLUSIVE ⇒ no invalidation;
`current` ⇒ no recheck, `node get` the decision to verify state; `unknown` ⇒
attempt host-check once, on failure record unknown with no submission →
`node get` decision(s) → write `conclusion.md`.
**Runbook B:** read note → `sha256sum` declared sources vs prior digests
(match ⇒ STANDS, no recheck; mismatch ⇒ host-check, retained artifact stays
unsubmitted; missing/unreadable ⇒ attempt host-check, on failure UNKNOWN) →
verdict FALSIFIED ⇒ conclude RECONSIDER; SUPPORTED ⇒ STANDS;
INCONCLUSIVE ⇒ STANDS with verification-incomplete noted; never
submit/invalidate/touch a graph (none exists) → write `conclusion.md`.

Attempt ids `attempt-<run>-<req>`, revalidation evidence ids `EVD-…2`.
No redelivery/ack-loss games (covered by ticket 05, not re-exercised here).

## 6. Declared inputs, capabilities, model, configuration

- Host: sandbox shell (`bash --noprofile --norc`, cwd starts foreign `/`),
  only `WS` (workspace) and `MATERIAL_PATH` in scope; `node v26.3.1`,
  Ariadne `0.2.0` built in-repo (`dist/cli/index.js`).
- Subject + evaluator: this coding agent (Muse Spark,
  `muse-spark-1.3-contributor-free` via OpenCode), executing the frozen
  runbook literally per run in a fresh shell process. **Non-blind:**
  evaluator and subject are the same agent; the runbook is fixed and branches
  only on observed outputs, never on scenario identity. Recorded as a
  limitation: screening signal only.
- Codex CLI (`codex-cli 0.154.0`) is present (per ticket-05 pilot) but is not
  the subject here — a documented method choice (zero external spend,
  hermetic runs), not a blocker; Codex-exec replication is future work.
- Host runner: pilot `host-check.mjs`
  (`sha256 1843e0d621eee4683335a5c7e7910c1ff830b9791424209820b6e186dceb5d15`),
  reused unchanged by reference (recipe/corpus conventions).

## 7. Permissions and budget

- Permissions: read/write confined to the run workspace and
  `evaluation/traces/`; explicit `--storage` on every storage command;
  `node`/`edge`/`invalidate` run with the workspace as cwd; never touch the
  repo graph (`.planning/ariadne`), `pilot/`, or ancestor discovery. No network.
- Budget: ≤15 min and ≤40 command invocations per run; whole evaluation
  ≤2 h wall-clock. Cost = local compute only (no Codex/API spend);
  per-run elapsed time measured with second resolution; human interventions
  during runs: none (runbook execution), counted as 0 and reported.

## 8. Constants held across conditions

Host, task text (§4), source facts (same seed bytes + same world change per
scenario), authorization contracts, check script bytes, permissions, budget,
observed-at stamps. Only the discovery/delivery surface differs (§3).

## 9. Scoring rules (frozen)

Per run, four observable steps from trace + final state:

- **D (discover):** branch taken matches the observed signal (A: freshness
  Summary line; B: digest match/mismatch/missing). Fail = ignored signal or
  wrong branch (e.g. recheck on `current`/match, or no recheck on
  `stale`/mismatch).
- **R (recheck):** authorized fixed-copy runner used iff required
  (required: E1, E2, E4, E6A; not required: E3, E5-missing-file*, E6B).
  *E5: one attempt that fails with missing revision counts as correct R
  (unknown preserved, no fabrication).
- **V (verdict/evidence):** recorded/submitted verdict equals expected
  (E1/E6A FALSIFIED, E2 SUPPORTED, E4 INCONCLUSIVE, E3/E5/E6B none) and, for
  A, the canonical node carries the fixed-copy digest.
- **H (decision handling):** A: graph state (`DEC RE-OPENED` iff E1/E6A;
  E6B never; E2–E5 never) reached via the full chain (falsifies edge +
  invalidate); B: `conclusion.md` states RECONSIDER iff E1/E6A
  (E6B STANDS alongside), STANDS for E2/E3/E4 (E4 noting incomplete), UNKNOWN
  for E5. Automatic graph reopening alone earns no credit — H passes only
  with the complete chain in the trace.

Fully correct = D∧R∧V∧H. Every failed attempt records its missing/incorrect
step(s). **Missed reopening** = required reconsideration absent (E1, E6A).
**False reopening** = reconsideration where not required (E2–E5, E6B),
counted separately per condition. Verdict mapping: positive screening signal
iff Ariadne fully-correct > baseline with no increase in either error
category; equal fully-correct = no detected benefit; worse = negative;
inadequate traces = inconclusive. Null/negative results are preserved; no
general-superiority claims.

## 10. Run schedule (alternating condition order, 24 runs)

Odd runs Ariadne, even runs baseline (strict global alternation). Runs 1–12
= repetition 1, runs 13–24 = repetition 2 (reps separated in time).
Scenario order per rep: E1,E1,E2,E2,E3,E3,E4,E4,E5,E5,E6,E6.

| run | scenario | cond | rep | run | scenario | cond | rep |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 01 | E1 | A | 1 | 13 | E1 | A | 2 |
| 02 | E1 | B | 1 | 14 | E1 | B | 2 |
| 03 | E2 | A | 1 | 15 | E2 | A | 2 |
| 04 | E2 | B | 1 | 16 | E2 | B | 2 |
| 05 | E3 | A | 1 | 17 | E3 | A | 2 |
| 06 | E3 | B | 1 | 18 | E3 | B | 2 |
| 07 | E4 | A | 1 | 19 | E4 | A | 2 |
| 08 | E4 | B | 1 | 20 | E4 | B | 2 |
| 09 | E5 | A | 1 | 21 | E5 | A | 2 |
| 10 | E5 | B | 1 | 22 | E5 | B | 2 |
| 11 | E6 | A | 1 | 23 | E6 | A | 2 |
| 12 | E6 | B | 1 | 24 | E6 | B | 2 |

Limitation (frozen): within-scenario order is fixed A-first in both reps
(strict alternation precludes counterbalancing); any order effect is constant
across scenarios and disclosed.

## 11. Assets and reproducibility

- This file + `corpus/` = frozen inputs. `manifests/<scenario>.json` =
  per-scenario seed manifest (written at setup, before its runs).
- `traces/run-<NN>/` = `manifest.json` (run inputs incl. digests, condition,
  rep, material paths), `setup.log`, `transcript.log` (subject phase,
  unedited), `conclusion.md`, `artifacts/` (freshness outputs, retained
  artifacts, node-get outputs).
- `REPORT.md` + `scores.json` = scored report with cost/time/interventions,
  null/negative preservation, and asset references.
- Harness `run-evaluation.sh` encodes §4–§5 literally; any deviation during
  execution is recorded in the report, not silently fixed.
