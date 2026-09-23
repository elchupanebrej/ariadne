# Graphify Export CLI Contract and Schema

Type: research
Status: resolved
Labels: wayfinder:research

## Question

What exact input schema, file conventions, and CLI flags does `graphify export html` require to render an interactive HTML graph, and where does it write output?

## Context

Ariadne needs to project its Epistemic Graph (`GRAPH.jsonl` folded into nodes and edges) into a format digestible by `graphify export html` without depending on Python AST extraction or modifying the canonical epistemic ledger.

## Answer

`graphify export html` accepts a NetworkX node-link JSON file and produces a standalone interactive HTML document using `vis-network`:

1. **CLI Invocation**:
   ```bash
   graphify export html --graph <path/to/graph.json> [--labels <path/to/labels.json>] [--node-limit N] [--no-viz]
   ```
2. **Output Location**:
   The output HTML is written to `graph_path.parent / "graph.html"`. Therefore, if Ariadne passes `.ariadne/reports/graphify/graph.json`, graphify writes `.ariadne/reports/graphify/graph.html`.
3. **Input JSON Structure**:
   ```json
   {
     "directed": true,
     "multigraph": false,
     "graph": {},
     "nodes": [
       {
         "id": "CAN-01",
         "label": "CAN-01: In-memory LRU cache",
         "community": 3,
         "community_name": "Mechanisms",
         "source_file": ".ariadne/cards/CAN-01.md"
       }
     ],
     "links": [
       {
         "source": "CAN-01",
         "target": "CTR-01",
         "relation": "addresses",
         "confidence": "EXTRACTED"
       }
     ]
   }
   ```
4. **Community and Colors**:
   If `.graphify_analysis.json` is omitted, `graphify export html` automatically reconstructs communities from the integer `community` attribute on each node.
5. **Edge Attributes**:
   `relation` becomes the edge label in vis-network. `confidence: "EXTRACTED"` produces solid edges, while non-extracted values produce dashed edges.
