# 10: Preserve complete source command and target behavior

Status: ready-for-agent
Blocked by: 09-compile-portable-source-realizations
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#5-existing-modules-keep-change-call-retire)
Traceability: D09, D11; AC09, AC11 ([acceptance oracles](../defect-coverage.md))

## What to build

Support original aliases/arguments, mode/context binding, hermetic script/template/binary closures, exact archive modes/link types, and required native execution targets; unsupported profiles remain blocked.

## Acceptance criteria

- [ ] Compile original source command aliases, arguments and namespace mappings into source-specific bundle-instance/context bindings without discarding alias information.
- [ ] Invoke a relocated source command under its declared profile and verify correct selected mode, required context and full transitive script/template/reference/binary closure.
- [ ] Reject missing or semantically identified undeclared required assets, ambiguous aliases, unknown required compatibility, unsatisfied input contracts and unsafe paths instead of permissive defaults.
- [ ] Restore original source archives independently with exact included bytes, executable modes and symlink target/type, accurately labeling this as archival conservation.
- [ ] Compile required native executable projections through the same accepted recipes/loader when portable output cannot represent a required source behavior; do not substitute archived originals for reconstructed execution.
- [ ] A profile lacking a required native capability/adapter is reported unsupported and blocks its fidelity claim; do not generate unrelated host-native discovery overlays.
- [ ] Preserve source ordering, context contracts and source-specific constraints across portable/native invocation and distinguish them from archive byte identity.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

