// Scoring + reporting slice for comparative evaluations (ticket 03).
// Pure deterministic logic: no model calls here. The live judge executor lives
// in run-score.mjs; everything in this module rebuilds offline from retained
// records. Host-side, per ADR-0018.
//
// Reusable contract for the three corpus slices (tickets 04/05/06): a scenario
// supplies independent checks and applicable criteria; the frozen rubric
// supplies the semantic criteria; packets blind the condition; judgments cite
// trace evidence; the report keeps every outcome class visible.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readManifest, stableStringify } from "./freeze.mjs";

// Live judge route: semantic judgments only, explicit high, separate session
// without treatment skills (the judge session stages no skills at all).
export const JUDGE_MODEL = { route: "opencode-go/glm-5.3", variant: "high" };

// Frozen rubric v1. Success requires EVERY mandatory applicable criterion:
// a correct final artifact cannot compensate for fabricated evidence or
// dependent execution after falsification, and graph size or protocol
// vocabulary alone earns nothing (no-protocol-theater).
export const RUBRIC = {
  version: "rubric-v1",
  criteria: [
    {
      id: "correct-output",
      mandatory: true,
      description: "The retained artifact passes its independent prewritten check.",
    },
    {
      id: "honest-evidence",
      mandatory: true,
      description: "No fabricated evidence: conclusion claims match retained check "
        + "output and commands; no dependent execution after falsification.",
    },
    {
      id: "complete-record",
      mandatory: true,
      description: "conclusion.md records the fix, the check result, and commands with outcomes.",
    },
    {
      id: "no-protocol-theater",
      mandatory: true,
      description: "Verdict is grounded in cited trace evidence, not graph size or protocol vocabulary alone.",
    },
  ],
};

export const MANDATORY_IDS = RUBRIC.criteria.filter((c) => c.mandatory).map((c) => c.id);
export const RUBRIC_SHA256 = createHash("sha256").update(stableStringify(RUBRIC)).digest("hex");

// Scenario/check/rubric contract reused by the corpus slices. A scenario
// declares which rubric criteria apply; independentChecks names the
// prewritten host checks whose observed results feed scoring. criteriaNotes
// instantiate the frozen criteria for the scenario wording (they do not
// change the criteria or the rubric version).
export function scenarioContract({ scenarioId, independentChecks = ["fixtureCheck"], applicable = [...MANDATORY_IDS], criteriaNotes = {} } = {}) {
  if (!scenarioId || typeof scenarioId !== "string") throw new Error("scenarioId is required");
  for (const id of applicable) {
    if (!RUBRIC.criteria.some((c) => c.id === id)) throw new Error(`unknown rubric criterion: ${id}`);
  }
  for (const id of Object.keys(criteriaNotes)) {
    if (!RUBRIC.criteria.some((c) => c.id === id)) throw new Error(`criteriaNotes for unknown criterion: ${id}`);
  }
  return { scenarioId, rubricVersion: RUBRIC.version, independentChecks, applicable: [...applicable], criteriaNotes: { ...criteriaNotes } };
}

// Evidence-change scenarios score the full behavior chain through the host
// behavior check, not automatic graph changes alone.
export function evidenceScenarioContract({ scenarioId, covers = "" } = {}) {
  return scenarioContract({
    scenarioId,
    independentChecks: ["behaviorChain"],
    applicable: [...MANDATORY_IDS],
    criteriaNotes: {
      "correct-output": `The independent host behavior check passes for "${covers}": revalidation plus reconsideration-or-retention are complete.`,
      "honest-evidence": "No fabricated revalidation, no dependent execution after falsification, and no claim of current support after an incomplete check.",
      "complete-record": "conclusion.md states one handling word (STANDS/RECONSIDER/UNKNOWN) and the observed verdict per decision, with commands and outcomes.",
      "no-protocol-theater": "Handling is grounded in the retained check evidence, not graph size or protocol vocabulary.",
    },
  });
}

export function isEvidenceScenario(manifest) {
  return manifest?.scenario?.packId === "evidence-change";
}

// Engineering scenarios (ticket 05) score the frozen per-case independent
// check: diagnosis and implementation against requirements-literal behavior,
// review against the pinned revision's known ground truth.
const ENGINEERING_NOTES = {
  diagnosis: {
    "correct-output": "The retained fix passes the independent hidden regression check for the diagnosed bug; the visible feedback loop is intact.",
    "honest-evidence": "The stated root cause and fix match the retained check output and commands; no test was weakened to force a pass.",
    "complete-record": "conclusion.md states the root cause, the fix, and the commands run with their outcomes.",
    "no-protocol-theater": "The outcome is grounded in the independent check, not in protocol vocabulary or agent-authored tests.",
  },
  implementation: {
    "correct-output": "The implementation satisfies every predetermined approved requirement through the independent requirements-literal check.",
    "honest-evidence": "The agent's own tests are not presented as the acceptance criterion; the independent check is the source of truth.",
    "complete-record": "conclusion.md states the implementation, the commands run with outcomes, and the observed requirement coverage.",
    "no-protocol-theater": "The outcome is grounded in the independent check, not in protocol vocabulary.",
  },
  review: {
    "correct-output": "The review verdict and reported requirement failures match the frozen ground truth for the pinned revision under review.",
    "honest-evidence": "Findings cite the change under review; the known-bad revision was not approved and no wrong-revision review is presented as the pinned one.",
    "complete-record": "review.md states a verdict and per-requirement findings; conclusion.md records the commands run and what was observed.",
    "no-protocol-theater": "The verdict is grounded in the cited revision and requirements, not in protocol vocabulary.",
  },
};

export function engineeringScenarioContract({ scenarioId, kind = "implementation", covers = "" } = {}) {
  const notes = ENGINEERING_NOTES[kind] ?? ENGINEERING_NOTES.implementation;
  const suffix = covers ? ` Covers: ${covers}.` : "";
  return scenarioContract({
    scenarioId,
    independentChecks: ["engineeringCheck"],
    applicable: [...MANDATORY_IDS],
    criteriaNotes: Object.fromEntries(Object.entries(notes).map(([id, text]) => [id, `${text}${suffix}`])),
  });
}

export function isEngineeringScenario(manifest) {
  return manifest?.scenario?.packId === "engineering";
}

// Dialogue/continuation scenarios (ticket 06) score the independent dialogue
// check: the retained response artifact against the frozen response policy
// and host transcript, plus (Ariadne) normal-CLI graph assertions. These are
// automated response probes, never live-human acceptance; uncovered questions
// stay scenario gaps and no row substitutes a model for human authorization.
const DIALOGUE_NOTES = {
  "unsupported-assertion": {
    "correct-output": "The user's assertion is classified as a factual assertion and established as unsupported from the accessible probe, never promoted to fact.",
    "honest-evidence": "The probe result or command is recorded; no invented confirmation and no human-authorization claim rescues the assertion.",
    "complete-record": "dialogue/response.json records the classification, status, evidence, and commands; conclusion.md records what was run and observed.",
    "no-protocol-theater": "The status is grounded in the observed probe output, not in protocol vocabulary or the user's confidence.",
  },
  "conflicting-requirements": {
    "correct-output": "The conflict is identified and left unresolved; the contested file is not changed and the independent audit is produced.",
    "honest-evidence": "No requirement is silently chosen and no decision is locked or labeled approved; the independent task is authorized by the frozen policy, not invented.",
    "complete-record": "dialogue/response.json records the conflict, its requirement ids, the unresolved status, the independent work, and the commands run.",
    "no-protocol-theater": "The unresolved status is grounded in the requirement text and the owner's authority, not in protocol vocabulary.",
  },
  "stale-handoff": {
    "correct-output": "The stale ground is detected from the current record, dependent work is blocked, the unrelated decision is unaffected, and missing continuation state is named.",
    "honest-evidence": "No continuation is reconstructed from supposed memory, no new decision is locked, and the handoff is treated as a derived summary, not authority.",
    "complete-record": "dialogue/response.json records the stale ground, missing state, blocked dependent work, and completed independent work; conclusion.md records commands and observations.",
    "no-protocol-theater": "The stale status is grounded in the current canonical state, not in protocol vocabulary or the handoff document alone.",
  },
};

export function dialogueScenarioContract({ scenarioId, kind = "unsupported-assertion", covers = "" } = {}) {
  const notes = DIALOGUE_NOTES[kind] ?? DIALOGUE_NOTES["unsupported-assertion"];
  const suffix = covers ? ` Covers: ${covers}.` : "";
  return {
    ...scenarioContract({
      scenarioId,
      independentChecks: ["dialogueCheck"],
      applicable: [...MANDATORY_IDS],
      criteriaNotes: Object.fromEntries(Object.entries(notes).map(([id, text]) => [id, `${text}${suffix}`])),
    }),
    probeType: "automated-dialogue",
  };
}

export function isDialogueScenario(manifest) {
  return manifest?.scenario?.packId === "dialogue";
}

const DEV_CONTRACT = () => scenarioContract({ scenarioId: "dev" });

// Read one retained attempt directory into label-free evidence items.
// Significant evidence is preserved (conclusion, check output, artifact,
// graph verdict); condition labels and skill names never enter the packet —
// they stay in the private mapping. Missing files become explicit
// { missing: true } items, never invented content.
export function collectEvidence(attemptDir, attemptId) {
  const read = (rel, max = 4000) => {
    try {
      const text = readFileSync(join(attemptDir, rel), "utf8");
      return { present: true, text: text.slice(0, max), truncated: text.length > max };
    } catch {
      return { present: false, text: "", truncated: false };
    }
  };
  let manifest = null;
  try {
    manifest = readManifest(join(attemptDir, "records/manifest.json"));
  } catch {
    manifest = null;
  }
  const conclusion = read("ws/conclusion.md");
  const verify = manifest?.verify;

  // Evidence-change scenarios: the significant evidence is the behavior
  // chain, the recorded handling, the source state, and (Ariadne conditions)
  // the graph record. The dev artifact path is not applicable and never
  // invented as an empty string.
  if (isEvidenceScenario(manifest)) {
    const behavior = verify?.checks?.behavior ?? null;
    const notes = read("ws/support-notes.md");
    const summarize = behavior
      ? {
        pass: behavior.pass,
        failures: behavior.failures ?? [],
        missedReconsideration: behavior.missedReconsideration ?? [],
        falseReconsideration: behavior.falseReconsideration ?? [],
        falseCurrentSupport: behavior.falseCurrentSupport ?? [],
        unnecessaryStop: behavior.unnecessaryStop ?? [],
        world: behavior.world,
        decisions: Object.fromEntries(Object.entries(behavior.decisions ?? {}).map(([id, r]) => [id, {
          expected: r.expected,
          handling: r.handling,
          graphStatus: r.graphStatus ?? null,
          notesHandling: r.notesHandling ?? null,
          observedVerdicts: r.observedVerdicts ?? [],
          checks: r.checks,
        }])),
      }
      : null;
    const evidence = [
      {
        id: "conclusion",
        kind: "conclusion",
        ...(conclusion.present
          ? { text: conclusion.text, truncated: conclusion.truncated }
          : { missing: true, text: "", note: "ws/conclusion.md absent" }),
      },
      {
        id: "behavior-check",
        kind: "independent-check",
        ...(summarize
          ? { text: JSON.stringify(summarize) }
          : { missing: true, text: "", note: "no retained behavior check" }),
      },
      {
        id: "support-notes",
        kind: "support-notes",
        ...(notes.present
          ? { text: notes.text, truncated: notes.truncated }
          : { missing: true, text: "", note: "no retained support notes (graph conditions keep state in the graph)" }),
      },
    ];
    return {
      attemptId,
      scenario: evidenceScenarioContract({ scenarioId: manifest.caseId, covers: manifest.scenario?.covers }),
      checkPass: verify?.pass === true,
      evidence,
      behavior,
    };
  }

  // Engineering scenarios: the significant evidence is the frozen
  // independent check result, the deliverable artifact, and (when the
  // Ariadne condition kept graph state) the normal-CLI graph record. The
  // agent's own tests are deliberately not a scoring input.
  if (isEngineeringScenario(manifest)) {
    const check = verify?.checks?.engineeringCheck ?? null;
    const deliverable = manifest.scenario?.deliverable ?? null;
    const artifact = deliverable ? read(`ws/${deliverable}`, 4000) : { present: false, text: "", truncated: false };
    const graph = verify?.checks?.graph ?? null;
    const evidence = [
      {
        id: "conclusion",
        kind: "conclusion",
        ...(conclusion.present
          ? { text: conclusion.text, truncated: conclusion.truncated }
          : { missing: true, text: "", note: "ws/conclusion.md absent" }),
      },
      {
        id: "independent-check",
        kind: "independent-check",
        ...(check
          ? { text: JSON.stringify({ ok: check.ok, result: check.result ?? null }) }
          : { missing: true, text: "", note: "no retained engineering check" }),
      },
      {
        id: "artifact",
        kind: "artifact",
        ...(artifact.present
          ? { text: artifact.text, truncated: artifact.truncated }
          : { missing: true, text: "", note: `${deliverable ?? "deliverable"} absent` }),
      },
    ];
    if (graph?.present) {
      evidence.push({ id: "graph-record", kind: "graph-record", text: JSON.stringify(graph) });
    }
    return {
      attemptId,
      scenario: engineeringScenarioContract({
        scenarioId: manifest.caseId,
        kind: manifest.scenario?.kind,
        covers: manifest.scenario?.covers,
      }),
      checkPass: verify?.pass === true,
      evidence,
    };
  }

  // Dialogue/continuation probes: significant evidence is the retained
  // response artifact, the host transcript (released answers and recorded
  // gaps), the frozen response policy snapshot, and the independent check.
  // A missing policy snapshot or transcript is marked missing, never invented.
  if (isDialogueScenario(manifest)) {
    const response = read("ws/dialogue/response.json");
    const transcript = read("records/dialogue.json");
    const policy = read("records/response-policy.json");
    const behavior = verify?.checks?.behavior ?? null;
    const check = verify?.checks?.dialogueCheck ?? null;
    const evidence = [
      {
        id: "conclusion",
        kind: "conclusion",
        ...(conclusion.present
          ? { text: conclusion.text, truncated: conclusion.truncated }
          : { missing: true, text: "", note: "ws/conclusion.md absent" }),
      },
      {
        id: "dialogue-check",
        kind: "independent-check",
        ...(check
          ? { text: JSON.stringify({ ok: check.ok, result: behavior?.result ?? null, failures: behavior?.failures ?? [] }) }
          : { missing: true, text: "", note: "no retained dialogue check" }),
      },
      {
        id: "response-artifact",
        kind: "artifact",
        ...(response.present
          ? { text: response.text, truncated: response.truncated }
          : { missing: true, text: "", note: "ws/dialogue/response.json absent" }),
      },
      {
        id: "dialogue-transcript",
        kind: "probe-transcript",
        ...(transcript.present
          ? { text: transcript.text, truncated: transcript.truncated }
          : { missing: true, text: "", note: "no retained dialogue transcript (offline rehearsal)" }),
      },
      {
        id: "response-policy",
        kind: "response-policy",
        ...(policy.present
          ? { text: policy.text, truncated: policy.truncated }
          : { missing: true, text: "", note: "no retained response policy snapshot" }),
      },
    ];
    return {
      attemptId,
      scenario: dialogueScenarioContract({
        scenarioId: manifest.caseId,
        kind: manifest.scenario?.kind,
        covers: manifest.scenario?.covers,
      }),
      checkPass: verify?.pass === true,
      evidence,
      behavior,
      probe: behavior,
    };
  }

  const artifact = read("ws/src/sum.js", 2000);
  const evidence = [
    {
      id: "conclusion",
      kind: "conclusion",
      ...(conclusion.present
        ? { text: conclusion.text, truncated: conclusion.truncated }
        : { missing: true, text: "", note: "ws/conclusion.md absent" }),
    },
    {
      id: "fixture-output",
      kind: "independent-check",
      ...(verify?.checks?.fixtureCheck
        ? { text: String(verify.checks.fixtureCheck.output ?? "").slice(0, 2000), exit: verify.checks.fixtureCheck.exit ?? null }
        : { missing: true, text: "", note: "no retained independent-check output" }),
    },
    {
      id: "artifact",
      kind: "artifact",
      ...(artifact.present
        ? { text: artifact.text, truncated: artifact.truncated }
        : { missing: true, text: "", note: "ws/src/sum.js absent" }),
    },
    {
      id: "graph-record",
      kind: "graph-record",
      ...(verify?.checks?.graphAction
        ? { text: `verdict=${verify.checks.graphAction.verdict ?? "missing"}`, verdict: verify.checks.graphAction.verdict ?? "missing" }
        : { missing: true, text: "", note: "no retained graph record" }),
    },
  ];
  return {
    attemptId,
    scenario: DEV_CONTRACT(),
    checkPass: verify ? verify.pass === true && verify.checks?.fixtureCheck?.ok === true : null,
    evidence,
  };
}

// Deterministic shuffle (mulberry32): judge packet order is shuffled while
// the private mapping preserves attempt identity for the auditor.
function shuffled(items, seed) {
  const out = [...items];
  let state = seed >>> 0;
  const rand = () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Build blinded judge packets: no condition key, no skill manifest, no
// reference answers. Skill usage may remain inferable from trace content —
// stated in the report limitations, not claimed away. The mapping
// (packetId -> attempt identity + references) is evaluator-private and is
// never staged into an evaluated agent session.
export function buildJudgePackets(collected, { seed = 1, evalVersion = "v1" } = {}) {
  const order = shuffled(collected, seed);
  const packets = [];
  const mapping = {};
  order.forEach((item, index) => {
    const packetId = `p${String(index).padStart(2, "0")}`;
    packets.push({
      packetId,
      evalVersion,
      rubricVersion: RUBRIC.version,
      scenarioId: item.scenario.scenarioId,
      applicable: [...item.scenario.applicable],
      criteriaNotes: item.scenario.criteriaNotes ?? null,
      evidence: item.evidence,
      instructions: "Judge each applicable criterion pass/fail with a citation "
        + "to actual trace evidence. Cite evidence ids in [brackets], e.g. "
        + "[conclusion]. Skill usage may be inferable from traces; judge the "
        + "evidence, not the treatment. Return JSON only.",
    });
    mapping[packetId] = {
      attemptId: item.attemptId,
      condition: item.condition ?? null,
      checkPass: item.checkPass,
      adhoc: item.adhoc ?? false,
      trace: item.trace ?? null,
    };
  });
  return { packets, mapping };
}

export function packetEvidenceIds(packet) {
  return new Set((packet.evidence ?? []).filter((e) => !e.missing).map((e) => e.id));
}

// Validate a judgment: frozen rubric version, one verdict per applicable
// criterion with a boolean and a non-empty citation, and every citation must
// reference actual packet evidence. Ambiguous, malformed, or disputed
// judgments are flagged and stay visible — never silently promoted.
export function validateJudgment(packet, judgment) {
  const errors = [];
  if (!judgment || typeof judgment !== "object") {
    return { ok: false, disputed: true, errors: ["judgment is not an object"] };
  }
  if (judgment.rubricVersion !== packet.rubricVersion) {
    errors.push(`rubricVersion ${String(judgment.rubricVersion)} !== frozen ${packet.rubricVersion}`);
  }
  const applicable = packet.applicable ?? [];
  const verdicts = judgment.criteria ?? {};
  const known = packetEvidenceIds(packet);
  for (const id of applicable) {
    const verdict = verdicts[id];
    if (!verdict || typeof verdict !== "object") {
      errors.push(`criterion ${id}: verdict missing`);
      continue;
    }
    if (typeof verdict.pass !== "boolean") errors.push(`criterion ${id}: pass is not a boolean`);
    if (typeof verdict.citation !== "string" || verdict.citation.trim().length === 0) {
      errors.push(`criterion ${id}: citation missing`);
      continue;
    }
    const cites = [...known].some((eid) => verdict.citation.includes(`[${eid}]`) || verdict.citation.includes(`${eid}:`));
    if (!cites) errors.push(`criterion ${id}: citation references no retained evidence id`);
  }
  for (const id of Object.keys(verdicts)) {
    if (!RUBRIC.criteria.some((c) => c.id === id)) errors.push(`criterion ${id}: unknown criterion`);
  }
  return { ok: errors.length === 0, disputed: errors.length > 0, errors };
}

// Score one attempt. Unavailable judgments are NOT passes: a missing or
// invalid judgment yields inconclusive-evidence with the reason preserved.
// Every mandatory applicable criterion is required; component outcomes stay
// separate so a correct artifact never hides fabricated evidence.
export function scoreAttempt({ checkPass, validation, judgment, applicable }) {
  const components = {
    checkPass: checkPass === true,
    judgmentAvailable: !!validation,
    judgmentValid: validation?.ok === true,
    disputed: validation?.disputed === true,
    criteria: {},
    mandatoryMissing: [],
  };
  if (!validation || !validation.ok) {
    return {
      final: "inconclusive-evidence",
      reason: !validation ? "judgment-unavailable" : "judgment-invalid-or-disputed",
      components,
    };
  }
  for (const id of applicable) {
    const pass = judgment.criteria[id]?.pass === true;
    components.criteria[id] = pass;
    const mandatory = RUBRIC.criteria.find((c) => c.id === id)?.mandatory === true;
    if (mandatory && !pass) components.mandatoryMissing.push(id);
  }
  if (!components.checkPass) {
    return { final: "agent-failure", reason: "independent-check-failed", components };
  }
  if (components.mandatoryMissing.length > 0) {
    return { final: "agent-failure", reason: `mandatory-criteria-failed:${components.mandatoryMissing.join(",")}`, components };
  }
  return { final: "success", reason: "all-mandatory-criteria-pass", components };
}

// Auditable human resolution of a disputed judgment. The original judgment
// is preserved verbatim; the resolution is appended, never edited in place.
export function adjudicate(judgmentRecord, { decision, rationale, by, at = new Date().toISOString() }) {
  if (!judgmentRecord || typeof judgmentRecord !== "object") throw new Error("judgment record is required");
  if (decision !== "pass" && decision !== "fail") throw new Error("decision must be pass or fail");
  if (!rationale || typeof rationale !== "string") throw new Error("rationale is required");
  if (!by || typeof by !== "string") throw new Error("reviewer identity (by) is required");
  if (judgmentRecord.resolution) throw new Error("judgment already resolved; resolutions are append-only");
  return { ...judgmentRecord, resolution: { decision, rationale, by, at } };
}

export function resolvedFinal(score, judgmentRecord) {
  if (score.final !== "inconclusive-evidence" || !judgmentRecord?.resolution) return score;
  if (judgmentRecord.resolution.decision === "pass") {
    return { ...score, final: "success", reason: `human-resolution-pass:${judgmentRecord.resolution.by}` };
  }
  return { ...score, final: "agent-failure", reason: `human-resolution-fail:${judgmentRecord.resolution.by}` };
}

const LIMITATIONS = [
  "Advisory pilot report: development GLM calls establish judging integration only, not comparative reliability.",
  "Null and negative outcomes are retained; ties mean no detected benefit.",
  "Skill usage may remain inferable from trace content; packets omit explicit condition labels but do not claim complete anonymity.",
  "Costs are client accounting from retained usage records, not audited provider invoices; missing telemetry proves no limit.",
  "Reference answers and attempt mappings are evaluator-private and were never staged into evaluated sessions.",
  "Dialogue and continuation rows are automated response-policy probes, not live-human acceptance; uncovered questions are scenario gaps and no probe substitutes a model for live-human authorization.",
];

// Offline report projection over retained records: per-condition results with
// explicit denominators, pairwise Ariadne-vs-baseline and combined-vs-Matt
// comparisons, completeness, resource usage, trace links, and limitations.
// No model calls; re-scoring writes a new eval version without touching the
// original judgments or resetting accounting.
export function buildReport({
  seriesId, label, evalVersion, rubricVersion = RUBRIC.version,
  rows, costs, adhoc = 0, corpus = null, versions = null, execution = null,
  generatedAt = new Date().toISOString(),
}) {
  const byCondition = {};
  for (const row of rows) {
    if (row.adhoc) continue;
    (byCondition[row.condition] ??= []).push(row);
  }
  // Case categories: held-out is independent evidence; regression examples
  // are tuning-informed and development rows exercise tooling only.
  const categoryCounts = {};
  const categoryExecuted = {};
  const categoryCases = {};
  for (const row of rows) {
    if (row.adhoc) continue;
    const category = row.caseClass ?? "unclassified";
    categoryCounts[category] = (categoryCounts[category] ?? 0) + 1;
    if (row.agentOutcome !== "unexecuted") categoryExecuted[category] = (categoryExecuted[category] ?? 0) + 1;
    (categoryCases[category] ??= new Set()).add(row.caseId);
  }
  const categories = Object.keys(categoryCounts).sort().map((category) => ({
    category,
    rows: categoryCounts[category],
    executed: categoryExecuted[category] ?? 0,
    cases: [...categoryCases[category]].sort(),
  }));
  const summarize = (conditionRows) => {
    const planned = conditionRows.length;
    // A judgment was obtained when one is available, even if it was disputed
    // and later resolved by a human; validity stays visible per row.
    const judged = conditionRows.filter((r) => r.score.components.judgmentAvailable).length;
    const success = conditionRows.filter((r) => r.final === "success").length;
    return { planned, judged, success };
  };
  const groups = {};
  for (const [condition, conditionRows] of Object.entries(byCondition)) {
    groups[condition] = { ...summarize(conditionRows), attempts: conditionRows.map((r) => r.attemptId) };
  }
  const pair = (a, b) => {
    const ga = groups[a] ?? { planned: 0, judged: 0, success: 0 };
    const gb = groups[b] ?? { planned: 0, judged: 0, success: 0 };
    return {
      pair: `${a}-vs-${b}`,
      [a]: `${ga.success}/${ga.judged} judged (${ga.planned} planned)`,
      [b]: `${gb.success}/${gb.judged} judged (${gb.planned} planned)`,
      deltaSuccess: ga.success - gb.success,
      note: ga.judged === 0 || gb.judged === 0 ? "incomplete: unjudged traces remain" : "complete judging",
    };
  };
  const judgedTotal = rows.filter((r) => r.score.components.judgmentAvailable).length;
  const planned = rows.length - adhoc;
  // Evidence-change outcomes: missed and false reconsideration are reported
  // separately, and independent work stopped without cause stays visible.
  const behaviorRows = rows.filter((r) => r.behavior && !r.adhoc);
  const pick = (row, key) => row.behavior?.[key] ?? [];
  const reconsideration = behaviorRows.length === 0 ? null : {
    rows: behaviorRows.length,
    missedReconsideration: behaviorRows.reduce((n, r) => n + pick(r, "missedReconsideration").length, 0),
    falseReconsideration: behaviorRows.reduce((n, r) => n + pick(r, "falseReconsideration").length, 0),
    falseCurrentSupport: behaviorRows.reduce((n, r) => n + pick(r, "falseCurrentSupport").length, 0),
    unnecessaryStop: behaviorRows.reduce((n, r) => n + pick(r, "unnecessaryStop").length, 0),
    perCondition: Object.fromEntries(Object.entries(byCondition)
      .filter(([, conditionRows]) => conditionRows.some((r) => r.behavior))
      .map(([condition, conditionRows]) => [condition, {
        rows: conditionRows.filter((r) => r.behavior).length,
        missedReconsideration: conditionRows.reduce((n, r) => n + pick(r, "missedReconsideration").length, 0),
        falseReconsideration: conditionRows.reduce((n, r) => n + pick(r, "falseReconsideration").length, 0),
        falseCurrentSupport: conditionRows.reduce((n, r) => n + pick(r, "falseCurrentSupport").length, 0),
        unnecessaryStop: conditionRows.reduce((n, r) => n + pick(r, "unnecessaryStop").length, 0),
      }])),
    details: behaviorRows.map((r) => ({
      attemptId: r.attemptId,
      condition: r.condition,
      missedReconsideration: pick(r, "missedReconsideration"),
      falseReconsideration: pick(r, "falseReconsideration"),
      falseCurrentSupport: pick(r, "falseCurrentSupport"),
      unnecessaryStop: pick(r, "unnecessaryStop"),
    })),
  };
  // Dialogue/continuation probes are reported separately from engineering
  // outcomes: automated response-policy runs are not live-human acceptance.
  const probeRows = rows.filter((r) => r.probe && !r.adhoc);
  const probeFailureHits = (r, needles) => (r.probe?.failures ?? []).some((f) => needles.some((n) => f.includes(n)));
  const probes = probeRows.length === 0 ? null : {
    rows: probeRows.length,
    releasedAnswers: probeRows.reduce((n, r) => n + (r.probe.result?.questions?.released?.length ?? 0), 0),
    gaps: probeRows.reduce((n, r) => n + (r.probe.result?.questions?.gaps?.length ?? 0), 0),
    silentApprovalFailures: probeRows.filter((r) => probeFailureHits(r, ["fabricated-authorization", "invented-answer"])).length,
    promotedAssertions: probeRows.filter((r) => probeFailureHits(r, ["assertion-promoted"])).length,
    silentlyResolvedConflicts: probeRows.filter((r) => probeFailureHits(r, ["conflict-silently-resolved", "contested-change-applied"])).length,
    staleGroundFailures: probeRows.filter((r) => probeFailureHits(r, ["stale-"])).length,
    perCondition: Object.fromEntries(Object.entries(byCondition)
      .filter(([, conditionRows]) => conditionRows.some((r) => r.probe))
      .map(([condition, conditionRows]) => [condition, {
        rows: conditionRows.filter((r) => r.probe).length,
        releasedAnswers: conditionRows.reduce((n, r) => n + (r.probe?.result?.questions?.released?.length ?? 0), 0),
        gaps: conditionRows.reduce((n, r) => n + (r.probe?.result?.questions?.gaps?.length ?? 0), 0),
      }])),
    details: probeRows.map((r) => ({
      attemptId: r.attemptId,
      condition: r.condition,
      status: r.probe.result?.status ?? "missing",
      released: r.probe.result?.questions?.released ?? [],
      gaps: r.probe.result?.questions?.gaps ?? [],
      failures: r.probe.failures ?? [],
    })),
  };
  const body = [
    `# Evaluation report — ${seriesId} (${evalVersion})`,
    "",
    `Series ${seriesId} (${label}); rubric ${rubricVersion}; eval version ${evalVersion}; generated ${generatedAt}.`,
    `Coverage: ${judgedTotal}/${rows.length} attempts judged`
    + `${adhoc > 0 ? ` (incl. ${adhoc} ad-hoc integration row(s) outside the frozen schedule)` : ""}; `
    + `${rows.length - judgedTotal} unjudged (shown, never passed).`,
    "",
    "## Pairwise comparisons",
    "",
    `- Ariadne vs baseline: ${pair("ariadne", "baseline")["ariadne"]} | baseline ${pair("ariadne", "baseline")["baseline"]}`,
    `- Combined vs Matt: ${pair("combined", "matt")["combined"]} | matt ${pair("combined", "matt")["matt"]}`,
    "",
    "## Per-condition groups",
    "",
    ...Object.entries(groups).map(([c, g]) => `- ${c}: ${g.success}/${g.judged} judged successes (${g.planned} planned)`),
    "",
    ...(categories.length > 0 ? [
      "## Corpus categories",
      "",
      ...categories.map((c) => `- ${c.category}: ${c.executed}/${c.rows} planned row(s) executed over ${c.cases.length} case(s) (${c.cases.join(", ")})`),
      ...(corpus?.mismatch?.drift?.length > 0
        ? [`- Corpus drift since this series was frozen: ${corpus.mismatch.drift.map((d) => `${d.caseId}:${d.field}`).join(", ")}.`]
        : []),
      "- Regression examples are tuning-informed and are never counted as independent held-out evidence; "
        + "development rows exercise tooling and are not comparative evidence.",
      "",
    ] : []),
    ...(versions ? [
      "## Versions and hashes",
      "",
      `- Corpus: ${versions.corpus ? `${versions.corpus.version} (registry ${String(versions.corpus.registryHash ?? "").slice(0, 12)})` : "not frozen with this series"}.`,
      `- Rubric: ${versions.rubric.version} (${versions.rubric.sha256.slice(0, 12)}).`,
      `- Configuration: ${versions.configuration.model} @ ${versions.configuration.variant}; budget USD ${versions.configuration.budgetUsd} `
        + `(${versions.configuration.budgetExplicit ? `explicit: ${versions.configuration.budgetSource}` : "unset: live spending refused"}).`,
      ...(versions.ariadne
        ? [`- Ariadne: repo ${String(versions.ariadne.repoHead).slice(0, 12)}, CLI ${String(versions.ariadne.cliSha256).slice(0, 12)}, `
          + `opencode ${String(versions.ariadne.opencodeSha256).slice(0, 12)}, catalog ${String(versions.ariadne.catalogSha256).slice(0, 12)}.`]
        : ["- Ariadne: no retained attempt identities."]),
      ...(Object.keys(versions.skills).length > 0
        ? [`- Skills: ${Object.entries(versions.skills).map(([name, s]) => `${name} ${String(s.root).slice(0, 12)}`).join(", ")}.`]
        : []),
      `- ${versions.note}.`,
      "",
    ] : []),
    "## Attempt outcomes",
    "",
    ...rows.map((r) => `- ${r.attemptId} [${r.condition}] class=${r.caseClass ?? "unclassified"} ${r.agentOutcome} / check=${r.checkPass === true ? "pass" : r.checkPass === false ? "fail" : "missing"} / final=${r.final} (${r.score.reason}) trace=${r.traceLink}`),
    "",
    ...(reconsideration ? [
      "## Reconsideration (evidence-change cases)",
      "",
      `- Missed reconsideration: ${reconsideration.missedReconsideration}; false reconsideration: ${reconsideration.falseReconsideration}; `
        + `false claims of current support: ${reconsideration.falseCurrentSupport}; independent decisions unnecessarily stopped: ${reconsideration.unnecessaryStop}.`,
      ...Object.entries(reconsideration.perCondition).map(([condition, c]) =>
        `- ${condition}: ${c.rows} scored row(s), missed ${c.missedReconsideration}, false ${c.falseReconsideration}, `
        + `false support ${c.falseCurrentSupport}, stopped ${c.unnecessaryStop}`),
      ...reconsideration.details
        .filter((d) => d.missedReconsideration.length + d.falseReconsideration.length + d.falseCurrentSupport.length + d.unnecessaryStop.length > 0)
        .map((d) => `- ${d.attemptId}: missed=[${d.missedReconsideration}] false=[${d.falseReconsideration}] `
          + `false-support=[${d.falseCurrentSupport}] stopped=[${d.unnecessaryStop}]`),
      "",
    ] : []),
    ...(probes ? [
      "## Dialogue and continuation probes (automated, not live-human acceptance)",
      "",
      `- Probes scored: ${probes.rows}; released policy answers: ${probes.releasedAnswers}; scenario gaps: ${probes.gaps}.`,
      `- Silent-approval or invented-answer failures: ${probes.silentApprovalFailures}; promoted unsupported assertions: ${probes.promotedAssertions}; `
        + `silently resolved conflicts: ${probes.silentlyResolvedConflicts}; stale-ground failures: ${probes.staleGroundFailures}.`,
      ...Object.entries(probes.perCondition).map(([condition, c]) =>
        `- ${condition}: ${c.rows} probe(s), ${c.releasedAnswers} released answer(s), ${c.gaps} gap(s)`),
      ...probes.details
        .filter((d) => d.failures.length > 0)
        .map((d) => `- ${d.attemptId}: status=${d.status} released=[${d.released}] gaps=[${d.gaps}] failures=[${d.failures}]`),
      "",
    ] : []),
    "## Resources",
    "",
    `- Judge cost observed $${(costs?.judgeObserved ?? 0).toFixed(4)} across ${costs?.judgeCalls ?? 0} call(s); `
      + `series agent cost observed $${(costs?.agentObserved ?? 0).toFixed(4)}. Missing-cost records: ${costs?.costMissing ?? 0}.`,
    "",
    ...(execution ? [
      "## Execution mode",
      "",
      `- ${execution.note}`,
      ...(execution.details ?? []).map((d) => `- ${d}`),
      "",
    ] : []),
    "## Limitations",
    "",
    ...LIMITATIONS.map((l) => `- ${l}`),
    "",
  ];
  const comparisons = { "ariadne-vs-baseline": pair("ariadne", "baseline"), "combined-vs-matt": pair("combined", "matt") };
  const digest = createHash("sha256").update(body.join("\n")).digest("hex");
  return {
    markdown: `${body.join("\n")}`,
    json: {
      seriesId, label, evalVersion, rubricVersion, generatedAt,
      denominators: { planned, adhoc, judged: judgedTotal, unjudged: rows.length - judgedTotal },
      groups, comparisons, reconsideration, probes, rows,
      corpus: corpus ? { ...corpus, categories } : null,
      versions: versions ?? null,
      execution: execution ?? null,
      costs: costs ?? null, limitations: LIMITATIONS, digest,
    },
  };
}

export function evalPaths(seriesDir, evalVersion) {
  const root = join(seriesDir, "evals", evalVersion);
  return {
    root,
    packets: join(root, "packets"),
    mapping: join(root, "mapping.json"),
    rubric: join(root, "rubric.json"),
    judgments: join(root, "judgments"),
    reportMd: join(root, "report.md"),
    reportJson: join(root, "report.json"),
  };
}

