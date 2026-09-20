// Routine-use CLI tests (ticket 07): corpus operations, targeted selection
// with all four conditions, manifest-mismatch refusal, explicit-budget
// refusal, and immutable re-scoring under a new eval version. Offline and
// deterministic: stub judging only, no model calls, no live spend.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const REPO = "/mnt/c/Users/bulky/Projects/ariadne";
const RUN = join(REPO, "eval/run.sh");
const ID = `rerun-cli-test-${process.pid}`;
const DEV_ID = `dev-cli-guard-${process.pid}`;
const SCORE_ID = `dev-cli-rescore-${process.pid}`;

function cli(...args) {
  const ran = spawnSync("bash", [RUN, ...args], { encoding: "utf8", timeout: 590000 });
  return { status: ran.status, out: `${ran.stdout}\n${ran.stderr}` };
}

function seriesJson(id) {
  return JSON.parse(readFileSync(join(REPO, "eval/series", id, "series.json"), "utf8"));
}

function cleanup(...ids) {
  for (const id of ids) rmSync(join(REPO, "eval/series", id), { recursive: true, force: true });
}

describe("routine-use CLI (offline, $0)", () => {
  it("exposes the frozen corpus, plans targeted/full comparisons, and gates live runs on preflight and budget", () => {
    const verified = cli("corpus", "verify");
    assert.equal(verified.status, 0, verified.out);
    assert.match(verified.out, /CORPUS-VERIFY OK cases=20/);

    const listed = cli("corpus", "list");
    assert.equal(listed.status, 0, listed.out);
    assert.match(listed.out, /held-out=12 regression=0 development=8 drift=0/);

    const targeted = cli("corpus", "plan", "--change", "local-behavior", "--cases", "ec1-falsified,rv1-review");
    assert.equal(targeted.status, 0, targeted.out);
    assert.match(targeted.out, /action=targeted/);
    assert.match(targeted.out, /conditions=baseline,ariadne,matt,combined/);

    const full = cli("corpus", "plan", "--change", "host");
    assert.equal(full.status, 0, full.out);
    assert.match(full.out, /action=full preflight=true/);
    assert.match(full.out, /repetitions=2/);

    const noRun = cli("corpus", "plan", "--change", "formatting");
    assert.equal(noRun.status, 0, noRun.out);
    assert.match(noRun.out, /action=no-paid-run/);

    try {
      cleanup(ID, DEV_ID);
      const created = cli("series-create", "--id", ID, "--label", "rerun-cli-test",
        "--change", "local-behavior", "--cases", "ec1-falsified");
      assert.equal(created.status, 0, created.out);
      assert.match(created.out, /budget=unset/);
      const state = seriesJson(ID);
      assert.equal(state.config.change.action, "targeted");
      assert.equal(state.config.corpus.cases["ec1-falsified"].classification, "held-out");
      assert.equal(state.schedule.length, 4);
      assert.deepEqual([...new Set(state.schedule.map((e) => e.condition))].sort(),
        ["ariadne", "baseline", "combined", "matt"]);

      // Incompatible resumed manifest: tampering the frozen case hash must
      // refuse the resume instead of silently mixing corpus versions.
      state.config.corpus.cases["ec1-falsified"].manifestSha256 = "0".repeat(64);
      writeFileSync(join(REPO, "eval/series", ID, "series.json"), `${JSON.stringify(state)}\n`);
      const refused = cli("series-run", "--id", ID);
      assert.notEqual(refused.status, 0, refused.out);
      assert.match(refused.out, /frozen corpus drifted/);
      const inspected = cli("series-status", "--id", ID);
      assert.equal(inspected.status, 0, inspected.out);
      assert.match(inspected.out, /SERIES-CORPUS-DRIFT/);

      // Paid reruns do not inherit the initial USD 25 allowance.
      const noBudget = cli("series-create", "--id", DEV_ID, "--label", "dev-cli-guard", "--cases", "dev", "--reps", "1");
      assert.equal(noBudget.status, 0, noBudget.out);
      const liveRefused = cli("series-run", "--id", DEV_ID, "--live");
      assert.notEqual(liveRefused.status, 0, liveRefused.out);
      assert.match(liveRefused.out, /no explicit budget/);
      assert.ok(!existsSync(join(REPO, "eval/series", DEV_ID, "attempts")), "no attempt may exist after a budget refusal");
    } finally {
      cleanup(ID, DEV_ID);
    }
  });

  it("refuses a live environment-change series without a retained preflight record", () => {
    const id = `rerun-cli-preflight-${process.pid}`;
    try {
      cleanup(id);
      // No --cases: a full trigger defaults to all twelve held-out cases, 2 reps.
      const created = cli("series-create", "--id", id, "--label", "full-96", "--change", "host",
        "--budget-usd", "25", "--budget-source", "test-only");
      assert.equal(created.status, 0, created.out);
      assert.match(created.out, /entries=96/);
      assert.equal(seriesJson(id).config.change.action, "full");
      assert.equal(seriesJson(id).config.preflightRequired, true);
      const refused = cli("series-run", "--id", id, "--live");
      assert.notEqual(refused.status, 0, refused.out);
      assert.match(refused.out, /requires preflight/);
    } finally {
      cleanup(id);
    }
  });

  it("keeps old outcomes available while re-scoring retained traces under a new eval version", () => {
    // A dialogue development case: its offline rehearsal stages and verifies
    // the real fixture, retains records/manifest.json, and spends nothing.
    const created = cli("series-create", "--id", SCORE_ID, "--label", "dev-cli-rescore", "--cases", "dad1-unsupported", "--reps", "1");
    assert.equal(created.status, 0, created.out);
    try {
      const offline = cli("series-run", "--id", SCORE_ID, "--max-entries", "1");
      assert.equal(offline.status, 0, offline.out);

      const v1Packets = cli("packets", "--series", SCORE_ID, "--eval", "v1");
      assert.equal(v1Packets.status, 0, v1Packets.out);
      const v1Judge = cli("judge", "--series", SCORE_ID, "--stub", "pass", "--eval", "v1");
      assert.equal(v1Judge.status, 0, v1Judge.out);
      const v1JudgmentPath = join(REPO, "eval/series", SCORE_ID, "evals/v1/judgments/p00.json");
      const v1Before = readFileSync(v1JudgmentPath, "utf8");

      const v2Packets = cli("packets", "--series", SCORE_ID, "--eval", "v2");
      assert.equal(v2Packets.status, 0, v2Packets.out);
      const v2Judge = cli("judge", "--series", SCORE_ID, "--stub", "fail", "--eval", "v2");
      assert.equal(v2Judge.status, 0, v2Judge.out);
      assert.equal(readFileSync(v1JudgmentPath, "utf8"), v1Before, "v1 judgment must never be rewritten");

      const repaid = cli("packets", "--series", SCORE_ID, "--eval", "v1");
      assert.notEqual(repaid.status, 0, repaid.out);
      assert.match(repaid.out, /already holds judgments/);

      for (const version of ["v1", "v2"]) {
        const report = cli("report", "--series", SCORE_ID, "--eval", version);
        assert.equal(report.status, 0, report.out);
        assert.match(report.out, new RegExp(`REPORT-OK series=${SCORE_ID} eval=${version}`));
        const md = readFileSync(join(REPO, "eval/series", SCORE_ID, "evals", version, "report.md"), "utf8");
        assert.match(md, /## Corpus categories/);
        assert.match(md, /development/);
        const json = JSON.parse(readFileSync(join(REPO, "eval/series", SCORE_ID, "evals", version, "report.json"), "utf8"));
        // All four planned rows are development rows (one executed, three unexecuted).
        const development = json.corpus.categories.find((c) => c.category === "development");
        assert.equal(development.rows, 4);
        assert.equal(development.executed, 1);
        assert.ok(json.versions.rubric.version === "rubric-v1");
      }
    } finally {
      cleanup(SCORE_ID);
    }
  });

  it("reclassifies and registers cases against a forked corpus root", () => {
    const root = mkdtempSync(join(tmpdir(), "eval-corpus-cli-"));
    mkdirSync(join(root, "eval"), { recursive: true });
    cpSync(join(REPO, "eval/scenarios"), join(root, "eval/scenarios"), { recursive: true });
    mkdirSync(join(root, "eval/corpus"), { recursive: true });
    cpSync(join(REPO, "eval/corpus/registry.json"), join(root, "eval/corpus/registry.json"));
    try {
      const reclass = cli("corpus", "reclassify", "--root", root, "--case", "ec1-falsified", "--reason", "informed a repair");
      assert.equal(reclass.status, 0, reclass.out);
      assert.match(reclass.out, /held-out -> regression/);
      const after = cli("corpus", "list", "--root", root);
      assert.match(after.out, /held-out=11 regression=1 development=8/);
      const plan = cli("corpus", "plan", "--full", "--root", root);
      assert.match(plan.out, /replacementRequired/);

      const devManifest = JSON.parse(readFileSync(join(root, "eval/scenarios/engineering/dev/dgd1-average.json"), "utf8"));
      const prepared = join(root, "prepared");
      mkdirSync(join(prepared, "fixtures", "dg9-replacement"), { recursive: true });
      mkdirSync(join(prepared, "checks"), { recursive: true });
      writeFileSync(join(prepared, "dg9-replacement.json"),
        `${JSON.stringify({ ...devManifest, caseId: "dg9-replacement", purpose: "held-out", covers: "replacement held-out diagnosis case" }, null, 2)}\n`);
      cpSync(join(root, "eval/scenarios/engineering/fixtures/dgd1-average"), join(prepared, "fixtures", "dg9-replacement"), { recursive: true });
      cpSync(join(root, "eval/scenarios/engineering/checks/dgd1-average.mjs"), join(prepared, "checks", "dg9-replacement.mjs"));
      const registered = cli("corpus", "register", "--root", root, "--pack", "engineering", "--dir", prepared);
      assert.equal(registered.status, 0, registered.out);
      assert.match(registered.out, /CORPUS-REGISTERED dg9-replacement/);
      const verified = cli("corpus", "verify", "--root", root);
      assert.equal(verified.status, 0, verified.out);
      const finalList = cli("corpus", "list", "--root", root);
      assert.match(finalList.out, /held-out=12 regression=1 development=8/);
      assert.match(finalList.out, /CASE dg9-replacement group=engineering classification=held-out/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
