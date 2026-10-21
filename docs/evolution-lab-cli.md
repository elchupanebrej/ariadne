# Evolution Lab CLI

The Evolution Lab collects pinned repository snapshots and produces structural
analysis proposals. Composition runs bind evidence to pinned requests and report
pending work, approval, and activation separately. Legacy analysis and
reconstruction commands remain proposal, archive, or historical replay tools;
they do not create an accepted or active generation.

## Build and install

The standalone binary imports the compiled `dist/` files. In a repository
checkout, build before running it:

```sh
npm ci
npm run build
node bin/evolution-lab --help
```

The npm package registers both `ariadne` and `evolution-lab` binaries. After
installing `ariadne-reasoning`, run `evolution-lab --help` or
`ariadne lab --help`. Package preparation builds the distribution before it is
packed.

The dedicated `npm run pack:smoke` check installs the generated tarball into
clean npm, pnpm, and yarn consumers. For each installation it runs both
`evolution-lab --help` and `ariadne lab --help` and checks that the sync and
daemon command grammar is present. This verifies the published binary names
and the forwarding bridge from the packed package.

## Registry and storage

Commands use `.harness-lab/` under the current working directory unless the
handler is given another storage root through its API. The first `sync`
creates a default registry at `.harness-lab/registry.json`. Add local or remote
frameworks there, or edit the generated registry. For example:

```json
{
  "registry_version": "1.0.0",
  "updated_at": "2026-10-13T00:00:00.000Z",
  "frameworks": [
    {
      "framework_id": "fmk:my-framework",
      "name": "My Framework",
      "slug": "my-framework",
      "description": "A local framework repository",
      "repository_url": "/absolute/path/to/my-framework",
      "default_ref": "main",
      "adapter_type": "agent-skills",
      "discovery_patterns": ["skills/**/SKILL.md"],
      "exclude_patterns": [".git/**", "node_modules/**", "dist/**"],
      "max_file_size_bytes": 5242880,
      "tags": [],
      "enabled": true,
      "reference_role": "primary"
    }
  ]
}
```

`--repo` accepts either the registry slug or its `framework_id`. `--commit`
pins a full commit SHA; without it, the default ref is resolved. Snapshots are
stored under `.harness-lab/snapshots/<framework-id>/<commit-sha>/`. `analyze`
writes a structural proposal under `.harness-lab/proposals/analysis/`; it does
not overwrite a canonical accepted-result root. Older IR under `.harness-lab/ir/`
can still be read by legacy tools as historical input.
The sealed snapshot contains `source.tar` and its manifest. Ingestion does not
extract archive members to a `raw/` directory; discovery, validation, daemon
processing, and reconstruction read files through the manifest-verifying
archive reader.

## Extraction scope

Markdown extraction keeps Ariadne's deterministic source-spanned representation
for frontmatter, fenced code, headings, paragraphs, blockquotes, list items,
links, and directives. Its `mdast` field is the real Remark tree produced by
`unified`, `remark-parse`, and `remark-frontmatter` (YAML); standard node fields
and source positions are retained. This parser supports CommonMark plus YAML
frontmatter; no GFM extensions are configured. Bash, `sh`, and
`shell` fences receive lexical tokens and a non-executing Bash subset syntax AST.
The AST models simple commands, pipelines, `&&`/`||` lists, common compound
commands (`if`, loops, `case`, groups, and functions), and redirections. Its
`complete` flag is false when syntax is unsupported or malformed, including
`[[ ]]`, arithmetic commands, command substitutions, and heredoc bodies. The
parser never runs shell commands and does not claim complete Bash grammar
coverage; consumers should treat incomplete ASTs as partial evidence.

## Command workflow

```sh
evolution-lab sync --repo my-framework [--commit <sha>]
evolution-lab discover --repo my-framework [--commit <sha>]
evolution-lab analyze --repo my-framework [--commit <sha>]
evolution-lab prepare --repo my-framework [--commit <sha>]
evolution-lab compose start --request compose-request.json --out <analysis-root> --json
evolution-lab compose prepare --run <id> --stage <stage> --json
evolution-lab compose submit --run <id> --submission <file> --json
evolution-lab compose status --run <id> --json
evolution-lab compose compile --run <id> --assets <assets.json> --json
evolution-lab validate --ir .harness-lab/ir/<framework-id>/<sha>/canonical.json
evolution-lab compare --base <ir-a.json> --target <ir-b.json> [--matrix] [--diff]
evolution-lab reconstruct --ir <ir.json> --target-format <native|portable-skills> --out <dir> [--behavioral]
evolution-lab visualize --ir <ir.json> [--matrix-with <ir-b.json>] --mode <html|tui|svg|json> --out <dir>
evolution-lab synthesize --recipe <recipe.json|recipe.yaml> --out <dir>
evolution-lab eval --harness <ir.json> --benchmark <suite> [--iterations <n>] [--output <path>] [--allow-surrogate]
evolution-lab daemon --config <config.json> [--poll-interval <sec>] [--once]
```

`compose compile --assets` accepts a JSON object keyed by each asset path
declared in the accepted composition plan. Every entry supplies its literal
`content` and may specify `git_mode` and `kind`; undeclared or missing assets
fail compilation.

Synthesis accepts the internal recipe JSON schema and the documented YAML
recipe shape (`name`, `version`, `sources`, `overrides.dimension_defaults`,
and `target_export`). YAML source `include` selectors may use inline or
indented lists. The parser rejects YAML features outside this recipe shape.

`discover` reads the sealed snapshot archive and does not run semantic review or
write accepted IR. `analyze` performs structural extraction and writes a
proposal with explicit pending judgment obligations. Its compatibility flag
`--enable-llm` is rejected with prepare/submit guidance; an injected
`tier2Classifier` callback is never invoked. The legacy `submit`,
`basis-submit`, `core-submit`, and `roundtrip-submit` commands return a
structured unsupported/pending response and do not write the old evidence
store. Submit request-bound work through `compose submit`, which validates the
common `WorkSubmission` envelope and the coordinator's pending request, scope,
and evidence references. Existing old evidence records remain readable as
historical input.

Metis digest writes a content-addressed digest proposal under
`.harness-lab/proposals/digest/` and leaves the active substrate unchanged.
Synthesis writes `synthesis-proposal` artifacts; heuristic recipe selection is
reported as proposal authority, and its response does not claim acceptance or
activation. Both commands reject active substrate output destinations.

`reconstruct-snapshots` reports byte-conservation status for the archived
source projection and explicitly reports that it did not produce an accepted
executable realization. `replay` hashes the saved judgment files it consumed,
uses a disposable evidence store, and labels its complete round-trip result as
historical judgment replay only. It does not claim fresh model or host
execution, composition completion, approval, or activation.

`reconstruct --behavioral` additionally compares baseline and reconstructed
execution traces against the Tier 2 thresholds. Hosts provide a
`behavioralRunner` through `runEvolutionLabCli`; it must execute both forms on
the same benchmark tasks. The option fails with a configuration error when no
runner is injected. Structural fidelity remains the default.

`eval` requires an injected `benchmarkRunner` to produce empirical metrics.
`runEvolutionLabCli` accepts this runner as an API option. The standalone CLI
has no benchmark provider, so it requires `--allow-surrogate` for local
substring-based estimates. Reports label each measurement `empirical` or
`surrogate`; an `EvaluationRun` records its harness configuration hash and
complete metrics. Each of the five benchmark suites contains three distinct
representative tasks. Iterations cycle through those tasks in stable catalog
order, and each trial records its task ID. Surrogate results are estimates and
must not be described as empirical measurements.

The subsystem-level `runEvolutionLabQualityAudit` function returns a gate report with
observable checks and evidence. It executes all 11 entries in the §13 table;
the section's prose says 10, so reports preserve and disclose that count
discrepancy. It validates an actual Canonical IR fixture through the CLI,
requires an injected differential behavior runner for the §5.3 thresholds, and
exercises multi-source conflict resolution, measured ablation/Pareto evidence,
and daemon lock, probe, cache, HMAC, and ledger paths. Missing archive or runner
inputs produce `PARTIAL` or `UNAVAILABLE`; they cannot yield an overall PASS.
Downstream hybrid scores are explicitly unavailable until the host supplies a
measured baseline and updated result; the daemon does not infer scores from
component or policy presence.

`validate --strict` fails when the unnormalized remainder ratio is above zero
or any source-reference extraction confidence is below `1.0`. When the
matching sealed source archive is present, it also checks source hashes,
remainder contents, and byte conservation against that archive. If the
archive is unavailable, validation reports that provenance was not re-read.

Every command accepts `--json` for the versioned execution envelope. The
standalone `evolution-lab` process exits `0` for success, `1` for validation or
quality-gate failure, `2` for invalid arguments, and `3` for an internal error.
Help is plain text:

```sh
evolution-lab --help
evolution-lab validate --help
ariadne lab --help
```

`ariadne lab <subcommand> [flags]` forwards to the same runner and preserves
its output. It maps Evolution Lab's internal-error status `3` to Ariadne's
runtime-error status `2`; statuses `0`, `1`, and `2` pass through unchanged.

The Evolution Lab runner and audit functions are exported from the source
subsystem entrypoint for repository integrations and tests. They are not
exports of the installed package root; package consumers use the installed
`evolution-lab` binary or the `ariadne lab` bridge.
