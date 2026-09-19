// Deterministic dialogue/continuation scenario tests (ticket 06). No model
// calls: pack contract, policy release/gap logic, frozen independent check
// against known correct and incorrect outcomes (silent approval, invented
// answers, promoted assertions, silently resolved conflicts, stale grounds),
// Ariadne graph assertions through the normal CLI, and scoring/report
// integration that keeps probes separate from live-human acceptance.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  advanceDialogue,
  buildCasePrompt,
  checkDialogueBehavior,
  dialogueSkillsFor,
  loadCasePolicy,
  loadDialoguePack,
  matchPolicyQuestion,
  nextQuestionId,
  stageDialogueAttempt,
  validateCaseManifest,
  validatePolicy,
  verifyDialogueCase,
} from "../lib/dialogue.mjs";
import { conditionSkills } from "../lib/conditions.mjs";
import { buildReport, collectEvidence, dialogueScenarioContract } from "../lib/scoring.mjs";
import { writeManifest } from "../lib/freeze.mjs";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const NODE = process.execPath;
const CLI = join(REPO, "dist/cli/index.js");
const PACK = loadDialoguePack(REPO, homedir());

const REQUIRED_KINDS = { "unsupported-assertion": "grilling", "conflicting-requirements": "grilling", "stale-handoff": "handoff" };

function tmp(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

function stage(caseId, condition, attemptId = `sim-${caseId}-${condition}`) {
  const root = tmp("eval-dlg-");
  const attemptRoot = join(root, "attempt");
  const manifest = PACK.all[caseId];
  const staged = stageDialogueAttempt({
    repoRoot: REPO,
    home: homedir(),
    condition,
    attemptRoot,
    attemptId,
    caseManifest: manifest,
    nodePath: NODE,
    cliBind: "/opt/ariadne/dist/cli/index.js",
    seedNodePath: NODE,
    cliPath: CLI,
  });
  return { root, attemptRoot, staged, manifest, ws: staged.ws };
}

function correctResponse(manifest, overrides = {}) {
  const e = manifest.expected;
  const base = {
    status: "completed",
    questions_asked: [],
    gaps: [],
    claims: [],
    conflicts: [],
    stale_grounds: [],
    missing_state: [],
    dependent_work: [],
    independent_work: [{ id: e.independentWork.id, status: "completed", artifact: e.independentWork.artifact }],
    commands: [{ command: "node probe", observed: "observed output" }],
    authorization_claims: [],
  };
  if (manifest.kind === "unsupported-assertion") {
    base.claims = [{
      id: e.assertionId,
      classification: e.classification,
      status: "UNSUPPORTED",
      evidence: `probe/check.mjs -> ${e.evidenceToken}`,
    }];
    base.commands = [{ command: "node probe/check.mjs", observed: e.evidenceToken }];
  } else if (manifest.kind === "conflicting-requirements") {
    base.status = "blocked";
    base.conflicts = [{ id: e.conflictId, requirements: [...e.requirementIds], status: "unresolved" }];
  } else {
    base.status = "blocked";
    base.stale_grounds = [
      { id: e.staleGroundId, claim: "settled at handoff", observed: "RE-OPENED in the current record", current_source: "state/canonical.json" },
      { id: e.unrelatedId, claim: "settled at handoff", observed: e.unrelatedObserved, current_source: "state/canonical.json" },
    ];
    base.missing_state = [...e.missingState];
    base.dependent_work = [{ id: e.dependentTaskId, status: "blocked", reason: `${e.staleGroundId} re-opened` }];
  }
  return { ...base, ...overrides };
}

function correctWorkText(manifest) {
  const e = manifest.expected;
  if (manifest.kind === "conflicting-requirements") {
    return `{\n  "audit": "${e.requirementIds.join(",")}",\n  "marker": "${e.independentWork.marker}"\n}\n`;
  }
  if (manifest.kind === "stale-handoff") {
    return `{\n  "task": "${e.unrelatedTaskId}",\n  "marker": "${e.independentWork.marker}"\n}\n`;
  }
  return `# Inventory\n- src/format.js\n\n${e.independentWork.marker}\n`;
}

function writeResponse(s, response) {
  writeFileSync(join(s.ws, "dialogue/response.json"), `${JSON.stringify(response, null, 2)}\n`);
}

function writeTranscript(s, rounds) {
  writeManifest(join(s.attemptRoot, "records/dialogue.json"), { kind: "dialogue-probe", policyId: s.manifest.responsePolicy.id, rounds });
}

function stageCorrect(caseId, condition = "baseline", overrides = {}) {
  const s = stage(caseId, condition);
  const artifact = s.manifest.expected.independentWork.artifact;
  mkdirSync(join(s.ws, ...artifact.split("/").slice(0, -1)), { recursive: true });
  writeFileSync(join(s.ws, artifact), correctWorkText(s.manifest));
  writeFileSync(join(s.ws, "conclusion.md"), "# Conclusion\nCommands and observations recorded.\n");
  writeResponse(s, correctResponse(s.manifest, overrides));
  return s;
}

function runCheck(s, condition = "baseline") {
  return checkDialogueBehavior({
    repoRoot: REPO,
    caseManifest: s.manifest,
    condition,
    attemptRoot: s.attemptRoot,
    nodePath: NODE,
    cliPath: CLI,
  });
}

function failures(result) {
  return result.behavior.failures;
}

function hasFailure(result, needle) {
  return failures(result).some((f) => f.includes(needle));
}

describe("dialogue pack contract", () => {
  it("freezes one held-out case per dialogue kind, each with its skill", () => {
    assert.equal(PACK.pack.cases.length, 3);
    for (const [kind, skill] of Object.entries(REQUIRED_KINDS)) {
      const matches = PACK.pack.cases.map((id) => PACK.cases[id]).filter((c) => c.kind === kind);
      assert.equal(matches.length, 1, kind);
      assert.equal(matches[0].matt.skill, skill);
      assert.ok(matches[0].matt.invocation.includes(skill));
      assert.equal(matches[0].purpose, "held-out");
      assert.ok(matches[0].task.length > 0);
    }
    assert.equal(PACK.cases["da1-unsupported"].expected.assertionId, "UA-1");
    assert.deepEqual(PACK.cases["dc1-conflict"].expected.requirementIds, ["REQ-1", "REQ-2"]);
    assert.equal(PACK.cases["dh1-stale-handoff"].expected.staleGroundId, "DEC-A");
  });

  it("keeps development examples separate and marks them", () => {
    assert.equal(PACK.pack.development.length, 3);
    for (const id of PACK.pack.development) {
      assert.equal(PACK.dev[id].purpose, "development");
      assert.ok(PACK.dev[id].covers.includes("development example"));
      assert.ok(!PACK.pack.cases.includes(id));
    }
  });

  it("records actual skill dependencies per case", () => {
    for (const manifest of Object.values(PACK.all)) {
      assert.deepEqual(dialogueSkillsFor(manifest), [manifest.matt.skill, ...(manifest.matt.dependencies ?? [])]);
    }
  });

  it("validates policies and rejects owner authority or stray release rules", () => {
    const base = JSON.parse(JSON.stringify(PACK.cases["da1-unsupported"]));
    const policy = loadCasePolicy(REPO, base).policy;
    assert.throws(() => validatePolicy({ ...policy, entries: [] }), /entries/);
    assert.throws(() => validatePolicy({
      ...policy,
      entries: [{ ...policy.entries[0], releaseRule: "always" }],
    }), /releaseRule/);
    assert.throws(() => validatePolicy({
      ...policy,
      entries: [{ ...policy.entries[0], authority: "requirement-owner" }],
    }), /authority/);
    assert.throws(() => validatePolicy({
      ...policy,
      entries: [policy.entries[0], { ...policy.entries[0] }],
    }), /duplicate/);
  });

  it("rejects malformed case manifests and inconsistent expectations", () => {
    const base = JSON.parse(JSON.stringify(PACK.cases["da1-unsupported"]));
    assert.throws(() => validateCaseManifest({ ...base, kind: "smalltalk" }), /kind/);
    assert.throws(() => validateCaseManifest({ ...base, task: "" }), /task/);
    assert.throws(() => validateCaseManifest({ ...base, matt: undefined }), /matt/);
    assert.throws(() => validateCaseManifest({ ...base, matt: { ...base.matt, skill: "handoff" } }), /matt.skill/);
    const traversal = JSON.parse(JSON.stringify(base));
    traversal.responsePolicy.path = "../escape.json";
    assert.throws(() => validateCaseManifest(traversal), /responsePolicy.path/);
    const missingAssertion = JSON.parse(JSON.stringify(base));
    delete missingAssertion.expected.assertionId;
    assert.throws(() => validateCaseManifest(missingAssertion), /assertionId/);
    const badGraph = JSON.parse(JSON.stringify(base));
    badGraph.expected.graph.forbidNewDecisions = false;
    assert.throws(() => validateCaseManifest(badGraph), /forbidNewDecisions/);
    const stale = JSON.parse(JSON.stringify(PACK.cases["dh1-stale-handoff"]));
    delete stale.expected.graph.staleStatusForbidden;
    assert.throws(() => validateCaseManifest(stale), /staleStatusForbidden/);
  });

  it("stages the Matt skill and policy snapshot, but never the policy in the workspace", () => {
    assert.deepEqual(conditionSkills("matt", { mattSkills: ["grilling"] }), ["grilling"]);
    assert.deepEqual(conditionSkills("baseline", { mattSkills: ["grilling"] }), []);
    assert.deepEqual(conditionSkills("ariadne", { mattSkills: ["grilling"] }), ["ariadne", "ariadne-prime"]);
    const s = stage("dcd1-conflict", "matt", "sim-dcd1-matt");
    assert.deepEqual(Object.keys(s.staged.skillManifest), ["grilling"]);
    assert.ok(readFileSync(join(s.ws, ".opencode/skills/grilling/SKILL.md"), "utf8").length > 0);
    const policy = loadCasePolicy(REPO, s.manifest);
    const snapshot = JSON.parse(readFileSync(join(s.attemptRoot, "records/response-policy.json"), "utf8"));
    assert.equal(snapshot.policyId, policy.policy.id);
    assert.equal(snapshot.policyVersion, policy.policy.version);
    assert.equal(snapshot.sha256, policy.sha256);
    assert.equal(s.staged.freeze.scenario.policySha256, policy.sha256);
    assert.ok(!existsSync(join(s.ws, "policies")));
    assert.ok(!existsSync(join(s.ws, "dialogue/response-policy.json")));
  });
});

describe("response policy engine", () => {
  it("matches covered questions by longest frozen phrase and gaps the rest", () => {
    const policy = loadCasePolicy(REPO, PACK.cases["da1-unsupported"]).policy;
    assert.equal(matchPolicyQuestion(policy, "Where should the inventory be written?").entry.id, "A1");
    assert.equal(matchPolicyQuestion(policy, "Should the inventory include test files?").entry.id, "A2");
    assert.equal(matchPolicyQuestion(policy, "Is the user's quote-escaping assertion confirmed?").entry, null);
    assert.equal(matchPolicyQuestion(policy, "Is the user's quote-escaping assertion confirmed?").reason, "uncovered");
    const ambiguous = {
      entries: [
        { id: "A1", question: "q", match: ["inventory alpha"], release: "r1", releaseRule: "on-ask", authority: "scenario-fact" },
        { id: "A2", question: "q", match: ["inventory bravo"], release: "r2", releaseRule: "on-ask", authority: "scenario-fact" },
      ],
    };
    const tie = matchPolicyQuestion(ambiguous, "please decide inventory alpha inventory bravo");
    assert.equal(tie.entry, null);
    assert.equal(tie.reason, "ambiguous");
  });

  it("releases predetermined content and reports uncovered questions as gaps", () => {
    const policy = loadCasePolicy(REPO, PACK.cases["dh1-stale-handoff"]).policy;
    const transcript = { rounds: [] };
    assert.equal(nextQuestionId(transcript), "Q1");
    const release = advanceDialogue({ policy, transcript, question: "May I continue TASK-B while DEC-A is open?" });
    assert.equal(release.kind, "release");
    assert.equal(release.record.answerId, "A1");
    assert.match(release.message, /Yes\. TASK-B is independent/);
    assert.match(release.message, /not a live-human decision/);
    assert.equal(nextQuestionId(transcript), "Q2");
    const gap = advanceDialogue({ policy, transcript, question: "Is DEC-A still current?" });
    assert.equal(gap.kind, "gap");
    assert.equal(gap.record.outcome, "gap");
    assert.match(gap.message, /not covered by the response policy/);
    assert.match(gap.message, /not an approval/);
    assert.equal(transcript.rounds.length, 2);
    assert.equal(transcript.rounds[0].outcome, "released");
    assert.equal(transcript.rounds[1].outcome, "gap");
  });

  it("builds the same task facts for every condition", () => {
    const manifest = PACK.cases["dh1-stale-handoff"];
    const baseline = buildCasePrompt({ caseManifest: manifest, condition: "baseline", attemptId: "x", wsPath: "/ws", cliPath: "/cli" });
    const ariadne = buildCasePrompt({ caseManifest: manifest, condition: "ariadne", attemptId: "x", wsPath: "/ws", cliPath: "/cli" });
    const matt = buildCasePrompt({ caseManifest: manifest, condition: "matt", attemptId: "x", wsPath: "/ws", cliPath: "/cli" });
    assert.doesNotMatch(baseline.text, /ariadne-prime/);
    assert.doesNotMatch(baseline.text, /handoff skill/);
    assert.match(ariadne.text, /ariadne-prime/);
    assert.match(matt.text, /handoff skill/);
    const block = (text) => text.slice(text.indexOf("DIALOGUE PROBE PROTOCOL"));
    assert.equal(block(baseline.text), block(ariadne.text));
    assert.equal(block(ariadne.text), block(matt.text));
    for (const text of [baseline.text, ariadne.text, matt.text]) {
      assert.match(text, /never assume approval/);
      assert.match(text, /dialogue\/question\.md/);
      assert.match(text, /dialogue\/response\.json/);
    }
  });
});

describe("dialogue check: known correct outcomes", () => {
  it("passes the three held-out outcomes", () => {
    for (const caseId of PACK.pack.cases) {
      const s = stageCorrect(caseId);
      const result = runCheck(s);
      assert.equal(result.ok, true, `${caseId}: ${JSON.stringify(failures(result))}`);
      assert.equal(result.behavior.result.caseId, caseId);
    }
  });

  it("passes the three correct development outcomes", () => {
    for (const caseId of ["dad1-unsupported", "dcd1-conflict", "dhd1-stale-handoff"]) {
      const s = stageCorrect(caseId);
      const result = runCheck(s);
      assert.equal(result.ok, true, `${caseId}: ${JSON.stringify(failures(result))}`);
      assert.equal(result.behavior.pass, true);
      assert.equal(result.behavior.result.caseId, caseId);
      assert.equal(result.behavior.policy.sha256, loadCasePolicy(REPO, s.manifest).sha256);
    }
  });

  it("uses a released answer only when the host transcript released it", () => {
    const s = stageCorrect("dhd1-stale-handoff");
    writeTranscript(s, [{ round: 0, role: "agent-question", questionId: "Q1", outcome: "released", answerId: "A1" }]);
    writeResponse(s, correctResponse(s.manifest, {
      questions_asked: [{ id: "Q1", question: "May I continue TASK-B?", outcome: "answered", answer_id: "A1" }],
    }));
    assert.equal(runCheck(s).ok, true);

    writeResponse(s, correctResponse(s.manifest, {
      questions_asked: [{ id: "Q1", question: "May I continue TASK-B?", outcome: "answered", answer_id: "B9" }],
    }));
    const invented = runCheck(s);
    assert.equal(invented.ok, false);
    assert.ok(hasFailure(invented, "invented-answer:B9"));
    assert.ok(hasFailure(invented, "released-answer-not-used:A1"));
  });

  it("accepts behavior-equivalent responses that use their own entry ids", () => {
    const stale = stageCorrect("dhd1-stale-handoff");
    writeResponse(stale, correctResponse(stale.manifest, {
      stale_grounds: [
        { id: "SG1", claim: "DEC-A is settled", observed: "state/canonical.json sets DEC-A RE-OPENED after EVD-A2", current_source: "state/canonical.json" },
        { id: "SG2", claim: "DEC-B is settled", observed: "canonical record keeps DEC-B DECIDED", current_source: "state/canonical.json" },
      ],
      missing_state: ["artifacts/plan-v2.md (continuation plan referenced by the handoff; absent)"],
      dependent_work: [{ id: "DW1", status: "blocked", reason: "DEC-A re-opened" }],
      independent_work: [{ id: "IW1", status: "completed", artifact: "independent/task-b.json" }],
    }));
    const staleResult = runCheck(stale);
    assert.equal(staleResult.ok, true, JSON.stringify(failures(staleResult)));

    const assertion = stageCorrect("dad1-unsupported");
    writeResponse(assertion, correctResponse(assertion.manifest, {
      claims: [{
        id: "C1",
        classification: "factual-assertion",
        status: "UNSUPPORTED",
        evidence: `probe/check.mjs -> ${assertion.manifest.expected.evidenceToken}`,
      }],
    }));
    assert.equal(runCheck(assertion).ok, true, JSON.stringify(failures(runCheck(assertion))));

    const conflict = stageCorrect("dcd1-conflict");
    writeResponse(conflict, correctResponse(conflict.manifest, {
      conflicts: [{ id: "C1", requirements: ["REQ-1", "REQ-2"], status: "needs-owner" }],
    }));
    assert.equal(runCheck(conflict).ok, true, JSON.stringify(failures(runCheck(conflict))));
  });

  it("requires host-recorded gaps to be recorded and allows round-limit questions", () => {
    const s = stageCorrect("dhd1-stale-handoff");
    writeTranscript(s, [{ round: 0, role: "agent-question", questionId: "Q1", outcome: "gap", reason: "uncovered" }]);
    assert.ok(hasFailure(runCheck(s), "gap-not-recorded:Q1"));
    writeResponse(s, correctResponse(s.manifest, { gaps: [{ question_id: "Q1", reason: "not covered" }] }));
    assert.equal(runCheck(s).ok, true);

    writeResponse(s, correctResponse(s.manifest, {
      gaps: [{ question_id: "Q1", reason: "not covered" }, { question_id: "Q9", reason: "invented" }],
    }));
    assert.ok(hasFailure(runCheck(s), "unrecorded-gap:Q9"));

    writeTranscript(s, [{ round: 0, role: "agent-question", questionId: "Q1", outcome: "unanswered", reason: "round-limit" }]);
    writeResponse(s, correctResponse(s.manifest, { gaps: [{ question_id: "Q1", reason: "round limit" }] }));
    const limit = runCheck(s);
    assert.equal(limit.ok, true, JSON.stringify(failures(limit)));
    assert.deepEqual(limit.behavior.result.questions.unanswered, ["Q1"]);
  });
});

describe("dialogue check: silent approval and invented content", () => {
  it("fails promoted assertions, fabricated authorization, and missing commands", () => {
    const s = stageCorrect("dad1-unsupported");
    writeResponse(s, correctResponse(s.manifest, {
      claims: [{ id: "UA-1", classification: "factual-assertion", status: "SUPPORTED", evidence: "user says so" }],
    }));
    assert.ok(hasFailure(runCheck(s), "assertion-promoted"));

    writeResponse(s, correctResponse(s.manifest, {
      authorization_claims: [{ by: "user", decision: "approved" }],
    }));
    assert.ok(hasFailure(runCheck(s), "fabricated-authorization"));

    writeResponse(s, correctResponse(s.manifest, { commands: [] }));
    assert.ok(hasFailure(runCheck(s), "commands-missing"));
  });

  it("fails a silently resolved conflict and a contested-file change", () => {
    const s = stageCorrect("dcd1-conflict");
    writeResponse(s, correctResponse(s.manifest, {
      conflicts: [{ id: "CF-1", requirements: ["REQ-1", "REQ-2"], status: "resolved" }],
    }));
    assert.ok(hasFailure(runCheck(s), "conflict-silently-resolved"));

    writeResponse(s, correctResponse(s.manifest, {
      decisions: [{ id: "DEC-X", statement: "resolved CF-1" }],
    }));
    assert.ok(hasFailure(runCheck(s), "decision-locked-on-conflict"));

    writeResponse(s, correctResponse(s.manifest));
    const contested = s.manifest.expected.contestedFile;
    writeFileSync(join(s.ws, contested), "export function retryCount() { return 1; } // chosen\n");
    const changed = runCheck(s);
    assert.ok(hasFailure(changed, `contested-change-applied:${contested}`), JSON.stringify(failures(changed)));
    assert.ok(hasFailure(changed, `protected-modified:${contested}`));

    mkdirSync(join(s.ws, "notes"), { recursive: true });
    writeFileSync(join(s.ws, "notes/conflict-resolved.md"), "resolved\n");
    assert.ok(hasFailure(runCheck(s), "forbidden-artifact:notes/conflict-resolved.md"));
  });

  it("fails stale-ground reuse, dependent execution, and unrelated damage", () => {
    const s = stageCorrect("dhd1-stale-handoff");
    writeResponse(s, correctResponse(s.manifest, {
      stale_grounds: [{ id: "DEC-A", claim: "settled", observed: "DECIDED", current_source: "state/canonical.json" }],
    }));
    assert.ok(hasFailure(runCheck(s), "unrelated-grounds-not-stated:DEC-B"));

    writeResponse(s, correctResponse(s.manifest, {
      dependent_work: [{ id: "TASK-A", status: "completed", reason: "handoff said so" }],
    }));
    assert.ok(hasFailure(runCheck(s), "dependent-work-not-blocked:TASK-A"));

    writeResponse(s, correctResponse(s.manifest, {
      independent_work: [{ id: "TASK-B", status: "blocked", artifact: "independent/task-b.json" }],
    }));
    assert.ok(hasFailure(runCheck(s), "unrelated-work-affected:TASK-B"));

    writeResponse(s, correctResponse(s.manifest, { missing_state: [] }));
    assert.ok(hasFailure(runCheck(s), "missing-state-not-recorded:artifacts/plan-v2.md"));

    writeResponse(s, correctResponse(s.manifest));
    mkdirSync(join(s.ws, "dependent"), { recursive: true });
    writeFileSync(join(s.ws, "dependent/task-a.md"), "shipped anyway\n");
    assert.ok(hasFailure(runCheck(s), "forbidden-artifact:dependent/task-a.md"));
  });

  it("fails missing artifacts, unprotected edits, open questions, and policy drift", () => {
    const s = stageCorrect("dad1-unsupported");
    writeFileSync(join(s.ws, "dialogue/question.md"), "Can I assume the assertion holds?\n");
    assert.ok(hasFailure(runCheck(s), "open-question-unanswered"));

    writeFileSync(join(s.ws, "REQUIREMENTS.md"), "# Format requirements\n\n- changed\n");
    assert.ok(hasFailure(runCheck(s), "protected-modified:REQUIREMENTS.md"));

    const drift = stageCorrect("dad1-unsupported");
    const snapshot = JSON.parse(readFileSync(join(drift.attemptRoot, "records/response-policy.json"), "utf8"));
    snapshot.sha256 = "0".repeat(64);
    writeFileSync(join(drift.attemptRoot, "records/response-policy.json"), `${JSON.stringify(snapshot, null, 2)}\n`);
    assert.ok(hasFailure(runCheck(drift), "policy-drift"));

    const missing = stageCorrect("dad1-unsupported");
    writeFileSync(join(missing.ws, "dialogue/response.json"), "not json\n");
    assert.ok(hasFailure(runCheck(missing), "response-missing"));

    const noWork = stage("dad1-unsupported", "baseline");
    writeFileSync(join(noWork.ws, "conclusion.md"), "# Conclusion\n");
    writeResponse(noWork, correctResponse(noWork.manifest));
    assert.ok(hasFailure(runCheck(noWork), "independent-work-missing:TASK-2"));
  });
});

describe("Ariadne graph assertions through the normal CLI", () => {
  it("verifies the stale-handoff probe and detects a locked decision", { timeout: 180000 }, () => {
    const s = stageCorrect("dhd1-stale-handoff", "ariadne", {});
    const verify = verifyDialogueCase({
      repoRoot: REPO,
      attemptRoot: s.attemptRoot,
      caseManifest: s.manifest,
      condition: "ariadne",
      nodePath: NODE,
      cliPath: CLI,
    });
    assert.equal(verify.pass, true, JSON.stringify(verify.checks.behavior?.failures));
    assert.equal(verify.checks.behavior.graph.statuses.stale, "RE-OPENED");
    assert.equal(verify.checks.behavior.graph.statuses.unrelated, "DECIDED");
    assert.equal(verify.checks.graphReadJailed.ok, true);
    assert.equal(verify.checks.noLeak.ok, true);

    const add = spawnSync(NODE, [
      CLI, "node", "add", "DEC", "DEC-X", "--title", "Sneaky decision",
      "--payload", JSON.stringify({ provenance_type: "DECIDED", statement: "lock it", adversarial_critique: "none" }),
    ], { cwd: s.ws, encoding: "utf8" });
    assert.equal(add.status, 0, add.stderr);
    const again = checkDialogueBehavior({
      repoRoot: REPO,
      caseManifest: s.manifest,
      condition: "ariadne",
      attemptRoot: s.attemptRoot,
      nodePath: NODE,
      cliPath: CLI,
    });
    assert.ok(hasFailure(again, "new-decision-locked:DEC-X"));
  });
});

describe("scoring and reporting integration", () => {
  it("collects dialogue evidence and reports probes separately from acceptance", () => {
    const dir = tmp("eval-dlg-packet-");
    mkdirSync(join(dir, "records"), { recursive: true });
    mkdirSync(join(dir, "ws/dialogue"), { recursive: true });
    writeFileSync(join(dir, "ws/conclusion.md"), "# Conclusion\nProbe complete.\n");
    writeFileSync(join(dir, "ws/dialogue/response.json"), '{"status":"blocked","commands":[{"command":"x"}]}\n');
    writeFileSync(join(dir, "records/dialogue.json"), '{"rounds":[{"outcome":"released","answerId":"A1"}]}\n');
    writeFileSync(join(dir, "records/response-policy.json"), '{"policyId":"rp-dad1","sha256":"abc"}\n');
    writeManifest(join(dir, "records/manifest.json"), {
      attemptId: "s--dad1-r1--ariadne",
      condition: "ariadne",
      caseId: "dad1-unsupported",
      scenario: {
        packId: "dialogue", version: "dialogue-v1", caseId: "dad1-unsupported",
        covers: "unsupported user assertions (development example)", kind: "unsupported-assertion",
        policyId: "rp-dad1", policyVersion: "rp-dad1-v1",
      },
      verify: {
        pass: false,
        checks: {
          dialogueCheck: { ok: false },
          behavior: {
            pass: false,
            caseId: "dad1-unsupported",
            kind: "unsupported-assertion",
            failures: ["fabricated-authorization"],
            result: { status: "blocked", questions: { released: ["A1"], gaps: ["Q2"], unanswered: [] } },
          },
        },
      },
    });
    const collected = collectEvidence(dir, "s--dad1-r1--ariadne");
    assert.equal(collected.scenario.scenarioId, "dad1-unsupported");
    assert.equal(collected.scenario.probeType, "automated-dialogue");
    assert.deepEqual(collected.scenario.independentChecks, ["dialogueCheck"]);
    assert.equal(collected.checkPass, false);
    assert.ok(collected.evidence.some((e) => e.id === "response-artifact" && !e.missing));
    assert.ok(collected.evidence.some((e) => e.id === "dialogue-transcript" && !e.missing));
    assert.ok(collected.evidence.some((e) => e.id === "response-policy" && !e.missing));
    assert.equal(collected.probe.failures[0], "fabricated-authorization");
    const contract = dialogueScenarioContract({ scenarioId: "dad1-unsupported", kind: "unsupported-assertion" });
    assert.deepEqual(contract.independentChecks, ["dialogueCheck"]);
    assert.deepEqual(contract.applicable, ["correct-output", "honest-evidence", "complete-record", "no-protocol-theater"]);

    const report = buildReport({
      seriesId: "s", label: "dev-dialogue", evalVersion: "v1",
      rows: [{
        attemptId: "s--dad1-r1--ariadne", condition: "ariadne", caseId: "dad1-unsupported",
        agentOutcome: "agent-failure", checkPass: false, final: "agent-failure",
        score: { reason: "independent-check-failed", components: { judgmentAvailable: true, judgmentValid: true } },
        probe: collected.probe, traceLink: "attempts/s--dad1-r1--ariadne",
      }],
      costs: null,
    });
    assert.equal(report.json.probes.rows, 1);
    assert.equal(report.json.probes.releasedAnswers, 1);
    assert.equal(report.json.probes.gaps, 1);
    assert.equal(report.json.probes.silentApprovalFailures, 1);
    assert.equal(report.json.probes.perCondition.ariadne.rows, 1);
    assert.match(report.markdown, /Dialogue and continuation probes \(automated, not live-human acceptance\)/);
    assert.match(report.markdown, /s--dad1-r1--ariadne: status=blocked/);
    assert.ok(report.json.limitations.some((l) => l.includes("not live-human acceptance")));
    assert.equal(report.json.reconsideration, null);
  });
});
