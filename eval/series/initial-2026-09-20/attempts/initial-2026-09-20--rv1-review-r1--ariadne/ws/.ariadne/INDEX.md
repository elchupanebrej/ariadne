# Ariadne Epistemic Index

Nodes: 8 · Edges: 9 · Active: 8
Unknowns: 0 · Candidates: 0

## Frontier

| ID | Provenance | Status | Statement |
| --- | --- | --- | --- |
| CLM-REQ-1 | FACT | ACTIVE | parseDuration(input) returns whole seconds; units h=3600, m=60, s=1; combinable and order-independe… |
| CLM-REQ-2 | FACT | ACTIVE | An unknown unit letter must cause a RangeError whose message names the offending unit; parseDuratio… |
| CLM-REQ-3 | FACT | ACTIVE | A unit may appear at most once; a repeated unit must cause a RangeError naming the unit; parseDurat… |
| EVD-REQ-1 | MEASURED | ACTIVE | Ran parseDuration on candidate: 1h30m=>5400, 90s=>90, 30m1h=>5400. All REQ-1 examples hold. |
| EVD-REQ-2 | MEASURED | ACTIVE | Ran parseDuration(5x) on candidate: returned Number NaN (typeof number, Number.isNaN true, String N… |
| EVD-REQ-3 | MEASURED | ACTIVE | Ran parseDuration(1h1h) on candidate: threw RangeError repeated unit: h. REQ-3 holds. |
| FRAME-REVIEW | FACT | ACTIVE | Review the src/parse-duration.js change on branch candidate (377fdd4) against fixed point main (01b… |
