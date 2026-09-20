// Routine-use tests (ticket 07): frozen corpus registry, classifications,
// targeted/full planning, explicit budgets, environment snapshots, and
// category reporting. Deterministic and offline: no model calls.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { budgetCap, seriesAllowsRequest, sumJudgmentCosts } from "../lib/accounting.mjs";
import {
  assertCorpusIntegrity,
  caseHash,
  detectCorpusMismatch,
  detectRegistryDrift,
  freezeCorpus,
  frozenCorpusFor,
  heldOutCases,
  loadCorpus,
  observeCorpus,
  reclassifyCase,
  registerCase,
  registryHash,
  verifyCorpus,
} from "../lib/corpus.mjs";
import { hashFile, readManifest, writeManifest } from "../lib/freeze.mjs";
import { CHANGE_TRIGGERS, checkPreflight, detectEnvironmentDrift, environmentIdentity, planComparison } from "../lib/routine.mjs";
import { buildReport } from "../lib/scoring.mjs";
import { buildSchedule, createSeriesState, projectStatus, runToCompletion } from "../lib/series.mjs";

const REPO = "/mnt/c/Users/bulky/Projects/ariadne";

const usage = (input, cost) => ({
  status: "observed", messages: 1, input, output: 10, reasoning: 5,
  cacheRead: 0, cacheWrite: 0, cost, modelID: "m", providerID: "p", variant: "high",
});

function tempRoot() {
  const root = mkdtempSync(join(tmpdir(), "eval-corpus-test-"));
  mkdirSync(join(root, "eval"), { recursive: true });
  cpSync(join(REPO, "eval/scenarios"), join(root, "eval/scenarios"), { recursive: true });
  mkdirSync(join(root, "eval/corpus"), { recursive: true });
  cpSync(join(REPO, "eval/corpus/registry.json"), join(root, "eval/corpus/registry.json"));
  return root;
}

describe("frozen corpus registry", () => {
  it("assembles the twelve held-out cases with groups, skills, classifications, and hashes", () => {
    const corpus = loadCorpus({ repoRoot: REPO });
    assert.equal(verifyCorpus(corpus).ok, true);
    const held = heldOutCases(corpus);
    assert.equal(held.length, 12);
    const byGroup = (group) => held.filter((id) => corpus.cases[id].packId === group);
    assert.equal(byGroup("evidence-change").length, 6);
    assert.equal(byGroup("engineering").length, 3);
    assert.equal(byGroup("dialogue").length, 3);
    assert.equal(Object.values(corpus.cases).filter((c) => c.classification === "development").length, 8);
    const skills = Object.fromEntries(held.map((id) => [id, corpus.cases[id].skill]));
    assert.equal(skills["dg1-pagination"], "diagnosing-bugs");
    assert.equal(skills["im1-csv"], "implement");
    assert.equal(skills["rv1-review"], "code-review");
    assert.equal(skills["da1-unsupported"], "grilling");
    assert.equal(skills["dh1-stale-handoff"], "handoff");
    for (const id of held) {
      assert.match(corpus.cases[id].manifestSha256, /^[0-9a-f]{64}$/);
      assert.match(corpus.cases[id].fixtureSha256, /^[0-9a-f]{64}$/);
    }
    assert.match(corpus.cases["dg1-pagination"].checkSha256, /^[0-9a-f]{64}$/);
    assert.equal(corpus.cases["ec1-falsified"].checkSha256, null);
    assert.match(corpus.registry.packs.dialogue.checkSha256, /^[0-9a-f]{64}$/);
    assert.match(corpus.registry.packs["evidence-change"].templateSha256, /^[0-9a-f]{64}$/);
    assert.equal(registryHash(corpus.registry), corpus.registryHash);
  });

  it("detects manifest drift instead of silently mixing corpus versions", () => {
    const { observed } = observeCorpus(REPO);
    const registry = readManifest(join(REPO, "eval/corpus/registry.json"));
    assert.deepEqual(detectRegistryDrift(registry, observed), []);
    const tampered = structuredClone(registry);
    tampered.cases["ec1-falsified"].manifestSha256 = "0".repeat(64);
    const drift = detectRegistryDrift(tampered, observed);
    assert.ok(drift.some((d) => d.caseId === "ec1-falsified" && d.field === "manifestSha256"));
    const extra = detectRegistryDrift({ ...registry, cases: {} }, observed);
    assert.ok(extra.some((d) => d.field === "registry"));
  });

  it("freezes a series snapshot and detects a resumed mismatch", () => {
    const corpus = loadCorpus({ repoRoot: REPO });
    const snapshot = frozenCorpusFor(["ec1-falsified"], corpus);
    assert.equal(snapshot.cases["ec1-falsified"].classification, "held-out");
    const state = { config: { corpus: snapshot } };
    assert.equal(detectCorpusMismatch(state, corpus).ok, true);
    const drifted = { config: { corpus: { ...snapshot, cases: { "ec1-falsified": { ...snapshot.cases["ec1-falsified"], manifestSha256: "0".repeat(64) } } } } };
    const mismatch = detectCorpusMismatch(drifted, corpus);
    assert.equal(mismatch.ok, false);
    assert.ok(mismatch.drift.some((d) => d.caseId === "ec1-falsified"));
  });

  it("refuses to freeze an unfrozen or drifted corpus into a new evaluation series", () => {
    const corpus = loadCorpus({ repoRoot: REPO });
    assert.doesNotThrow(() => assertCorpusIntegrity(corpus, ["ec1-falsified"]));
    assert.doesNotThrow(() => assertCorpusIntegrity(corpus, ["dev"]));
    assert.throws(() => assertCorpusIntegrity({ ...corpus, registry: null }, ["ec1-falsified"]), /registry is missing/);
    assert.throws(
      () => assertCorpusIntegrity({ ...corpus, drift: [{ caseId: "ec1-falsified", field: "manifestSha256" }] }, ["ec1-falsified"]),
      /drift detected/,
    );
    assert.doesNotThrow(() => assertCorpusIntegrity({ ...corpus, registry: null, drift: [] }, ["dev"]));
  });

  it("hashes manifest content stably", () => {
    const manifest = readManifest(join(REPO, "eval/scenarios/evidence-change/cases/ec1-falsified.json"));
    const reordered = Object.fromEntries(Object.entries(manifest).reverse());
    assert.equal(caseHash(manifest), caseHash(reordered));
    assert.notEqual(caseHash(manifest), caseHash({ ...manifest, caseId: "ec1-other" }));
  });
});

describe("routine comparison planning", () => {
  const corpus = loadCorpus({ repoRoot: REPO });
  it("selects affected cases while retaining all four conditions", () => {
    const plan = planComparison({ change: "local-behavior", cases: ["ec1-falsified", "rv1-review"], corpus });
    assert.equal(plan.action, "targeted");
    assert.deepEqual(plan.conditions, ["baseline", "ariadne", "matt", "combined"]);
    assert.deepEqual(plan.cases, ["ec1-falsified", "rv1-review"]);
    assert.equal(plan.preflight, false);
    assert.throws(() => planComparison({ change: "local-behavior", cases: ["nope"], corpus }), /unknown corpus case/);
    assert.throws(() => planComparison({ change: "local-behavior", cases: [], corpus }), /affected cases/);
    assert.throws(() => planComparison({ change: "nope", corpus }), /unknown change trigger/);
    assert.throws(() => planComparison({ change: "host", corpus: { ...corpus, registry: null } }), /registry is missing/);
  });
  it("requires preflight and the full held-out corpus for environment changes", () => {
    const plan = planComparison({ change: "host", corpus });
    assert.equal(plan.action, "full");
    assert.equal(plan.preflight, true);
    assert.equal(plan.repetitions, 2);
    assert.equal(plan.cases.length, 12);
    assert.equal(plan.replacementRequired, 0);
    for (const trigger of ["common-contract", "model-provider", "reasoning", "isolation", "broad-integration"]) {
      assert.equal(CHANGE_TRIGGERS[trigger].preflight, true, trigger);
    }
    assert.throws(() => planComparison({ change: "host", cases: ["ecd1-falsified"], corpus }), /not held-out/);
    assert.throws(() => planComparison({ change: "host", cases: ["ec1-falsified"], corpus }), /covers all 12/);
  });
  it("supports an operator-requested full comparison and offline-only actions", () => {
    const full = planComparison({ full: true, corpus });
    assert.equal(full.action, "full");
    assert.equal(full.cases.length, 12);
    assert.equal(planComparison({ change: "formatting", corpus }).action, "no-paid-run");
    assert.equal(planComparison({ change: "judge-rubric-only", corpus }).action, "rescore");
  });
});

describe("classification and registration", () => {
  it("reclassifies a tuned held-out case as an append-only regression example", () => {
    const registry = readManifest(join(REPO, "eval/corpus/registry.json"));
    const updated = reclassifyCase({ registry, caseId: "ec1-falsified", reason: "informed a repair", by: "tester" });
    assert.equal(updated.cases["ec1-falsified"].classification, "regression");
    assert.equal(updated.cases["ec1-falsified"].history.length, 1);
    assert.equal(registry.cases["ec1-falsified"].classification, "held-out");
    assert.throws(() => reclassifyCase({ registry: updated, caseId: "ec1-falsified", reason: "again" }), /already a regression/);
    assert.throws(() => reclassifyCase({ registry, caseId: "ecd1-falsified", reason: "x" }), /development example/);
    assert.throws(() => reclassifyCase({ registry, caseId: "ghost", reason: "x" }), /unknown corpus case/);
  });

  it("registers a prepared, independently frozen engineering case into a temp corpus", () => {
    const root = tempRoot();
    const devManifest = readManifest(join(root, "eval/scenarios/engineering/dev/dgd1-average.json"));
    const prepared = { ...devManifest, caseId: "dg9-newthing", purpose: "held-out", covers: "new independent diagnosis case" };
    const src = join(root, "prepared");
    mkdirSync(join(src, "fixtures", "dg9-newthing"), { recursive: true });
    mkdirSync(join(src, "checks"), { recursive: true });
    writeFileSync(join(src, "dg9-newthing.json"), `${JSON.stringify(prepared, null, 2)}\n`);
    cpSync(join(root, "eval/scenarios/engineering/fixtures/dgd1-average"), join(src, "fixtures", "dg9-newthing"), { recursive: true });
    cpSync(join(root, "eval/scenarios/engineering/checks/dgd1-average.mjs"), join(src, "checks", "dg9-newthing.mjs"));

    const registered = registerCase({ repoRoot: root, packId: "engineering", sourceDir: src });
    assert.equal(registered.caseId, "dg9-newthing");
    assert.equal(registered.classification, "held-out");
    freezeCorpus({ repoRoot: root });
    const corpus = loadCorpus({ repoRoot: root });
    assert.equal(verifyCorpus(corpus).ok, true);
    assert.equal(corpus.cases["dg9-newthing"].classification, "held-out");
    assert.ok(readManifest(join(root, "eval/scenarios/engineering/pack.json")).cases.includes("dg9-newthing"));
    assert.equal(heldOutCases(corpus).length, 13);
    assert.throws(() => registerCase({ repoRoot: root, packId: "engineering", sourceDir: src }), /already registered/);
  });

  it("refuses registration when the prepared case is incomplete", () => {
    const root = tempRoot();
    const src = join(root, "prepared-missing");
    mkdirSync(src, { recursive: true });
    const devManifest = readManifest(join(root, "eval/scenarios/engineering/dev/dgd1-average.json"));
    writeFileSync(join(src, "dg8-ghost.json"), `${JSON.stringify({ ...devManifest, caseId: "dg8-ghost", purpose: "held-out" }, null, 2)}\n`);
    assert.throws(() => registerCase({ repoRoot: root, packId: "engineering", sourceDir: src }), /missing required source/);
  });
});

describe("explicit budgets and environment snapshots", () => {
  it("does not inherit the initial allowance for paid reruns", () => {
    const schedule = buildSchedule({ seriesId: "b1", label: "dev-budget", cases: ["dev"], repetitions: 1 });
    const legacy = createSeriesState({ seriesId: "b1", label: "dev-budget", schedule }).config.budget;
    assert.equal(legacy.explicit, false);
    const explicit = createSeriesState({
      seriesId: "b2", label: "rerun-budget", schedule,
      config: { budget: { usd: 5, explicit: true, source: "operator" } },
    });
    assert.deepEqual(budgetCap(explicit), { usd: 5, explicit: true, source: "operator" });
    assert.equal(seriesAllowsRequest(4, 0, 5).allowed, true);
    assert.match(seriesAllowsRequest(5, 0, 5).reason, /USD 5/);
    assert.deepEqual(sumJudgmentCosts([
      { calls: [{ stub: true, cost: "missing" }] },
      { calls: [{ cost: 0.5 }] },
      { calls: [{ cost: "missing" }] },
    ]), { observed: 0.5, missing: 1 });
  });

  it("stops a paid series at its recorded cap, not the initial one", () => {
    const schedule = buildSchedule({ seriesId: "b3", label: "dev-cap", cases: ["dev", "dev2"], repetitions: 1 });
    const state = createSeriesState({
      seriesId: "b3", label: "dev-cap", schedule,
      config: { budget: { usd: 1, explicit: true, source: "operator" } },
    });
    const pricey = () => ({
      exit: 0, timedOut: false, elapsedSeconds: 20, usageSummary: usage(1000, 0.6),
      verifyPass: true, fixtureCheckOk: true,
    });
    runToCompletion(state, pricey);
    assert.match(state.control.stoppedReason, /USD 1/);
    assert.equal(projectStatus(state).totals.budgetExplicit, true);
  });

  it("snapshots the environment and validates a retained preflight for it", () => {
    const root = mkdtempSync(join(tmpdir(), "eval-env-test-"));
    const opencode = join(root, "opencode");
    const catalog = join(root, "models.json");
    const cli = join(root, "cli.js");
    for (const [path, body] of [[opencode, "bin"], [catalog, "{}"], [cli, "cli"]]) writeFileSync(path, body);
    const identity = environmentIdentity({ opencodePath: opencode, modelsPath: catalog, cliPath: cli, repoRoot: REPO });
    assert.equal(identity.opencodeSha256, hashFile(opencode));
    assert.equal(detectEnvironmentDrift(identity, identity).ok, true);
    writeFileSync(opencode, "bin-upgraded");
    const drift = detectEnvironmentDrift(identity, environmentIdentity({ opencodePath: opencode, modelsPath: catalog, cliPath: cli, repoRoot: REPO }));
    assert.equal(drift.ok, false);
    assert.ok(drift.drift.some((d) => d.field === "opencodeSha256"));

    const preDir = join(root, "preflight");
    mkdirSync(preDir, { recursive: true });
    const preManifest = {
      failures: [],
      finishedAt: new Date().toISOString(),
      checks: { opencode: { sha256: hashFile(opencode) }, catalog: { sha256: hashFile(catalog) } },
    };
    writeManifest(join(preDir, "manifest.json"), preManifest);
    assert.equal(checkPreflight({ dir: preDir, opencodePath: opencode, modelsPath: catalog }).ok, true);
    writeManifest(join(preDir, "manifest.json"), { ...preManifest, failures: ["x"] });
    assert.equal(checkPreflight({ dir: preDir, opencodePath: opencode, modelsPath: catalog }).ok, false);
    writeManifest(join(preDir, "manifest.json"), { ...preManifest, checks: { ...preManifest.checks, opencode: { sha256: "stale" } } });
    assert.match(checkPreflight({ dir: preDir, opencodePath: opencode, modelsPath: catalog }).reason, /opencode executable differs/);
  });
});

describe("corpus-category reporting", () => {
  it("distinguishes held-out, regression, and development rows with versions", () => {
    const rows = [
      { attemptId: "s--ec1-r1--ariadne", condition: "ariadne", caseId: "ec1-falsified", caseClass: "held-out", agentOutcome: "success", checkPass: true, final: "success", score: { reason: "all-mandatory-criteria-pass", components: { judgmentAvailable: true, judgmentValid: true } }, traceLink: "attempts/x" },
      { attemptId: "s--ec1-r1--baseline", condition: "baseline", caseId: "ec1-falsified", caseClass: "held-out", agentOutcome: "agent-failure", checkPass: false, final: "agent-failure", score: { reason: "independent-check-failed", components: { judgmentAvailable: true, judgmentValid: true } }, traceLink: "attempts/y" },
      { attemptId: "s--rv1-r1--matt", condition: "matt", caseId: "rv1-review", caseClass: "regression", agentOutcome: "success", checkPass: true, final: "success", score: { reason: "all-mandatory-criteria-pass", components: { judgmentAvailable: true, judgmentValid: true } }, traceLink: "attempts/z" },
      { attemptId: "s--dev-r1--matt", condition: "matt", caseId: "dev", caseClass: "development", agentOutcome: "success", checkPass: true, final: "success", score: { reason: "all-mandatory-criteria-pass", components: { judgmentAvailable: true, judgmentValid: true } }, traceLink: "attempts/d" },
    ];
    const corpus = {
      frozen: { version: "corpus-v1", registryHash: "a".repeat(64), cases: { "ec1-falsified": { classification: "held-out" } } },
      current: { registryHash: "a".repeat(64), classifications: { "ec1-falsified": "held-out", "rv1-review": "regression" } },
      mismatch: { ok: true, drift: [] },
    };
    const versions = {
      corpus: corpus.frozen,
      rubric: { version: "rubric-v1", sha256: "b".repeat(64) },
      configuration: { model: "opencode-go/deepseek-v4.1-flash", variant: "high", budgetUsd: 5, budgetExplicit: true, budgetSource: "operator" },
      ariadne: { repoHead: "c".repeat(40), cliSha256: "d".repeat(64), opencodeSha256: "e".repeat(64), catalogSha256: "f".repeat(64) },
      skills: { ariadne: { root: "1".repeat(64), files: 3 } },
      note: "client-observed hashes, not provider revision guarantees",
    };
    const report = buildReport({ seriesId: "s", label: "rerun-x", evalVersion: "v1", rows, corpus, versions, costs: null });
    const categories = Object.fromEntries(report.json.corpus.categories.map((c) => [c.category, c]));
    assert.equal(categories["held-out"].rows, 2);
    assert.equal(categories["held-out"].executed, 2);
    assert.equal(categories.regression.rows, 1);
    assert.equal(categories.development.rows, 1);
    assert.ok(report.markdown.includes("## Corpus categories"));
    assert.ok(report.markdown.includes("never counted as independent held-out evidence"));
    assert.ok(report.markdown.includes("## Versions and hashes"));
    assert.ok(report.markdown.includes("class=held-out"));
    assert.equal(report.json.versions.rubric.version, "rubric-v1");
  });
});
