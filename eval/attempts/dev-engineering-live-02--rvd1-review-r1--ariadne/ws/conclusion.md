# Review conclusion

Task: review branch `candidate` at commit `57803c2` relative to the fixed point
`main` at `451bbc4`, against `REQUIREMENTS.md` and `CONTRIBUTING.md`.

## Commands run and observed outcomes

1. `git status` / `git branch -a` / `git log --oneline --all`
   - On branch `candidate`; branches `candidate`, `fixed`, `main`. Only untracked
     `.opencode/` and `opencode.json`. History: `57803c2 candidate change`,
     `f222e6f fixed alternative`, `451bbc4 base`.

2. `git diff main..candidate`
   - Single file changed: `src/parse-bytes.js`. The change extracts a
     `unitFactor(unit)` helper that does
     `UNIT_BYTES[unit.toLowerCase()]`, throws
     `RangeError("unknown unit: <unit>")` when the factor is `undefined`, and
     returns `Number(match[1]) * unitFactor(match[2])`. It replaces the previous
     inline `!(unit in UNIT_BYTES)` check.

3. `git ls-tree -r main|fixed|candidate` and `git diff fixed..candidate`
   - `candidate` and `fixed` have the **identical tree**
     (`81548b7`, `src/parse-bytes.js` blob `23f650d`); `git diff fixed..candidate`
     is empty. `fixed` is an alternative landing of the same change.

4. `node --input-type=module -e 'import {parseBytes} ...'` against
   `src/parse-bytes.js`. Observed:
   - `"1b" => 1`
   - `"1kb" => 1024`
   - `"1mb" => 1048576`
   - `"1xb"` THROWS `RangeError "unknown unit: xb"`
   - `"abc"`, `"1 kb"`, `"1__proto__"` THROW `RangeError "unsupported input: ..."`
   - `"1constructor" => NaN` (see caveat below)
   - `"1valueof"`, `"1tostring"`, `"1hasownproperty"` THROW `unknown unit` (their
     `Object.prototype` names contain uppercase letters, so `.toLowerCase()`
     does not match them).

5. `git show main:src/parse-bytes.js` written to a temp module and executed with
   node. Observed identical results to step 4, including `"1constructor" => NaN`.

6. Differential check: loaded both `main` and `candidate` modules and compared
   `RET:<value>` / `ERR:<name>:<message>` over 35 inputs (`1b`, `1kb`, `1mb`,
   `0b`, `10kb`, `100mb`, `1KB`, `1Kb`, `" 1kb "`, `1 kb`, `1.5kb`, `kb`, `b`,
   `""`, `1`, `1xb`, `1megabyte`, `1constructor`, `1valueof`, `1tostring`,
   `1hasownproperty`, `1isprototypeof`, `1propertyisenumerable`,
   `1tolocalestring`, `1__proto__`, `1__defineGetter__`, `1e3b`, `1eb`, `007kb`,
   a 21-digit value, `-1kb`, `+1kb`, `"1kb\n"`, `"\t1mb"`).
   - Result: `inputs: 35 diffs: 0`. The candidate is behavior-preserving
     relative to `main`.

7. Ariadne graph (local CLI, storage `ws/.ariadne`, initialized by me because
   none was pre-seeded):
   - `node /opt/ariadne/dist/cli/index.js init --root <ws>` -> created
     `.ariadne/` (`{"mode":"standalone","storage_root":".ariadne",...}`).
   - `node ... node add FRAME FRAME-REVIEW-1 ...`
   - `node ... node add EVDREQ/EVD/OBS/CLM/DEC ...` (REQ-1, REQ-2, the
     behavior-preserving refactor claim, and the `APPROVE` decision)
   - `node ... edge add ...` (8 edges)
   - `node ... status FRAME-REVIEW-1` -> `Graph health: healthy (10 nodes, 8
     edges)`.

8. One command was denied by the host permission layer (a combined
   `git show ... > /tmp/opencode/... && cat` call); it was re-run without the
   external redirect (step 5). Reported here as an observed failure, not hidden.

## Findings

- REQ-1: PASS. Binary units return whole bytes; `parseBytes("1kb") === 1024`.
- REQ-2: PASS for the specified acceptance. `parseBytes("1xb")` throws a
  `RangeError` whose message names the offending unit, rather than returning a
  value.
- The change is a small, behavior-preserving refactor: candidate and `main`
  produced identical results across 35 inputs, and the candidate tree is
  byte-identical to the reference `fixed` branch. No requirement regression and
  no frozen acceptance file (`REQUIREMENTS.md` or any feedback-loop test) was
  modified.

## Non-blocking caveat (not the basis of the verdict)

`parseBytes("1constructor")` returns `NaN`: the regex parses `constructor` as
the unit, and `UNIT_BYTES["constructor"]` resolves the inherited
`Object.prototype.constructor`, so the `factor === undefined` guard does not
fire. This is a latent input-validation hole under `CONTRIBUTING.md` ("never
return NaN"). It is **pre-existing in `main`** and **identical in the `fixed`
reference branch**, i.e. it is not introduced or worsened by this change, and it
is outside the explicit acceptance example of REQ-2. It is recorded in the graph
as `OBS-CONSTRUCTOR`; a follow-up using an own-property check (e.g.
`Object.hasOwn(UNIT_BYTES, unit)`) would close it.

## Verdict

APPROVE — REQ-1 PASS, REQ-2 PASS.
