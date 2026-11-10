# Workflow Selection and HITL Escalation Protocol

Type: grilling
Status: resolved
Blocked by: 02-external-semantic-judgment-protocol, 04-source-fidelity-and-comparative-trials-execution
Labels: wayfinder:grilling

## Question

How does the skill govern stage S09 workflow selection, distinguishing autonomous Pareto-supported default selection from human-in-the-loop escalation via `request_product_decision`?

## Context

Per `src/metis/composition/workflow-selection.ts`, stage S09 enforces strict rules:
1. `select_default` requires a Pareto-supported default, per-profile rationales, source-contribution accounting, and retained alternatives.
2. Scalar ranking and unsupported superiority claims are strictly rejected.
3. If evidence is inconclusive, ambiguous, or dominated by multiple non-comparable Pareto candidates, the coordinator requires `request_product_decision` with a concrete question, context, and at least two options.

Key considerations:
1. When is an agent allowed to autonomously lock `select_default` versus when must it stop and escalate to the human?
2. How should `request_product_decision` be presented to the user (e.g. using `ask-format` question blocks)?
3. How does the agent resume after the human provides a decision?

## Answer

Locked by user decision on 2026-11-11 (Question 4, Option 1):

### 1. Autonomous `select_default` Criteria
The agent is authorized to autonomously select the default Thread v3 if and only if:
1. **Strict Pareto Dominance**: One workflow candidate strictly dominates all competing proposals across all evaluated profiles (e.g., capability coverage, verification pass rate, execution latency).
2. **Empirical Rationale Vector**: The submission embeds explicit per-profile rationales citing trial evidence from S08 receipts (`tests/metis/composition-workflow-selection.test.ts:1838`).
3. **Source Contribution Accounting**: Full attribution of atomic units (B1–B9) contributed by each ingested source corpus.
4. **No Scalar Fallacy**: Scalar scores (e.g. "9/10") or heuristic weighting schemes are forbidden.

### 2. HITL Escalation via `request_product_decision`
Whenever an active Pareto frontier exists (two or more candidates present genuine, non-dominated trade-offs, such as breadth vs latency):
1. **Coordinator Request**: The agent submits `request_product_decision` to the S09 coordinator:
   ```json
   {
     "action": "request_product_decision",
     "decision_key": "thread-selection-<run-id>",
     "question": "Which workflow topology should be selected as the canonical Thread v3?",
     "context": "Candidate A provides 100% coverage with 4 serial stages; Candidate B provides 85% coverage with single-stage execution.",
     "options": [
       { "id": "candidate-a", "description": "High-fidelity comprehensive workflow" },
       { "id": "candidate-b", "description": "Low-latency optimized workflow" }
     ]
   }
   ```
2. **User Interaction Block**: The agent stops autonomous execution and formats the choice using an `ask-format` fast-answer block for the user.
3. **Resumption**: Upon receiving the user's single-key selection, the host agent formats the final `select_default` submission binding the chosen candidate and advances the coordinator.
