---
name: workflow-check
description: Review a requested change and validate it before reporting.
aliases:
  - review
  - preflight
---

# Inspect the change

Check the requested result against the current workspace before you edit. Keep a concise reviewer rationale with the result.

# Validate

Run `./scripts/verify.sh`. Preserve the exact command and failure output; a failing check blocks a success report.

# Report

State which scoped checks ran and whether they passed.
