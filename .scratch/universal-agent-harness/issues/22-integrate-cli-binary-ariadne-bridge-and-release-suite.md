# 22: Integrate CLI Binary, Ariadne Bridge & Release Suite

**What to build:** Unified CLI binary entrypoint (`bin/evolution-lab`), Ariadne command bridge (`ariadne lab`), POSIX exit code mappings, JSON envelope formatting, and complete system end-to-end integration and architectural invariant test suite.

**Blocked by:** 18-implement-multi-modal-visualizer-and-offline-reports, 20-implement-empirical-evaluation-and-ablation-optimizer, 21-implement-continuous-drift-monitoring-daemon

Status: resolved
Work status: completed

- [x] Wire up global executable entrypoint `bin/evolution-lab` registered in `package.json` exposing all subcommands (`sync`, `discover`, `analyze`, `validate`, `compare`, `reconstruct`, `visualize`, `synthesize`, `eval`, `daemon`)
- [x] Enforce deterministic POSIX exit codes (0 Success, 1 Validation Failure, 2 Missing Target/Config, 3 Internal Error) and standard JSON envelope schema
- [x] Implement optional command bridge `ariadne lab` connecting Ariadne CLI to the evolution lab engine
- [x] Wire comprehensive end-to-end integration test suite exercising the entire pipeline from ingestion to evaluation
- [x] Verify repository architectural invariants via `npm run test:arch` with 100% green pass rate
- [x] Validate zero documentation drift against `spec.md` and ADR-0021 through ADR-0030

## Completion notes

The standalone runner retains its four exit classes. The Ariadne bridge maps
Evolution Lab internal-error status `3` to Ariadne's runtime-error class `2`.
The installed package root continues to expose the previously accepted exact
runtime and type allowlists; domain behavior is covered through the exported
Evolution Lab subsystem entrypoint.

Integration commit: `1439d6c3f831b175f932e9c94d2d405fd0f2aab7`.

Verification passed: focused subsystem and CLI suite (70 tests), typecheck,
build, architecture suite (2 tests), and packed clean-consumer checks across
npm, pnpm, and yarn. The packed checks cover help grammars, JSON output, success,
negative verdict, invalid arguments, and internal errors through both Lab
entrypoints and Ariadne's root CLI.
