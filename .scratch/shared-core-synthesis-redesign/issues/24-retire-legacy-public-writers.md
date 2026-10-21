# 24: Migrate assimilation callers and retire every legacy writer

Status: ready-for-human
Blocked by: 22-migrate-discovery-namespace, 23-route-analysis-entrypoints
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#5-existing-modules-keep-change-call-retire)
Traceability: D01, D06, D19, D24; AC01, AC06, AC19, AC24 ([acceptance oracles](../defect-coverage.md))
Decision context: [Proposed ADR amendments](../adr-amendments.md)

## What to build

Migrate assimilation fast/resume/polling, daemon and direct SDK/promotion callers; delete independent active-write branches and enforce writer/import architecture rules before in-place cutover is enabled.

## Acceptance criteria

- [ ] Route assimilation initial/fast/resume flows, polling/daemon detection and direct SDK/promotion callers through the accepted-result and generation activation authority.
- [ ] Both fast and resumed runs retain the complete staged source inventory, identities, source-only/identical members and pending work; neither creates a copied/default Thread or fabricated evidence.
- [ ] Daemon/polling only observes changes or prepares deterministic analysis; host provider choice, semantic execution, delivery scheduling and retries remain outside the CLI.
- [ ] Delete direct active index/file writes, bare legacy promotion and independent digest/resume activation branches only after their callers have migrated; no permanent dual-write or fallback bypass survives.
- [ ] Architecture/writer checks reject forbidden graph storage imports, new independent approved writers and any attempt to promote without a complete ApprovedGeneration.
- [ ] Withhold a required semantic/behavioral receipt and exercise every public writer: no active output changes and no false completion. Valid inputs use the single tested pointer boundary.
- [ ] Enable in-place cutover only after discovery/read aliases, namespace ownership, legacy callers and qualified filesystem support agree; unsupported environments remain blocked.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

## Implementation status (2026-10-22)

Assimilation start/resume now route through composition requests and request-bound work submissions; polling and the daemon report upstream observations without dispatching delivery or mutating snapshot/index state. The direct substrate resume/index writers and navigation multi-file writer were removed. Legacy staging promotion rejects session manifests and delegates only a complete `ApprovedGeneration` bound by an `ActivationPlan` to the generation activation authority. Missing submissions remain pending, and the focused tests verify that active pointers, indexes, and Thread sentinels remain unchanged.

The production host receipt and qualified filesystem activation adapter are not available in this checkout. Therefore in-place cutover remains blocked and this issue needs human-owned host integration before its remaining acceptance criteria can be completed.

Verification run: impacted suites (7 files, 69 tests), `npm run build`, and `npm run test:arch` (2 files, 6 tests) passed.

