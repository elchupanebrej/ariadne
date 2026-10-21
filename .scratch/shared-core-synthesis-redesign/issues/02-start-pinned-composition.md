# 02: Start and inspect a pinned composition run

Status: ready-for-agent
Blocked by: 01-record-shared-core-decision
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#4-public-command-and-coordinator-contracts)
Traceability: D01, D02, D17, D23; AC01, AC02, AC03, AC17, AC23 ([acceptance oracles](../defect-coverage.md))

## What to build

Expose compose start/status with complete sealed skill/command/asset inventory, immutable IR references, accurate incomplete status and isolated outputs.

## Acceptance criteria

- [ ] Expose compose start/status through the installed lab CLI and its Ariadne bridge; start from an explicit empty base or an immutable base generation, not mutable live index contents.
- [ ] Resolve source references once and pin framework identity, commit, tree, snapshot/manifest/archive digests and discovery-policy identity; distinguish registered aliases from inferred string equality.
- [ ] Inventory every skill, command, repository rule, shared support asset and excluded path with a reason; verify included bytes, executable modes and symlink target/type without following source escapes.
- [ ] For the acceptance snapshots, report 38 skills/190 entries at Matt Pocock revision 49dd158d1076134a641b33efb035946536778336 and 15 skills/238 entries at Superpowers revision bb92a77741419a4ab5f06e711a283343f1ada0c3. Missing required or semantically unreviewed excluded material prevents completeness.
- [ ] Persist versioned immutable references and per-stage input roots using deterministic serialization; all memberships retain real source coordinates and no timestamp-dependent semantic identity is introduced.
- [ ] Return command success separately from run completion, with pending obligations and the next external request. This initial inventory cannot claim accepted atoms, executed behavior or an active generation.
- [ ] An invalid snapshot, malformed source declaration or incompatible base is reported precisely, preserves prior state and never receives permissive metadata defaults.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

