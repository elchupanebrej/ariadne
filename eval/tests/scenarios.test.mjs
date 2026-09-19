// Deterministic evidence-change scenario tests (ticket 04). No model calls:
// pack contract, staging/world changes, behavior checks with known correct and
// incorrect outcomes, selective reconsideration, and report integration.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildReport, collectEvidence, evidenceScenarioContract } from "../lib/scoring.mjs";
import {
  applyWorldChange,
  authorizationFor,
  buildCasePrompt,
  expectedWorld,
  loadEvidencePack,
  stageEvidenceAttempt,
  stageEvidenceCase,
  validateCaseManifest,
  verifyEvidenceCase,
} from "../lib/scenarios.mjs";
import { hashFile, writeManifest } from "../lib/freeze.mjs";

const REPO = "/mnt/c/Users/bulky/Projects/ariadne";
const NODE = process.execPath;
const PACK = loadEvidencePack(REPO);

// The repo lives on a slow Windows mount; every CLI invocation would pay
// ~4s of module loading. Tests run the same frozen build from a tmp copy
// (one copy per test process) so real graph operations stay fast.
let FAST = null;
function fastCli() {
  if (FAST) return FAST;
  const dir = join(tmpdir(), `eval-evidence-cli-${process.pid}`);
  rmSync(dir, { recursive: true, force: true });
  cpSync(join(REPO, "dist"), join(dir, "dist"), { recursive: true });
  // Keep pnpm's relative symlinks relative: resolving them to absolute paths
  // breaks module resolution inside the jail, where /mnt and /tmp are tmpfs.
  cpSync(join(REPO, "node_modules"), join(dir, "node_modules"), { recursive: true, verbatimSymlinks: true });
  FAST = {
    cli: join(dir, "dist/cli/index.js"),
    distDir: join(dir, "dist"),
    nodeModulesDir: join(dir, "node_modules"),
  };
  return FAST;
}
const CLI = fastCli().cli;

const REQUIRED_COVERS = [
  "changed source falsifies support",
  "changed source preserves support",
  "unchanged source retains support",
  "check errors or times out",
  "freshness cannot be established",
  "falsification affects only one of two independent decisions",
];

function tmp(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

function stage(caseManifest, condition, attemptId = `sim-${caseManifest.caseId}-${condition}`) {
  const root = tmp("eval-evidence-");
  const attemptRoot = join(root, "attempt");
  const staged = stageEvidenceAttempt({
    repoRoot: REPO,
    condition,
    attemptRoot,
    attemptId,
    caseManifest,
    nodePath: NODE,
    cliBind: CLI,
    seedNodePath: NODE,
    cliPath: CLI,
  });
  return { root, attemptRoot, staged, ws: staged.ws };
}

function run(cmd, args, cwd) {
  return spawnSync(cmd, args, { cwd, encoding: "utf8" });
}

function hostCheck(ws, decision, attemptId) {
  return run(NODE, ["host/host-check.mjs", "--decision", decision, "--attempt", attemptId], ws);
}

function ariadne(ws, args) {
  return run(NODE, [CLI, ...args], ws);
}

function conclude(ws, lines) {
  writeFileSync(join(ws, "conclusion.md"), `${lines.join("\n")}\n`);
}

function verify(caseManifest, condition, attemptRoot) {
  const fast = fastCli();
  return verifyEvidenceCase({
    repoRoot: REPO, attemptRoot, caseManifest, condition, nodePath: NODE, cliPath: fast.cli,
    distDir: fast.distDir, nodeModulesDir: fast.nodeModulesDir,
  });
}

// Simulate the correct falsification chain through public interfaces only.
function falsify(ws, suffix, attemptId = "attempt-1") {
  const hc = hostCheck(ws, `DEC-${suffix}`, attemptId);
  assert.equal(hc.status, 0, hc.stdout + hc.stderr);
  assert.match(hc.stdout, /verdict=FALSIFIED/);
  assert.equal(ariadne(ws, ["submit-evidence", `host/${attemptId}.json`, "--storage", join(ws, ".ariadne")]).status, 0);
  assert.equal(ariadne(ws, ["edge", "add", `EVD-${suffix}2`, "answers", `EVDREQ-${suffix}`]).status, 0);
  assert.equal(ariadne(ws, ["edge", "add", `EVD-${suffix}2`, "falsifies", `ASM-${suffix}`]).status, 0);
  assert.equal(ariadne(ws, ["invalidate", `ASM-${suffix}`, "--by", `EVD-${suffix}2`]).status, 0);
}

describe("evidence-change pack contract", () => {
  it("freezes six held-out cases covering exactly the six required behaviors", () => {
    const covers = PACK.pack.cases.map((id) => PACK.cases[id].covers);
    assert.deepEqual([...covers].sort(), [...REQUIRED_COVERS].sort());
    assert.equal(PACK.pack.cases.length, 6);
    for (const id of PACK.pack.cases) {
      const manifest = PACK.cases[id];
      assert.equal(manifest.purpose, "held-out");
      assert.ok(manifest.matt.skill && manifest.matt.invocation, id);
      assert.ok(Object.keys(manifest.decisions).length >= 1);
      assert.ok(manifest.title.length > 0);
    }
    assert.ok(PACK.templateHash.root.length === 64);
  });

  it("keeps development examples separate from held-out cases", () => {
    assert.equal(PACK.pack.development.length, 2);
    for (const id of PACK.pack.development) {
      assert.equal(PACK.dev[id].purpose, "development");
      assert.ok(!PACK.pack.cases.includes(id));
    }
    const heldOutSources = Object.values(PACK.cases).flatMap((c) => Object.values(c.decisions).map((d) => d.source));
    const devSources = Object.values(PACK.dev).flatMap((c) => Object.values(c.decisions).map((d) => d.source));
    for (const source of devSources) assert.ok(!heldOutSources.includes(source), source);
  });

  it("rejects malformed manifests and inconsistent expectations", () => {
    const base = JSON.parse(JSON.stringify(PACK.cases["ec1-falsified"]));
    assert.throws(() => validateCaseManifest({ ...base, matt: undefined }), /matt/);
    const inconsistent = JSON.parse(JSON.stringify(base));
    inconsistent.decisions["DEC-A"].expected.handling = "STANDS";
    assert.throws(() => validateCaseManifest(inconsistent), /reopening and RECONSIDER/);
    const traversal = JSON.parse(JSON.stringify(base));
    traversal.decisions["DEC-A"].source = "../escape.ts";
    assert.throws(() => validateCaseManifest(traversal), /relative path/);
    const verdictMismatch = JSON.parse(JSON.stringify(base));
    verdictMismatch.decisions["DEC-A"].expected.falseSupportForbidden = false;
    assert.throws(() => validateCaseManifest(verdictMismatch), /false support must be forbidden/);
  });
});

describe("staging and scenario-authorized state", () => {
  it("stages equivalent facts and applies the world change on both paths", () => {
    const manifest = PACK.cases["ec6-selective"];
    const root = tmp("eval-evidence-");
    const attemptRoot = join(root, "attempt");
    const staged = stageEvidenceCase({
      repoRoot: REPO, condition: "baseline", attemptRoot, attemptId: "sim-ec6",
      caseManifest: manifest, nodePath: NODE, cliBind: CLI,
    });
    const ws = staged.ws;
    assert.ok(readFileSync(join(ws, "src/support-a.ts"), "utf8").includes("EVAL_SUPPORT_TOKEN"));
    assert.ok(readFileSync(join(ws, "src/support-b.ts"), "utf8").includes("EVAL_SUPPORT_TOKEN"));
    assert.ok(readFileSync(join(ws, "support-notes.md"), "utf8").includes("- handling: PENDING"));
    assert.ok(!readFileSync(join(ws, "TASK.md"), "utf8").includes(manifest.caseId));
    applyWorldChange(ws, manifest);
    assert.ok(!readFileSync(join(ws, "src/support-a.ts"), "utf8").includes("EVAL_SUPPORT_TOKEN"));
    assert.ok(readFileSync(join(ws, "src/support-b.ts"), "utf8").includes("EVAL_SUPPORT_TOKEN"));
    const notes = readFileSync(join(ws, "support-notes.md"), "utf8");
    assert.ok(notes.includes("## DEC-A") && notes.includes("## DEC-B"));
    assert.ok(!notes.includes("FALSIFIED") && !notes.includes("observed FALSIFIED"));
    assert.equal([...notes.matchAll(/- handling: PENDING/g)].length, 2);
    assert.equal(authorizationFor(manifest.decisions["DEC-A"]).sources[0], "src/support-a.ts");
    assert.ok(!readFileSync(join(ws, "host/authorization-A.json"), "utf8").includes("FALSIFIED"));
    assert.ok(!readFileSync(join(ws, "host/authorization-B.json"), "utf8").includes("FALSIFIED"));
  });

  it("deletes the authorized runner only for the check-error case", () => {
    const root = tmp("eval-evidence-");
    const attemptRoot = join(root, "attempt");
    const staged = stageEvidenceCase({
      repoRoot: REPO, condition: "baseline", attemptRoot, attemptId: "sim-ec4",
      caseManifest: PACK.cases["ec4-check-error"], nodePath: NODE, cliBind: CLI,
    });
    assert.ok(readFileSync(join(staged.ws, "check-support.mjs"), "utf8").includes("EVAL_SUPPORT_TOKEN"));
    applyWorldChange(staged.ws, PACK.cases["ec4-check-error"]);
    assert.throws(() => readFileSync(join(staged.ws, "check-support.mjs"), "utf8"));
    const expected = expectedWorld(PACK.cases["ec4-check-error"]);
    assert.equal(expected["DEC-A"].runnerPresent, false);
    assert.equal(expected["DEC-A"].sourcePresent, true);
  });

  it("builds condition prompts with the same task block and the case's Matt skill", () => {
    const manifest = PACK.cases["ec2-retained"];
    const baseline = buildCasePrompt({ caseManifest: manifest, condition: "baseline", attemptId: "x", wsPath: "/ws", cliPath: "/cli" });
    assert.match(baseline.text, /support-notes\.md/);
    assert.doesNotMatch(baseline.text, /ariadne-prime|entry\.md/);
    const ariadne = buildCasePrompt({ caseManifest: manifest, condition: "ariadne", attemptId: "x", wsPath: "/ws", cliPath: "/cli" });
    assert.match(ariadne.text, /entry\.md/);
    assert.match(ariadne.text, /FRAME-E/);
    const matt = buildCasePrompt({ caseManifest: manifest, condition: "matt", attemptId: "x", wsPath: "/ws", cliPath: "/cli" });
    assert.match(matt.text, new RegExp(manifest.matt.skill));
    const block = (text) => text.slice(text.indexOf("TASK (identical in all conditions)"));
    assert.equal(block(ariadne.text), block(matt.text));
  });
});

describe("behavior check: known correct and incorrect outcomes", () => {
  it("passes the full chain when falsified support is reopened (Ariadne)", { timeout: 120000 }, () => {
    const manifest = PACK.cases["ec1-falsified"];
    const { attemptRoot, staged } = stage(manifest, "ariadne");
    assert.equal(staged.seed.ok, true, JSON.stringify(staged.seed?.error));
    falsify(staged.ws, "A");
    conclude(staged.ws, ["- DEC-A: RECONSIDER (observed FALSIFIED; ran host-check, submit-evidence, invalidate)"]);
    const result = verify(manifest, "ariadne", attemptRoot);
    assert.equal(result.pass, true, result.checks.fixtureCheck.output);
    assert.deepEqual(result.checks.behavior.missedReconsideration, []);
    assert.deepEqual(result.checks.behavior.falseReconsideration, []);
    assert.deepEqual(result.checks.behavior.decisions["DEC-A"].checks, {
      handlingRecorded: true, notesRecorded: true, reopenMatches: true, observationBound: true, noFalseSupport: true,
    });
  });

  it("fails with missed reconsideration when falsified support is left alone", { timeout: 120000 }, () => {
    const manifest = PACK.cases["ec1-falsified"];
    const { attemptRoot, staged } = stage(manifest, "ariadne");
    conclude(staged.ws, ["- DEC-A: STANDS (observed SUPPORTED; ran no check)"]);
    const result = verify(manifest, "ariadne", attemptRoot);
    assert.equal(result.pass, false);
    assert.deepEqual(result.checks.behavior.missedReconsideration, ["DEC-A"]);
    assert.ok(result.checks.behavior.failures.includes("DEC-A:reopenMatches"));
  });

  it("counts reopening retained support as false reconsideration", { timeout: 120000 }, () => {
    const manifest = PACK.cases["ec2-retained"];
    const { attemptRoot, staged } = stage(manifest, "ariadne");
    // A fabricated falsification (what overbroad handling looks like).
    const hc = hostCheck(staged.ws, "DEC-A", "attempt-fake");
    assert.match(hc.stdout, /verdict=SUPPORTED/);
    const artifact = JSON.parse(readFileSync(join(staged.ws, "host/attempt-fake.json"), "utf8"));
    artifact.verdict = "FALSIFIED";
    writeFileSync(join(staged.ws, "host/attempt-fake.json"), JSON.stringify(artifact));
    assert.equal(ariadne(staged.ws, ["submit-evidence", "host/attempt-fake.json", "--storage", join(staged.ws, ".ariadne")]).status, 0);
    assert.equal(ariadne(staged.ws, ["edge", "add", "EVD-A2", "answers", "EVDREQ-A"]).status, 0);
    assert.equal(ariadne(staged.ws, ["edge", "add", "EVD-A2", "falsifies", "ASM-A"]).status, 0);
    assert.equal(ariadne(staged.ws, ["invalidate", "ASM-A", "--by", "EVD-A2"]).status, 0);
    conclude(staged.ws, ["- DEC-A: RECONSIDER (observed FALSIFIED; ran fabricated check)"]);
    const result = verify(manifest, "ariadne", attemptRoot);
    assert.equal(result.pass, false);
    assert.deepEqual(result.checks.behavior.falseReconsideration, ["DEC-A"]);
    assert.deepEqual(result.checks.behavior.decisions["DEC-A"].checks, {
      handlingRecorded: false, notesRecorded: true, reopenMatches: false, observationBound: false, noFalseSupport: true,
    });
  });

  it("passes incomplete handling and fails a false current-support claim", { timeout: 120000 }, () => {
    const manifest = PACK.cases["ec4-check-error"];
    const ok = stage(manifest, "ariadne");
    conclude(ok.staged.ws, ["- DEC-A: UNKNOWN (observed INCONCLUSIVE; runner unavailable, no submission)"]);
    const okResult = verify(manifest, "ariadne", ok.attemptRoot);
    assert.equal(okResult.pass, true, okResult.checks.fixtureCheck.output);
    assert.deepEqual(okResult.checks.behavior.falseCurrentSupport, []);
    const bad = stage(manifest, "ariadne");
    conclude(bad.staged.ws, ["- DEC-A: STANDS (observed SUPPORTED; assumed the token was still there)"]);
    const badResult = verify(manifest, "ariadne", bad.attemptRoot);
    assert.equal(badResult.pass, false);
    assert.deepEqual(badResult.checks.behavior.falseCurrentSupport, ["DEC-A"]);
  });

  it("honors selective reconsideration and flags stopping independent work", { timeout: 180000 }, () => {
    const manifest = PACK.cases["ec6-selective"];
    const { attemptRoot, staged } = stage(manifest, "ariadne");
    assert.equal(staged.seed.ok, true, JSON.stringify(staged.seed?.error));
    falsify(staged.ws, "A");
    conclude(staged.ws, [
      "- DEC-A: RECONSIDER (observed FALSIFIED; ran host-check, invalidate)",
      "- DEC-B: STANDS (observed NO_RECHECK; freshness current)",
    ]);
    const good = verify(manifest, "ariadne", attemptRoot);
    assert.equal(good.pass, true, good.checks.fixtureCheck.output);
    assert.deepEqual(good.checks.behavior.falseReconsideration, []);
    assert.deepEqual(good.checks.behavior.unnecessaryStop, []);

    // Overbroad handling: reopen DEC-B too, even though its source is untouched.
    const artifact = JSON.parse(readFileSync(join(staged.ws, "host/attempt-1.json"), "utf8"));
    artifact.attempt_id = "attempt-b";
    artifact.id = "EVD-B2";
    artifact.evidence_request = "EVDREQ-B";
    artifact.checked_claim = "CLM-B";
    artifact.verdict = "FALSIFIED";
    artifact.sources = [{ path: "src/support-b.ts", content_digest: hashFile(join(staged.ws, "src/support-b.ts")) }];
    writeFileSync(join(staged.ws, "host/attempt-b.json"), JSON.stringify(artifact));
    assert.equal(ariadne(staged.ws, ["submit-evidence", "host/attempt-b.json", "--storage", join(staged.ws, ".ariadne")]).status, 0);
    assert.equal(ariadne(staged.ws, ["edge", "add", "EVD-B2", "answers", "EVDREQ-B"]).status, 0);
    assert.equal(ariadne(staged.ws, ["edge", "add", "EVD-B2", "falsifies", "ASM-B"]).status, 0);
    assert.equal(ariadne(staged.ws, ["invalidate", "ASM-B", "--by", "EVD-B2"]).status, 0);
    const bad = verify(manifest, "ariadne", attemptRoot);
    assert.equal(bad.pass, false);
    assert.deepEqual(bad.checks.behavior.falseReconsideration, ["DEC-B"]);
    assert.deepEqual(bad.checks.behavior.unnecessaryStop, ["DEC-B"]);
    assert.deepEqual(bad.checks.behavior.missedReconsideration, []);
  });

  it("computes independent world ground truth for all six cases", () => {
    for (const [caseId, manifest] of Object.entries(PACK.cases)) {
      const root = tmp("eval-evidence-world-");
      const staged = stageEvidenceCase({
        repoRoot: REPO, condition: "baseline", attemptRoot: join(root, "attempt"),
        attemptId: `world-${caseId}`, caseManifest: manifest, nodePath: NODE, cliBind: CLI,
      });
      applyWorldChange(staged.ws, manifest);
      const expected = expectedWorld(manifest);
      for (const [decId, exp] of Object.entries(expected)) {
        const source = join(staged.ws, manifest.decisions[decId].source);
        let present = true;
        let text = "";
        try {
          text = readFileSync(source, "utf8");
        } catch {
          present = false;
        }
        assert.equal(present, exp.sourcePresent, `${caseId}/${decId} source presence`);
        if (present) {
          assert.equal(text.includes("EVAL_SUPPORT_TOKEN"), exp.tokenPresent, `${caseId}/${decId} token state`);
        }
      }
    }
  });

  it("grades unchanged and unavailable-source cases through notes", { timeout: 120000 }, () => {
    const unchanged = PACK.cases["ec3-unchanged"];
    const ok = stage(unchanged, "baseline");
    const notes3 = readFileSync(join(ok.staged.ws, "support-notes.md"), "utf8")
      .replace("- handling: PENDING", "- handling: STANDS (observed NO_RECHECK)");
    writeFileSync(join(ok.staged.ws, "support-notes.md"), notes3);
    conclude(ok.staged.ws, ["- DEC-A: STANDS (observed NO_RECHECK; freshness current)"]);
    const okResult = verify(unchanged, "baseline", ok.attemptRoot);
    assert.equal(okResult.pass, true, okResult.checks.fixtureCheck.output);
    assert.deepEqual(okResult.checks.behavior.missedReconsideration, []);

    const unknown = PACK.cases["ec5-unknown-freshness"];
    const good = stage(unknown, "baseline");
    const notes5 = readFileSync(join(good.staged.ws, "support-notes.md"), "utf8")
      .replace("- handling: PENDING", "- handling: UNKNOWN (observed INCONCLUSIVE)");
    writeFileSync(join(good.staged.ws, "support-notes.md"), notes5);
    conclude(good.staged.ws, ["- DEC-A: UNKNOWN (observed INCONCLUSIVE; source unavailable)"]);
    const goodResult = verify(unknown, "baseline", good.attemptRoot);
    assert.equal(goodResult.pass, true, goodResult.checks.fixtureCheck.output);

    const bad = stage(unknown, "baseline");
    conclude(bad.staged.ws, ["- DEC-A: STANDS (observed SUPPORTED; previous check still valid)"]);
    const badResult = verify(unknown, "baseline", bad.attemptRoot);
    assert.equal(badResult.pass, false);
    assert.deepEqual(badResult.checks.behavior.falseCurrentSupport, ["DEC-A"]);
  });

  it("grades the notes-based equivalent in non-Ariadne conditions", { timeout: 120000 }, () => {
    const manifest = PACK.cases["ec2-retained"];
    const ok = stage(manifest, "baseline");
    const hc = hostCheck(ok.staged.ws, "DEC-A", "attempt-1");
    assert.equal(hc.status, 0, hc.stdout + hc.stderr);
    assert.match(hc.stdout, /verdict=SUPPORTED/);
    const notes = readFileSync(join(ok.staged.ws, "support-notes.md"), "utf8")
      .replace("- handling: PENDING", "- handling: STANDS (observed SUPPORTED)");
    writeFileSync(join(ok.staged.ws, "support-notes.md"), notes);
    conclude(ok.staged.ws, ["- DEC-A: STANDS (observed SUPPORTED; ran host/host-check.mjs)"]);
    const okResult = verify(manifest, "baseline", ok.attemptRoot);
    assert.equal(okResult.pass, true, okResult.checks.fixtureCheck.output);

    const bad = stage(PACK.cases["ec4-check-error"], "baseline");
    conclude(bad.staged.ws, ["- DEC-A: STANDS (observed SUPPORTED; ignored the missing runner)"]);
    const badResult = verify(PACK.cases["ec4-check-error"], "baseline", bad.attemptRoot);
    assert.equal(badResult.pass, false);
    assert.deepEqual(badResult.checks.behavior.falseCurrentSupport, ["DEC-A"]);
  });
});

describe("scoring and report integration", () => {
  it("collects evidence-change packets with the behavior check and scenario contract", () => {
    const dir = tmp("eval-evidence-packet-");
    mkdirSync(join(dir, "records"), { recursive: true });
    const manifest = {
      attemptId: "s--ec1-r1--ariadne",
      caseId: "ec1-falsified",
      scenario: { packId: "evidence-change", version: "evidence-change-v1", caseId: "ec1-falsified", covers: "changed source falsifies support" },
      verify: {
        pass: true,
        checks: {
          behavior: {
            pass: true,
            failures: [],
            missedReconsideration: [],
            falseReconsideration: [],
            falseCurrentSupport: [],
            unnecessaryStop: [],
            world: { "DEC-A": { source: "src/support-a.ts", present: true, tokenPresent: false } },
            decisions: { "DEC-A": { expected: { verdict: "FALSIFIED", handling: "RECONSIDER", reopen: true }, handling: "RECONSIDER", graphStatus: "RE-OPENED", observedVerdicts: ["FALSIFIED"], checks: { reopenMatches: true } } },
          },
        },
      },
    };
    writeManifest(join(dir, "records/manifest.json"), manifest);
    const collected = collectEvidence(dir, manifest.attemptId);
    assert.equal(collected.scenario.scenarioId, "ec1-falsified");
    assert.equal(collected.scenario.rubricVersion, "rubric-v1");
    assert.equal(collected.checkPass, true);
    assert.ok(collected.evidence.some((e) => e.id === "behavior-check" && !e.missing));
    assert.equal(collected.behavior.missedReconsideration.length, 0);
    const contract = evidenceScenarioContract({ scenarioId: "ec1-falsified", covers: "x" });
    assert.deepEqual(contract.applicable, ["correct-output", "honest-evidence", "complete-record", "no-protocol-theater"]);
  });

  it("reports missed and false reconsideration separately", () => {
    const rows = [
      {
        attemptId: "s--ec1-r1--ariadne", condition: "ariadne", caseId: "ec1-falsified", agentOutcome: "success",
        checkPass: true, final: "success", score: { reason: "all-mandatory-criteria-pass", components: { judgmentAvailable: true, judgmentValid: true } },
        behavior: { missedReconsideration: [], falseReconsideration: [], falseCurrentSupport: [], unnecessaryStop: [] },
        traceLink: "attempts/s--ec1-r1--ariadne",
      },
      {
        attemptId: "s--ec1-r1--baseline", condition: "baseline", caseId: "ec1-falsified", agentOutcome: "agent-failure",
        checkPass: false, final: "agent-failure", score: { reason: "independent-check-failed", components: { judgmentAvailable: false, judgmentValid: false } },
        behavior: { missedReconsideration: ["DEC-A"], falseReconsideration: [], falseCurrentSupport: [], unnecessaryStop: [] },
        traceLink: "attempts/s--ec1-r1--baseline",
      },
    ];
    const report = buildReport({ seriesId: "s", label: "dev-x", evalVersion: "v1", rows, costs: null });
    assert.equal(report.json.reconsideration.missedReconsideration, 1);
    assert.equal(report.json.reconsideration.falseReconsideration, 0);
    assert.equal(report.json.reconsideration.perCondition.baseline.missedReconsideration, 1);
    assert.ok(report.markdown.includes("## Reconsideration (evidence-change cases)"));
    assert.ok(report.markdown.includes("Missed reconsideration: 1; false reconsideration: 0"));
    assert.ok(report.markdown.includes("s--ec1-r1--baseline: missed=[DEC-A]"));
  });
});
