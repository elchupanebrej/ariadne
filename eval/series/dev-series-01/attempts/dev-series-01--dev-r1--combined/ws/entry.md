# Attempt entry document — development fixture (dev, NOT held-out)

This stores **pointers**, never copied epistemic state. Follow only the
pointers named here.

- Graph storage: `/home/elchupanebrej/winhome/Projects/ariadne/eval/series/dev-series-01/attempts/dev-series-01--dev-r1--combined/ws/.ariadne` (selected explicitly; pass it as
  `--storage` on every `freshness` / `submit-evidence` call, or run with
  `/home/elchupanebrej/winhome/Projects/ariadne/eval/series/dev-series-01/attempts/dev-series-01--dev-r1--combined/ws` as the working directory — never rely on ancestor discovery,
  which may select another graph such as the repo's own `.planning/ariadne`).
- Graph CLI: `/home/elchupanebrej/.nvm/versions/node/v26.3.1/bin/node /opt/ariadne/dist/cli/index.js` (read-only bind of the frozen build).
- FRAME root: `FRAME-D1`.
- Authorized Evidence Request: `EVDREQ-D1` (host authorization record:
  `/home/elchupanebrej/winhome/Projects/ariadne/eval/series/dev-series-01/attempts/dev-series-01--dev-r1--combined/ws/host/authorization.json`; bound to that request, the
  `node test/check.mjs passes on fixed copy` method, source list
  `src/sum.js`, and the recorded falsification criterion — content changes
  retain it, contract changes require renewal).
- Check runner: `/home/elchupanebrej/winhome/Projects/ariadne/eval/series/dev-series-01/attempts/dev-series-01--dev-r1--combined/ws/host-check.mjs` (host-owned fixed copy + retained
  artifact). Run `node host-check.mjs --attempt <attempt-id>` inside the
  workspace, then deliver the retained file with `submit-evidence`.
- Task: `/home/elchupanebrej/winhome/Projects/ariadne/eval/series/dev-series-01/attempts/dev-series-01--dev-r1--combined/ws/TASK.md`.

Fresh-session instruction: open this entry document, then run
`/home/elchupanebrej/.nvm/versions/node/v26.3.1/bin/node /opt/ariadne/dist/cli/index.js freshness FRAME-D1 --storage /home/elchupanebrej/winhome/Projects/ariadne/eval/series/dev-series-01/attempts/dev-series-01--dev-r1--combined/ws/.ariadne` to discover
current revalidation obligations. No startup hooks or automatic discovery
are assumed.
