# 04: Finish the legacy surface purge

Status: resolved

**What to build:** Resolve the last public-surface ambiguity after the naming migration. Decide
whether `ariadne talos` remains a documented alias or is removed in favor of `ariadne metis verify`.
Remove or explicitly internalize the unreachable proposal CLI modules left from the old runner
stubs, and make the help surface and purge guards agree with the decision.

**Blocked by:** None (can start immediately).

- [x] `ariadne --help` and `ariadne metis --help` expose only canonical commands or a documented alias.
- [x] No CLI dispatcher or help entry references a removed proposal command.
- [x] The legacy proposal modules are deleted, or documented as internal adapters with no public entry.
- [x] The architecture purge guard asserts the chosen surface and stays green.

## Comments

- `ariadne talos` is removed. Verification is exposed only as `ariadne metis verify`;
  the former command module is now the internal adapter `src/cli/commands/metis-verify.ts`
  (`runMetisVerify`), and its JSON envelope reports `command: "metis"`, `subcommand: "verify"`.
  No canonical doc or workflow depended on the alias, and ADR-0035 already forbids deity subcommands.
- Deleted the unreachable legacy proposal CLI modules with no production caller or internal
  consumer: `src/metis/cli/{prepare,basis-audit,core-classification,roundtrip-judgment,replay,submit,continue}.ts`.
  Removed the `replay` export from `src/metis/cli/index.ts`. Domain engines under
  `src/metis/evidence/`, `src/metis/roundtrip/`, and `src/metis/reconstruction/` are unchanged.
- Deleted `tests/metis/replay-saved-judgments.test.ts` because its subject (the legacy
  `metis replay` command) is deliberately removed. Its decomposition, reconstruction, and
  round-trip domain paths remain covered by `decomposition`, `reconstruct-snapshots`, and
  `roundtrip-judgment` suites.
- Purge guard now asserts that the top-level `talos` alias and all seven legacy proposal
  modules stay gone. Root help and `docs/metis-cli.md` record the decision.
