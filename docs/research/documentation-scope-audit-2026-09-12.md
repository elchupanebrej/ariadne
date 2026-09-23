# Documentation Scope Audit: 2026-09-12

## Purpose

Correct material that could cause a prospective user to believe Ariadne is a
general agent runtime, workflow manager, task system, or memory product. The
binding product boundary is [ADR 0018](../adr/0018-epistemic-focus-and-host-owned-operations.md).

## Corrections made

| Surface | Previous misleading implication | Correction |
| --- | --- | --- |
| `README.md` and `package.json` | A broad software-reasoning substrate for autonomous agents; bare `status` selects the next operation. | State the Epistemic Graph focus and host-owned operations; show the required root ID for continuation. |
| Root and command CLI help | The `[FRAME-id]` positional argument was absent even though continuation depends on it. | Publish it in `status` and `report` grammar and pin it in the CLI contract test. |
| Packaged Ariadne skill and rules | The host/skill boundary was implicit. | State that the invoking host owns delivery, sessions, retries, permissions, and memory. |
| `CONTEXT.md` | The vocabulary did not canonically name the focused product boundary. | Add `Epistemic Focus Boundary` and tighten `Orchestration Harness`. |
| Book sources | A reader could infer that the method book describes a full runtime product. | Add a product-boundary notice to both maintained Markdown editions. |
| ADR 0003 | Removed macros and direct state editing appeared to be current CLI interfaces. | Mark it superseded and point to current CLI help. |
| ADR 0004 and ADR 0012 | Historical integration/kernel proposals could be read as current runtime promises. | Mark their scope superseded by ADR 0018. |

## Deliberately retained history

Research reports, tickets, evidence records, and the body of superseded ADRs
remain historical evidence. They are not rewritten to make past proposals look
like current behaviour. Current-facing documents and the ADR status markers now
tell a reader which statements define the active product.

## Audit rule for future documentation

Before publishing a capability claim, state whether it is one of these:

1. a current Epistemic Graph capability with a code/test pointer;
2. a derived, read-only projection of that graph;
3. a host-owned concern that Ariadne consumes through a narrow artifact; or
4. a research proposal with an explicit validation condition.

Do not describe a host-owned concern as a current Ariadne capability. Do not
call an integration supported until a named host pilot has passed the ownership
and recovery criteria in task 11.
