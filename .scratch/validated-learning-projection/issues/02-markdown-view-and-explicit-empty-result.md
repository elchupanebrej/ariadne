# 02 — Markdown View and Explicit Empty Result

Spec: [Validated Learning Projection](../spec.md)

**What to build:** `ariadne learning <FRAME-id>` renders the validated lessons as Markdown by default, with an explicit summary when nothing qualifies; `--format json` keeps the contract delivered in ticket 01.

Blocked by: 01-json-export-of-validated-decisions

Status: ready-for-agent

- [ ] Markdown is the default output; `--format json` is unchanged.
- [ ] Each lesson renders as a section with decision id and statement in the heading, decision scope and status as metadata, and evidence entries with verdict, rung, and freshness.
- [ ] Stale lessons list the changed source paths and state that revalidation is required.
- [ ] Zero lessons prints "No validated lessons" plus the summary and exits 0.
- [ ] The summary matches the counts in the JSON form.
- [ ] Repeated runs over an unchanged graph produce byte-identical Markdown.
