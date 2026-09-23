# Verify the OpenCode execution conditions before comparative runs

Type: task
Status: resolved
Assignee: Codex /root (current maintainer session)
Labels: wayfinder:task
Parent: [Build and use comparative evaluations for Ariadne](../map.md)
Blocked by: 01, 03

## Question

Can the selected OpenCode installation execute `opencode-go/deepseek-v4.1-flash` with observable, equal model settings and demonstrably isolated treatment surfaces, so the run-budget decision can use actual operational evidence?

## Required work

- Verify the selected provider route using development-only smoke inputs, not frozen evaluation cases. Record access failures without substituting another provider or model.
- Establish the exact available provider route for the selected GLM-5.3 judge, verifying access and effective settings in a separate session without treatment skills. If available routes require a material user choice, present that choice; do not silently replace the selected model. Record judge configuration and demonstrate rubric-based output with trace citations on development examples.
- Capture CLI version, effective agent/model/reasoning options, and request/response identity where available. Determine which settings can be explicitly frozen; unsupported or hidden settings must remain visible limitations. Raise a human decision if an explicit reasoning choice materially affects the experiment.
- Demonstrate fresh working copies and independent sessions, and inspect actual discovery of instructions, skills, plugins, graph state, and configuration. Neither a new session nor `--pure` alone proves isolation.
- Verify the four treatment surfaces with harmless development probes and equivalent task information and permissions. Confirm that only the intended skills and Ariadne surfaces differ.
- Demonstrate usable JSON traces and usage/timing capture; distinguish unavailable measurements from zero. Preserve evidence needed for judging without including credentials.
- Verify judge packets omit explicit condition labels while retaining significant evidence and an auditable attempt mapping. Confirm evaluator reference answers and checks are inaccessible to the evaluated agent.
- Record content hashes and configuration provenance. Keep the host-side mechanism outside Ariadne's graph engine.

## Resolution condition

Link reproducible development evidence and exact supported invocation/configuration, with outstanding limitations or newly specific decisions. This task establishes execution facts needed to select a realistic run budget; it does not deliver the evaluation corpus or claim agent benefit.

## Answer

Completed the development preflight; [reproduction recipe, observations, failures, and limitations](../evidence/preflight/README.md) retain the evidence.

- Verified live access through `opencode-go/deepseek-v4.1-flash` and `opencode-go/glm-5.3` with installed OpenCode 1.18.30. During this task the user explicitly selected **high for both models**. Subsequent successful sessions explicitly selected `--variant high`; retained client message metadata records the chosen routes and variant. Immutable provider backend revisions and internal reasoning remain unverified.
- Separate temporary configuration, state, and workspace paths produced the expected four skill catalogs. Only the common built-in `customize-opencode` remains in baseline. Actual copied skill files, dependent resources, and content hashes are retained. The combined live probe successfully loaded `ariadne-prime` and `grilling` inside the filesystem boundary.
- Captured fresh session IDs, JSON events, text and tool results, token counts, reported cost, and command elapsed time. GLM applied the development equality rubric with the expected failure verdict and evidence references. These tiny probes are not full-scenario timing or reliability measurements.
- Demonstrated a bubblewrap filesystem mechanism hiding the repository and evaluator files while exposing the fixture. The live OpenCode read probe additionally denied the evaluator path through its external-directory permission. Corrected the WSL DNS mount needed for network access inside this boundary.
- Demonstrated partial blinding on synthetic records: explicit condition labels omitted, significant evidence retained, presentation shuffled, and mapping stored separately. This is not a claim that meaningful skill traces cannot reveal their condition.
- Preserved failed attempts, including the sandbox network timeout and initial jailed DNS failure. Provider credentials were not stored as evidence; the temporary auth copies were removed after the probes.

The task resolves the feasibility prerequisite for the run-budget discussion. Final engineering-tool permissions, fixture runtime mounts, full Ariadne graph execution, corpus construction, and the general evaluation runner remain delivery work; these narrow probes must not be reported as completed evaluations. Host-side orchestration remains outside the Ariadne graph engine. Version-scoped OpenCode test-home controls require revalidation on upgrades.
