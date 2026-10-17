# 27: Prepare Complete Evidence for the Pinned Framework Snapshots

Parent: [26-semantic-core-round-trip-e2e-spec](26-semantic-core-round-trip-e2e-spec.md)

**What to build:** A public deterministic CLI path that opens both accepted Framework Snapshots and gives an external agent a complete, stable, provenance-bound evidence set to inspect and process.

**Blocked by:** None (can start immediately).

Status: resolved

- [ ] The comparison run pins `mattpocock/skills@49dd158d1076134a641b33efb035946536778336` and `backnotprop/pstack@fce11a3442cfd59a21136de0b7010474c6a10ef5` and records each immutable revision.
- [ ] The completeness manifest accounts for every tracked source file and every discovered framework unit as in-scope or explicitly excluded with a reason.
- [ ] Every in-scope source is available as stable evidence chunks with source revision, content hash, and provenance; repeated preparation of the same snapshots produces the same chunk identities and content.
- [ ] Content not yet classified as a Canonical Component is retained byte-identically as source-owned Preserved Remainder and is not added to the shared Extension pool.
- [ ] The public CLI exposes the evidence and manifest without invoking a model or making semantic classifications; deterministic tests cover manifest completeness, chunk stability, and remainder conservation.
