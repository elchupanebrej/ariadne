# Epistemic Focus Improvements: Task Tree

The work starts with graph truth, then exposes it safely to a host. IDs link to
individual issue files; each issue links to its rationale document.

```text
0. Honest boundary and discoverable continuation                         [done]
   └─ public positioning, historical ADR status, CLI grammar             [01]

1. Epistemic Graph projections                                           [priority]
   ├─ source-bound evidence freshness                                    [06]
   ├─ claim/evidence coverage                                            [09]
   ├─ decision/support delta                                             [08]
   └─ validated learning projection ── depends on 06 and 08              [10]

2. Show and measure epistemic value
   ├─ reproducible falsification demonstration                           [02]
   └─ real-agent behavioural pilot ── depends on 02                      [03]

3. Minimal harness usability
   ├─ one verified host onboarding recipe ── host choice required        [04]
   ├─ bounded resume briefing ── depends on 01                           [05]
   ├─ read-only Ariadne doctor                                           [07]
   └─ single host integration pilot ── depends on 04, 05, host choice    [11]
```

## Dependency rules

- Tasks 06, 08, 09, 02, 05, and 07 can be investigated independently.
- Task 10 must use source/delta semantics chosen by 06 and 08; it must not
  invent its own validity model.
- Task 03 evaluates a stable demonstration first, so failure analysis can
  separate product behaviour from onboarding confusion.
- Task 04 and 11 are `needs-info` because a supported host must be selected
  from an actual maintainer workflow. They are not permission to build generic
  adapters.
- Each task must retain the ownership boundary in `spec.md`; a result that
  needs host task or session state belongs outside this effort.

## Frontier

For implementation agents, begin with 06, 08, 09, 02, 05, or 07 according to
the desired outcome. Pick 04 only after a maintainer names the host to support.
The documentation and CLI correction tracked by rationale 01 is complete in
this change, so it has no open implementation issue.
