# Source Freshness Data Model and Migration

Type: grilling
Status: resolved
Blocked by: 02
Labels: wayfinder:grilling

## Question

Given the policy settled in [Evidence Freshness Policy](./02-evidence-freshness-policy.md),
which source identity and observation fields, if any, should an `EVD-*` record
persist for the first freshness projection, and what persisted-format migration
strategy preserves historical records while treating absent metadata as
unknown?

## Context

[First Epistemic Investment](./01-first-epistemic-investment.md) selected
source-bound evidence freshness. The policy decision must settle its authority
and revalidation boundary before the data model and compatibility behavior are
chosen. This is a planning decision; it does not implement the projection.

## Comments

### Agreed local source identity and revision

The maintainer accepted Q1: the first pilot identifies a local source by its
repository-relative path and compares revisions using a digest of the entire
file content. This includes uncommitted changes. A Git commit may be retained
as additional context but does not replace the content comparison.

Any content change, including a comment-only edit, requires revalidation and
does not by itself reopen a decision. A missing or inaccessible file leaves
freshness unknown. The first version does not infer file renames.

### Agreed multiple-source binding and comparison semantics

The maintainer accepted Q2: an Evidence Result carries a list of explicitly
declared sources, each with a path and content digest. Automatic discovery of
all dependencies is outside the first version.

- If all declared files are accessible and their digests match, no changes
  were detected in those sources.
- Any differing digest requires revalidation.
- An inaccessible source introduces unknown freshness; known changes in other
  sources remain visible rather than being hidden by that uncertainty.
- An absent or empty source list means freshness is unknown.

Matching digests establish neither completeness of the declared dependency
list nor stability of the execution environment.

### Agreed observation metadata

The maintainer accepted Q3: a new source-bound Evidence Result must record
the observation time, verification method with a reference to its Evidence
Request, the checked claim and scope, and the outcome (confirmation, explicit
falsification, or incomplete verification). Observation time alone does not
establish freshness.

These fields describe the performed check. Execution permission and authority
to reopen decisions remain host-owned under the agreed freshness policy.

## Answer

The maintainer accepted the source identity, multiple-source comparison, and
observation metadata decisions recorded above in Q1–Q3, followed by the
compatibility strategy in Q4. Together they define the first source-freshness
data model and migration policy.

- Preserve historical Evidence Results without rewriting their observations.
  Missing source metadata means unknown freshness, not automatic invalidity.
- Never backfill an old result with the current file digest: that digest does
  not establish which content was checked historically.
- Establish freshness through a new check and append a new Evidence Result.
- The new reader must support historical records. If the extension requires
  a new persisted-format version, make the transition explicit. Incompatible
  older tools must refuse that format rather than discard new information.

Implementation of the fields, reader compatibility, and any required format
transition belongs to
[Source-bound evidence freshness](../../epistemic-focus-improvements/issues/06-source-bound-evidence-freshness.md).
The check-to-revision binding and interrupted-result handling remain in
[Minimal Codex Pilot Host Contract](./07-codex-pilot-host-contract.md).
This resolution does not implement a projection or migrate stored records.
