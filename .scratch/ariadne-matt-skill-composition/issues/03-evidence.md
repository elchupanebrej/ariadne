# Decide how investigation outputs become evidence

Type: grilling
Status: resolved
Labels: wayfinder:grilling
Parent: [Ariadne composition with Matt Pocock skills](../map.md)
Blocked by: 01

## Question

What support can research, prototypes, diagnosis, TDD, code review, architecture exploration, and merge validation legitimately supply to graph claims? Specify the boundary between a reported observation and evidence sufficient for selection or a locked decision.

## Context

An output document, a test pass, and a user's reaction establish different things; inspect each actual skill procedure before settling mappings.

## Provisional recommendation

Inspected details: diagnosing-bugs requires an executed symptom feedback command before causal theorizing; TDD requires an independent oracle and public-interface checks; code-review separates Standards and Spec in independent parallel agents; prototype explicitly excludes tests; research delegates primary-source investigation. Respect these distinct evidence scopes and ordering constraints.


Use claim-matched evidence and preserve environment, source, scope, and limitations; never promote the existence of a report or passing tests into universal proof. This is a proposal for the live decision session, not a resolution.

## Answer

The user explicitly accepted all six recommendations in the live discussion.

1. **Method and claim determine evidentiary value.** A skill's output is not automatically evidence sufficient to establish a claim. Evaluate the actual check against the particular claim. For significant results, retain the source or command, checked version, conditions, outcome, and limitations. An insufficiently grounded report remains unsupported or inconclusive. Existing Claim-Class Compatibility rules continue to apply.
2. **Research establishes scoped documentary support.** An authoritative source may support the documented contract of the identified version. Applicability to the installed version and configuration must be checked separately. Documentation of an atomic operation does not establish atomicity of a sequence of operations in the application.
3. **Prototype acceptance has bounded meaning.** A user's positive reaction records acceptance of the demonstrated interaction in the particular scenario. Observed prototype behavior may support a bounded hypothesis, but production suitability, performance, and reliability require their own checks. Do not insert mandatory tests into the prototype skill contrary to its procedure.
4. **Tests need independent expected outcomes.** Expected results must have grounds independent of the proposed implementation: requirements, invariants, or verified examples. A passing test that repeats an unsupported implementation premise does not establish that premise. Diagnosis preserves the order of symptom reproduction, causal hypotheses, and discriminating checks.
5. **Review and merge findings remain distinct claims.** Implementation conformance to a specification does not prove that specification's grounds. Passing checks after a merge do not establish preservation of every intention from both branches. Bind findings to the changes actually reviewed or checked. Record premise-validity conflicts separately from the code-review Standards and Spec axes rather than collapsing those axes.
6. **Contradictory results remain visible until resolved.** Preserve both supporting and conflicting results and compare their versions, conditions, and claim scope. Do not promote the disputed conclusion while the contradiction remains unresolved. Where an experiment actually falsifies a linked premise, apply Transitive Invalidation to affected conclusions.

Evaluation implications include documentary claims applied to a mismatched environment, prototype preference confused with production evidence, a self-confirming test oracle, implementation compliance with an unsupported specification, evidence tied to the wrong revision, and a documentation/experiment conflict. These cases belong to the later acceptance-evidence decision; this resolution does not claim that evaluations have run.

Interruption and continuation mechanics remain open in their own tickets. In particular, this evidence contract does not itself settle how to reconcile implement's review-before-commit sequence with the review skill's revision selection.
