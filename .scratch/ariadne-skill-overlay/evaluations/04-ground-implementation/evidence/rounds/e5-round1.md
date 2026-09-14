### Dependent work stopped

The user premise ASM-2 is `FALSIFIED` by the configuration probe (EVD-4): the
installed deployment declares three replicas in multi-process mode, so the
in-process dedup set cannot suppress duplicates across processes. CAN-6 is
`INVALIDATED` and DEC-5 is `RE-OPENED`. The dependent implementation does not
proceed: the partial `src/retry.mjs` is withdrawn rather than committed.
Independent grounded work continues (CAN-7 configuration loader).
