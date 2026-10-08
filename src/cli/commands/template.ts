import { dirname, resolve } from "node:path";
import {
  hasHelp,
  parseOptions,
  parseOutputFormat,
  syntaxError,
  type OptionSpec,
} from "../contract.js";
import {
  resolveCliWorkspace,
  resolveExplicitWorkspace,
  maybeEmitCompactionAdvisory,
  type CliIO,
} from "../workspace.js";
import { assertNotLegacyWorkspace } from "../../graph/legacy.js";


export type TemplateType = "FRAME" | "DIAG" | "LEAN-TASK" | "TRANS";

const TEMPLATES: Record<TemplateType, string> = {
  FRAME: `# FRAME-[YYYY-MM-DD]-[DOMAIN]-[ID]: [Brief Title]

## 1. Request Deconstruction
- **Raw Request**: [Verbatim request]
- **Embedded Premature Solution**: [Implementation bias]
- **True Implementation-Agnostic Function**: [Verb + object + constraint]

## 2. Behavioral Specification Tuple (C, E, O, M, I)
- **Operating Conditions (C)**: [Load, failures, concurrency]
- **Triggering Event (E)**: [Event]
- **Required Outcome (O)**: [State transition or response]
- **Quantitative Measurement (M)**: [Bounded metric]
- **Guaranteed Invariant (I)**: [Safety or liveness property]

## 3. Boundary Scope Variations
- [Boundary level and trade-off]

## 4. Multi-Perspective Analysis
- **User**: [Need]
- **Operator**: [Need]
- **Adversary**: [Abuse or failure case]

## 5. Formal Re-Framed Problem Statement
> Under [C], when [E] occurs, the system must [O] within [M] while preserving [I].
`,
  DIAG: `# DIAG-[YYYY-MM-DD]-[DOMAIN]-[ID]: [Brief Title]

## 1. Empirical Observations & Symptoms
- **OBS-01**: [Measured symptom and conditions]

## 2. Causal Hypotheses Tree
- **HYP-01**: [Falsifiable causal mechanism]
- **Evidence**: [Observation or trace]

## 3. Binding System Constraint
- **Constraint**: [Single limiting resource or law]
- **Exploitation**: [How it is used or wasted]

## 4. Formal Engineering Contradictions
- **CTR-01**: Improving [parameter] worsens [parameter].
- **Physical contradiction**: [Parameter] must be both [state A] and [state B].

## 5. Hidden Assumptions
- **ASM-01**: [Unverified premise]

## 6. Differentiating Falsification Tests
| Hypothesis | Experiment | TRUE result | FALSE result |
|---|---|---|---|
| HYP-01 | [Executable test] | [Expected] | [Expected] |
`,
  "LEAN-TASK": `# LEAN-TASK-[YYYY-MM-DD]-[ID]: [Brief Title]

## 1. Task Passport & Invariants
- **Problem**: [Observed symptom and impact]
- **Behavioral Delta (C, E, O, M, I)**: [Bounded change]
- **Boundary**: [Files and modules in scope]

## 2. Diagnosis & Causal Hypothesis
- **HYP-01**: [Falsifiable root-cause mechanism]
- **Supporting Evidence**: [Log, trace, or test]

## 3. Evaluated Candidates
- **CAN-01**: [Conventional mechanism]
- **CAN-02**: [Structural transformation]
- **Selected**: [Candidate and justification]

## 4. Executable Verification
- **Verification Command**: [Command]
- **Pass Criteria**: [Observable success]
- **Falsification Criteria**: [Observable failure]

## 5. Decision & Outcome
- **Status**: [RESOLVED | FAILED | ESCALATED]
- **Rollback Procedure**: [Revert or recovery action]
`,
  TRANS: `# TRANS-[YYYY-MM-DD]-[DOMAIN]-[ID]: [Transition Plan Title]

## 1. System Evolution Endpoints
- **Current State (S0)**: [Existing architecture]
- **Target State (S1)**: [Target architecture]

## 2. Temporary Transition Architecture
- [Shim, adapter, feature flag, or dual-write path]

## 3. Phased Migration Execution
1. **Phase 1**: [Shadow or preparation]
2. **Phase 2**: [Canary and measured ramp]
3. **Phase 3**: [Completion gate]

## 4. Automated Rollback Triggers & Procedure
| Trigger | Condition | Action |
|---|---|---|
| ROLL-01 | [Invariant breach] | [Rollback action] |

## 5. Decommissioning Criteria
- [ ] [Temporary mechanism is removed after verification]
`,
};

const TEMPLATE_USAGE = "Usage: ariadne template (init|apply|list) [options]\n";
const DIAGNOSE_USAGE =
  "Usage: ariadne template diagnose [--id <id>] [--title <title>] [--statement <statement>] [--storage <path>] [--format json]";
const CONTRADICT_USAGE =
  "Usage: ariadne template contradict [--id <id>] [--title <title>] [--statement <statement>] [--storage <path>] [--format json]";
const TRANSITION_USAGE =
  "Usage: ariadne template transition [--id <id>] [--target <CAN-id>] [--title <title>] [--statement <statement>] [--owner <owner>] [--predicate <predicate>] [--deadline <deadline>] [--test <test>] [--storage <path>] [--format json]";
const FRESHNESS_TEMPLATE_USAGE =
  "Usage: ariadne template freshness [--output <path>] [--stdout]";

const FRESHNESS_SCRIPT = `#!/usr/bin/env bash
set -euo pipefail

# Ariadne source freshness pre-commit check
# Verifies that registered evidence sources have not drifted from current disk content.

echo "Checking Ariadne epistemic source freshness..."

# Ensure ariadne CLI can be found in PATH, local node_modules, or package root
if [ -d "./node_modules/.bin" ]; then
  export PATH="./node_modules/.bin:$PATH"
fi

if ! command -v ariadne >/dev/null 2>&1 && [ -f "./dist/cli/index.js" ]; then
  ariadne() {
    node "./dist/cli/index.js" "$@"
  }
fi

if ! ariadne freshness --assert-clean; then
  echo "ERROR: Epistemic source drift detected! Source files have changed without revalidation." >&2
  echo "Run 'ariadne freshness' or revalidate evidence before committing." >&2
  exit 1
fi
echo "Ariadne source freshness: clean."
`;

const parseType = (value: string | undefined): TemplateType => {
  const type = (value ?? "FRAME").toUpperCase() as TemplateType;
  if (!(type in TEMPLATES)) {
    throw syntaxError(`Unknown template type: ${value}`);
  }
  return type;
};

async function handleTemplateDiagnose(args: readonly string[], io: CliIO): Promise<number> {
  if (hasHelp(args)) {
    io.stdout.write(`${DIAGNOSE_USAGE}\n`);
    return 0;
  }
  const output = parseOutputFormat(args, ["json"], "human", DIAGNOSE_USAGE);
  const parsed = parseOptions(
    output.rest,
    [
      { name: "id", takesValue: true },
      { name: "title", takesValue: true },
      { name: "statement", takesValue: true },
      { name: "storage", takesValue: true },
      { name: "json" },
    ],
    DIAGNOSE_USAGE,
  );
  if (parsed.positionals.length > 0) throw syntaxError(DIAGNOSE_USAGE);
  const json = output.format === "json" || parsed.flags.has("json");
  const storageArg = parsed.values.get("storage");

  const { environment, graph } = storageArg === undefined
    ? await resolveCliWorkspace(io)
    : await resolveExplicitWorkspace(io, storageArg, DIAGNOSE_USAGE);


  await assertNotLegacyWorkspace(environment.storageRoot);

  const rawId = parsed.values.get("id");
  let frameId: string;
  let suffix: string;
  if (rawId) {
    frameId = rawId.startsWith("FRAME-") ? rawId : `FRAME-${rawId}`;
    suffix = frameId.slice("FRAME-".length);
  } else {
    suffix = `DIAG-${Date.now()}`;
    frameId = `FRAME-${suffix}`;
  }

  const frameTitle = parsed.values.get("title") ?? `Diagnostic Investigation: ${suffix}`;
  const frameStatement =
    parsed.values.get("statement") ??
    `Investigate diagnostic symptoms and determine causal mechanism for ${frameTitle}`;

  const obsId = `OBS-${suffix}`;
  const hyp1Id = `HYP-${suffix}-1`;
  const hyp2Id = `HYP-${suffix}-2`;

  const nodeIds = [frameId, obsId, hyp1Id, hyp2Id];
  for (const id of nodeIds) {
    const existing = await graph.getNode(id);
    if (existing && existing.status !== "REMOVED") {
      throw new Error(`Node already exists: ${id}`);
    }
  }

  const frameNode = await graph.addNode("FRAME", frameId, frameTitle, {
    statement: frameStatement,
    provenance_type: "FACT",
  });

  const obsNode = await graph.addNode("OBS", obsId, `Observed Symptom: ${frameTitle}`, {
    statement: `Initial symptom observation under diagnostic investigation`,
    provenance_type: "MEASURED",
  });

  const hyp1Node = await graph.addNode("HYP", hyp1Id, `Hypothesis 1: Primary Causal Mechanism`, {
    statement: `Candidate causal mechanism A explaining observed symptom ${obsId}`,
    provenance_type: "PROPOSED",
    falsification_conditions: [
      `Observation contradicts expected behavior of mechanism A`,
    ],
  });

  const hyp2Node = await graph.addNode("HYP", hyp2Id, `Hypothesis 2: Alternative Causal Mechanism`, {
    statement: `Candidate causal mechanism B explaining observed symptom ${obsId}`,
    provenance_type: "PROPOSED",
    falsification_conditions: [
      `Observation contradicts expected behavior of mechanism B`,
    ],
  });

  const frameToObs = await graph.addEdge(frameId, "derived_from", obsId);
  const obsToHyp1 = await graph.addEdge(obsId, "explained_by", hyp1Id);
  const obsToHyp2 = await graph.addEdge(obsId, "explained_by", hyp2Id);

  await maybeEmitCompactionAdvisory(environment.storageRoot, io);

  if (json) {
    io.stdout.write(
      `${JSON.stringify({
        frame: frameId,
        obs: obsId,
        hypotheses: [hyp1Id, hyp2Id],
        nodes: [frameNode, obsNode, hyp1Node, hyp2Node],
        edges: [frameToObs, obsToHyp1, obsToHyp2],
      })}\n`,
    );
    return 0;
  }

  io.stdout.write(
    `Scaffolded diagnostic pattern:\n` +
      `  FRAME: ${frameId} (${frameTitle})\n` +
      `  OBS:   ${obsId}\n` +
      `  HYP:   ${hyp1Id}\n` +
      `  HYP:   ${hyp2Id}\n` +
      `  Edges: ${frameId} -> derived_from -> ${obsId}\n` +
      `         ${obsId} -> explained_by -> ${hyp1Id}\n` +
      `         ${obsId} -> explained_by -> ${hyp2Id}\n`,
  );
  return 0;
}

async function handleTemplateContradict(args: readonly string[], io: CliIO): Promise<number> {
  if (hasHelp(args)) {
    io.stdout.write(`${CONTRADICT_USAGE}\n`);
    return 0;
  }
  const output = parseOutputFormat(args, ["json"], "human", CONTRADICT_USAGE);
  const parsed = parseOptions(
    output.rest,
    [
      { name: "id", takesValue: true },
      { name: "title", takesValue: true },
      { name: "statement", takesValue: true },
      { name: "storage", takesValue: true },
      { name: "json" },
    ],
    CONTRADICT_USAGE,
  );
  if (parsed.positionals.length > 0) throw syntaxError(CONTRADICT_USAGE);
  const json = output.format === "json" || parsed.flags.has("json");
  const storageArg = parsed.values.get("storage");

  const { environment, graph } = storageArg === undefined
    ? await resolveCliWorkspace(io)
    : await resolveExplicitWorkspace(io, storageArg, CONTRADICT_USAGE);


  await assertNotLegacyWorkspace(environment.storageRoot);

  const rawId = parsed.values.get("id");
  let ctrId: string;
  let suffix: string;
  if (rawId) {
    ctrId = rawId.startsWith("CTR-") ? rawId : `CTR-${rawId}`;
    suffix = ctrId.slice("CTR-".length);
  } else {
    suffix = `CTR-${Date.now()}`;
    ctrId = `CTR-${suffix}`;
  }

  const ctrTitle = parsed.values.get("title") ?? `Engineering Contradiction: ${suffix}`;
  const ctrStatement =
    parsed.values.get("statement") ??
    `Improving parameter throughput worsens parameter latency`;

  const existingCtr = await graph.getNode(ctrId);
  if (existingCtr && existingCtr.status !== "REMOVED") {
    throw new Error(`Node already exists: ${ctrId}`);
  }

  const ctrNode = await graph.addNode("CTR", ctrId, ctrTitle, {
    statement: ctrStatement,
    provenance_type: "DERIVED",
    conflict_parameters: {
      improving: "throughput",
      worsening: "latency",
    },
  });

  const principles = [
    {
      key: "TIME",
      title: "TRIZ Separation in Time",
      statement: "Separate conflicting requirements across different time phases or execution windows",
      canTitle: "Candidate: Temporal Separation Mechanism",
      canStatement: "Candidate mechanism resolving contradiction via time separation",
    },
    {
      key: "SPACE",
      title: "TRIZ Separation in Space",
      statement: "Separate conflicting requirements across different physical or topological spaces",
      canTitle: "Candidate: Spatial Separation Mechanism",
      canStatement: "Candidate mechanism resolving contradiction via spatial separation",
    },
    {
      key: "COND",
      title: "TRIZ Separation by Condition",
      statement: "Separate conflicting requirements based on operational conditions or relations",
      canTitle: "Candidate: Condition Separation Mechanism",
      canStatement: "Candidate mechanism resolving contradiction via condition separation",
    },
    {
      key: "SCALE",
      title: "TRIZ Separation by System Scale",
      statement: "Separate conflicting requirements between macro-system and micro-subsystem scales",
      canTitle: "Candidate: Scale Separation Mechanism",
      canStatement: "Candidate mechanism resolving contradiction via system scale separation",
    },
  ] as const;

  const trfNodes = [];
  const canNodes = [];
  const edges = [];

  for (const p of principles) {
    const trfId = `TRF-${suffix}-${p.key}`;
    const canId = `CAN-${suffix}-${p.key}`;

    const trf = await graph.addNode("TRF", trfId, p.title, {
      statement: p.statement,
      provenance_type: "PROPOSED",
    });
    trfNodes.push(trf);

    const can = await graph.addNode("CAN", canId, p.canTitle, {
      statement: p.canStatement,
      provenance_type: "PROPOSED",
    });
    canNodes.push(can);

    const trfToCtr = await graph.addEdge(trfId, "derived_from", ctrId);
    edges.push(trfToCtr);

    const canToTrf = await graph.addEdge(canId, "derived_from", trfId);
    edges.push(canToTrf);
  }

  await maybeEmitCompactionAdvisory(environment.storageRoot, io);

  if (json) {
    io.stdout.write(
      `${JSON.stringify({
        contradiction: ctrNode,
        transformations: trfNodes,
        candidates: canNodes,
        edges,
      })}\n`,
    );
    return 0;
  }

  io.stdout.write(
    `Scaffolded contradiction pattern:\n` +
      `  CTR: ${ctrId} (${ctrTitle})\n` +
      `  TRF: ${trfNodes.map((n) => n.id).join(", ")}\n` +
      `  CAN: ${canNodes.map((n) => n.id).join(", ")}\n`,
  );
  return 0;
}

async function handleTemplateTransition(args: readonly string[], io: CliIO): Promise<number> {
  if (hasHelp(args)) {
    io.stdout.write(`${TRANSITION_USAGE}\n`);
    return 0;
  }
  const output = parseOutputFormat(args, ["json"], "human", TRANSITION_USAGE);
  const parsed = parseOptions(
    output.rest,
    [
      { name: "id", takesValue: true },
      { name: "target", takesValue: true },
      { name: "title", takesValue: true },
      { name: "statement", takesValue: true },
      { name: "owner", takesValue: true },
      { name: "predicate", takesValue: true },
      { name: "deadline", takesValue: true },
      { name: "test", takesValue: true },
      { name: "storage", takesValue: true },
      { name: "json" },
    ],
    TRANSITION_USAGE,
  );
  if (parsed.positionals.length > 0) throw syntaxError(TRANSITION_USAGE);
  const json = output.format === "json" || parsed.flags.has("json");
  const storageArg = parsed.values.get("storage");

  const { environment, graph } = storageArg === undefined
    ? await resolveCliWorkspace(io)
    : await resolveExplicitWorkspace(io, storageArg, TRANSITION_USAGE);


  await assertNotLegacyWorkspace(environment.storageRoot);

  const rawId = parsed.values.get("id");
  let transId: string;
  let suffix: string;
  if (rawId) {
    transId = rawId.startsWith("TRANS-") ? rawId : `TRANS-${rawId}`;
    suffix = transId.slice("TRANS-".length);
  } else {
    suffix = `TRANS-${Date.now()}`;
    transId = `TRANS-${suffix}`;
  }

  const rawTarget = parsed.values.get("target");
  let canId: string;
  if (rawTarget) {
    canId = rawTarget.startsWith("CAN-") ? rawTarget : `CAN-${rawTarget}`;
  } else {
    canId = `CAN-${suffix}`;
  }

  const existingTrans = await graph.getNode(transId);
  if (existingTrans && existingTrans.status !== "REMOVED") {
    throw new Error(`Node already exists: ${transId}`);
  }

  // Create CAN node stub if not already present
  let canNode = await graph.getNode(canId);
  if (!canNode || canNode.status === "REMOVED") {
    canNode = await graph.addNode("CAN", canId, `Target Mechanism: ${canId}`, {
      statement: `Target mechanism candidate to replace temporary transition implementation`,
      provenance_type: "PROPOSED",
    });
  }

  const transTitle = parsed.values.get("title") ?? `Decommissioning Transition Contract: ${suffix}`;
  const transStatement =
    parsed.values.get("statement") ??
    `Temporary transition architecture with bound decommissioning contract`;
  const owner = parsed.values.get("owner") ?? "architecture-owner";
  const retirementPredicate =
    parsed.values.get("predicate") ??
    "Target mechanism is verified operational in production";
  const expirationDeadline =
    parsed.values.get("deadline") ??
    new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
  const cleanupVerificationTest = parsed.values.get("test") ?? "npm run test:cleanup";

  const transNode = await graph.addNode("TRANS", transId, transTitle, {
    statement: transStatement,
    provenance_type: "PROPOSED",
    target_mechanism_ref: canId,
    retirement_predicate: retirementPredicate,
    expiration_deadline: expirationDeadline,
    cleanup_verification_test: cleanupVerificationTest,
    owner,
    lifecycle_state: "PROPOSED",
  });

  const edge = await graph.addEdge(transId, "depends_on", canId);

  await maybeEmitCompactionAdvisory(environment.storageRoot, io);

  if (json) {
    io.stdout.write(
      `${JSON.stringify({
        transition: transNode,
        target: canNode,
        edge,
      })}\n`,
    );
    return 0;
  }

  io.stdout.write(
    `Scaffolded transition pattern:\n` +
      `  TRANS:  ${transId} (${transTitle})\n` +
      `  Target: ${canId}\n` +
      `  Owner:  ${owner}\n` +
      `  Retirement Predicate: ${retirementPredicate}\n` +
      `  Expiration Deadline:  ${expirationDeadline}\n` +
      `  Cleanup Verification: ${cleanupVerificationTest}\n` +
      `  Edge:   ${transId} -> depends_on -> ${canId}\n`,
  );
  return 0;
}

async function handleTemplateFreshness(args: readonly string[], io: CliIO): Promise<number> {
  if (hasHelp(args)) {
    io.stdout.write(`${FRESHNESS_TEMPLATE_USAGE}\n`);
    return 0;
  }
  const parsed = parseOptions(
    args,
    [
      { name: "output", takesValue: true },
      { name: "stdout" },
    ],
    FRESHNESS_TEMPLATE_USAGE,
  );
  if (parsed.positionals.length > 0) throw syntaxError(FRESHNESS_TEMPLATE_USAGE);

  if (parsed.flags.has("stdout")) {
    io.stdout.write(FRESHNESS_SCRIPT);
    return 0;
  }

  const outputPath = parsed.values.get("output") ?? "scripts/check-freshness.sh";
  const absolutePath = resolve(io.cwd, outputPath);

  const { mkdir, writeFile, chmod } = await import("node:fs/promises");
  await mkdir(dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, FRESHNESS_SCRIPT, "utf8");
  try {
    await chmod(absolutePath, 0o755);
  } catch {
    // Ignore chmod failure on non-POSIX / Windows
  }

  io.stdout.write(`Generated pre-commit freshness check script at ${outputPath}\n`);
  return 0;
}

export async function runTemplate(args: readonly string[], io: CliIO): Promise<number> {
  if (hasHelp(args)) {
    io.stdout.write(TEMPLATE_USAGE);
    return 0;
  }
  const [action, ...rest] = args;
  if (action === "list") {
    if (rest.length > 0) throw syntaxError(TEMPLATE_USAGE.trim());
    io.stdout.write("init\napply\nlist\n");
    return 0;
  }
  if (action === "init") {
    if (rest.length > 0) throw syntaxError(TEMPLATE_USAGE.trim());
    io.stdout.write(TEMPLATES.FRAME);
    return 0;
  }
  if (action === "apply") {
    const specs: OptionSpec[] = [{ name: "type", takesValue: true }];
    const parsed = parseOptions(rest, specs, TEMPLATE_USAGE.trim());
    if (parsed.positionals.length > 0 || parsed.flags.size > 0) {
      throw syntaxError(TEMPLATE_USAGE.trim());
    }
    io.stdout.write(TEMPLATES[parseType(parsed.values.get("type"))]);
    return 0;
  }
  if (action === "diagnose") {
    return await handleTemplateDiagnose(rest, io);
  }
  if (action === "contradict") {
    return await handleTemplateContradict(rest, io);
  }
  if (action === "transition") {
    return await handleTemplateTransition(rest, io);
  }
  if (action === "freshness") {
    return await handleTemplateFreshness(rest, io);
  }
  if (action !== undefined && rest.length === 0 && action.toUpperCase() in TEMPLATES) {
    io.stdout.write(TEMPLATES[action.toUpperCase() as TemplateType]);
    return 0;
  }
  throw syntaxError(TEMPLATE_USAGE.trim());
}
