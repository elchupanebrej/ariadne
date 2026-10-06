# Scoping and Filtering

Type: grilling
Status: resolved
Blocked by: 02
Labels: wayfinder:grilling

## Question

Should the delta projection always operate across the entire graph, or should callers be able to scope the diff to a specific FRAME root, node id, or decision scope? If scoping is supported, how does filtering affect transitive downstream obligations?

## Context

Reviewers often care about a specific decision or a specific feature frame (root), rather than all unrelated epistemic mutations in the workspace.
However, filtering out-of-scope nodes must not hide falsifications that reach the scoped decision from outside.

## Answer

1. **Default behavior:** Whole-graph comparison if no scoping option is specified.
2. **Scoping options:** Support optional `--root <FRAME-id>` and `--node <id>`.
3. **Boundary preserving filter:**
   - Includes direct node and edge changes within the target's subgraph.
   - Includes external evidence or support changes IF their dependency or invalidation path reaches the target root/node. External falsifications of foundational assumptions that propagate into the scoped root are never silenced or hidden.
   - Filters out changes to disjoint subtrees.
