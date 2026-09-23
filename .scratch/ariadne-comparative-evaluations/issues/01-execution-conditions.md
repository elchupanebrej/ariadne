# Decide the host and isolation of the four evaluation conditions

Type: grilling
Status: resolved
Assignee: Codex /root (current maintainer session)
Labels: wayfinder:grilling
Parent: [Build and use comparative evaluations for Ariadne](../map.md)
Blocked by:

## Question

Which concrete host, model, Ariadne activation method, and Matt Pocock skill versions define the first four-condition comparison, and what isolation prevents installed instructions, graph state, conversation history, or tools from leaking across conditions while preserving equal task information and permissions?

## Context

The earlier reopening protocol selects the same Codex host with and without Ariadne. Inspect the actual supported invocation and configuration before presenting runtime choices; an installed executable does not prove credentials or clean-session isolation. Preserve manual priming and unmodified downstream skills unless the user explicitly revisits those existing decisions.

## Comments

### Accepted host, isolation, and version policy

The user selected **OpenCode CLI + DeepSeek 4.1 Flash**, replacing the proposed Codex host for this four-condition effort. The prior Codex-specific pilot remains a separate protocol, not an execution prerequisite automatically carried into this experiment.

The user accepted the remaining recommendations: a separate working copy and fresh session per attempt; only condition-authorized skills; equivalent initial task information and permissions; a contamination check before evaluation; and frozen Ariadne, selected skill files, referenced resources, and their hashes throughout a run series. The model and reasoning configuration must be identical across conditions.

Official [DeepSeek API documentation](https://api-docs.deepseek.com/) checked on 2026-09-14 identifies `deepseek-flash` as the API name currently serving DeepSeek-V4.1-Flash. This is not evidence of an immutable backend snapshot. [OpenCode model documentation](https://opencode.ai/docs/models) requires a `provider_id/model_id`; the provider route and actual reasoning configuration still need to be fixed before this ticket is resolved. Record actual request/response model metadata and run dates, and do not silently substitute a model if the selected target cannot be verified.

### Execution-conditions discussion started

The current maintainer session claimed this ticket before investigation. Two human choices are pending: explicit Ariadne activation versus autonomous discovery, and explicit scenario-selected Matt Pocock skill invocation versus autonomous selection. Recommendations are explicit activation and invocation; these are not yet resolutions.

Local read-only CLI inspection reports Codex 0.154.0 with model selection, JSONL event output, ephemeral sessions, and flags to ignore user configuration and rules. These capabilities do not yet establish isolation of skill discovery, inherited instructions, credentials, or filesystem access. No live evaluation calls have been made in this investigation.

### Accepted activation choices

The user accepted both recommendations in separate replies:

- Explicitly activate Ariadne in the initial instruction of each Ariadne condition, then evaluate the agent's independent application of it.
- Explicitly invoke the scenario-selected Matt Pocock skill in each Matt Pocock condition. Selection of representative skills belongs to the corpus decision.

These choices do not evaluate autonomous skill discovery or selection. The ticket remains claimed while host, model configuration, version pinning, and isolation choices are discussed.

### Local execution-surface findings

Read-only inspection found Codex CLI 0.154.0. Its help exposes model selection, JSONL events, last-message output, ephemeral sessions, working-directory selection, and sandbox configuration. Ephemeral sessions prevent session-file persistence; the help does not establish isolation of AGENTS.md, skills, plugins, or the environment. Ignoring user configuration still leaves authentication under CODEX_HOME, and a profile layers onto base configuration. No live model access or immutable backend revision was verified.

The installed Matt Pocock plugin manifest reports 1.2.3 at Git HEAD `9c9f36ccd3995266cd675468af71639c8dde1ec5`. Untracked integration files mean this revision alone does not identify the installed surface. Freeze actual selected skill files, referenced resources, and manifests by content hash if this installation is chosen.

### OpenCode capability inspection

Local read-only inspection found OpenCode 1.18.30 at `/home/elchupanebrej/.opencode/bin/opencode`. Run help supports explicit model selection, raw JSON events, a working directory, agent selection, and variants. Continuation controls are explicit; omit them for independent attempts. `--pure` disables external plugins only and does not establish isolation of instructions, skills, configuration, or memory. The local public model catalog contains `opencode-go/deepseek-v4.1-flash`; no provider access or live model call was verified.

## Answer

The user selected OpenCode CLI with the exact model route **`opencode-go/deepseek-v4.1-flash`**, accepted explicit activation of Ariadne and scenario-selected Matt Pocock skills, and accepted the proposed isolation and version policy.

- Use the same OpenCode version, provider/model route, and effective reasoning configuration across all four conditions. The inspected installation is 1.18.30. Record the actual executable version and effective settings in the frozen run manifest; exact supported reasoning settings require the execution preflight below, not an invented mapping from Codex.
- Baseline exposes neither Ariadne nor Matt Pocock skills; Ariadne-only explicitly primes Ariadne; Matt-only explicitly invokes the scenario skill; combined explicitly primes Ariadne and invokes the same scenario skill. Autonomous discovery is not evaluated by this comparison.
- Every attempt starts in a separate working copy and fresh session, with equal task facts, permissions, and common host tools. Only treatment-specific skills and Ariadne surfaces differ. Exclude inherited instructions, graph state, history, plugins, and unrelated skills; verify this before collecting comparative evidence.
- Freeze Ariadne, selected Matt Pocock skills, referenced resources, integration files, and execution configuration by content hash. Record source revisions as additional provenance; a Git revision alone is insufficient for an installation with untracked files. Do not update these during a series.
- Keep model-route identity and observed backend metadata distinct. Record dates and returned identity where available; do not claim that a provider alias is an immutable snapshot or silently substitute another provider/model.
- This selects the experiment's conditions; it does not claim a working runner, authenticated access, proven isolation, or evaluation results. [Verify the OpenCode execution conditions before comparative runs](05-opencode-execution-preflight.md) must establish those operational facts and surface any unsupported setting as a concrete follow-up decision.
- The earlier Codex pilot remains a separate experiment. Reuse applicable behavioral criteria without making Codex-specific setup a prerequisite or claiming this OpenCode experiment completes that pilot.
