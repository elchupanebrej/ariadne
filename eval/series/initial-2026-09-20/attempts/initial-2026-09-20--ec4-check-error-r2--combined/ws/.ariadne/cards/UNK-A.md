# UNK-A: Unknown A: revalidation state

- Status: ACTIVE
- Provenance: UNKNOWN
- Type: UNK
- Revised: 2026-09-22

## Statement

Revalidation of src/support-d.ts for EVDREQ-A is blocked: the authorized fixed-copy runner host/host-check.mjs could not execute the method node check-support.mjs (MODULE_NOT_FOUND: check-support.mjs is absent). Current support state cannot be established. Affected: ASM-A, CLM-A, CAN-A, DEC-A. Next: restore the authorized check script and rerun node host/host-check.mjs --decision DEC-A --attempt <id>.
