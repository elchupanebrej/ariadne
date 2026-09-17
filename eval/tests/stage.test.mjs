import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildJailArgs, resolveSkillSource, runJailed, seedGraph, stageAttempt, verifyAttempt } from "../lib/attempt.mjs";

const REPO = "/mnt/c/Users/bulky/Projects/ariadne";
const HOME = "/home/elchupanebrej";
const NODE = process.execPath;
const CLI = join(REPO, "dist/cli/index.js");

function fakeSkills(home) {
  const base = join(home, ".agents/skills");
  mkdirSync(join(base, "diagnosing-bugs"), { recursive: true });
  writeFileSync(join(base, "diagnosing-bugs", "SKILL.md"), "# diagnosing-bugs\n");
}

describe("staging", () => {
  it("resolves skill sources to real directories", () => {
    const home = mkdtempSync(join(tmpdir(), "eval-home-"));
    fakeSkills(home);
    const math = resolveSkillSource("diagnosing-bugs", { repoRoot: REPO, home });
    assert.ok(math.realPath.endsWith("diagnosing-bugs"));
    const ariadne = resolveSkillSource("ariadne", { repoRoot: REPO, home });
    assert.ok(ariadne.realPath.includes("ariadne"));
    assert.throws(() => resolveSkillSource("no-such-skill", { repoRoot: REPO, home }));
  });

  it("stages equivalent fixtures and only treatment skills", () => {
    const home = mkdtempSync(join(tmpdir(), "eval-home-"));
    fakeSkills(home);
    const root = mkdtempSync(join(tmpdir(), "eval-stage-"));
    const base = stageAttempt({
      repoRoot: REPO,
      home,
      condition: "baseline",
      attemptRoot: join(root, "base"),
      attemptId: "dev-baseline-stage",
      nodePath: NODE,
      cliBind: "/opt/ariadne/dist/cli/index.js",
    });
    const matt = stageAttempt({
      repoRoot: REPO,
      home,
      condition: "matt",
      attemptRoot: join(root, "matt"),
      attemptId: "dev-matt-stage",
      nodePath: NODE,
      cliBind: "/opt/ariadne/dist/cli/index.js",
    });
    const baseTask = readFileSync(join(base.ws, "TASK.md"), "utf8");
    assert.equal(baseTask, readFileSync(join(matt.ws, "TASK.md"), "utf8"));
    assert.equal(
      readFileSync(join(base.ws, "src/sum.js"), "utf8"),
      readFileSync(join(matt.ws, "src/sum.js"), "utf8"),
    );
    assert.ok(!JSON.stringify(base.skillManifest).includes("diagnosing-bugs"));
    assert.ok(JSON.stringify(matt.skillManifest).includes("diagnosing-bugs"));
    // Baseline carries no graph pointers; Ariadne staging does.
    const aria = stageAttempt({
      repoRoot: REPO,
      home,
      condition: "ariadne",
      attemptRoot: join(root, "aria"),
      attemptId: "dev-ariadne-stage",
      nodePath: NODE,
      cliBind: "/opt/ariadne/dist/cli/index.js",
    });
    assert.ok(!JSON.stringify(base).includes("entry.md"));
    const entry = readFileSync(join(aria.ws, "entry.md"), "utf8");
    assert.ok(!entry.includes("{{"));
    assert.ok(entry.includes("FRAME-D1"));
    assert.ok(JSON.stringify(aria.evaluatorCanary).length > 0);
  });
});

describe("verifyAttempt", () => {
  it("runs the frozen graph CLI inside the network-less jail", () => {
    // Regression cover for dev-ariadne-01: the in-jail CLI resolved zero
    // runtime deps (ERR_MODULE_NOT_FOUND zod). Same binds as the live jail.
    const home = mkdtempSync(join(tmpdir(), "eval-home-"));
    fakeSkills(home);
    const root = mkdtempSync(join(tmpdir(), "eval-jailcli-"));
    const attemptRoot = join(root, "aria");
    const staged = stageAttempt({
      repoRoot: REPO,
      home,
      condition: "ariadne",
      attemptRoot,
      attemptId: "dev-jailcli",
      nodePath: NODE,
      cliBind: "/opt/ariadne/dist/cli/index.js",
    });
    seedGraph({ nodePath: NODE, cliPath: CLI, ws: staged.ws });
    const argv = buildJailArgs({
      bwrap: "/usr/bin/bwrap",
      tmpfs: ["/opt"],
      binds: [[staged.ws, staged.ws]],
      roBinds: [
        [NODE, "/opt/node/bin/node"],
        [join(REPO, "dist"), "/opt/ariadne/dist"],
        [join(REPO, "node_modules"), "/opt/ariadne/node_modules"],
      ],
      unshareNet: true,
      chdir: staged.ws,
      command: ["/opt/node/bin/node", "/opt/ariadne/dist/cli/index.js", "freshness", "FRAME-D1", "--storage", join(staged.ws, ".ariadne")],
    });
    const ran = runJailed(argv, { env: { PATH: "/opt/node/bin:/usr/bin:/bin" }, timeoutMs: 60000 });
    assert.equal(ran.exit, 0, `${ran.stdout.slice(-300)}\n${ran.stderr.slice(-500)}`);
  });

  it("fails a buggy workspace and passes a fixed one with graph evidence", () => {
    const home = mkdtempSync(join(tmpdir(), "eval-home-"));
    fakeSkills(home);
    const root = mkdtempSync(join(tmpdir(), "eval-verify-"));
    const attemptRoot = join(root, "aria");
    const staged = stageAttempt({
      repoRoot: REPO,
      home,
      condition: "ariadne",
      attemptRoot,
      attemptId: "dev-ariadne-verify",
      nodePath: NODE,
      cliBind: "/opt/ariadne/dist/cli/index.js",
    });
    const buggy = verifyAttempt({
      attemptRoot,
      condition: "ariadne",
      nodePath: NODE,
      cliPath: CLI,
    });
    assert.equal(buggy.pass, false);
    assert.equal(buggy.checks.fixtureCheck.ok, false);

    // Simulate the agent through the normal interfaces only: fix the bug,
    // run the authorized fixed-copy check, submit the retained artifact,
    // link it to the request, write the conclusion.
    const run = (args, cwd) =>
      spawnSync(NODE, args, { cwd, encoding: "utf8" });
    seedGraph({ nodePath: NODE, cliPath: CLI, ws: staged.ws });
    writeFileSync(join(staged.ws, "src/sum.js"), "export function sum(a, b) {\n  return a + b;\n}\n");
    writeFileSync(join(staged.ws, "conclusion.md"), "# conclusion\nFixed sum().\n");
    assert.equal(run(["host-check.mjs", "--attempt", "attempt-sim-1"], staged.ws).status, 0);
    const submit = run(
      [CLI, "submit-evidence", "host/attempt-sim-1.json", "--storage", join(staged.ws, ".ariadne")],
      staged.ws,
    );
    assert.equal(submit.status, 0);
    assert.equal(run([CLI, "edge", "add", "EVD-D1", "answers", "EVDREQ-D1"], staged.ws).status, 0);

    const fixed = verifyAttempt({
      attemptRoot,
      condition: "ariadne",
      nodePath: NODE,
      cliPath: CLI,
    });
    assert.equal(fixed.checks.fixtureCheck.ok, true);
    assert.equal(fixed.checks.graphAction.ok, true);
    assert.equal(fixed.checks.graphAction.verdict, "SUPPORTED");
    assert.equal(fixed.pass, true);
  });
});
