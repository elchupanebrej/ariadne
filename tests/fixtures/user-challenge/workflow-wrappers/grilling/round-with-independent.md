# Retained grilling session: R1

The full independent frontier is asked before answers are evaluated.

❓ **Q1** - **Cache failover guarantee**: Which cache failover guarantee does the service meet?

➡️ Verify the provider's current contract before selecting a cache policy.

❓ **Q2** - **Diagnostic log redaction**: Should exported diagnostics redact user tokens?

➡️ Yes. Redact tokens before export.

**User answers in R1**

- **Q1:** The cache always survives a regional failover.
- **Q2:** Yes, redact tokens before export.

Q1's answer fires a clarification branch immediately. Its five-slot challenge is:

**Severity:** Question

1. **Trigger class** — Factual assertion about observable service behavior.
2. **Cited grounds and provenance** — [User answer](../grilling/GRAPH-open.jsonl) is `UNKNOWN` and records the assertion only.
3. **Missing grounds** — No current failover test or applicable service contract supports the guarantee.
4. **Resolution conditions** — Verify the guarantee or revise the owning requirement; the dependent cache questions remain held.
5. **What proceeds vs. what is held** — Q1 and Q3 are held through their `depends_on` chain; independent Q2 remains active in the same round, and its answer is processed without waiting for challenge resolution.

R1 closes after Q2 is settled, with Q1 and Q3 explicitly held for the unresolved branch.
