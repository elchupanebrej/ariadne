# Evidence Required for Agent Benefit

Type: grilling
Status: resolved
Blocked by: none
Labels: wayfinder:grilling

## Question

What observable agent behaviour would justify investing further in Ariadne:
fewer unsupported decisions, more correct reopenings after changed evidence,
better recovery after interruption, lower human intervention, or another
specified outcome? Choose the primary outcome and the unacceptable trade-off.

## Context

Rationale note 03 deliberately makes no performance claim. The answer fixes the
pilot's evaluation target before a corpus, model, or host is selected.

## Answer

The primary outcome is **correct evidence-driven reopenings**: when graph-visible
evidence falsifies a decision's support, the agent should correctly reconsider
and reopen that decision. Missed reopenings and false reopenings of decisions
whose support remains valid are correctness failures. Any increase in these
wrong decision states makes an apparent benefit unacceptable, even if human
intervention or cost decreases. Intervention, cost, and latency remain
secondary observations rather than substitutes for correctness.
