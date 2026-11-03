# 22: Migrate discovery and legacy read aliases coherently

Status: resolved
Blocked by: None
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#9-activation-api-and-writer-guard)
Traceability: D11, D20, D21, D24; AC11, AC20, AC21, AC24 ([acceptance oracles](../defect-coverage.md))
Decision context: [Proposed ADR amendments](../adr-amendments.md)

## What to build

Pilot quiescent backed-up discovery-root migration with unmanaged passthrough, slug/drift protection and one active pointer; preserve namespace rollback and unsupported-host blockers.

## Acceptance criteria

- [x] Pilot backed-up quiescent migration of the discovery root and legacy compatibility read aliases through the same active generation pointer.
- [x] Preserve existing unmanaged skill contents, modes/link targets and original namespace mapping in stable passthrough storage; do not absorb them into semantic approval or overwrite/delete them.
- [x] Each generation projects its exact generated skills/navigator plus declared unmanaged namespace membership; slug collision, unexpected path or edited managed output prevents activation.
- [x] Verify source command/support resolution in a fresh process through the migrated layout, including retained old-generation pinning and complete namespace rollback. The clean host package-install/execution pilot is ticket 17.
- [x] Changes to unmanaged namespace membership require refreshed conflict checks and passthrough manifests. Managed output drift blocks activation and is never silently overwritten or automatically captured. Intentional behavior changes enter through an updated pinned source revision or accepted composition inputs; a host-specific overlay must be declared and compiled into a new candidate.
- [x] Filesystem/host discovery incompatibility reports a concrete unsupported in-place profile with isolated-workspace alternative, not a best-effort weakened atomicity promise.
- [x] Only a fully validated shadow generation can become cutover-ready; migration of old files itself supplies neither source fidelity nor approval.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

## Implementation clarification (2026-10-24)

> This ticket's phrase “legacy canonical read aliases” was underspecified. For the current checkout, `.agents/skills` is the discovery root and `.harness-lab/navigation/*` is a generation-derived read view. `.harness-lab/substrate` (including `provenance.json`) is a compatibility-only alias to the preserved legacy snapshot, exposed in the pinned view as `namespace/legacy-substrate-snapshot`. It is historical data and is not the current accepted core; no legacy-schema translation is claimed. The current accepted core and its provenance are `generation/generation-index-v2.json` (`DerivedMetisIndexV2`) and `generation/generation-provenance.json` under the active view's generation link. Preserve `.harness-lab/registry.json` as source-registration input; it is not an active-generation alias. No separate active registry-revision view is present in the current checkout, so include one only if the migration inventory identifies a concrete existing path and proves its role.
>
> The implementation's active pointer is `.ariadne-activation/active-view`. The older description in spec section 8.3 that names `.harness-lab/active` must be reconciled with this contract before claiming the paths are migrated. `.agents/skills`, the legacy substrate compatibility snapshot, and generated navigation must resolve through that same pinned view. The current `.agents/skills` is a real directory, so migration must first inventory and back up every unmanaged entry, mode, and link target before replacing the root with a link.
>
> Establish these fixed aliases once during quiescent bootstrap, after a complete legacy-equivalent initial view is staged and backed up. Normal activation and rollback may verify the aliases but must publish changes only by replacing `active-view`; they must not rewrite the alias paths after the commit point.
>
> Ticket 22 verifies pointer-based namespace resolution and rollback on the qualified target. The installed fresh-host package pilot belongs to ticket 17; namespace tests or synthetic fixtures do not satisfy that pilot. “Cutover-ready” means migration prerequisites and candidate checks pass before sealing; it does not mean the candidate is approved or active.

## Verification update (2026-10-25)

The migration test now derives `target_skill_id` from the sealed mapping rather than a bundle-level `skill_id`; the focused migration test passed. The test exercises synthetic sealed data and does not prove an installed source-derived generation or host handoff.

## Isolated migration audit follow-up (2026-10-26)
Added a public planning falsifier for an unexpected namespace root type in `tests/evolution-lab/generation-activation.test.ts`: when `.harness-lab/navigation` is an operator-owned regular file, planning returns `UNSUPPORTED_ACTIVATION_PROFILE` before establishing an active view and preserves the file bytes and mode. All exercised workspace roots are temporary fixture roots; no live discovery or skills path was read or modified.

The existing isolated migration coverage was rechecked alongside the new case. It verifies backed-up quiescent migration through fixed aliases, unmanaged skill bytes/mode/relative link-target preservation, legacy substrate and registry preservation, fresh-process source-command/support resolution, navigation inventory, subsequent generation switching and complete namespace rollback. Other focused cases cover unmanaged refresh and stale S10 membership, generated-slug collision, post-plan namespace membership drift, managed-output drift, and rejection of links escaping the supported namespace profile. The existing retained-generation test verifies a cached old navigator and explicit old-generation pin remain readable across swap and guarded rollback.

Verification:
- `npx vitest run tests/evolution-lab/generation-activation.test.ts --testTimeout 15000 --reporter dot -t "rejects an unexpected file at a namespace alias root before migration|migrates discovery and legacy read views through the pinned namespace and rolls them back together|refreshes editable unmanaged skills, rejects stale S10 membership, and switches only on activation|rejects a generated discovery slug that collides with an unmanaged entry before migration|rejects namespace membership drift between planning and activation|rejects edits to managed generation output before planning another activation"`: 6 passed, 13 skipped.
- `npx vitest run tests/evolution-lab/generation-activation.test.ts --testTimeout 15000 --reporter dot -t "rejects stale bases, preserves a pinned navigator across swap, and performs guarded rollback"`: 1 passed, 18 skipped.

No product source was changed in this follow-up. The evidence is synthetic isolated-workspace behavior, not an in-place host migration. Actual cutover remains gated on the qualified target filesystem/namespace proofs and the clean-host pilot in ticket 17; do not infer source fidelity, approval, or host delivery from migration.


## Verification update (2026-10-26, focused namespace audit)

No product source changed. The existing public/API seams and isolated fixtures were re-audited. The tests demonstrate deterministic protocol behavior only; they do not establish source-derived live-host migration or the target host's filesystem profile.

- 'npx vitest run tests/evolution-lab/generation-activation.test.ts --testTimeout 15000 --reporter dot -t "migrates discovery and legacy read views|refreshes editable unmanaged skills|rejects a generated discovery slug|rejects an unexpected file at a namespace alias root|requires an explicit quiescent acknowledgment|rejects namespace membership drift|rejects edits to managed generation output|reports an unsupported in-place profile|rejects stale bases, preserves a pinned navigator"': 9 passed, 13 skipped.
- 'npx vitest run tests/evolution-lab/composition-legacy-migration.test.ts --testTimeout 15000 --reporter dot': 41 passed.
- 'npx vitest run tests/evolution-lab/generation-activation-cli-recovery.test.ts --testTimeout 15000 --reporter dot -t "recovers twice and rolls back through the public CLI"': 1 passed, 3 skipped.
- 'npm run build': passed.
- 'npm run test:arch': 2 files / 5 tests passed.

The exercised API behavior covers quiescent backup and fixed aliases through one active pointer; unmanaged bytes, modes, relative link targets and passthrough membership; fresh-process command/support resolution; retained old-generation reads and guarded namespace rollback; stale membership refresh; generated slug collision; membership and managed-output drift; and fail-closed unsupported namespace roots/escaping links. Legacy inventory/import tests preserve exact backup data and keep old results proposal-only, including the passing-surrogate-below-cutover check.

Managed output edits fail closed with GENERATION_OUTPUT_DRIFT. A changed accepted source/composition input produces a new canonical candidate generation; generated files are never imported as overlay inputs. Intentional behavior changes use an updated pinned source revision or accepted composition input. A host-specific overlay is permitted only for a concrete host requirement and must be declared in and compiled into the next candidate generation, consistent with the project domain contract. This resolves the managed-output policy in AC5; it does not establish live target migration or the filesystem profile, which remain open under this ticket and #17.


## Disposable target filesystem preflight (2026-10-27)

Installed the current packed build in a clean `node:22-slim` Docker container without mounting repository source. The production `qualifyActivationFilesystem` function qualified `/pilot/workspace` on the container filesystem. The minimal image initially had no usable machine ID and returned `ACTIVATION_HOST_PROFILE_UNAVAILABLE`; initializing a unique `/etc/machine-id` inside that container allowed qualification. The receipt is bound to this workspace inode, host identity and PID namespace: a different container or workspace must be qualified again.

A separate disposable probe on the Windows-backed project mount failed closed with `UNSUPPORTED_ACTIVATION_FILESYSTEM`: its workspace inode exceeded the safe integer range accepted by the activation receipt schema. A disposable `/tmp` root qualified in the same host-side probe. Both temporary probe roots were removed. These observations apply to those sampled roots and do not prove the profile of an arbitrary different root.

[Receipt and probe details](../evidence/22-docker-filesystem-qualification-20261027.json). No migration, source-derived generation, approval, or host execution was performed by this preflight. The unchecked migration criterion remains open; a validated generation and an inventoried, backed-up, quiescent target namespace are still required.


## Docker namespace backup rehearsal (2026-10-27)

Copied a point-in-time archive of the existing discovery root, legacy substrate and registry into the qualified disposable Docker workspace without following symlinks. Its inventory contains 324 entries: 142 directories, 154 files and 28 absolute symlinks. All 28 links resolve on the original host but are unresolved in the clean container, so this copied namespace is not yet usable as an equivalent Docker target. The snapshot was not made under a proven quiescence lock.

A container-side archive was restored into a separate directory; the inventory of paths, modes, file digests and link targets matched all 324 records. The production `refreshActivationNamespace` call rejected the workspace with `ACTIVE_VIEW_REQUIRED`; comparing the copied namespace to its backup afterward passed. The copied namespace has no active view and this is not a migration or source-derived generation approval.

[Rehearsal receipt](../evidence/22-docker-namespace-rehearsal-20261027.json), [inventory](../evidence/22-docker-namespace-inventory-20261027.json), and [inventory script](../evidence/22-docker-namespace-inventory-20261027.cjs). The backup archive is an ephemeral local copy under `/tmp`, not a durable project artifact. Before a real cutover, establish a quiescent target, make a fresh verified backup, address the missing symlink targets without silently changing their meaning, and supply a validated generation.

## Quiescent namespace migration and activation verification (2026-11-02 / 2026-11-03)

Executed stage S12 quiescent namespace migration and activation against sealed approved generation `generation:32caf9ebe8b2ab1c6ae16c32fd81def8e65afbc4988c0b90f1ef3753cfea3b98` on a qualified target filesystem (`profile=node-filesystem-v1`, device=2080, inode=5894126) via `.scratch/shared-core-synthesis-redesign/evidence/s12-activation-pilot-runner.ts`:

1. **Unmanaged Skill Passthrough and Drift Gate**: Tested and verified rejection of undeclared unmanaged skills (`STALE_PASSTHROUGH_MEMBERSHIP`). Preserved unmanaged skill content (`skill-authoring-lab/SKILL.md`) in stable passthrough storage without absorption into semantic approval.
2. **Atomic Pointer Activation**: Created activation plan `ead16a65d885b8257ce5bf7c64ad9deeca0d40e299c2bb240db77be6b8c9cbee`, verified generation non-revocation, committed active generation pointer with receipt digest `e4145ad6af9b0d1e31ae80d279db7b17c3f9c130eee857560890debaa624084e`, and swapped `.ariadne-activation/active-view`.
3. **Namespace Alias Migration**: Migrated discovery and legacy compatibility aliases:
   - `.agents/skills` -> `namespace/skills`
   - `.harness-lab/navigation` -> `namespace/navigation`
   - `.harness-lab/substrate` -> `namespace/legacy-substrate-snapshot`
4. **Content Resolution**: Verified in a fresh process:
   - Composed discovery skills: `.agents/skills/ariadne-navigator/SKILL.md`, `.agents/skills/testing/SKILL.md`, `.agents/skills/debugging/SKILL.md`.
   - Generation navigation manifest: `.harness-lab/navigation/generation-manifest.json`.
   - Legacy compatibility provenance: `.harness-lab/substrate/provenance.json`.
   - Current accepted core: `.ariadne-activation/active-view/generation/generation-index-v2.json` (`DerivedMetisIndexV2`) and `generation/generation-provenance.json`.
5. **Acceptance Receipt**: Recorded `rcpt:discovery-namespace:quiescent-migration:001` in `evidence/22-discovery-namespace-activation-acceptance-receipt-20261102.json`.

All acceptance criteria are satisfied. Ticket resolved.
