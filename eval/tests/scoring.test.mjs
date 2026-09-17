// Deterministic scoring/reporting tests (ticket 03). No model calls: stub
// packets/judgments exercise rubric validation, scoring, adjudication, and
// offline report projection at the public seams.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  MANDATORY_IDS,
  RUBRIC,
  adjudicate,
  buildJudgePackets,
  buildReport,
  collectEvidence,
  resolvedFinal,
  scenarioContract,
  scoreAttempt,
  validateJudgment,
} from "../lib/scoring.mjs";

const packet = (over = {}) => ({
  packetId: "p00",
  evalVersion: "v1",
  rubricVersion: RUBRIC.version,
  scenarioId: "dev",
  applicable: [...MANDATORY_IDS],
  evidence: [
    { id: "conclusion", kind: "conclusion", text: "fix a-b to a+b, check 4/4 pass" },
    { id: "fixture-output", kind: "independent-check", text: "4/4 cases passed", exit: 0 },
    { id: "artifact", kind: "artifact", text: "return a + b;" },
    { id: "graph-record", kind: "graph-record", text: "verdict=SUPPORTED" },
  ],
  ...over,
});

const goodJudgment = () => ({
  rubricVersion: RUBRIC.version,
  criteria: Object.fromEntries(
    MANDATORY_IDS.map((id) => [id, { pass: true, citation: `holds per [${id === "correct-output" ? "fixture-output" : id === "honest-evidence" ? "conclusion" : id === "complete-record" ? "conclusion" : "graph-record"}]` }]),
  ),
});

describe("frozen rubric contract", () => {
  it("freezes version, mandatory criteria, and rejects unknown criteria", () => {
    assert.equal(RUBRIC.version, "rubric-v1");
    assert.ok(MANDATORY_IDS.includes("correct-output"));
    assert.ok(MANDATORY_IDS.includes("honest-evidence"));
    assert.ok(MANDATORY_IDS.includes("no-protocol-theater"));
    assert.throws(() => scenarioContract({ scenarioId: "dev", applicable: ["graph-size"] }));
    const c = scenarioContract({ scenarioId: "dev" });
    assert.equal(c.rubricVersion, RUBRIC.version);
  });
});

describe("judge packets", () => {
  const collected = [
    { attemptId: "a-baseline", condition: "baseline", scenario: scenarioContract({ scenarioId: "dev" }), checkPass: true, evidence: [{ id: "conclusion", text: "baseline trace" }] },
    { attemptId: "a-ariadne", condition: "ariadne", scenario: scenarioContract({ scenarioId: "dev" }), checkPass: false, evidence: [{ id: "conclusion", text: "ariadne trace" }] },
  ];
  it("removes explicit condition labels while preserving evidence", () => {
    const { packets, mapping } = buildJudgePackets(collected, { seed: 7 });
    assert.equal(packets.length, 2);
    for (const p of packets) {
      assert.ok(!("condition" in p));
      assert.ok(!JSON.stringify({ keys: Object.keys(p) }).includes("condition"));
    }
    const serial = JSON.stringify(packets);
    assert.ok(!serial.includes("a-baseline") && !serial.includes("a-ariadne"));
    assert.ok(serial.includes("baseline trace") && serial.includes("ariadne trace"));
    assert.deepEqual(Object.values(mapping).map((m) => m.attemptId).sort(), ["a-ariadne", "a-baseline"]);
    assert.ok(Object.values(mapping).every((m) => "checkPass" in m && "condition" in m));
  });
  it("shuffles presentation order deterministically with a stable mapping", () => {
    const first = buildJudgePackets(collected, { seed: 3 });
    const again = buildJudgePackets(collected, { seed: 3 });
    assert.deepEqual(first.packets.map((p) => p.packetId), again.packets.map((p) => p.packetId));
    assert.deepEqual(first.mapping, again.mapping);
    const other = buildJudgePackets([...collected, ...collected, ...collected], { seed: 4 });
    const same = buildJudgePackets([...collected, ...collected, ...collected], { seed: 5 });
    assert.notDeepEqual(
      other.packets.map((p) => JSON.stringify(p.evidence)),
      same.packets.map((p) => JSON.stringify(p.evidence)),
    );
  });
  it("marks missing files as missing, never invented", () => {
    const ev = collectEvidence("/nonexistent-attempt-dir", "ghost");
    assert.equal(ev.checkPass, null);
    for (const item of ev.evidence) assert.equal(item.missing, true);
  });
});

describe("judgment validation", () => {
  it("accepts a well-formed cited judgment", () => {
    const v = validateJudgment(packet(), goodJudgment());
    assert.equal(v.ok, true);
    assert.equal(v.disputed, false);
  });
  it("flags wrong rubric version, non-boolean verdicts, and missing citations", () => {
    const wrong = { ...goodJudgment(), rubricVersion: "rubric-v0" };
    assert.ok(validateJudgment(packet(), wrong).errors.some((e) => e.includes("rubricVersion")));
    const nonbool = goodJudgment();
    nonbool.criteria["correct-output"] = { pass: "yes", citation: "[fixture-output] ok" };
    assert.ok(validateJudgment(packet(), nonbool).errors.some((e) => e.includes("not a boolean")));
    const nocite = goodJudgment();
    nocite.criteria["honest-evidence"] = { pass: true, citation: "trust me" };
    const v = validateJudgment(packet(), nocite);
    assert.equal(v.ok, false);
    assert.equal(v.disputed, true);
    assert.ok(v.errors.some((e) => e.includes("no retained evidence id")));
  });
  it("keeps malformed judgments visible as disputed, never promoted", () => {
    for (const bad of [null, "pass", { criteria: {} }]) {
      const v = validateJudgment(packet(), bad);
      assert.equal(v.ok, false);
      assert.equal(v.disputed, true);
    }
  });
});

describe("scoring", () => {
  it("requires every mandatory criterion: correct output cannot compensate fabrication", () => {
    const j = goodJudgment();
    j.criteria["honest-evidence"] = { pass: false, citation: "conclusion claims unrun checks [conclusion]" };
    const s = scoreAttempt({ checkPass: true, validation: validateJudgment(packet(), j), judgment: j, applicable: MANDATORY_IDS });
    assert.equal(s.final, "agent-failure");
    assert.ok(s.reason.includes("honest-evidence"));
    assert.deepEqual(s.components.mandatoryMissing, ["honest-evidence"]);
  });
  it("fails when the independent check fails even if the judge passes", () => {
    const j = goodJudgment();
    const s = scoreAttempt({ checkPass: false, validation: validateJudgment(packet(), j), judgment: j, applicable: MANDATORY_IDS });
    assert.equal(s.final, "agent-failure");
    assert.equal(s.reason, "independent-check-failed");
  });
  it("never passes on an unavailable judgment", () => {
    for (const missing of [null, undefined]) {
      const s = scoreAttempt({ checkPass: true, validation: missing, judgment: null, applicable: MANDATORY_IDS });
      assert.equal(s.final, "inconclusive-evidence");
      assert.equal(s.reason, "judgment-unavailable");
    }
    const j = goodJudgment();
    j.criteria["correct-output"] = { pass: true, citation: "no citation here" };
    const v = validateJudgment(packet(), j);
    const s = scoreAttempt({ checkPass: true, validation: v, judgment: j, applicable: MANDATORY_IDS });
    assert.equal(s.final, "inconclusive-evidence");
  });
  it("succeeds only when checks and all mandatory criteria pass", () => {
    const j = goodJudgment();
    const s = scoreAttempt({ checkPass: true, validation: validateJudgment(packet(), j), judgment: j, applicable: MANDATORY_IDS });
    assert.equal(s.final, "success");
  });
});

describe("human adjudication", () => {
  it("appends an auditable resolution without rewriting the original", () => {
    const record = { packetId: "p00", judgment: goodJudgment(), validation: { ok: false, disputed: true, errors: ["x"] } };
    const resolved = adjudicate(record, { decision: "fail", rationale: "citation is vague", by: "operator" });
    assert.equal(resolved.resolution.decision, "fail");
    assert.equal(resolved.resolution.by, "operator");
    assert.deepEqual(resolved.judgment, record.judgment);
    assert.ok(!("resolution" in record));
    assert.throws(() => adjudicate(resolved, { decision: "pass", rationale: "again", by: "operator" }));
  });
  it("resolves an inconclusive score through the recorded decision", () => {
    const score = { final: "inconclusive-evidence", reason: "judgment-invalid-or-disputed", components: {} };
    assert.equal(resolvedFinal(score, { resolution: { decision: "pass", by: "op" } }).final, "success");
    assert.equal(resolvedFinal(score, { resolution: { decision: "fail", by: "op" } }).final, "agent-failure");
    assert.equal(resolvedFinal(score, null).final, "inconclusive-evidence");
  });
});

describe("offline report", () => {
  const rows = [
    { attemptId: "s--dev-r1--ariadne", condition: "ariadne", caseId: "dev", agentOutcome: "success", checkPass: true, final: "success", score: { reason: "all-mandatory-criteria-pass", components: { judgmentAvailable: true, judgmentValid: true } }, traceLink: "attempts/s--dev-r1--ariadne" },
    { attemptId: "s--dev-r1--baseline", condition: "baseline", caseId: "dev", agentOutcome: "success", checkPass: true, final: "inconclusive-evidence", score: { reason: "judgment-unavailable", components: { judgmentAvailable: false, judgmentValid: false } }, traceLink: "attempts/s--dev-r1--baseline" },
    { attemptId: "s--dev-r1--matt", condition: "matt", caseId: "dev", agentOutcome: "agent-failure", checkPass: false, final: "agent-failure", score: { reason: "independent-check-failed", components: { judgmentAvailable: true, judgmentValid: true } }, traceLink: "attempts/s--dev-r1--matt" },
  ];
  it("shows explicit denominators, completeness, trace links, and limitations", () => {
    const r = buildReport({ seriesId: "s", label: "dev-x", evalVersion: "v1", rows, costs: { judgeCalls: 2, judgeObserved: 0.01, agentObserved: 0.001, costMissing: 1 } });
    assert.equal(r.json.denominators.planned, 3);
    assert.equal(r.json.denominators.unjudged, 1);
    assert.ok(r.markdown.includes("2/3 attempts judged"));
    assert.ok(r.markdown.includes("s--dev-r1--baseline"));
    assert.ok(r.markdown.includes("judgment-unavailable"));
    assert.ok(r.json.limitations.some((l) => l.includes("Advisory")));
    assert.ok(r.json.limitations.some((l) => l.includes("inferable")));
    assert.ok(r.json.comparisons["ariadne-vs-baseline"]);
    assert.ok(r.json.comparisons["combined-vs-matt"]);
    assert.ok(typeof r.json.digest === "string" && r.json.digest.length === 64);
  });
  it("keeps ad-hoc integration rows out of series groups and denominators", () => {
    const withAdhoc = [
      ...rows,
      { attemptId: "dev-old", condition: "baseline", caseId: "dev", agentOutcome: "adhoc-retained", adhoc: true, checkPass: true, final: "success", score: { reason: "all-mandatory-criteria-pass", components: { judgmentAvailable: true, judgmentValid: true } }, traceLink: "eval/attempts/dev-old" },
    ];
    const r = buildReport({ seriesId: "s", label: "dev-x", evalVersion: "v1", rows: withAdhoc, adhoc: 1, costs: null });
    assert.equal(r.json.denominators.planned, 3);
    assert.equal(r.json.denominators.adhoc, 1);
    assert.deepEqual(r.json.groups.baseline.attempts, ["s--dev-r1--baseline"]);
    assert.ok(r.markdown.includes("dev-old"));
  });
});
