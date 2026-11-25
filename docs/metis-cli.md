# Metis CLI Reference

Metis is the knowledge substrate and skill digestion subsystem for Ariadne. It collects
pinned repository snapshots, discovers units, builds and validates Canonical IR, coordinates
skill composition, projects navigation views, and verifies behavioral fidelity. It has no
runtime LLM dependency.

## Build and install

All Metis operations are accessible through the `ariadne metis` command family. In a
repository checkout, build before running:

```sh
npm ci
npm run build
npx ariadne metis --help
```

The npm package registers `ariadne` (`dist/cli/index.js`) as the sole canonical binary in `package.json:bin`.
After installing `ariadne-reasoning`, run `ariadne metis --help`. Package preparation builds the distribution
before it is packed.

## Registry and storage

Commands use `.ariadne/metis/` under the current working directory unless given another trusted
storage root through `--storage-root` or the API `storageRoot` option. The first `sync` creates a
default registry at `.ariadne/metis/registry.json`. Add local or remote frameworks there, or edit the
generated registry.
For example:

<!-- metis-example: registry -->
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

`--repo` accepts either the registry slug or its `framework_id`. `--commit` pins a full commit SHA;
without it, the default ref is resolved. Snapshots are stored under
`.ariadne/metis/snapshots/<framework-id>/<commit-sha>/` and Canonical IR under
`.ariadne/metis/ir/<framework-id>/<commit-sha>/canonical.json`. Composition runs and coordinator
manifests live under `.ariadne/metis/composition/`.

The sealed snapshot contains `source.tar` and its manifest. Ingestion does not extract archive
members to a `raw/` directory; discovery, validation, daemon processing, and reconstruction read
files through the manifest-verifying archive reader.

## Extraction scope

Markdown extraction keeps Ariadne's deterministic source-spanned representation for frontmatter,
fenced code, headings, paragraphs, blockquotes, list items, links, and directives. Its `mdast` field
is the real Remark tree produced by `unified`, `remark-parse`, and `remark-frontmatter` (YAML); standard
node fields and source positions are retained. This parser supports CommonMark plus YAML frontmatter;
no GFM extensions are configured. Bash, `sh`, and `shell` fences receive lexical tokens and a
non-executing Bash subset syntax AST.

The AST models simple commands, pipelines, `&&`/`||` lists, common compound commands (`if`, loops,
`case`, groups, and functions), and redirections. Its `complete` flag is false when syntax is unsupported
or malformed, including `[[ ]]`, arithmetic commands, command substitutions, and heredoc bodies.
The parser never runs shell commands and does not claim complete Bash grammar coverage; consumers
should treat incomplete ASTs as partial evidence.

## Command workflow

```sh
ariadne metis status [--format json|human]
ariadne metis sync --repo my-framework [--commit <sha>]
ariadne metis discover --repo my-framework [--commit <sha>]
ariadne metis prepare --repo my-framework [--commit <sha>]
ariadne metis submit --repo my-framework [--commit <sha>] --judgments <path>
ariadne metis continue --repo my-framework [--commit <sha>]
ariadne metis basis-prepare --repo my-framework [--commit <sha>]
ariadne metis basis-submit --repo my-framework [--commit <sha>] --judgments <path>
ariadne metis basis-continue --repo my-framework [--commit <sha>]
ariadne metis core-prepare --base a --target b [--base-commit <sha>] [--target-commit <sha>]
ariadne metis core-submit --base a --target b [--base-commit <sha>] [--target-commit <sha>] --judgments <path>
ariadne metis core-continue --base a --target b [--base-commit <sha>] [--target-commit <sha>]
ariadne metis analyze --repo my-framework [--commit <sha>] --deterministic-only
ariadne metis validate --ir .ariadne/metis/ir/<framework-id>/<sha>/canonical.json
ariadne metis compare --base <ir-a.json> --target <ir-b.json> [--matrix] [--diff]
ariadne metis reconstruct --ir <ir.json> --target-format <native|portable-skills> --out <dir> [--behavioral]
ariadne metis visualize --ir <ir.json> [--matrix-with <ir-b.json>] --mode <html|tui|svg|json> --out <dir>
ariadne metis synthesize --recipe <recipe.json|recipe.yaml> --out <dir>
ariadne metis eval --harness <ir.json> --benchmark <suite> [--iterations <n>] [--output <path>] [--allow-surrogate]
ariadne metis daemon --config <config.json> [--poll-interval <sec>] [--once]
ariadne metis resume-assimilation --submission <path> [--run-id <id>]
ariadne metis verify [--format json|human]

`ariadne metis verify` is the only verification entry point. There is no top-level
`ariadne talos` alias; Talos remains the internal verification harness name.

ariadne metis compose start --request <file> --out <analysis-root>
ariadne metis compose status --run <id> [--out <analysis-root>]
ariadne metis compose prepare --run <id> --stage S01|S02|S03|S04|S07|S08|S09 [--out <analysis-root>]
ariadne metis compose show --request <request-id> [--out <analysis-root>]
ariadne metis compose submit --run <id> --submission <file> [--out <analysis-root>]
ariadne metis compose continue --run <id> [--assets-manifest <json>] [--out <analysis-root>]
ariadne metis compose compile --run <id> [--assets-manifest <json>] [--out <analysis-root>]
ariadne metis compose rebase --run <id> --base <generation> --expected-revision <revision> [--request <file>] [--out <analysis-root>]
ariadne metis compose trial-plan --plan <file>
ariadne metis compose submit-receipts --run <id> --plan <file> --executions <file> [--qualitative <file>] [--out <analysis-root>]
ariadne metis compose eval-summary --plan <file> --executions <file> [--qualitative <file>]
ariadne metis compose verify-fidelity --run <id> --realizations <file> --semantic <file> --differential <file>
ariadne metis compose workflow-proposal --proposal <file>
ariadne metis compose policy --run <id> --policy <file> --expected-revision <revision> [--out <analysis-root>] [--storage-root <trusted-root>]
ariadne metis compose seal --input <seal-input.json> [--out <analysis-root>] [--storage-root <trusted-root>]
ariadne metis compose activate --generation <id> --generation-root <path> --workspace-root <root> --expected-active <generation-id|none> [--git-policy <not-required|required>] [--out <analysis-root>] [--storage-root <trusted-root>]
ariadne metis nav catalog (--generation <id> | --candidate-manifest <path>)
ariadne metis nav route (--generation <id> | --candidate-manifest <path>) --task <json-file>
```

### Semantic tool loop

Metis performs deterministic evidence preparation and judgment persistence only. An external
agent (any vendor) drives the loop: `prepare` returns evidence, provenance, and manifest
references; the agent's LLM makes every semantic decision; `submit` validates the structured
judgment and persists it with evidence references, rationale, and uncertainty; `continue`
reports pending work. No command selects a model provider, reads an API key, or invokes an LLM.
`--enable-llm` is rejected on these seams.

- `prepare` / `submit` / `continue` — source evidence and canonical decomposition (B1–B9
  components plus typed relationships).
- `basis-prepare` / `basis-submit` / `basis-continue` — Semantic Basis review: per-component
  distinctness and whole-source coverage. Negative, uncertain, or unassessed components stay
  visible and never report a successful basis.
- `core-prepare` / `core-submit` / `core-continue` — cross-source comparison evidence and
  Semantic Core / source-owned Extension classification.

`compare` emits deterministic overlap diagnostics only. Its matrices carry
`judgment_state: "pending-external-llm"` and never a semantic alignment label; semantic
comparison comes from the `core-*` loop.

### Composition and Navigation

The composition coordinator orchestrates stages S00 through S12:
- S00 `compose start`: pins source snapshots and starts the run.
- S01–S04, S07–S09 `compose prepare` → `compose submit`: external semantic judgments for atomization, basis audit, shared core, composition plan, workflow proposals, comparative trials, and selection.
- S05 `compose compile`: compiles shared bundles and source realizations.
- S06 `compose trial-plan` → `compose submit-receipts` → `compose verify-fidelity`: source-fidelity evidence.
- S10 `nav candidate compile`: projects the accepted candidate into an isolated output directory and its navigation manifests; it never writes into the live `.agents/skills` tree.
- S11 `compose policy` → `compose seal`: pins the mandatory approval policy and seals an immutable generation.
- S12 `compose activate`: atomically links the approved generation into the workspace.
- `nav catalog` lists skills available in a generation or candidate.
- `nav route` resolves a task JSON file to the optimal micro-skill or macro-workflow.

`compose submit` accepts a typed `WorkSubmission`: `request_id`, `run_id`, `run_revision`, `kind`, `submitter_id`, `verdicts`, `rationale`, and `evidence_refs`. The `verdicts` shape must cover the current request's scope; S03 relations use `block:<key>`/`cell:<a>::<b>`, S04 uses the four plan keys, S07 uses `candidates`, S08 uses `trial_plans`/`trial_receipts`, and S09 uses `selection`. Re-read `compose status` after each accepted submission because `run_revision` changes. The stage-specific verdict contracts live in `src/metis/composition/` and the copy-pastable examples live in `.agents/skills/ariadne-thread/SKILL.md`.

### Operational Pipeline Commands

Synthesis accepts the internal recipe JSON schema and the documented YAML recipe shape (`name`, `version`,
`sources`, `overrides.dimension_defaults`, and `target_export`). YAML source `include` selectors may
use inline or indented lists. The parser rejects YAML features outside this recipe shape.

`discover` reads the sealed snapshot archive and does not run decomposition or write Canonical IR.
`analyze` performs deterministic extraction and persists the result.

`reconstruct --behavioral` additionally compares baseline and reconstructed execution traces against
the Tier 2 thresholds. Hosts provide a `behavioralRunner` through the runtime API; it executes both
forms on the same benchmark tasks. Structural fidelity remains the default.

`eval` requires an injected `benchmarkRunner` to produce empirical metrics. When running standalone
without a provider, `--allow-surrogate` enables local substring-based estimates. Reports label each
measurement `empirical` or `surrogate`. Surrogate results are estimates and must not be described as
empirical measurements.

`validate --strict` fails when the unnormalized remainder ratio is above zero or any source-reference
extraction confidence is below `1.0`. When the matching sealed source archive is present, it also
checks source hashes, remainder contents, and byte conservation against that archive.

`verify` runs the Talos non-compensatory 4-gate verification barrier across schema, DAG acyclicity,
B9 autonomous suites, and architectural invariants.

### Exit codes and output formats

Every command accepts `--json` for the versioned execution envelope. The `ariadne metis` process exits:
- `0` for success
- `1` for validation, quality-gate, or verification failure
- `2` for invalid arguments or syntax error
- `3` for an internal error

Help is plain text:

```sh
ariadne metis --help
ariadne metis compose --help
ariadne metis validate --help
```

All operations are exposed through the single `ariadne` binary under `ariadne metis`.
