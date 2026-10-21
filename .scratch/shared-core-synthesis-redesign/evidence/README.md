# Design-session evidence

Captured: 2026-10-21 UTC
Baseline and current HEAD: `dfcf3a755afc5ad37ecf65ad9fe60c09c52be108`

These receipts support repository observations and the design's scope. They are **not** evidence that the proposed shared-core capability is implemented or that either framework has been behaviorally reconstructed.

| Receipt | Method and result | Limit |
| --- | --- | --- |
| [source-freshness.json](source-freshness.json) | SHA-256 comparison of all 39 paths in the original source-location receipt: no drift; HEAD also matches baseline | Does not inspect every repository file or establish execution behavior |
| [probes-current.json](probes-current.json) | Reran original diagnostic script against current source; exit 1; ten defect signals, supplied-runner counterexample P10, replacement API boundary P11 | Isolated focused public-module fixtures, not full CLI or real agent acceptance |
| [corpus-current.json](corpus-current.json) | Read both sealed tar archives without extracting; compared all included path contents, mode bits and symlink target bytes with manifests. 190/238 entries, 38/15 skills, no mismatches or unmanifested included entries | Verifies the included archived material, not the absent bytes of excluded items, original remote repository completeness, or semantic inventory |
| [frame-report.md](frame-report.md) | Current installed CLI resolves the canonical FRAME branch in `.planning/ariadne` and reports the expected claims/decision append | Cards remain PROPOSED provenance; not empirical delivery proof; installed CLI version differs from some current source surfaces |
| [frame-freshness.txt](frame-freshness.txt) | CLI freshness reports 0 current, 0 stale, 0 unknown sources | **Zero evidence sources checked**; not a clean source/evidence freshness guarantee |
| [graph-vocabulary.json](graph-vocabulary.json), [graph-orientation.txt](graph-orientation.txt) | Query terms selected from actual graph vocabulary, then bounded graphify query | Old graph, no navigation source nodes, truncated result: orientation only |
| [design-validation.json](design-validation.json) | Local document consistency checks, source/receipt preservation checks and final review findings | Checks design artifacts; no production tests or future semantic acceptance claimed |
| [original-receipts-sha256.json](original-receipts-sha256.json) | Checksums of original diagnostic artifacts captured at design review | Original scratch files are untracked here, so Git cannot independently establish their starting bytes; this inventory supports subsequent comparisons |

Original [diagnosis receipts](../../skill-synthesis-defect/evidence/) are preserved. New observations are stored here. The archive scanner initially treated only regular tar entries as files and therefore incorrectly flagged Matt Pocock's `AGENTS.md`; inspecting tar type `2`, target `CLAUDE.md`, and git mode `120000` resolved that scanner error. The corrected receipt records this method. Archive preservation acceptance includes symlink type/target as well as file bytes; do not follow arbitrary source links during validation.

## Reproduction

From the repository root:

```sh
rtk proxy node --import tsx .scratch/skill-synthesis-defect/diagnostics/reproduce.mjs --out /tmp/ariadne-shared-core-diagnostic.json
rtk proxy python3 .scratch/shared-core-synthesis-redesign/evidence/capture-current.py --out /tmp/ariadne-shared-core-current
rtk proxy ariadne report FRAME-modular-skills --format markdown
rtk proxy ariadne freshness FRAME-modular-skills
```

The diagnostic's exit 1 is the expected observed-defect result; a loader exception is a reproduction failure. `capture-current.py` returns nonzero on source drift, archive/hash/mode mismatch or wrong pinned skill counts; it reads local archives and writes only its explicit output directory. The checked-in receipts are the design-session observations; later changed results should be written elsewhere and compared, never overwrite the original diagnosis receipts.

## Current causal interpretation

H02 (missing mandatory accepted-result integration) remains supported by source inspection and fresh isolated probes. H01/H04/H05 are insufficient explanations: command choice, v1 Thread migration and old-state corruption alone cannot explain fresh fixture failures. Intrinsic source incompatibility H03 remains unknown; this session did not ask an external model to adjudicate all source semantics or execute all skill behaviors.

Existing tests with supplied runners and preseeded Thread remain useful tests of their narrower contracts. Current native/portable reconstruction helpers and navigation are retained as implementation resources, not treated as evidence of a common-core compiler already existing. No production `src/`, existing skills, old snapshots or canonical graph files were modified during the design session.

## Design review record

The author reviewed the proposal against the ten explicit design questions, all R01–R10 and D01–D25, and the accepted ADR boundary constraints. This is a single-agent review, not an independent multi-model or empirical architecture review.

Corrections made during review:

1. Cross-source redundancy must not make the per-source basis audit impossible; S02 establishes within-source independence and S03 factors shared meanings, then audits the selected canonical set.
2. Final generation hashes cannot be embedded in their own hashed output closure; per-stage build roots and detached approval/activation roots avoid cycles, and evaluated bodies are not rerendered with later roots.
3. The navigator's pre-approval pilot needs the same commands against an explicit candidate manifest. Candidate IDs stay distinct from approved generation IDs and require no stored host execution state.
4. A post-pointer-swap audit failure means the new generation is active with audit repair pending. It cannot be reported as old-state rollback without a second real pointer operation.
5. A discovery-root symlink alone does not give arbitrary multi-open readers snapshot isolation. Supported host reads pin a generation; filesystem/host pilots gate the broader deployment claim.

The spec leaves concrete semantics, task-trial sufficiency and filesystem/host support as explicit future evidence obligations. It resolves repository facts and API ownership now without inventing a merged workflow or asking the user to decide facts that can be inspected.
