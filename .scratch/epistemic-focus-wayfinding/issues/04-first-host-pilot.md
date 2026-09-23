# First Host for the Integration Pilot

Type: grilling
Status: resolved
Blocked by: 01
Labels: wayfinder:grilling

## Question

Which host and representative workflow should be the first integration pilot,
and who uses it today? The answer must name one real adoption path and a restart
or changed-evidence scenario; popularity alone is insufficient.

## Context

The choice unblocks a verified onboarding recipe and a single host pilot. It
does not make that host generally supported or authorize a generic adapter.

## Answer

The maintainer accepted the proposed adoption path and scenario in the live
discussion (Q1).

- First adopter: the maintainer, using the current Codex working environment
  on the Ariadne repository. This selects the existing environment, without
  assuming a different Codex client or a generally supported integration.
- Representative workflow: an agent makes an engineering decision supported
  by a check against a source file. The session ends, the file changes, and a
  new session must recognize Potentially Stale Support and repeat the check.
- A changed source alone does not reopen the decision. Revalidation records a
  new source-bound Evidence Result; explicit falsification follows the already
  agreed [Evidence Freshness Policy](./02-evidence-freshness-policy.md).
- Codex retains session lifecycle, execution, and permissions. Ariadne retains
  epistemic validity under ADR 0018.

The exact invocation, fresh-session discovery, and evidence-return contract
remain a separate decision. This resolution authorizes neither implementation
nor a claim of supported Codex integration.
