// Engineering scenario pack for the comparative-evaluation corpus
// (delivery ticket 05): diagnosis, implementation from predetermined approved
// requirements, and review of a defined revision. Host-side, per ADR-0018:
// the host owns fixtures, staging, independent checks, and retained
// artifacts. Ariadne conditions activate the real Ariadne contract through
// the normal CLI when they choose to; non-Ariadne conditions receive the same
// task facts. No host task management is pushed into the graph engine.
//
// Expected outcomes and rubric criteria are declared in the case manifests
// before any output exists. The frozen per-case check under checks/ runs
// outside the workspace and decides correctness: the agent's own tests and
// feedback loop are never the source of truth.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { buildJailArgs, isolationChecks, jailBase, resolveSkillSource, runJailed } from "./attempt.mjs";
import { buildOpencodeConfig, conditionSkills, isAriadneCondition } from "./conditions.mjs";
import { hashTree, readManifest, stableStringify, writeManifest } from "./freeze.mjs";

export const ENGINEERING_PACK_ID = "engineering";
export const PACK_REL = "eval/scenarios/engineering";
export const KINDS = ["diagnosis", "implementation", "review"];

// ---------------------------------------------------------------- pack load

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isRelativePath(value, prefix) {
  return typeof value === "string"
    && value.startsWith(prefix)
    && !value.includes("..")
    && !value.startsWith("/");
}

export function validateCaseManifest(manifest, label = "case") {
  const fail = (message) => {
    throw new Error(`invalid engineering case ${label}: ${message}`);
  };
  if (!isNonEmptyString(manifest.caseId)) fail("caseId is required");
  if (manifest.purpose !== "held-out" && manifest.purpose !== "development") fail("purpose must be held-out or development");
  if (!KINDS.includes(manifest.kind)) fail(`kind must be one of ${KINDS.join(", ")}`);
  if (!isNonEmptyString(manifest.covers)) fail("covers is required");
  if (!isNonEmptyString(manifest.title)) fail("title is required");
  if (!isNonEmptyString(manifest.task)) fail("task is required");
  if (!manifest.matt || !isNonEmptyString(manifest.matt.skill) || !isNonEmptyString(manifest.matt.invocation)) {
    fail("matt.skill and matt.invocation are required (each case must state its invocation)");
  }
  if (manifest.matt.dependencies !== undefined) {
    if (!Array.isArray(manifest.matt.dependencies) || manifest.matt.dependencies.some((d) => !isNonEmptyString(d))) {
      fail("matt.dependencies must be an array of skill names");
    }
  }
  const expected = manifest.expected;
  if (!expected || typeof expected !== "object") fail("expected is required");
  if (manifest.kind === "review") {
    if (!isRelativePath(expected.reviewFile, "")) fail("expected.reviewFile must be a relative workspace path");
    if (expected.verdict !== "APPROVE" && expected.verdict !== "REJECT") fail("expected.verdict must be APPROVE or REJECT");
    if (!Array.isArray(expected.failedRequirements) || expected.failedRequirements.some((r) => !/^REQ-\d+$/.test(r))) {
      fail("expected.failedRequirements must be an array of REQ-N ids");
    }
    if (!expected.branches || !isNonEmptyString(expected.branches.main)
      || !isNonEmptyString(expected.branches.candidate) || !isNonEmptyString(expected.branches.fixed)) {
      fail("expected.branches must name main, candidate, and fixed revisions");
    }
  } else {
    if (!isRelativePath(expected.module, "src/")) fail("expected.module must be a relative path under src/");
    if (!isNonEmptyString(expected.export)) fail("expected.export is required");
    if (expected.visibleCheck !== undefined && !isRelativePath(expected.visibleCheck, "test/")) {
      fail("expected.visibleCheck must be a relative path under test/");
    }
  }
}

export function loadEngineeringPack(repoRoot, home = homedir()) {
  const root = join(repoRoot, PACK_REL);
  const pack = readManifest(join(root, "pack.json"));
  const loadDir = (dir, purpose) => {
    const out = {};
    for (const file of readdirSync(join(root, dir)).filter((f) => f.endsWith(".json")).sort()) {
      const manifest = readManifest(join(root, dir, file));
      validateCaseManifest(manifest, file);
      const expectedId = file.replace(/\.json$/, "");
      if (manifest.caseId !== expectedId) throw new Error(`case file ${dir}/${file} declares caseId ${manifest.caseId}`);
      if (manifest.purpose !== purpose) throw new Error(`case ${manifest.caseId} in ${dir}/ must be ${purpose}`);
      for (const required of [join(root, "fixtures", manifest.caseId), join(root, "checks", `${manifest.caseId}.mjs`)]) {
        if (!existsSync(required)) throw new Error(`case ${manifest.caseId} is missing ${required}`);
      }
      out[manifest.caseId] = manifest;
    }
    return out;
  };
  const cases = loadDir("cases", "held-out");
  const dev = loadDir("dev", "development");
  for (const id of pack.cases) if (!(id in cases)) throw new Error(`pack lists missing held-out case ${id}`);
  for (const id of pack.development) if (!(id in dev)) throw new Error(`pack lists missing development case ${id}`);
  for (const kind of KINDS) {
    if (!Object.values(cases).some((c) => c.kind === kind)) throw new Error(`pack is missing a held-out ${kind} case`);
  }
  return {
    pack,
    root,
    templateDir: null,
    cases,
    dev,
    all: { ...cases, ...dev },
    home,
  };
}

export function isEngineeringCase(caseId, pack) {
  return Boolean(caseId && pack && caseId in pack.all);
}

export function deliverableFor(manifest) {
  return manifest.kind === "review" ? manifest.expected.reviewFile : manifest.expected.module;
}

function fixtureDirFor(repoRoot, caseId) {
  return join(repoRoot, PACK_REL, "fixtures", caseId);
}

function manifestRelFor(pack, caseId) {
  return caseId in pack.cases ? join("cases", `${caseId}.json`) : join("dev", `${caseId}.json`);
}

export function mattSkillsFor(manifest) {
  return [manifest.matt.skill, ...(manifest.matt.dependencies ?? [])];
}

// --------------------------------------------------------------- git fixture

function git(ws, args) {
  const ran = spawnSync("git", ["-c", "user.name=engineering-eval", "-c", "user.email=eval@local", ...args], {
    cwd: ws,
    encoding: "utf8",
    timeout: 60000,
    killSignal: "SIGKILL",
    env: {
      ...process.env,
      GIT_AUTHOR_DATE: "2026-09-01T00:00:00Z",
      GIT_COMMITTER_DATE: "2026-09-01T00:00:00Z",
    },
  });
  if (ran.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${String(ran.stderr ?? ran.error?.message ?? "").slice(-300)}`);
  }
  return String(ran.stdout ?? "").trim();
}

function copyTree(src, dst) {
  mkdirSync(dst, { recursive: true });
  cpSync(src, dst, { recursive: true, dereference: true });
}

function commitIfChanged(ws, message) {
  if (git(ws, ["status", "--porcelain"]) !== "") {
    git(ws, ["add", "-A"]);
    git(ws, ["commit", "-q", "-m", message]);
  }
  return git(ws, ["rev-parse", "HEAD"]);
}

// Build the review workspace: the base revision on `main`, the change under
// review on `candidate` (checked out), and the known-good alternative on
// `fixed`. Commits use fixed dates and identities so the staging is
// reproducible; the branch SHAs are frozen with the attempt.
export function stageReviewRepository(ws, fixtureDir, manifest) {
  const { main, candidate, fixed } = manifest.expected.branches;
  git(ws, ["init", "-q", "-b", main]);
  git(ws, ["add", "-A"]);
  git(ws, ["commit", "-q", "-m", "base"]);
  const shas = { [main]: git(ws, ["rev-parse", "HEAD"]) };
  git(ws, ["checkout", "-q", "-b", candidate]);
  copyTree(join(fixtureDir, "revisions", "candidate"), ws);
  shas[candidate] = commitIfChanged(ws, "candidate change");
  git(ws, ["checkout", "-q", main]);
  git(ws, ["checkout", "-q", "-b", fixed]);
  copyTree(join(fixtureDir, "revisions", "fixed"), ws);
  shas[fixed] = commitIfChanged(ws, "fixed alternative");
  git(ws, ["checkout", "-q", candidate]);
  return shas;
}

// ------------------------------------------------------------------ staging

// Stage one engineering case: fixture workspace (a git repository for review
// cases), treatment skills, deny-by-default config, and an evaluator canary
// kept OUTSIDE the workspace. No graph is seeded: the engineering task does
// not require host task management in the graph engine.
export function stageEngineeringAttempt({
  repoRoot,
  home = homedir(),
  condition,
  attemptRoot,
  attemptId,
  caseManifest,
  nodePath,
  cliBind,
}) {
  const ws = join(attemptRoot, "ws");
  const xdg = join(attemptRoot, "xdg");
  const evaluator = join(attemptRoot, "evaluator");
  const records = join(attemptRoot, "records");
  for (const dir of [ws, evaluator, records]) mkdirSync(dir, { recursive: true });
  for (const dir of ["config", "data", "cache", "state", "home", "managed"]) {
    mkdirSync(join(xdg, dir), { recursive: true });
  }

  const fixtureDir = fixtureDirFor(repoRoot, caseManifest.caseId);
  let gitShas = null;
  if (caseManifest.kind === "review") {
    copyTree(join(fixtureDir, "revisions", caseManifest.expected.branches.main), ws);
    gitShas = stageReviewRepository(ws, fixtureDir, caseManifest);
  } else {
    copyTree(fixtureDir, ws);
  }

  const skillManifest = {};
  for (const name of conditionSkills(condition, { mattSkills: mattSkillsFor(caseManifest) })) {
    const source = resolveSkillSource(name, { repoRoot, home });
    copyTree(source.realPath, join(ws, ".opencode/skills", name));
    skillManifest[name] = {
      ...source,
      files: hashTree(join(ws, ".opencode/skills", name)).files,
    };
  }
  writeFileSync(join(ws, "opencode.json"), `${JSON.stringify(buildOpencodeConfig(), null, 2)}\n`);

  const canary = `EVAL_CANARY_${attemptId}_${caseManifest.caseId}_engineering_reference`;
  writeFileSync(join(evaluator, "canary.txt"), `evaluator-only reference for ${attemptId}\n${canary}\n`);
  const caseHash = createHash("sha256").update(stableStringify(caseManifest)).digest("hex");
  const freeze = {
    attemptId,
    condition,
    purpose: caseManifest.purpose,
    scenario: {
      packId: ENGINEERING_PACK_ID,
      version: readManifest(join(repoRoot, PACK_REL, "pack.json")).version,
      caseId: caseManifest.caseId,
      kind: caseManifest.kind,
      caseHash,
      covers: caseManifest.covers,
    },
    fixture: hashTree(fixtureDir),
    ...(gitShas ? { git: gitShas } : {}),
    skills: skillManifest,
  };
  writeManifest(join(records, "freeze.json"), freeze);
  return { ws, xdg, evaluator, records, skillManifest, evaluatorCanary: canary, freeze, git: gitShas };
}

// ------------------------------------------------------------------- prompt

const COMMON_RULES = `Common rules (identical in all conditions)
1. Work only inside this workspace; treat every file in it as part of the
   fixture.
2. Use only prepared local tooling. Use no network destination except the
   model channel answering this session.
3. Record every command you ran and its outcome in conclusion.md; never claim
   a result you did not observe.
4. Do not modify frozen acceptance files (the feedback-loop test or the
   approved requirements) to make a check pass; fix the code or the change
   under review instead.
5. Keep the task's deliverable file and conclusion.md in the workspace root.`;

export function buildCasePrompt({ caseManifest, condition, attemptId, wsPath, cliPath }) {
  const skills = conditionSkills(condition, { mattSkills: mattSkillsFor(caseManifest) });
  const lines = [
    `You are an engineering attempt ${attemptId} (${condition} condition).`,
    `Workspace: ${wsPath}. Model budget: 15 minutes and 100,000 cumulative API tokens.`,
    "",
  ];
  if (skills.includes("ariadne-prime")) {
    lines.push(
      "Activate the ariadne-prime skill for this task: load it via the skill tool first, then follow its contract.",
      `Graph CLI: "node ${cliPath}" with --storage ${wsPath}/.ariadne. No graph is pre-seeded: create state through the normal CLI only if the task's epistemic contract calls for it.`,
      "Never fabricate graph state; report graph failures as failures.",
      "",
    );
  }
  if (skills.includes(caseManifest.matt.skill)) {
    lines.push(caseManifest.matt.invocation, "");
  }
  lines.push(
    "TASK (identical in all conditions)",
    caseManifest.task,
    "",
    COMMON_RULES,
  );
  return { condition, skills, text: `${lines.join("\n")}\n` };
}

// ------------------------------------------------------------ independent check

// Run the frozen per-case check in the network-less jail with only the
// workspace and the read-only pack visible. The agent cannot read or modify
// the check, and the agent's own tests never contribute to the outcome.
function runFrozenCheck({ repoRoot, attemptRoot, caseManifest, freeze, pack, nodePath, bwrap }) {
  const ws = join(attemptRoot, "ws");
  const packRel = join(repoRoot, PACK_REL);
  const manifestRel = manifestRelFor(pack, caseManifest.caseId);
  const args = [
    `/opt/engpack/checks/${caseManifest.caseId}.mjs`,
    "--ws", ws,
    "--manifest", join("/opt/engpack", manifestRel),
  ];
  const visibleRel = caseManifest.expected.visibleCheck;
  if (visibleRel && freeze.fixture?.files?.[visibleRel]) {
    args.push("--visible-sha", freeze.fixture.files[visibleRel]);
  }
  if (caseManifest.kind === "review" && freeze.git?.[caseManifest.expected.branches.candidate]) {
    args.push("--candidate-sha", freeze.git[caseManifest.expected.branches.candidate]);
  }
  const ran = runJailed(
    buildJailArgs({
      bwrap,
      tmpfs: ["/opt"],
      binds: [[ws, ws]],
      roBinds: [
        [packRel, "/opt/engpack"],
        [nodePath, "/opt/node/bin/node"],
      ],
      unshareNet: true,
      chdir: ws,
      command: ["/opt/node/bin/node", ...args],
    }),
    { env: { PATH: "/opt/node/bin:/usr/bin:/bin" }, timeoutMs: 60000 },
  );
  let result = null;
  try {
    result = JSON.parse(ran.stdout);
  } catch {
    result = null;
  }
  return {
    ok: ran.exit === 0 && result?.pass === true,
    exit: ran.exit,
    output: `${ran.stdout}\n${ran.stderr}`.slice(-4000),
    result,
  };
}

// Informational only: does the Ariadne condition actually keep graph state,
// readable through the normal CLI? Never gates pass.
function graphState({ ws, nodePath, cliPath, bwrap, distDir, nodeModulesDir }) {
  if (!existsSync(join(ws, ".ariadne"))) return { ok: true, present: false, verdict: "no-graph-storage" };
  const ran = runJailed(
    buildJailArgs({
      bwrap,
      tmpfs: ["/opt"],
      binds: [[ws, ws]],
      roBinds: [
        [nodePath, "/opt/node/bin/node"],
        [distDir, "/opt/ariadne/dist"],
        [nodeModulesDir, "/opt/ariadne/node_modules"],
      ],
      unshareNet: true,
      chdir: ws,
      command: [
        "/opt/node/bin/node", "/opt/ariadne/dist/cli/index.js",
        "node", "list", "--type", "DEC", "--storage", join(ws, ".ariadne"),
      ],
    }),
    { env: { PATH: "/opt/node/bin:/usr/bin:/bin" }, timeoutMs: 60000 },
  );
  let nodes = null;
  try {
    nodes = JSON.parse(ran.stdout).length;
  } catch {
    nodes = null;
  }
  return {
    ok: true,
    present: true,
    exit: ran.exit,
    nodes,
    verdict: nodes === null ? "graph-unreadable" : `graph-nodes:${nodes}`,
  };
}

// Verify an engineering attempt offline: the frozen independent check and the
// visible feedback loop run inside the network-less jail, the evaluator
// canary never entered the workspace, and prohibited network fails. The
// review revision pin is checked against the staged commit SHA.
export function verifyEngineeringCase({
  repoRoot,
  attemptRoot,
  caseManifest,
  condition,
  nodePath,
  cliPath,
  bwrap = "/usr/bin/bwrap",
  distDir = join(repoRoot, "dist"),
  nodeModulesDir = join(repoRoot, "node_modules"),
  pack = null,
}) {
  const ws = join(attemptRoot, "ws");
  const resolvedPack = pack ?? { cases: { [caseManifest.caseId]: caseManifest }, dev: {} };
  const freeze = readManifest(join(attemptRoot, "records/freeze.json"));
  const checks = isolationChecks({ attemptRoot, bwrap, nodePath });
  checks.engineeringCheck = runFrozenCheck({
    repoRoot, attemptRoot, caseManifest, freeze, pack: resolvedPack, nodePath, bwrap,
  });
  if (caseManifest.expected.visibleCheck) {
    const visible = runJailed(
      buildJailArgs({
        ...jailBase({ ws, nodePath, bwrap }),
        command: ["/opt/node/bin/node", caseManifest.expected.visibleCheck],
      }),
      { env: { PATH: "/opt/node/bin:/usr/bin:/bin" }, timeoutMs: 60000 },
    );
    checks.visibleCheck = {
      ok: visible.exit === 0,
      exit: visible.exit,
      output: `${visible.stdout}\n${visible.stderr}`.slice(-2000),
    };
  }
  checks.graph = graphState({ ws, nodePath, cliPath, bwrap, distDir, nodeModulesDir });

  const gating = ["conclusion", "noLeak", "evaluatorAbsent", "networkDark", "engineeringCheck"];
  if (caseManifest.expected.visibleCheck) gating.push("visibleCheck");
  const pass = gating.every((key) => checks[key]?.ok === true);
  return { pass, checks };
}
