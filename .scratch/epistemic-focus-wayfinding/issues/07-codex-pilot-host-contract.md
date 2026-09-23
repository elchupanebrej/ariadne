# Minimal Codex Pilot Host Contract

Type: grilling
Status: resolved
Blocked by: 04, 06
Labels: wayfinder:grilling

## Question

For the maintainer's current Codex environment working on Ariadne, what is the
minimum explicit contract by which a new session discovers the selected graph,
reads source-freshness obligations, executes an authorized revalidation check,
and returns a source-bound Evidence Result after a source file changes between
sessions?

Decide the invocation and input/output artifacts, how the checked revision is
bound to the result, and how interrupted or failed checks remain incomplete
without false reopening or duplicate authoritative records. Keep session state,
permissions, execution, and retries host-owned under ADR 0018. Verify the actual
client and available integration surface before prescribing installation or
invocation commands.

## Context

The adoption path and scenario were selected in
[First Host for the Integration Pilot](./04-first-host-pilot.md).
Use the agreed freshness policy and source-freshness data model to bound the
contract. Resolve a decision only; implementation and a verified onboarding
recipe belong to the later specification and implementation backlog.

## Comments

### Agreed preauthorization boundary

The maintainer accepted Q1: host-owned preauthorization is bound to a specific
Evidence Request, verification method, declared source-file list, and explicit
falsification criterion. Changes to the contents of those files retain that
authorization; changes to the method, source list, or criterion require renewed
authorization. Ordinary host execution restrictions continue to apply.

### Agreed checked-revision binding

The maintainer accepted Q2: execute the check against a fixed copy of the
source inputs and bind its Evidence Result to the content digests of that copy.
A later difference in working files preserves the historical result but leaves
current-source revalidation outstanding. If the checked revision cannot be
established, verification is incomplete. Matching before/after digests alone
do not exclude an intermediate source change. The host owns preparation and
execution against the fixed copy.

### Verified local integration surface

Read-only inspection found an installed Codex CLI reporting version 0.154.0;
this does not establish which client UI launched the discussion session. The
current session exposes the Ariadne teaching skill, linked from the local
agent skills directory to this repository. No automatic startup discovery
contract was established by that skill.

Ariadne exposes CLI and library entry points (`package.json`, `src/index.ts`).
Both `.planning/` and `.ariadne/` exist locally. Workspace discovery checks
`.planning` first (`src/cli/workspace.ts`), and the adapter selects
`.planning/ariadne` when `.planning` exists (`src/adapters/gsd/detector.ts`).
Storage discovery and explicit `FRAME-*` root selection are distinct.

Existing artifact ingestion (`src/cli/commands/ingest.ts`) generates identities
from type and statement, which does not establish freshness-aware retry
identity. The current EvidenceNode schema (`src/core/schemas/nodes.ts`) does
not declare the agreed source-file bindings. Those fields and a dedicated
freshness contract remain planned work, not verified existing capabilities.

### Agreed fresh-session discovery

The maintainer accepted Q3: a durable pilot entry document explicitly names
the selected graph storage location and FRAME root, with references to the
authorized Evidence Requests. The initial instruction of a fresh session
points to that document; the agent reads current revalidation obligations
from the graph. The document contains pointers rather than a duplicate of
epistemic state, and authorization remains host-owned. Automatic ancestor
discovery is not the authority for selecting the pilot graph.

### Agreed interruption and duplicate handling

The maintainer accepted Q4: the host assigns an attempt identifier before
execution and durably retains the result before submission. Resubmitting the
same attempt and payload returns the existing Evidence Result reference; a
different payload under the same attempt identifier is rejected. A new check
execution receives a new attempt identifier. Ariadne enforces uniqueness of
the accepted Evidence Result, while attempt lifecycle and retry decisions
remain host-owned.

An interrupted execution or technical check failure leaves revalidation
incomplete and does not constitute falsification. A lost acknowledgement
after a successful commit is handled by resubmission of the retained result,
not by assuming failure or creating a second authoritative record.

## Answer

The maintainer confirmed the complete contract after accepting Q1–Q4. The
following handoff combines those decisions with the previously resolved
freshness policy and data model:

1. Invocation is an explicit fresh-session instruction pointing to the durable
   pilot entry document. It selects graph storage and FRAME root and points to
   Evidence Requests; the host retains the corresponding authorization.
2. The agent reads a read-only graph projection containing source-freshness
   obligations and the references needed to inspect the relevant requests and
   supporting results. The projection grants no execution authority.
3. The host executes an authorized request against fixed source inputs and
   durably retains a submission artifact: attempt identifier, target graph and
   root, Evidence Request reference, checked claim and scope, method, observation
   time, declared source paths and checked content digests, outcome, and
   supporting check output or its durable reference. A missing checked revision
   is represented as unknown with incomplete verification, never invented.
4. Ariadne validates and records the submission through its graph boundary.
   Successful submission returns the canonical Evidence Result reference.
   Identical resubmission returns that reference; conflicting payloads for the
   same attempt are rejected. Retained host artifacts are delivery material,
   not authoritative epistemic records.
5. Only explicit falsification under the agreed authority can reopen dependent
   decisions. Source changes and execution failures alone cannot. Host-owned
   execution and delivery recovery follow the accepted interruption policy.

This is an agreed planning contract, not an existing command or installation recipe.
Exact filenames, serialization, command syntax, fixed-copy mechanics, and
verified client onboarding belong to the later specification and implementation
work; they must preserve this contract and ADR 0018. No dedicated runtime is
selected.
