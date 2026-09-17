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
import { readManifest } from "./freeze.mjs";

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

// Scenario/check/rubric contract reused by the corpus slices. A scenario
// declares which rubric criteria apply; independentChecks names the
// prewritten host checks whose observed results feed scoring.
export function scenarioContract({ scenarioId, independentChecks = ["fixtureCheck"], applicable = [...MANDATORY_IDS] } = {}) {
  if (!scenarioId || typeof scenarioId !== "string") throw new Error("scenarioId is required");
  for (const id of applicable) {
    if (!RUBRIC.criteria.some((c) => c.id === id)) throw new Error(`unknown rubric criterion: ${id}`);
  }
  return { scenarioId, rubricVersion: RUBRIC.version, independentChecks, applicable: [...applicable] };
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
  const artifact = read("ws/src/sum.js", 2000);
  const verify = manifest?.verify;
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
];

// Offline report projection over retained records: per-condition results with
// explicit denominators, pairwise Ariadne-vs-baseline and combined-vs-Matt
// comparisons, completeness, resource usage, trace links, and limitations.
// No model calls; re-scoring writes a new eval version without touching the
// original judgments or resetting accounting.
export function buildReport({
  seriesId, label, evalVersion, rubricVersion = RUBRIC.version,
  rows, costs, adhoc = 0, generatedAt = new Date().toISOString(),
}) {
  const byCondition = {};
  for (const row of rows) {
    if (row.adhoc) continue;
    (byCondition[row.condition] ??= []).push(row);
  }
  const summarize = (conditionRows) => {
    const planned = conditionRows.length;
    const judged = conditionRows.filter((r) => r.score.components.judgmentAvailable && r.score.components.judgmentValid).length;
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
    "## Attempt outcomes",
    "",
    ...rows.map((r) => `- ${r.attemptId} [${r.condition}] ${r.agentOutcome} / check=${r.checkPass === true ? "pass" : r.checkPass === false ? "fail" : "missing"} / final=${r.final} (${r.score.reason}) trace=${r.traceLink}`),
    "",
    "## Resources",
    "",
    `- Judge cost observed $${(costs?.judgeObserved ?? 0).toFixed(4)} across ${costs?.judgeCalls ?? 0} call(s); `
      + `series agent cost observed $${(costs?.agentObserved ?? 0).toFixed(4)}. Missing-cost records: ${costs?.costMissing ?? 0}.`,
    "",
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
      groups, comparisons, rows, costs: costs ?? null, limitations: LIMITATIONS, digest,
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

