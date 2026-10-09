# Spec: Review Disposition

Status: resolved

Closes the mechanical findings two code-review passes left open: duplicated CLI workspace plumbing, two identical frame traversals, re-exports that read as public surface but import nowhere, tracker text that contradicts shipped behaviour, and environmental constraints that live only in an ephemeral handoff. Uses the domain vocabulary from `CONTEXT.md` (Managed File, Derived Projection, Test Seam, Evidence Request Resolution, Rung Floor).

## Problem Statement

Two review passes over recent work produced findings that are not bugs and not features — they are erosion:

- Three commands each carry their own `--storage` workspace resolution; two of the copies are byte-for-byte duplicates, and because the usage string is baked into the error, `briefing` and `submit-evidence` print `freshness` usage when their `--storage` value is bad.
- Two frame walks in the graph layer are identical except for one edge-type filter line, so a defect in the BFS is fixed twice or missed twice.
- Several command modules re-export symbols nothing imports. They read as public surface; they are not.
- Spec and ticket text promises things the code deliberately did not do: a relation that does not exist, an `options` parameter nobody specified, a per-obligation delta that was retracted in the same spec, a git locator the projection must not need. Each correction already exists as an issue comment; the spec bodies still say the wrong thing, and the spec body is what a future reader trusts.
- The working test invocation and the known environmental flakes of this checkout exist only in a handoff file under `/tmp`.

## Solution

Consolidate, delete, correct, document.

- One explicit-workspace resolver beside the implicit one, with the usage string as a parameter, so each command's error tells the truth. The source-observation reader moves beside its freshness types.
- One connected-component traversal with an explicit edge-type filter parameter. The filter is a semantic knob and stays visible: the continuation walk uses the continuation edge set, the freshness walk uses all edges.
- The re-exports nothing imports are deleted. Locally defined exports without importers are left alone; some are deliberate test seams.
- Spec and ticket text is corrected in place, each amendment carrying a `## Comments` note. The Evidence Request Resolution decision is recorded as a new ADR with its rejected alternatives, and its glossary entry gains its "live" definition.
- The verification section of `AGENTS.md` gains the working invocation and the known flakes. Stale spec status lines are inspected one by one and flipped only where every issue in the directory is already resolved.

## Gherkin Scenarios

```gherkin
Scenario: A bad --storage value prints the invoking command's usage
  Given the briefing command is run with an unusable --storage value
  When the command reports its error
  Then the usage text names the briefing command, not some other command

Scenario: Spec status lines tell the truth to an inventory
  Given a spec whose issues are all resolved
  When a status inventory greps for status lines
  Then that spec is not reported as ready for an agent
```

## User Stories

1. As a maintainer, I want one workspace resolver for `--storage`, so that three copies cannot drift.
2. As a CLI user, I want a bad `--storage` value to print the usage of the command I actually ran, so that the error tells me how to fix it.
3. As a maintainer, I want one connected-component traversal behind the two frame walks, so that a defect in the walk is fixed once.
4. As a maintainer, I want the edge-type filter preserved as an explicit parameter, so that the continuation subgraph walk and the freshness whole-graph walk keep their distinct meanings.
5. As a reader of the code, I want no export that nothing imports, so that the module surface tells the truth about what is public.
6. As a future reader of the tracker, I want spec text that matches shipped behaviour, so that I do not implement against a stale promise.
7. As a future reader of the tracker, I want each correction recorded where the tracker's conventions put history, so that the amendment is auditable.
8. As a future agent, I want the verification recipe where I already look for the verification bar, so that the suite runs green on this mount without rediscovering the flakes.
9. As an inventory tool, I want `Status:` lines that tell the truth, so that `grep '^Status:'` does not list finished work as ready.
10. As a future reader, I want the resolution decision recorded as an ADR with its rejected alternatives, so that the asymmetry survives the next review.

## Implementation Decisions

- Explicit workspace resolution for `--storage` lives beside the implicit workspace resolver, and the usage string is a parameter of that resolver. Both existing duplicates are deleted; no command keeps a private copy.
- The source-observation reader moves beside its freshness types. It is graph-shaped plumbing, not CLI plumbing.
- One connected-component traversal with an explicit edge-type filter parameter sits in the graph layer. The two callers keep their distinct filters; unifying their behaviour is explicitly not wanted.
- Dead re-export deletion is limited to re-exports of symbols defined elsewhere that nothing imports through that module. Locally defined exports with no importer are untouched — un-exporting them is churn, and some are deliberate test seams.
- Tracker corrections amend the text in place and append one `## Comments` note per amended file, starting with the triage marker the tracker conventions require. Resolved spec bodies are amended for accuracy; their status lines are not touched by that ticket.
- The Evidence Request Resolution decision is recorded as the next ADR in sequence, containing the asymmetry, the rejected alternatives (strict fail-closed, symmetric, ungated), the statement that the epistemic gate deliberately does not encode it, and the note that no release-compatibility ceremony applies at the current package version. The glossary's Evidence Request Resolution entry gains its definition of "live".
- The verification section gains the working test invocation with its worker cap and timeout, the two known environmental flakes, and the architecture-suite first-run timeout note. No new documentation file is created for three lines.
- Spec status flips are decided per spec by inspecting its issues: flip to `resolved` only where every issue is `resolved`; leave the rest and report which and why.

## Testing Decisions

- These are behaviour-preserving moves, deletions, and text corrections. The existing suites are the test: a green full run is the acceptance bar for every ticket here.
- The single intended behaviour change — a bad `--storage` value printing the invoking command's usage — gets one assertion at the CLI seam, where the usage and error paths are already tested.
- What makes a good test here: assert the user-visible error text and nothing about where functions live. Moves are verified by the suites staying green, not by tests that mention file locations.
- Modules tested: the CLI command layer's usage and error paths. Prior art: the existing CLI command tests that already drive argument parsing and error reporting.
- Any change under `src/` must also pass `npm run test:arch`, per the repository's verification bar. A targeted run without it is not a passing verification.

## Out of Scope

- Any semantic change to the Continuation or the coverage projection (that is `.scratch/evidence-request-resolution/spec.md`).
- The ready-for-agent backlog and its prioritisation.
- Un-exporting locally defined symbols that nothing imports.
- New documentation files beyond the one ADR.
- Changes to the epistemic gate's diagnostics.
- New relations, new coverage status values, or new command flags.

## Implementation Tickets

- `01-consolidate-cli-workspace-plumbing`
- `02-shared-connected-component-traversal`
- `03-delete-dead-re-exports`
- `04-correct-stale-tracker-text` (blocked by the evidence-request-resolution tickets)
- `05-adr-0020-and-glossary-sharpening`
- `06-verification-recipes-and-stale-status-flips`
