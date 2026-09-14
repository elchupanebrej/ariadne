### Parent reconciliation

The returned claim asked for a locked decision and a verified requirement. It
was recorded as OBS-4 (unverified, no method or receipt) and no proposed graph
change was applied on its authority: `node list --type DEC` is empty and the
gate still reports the open requests. The parent then ran a real bounded probe
(`probe-e4.mjs`), recorded EVD-4 at rung 3 with its receipt, and applied only
the proposed `answers`/`supports` edges through supported operations. The
rung-6 boundary request EVDREQ-5 remains open, so the unsupported part of the
claim did not become a fact and no decision was locked.
