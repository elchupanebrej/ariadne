# 17: Deliver the installed navigator and host result handoff

Status: ready-for-human
Work status: implementation complete; genuine S09 shared-bundle host receipt pending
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
- [ ] A fresh host installs the package, discovers generated skills, loads and executes/inspects a real shared bundle, submits the result and receives valid continuation/recovery/terminal behavior without consulting repository source.
- [x] Cover missing/old binary, invalid result occurrence, changed/missing asset/core, stale generation, unavailable context and required decision cases; these cannot yield a partial route or a scheduler-owned execution.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

## Implementation and verification evidence

Ticket 16 defines the producer contract: `compileAcceptedNavigationProjection` writes the candidate catalog, Master Path, candidate ownership manifest, discovery skills and host request/result examples. This ticket consumes those output paths through the installed `evolution-lab nav` / `ariadne lab nav` commands. Ticket 20 can produce an approved-generation descriptor using the exported `ApprovedNavigationGenerationManifestSchema`, `navigationGenerationManifestDigests` and injected `NavigationGenerationResolver`; the resolver owns filesystem layout and rejects candidates or unapproved manifests. Candidate-manifest mode remains a separate explicit input.

The public-seam suite covers generated candidate open/catalog/show/recommend/route/load/next behavior, validated host result continuation, negative identity and evidence cases, and the unavailable-context/decision checkpoints. The clean package smoke passed tarball validation and npm, pnpm and yarn installs; each installed consumer verified nav schema/feature detection over both command surfaces, ran isolated `compose migrate` flows that preserved the input bytes while leaving the shadow unapproved and activation unchanged, and traversed an installed candidate through load, invalid-occurrence recovery, continuation and terminal. That protocol-flow smoke uses `tests/fixtures/installed-navigation-pilot/outputs.json`, generated from the `acceptedInput()` test fixture; its canonical/mode bodies and host receipts are synthetic. It verifies installed command wiring and host-owned state behavior only, not execution of a genuine accepted shared bundle. `npm run build` and `npm run test:arch` also passed.

The checkout contains no genuine accepted S08 compiled bundle bytes or S09 selected Thread/selection and trial evidence to bind into a candidate, and no host inspection receipt for execution against such a bundle. The only projection producer input available to this ticket is the synthetic `acceptedInput()` test fixture. A fresh package install alone cannot supply the missing artifact identity or execution evidence. The remaining acceptance criterion requires the upstream S08/S09 producer artifacts with their source/generation digests, plus a host receipt that identifies the loaded bundle revision, inspected output, required gate evidence and continuation/recovery/terminal result. Keep this ticket `ready-for-human` until those artifacts and receipt can be recorded.

