# Read-only Ariadne doctor

Type: task
Status: needs-info
Blocked by: none
Rationale: [07](../../../docs/research/epistemic-focus-improvements/07-read-only-ariadne-doctor.md)

## Outcome

Provide a single diagnostic for local CLI/runtime/graph usability that makes no
change to the graph or host.

## Scope

- First decide whether an existing command can satisfy this need.
- If not, report runtime compatibility, resolved storage root, graph
  readability, invalid references, projection health, and repair pointers.
- Return structured results suitable for a host or a human.

## Verification

Valid and corrupt workspace fixtures produce distinct diagnoses; both leave a
byte-for-byte unchanged graph and workspace.

## Non-goals

No install/migration command, host task inspection, or automatic repair.
