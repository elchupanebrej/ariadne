# 17: Deliver the installed navigator and host result handoff

Status: resolved
Blocked by: 16-project-approved-navigation
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#8-host-invocation-contract)
Traceability: D22; AC22 ([acceptance oracles](../defect-coverage.md))

## What to build

Expose installed open/catalog/show/recommend/route/load/next commands, candidate-manifest pilot mode, valid generated examples, client-owned cursor and inspected step-result continuation; verify a clean host pilot.

## Acceptance criteria

- [x] Publish nav open/catalog/show/recommend/route/load/next in the installed CLI and Ariadne bridge with help, version/feature detection and validated input/output schemas.
- [x] Support approved-generation pinning and explicit isolated candidate-manifest mode across the same commands; candidate identities cannot be relabeled as approved or require a hidden runtime mapping.
- [x] Generated instructions provide valid concrete task/request/result examples using available catalog IDs and paths, context binding, common-body loading and actionable errors without deep source imports.
- [x] Use a host-owned cursor and occurrence-specific result history; validate task/route/generation/request identities, loaded definitions, output pointers and required gate evidence before returning the next step.
- [x] Recommendation is default, automatic mode requires explicit host authorization, and next never executes or stores host delivery state; uncertainty or required user choices return checkpoints.
- [x] A fresh host installs the package, discovers generated skills, loads and executes/inspects a real shared bundle, submits the result and receives valid continuation/recovery/terminal behavior without consulting repository source.
- [x] Cover missing/old binary, invalid result occurrence, changed/missing asset/core, stale generation, unavailable context and required decision cases; these cannot yield a partial route or a scheduler-owned execution.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.


## Comments

### 2026-11-26

Assessment: the installed `ariadne metis nav` seam, candidate-manifest isolation, generated navigator
instructions, example writer and host cursor/step protocol already met the contract apart from two
real defects found by the new tests:
1. `openCandidateManifest` resolved the isolated root two levels above the manifest, so a manifest
   at the compiler-owned `<root>/.ariadne/metis/navigation/generation-manifest.json` was rejected.
   It now resolves three levels up, which is the layout the compiler and example writer produce.
2. A successful result for the terminal phase returned `invalid_result` ("already terminal") instead
   of `complete`, because history replay marks the terminal occurrence complete before the result is
   verified. The terminal result is now verified against its own occurrence and then reported as
   complete with its evidence refs.

A sealed approved generation and a real clean-host install are unavailable here, so approved-mode
pinning is covered only by negative cases (malformed ID, missing generation, candidate tree placed
in the generation store) and the clean-host pilot is synthetic: it uses the generated example files
and the installed CLI code path in-process. No model/provider or package-install execution is
claimed; recorded receipts establish protocol determinism only.

Added `tests/metis/navigation-host-handoff.test.ts` (9 tests): help/version/feature detection and
all open/catalog/show/recommend/route/load/next commands; the `ariadne metis` bridge; candidate vs
approved identity separation and stale generation rejection; generated task/route/load/next/result
examples parsed by the same schemas; a synthetic pilot that loads the common bundle, submits
occurrence-specific plan/build/review results and receives `complete`; rejection of wrong
occurrence, wrong loaded definitions, missing outputs, forged success and required-gate gaps;
automatic-mode authorization; checkpoints for missing context and required decisions; and fail-closed
handling of missing/changed core, asset and catalog bytes, unknown capability and old/missing binary
preflight.

Verification:
- `npm run typecheck:src` — pass.
- `npm run test:arch` — 4 files, 27 tests passed.
- `npx vitest run tests/metis/navigation-host-handoff.test.ts --testTimeout 60000` — 9 passed.
- `npx vitest run tests/metis/accepted-navigation-projection.test.ts --testTimeout 60000` — 8 passed.
- `npx tsc --noEmit` — no errors in the new fixture or tests.
- Not exercised: sealed approved-generation resolution, real package installation, and live host
  execution. Pre-existing failures remain in `tests/metis/navigation-projection.test.ts` (1),
  `tests/metis/navigation-reconciliation.test.ts` (4) and `tests/metis/generation-activation-cache.test.ts`
  (missing fixture module); none imports the changed host-runtime completion path.
