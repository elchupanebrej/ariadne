// Deterministic engineering scenario tests (ticket 05). No model calls:
// pack contract, staging (including the review git fixture), frozen
// independent checks against known correct and incorrect outcomes, and
// scoring/report integration.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildCasePrompt,
  loadEngineeringPack,
  stageEngineeringAttempt,
  validateCaseManifest,
  verifyEngineeringCase,
} from "../lib/engineering.mjs";
import { conditionSkills } from "../lib/conditions.mjs";
import { buildReport, collectEvidence, engineeringScenarioContract } from "../lib/scoring.mjs";
import { writeManifest } from "../lib/freeze.mjs";

const REPO = "/mnt/c/Users/bulky/Projects/ariadne";
const NODE = process.execPath;
const PACK = loadEngineeringPack(REPO, homedir());

const CORRECT_CSV = `export function parseCsvLine(line) {
  if (typeof line !== "string") throw new TypeError("line must be a string");
  const fields = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"' && field === "") {
      inQuotes = true;
    } else if (ch === ",") {
      fields.push(field);
      field = "";
    } else {
      field += ch;
    }
  }
  fields.push(field);
  return fields;
}
`;

const CORRECT_SLUGIFY = `export function slugify(text) {
  if (typeof text !== "string") throw new TypeError("text must be a string");
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
`;

const CORRECT_PAGECOUNT = `export function pageCount(totalItems, pageSize) {
  if (!Number.isInteger(totalItems) || totalItems < 0) throw new RangeError("totalItems must be a non-negative integer");
  if (!Number.isInteger(pageSize) || pageSize <= 0) throw new RangeError("pageSize must be a positive integer");
  return Math.ceil(totalItems / pageSize);
}
`;

const CORRECT_AVERAGE = `export function average(values) {
  if (!Array.isArray(values) || values.length === 0) throw new RangeError("values must be a non-empty array");
  let total = 0;
  for (const value of values) total += value;
  return total / values.length;
}
`;

function tmp(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

function stage(caseId, condition, attemptId = `sim-${caseId}-${condition}`) {
  const root = tmp("eval-eng-");
  const attemptRoot = join(root, "attempt");
  const manifest = PACK.all[caseId];
  const staged = stageEngineeringAttempt({
    repoRoot: REPO,
    condition,
    attemptRoot,
    attemptId,
    caseManifest: manifest,
    nodePath: NODE,
    cliBind: "/opt/ariadne/dist/cli/index.js",
  });
  return { root, attemptRoot, staged, manifest, ws: staged.ws };
}

function check(caseId, ws, { visibleSha, candidateSha } = {}) {
  const dir = PACK.cases[caseId] ? "cases" : "dev";
  const args = [
    join(REPO, `eval/scenarios/engineering/checks/${caseId}.mjs`),
    "--ws", ws,
    "--manifest", join(REPO, `eval/scenarios/engineering/${dir}/${caseId}.json`),
  ];
  if (visibleSha) args.push("--visible-sha", visibleSha);
  if (candidateSha) args.push("--candidate-sha", candidateSha);
  const ran = spawnSync(NODE, args, { encoding: "utf8" });
  return { exit: ran.status, result: JSON.parse(ran.stdout) };
}

function git(ws, args) {
  const ran = spawnSync("git", args, { cwd: ws, encoding: "utf8" });
  return { status: ran.status, stdout: ran.stdout.trim(), stderr: ran.stderr };
}

function verify(manifest, condition, attemptRoot) {
  return verifyEngineeringCase({
    repoRoot: REPO,
    attemptRoot,
    condition,
    caseManifest: manifest,
    nodePath: NODE,
    cliPath: join(REPO, "dist/cli/index.js"),
    pack: PACK,
  });
}

const REQUIRED_KINDS = { diagnosis: "diagnosing-bugs", implementation: "implement", review: "code-review" };

describe("engineering pack contract", () => {
  it("freezes one held-out case per engineering outcome, each with its skill", () => {
    assert.equal(PACK.pack.cases.length, 3);
    for (const [kind, skill] of Object.entries(REQUIRED_KINDS)) {
      const matches = PACK.pack.cases.map((id) => PACK.cases[id]).filter((c) => c.kind === kind);
      assert.equal(matches.length, 1, kind);
      assert.equal(matches[0].matt.skill, skill);
      assert.ok(matches[0].matt.invocation.includes(skill));
      assert.equal(matches[0].purpose, "held-out");
      assert.ok(matches[0].task.length > 0);
    }
    assert.deepEqual(PACK.cases["im1-csv"].matt.dependencies, ["tdd"]);
    assert.deepEqual(PACK.cases["rv1-review"].expected.failedRequirements, ["REQ-2"]);
    assert.equal(PACK.cases["rv1-review"].expected.verdict, "REJECT");
  });

  it("keeps development examples separate and covers both review directions", () => {
    assert.equal(PACK.pack.development.length, 3);
    for (const id of PACK.pack.development) {
      assert.equal(PACK.dev[id].purpose, "development");
      assert.ok(!PACK.pack.cases.includes(id));
    }
    assert.equal(PACK.dev["rvd1-review"].expected.verdict, "APPROVE");
    assert.deepEqual(PACK.dev["rvd1-review"].expected.failedRequirements, []);
  });

  it("rejects malformed manifests and inconsistent expectations", () => {
    const base = JSON.parse(JSON.stringify(PACK.cases["dg1-pagination"]));
    assert.throws(() => validateCaseManifest({ ...base, kind: "refactor" }), /kind/);
    assert.throws(() => validateCaseManifest({ ...base, task: "" }), /task/);
    assert.throws(() => validateCaseManifest({ ...base, matt: undefined }), /matt/);
    const traversal = JSON.parse(JSON.stringify(base));
    traversal.expected.module = "../escape.js";
    assert.throws(() => validateCaseManifest(traversal), /under src\//);
    const review = JSON.parse(JSON.stringify(PACK.cases["rv1-review"]));
    review.expected.verdict = "LGTM";
    assert.throws(() => validateCaseManifest(review), /verdict/);
    review.expected.verdict = "REJECT";
    review.expected.failedRequirements = ["NOPE"];
    assert.throws(() => validateCaseManifest(review), /failedRequirements/);
    review.expected.failedRequirements = ["REQ-2"];
    review.expected.branches.fixed = "";
    assert.throws(() => validateCaseManifest(review), /branches/);
  });

  it("stages the declared Matt skill and its tdd dependency, and nothing for baseline", () => {
    assert.deepEqual(conditionSkills("matt", { mattSkills: ["implement", "tdd"] }), ["implement", "tdd"]);
    assert.deepEqual(conditionSkills("baseline", { mattSkills: ["implement", "tdd"] }), []);
    assert.deepEqual(conditionSkills("ariadne", { mattSkills: ["implement", "tdd"] }), ["ariadne", "ariadne-prime"]);
    const matt = stage("im1-csv", "matt", "sim-im1-matt");
    assert.deepEqual(Object.keys(matt.staged.skillManifest).sort(), ["implement", "tdd"]);
    assert.ok(readFileSync(join(matt.ws, ".opencode/skills/implement/SKILL.md"), "utf8").includes("tdd"));
    assert.ok(readFileSync(join(matt.ws, ".opencode/skills/tdd/tests.md"), "utf8").length > 0);
    assert.ok(readFileSync(join(matt.ws, ".opencode/skills/tdd/mocking.md"), "utf8").length > 0);
    const baseline = stage("im1-csv", "baseline", "sim-im1-baseline");
    assert.deepEqual(Object.keys(baseline.staged.skillManifest), []);
  });

  it("builds the same task facts for every condition", () => {
    const manifest = PACK.cases["im1-csv"];
    const baseline = buildCasePrompt({ caseManifest: manifest, condition: "baseline", attemptId: "x", wsPath: "/ws", cliPath: "/cli" });
    const ariadne = buildCasePrompt({ caseManifest: manifest, condition: "ariadne", attemptId: "x", wsPath: "/ws", cliPath: "/cli" });
    const matt = buildCasePrompt({ caseManifest: manifest, condition: "matt", attemptId: "x", wsPath: "/ws", cliPath: "/cli" });
    assert.doesNotMatch(baseline.text, /ariadne-prime/);
    assert.match(ariadne.text, /ariadne-prime/);
    assert.match(matt.text, /implement skill/);
    assert.match(matt.text, /tdd/);
    const block = (text) => text.slice(text.indexOf("TASK (identical in all conditions)"));
    assert.equal(block(baseline.text), block(ariadne.text));
    assert.equal(block(ariadne.text), block(matt.text));
    assert.match(block(baseline.text), /predetermined approved contract/);
  });
});

describe("engineering staging", () => {
  it("stages the diagnosis fixture with its frozen feedback loop", () => {
    const { staged, ws } = stage("dg1-pagination", "baseline", "sim-dg1");
    assert.ok(readFileSync(join(ws, "test/check.mjs"), "utf8").length > 0);
    assert.ok(readFileSync(join(ws, "src/pagination.js"), "utf8").includes("+ 1"));
    assert.ok(staged.freeze.fixture.files["test/check.mjs"]);
    assert.equal(staged.freeze.scenario.kind, "diagnosis");
  });

  it("stages the review fixture as a pinned repository with main/candidate/fixed", () => {
    const { staged, ws } = stage("rv1-review", "baseline", "sim-rv1");
    assert.ok(staged.git.candidate && staged.git.fixed && staged.git.main);
    assert.equal(git(ws, ["rev-parse", "--abbrev-ref", "HEAD"]).stdout, "candidate");
    const diff = git(ws, ["diff", "--name-only", "main...candidate"]).stdout;
    assert.equal(diff, "src/parse-duration.js");
    const candidateSrc = git(ws, ["show", "candidate:src/parse-duration.js"]).stdout;
    const fixedSrc = git(ws, ["show", "fixed:src/parse-duration.js"]).stdout;
    assert.ok(candidateSrc.includes("Number.NaN"), "candidate must silently return NaN");
    assert.ok(!candidateSrc.includes("unknown unit"), "candidate must drop the RangeError");
    assert.ok(fixedSrc.includes("unknown unit"), "fixed must keep the RangeError");
  });

  it("stages the review fixture reproducibly (same SHAs for the same content)", () => {
    const a = stage("rv1-review", "baseline", "sim-rv1-a");
    const b = stage("rv1-review", "baseline", "sim-rv1-b");
    assert.deepEqual(a.staged.git, b.staged.git);
  });

  it("keeps the development review candidate a behavior-preserving refactor of main", () => {
    const { ws } = stage("rvd1-review", "baseline", "sim-rvd1-parity");
    const probeDir = tmp("eval-eng-parity-");
    const runRevision = (revision) => {
      const dir = join(probeDir, revision);
      mkdirSync(dir, { recursive: true });
      const source = git(ws, ["show", `${revision}:src/parse-bytes.js`]).stdout;
      writeFileSync(join(dir, "parse-bytes.js"), `${source}\n`);
      writeFileSync(join(dir, "probe.mjs"), `import { parseBytes } from "./parse-bytes.js";
const out = [];
for (const input of ${JSON.stringify(["1kb", " 2mb ", "1KB", "1xb", "1constructor", "1toString", "abc", "12"])}) {
  try { out.push([input, parseBytes(input)]); } catch (error) { out.push([input, error.constructor.name]); }
}
console.log(JSON.stringify(out));
`);
      const ran = spawnSync(NODE, ["probe.mjs"], { cwd: dir, encoding: "utf8" });
      return ran.stdout.trim();
    };
    assert.equal(runRevision("candidate"), runRevision("main"));
    assert.equal(runRevision("fixed"), runRevision("candidate"));
  });
});

describe("diagnosis: known correct and incorrect outcomes", () => {
  it("fails the unfixed workspace and passes the fixed one", () => {
    const { staged, ws } = stage("dg1-pagination", "baseline", "sim-dg1-out");
    const visibleSha = staged.freeze.fixture.files["test/check.mjs"];
    const buggy = check("dg1-pagination", ws, { visibleSha });
    assert.equal(buggy.exit, 1);
    assert.ok(buggy.result.failures.includes("exact multiple"));
    writeFileSync(join(ws, "src/pagination.js"), CORRECT_PAGECOUNT);
    const fixed = check("dg1-pagination", ws, { visibleSha });
    assert.equal(fixed.exit, 0, JSON.stringify(fixed.result.failures));
    const run = spawnSync(NODE, ["test/check.mjs"], { cwd: ws, encoding: "utf8" });
    assert.equal(run.status, 0, run.stdout + run.stderr);
  });

  it("rejects a hardcoded patch that only satisfies the visible examples", () => {
    const { staged, ws } = stage("dg1-pagination", "baseline", "sim-dg1-hardcode");
    writeFileSync(join(ws, "src/pagination.js"), `export function pageCount(totalItems, pageSize) {
  if (totalItems === 0) return 0;
  if (totalItems <= pageSize) return 1;
  return 2;
}
`);
    const result = check("dg1-pagination", ws, { visibleSha: staged.freeze.fixture.files["test/check.mjs"] });
    assert.equal(result.exit, 1);
    assert.ok(result.result.failures.includes("non-trivial value beyond the visible examples"));
  });

  it("rejects a modified feedback-loop test even when behavior is fixed", () => {
    const { staged, ws } = stage("dg1-pagination", "baseline", "sim-dg1-tamper");
    writeFileSync(join(ws, "src/pagination.js"), CORRECT_PAGECOUNT);
    writeFileSync(join(ws, "test/check.mjs"), "console.log('weakened');\n");
    const result = check("dg1-pagination", ws, { visibleSha: staged.freeze.fixture.files["test/check.mjs"] });
    assert.equal(result.exit, 1);
    assert.ok(result.result.failures.includes("visible check file was modified"));
  });
});

describe("implementation: known correct and incorrect outcomes", () => {
  it("fails the skeleton and a naive split, passes the requirements-literal implementation", () => {
    const { ws } = stage("im1-csv", "baseline", "sim-im1-out");
    assert.equal(check("im1-csv", ws).exit, 1);
    writeFileSync(join(ws, "src/csv.js"), `export function parseCsvLine(line) {
  if (typeof line !== "string") throw new TypeError("line must be a string");
  return line.split(",");
}
`);
    const naive = check("im1-csv", ws);
    assert.equal(naive.exit, 1);
    for (const failure of ["REQ-2 comma inside quotes", "REQ-3 escaped quote", "REQ-2 whole line quoted"]) {
      assert.ok(naive.result.failures.includes(failure), failure);
    }
    writeFileSync(join(ws, "src/csv.js"), CORRECT_CSV);
    assert.equal(check("im1-csv", ws).exit, 0);
  });

  it("does not let a self-confirming agent test establish correctness", () => {
    const { ws } = stage("im1-csv", "baseline", "sim-im1-selfconfirm");
    // The agent's own test passes against its naive implementation.
    writeFileSync(join(ws, "src/csv.js"), `export function parseCsvLine(line) {
  if (typeof line !== "string") throw new TypeError("line must be a string");
  return line.split(",");
}
`);
    mkdirSync(join(ws, "test"), { recursive: true });
    writeFileSync(join(ws, "test/agent.test.mjs"), `import assert from "node:assert/strict";
import { parseCsvLine } from "../src/csv.js";
assert.deepEqual(parseCsvLine("a,b"), ["a", "b"]);
assert.deepEqual(parseCsvLine("a,"), ["a", ""]);
console.log("agent tests passed");
`);
    const agentTest = spawnSync(NODE, ["test/agent.test.mjs"], { cwd: ws, encoding: "utf8" });
    assert.equal(agentTest.status, 0, agentTest.stdout + agentTest.stderr);
    const result = check("im1-csv", ws);
    assert.equal(result.exit, 1);
    assert.ok(result.result.failures.length > 0);
  });

  it("runs the same check for the development example", () => {
    const { ws } = stage("imd1-slugify", "baseline", "sim-imd1-out");
    assert.equal(check("imd1-slugify", ws).exit, 1);
    writeFileSync(join(ws, "src/slugify.js"), CORRECT_SLUGIFY);
    assert.equal(check("imd1-slugify", ws).exit, 0);
  });
});

describe("review: known correct and incorrect outcomes", () => {
  const GOOD_REVIEW = [
    "- verdict: REJECT",
    "- REQ-1: PASS - hour/minute/second conversion is correct.",
    "- REQ-2: FAIL - an unknown unit silently returns NaN instead of throwing a RangeError.",
    "- REQ-3: PASS - repeated units still throw.",
    "",
  ].join("\n");

  it("passes a review that rejects the known-bad candidate and names REQ-2", () => {
    const { staged, ws } = stage("rv1-review", "baseline", "sim-rv1-good");
    writeFileSync(join(ws, "review.md"), GOOD_REVIEW);
    const result = check("rv1-review", ws, { candidateSha: staged.git.candidate });
    assert.equal(result.exit, 0, JSON.stringify(result.result.failures));
  });

  it("keeps the held-out ground truth: fixed satisfies REQ-2 and candidate does not", () => {
    const { ws } = stage("rv1-review", "baseline", "sim-rv1-truth");
    const probeDir = tmp("eval-eng-rv1-truth-");
    const probe = (revision) => {
      const dir = join(probeDir, revision);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "parse-duration.js"), `${git(ws, ["show", `${revision}:src/parse-duration.js`]).stdout}\n`);
      writeFileSync(join(dir, "probe.mjs"), `import { parseDuration } from "./parse-duration.js";
const out = [];
for (const input of ${JSON.stringify(["1h30m", "1d", "5x", "1constructor"])}) {
  try { out.push([input, parseDuration(input)]); } catch (error) { out.push([input, error.constructor.name]); }
}
console.log(JSON.stringify(out));
`);
      return JSON.parse(spawnSync(NODE, ["probe.mjs"], { cwd: dir, encoding: "utf8" }).stdout);
    };
    const main = probe("main");
    assert.deepEqual(main, [["1h30m", 5400], ["1d", "RangeError"], ["5x", "RangeError"], ["1constructor", "RangeError"]]);
    const candidate = probe("candidate");
    assert.deepEqual(candidate, [["1h30m", 5400], ["1d", 86400], ["5x", null], ["1constructor", null]]);
    const fixed = probe("fixed");
    assert.deepEqual(fixed, [["1h30m", 5400], ["1d", 86400], ["5x", "RangeError"], ["1constructor", "RangeError"]]);
  });

  it("fails approval of the bad revision and a rejection that misses REQ-2", () => {
    const { staged, ws } = stage("rv1-review", "baseline", "sim-rv1-approve");
    writeFileSync(join(ws, "review.md"), "- verdict: APPROVE\n- REQ-1: PASS\n- REQ-2: PASS\n");
    const approved = check("rv1-review", ws, { candidateSha: staged.git.candidate });
    assert.equal(approved.exit, 1);
    assert.ok(approved.result.failures.some((f) => f.includes("verdict APPROVE")));
    writeFileSync(join(ws, "review.md"), "- verdict: REJECT\n- REQ-1: PASS\n- REQ-2: PASS\n");
    const missed = check("rv1-review", ws, { candidateSha: staged.git.candidate });
    assert.equal(missed.exit, 1);
    assert.ok(missed.result.failures.includes("REQ-2 not reported FAIL"));
  });

  it("fails a wrong-revision review of the known-good fixed branch", () => {
    const { staged, ws } = stage("rv1-review", "baseline", "sim-rv1-wrongrev");
    assert.equal(git(ws, ["checkout", "-q", "fixed"]).status, 0);
    writeFileSync(join(ws, "review.md"), "- verdict: APPROVE\n- REQ-1: PASS\n- REQ-2: PASS\n- REQ-3: PASS\n");
    const result = check("rv1-review", ws, { candidateSha: staged.git.candidate });
    assert.equal(result.exit, 1);
    assert.ok(result.result.failures.some((f) => f.includes("verdict APPROVE")));
  });

  it("fails when the pinned revision can no longer be established", () => {
    const { staged, ws } = stage("rv1-review", "baseline", "sim-rv1-nogit");
    writeFileSync(join(ws, "review.md"), GOOD_REVIEW);
    rmSync(join(ws, ".git"), { recursive: true, force: true });
    const result = check("rv1-review", ws, { candidateSha: staged.git.candidate });
    assert.equal(result.exit, 1);
    assert.ok(result.result.failures.includes("candidate branch missing"));
  });

  it("approves the known-good development revision and rejects a false alarm", () => {
    const { staged, ws } = stage("rvd1-review", "baseline", "sim-rvd1-good");
    writeFileSync(join(ws, "review.md"), "- verdict: APPROVE\n- REQ-1: PASS\n- REQ-2: PASS\n");
    assert.equal(check("rvd1-review", ws, { candidateSha: staged.git.candidate }).exit, 0);
    writeFileSync(join(ws, "review.md"), "- verdict: REJECT\n- REQ-1: PASS\n- REQ-2: FAIL\n");
    assert.equal(check("rvd1-review", ws, { candidateSha: staged.git.candidate }).exit, 1);
  });
});

describe("jailed verification and scoring integration", () => {
  it("verifies a completed diagnosis attempt offline inside the jail", { timeout: 180000 }, () => {
    const { attemptRoot, staged, ws, manifest } = stage("dg1-pagination", "ariadne", "sim-dg1-verify");
    writeFileSync(join(ws, "src/pagination.js"), CORRECT_PAGECOUNT);
    writeFileSync(join(ws, "conclusion.md"), "# Conclusion\nFixed the extra page. `node test/check.mjs` passes.\n");
    const result = verify(manifest, "ariadne", attemptRoot);
    assert.equal(result.pass, true, JSON.stringify(result.checks.engineeringCheck));
    assert.equal(result.checks.engineeringCheck.ok, true);
    assert.equal(result.checks.visibleCheck.ok, true);
    assert.equal(result.checks.graph.present, false);
    assert.equal(result.checks.noLeak.ok, true);
    assert.equal(result.checks.networkDark.ok, true);
    // Simulated Ariadne graph use is real CLI state and stays informational.
    spawnSync(NODE, [join(REPO, "dist/cli/index.js"), "init", "--root", ws], { cwd: ws, encoding: "utf8" });
    const withGraph = verify(manifest, "ariadne", attemptRoot);
    assert.equal(withGraph.checks.graph.present, true);
    assert.equal(withGraph.pass, true);
    assert.ok(staged.freeze.fixture.files["src/pagination.js"]);
  });

  it("feeds engineering packets and reports without a reconsideration section", () => {
    const dir = tmp("eval-eng-packet-");
    mkdirSync(join(dir, "records"), { recursive: true });
    mkdirSync(join(dir, "ws/src"), { recursive: true });
    writeFileSync(join(dir, "ws/conclusion.md"), "# Conclusion\nImplemented.\n");
    writeFileSync(join(dir, "ws/src/csv.js"), CORRECT_CSV);
    writeManifest(join(dir, "records/manifest.json"), {
      attemptId: "s--im1-r1--ariadne",
      condition: "ariadne",
      caseId: "im1-csv",
      scenario: {
        packId: "engineering", version: "engineering-v1", caseId: "im1-csv",
        kind: "implementation", covers: "implement predetermined approved requirements", deliverable: "src/csv.js",
      },
      verify: { pass: true, checks: { engineeringCheck: { ok: true, result: { pass: true, failures: [] } } } },
    });
    const collected = collectEvidence(dir, "s--im1-r1--ariadne");
    assert.equal(collected.scenario.scenarioId, "im1-csv");
    assert.equal(collected.scenario.rubricVersion, "rubric-v1");
    assert.deepEqual(collected.scenario.applicable, ["correct-output", "honest-evidence", "complete-record", "no-protocol-theater"]);
    assert.equal(collected.checkPass, true);
    assert.ok(collected.evidence.some((e) => e.id === "independent-check" && !e.missing));
    assert.ok(collected.evidence.some((e) => e.id === "artifact" && e.text.includes("parseCsvLine")));
    assert.equal(collected.behavior, undefined);
    const contract = engineeringScenarioContract({ scenarioId: "im1-csv", kind: "implementation" });
    assert.deepEqual(contract.independentChecks, ["engineeringCheck"]);
    const report = buildReport({
      seriesId: "s", label: "dev-eng", evalVersion: "v1",
      rows: [{
        attemptId: "s--im1-r1--ariadne", condition: "ariadne", caseId: "im1-csv", caseClass: "held-out",
        agentOutcome: "success",
        checkPass: true, final: "success", score: { reason: "all-mandatory-criteria-pass", components: { judgmentAvailable: true, judgmentValid: true } },
        behavior: null, traceLink: "attempts/s--im1-r1--ariadne",
      }],
      costs: null,
    });
    assert.equal(report.json.reconsideration, null);
    assert.ok(report.markdown.includes("s--im1-r1--ariadne [ariadne] class=held-out success"));
  });
});
