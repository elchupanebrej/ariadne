# 0037. Node 24 and 26 supported runtime matrix

Ariadne supports Node.js 24 and 26. Node 26 is the canonical release and benchmark environment; Node 24 remains the compatibility lane. Node 22 is removed from the engine range and release-blocking CI.

The runtime matrix is `^24.0.0 || ^26.0.0`. Node 26 entered Active LTS on 2026-10-28; Node 24 is Maintenance LTS until 2028-04-30; Node 22 reaches end of life on 2027-04-30. The `0.2.0` release can raise the floor before that transition instead of carrying a third runtime through the release.

Authoritative 10K ceiling benchmark evidence runs on Linux x64 Node 24.22.3 and Node 26.13.1. Linux carries the full ceiling; Windows and macOS continue to run smoke and mid-tier evidence on Node 26. Regular CI uses the Linux Node 24 and Node 26 lanes plus Windows and macOS Node 26.

## Status

Accepted

## Considered Options

- Keep Node 22, 24, and 26: rejected because Node 22 is months from end of life and adds a third release-blocking runtime without a distinct compatibility need.
- Support only Node 26: rejected because Node 24 is maintained until 2028-04-30 and remains the safer upgrade target for existing consumers.
- Keep Node 22 and 24 without Node 26: rejected because Node 26 is the current Active LTS and the canonical release environment.

## Consequences

Node 22 users must upgrade to Node 24 or 26 before installing `0.2.0`. Node 22 benchmark evidence remains historical and no longer gates a release. [ADR-0015](0015-linux-ceiling-gate-scope-and-uniform-thresholds.md) is amended in scope: the authoritative Linux ceiling gate now covers Node 24 and Node 26, with uniform thresholds unchanged.
