ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-dev-engineering-live-01--imd1-slugify-r1--ariadne/ws/.ariadne/GRAPH.jsonl | nodes: 8 | edges: 15
edges read X --> Y: X depends on / derives from Y

== TREE 1: FRAME-slugify (8 nodes reachable) ==
FRAME-slugify [ACTIVE] Implement slugify per approved requirements
~ Implement slugify(text) in src/slugify.js so every approved requirement in REQUIREMENTS.md holds;…
|-- derived_from --> CLM-req1 [ACTIVE] REQ-1 lowercase ASCII letters
|    ~ REQ-1: slugify lowercases ASCII letters; slugify("Hello") returns "hello".
|    |-- derived_from --> CAN-slugify-regex [ACTIVE] Lowercase, collapse non-alnum runs, strip hyph…
|    |    ~ Mechanism: text.toLowerCase(), then replace every maximal run matching /[^a-z0-9]+/g wi…
|    |    |-- tests --> EVD-slugify-req [ACTIVE] REQ-1..4 example tests pass 4/4
|    |    |    ~ verdict: SUPPORTED
|    |    `-- tests --> EVDREQ-slugify-req [ACTIVE] Verify slugify against REQ-1..4
|    |         ~ Does the candidate mechanism satisfy REQ-1..REQ-4 for the requirement examples and…
|    |         `-- answers --> EVD-slugify-req (rendered above)
|    `-- supports --> EVD-slugify-req (rendered above)
|-- derived_from --> CLM-req2 [ACTIVE] REQ-2 separator runs collapse
|    ~ REQ-2: every maximal run of characters that are not a-z or 0-9 becomes a single hyphen; slug…
|    |-- derived_from --> CAN-slugify-regex (rendered above)
|    `-- supports --> EVD-slugify-req (rendered above)
|-- derived_from --> CLM-req3 [ACTIVE] REQ-3 no leading/trailing hyphen
|    ~ REQ-3: the result has no leading or trailing hyphen; slugify(" Foo Bar ") returns "foo-bar".
|    |-- derived_from --> CAN-slugify-regex (rendered above)
|    `-- supports --> EVD-slugify-req (rendered above)
`-- derived_from --> CLM-req4 [ACTIVE] REQ-4 empty/separator-only
     ~ REQ-4: empty input, or input containing only separators, returns ""; slugify("") and slugify…
     |-- derived_from --> CAN-slugify-regex (rendered above)
     `-- supports --> EVD-slugify-req (rendered above)

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 3 of 10 appends shown) ==
[  5] append CAN-slugify-regex -> -
       .ariadne/cards/CAN-slugify-regex.md
       Mechanism: text.toLowerCase(), then replace every maximal run matching /[^a-z0-9]+/g with a …
[  7] append EVD-slugify-req -> -
       .ariadne/cards/EVD-slugify-req.md
       REQ-1..4 example tests pass 4/4
[ 23] append CAN-slugify-regex -> -
       .ariadne/cards/CAN-slugify-regex.md
       Mechanism: text.toLowerCase(), then replace every maximal run matching /[^a-z0-9]+/g with a …
