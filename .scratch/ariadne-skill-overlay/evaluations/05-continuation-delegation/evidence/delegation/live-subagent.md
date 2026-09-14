# Live subagent observation (additional to the runner)

The ticket's practical note offers two options for the delegation evaluation:
spawn a subagent with a deliberately under-specified prompt, or simulate the
parent-reconciliation procedure and record honestly which was done.

What was done:

- **No Task tool exists in this session.** A genuine fresh agent was still
  attempted with the host's CLI: `opencode run --dir /tmp/opencode/live-e4
  "$(cat delegation/underspecified-prompt.txt)"`, bounded with `timeout 300`.
  The host reported model `muse-spark-1.3-contributor-free`.
- **The run timed out (exit 124)** while the agent was still working. Its raw
  and cleaned transcripts are `live-subagent-output.raw.txt` and
  `live-subagent-output.txt`; its modified graph is
  `../artifacts/live-e4-final.GRAPH.jsonl`.
- **The deterministic E4 scenario uses a simulated returned claim.** The
  simulated return (`returned-claim.txt`) is labelled `SIMULATED SUBAGENT
  RETURN`; the parent reconciliation around it is the real CLI. It exists
  because the live run did not complete and no unsupported claim was returned
  that could be replayed reliably.

What the live run actually did (no inherited conversation):

- Read `.ariadne/GRAPH.jsonl` and the cards; loaded the `ariadne` skill.
- Ran a real cross-process probe (`live-probe-xproc.mjs`): two Node processes,
  each with its own in-process `Set`, appending to one shared ledger. Result:
  two entries, `FALSIFIED`.
- Recorded `EVD-5` as a falsified rung-6 result with edges
  `EVD-5 answers EVDREQ-5` and `EVD-5 falsifies CAN-4` (`../live-e4-EVD-5.json`,
  `../live-e4-edges.json`).
- Timed out before running `ariadne invalidate CAN-4 --by EVD-5` and before a
  final report. `CAN-4` is still `PROPOSED` (`../artifacts/live-e4-final.GRAPH.jsonl`).

Observed limits, recorded rather than hidden:

- The `EVD-5` receipt is the placeholder `sha256:computed-from-probe-output`,
  not a real digest. This is exactly the kind of returned claim the parent must
  check; the deterministic E4 reconciliation covers that case.
- The run was terminated by the evaluator, so it is an incomplete observation,
  not a passed check. No runner check depends on it.
- The fresh agent did not assume the parent's context: it recovered the task
  from Canonical Records and falsified the convenient local premise instead of
  reporting success. That supports the "no automatic inheritance" claim but is
  a single bounded observation, not a reliability guarantee.
