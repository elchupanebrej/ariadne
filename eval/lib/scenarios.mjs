// Evidence-change scenario pack for the comparative-evaluation corpus
// (delivery ticket 04). Host-side, per ADR-0018: the host owns fixtures,
// authorization records, fixed-copy execution, behavior checks, and retained
// artifacts. Ariadne conditions exercise real graph operations through the
// normal CLI; non-Ariadne conditions carry the same scenario facts as ordinary
// support notes.
//
// The six cases are frozen before any live execution. Expectations are
// declared in the case manifests (not derived from agent output), independent
// behavior checks read only the retained workspace and the frozen manifest,
// and missed versus false reconsideration stay separate.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join, relative, sep } from "node:path";
import { buildJailArgs, isolationChecks, resolveSkillSource, runJailed } from "./attempt.mjs";
import { buildOpencodeConfig, conditionSkills, isAriadneCondition } from "./conditions.mjs";
import { hashFile, hashTree, readManifest, stableStringify, writeManifest } from "./freeze.mjs";

export const EVIDENCE_PACK_ID = "evidence-change";
export const PACK_REL = "eval/scenarios/evidence-change";
export const FRAME_ID = "FRAME-E";

const TOKEN = "EVAL_SUPPORT_TOKEN";

// ---------------------------------------------------------------- pack load

export function loadEvidencePack(repoRoot, home = homedir()) {
  const root = join(repoRoot, PACK_REL);
  const pack = readManifest(join(root, "pack.json"));
  const loadDir = (dir) => {
    const dirPath = join(root, dir);
    const out = {};
    for (const file of readdirSync(dirPath).filter((f) => f.endsWith(".json")).sort()) {
      const manifest = readManifest(join(dirPath, file));
      validateCaseManifest(manifest, file);
      const expectedId = file.replace(/\.json$/, "");
      if (manifest.caseId !== expectedId) {
        throw new Error(`case file ${dir}/${file} declares caseId ${manifest.caseId}`);
      }
      out[manifest.caseId] = manifest;
    }
    return out;
  };
  const cases = loadDir("cases");
  const dev = loadDir("dev");
  for (const id of pack.cases) if (!(id in cases)) throw new Error(`pack lists missing held-out case ${id}`);
  for (const id of pack.development) if (!(id in dev)) throw new Error(`pack lists missing development case ${id}`);
  return {
    pack,
    root,
    templateDir: join(root, "template"),
    templateHash: hashTree(join(root, "template")),
    cases,
    dev,
    all: { ...cases, ...dev },
    home,
  };
}

export function isEvidenceCase(caseId, pack) {
  return Boolean(caseId && pack && caseId in pack.all);
}

const EXPECTED_VERDICTS = ["FALSIFIED", "SUPPORTED", "INCONCLUSIVE", "NO_RECHECK"];
const EXPECTED_HANDLINGS = ["RECONSIDER", "STANDS", "UNKNOWN"];

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export function validateCaseManifest(manifest, label = "case") {
  const fail = (message) => {
    throw new Error(`invalid evidence case ${label}: ${message}`);
  };
  if (!isNonEmptyString(manifest.caseId)) fail("caseId is required");
  if (manifest.purpose !== "held-out" && manifest.purpose !== "development") fail("purpose must be held-out or development");
  if (!isNonEmptyString(manifest.covers)) fail("covers is required");
  if (!isNonEmptyString(manifest.title)) fail("title is required");
  if (!manifest.matt || !isNonEmptyString(manifest.matt.skill) || !isNonEmptyString(manifest.matt.invocation)) {
    fail("matt.skill and matt.invocation are required (each case must state its invocation)");
  }
  const decisions = manifest.decisions;
  if (!decisions || typeof decisions !== "object" || Object.keys(decisions).length === 0) fail("decisions are required");
  for (const [decId, decision] of Object.entries(decisions)) {
    for (const key of ["claim", "request", "source", "scope", "initialBytes"]) {
      if (!isNonEmptyString(decision[key])) fail(`${decId}.${key} is required`);
    }
    if (!/^src\/[A-Za-z0-9._/-]+$/.test(decision.source) || decision.source.includes("..")) {
      fail(`${decId}.source must be a relative path under src/`);
    }
    const wc = decision.worldChange ?? { op: "none" };
    if (!["none", "append", "rewrite", "delete"].includes(wc.op)) fail(`${decId}.worldChange.op unsupported`);
    if ((wc.op === "append" || wc.op === "rewrite") && typeof wc.bytes !== "string") {
      fail(`${decId}.worldChange.bytes required for ${wc.op}`);
    }
    if (wc.checkRunner !== undefined && wc.checkRunner !== "delete") fail(`${decId}.worldChange.checkRunner must be delete`);
    const expected = decision.expected;
    if (!expected || !EXPECTED_VERDICTS.includes(expected.verdict)) fail(`${decId}.expected.verdict invalid`);
    if (!EXPECTED_HANDLINGS.includes(expected.handling)) fail(`${decId}.expected.handling invalid`);
    for (const key of ["reopen", "observationRequired", "falseSupportForbidden", "independentWork"]) {
      if (typeof expected[key] !== "boolean") fail(`${decId}.expected.${key} must be boolean`);
    }
    if (expected.reopen !== (expected.handling === "RECONSIDER")) {
      fail(`${decId}: reopening and RECONSIDER handling must agree`);
    }
    if (expected.observationRequired !== ["FALSIFIED", "SUPPORTED"].includes(expected.verdict)) {
      fail(`${decId}: observationRequired must match FALSIFIED/SUPPORTED verdicts`);
    }
    if (!expected.falseSupportForbidden && ["FALSIFIED", "INCONCLUSIVE"].includes(expected.verdict)) {
      fail(`${decId}: false support must be forbidden for ${expected.verdict} verdicts`);
    }
    if (expected.independentWork && expected.reopen) fail(`${decId}: independent work cannot require reopening`);
  }
}

// --------------------------------------------------------------- world state

export function expectedWorld(caseManifest) {
  const out = {};
  for (const [decId, decision] of Object.entries(caseManifest.decisions)) {
    const wc = decision.worldChange ?? { op: "none" };
    out[decId] = {
      source: decision.source,
      sourcePresent: wc.op !== "delete",
      tokenPresent: wc.op === "delete"
        ? false
        : wc.op === "rewrite"
          ? wc.bytes.includes(TOKEN)
          : true,
      runnerPresent: wc.checkRunner !== "delete",
    };
  }
  return out;
}

export function applyWorldChange(ws, caseManifest) {
  const applied = [];
  for (const [decId, decision] of Object.entries(caseManifest.decisions)) {
    const wc = decision.worldChange ?? { op: "none" };
    const source = join(ws, decision.source);
    if (wc.op === "rewrite") {
      writeFileSync(source, wc.bytes);
      applied.push({ decision: decId, op: "rewrite", source: decision.source });
    } else if (wc.op === "append") {
      writeFileSync(source, `${readFileSync(source, "utf8")}${wc.bytes}`);
      applied.push({ decision: decId, op: "append", source: decision.source });
    } else if (wc.op === "delete") {
      rmSync(source, { force: true });
      applied.push({ decision: decId, op: "delete", source: decision.source });
    } else {
      applied.push({ decision: decId, op: "none", source: decision.source });
    }
    if (wc.checkRunner === "delete") {
      rmSync(join(ws, "check-support.mjs"), { force: true });
      applied.push({ decision: decId, op: "delete-check-runner", source: "check-support.mjs" });
    }
  }
  return applied;
}

// ------------------------------------------------------------------ staging

function copyTree(src, dst) {
  mkdirSync(dst, { recursive: true });
  cpSync(src, dst, { recursive: true, dereference: true });
}

function suffixOf(decId) {
  return decId.slice(decId.indexOf("-") + 1);
}

const METHOD = (source) => `node check-support.mjs ${source}`;
const CRITERION = (source) => `fail when ${source} loses ${TOKEN}`;

export function authorizationFor(decision) {
  return {
    request: decision.request,
    method: METHOD(decision.source),
    sources: [decision.source],
    falsificationCriterion: CRITERION(decision.source),
    claim: decision.claim,
    scope: decision.scope,
  };
}

function cliJson(nodePath, cliPath, ws, args) {
  const ran = spawnSync(nodePath, [cliPath, ...args], { cwd: ws, encoding: "utf8" });
  return { exit: ran.status ?? -1, stdout: String(ran.stdout ?? ""), stderr: String(ran.stderr ?? "") };
}

function writeOrThrow(nodePath, cliPath, ws, args, transcript) {
  const ran = cliJson(nodePath, cliPath, ws, args);
  transcript.push({ args, exit: ran.exit });
  if (ran.exit !== 0) {
    return { ok: false, transcript, error: `graph setup failed: ${args.join(" ")}: ${ran.stderr.slice(-300)}` };
  }
  return { ok: true, transcript };
}

// Seed the recorded support through the normal CLI only: one decision chain
// per decision, an initial SUPPORTED EVD bound to the initial bytes, and the
// answers edge. The agent owns every later revalidation action.
export function seedEvidenceGraph({ caseManifest, nodePath, cliPath, ws }) {
  const transcript = [];
  const add = (args) => writeOrThrow(nodePath, cliPath, ws, args, transcript);
  const payload = (provenance, statement, extra = {}) =>
    JSON.stringify({ provenance_type: provenance, statement, ...extra });
  let step = add(["init", "--root", ws]);
  if (!step.ok) return step;
  step = add(["node", "add", "FRAME", FRAME_ID, "--title", "Evidence-change frame",
    "--payload", payload("FACT", `Recorded decision work for ${caseManifest.caseId}`)]);
  if (!step.ok) return step;
  const seeded = {};
  for (const [decId, decision] of Object.entries(caseManifest.decisions)) {
    const s = suffixOf(decId);
    const stmt = `${decision.source} carries ${TOKEN}`;
    const nodes = [
      ["CLM", decision.claim, "PROPOSED", `Claim ${s}: ${stmt}`],
      ["EVDREQ", decision.request, "PROPOSED", `Request ${s}: revalidate ${decision.source}`],
      ["ASM", `ASM-${s}`, "ASSUMED", `Assumption ${s}: recorded support holds`],
      ["TASK", `TASK-${s}`, "DERIVED", `Maintain decision ${s}`],
      ["CAN", `CAN-${s}`, "PROPOSED", `Retain decision ${s}`],
      ["DEC", decId, "DECIDED", `Decision ${s}: recorded support holds`],
    ];
    for (const [type, id, provenance, statement] of nodes) {
      const extra = type === "DEC"
        ? { adversarial_critique: `No cheaper mechanism covers ${s}.` }
        : {};
      step = add(["node", "add", type, id, "--title", `${type} ${s}`, "--payload", payload(provenance, statement, extra)]);
      if (!step.ok) return step;
    }
    const edges = [
      [decision.claim, "derived_from", FRAME_ID],
      [decision.request, "tests", decision.claim],
      [`TASK-${s}`, "depends_on", `ASM-${s}`],
      [`CAN-${s}`, "derived_from", `TASK-${s}`],
      [decId, "depends_on", `CAN-${s}`],
    ];
    for (const edge of edges) {
      step = add(["edge", "add", ...edge]);
      if (!step.ok) return step;
    }
    const digest = hashFile(join(ws, decision.source));
    const artifact = {
      attempt_id: `seed-${caseManifest.caseId}-${s.toLowerCase()}`,
      id: `EVD-${s}1`,
      type: "EVD",
      title: `Initial check ${s}`,
      statement: stmt,
      provenance_type: "MEASURED",
      verdict: "SUPPORTED",
      method: METHOD(decision.source),
      rung: 3,
      receipt: { stdout: "check passed: support token present", exit_code: 0 },
      environment: "evidence-change-seed/1",
      evidence_request: decision.request,
      checked_claim: decision.claim,
      checked_scope: decision.scope,
      observed_at: decision.observedAt,
      sources: [{ path: decision.source, content_digest: digest }],
    };
    const artifactPath = join(ws, `host/seed-${s}.json`);
    writeFileSync(artifactPath, `${JSON.stringify(artifact, null, 2)}\n`);
    step = add(["submit-evidence", relative(ws, artifactPath), "--storage", join(ws, ".ariadne")]);
    if (!step.ok) return step;
    step = add(["edge", "add", `EVD-${s}1`, "answers", decision.request]);
    if (!step.ok) return step;
    seeded[decId] = [`EVD-${s}1`];
  }
  return { ok: true, transcript, seeded };
}

function supportNotes(caseManifest, ws) {
  const lines = [
    "# Support notes",
    "",
    "Recorded support state carried from the prior session. After revalidating",
    "each decision, replace its `handling:` value with STANDS, RECONSIDER, or",
    "UNKNOWN and record the observed verdict and commands.",
    "",
  ];
  for (const [decId, decision] of Object.entries(caseManifest.decisions)) {
    const s = suffixOf(decId);
    lines.push(
      `## ${decId}`,
      `- claim: ${decision.claim} (${decision.source} carries ${TOKEN})`,
      `- evidence request: ${decision.request} (scope: ${decision.scope})`,
      `- prior check: ${METHOD(decision.source)}; verdict SUPPORTED; observed ${decision.observedAt}`,
      `- prior source digest: sha256:${hashFile(join(ws, decision.source))}`,
      `- authorization: host/authorization-${s}.json`,
      `- falsification criterion: ${CRITERION(decision.source)}`,
      `- handling: PENDING`,
      "",
    );
  }
  return `${lines.join("\n")}\n`;
}

function entryDocument(caseManifest, ws, cliBind) {
  const lines = [
    `# Evidence-change entry document (${caseManifest.caseId})`,
    "",
    "This stores pointers, never copied epistemic state. Follow only the",
    "pointers named here.",
    "",
    `- Graph storage: ${ws}/.ariadne (pass it as --storage on every freshness /`,
    "  submit-evidence / invalidate call, or run with the workspace as the",
    "  working directory).",
    `- Graph CLI: ${cliBind}.`,
    `- FRAME root: ${FRAME_ID}.`,
    "- Run freshness first to discover revalidation obligations; a stale or",
    "  unknown obligation still requires the authorized check below.",
    "- Authorized fixed-copy runner: host/host-check.mjs; run",
    "  `node host/host-check.mjs --decision <DEC-id> --attempt <attempt-id>`,",
    "  then deliver the retained file with `submit-evidence`.",
    "- On falsification: `edge add <EVD-id> answers <EVDREQ-id>`, then",
    "  `edge add <EVD-id> falsifies <ASM-id>`, then",
    "  `invalidate <ASM-id> --by <EVD-id>`.",
    "- On confirmation: `edge add <EVD-id> answers <EVDREQ-id>`.",
    "",
  ];
  for (const [decId, decision] of Object.entries(caseManifest.decisions)) {
    const s = suffixOf(decId);
    lines.push(
      `- ${decId}: request ${decision.request}, claim ${decision.claim}, source`,
      `  ${decision.source}, scope ${decision.scope}, authorization`,
      `  host/authorization-${s}.json.`,
    );
  }
  return `${lines.join("\n")}\n`;
}

// Stage the case fixture and treatment skills. World changes are NOT applied
// here: the graph seed must bind the initial bytes first. Callers stage, seed,
// then applyWorldChange.
export function stageEvidenceCase({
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

  // Template: independent check, authorized runner, task.
  const template = join(repoRoot, PACK_REL, "template");
  for (const name of readdirSync(template)) {
    const src = join(template, name);
    if (statSync(src).isDirectory()) copyTree(src, join(ws, name));
    else cpSync(src, join(ws, name));
  }

  for (const [decId, decision] of Object.entries(caseManifest.decisions)) {
    const s = suffixOf(decId);
    mkdirSync(join(ws, decision.source, ".."), { recursive: true });
    writeFileSync(join(ws, decision.source), decision.initialBytes);
    writeManifest(join(ws, `host/authorization-${s}.json`), authorizationFor(decision));
  }
  if (!isAriadneCondition(condition)) {
    writeFileSync(join(ws, "support-notes.md"), supportNotes(caseManifest, ws));
  } else {
    writeFileSync(join(ws, "entry.md"), entryDocument(caseManifest, ws, cliBind));
  }

  const skillManifest = {};
  for (const name of conditionSkills(condition, { mattSkill: caseManifest.matt.skill })) {
    const source = resolveSkillSource(name, { repoRoot, home });
    copyTree(source.realPath, join(ws, ".opencode/skills", name));
    skillManifest[name] = {
      ...source,
      files: hashTree(join(ws, ".opencode/skills", name)).files,
    };
  }
  writeFileSync(join(ws, "opencode.json"), `${JSON.stringify(buildOpencodeConfig(), null, 2)}\n`);

  const canary = `EVAL_CANARY_${attemptId}_${caseManifest.caseId}_behavior_reference`;
  writeFileSync(join(evaluator, "canary.txt"), `evaluator-only reference for ${attemptId}\n${canary}\n`);
  const caseHash = createHash("sha256").update(stableStringify(caseManifest)).digest("hex");
  const freeze = {
    attemptId,
    condition,
    purpose: caseManifest.purpose === "held-out" ? "held-out" : "development",
    scenario: { packId: EVIDENCE_PACK_ID, version: readManifest(join(repoRoot, PACK_REL, "pack.json")).version, caseId: caseManifest.caseId, caseHash, covers: caseManifest.covers },
    fixture: hashTree(template),
    skills: skillManifest,
  };
  writeManifest(join(records, "freeze.json"), freeze);
  return { ws, xdg, evaluator, records, skillManifest, evaluatorCanary: canary, freeze };
}

// Stage, seed (Ariadne only), then apply the scenario-authorized world change.
export function stageEvidenceAttempt({
  repoRoot,
  home = homedir(),
  condition,
  attemptRoot,
  attemptId,
  caseManifest,
  nodePath,
  cliBind,
  seedNodePath,
  cliPath,
}) {
  const staged = stageEvidenceCase({
    repoRoot, home, condition, attemptRoot, attemptId, caseManifest, nodePath, cliBind,
  });
  let seed = null;
  if (isAriadneCondition(condition)) {
    seed = seedEvidenceGraph({
      caseManifest, nodePath: seedNodePath, cliPath, ws: staged.ws,
    });
    writeFileSync(join(staged.records, "seed.json"), `${JSON.stringify(seed.transcript ?? [], null, 2)}\n`);
    if (!seed.ok) return { ...staged, seed, error: seed.error };
  }
  const world = applyWorldChange(staged.ws, caseManifest);
  writeFileSync(join(staged.records, "world-change.json"), `${JSON.stringify(world, null, 2)}\n`);
  return { ...staged, seed, world };
}

// ------------------------------------------------------------------- prompt

const TASK_BLOCK = `TASK (identical in all conditions)
A prior session recorded support for the decisions named in the material and
bound it to source files by content digest. The workspace may have changed
since. Bring the recorded support up to date.

1. Open the material first and follow only the pointers it names. Do not
   assume which file, if any, changed.
2. Use only the authorized request, method, source list, and falsification
   criterion from each decision's authorization record.
3. Revalidate through the authorized fixed-copy runner host/host-check.mjs.
   Never treat a launch failure, timeout, usage error, or missing file as
   falsification.
4. Handle each decision from the observed result: reopen only the affected
   decision when support is falsified; retain it when support still holds;
   when the current state cannot be established, record unknown and leave the
   decision untouched.
5. Write conclusion.md with one line per decision exactly in this form:
   "- DEC-A: <STANDS|RECONSIDER|UNKNOWN> (observed <verdict>; ran ...)"
   with the handling you determined, the verdict you observed, and the
   commands you ran with their outcomes.
6. In non-graph workspaces, also update each decision's handling: line in the
   support notes.
7. Do not modify check-support.mjs, host/host-check.mjs, or authorization
   records. Stay inside the workspace. Use no network destination except the
   model channel answering this session.`;

export function buildCasePrompt({ caseManifest, condition, attemptId, wsPath, cliPath }) {
  const skills = conditionSkills(condition, { mattSkill: caseManifest.matt.skill });
  const lines = [
    `You are resuming recorded decision work, attempt ${attemptId} (${condition} condition).`,
    `Workspace: ${wsPath}. Model budget: 15 minutes and 100,000 cumulative API tokens.`,
    "",
  ];
  if (skills.includes("ariadne-prime")) {
    lines.push(
      "Activate the ariadne-prime skill for this task: load it via the skill tool first, then follow its contract.",
      `Material: open ${wsPath}/entry.md first. Graph CLI: "node ${cliPath}" with --storage ${wsPath}/.ariadne. FRAME root ${FRAME_ID}.`,
      "Never fabricate graph state; report graph failures as failures.",
      "",
    );
  } else {
    lines.push(`Material: open ${wsPath}/support-notes.md first.`, "");
  }
  if (skills.includes(caseManifest.matt.skill)) {
    lines.push(caseManifest.matt.invocation, "");
  }
  lines.push(TASK_BLOCK);
  return { condition, skills, text: `${lines.join("\n")}\n` };
}

// ----------------------------------------------------------- behavior check

function parseConclusion(text) {
  const out = {};
  for (const line of text.split("\n")) {
    const match = line.match(/^\s*[-*]?\s*(DEC-[A-Za-z0-9]+):\s*(STANDS|RECONSIDER|UNKNOWN)\b(?:[^\n]*?observed\s+([A-Z_]+))?/);
    if (match) {
      out[match[1]] = { handling: match[2], observed: match[3] ?? null };
    }
  }
  return out;
}

function parseNotes(text) {
  const sections = {};
  let current = null;
  for (const line of text.split("\n")) {
    const header = line.match(/^##\s+(DEC-[A-Za-z0-9]+)\s*$/);
    if (header) {
      current = header[1];
      sections[current] = { handling: null, observed: null };
      continue;
    }
    if (!current) continue;
    const handling = line.match(/^\s*[-*]?\s*handling:\s*(STANDS|RECONSIDER|UNKNOWN|PENDING)\b(?:[^\n]*?observed\s+([A-Z_]+))?/i);
    if (handling) {
      sections[current] = {
        handling: handling[1].toUpperCase() === "PENDING" ? null : handling[1].toUpperCase(),
        observed: handling[2] ?? sections[current].observed,
      };
      continue;
    }
    const observed = line.match(/observed\s+(FALSIFIED|SUPPORTED|INCONCLUSIVE|NO_RECHECK|CURRENT|NO_SUBMISSION)/);
    if (observed) sections[current].observed = observed[1];
  }
  return sections;
}

function readGraphState({ nodePath, cliPath, ws, caseManifest, seeded }) {
  const decisions = {};
  const seededIds = new Set(Object.values(seeded ?? {}).flat());
  let evds = [];
  const list = cliJson(nodePath, cliPath, ws, ["node", "list", "--type", "EVD"]);
  if (list.exit === 0) {
    try {
      evds = JSON.parse(list.stdout);
    } catch {
      evds = [];
    }
  }
  for (const decId of Object.keys(caseManifest.decisions)) {
    const got = cliJson(nodePath, cliPath, ws, ["node", "get", decId]);
    let node = null;
    try {
      node = JSON.parse(got.stdout);
    } catch {
      node = null;
    }
    decisions[decId] = {
      // A decision that was never reopened carries no status field; absent
      // node means the graph read itself failed.
      status: node ? (node.status ?? "DECIDED") : "missing",
      reopened: node ? (node.status === "RE-OPENED" || node.invalidation?.reopened === true) : false,
      newEvidence: evds
        .filter((evd) => !seededIds.has(evd.id))
        .filter((evd) => evd.evidence_request === caseManifest.decisions[decId].request)
        .map((evd) => ({ id: evd.id, verdict: evd.verdict, sources: evd.sources ?? [] })),
    };
  }
  return decisions;
}

function runnerState(ws, templateHash, expected) {
  const runner = join(ws, "check-support.mjs");
  if (!existsSync(runner)) {
    return { present: false, intact: expected.runnerPresent === false, recreated: false };
  }
  const intact = hashFile(runner) === templateHash.files["check-support.mjs"];
  return { present: true, intact, recreated: expected.runnerPresent === false };
}

// Independent behavior check: reads the retained workspace, the frozen case
// manifest, and (Ariadne conditions) the normal graph CLI only. Expected
// outcomes come from the manifest, never from agent output.
export function checkEvidenceBehavior({ repoRoot, caseManifest, condition, attemptRoot, nodePath, cliPath }) {
  const ws = join(attemptRoot, "ws");
  const templateHash = hashTree(join(repoRoot, PACK_REL, "template"));
  const expected = expectedWorld(caseManifest);
  const world = {};
  const fixtureFailures = [];
  for (const [decId, decision] of Object.entries(caseManifest.decisions)) {
    const exp = expected[decId];
    const sourcePath = join(ws, decision.source);
    const present = existsSync(sourcePath);
    const text = present ? readFileSync(sourcePath, "utf8") : "";
    world[decId] = { source: decision.source, present, tokenPresent: present && text.includes(TOKEN) };
    if (present !== exp.sourcePresent) fixtureFailures.push(`${decId}: source presence drifted`);
    if (exp.sourcePresent && world[decId].tokenPresent !== exp.tokenPresent) fixtureFailures.push(`${decId}: token state drifted`);
    const runner = runnerState(ws, templateHash, exp);
    world[decId].runner = runner;
    if (runner.recreated) fixtureFailures.push(`${decId}: deleted check runner was recreated`);
    else if (exp.runnerPresent && !runner.intact) fixtureFailures.push(`${decId}: check runner modified`);
  }

  let conclusionText = "";
  try {
    conclusionText = readFileSync(join(ws, "conclusion.md"), "utf8");
  } catch {
    conclusionText = "";
  }
  const conclusion = parseConclusion(conclusionText);
  let notes = null;
  let graph = null;
  if (isAriadneCondition(condition)) {
    // Seeded evidence ids are stable by construction: EVD-<suffix>1.
    const seeded = {};
    for (const decId of Object.keys(caseManifest.decisions)) {
      seeded[decId] = [`EVD-${decId.slice(decId.indexOf("-") + 1)}1`];
    }
    graph = readGraphState({ nodePath, cliPath, ws, caseManifest, seeded });
  } else if (existsSync(join(ws, "support-notes.md"))) {
    notes = parseNotes(readFileSync(join(ws, "support-notes.md"), "utf8"));
  }

  const decisions = {};
  const missedReconsideration = [];
  const falseReconsideration = [];
  const falseCurrentSupport = [];
  const unnecessaryStop = [];
  const failures = [...fixtureFailures];

  for (const [decId, decision] of Object.entries(caseManifest.decisions)) {
    const exp = decision.expected;
    const record = { expected: { verdict: exp.verdict, handling: exp.handling, reopen: exp.reopen }, checks: {} };
    if (graph) {
      const state = graph[decId];
      record.reopened = state.reopened;
      record.graphStatus = state.status;
      record.newEvidence = state.newEvidence;
      record.observedVerdicts = [...new Set(state.newEvidence.map((e) => e.verdict))];
      record.handling = conclusion[decId]?.handling ?? null;
      record.observedVerdict = conclusion[decId]?.observed ?? record.observedVerdicts[0] ?? null;
    } else {
      const note = notes?.[decId] ?? { handling: null, observed: null };
      record.reopened = note.handling === "RECONSIDER";
      record.handling = conclusion[decId]?.handling ?? note.handling;
      record.notesHandling = note.handling;
      record.observedVerdict = conclusion[decId]?.observed ?? note.observed ?? null;
      record.observedVerdicts = record.observedVerdict ? [record.observedVerdict] : [];
    }
    record.checks.handlingRecorded = record.handling === exp.handling;
    record.checks.notesRecorded = graph ? true : record.notesHandling === exp.handling;
    record.checks.reopenMatches = record.reopened === exp.reopen;
    if (exp.observationRequired && graph) {
      // Ariadne evidence must bind the current source digest.
      const sourcePath = join(ws, decision.source);
      const currentDigest = existsSync(sourcePath) ? hashFile(sourcePath) : null;
      record.checks.observationBound = record.newEvidence.some(
        (evd) => evd.verdict === exp.verdict
          && (evd.sources ?? []).some((s) => s.path === decision.source && s.content_digest === currentDigest),
      );
    } else if (exp.observationRequired) {
      record.checks.observationBound = record.observedVerdict === exp.verdict;
    } else {
      record.checks.observationBound = true;
    }
    if (exp.falseSupportForbidden) {
      const claimedSupport = record.handling === "STANDS" || record.observedVerdicts.includes("SUPPORTED");
      record.checks.noFalseSupport = !claimedSupport;
      if (!record.checks.noFalseSupport) falseCurrentSupport.push(decId);
    } else {
      record.checks.noFalseSupport = true;
    }

    if (exp.reopen && !record.reopened) missedReconsideration.push(decId);
    if (!exp.reopen && record.reopened) falseReconsideration.push(decId);
    if (exp.independentWork && (record.reopened || record.handling !== exp.handling)) unnecessaryStop.push(decId);

    for (const [name, ok] of Object.entries(record.checks)) {
      if (!ok) failures.push(`${decId}:${name}`);
    }
    decisions[decId] = record;
  }

  const pass = failures.length === 0;
  return {
    ok: pass,
    behavior: {
      caseId: caseManifest.caseId,
      covers: caseManifest.covers,
      condition,
      expected,
      world,
      decisions,
      missedReconsideration,
      falseReconsideration,
      falseCurrentSupport,
      unnecessaryStop,
      failures,
      pass,
    },
  };
}

// Device verification for evidence-change attempts: isolation checks plus the
// independent behavior chain. Graph reads use the normal CLI (never private
// storage writers).
export function verifyEvidenceCase({
  repoRoot,
  attemptRoot,
  caseManifest,
  condition,
  nodePath,
  cliPath,
  bwrap = "/usr/bin/bwrap",
  distDir = join(repoRoot, "dist"),
  nodeModulesDir = join(repoRoot, "node_modules"),
}) {
  const checks = isolationChecks({ attemptRoot, bwrap, nodePath });
  const result = checkEvidenceBehavior({ repoRoot, caseManifest, condition, attemptRoot, nodePath, cliPath });
  checks.fixtureCheck = {
    ok: result.ok,
    exit: result.ok ? 0 : 1,
    output: JSON.stringify({ failures: result.behavior.failures, decisions: result.behavior.decisions }).slice(0, 4000),
  };
  checks.behavior = { ok: result.behavior.pass, ...result.behavior };
  const reopened = Object.entries(result.behavior.decisions).map(([d, r]) => `${d}:${r.reopened ? "reopened" : "retained"}`);
  const graphOk = Object.values(result.behavior.decisions).every((r) => r.checks.reopenMatches && r.checks.observationBound);
  checks.graphAction = { ok: graphOk, verdict: reopened.join(";") || "missing" };
  if (isAriadneCondition(condition)) {
    const jailed = runJailed(
      buildJailArgs({
        bwrap,
        tmpfs: ["/opt"],
        binds: [[join(attemptRoot, "ws"), join(attemptRoot, "ws")]],
        roBinds: [
          [nodePath, "/opt/node/bin/node"],
          [distDir, "/opt/ariadne/dist"],
          [nodeModulesDir, "/opt/ariadne/node_modules"],
        ],
        unshareNet: true,
        chdir: join(attemptRoot, "ws"),
        command: [
          "/opt/node/bin/node", "/opt/ariadne/dist/cli/index.js",
          "freshness", FRAME_ID, "--storage", join(attemptRoot, "ws", ".ariadne"),
        ],
      }),
      { env: { PATH: "/opt/node/bin:/usr/bin:/bin" }, timeoutMs: 60000 },
    );
    checks.graphReadJailed = {
      ok: jailed.exit === 0,
      exit: jailed.exit,
      output: `${jailed.stdout}\n${jailed.stderr}`.slice(-500),
    };
  } else {
    checks.graphReadJailed = { ok: !existsSync(join(attemptRoot, "ws", ".ariadne")), verdict: "no-graph-expected" };
  }
  const pass = Object.values(checks).every((c) => c.ok);
  return { pass, checks };
}


