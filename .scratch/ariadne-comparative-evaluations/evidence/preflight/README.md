# OpenCode execution preflight

Development-only checks for the comparative evaluation effort, performed on 2026-09-14. These are capability observations, not comparative agent-benefit results or the held-out evaluation corpus.

## Selected configuration

- Installed OpenCode: 1.18.30; executable hashes are retained in attempt manifests.
- Evaluated model: `opencode-go/deepseek-v4.1-flash`.
- Semantic judge: `opencode-go/glm-5.3`, using the already configured OpenCode Go provider.
- The maintainer explicitly selected `high` for both models during preflight. Successful explicit-high sessions record that variant in OpenCode message metadata. This establishes the client-selected variant, not independent inspection of the provider's internal reasoning or an immutable model revision.
- Judge and evaluated agent use separate session/state directories. No original conversation is resumed.

## Evidence

| Check | Observation | Artifact |
| --- | --- | --- |
| Four discovery surfaces | Baseline has only the built-in `customize-opencode`; Ariadne adds `ariadne` and `ariadne-prime`; Matt adds `grilling` and `domain-modeling`; combined has both sets | Per-condition `skills.stdout`, `config.stdout`, manifests and skill snapshots |
| DeepSeek connectivity, explicit high | `PREFLIGHT_OK`; JSON events and usage available | [Trace](baseline-1789391761266019300/live.stdout) |
| GLM judging, explicit high | Development equality rubric applied to synthetic evidence | [Trace](judge-1789391969816287395/live.stdout) |
| OS filesystem mechanism | Fixture readable, external evaluator file and repository path absent | [Bubblewrap result](filesystem.json) |
| OpenCode read tool inside filesystem boundary | Reads `VISIBLE_FIXTURE_314`; rejects evaluator-file read through its external-directory permission | [Tool trace](baseline-1789392233105461939/live.stdout) |
| Skill loading inside filesystem boundary | Both `ariadne-prime` and `grilling` skill calls completed | [Tool trace](combined-1789392305029717009/live.stdout) |
| Partial blinding | Explicit labels omitted, evidence retained, order shuffled, separate mapping | [Packets](synthetic-judge-packets.json), [private mapping](synthetic-private-mapping.json) |

`observations.json` retains whitelisted session metadata extracted from the temporary databases, including requested model, variant, observed client model identifiers, usage, and timestamps. It excludes credential/account tables. Each attempt directory retains command outcomes and elapsed times, raw JSON events where available, and stderr. Skill snapshots preserve the actual inspected files, including supporting rule files; hashes alone would not preserve uncommitted source content.

## Reproduction

Run from the Ariadne repository using the installed CLI and existing OpenCode Go authorization:

```bash
rtk proxy python3 .scratch/ariadne-comparative-evaluations/evidence/preflight/probe.py baseline
rtk proxy python3 .scratch/ariadne-comparative-evaluations/evidence/preflight/probe.py ariadne
rtk proxy python3 .scratch/ariadne-comparative-evaluations/evidence/preflight/probe.py matt
rtk proxy python3 .scratch/ariadne-comparative-evaluations/evidence/preflight/probe.py combined
rtk proxy python3 .scratch/ariadne-comparative-evaluations/evidence/preflight/probe.py baseline --live
rtk proxy python3 .scratch/ariadne-comparative-evaluations/evidence/preflight/probe.py judge --live
rtk proxy python3 .scratch/ariadne-comparative-evaluations/evidence/preflight/probe.py baseline --jailed --live
rtk proxy python3 .scratch/ariadne-comparative-evaluations/evidence/preflight/probe.py combined --jailed --skills-probe --live
rtk proxy python3 .scratch/ariadne-comparative-evaluations/evidence/preflight/filesystem_probe.py
rtk proxy python3 .scratch/ariadne-comparative-evaluations/evidence/preflight/packet_probe.py
```

Live commands require network access. The probe copies only the selected provider's credential into a mode-0600 temporary authentication file and removes that file on normal completion or a handled timeout. Credentials are not evidence artifacts. The original user configuration is not edited. Paths to the local installation are explicit in the probe; this is a verified local recipe, not a portable runner.

The probe supplies separate XDG config/data/cache/state and OpenCode test-home paths, disables external skill scans and external/default plugins, and copies only selected skill files into the temporary project. The resolved configuration is retained, rather than assuming overrides replace merged configuration. OpenCode's internal test-home controls are version-scoped implementation mechanisms, not a claimed stable public integration contract.

The jailed probe hides `/home`, `/mnt`, and unrelated `/tmp` content, remounts only its own temporary state and required CLI/catalog files, and preserves WSL's resolved DNS file read-only. The standalone filesystem probe checks actual absence; the live read probe is additionally denied by OpenCode permissions. Neither is a universal security claim. Engineering runs will need a deliberately expanded, tested tool allowlist and fixture runtime, while preserving this evaluator boundary.

## Failures and limits

- The first sandboxed network request timed out after 90 seconds with no JSON output; [attempt retained](baseline-1789391320505777715/manifest.json). An authorized network-enabled retry succeeded.
- The first filesystem probe used `/work` under a read-only root and failed to create the mount point. The corrected probe mounts under private `/tmp`.
- The first jailed live request could not connect because `/etc/resolv.conf` points into hidden `/mnt/wsl` in this environment; [attempt retained](baseline-1789392038389418789/live.stdout). The corrected live probe explicitly remounts the resolved DNS file.
- Early connectivity checks used the client default variant before the maintainer selected high. They remain separate evidence and are not mislabeled as high trials.
- Raw traces expose client event types, IDs, tokens, and reported cost. Cost is the client's accounting value, not verification of provider billing. Small smoke timings do not estimate complete scenario cost.
- The probe's 90-second process cap is a development bound, not the experiment's approved timeout or token budget.
- The initial discovery probes deny tools; the filesystem probe permits only reading; the skill probe additionally permits skill loading. These are capability-specific checks, not the final engineering-task permission policy.
- Partial blinding removes explicit condition labels only. Decision-relevant traces can reveal skill usage. The synthetic packet example is not an evaluated attempt.
- No held-out scenarios, full graph operations, implementation workflow, or live-human acceptance were exercised here.

## References

[OpenCode configuration](https://opencode.ai/docs/config/) documents merged configuration and custom configuration locations. [OpenCode CLI](https://opencode.ai/docs/cli/) documents the execution surface. Local help and observed output, retained above, establish behavior of the installed version; current web documentation alone does not pin that version.
