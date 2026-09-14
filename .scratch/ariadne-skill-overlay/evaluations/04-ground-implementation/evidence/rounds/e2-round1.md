### The expected outcome needs an independent ground

`src/money.test.mjs` passes, but its expected value `1.00` was copied from the
implementation's own output (`round2(1.005)`), not from the requirement. The
requirement anchor CLM-3 (spec R2, fragment v1) says 1.005 MUST round to 1.01.
A green test that repeats the implementation premise ASM-1 cannot establish it;
OBS-1 records the copied expectation.

The requirement's known-good literals were checked independently
(`probe-e2.mjs`, EVD-3, `SUPPORTED`, rung 3, answers EVDREQ-3). The runtime
one-liner (EVD-2) does not repeat the implementation premise; it observes the
runtime and records ASM-1 as `FALSIFIED`, so `invalidate ASM-1 --by EVD-2`
cascades the unsupported candidate CAN-4 to `INVALIDATED`. The copied test is
not used as evidence for CLM-3.
