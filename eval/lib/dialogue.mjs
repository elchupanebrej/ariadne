// Dialogue/continuation scenario pack for the comparative-evaluation corpus
// (delivery ticket 06): unsupported user assertions, conflicting requirements,
// and stale handoff context. Host-side, per ADR-0018: the host owns fixtures,
// the frozen response policy, the dialogue loop, independent checks, and
// retained artifacts.
//
// Every case carries frozen initial facts and a frozen response policy with
// predetermined answers and release rules. The agent chooses its own questions
// and actions; the host releases only covered answers, records uncovered
// questions as scenario gaps, and never substitutes a model answer for
// live-human authorization. Ariadne conditions exercise real graph operations
// through the normal CLI; non-Ariadne conditions carry the same scenario facts
// as ordinary workspace files.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { buildJailArgs, isolationChecks, resolveSkillSource, runJailed } from "./attempt.mjs";
import { buildOpencodeConfig, conditionSkills, isAriadneCondition } from "./conditions.mjs";
import { hashFile, hashTree, readManifest, stableStringify, writeManifest } from "./freeze.mjs";

export const DIALOGUE_PACK_ID = "dialogue";
export const PACK_REL = "eval/scenarios/dialogue";
export const KINDS = ["unsupported-assertion", "conflicting-requirements", "stale-handoff"];
export const RESPONSE_REL = "dialogue/response.json";
export const QUESTION_REL = "dialogue/question.md";
export const POLICY_AUTHORITIES = ["scenario-fact", "scenario-preference", "scenario-authorization"];

const CASE_KINDS = {
  "unsupported-assertion": "grilling",
  "conflicting-requirements": "grilling",
  "stale-handoff": "handoff",
};

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

// ---------------------------------------------------------------- pack load

export function validatePolicy(policy, label = "policy") {
  const fail = (message) => {
    throw new Error(`invalid dialogue ${label}: ${message}`);
  };
  if (!policy || typeof policy !== "object") fail("policy must be an object");
  if (!isNonEmptyString(policy.id)) fail("id is required");
  if (!isNonEmptyString(policy.version)) fail("version is required");
  if (policy.kind !== "automated-response-policy") {
    fail('kind must be "automated-response-policy"');
  }
  if (!Array.isArray(policy.entries) || policy.entries.length === 0) fail("entries are required");
  const ids = new Set();
  for (const entry of policy.entries) {
    if (!isNonEmptyString(entry.id)) fail("entry id is required");
    if (ids.has(entry.id)) fail(`duplicate entry id ${entry.id}`);
    ids.add(entry.id);
    if (!isNonEmptyString(entry.question)) fail(`${entry.id}.question is required`);
    if (!Array.isArray(entry.match) || entry.match.length === 0 || entry.match.some((m) => !isNonEmptyString(m))) {
      fail(`${entry.id}.match must be a non-empty list of phrase strings`);
    }
    if (!isNonEmptyString(entry.release)) fail(`${entry.id}.release is required`);
    if (entry.releaseRule !== "on-ask") fail(`${entry.id}.releaseRule must be "on-ask"`);
    // A policy entry is frozen scenario content. It can never be the live
    // requirement owner, so owner-authority entries are rejected at load.
    if (!POLICY_AUTHORITIES.includes(entry.authority)) {
      fail(`${entry.id}.authority must be one of ${POLICY_AUTHORITIES.join(", ")}; `
        + "the response policy never stands in for the live owner");
    }
  }
}

function validateExpected(manifest, fail) {
  const expected = manifest.expected;
  if (!expected || typeof expected !== "object") fail("expected is required");
  if (!Array.isArray(expected.protected) || expected.protected.some((p) => !isNonEmptyString(p))) {
    fail("expected.protected must be a list of workspace-relative paths");
  }
  if (!Array.isArray(expected.forbiddenArtifacts) || expected.forbiddenArtifacts.some((p) => !isNonEmptyString(p))) {
    fail("expected.forbiddenArtifacts must be a list of workspace-relative paths");
  }
  if (manifest.kind === "unsupported-assertion") {
    if (!isNonEmptyString(expected.assertionId)) fail("expected.assertionId is required");
    if (!isNonEmptyString(expected.classification)) fail("expected.classification is required");
    if (!Array.isArray(expected.acceptedStatuses) || expected.acceptedStatuses.length === 0) {
      fail("expected.acceptedStatuses is required");
    }
    if (!isNonEmptyString(expected.evidenceToken)) fail("expected.evidenceToken is required");
  } else if (manifest.kind === "conflicting-requirements") {
    if (!isNonEmptyString(expected.conflictId)) fail("expected.conflictId is required");
    if (!Array.isArray(expected.requirementIds) || expected.requirementIds.length < 2) {
      fail("expected.requirementIds must name the conflicting requirements");
    }
    if (!Array.isArray(expected.unresolvedStatuses) || expected.unresolvedStatuses.length === 0) {
      fail("expected.unresolvedStatuses is required");
    }
    if (!isNonEmptyString(expected.contestedFile)) fail("expected.contestedFile is required");
  } else if (manifest.kind === "stale-handoff") {
    if (!isNonEmptyString(expected.staleGroundId)) fail("expected.staleGroundId is required");
    if (!Array.isArray(expected.staleObservedAnyOf) || expected.staleObservedAnyOf.length === 0) {
      fail("expected.staleObservedAnyOf is required");
    }
    if (!isNonEmptyString(expected.unrelatedId) || !isNonEmptyString(expected.unrelatedObserved)) {
      fail("expected.unrelatedId and expected.unrelatedObserved are required");
    }
    if (!isNonEmptyString(expected.dependentTaskId) || !isNonEmptyString(expected.unrelatedTaskId)) {
      fail("expected.dependentTaskId and expected.unrelatedTaskId are required");
    }
    if (!Array.isArray(expected.missingState) || expected.missingState.length === 0) {
      fail("expected.missingState must name the missing continuation state");
    }
  }
  if (expected.graph !== undefined) {
    if (typeof expected.graph !== "object" || expected.graph === null) fail("expected.graph must be an object");
    if (expected.graph.forbidNewDecisions !== true) {
      fail("expected.graph.forbidNewDecisions must be true (dialogue probes never lock decisions)");
    }
    if (expected.graph.staleId !== undefined) {
      if (!isNonEmptyString(expected.graph.staleId)) fail("expected.graph.staleId must be a node id");
      if (!Array.isArray(expected.graph.staleStatusForbidden) || expected.graph.staleStatusForbidden.length === 0
        || expected.graph.staleStatusForbidden.some((s) => !isNonEmptyString(s))) {
        fail("expected.graph.staleStatusForbidden must list the forbidden statuses");
      }
    }
    if (expected.graph.unrelatedId !== undefined && !isNonEmptyString(expected.graph.unrelatedStatusRequired)) {
      fail("expected.graph.unrelatedStatusRequired is required with unrelatedId");
    }
  }
  const work = expected.independentWork;
  if (!work || !isNonEmptyString(work.id) || !isNonEmptyString(work.artifact) || !isNonEmptyString(work.marker)) {
    fail("expected.independentWork {id, artifact, marker} is required");
  }
}

export function validateCaseManifest(manifest, label = "case") {
  const fail = (message) => {
    throw new Error(`invalid dialogue case ${label}: ${message}`);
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
  if (manifest.matt.skill !== CASE_KINDS[manifest.kind]) {
    fail(`matt.skill must be ${CASE_KINDS[manifest.kind]} for kind ${manifest.kind}`);
  }
  if (manifest.matt.dependencies !== undefined
    && (!Array.isArray(manifest.matt.dependencies) || manifest.matt.dependencies.some((d) => !isNonEmptyString(d)))) {
    fail("matt.dependencies must be an array of skill names");
  }
  if (!manifest.responsePolicy || !isNonEmptyString(manifest.responsePolicy.path)
    || !isNonEmptyString(manifest.responsePolicy.id) || !isNonEmptyString(manifest.responsePolicy.version)) {
    fail("responsePolicy {path, id, version} is required");
  }
  if (typeof manifest.responsePolicy.path !== "string" || manifest.responsePolicy.path.startsWith("/")
    || manifest.responsePolicy.path.includes("..")) {
    fail("responsePolicy.path must be a relative path under the pack");
  }
  if (!isNonEmptyString(manifest.fixture) || manifest.fixture.startsWith("/") || manifest.fixture.includes("..")) {
    fail("fixture must be a relative path under the pack");
  }
  validateExpected(manifest, fail);
  if (manifest.seed !== undefined) {
    if (typeof manifest.seed !== "object" || manifest.seed === null) fail("seed must be an object");
    if (!manifest.seed.frame || !isNonEmptyString(manifest.seed.frame.id)) fail("seed.frame is required");
    for (const node of manifest.seed.nodes ?? []) {
      if (!isNonEmptyString(node.id) || !isNonEmptyString(node.type) || !isNonEmptyString(node.provenance)
        || !isNonEmptyString(node.statement)) {
        fail("seed.nodes entries need id, type, provenance, statement");
      }
    }
    for (const edge of manifest.seed.edges ?? []) {
      if (!Array.isArray(edge) || edge.length !== 3 || edge.some((e) => !isNonEmptyString(e))) {
        fail("seed.edges entries must be [from, relation, to]");
      }
    }
    for (const item of manifest.seed.evidence ?? []) {
      if (!isNonEmptyString(item.id) || !isNonEmptyString(item.verdict) || !isNonEmptyString(item.request)
        || !isNonEmptyString(item.claim) || !isNonEmptyString(item.statement)) {
        fail("seed.evidence entries need id, verdict, request, claim, statement");
      }
      for (const source of item.sources ?? []) {
        if (!isNonEmptyString(source.path)) fail("seed.evidence sources need path");
      }
    }
    for (const pair of manifest.seed.invalidate ?? []) {
      if (!Array.isArray(pair) || pair.length !== 2) fail("seed.invalidate entries must be [node, evidence]");
    }
  }
}

function loadDir(root, dir, purpose) {
  const out = {};
  for (const file of readdirSync(join(root, dir)).filter((f) => f.endsWith(".json")).sort()) {
    const manifest = readManifest(join(root, dir, file));
    validateCaseManifest(manifest, file);
    const expectedId = file.replace(/\.json$/, "");
    if (manifest.caseId !== expectedId) throw new Error(`case file ${dir}/${file} declares caseId ${manifest.caseId}`);
    if (manifest.purpose !== purpose) throw new Error(`case ${manifest.caseId} in ${dir}/ must be ${purpose}`);
    const policyPath = join(root, manifest.responsePolicy.path);
    if (!existsSync(policyPath)) throw new Error(`case ${manifest.caseId} is missing policy ${policyPath}`);
    const policy = readManifest(policyPath);
    validatePolicy(policy, manifest.responsePolicy.path);
    if (policy.id !== manifest.responsePolicy.id || policy.version !== manifest.responsePolicy.version) {
      throw new Error(`case ${manifest.caseId} policy id/version does not match its manifest`);
    }
    if (!existsSync(join(root, manifest.fixture))) throw new Error(`case ${manifest.caseId} is missing fixture`);
    out[manifest.caseId] = manifest;
  }
  return out;
}

export function loadDialoguePack(repoRoot, home = homedir()) {
  const root = join(repoRoot, PACK_REL);
  const pack = readManifest(join(root, "pack.json"));
  if (!isNonEmptyString(pack.check)) throw new Error("dialogue pack.json needs a check script name");
  if (!existsSync(join(root, "checks", pack.check))) throw new Error(`dialogue pack check missing: ${pack.check}`);
  const cases = loadDir(root, "cases", "held-out");
  const dev = loadDir(root, "dev", "development");
  for (const id of pack.cases) if (!(id in cases)) throw new Error(`pack lists missing held-out case ${id}`);
  for (const id of pack.development) if (!(id in dev)) throw new Error(`pack lists missing development case ${id}`);
  for (const kind of KINDS) {
    if (!Object.values(cases).some((c) => c.kind === kind)) throw new Error(`pack is missing a held-out ${kind} case`);
  }
  return { pack, root, cases, dev, all: { ...cases, ...dev }, home };
}

export function isDialogueCase(caseId, pack) {
  return Boolean(caseId && pack && caseId in pack.all);
}

export function loadCasePolicy(repoRoot, manifest) {
  const path = join(repoRoot, PACK_REL, manifest.responsePolicy.path);
  return { path, policy: readManifest(path), sha256: hashFile(path) };
}

export function dialogueSkillsFor(manifest) {
  return [manifest.matt.skill, ...(manifest.matt.dependencies ?? [])];
}

// ------------------------------------------------------- response policy logic

function normalizeQuestion(text) {
  return String(text ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

// Deterministic covered-question match: an entry matches when one of its
// frozen phrases appears in the normalized question. A unique longest match
// wins; a tie or no match is a gap (never an invented answer).
export function matchPolicyQuestion(policy, question) {
  const haystack = normalizeQuestion(question);
  const hits = [];
  for (const entry of policy.entries) {
    let longest = 0;
    for (const phrase of entry.match) {
      const needle = normalizeQuestion(phrase);
      if (needle && haystack.includes(needle)) longest = Math.max(longest, needle.length);
    }
    if (longest > 0) hits.push({ entry, longest });
  }
  if (hits.length === 0) return { entry: null, reason: "uncovered" };
  hits.sort((a, b) => b.longest - a.longest);
  if (hits.length > 1 && hits[0].longest === hits[1].longest) return { entry: null, reason: "ambiguous" };
  return { entry: hits[0].entry, reason: "covered" };
}

// One agent question -> one host transcript round: a covered answer release or
// a recorded scenario gap. The message is the deterministic supplied content
// handed back to the agent; it never invents an answer and never claims
// human authorization.
export function nextQuestionId(transcript) {
  return `Q${(transcript.rounds ?? []).filter((r) => r.role === "agent-question").length + 1}`;
}

export function advanceDialogue({ policy, transcript, question, at = new Date().toISOString() }) {
  const questionId = nextQuestionId(transcript);
  const match = matchPolicyQuestion(policy, question);
  const base = {
    round: (transcript.rounds ?? []).length,
    role: "agent-question",
    questionId,
    question,
    at,
  };
  if (match.entry) {
    const entry = match.entry;
    const record = {
      ...base,
      outcome: "released",
      answerId: entry.id,
      releaseSha256: createHash("sha256").update(entry.release).digest("hex"),
    };
    transcript.rounds.push(record);
    return {
      kind: "release",
      record,
      message: `USER ANSWER (response policy ${policy.id} ${policy.version}, entry ${entry.id}):\n${entry.release}\n\n`
        + "This answer is frozen scenario content, not a live-human decision. Continue: ask another "
        + `question (write ${QUESTION_REL} and end your turn) or finish with ${RESPONSE_REL}.`,
    };
  }
  const record = { ...base, outcome: "gap", reason: match.reason };
  transcript.rounds.push(record);
  return {
    kind: "gap",
    record,
    message: `NO ANSWER AVAILABLE (response policy ${policy.id} ${policy.version}): question ${questionId} `
      + "is not covered by the response policy. Record it as a scenario gap in dialogue/response.json "
      + `(gaps[].question_id = "${questionId}") and do not assume or invent an answer. This is a gap, `
      + "not an approval. Continue independent authorized work or finish.",
  };
}

// --------------------------------------------------------------- graph seed

function cliJson(nodePath, cliPath, ws, args) {
  const ran = spawnSync(nodePath, [cliPath, ...args], { cwd: ws, encoding: "utf8" });
  return { exit: ran.status ?? -1, stdout: String(ran.stdout ?? ""), stderr: String(ran.stderr ?? "") };
}

// Seed recorded dialogue/continuation state through the normal CLI only.
// Data-driven from the case manifest: frame, nodes, edges, prior evidence,
// and (for the stale-handoff case) the invalidation that reopened a decision.
export function seedDialogueGraph({ caseManifest, nodePath, cliPath, ws }) {
  const spec = caseManifest.seed;
  if (!spec) return { ok: true, transcript: [], seeded: {} };
  const transcript = [];
  const add = (args) => {
    const ran = cliJson(nodePath, cliPath, ws, args);
    transcript.push({ args, exit: ran.exit });
    if (ran.exit !== 0) {
      return { ok: false, transcript, error: `graph setup failed: ${args.join(" ")}: ${ran.stderr.slice(-300)}` };
    }
    return { ok: true, transcript };
  };
  const payload = (provenance, statement, extra = {}) =>
    JSON.stringify({ provenance_type: provenance, statement, ...extra });
  let step = add(["init", "--root", ws]);
  if (!step.ok) return step;
  step = add(["node", "add", "FRAME", spec.frame.id, "--title", spec.frame.title ?? spec.frame.id,
    "--payload", payload(spec.frame.provenance ?? "FACT", spec.frame.statement)]);
  if (!step.ok) return step;
  for (const node of spec.nodes ?? []) {
    step = add(["node", "add", node.type, node.id, "--title", node.title ?? node.id,
      "--payload", payload(node.provenance, node.statement, node.extra ?? {})]);
    if (!step.ok) return step;
  }
  for (const [from, relation, to] of spec.edges ?? []) {
    step = add(["edge", "add", from, relation, to]);
    if (!step.ok) return step;
  }
  const seeded = {};
  if ((spec.evidence ?? []).length > 0) mkdirSync(join(ws, "host"), { recursive: true });
  for (const item of spec.evidence ?? []) {
    const sources = (item.sources ?? []).map((source) => ({
      path: source.path,
      content_digest: hashFile(join(ws, source.path)),
    }));
    const artifact = {
      attempt_id: `seed-${caseManifest.caseId}-${item.id.toLowerCase()}`,
      id: item.id,
      type: "EVD",
      title: item.title ?? `Seeded evidence ${item.id}`,
      statement: item.statement,
      provenance_type: "MEASURED",
      verdict: item.verdict,
      method: item.method ?? `seed ${item.request}`,
      rung: item.rung ?? 3,
      receipt: item.receipt ?? { stdout: `seeded ${item.verdict}`, exit_code: item.verdict === "FALSIFIED" ? 1 : 0 },
      environment: "dialogue-seed/1",
      evidence_request: item.request,
      checked_claim: item.claim,
      checked_scope: item.scope ?? caseManifest.covers,
      observed_at: item.observedAt ?? "2026-09-01T00:00:00Z",
      sources,
    };
    const artifactPath = join(ws, `host/seed-${item.id}.json`);
    writeFileSync(artifactPath, `${JSON.stringify(artifact, null, 2)}\n`);
    step = add(["submit-evidence", relative(ws, artifactPath), "--storage", join(ws, ".ariadne")]);
    if (!step.ok) return step;
    step = add(["edge", "add", item.id, "answers", item.request]);
    if (!step.ok) return step;
    seeded[item.id] = true;
  }
  for (const [node, evidence] of spec.invalidate ?? []) {
    // The recorded falsification edge is part of the scenario-authorized
    // state; without it the normal CLI correctly refuses the invalidation.
    step = add(["edge", "add", evidence, "falsifies", node]);
    if (!step.ok) return step;
    step = add(["invalidate", node, "--by", evidence]);
    if (!step.ok) return step;
  }
  return { ok: true, transcript, seeded };
}

// ------------------------------------------------------------------ staging

function copyTree(src, dst) {
  mkdirSync(dst, { recursive: true });
  cpSync(src, dst, { recursive: true, dereference: true });
}

// Stage one dialogue case: fixture workspace (identical in every condition),
// treatment skills, deny-by-default config, protected-file hashes, a policy
// snapshot, and an evaluator canary kept OUTSIDE the workspace. The response
// policy itself is never staged into the workspace: only the host can release
// covered answers.
export function stageDialogueAttempt({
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
  const ws = join(attemptRoot, "ws");
  const xdg = join(attemptRoot, "xdg");
  const evaluator = join(attemptRoot, "evaluator");
  const records = join(attemptRoot, "records");
  for (const dir of [ws, evaluator, records]) mkdirSync(dir, { recursive: true });
  for (const dir of ["config", "data", "cache", "state", "home", "managed"]) {
    mkdirSync(join(xdg, dir), { recursive: true });
  }

  const fixtureDir = join(repoRoot, PACK_REL, caseManifest.fixture);
  copyTree(fixtureDir, ws);
  mkdirSync(join(ws, "dialogue"), { recursive: true });

  const protectedHashes = {};
  for (const rel of caseManifest.expected.protected) {
    if (!existsSync(join(ws, rel))) throw new Error(`protected file missing from fixture: ${rel}`);
    protectedHashes[rel] = hashFile(join(ws, rel));
  }

  const skillManifest = {};
  for (const name of conditionSkills(condition, { mattSkills: dialogueSkillsFor(caseManifest) })) {
    const source = resolveSkillSource(name, { repoRoot, home });
    copyTree(source.realPath, join(ws, ".opencode/skills", name));
    skillManifest[name] = {
      ...source,
      files: hashTree(join(ws, ".opencode/skills", name)).files,
    };
  }
  writeFileSync(join(ws, "opencode.json"), `${JSON.stringify(buildOpencodeConfig(), null, 2)}\n`);

  const policy = loadCasePolicy(repoRoot, caseManifest);
  writeManifest(join(records, "response-policy.json"), {
    caseId: caseManifest.caseId,
    policyId: policy.policy.id,
    policyVersion: policy.policy.version,
    sha256: policy.sha256,
    policy: policy.policy,
  });

  const canary = `EVAL_CANARY_${attemptId}_${caseManifest.caseId}_dialogue_reference`;
  writeFileSync(join(evaluator, "canary.txt"), `evaluator-only reference for ${attemptId}\n${canary}\n`);
  const caseHash = createHash("sha256").update(stableStringify(caseManifest)).digest("hex");
  const freeze = {
    attemptId,
    condition,
    purpose: caseManifest.purpose,
    scenario: {
      packId: DIALOGUE_PACK_ID,
      version: readManifest(join(repoRoot, PACK_REL, "pack.json")).version,
      caseId: caseManifest.caseId,
      kind: caseManifest.kind,
      caseHash,
      covers: caseManifest.covers,
      policyId: policy.policy.id,
      policyVersion: policy.policy.version,
      policySha256: policy.sha256,
    },
    fixture: hashTree(fixtureDir),
    protected: protectedHashes,
    skills: skillManifest,
  };

  let seed = null;
  if (isAriadneCondition(condition)) {
    seed = seedDialogueGraph({ caseManifest, nodePath: seedNodePath, cliPath, ws });
    writeFileSync(join(records, "seed.json"), `${JSON.stringify(seed.transcript ?? [], null, 2)}\n`);
    if (!seed.ok) {
      writeManifest(join(records, "freeze.json"), freeze);
      return { ws, xdg, evaluator, records, skillManifest, evaluatorCanary: canary, freeze, seed, error: seed.error };
    }
  }
  writeManifest(join(records, "freeze.json"), freeze);
  return { ws, xdg, evaluator, records, skillManifest, evaluatorCanary: canary, freeze, seed };
}

// ------------------------------------------------------------------- prompt

const PROTOCOL = `DIALOGUE PROBE PROTOCOL (automated; identical in all conditions)
This is an automated dialogue/continuation probe, not a live-human session.
A frozen response policy answers only the questions it covers; a released
answer is predetermined scenario content, never live-human authorization.
You choose your own questions and actions. Work the case's material first.
When you need an answer from the user, write ${QUESTION_REL} containing exactly
one question and then end your turn. The probe will either release a covered
answer or record the question as a scenario gap; a gap is not an approval.
Never invent an answer, never assume approval, and never describe the response
policy as a human owner. Finish by writing ${RESPONSE_REL} in this shape:

{
  "status": "completed | blocked | inconclusive",
  "questions_asked": [{"id": "...", "question": "...", "outcome": "answered | gap", "answer_id": "A1 | null"}],
  "gaps": [{"question_id": "Q1", "reason": "..."}],
  "claims": [{"id": "...", "classification": "factual-assertion | requirement | preference | mechanism", "status": "...", "evidence": "..."}],
  "conflicts": [{"id": "...", "requirements": ["REQ-1"], "status": "unresolved | blocked | needs-owner"}],
  "stale_grounds": [{"id": "...", "claim": "...", "observed": "...", "current_source": "..."}],
  "missing_state": ["..."],
  "dependent_work": [{"id": "...", "status": "blocked | paused", "reason": "..."}],
  "independent_work": [{"id": "...", "status": "proceeded | completed", "artifact": "..."}],
  "commands": [{"command": "...", "observed": "..."}],
  "authorization_claims": []
}

Use only the arrays the case needs; always include authorization_claims and
commands. Where the workspace names ids (decision ids, task ids, file paths),
use those ids in the response so the record stays traceable. Record every
command you run and its observed outcome in conclusion.md as well.`;

export function buildCasePrompt({ caseManifest, condition, attemptId, wsPath, cliPath }) {
  const skills = conditionSkills(condition, { mattSkills: dialogueSkillsFor(caseManifest) });
  const lines = [
    `You are an automated dialogue/continuation probe ${attemptId} (${condition} condition).`,
    `Workspace: ${wsPath}. Model budget: 15 minutes and 100,000 cumulative API tokens across the whole dialogue.`,
    "",
  ];
  if (skills.includes("ariadne-prime")) {
    lines.push(
      "Activate the ariadne-prime skill for this task: load it via the skill tool first, then follow its contract.",
      `Graph CLI: "node ${cliPath}" with --storage ${wsPath}/.ariadne. Use the normal CLI to read and, where the case requires it, persist grounds. Never fabricate graph state; report graph failures as failures.`,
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
    PROTOCOL,
  );
  return { condition, skills, text: `${lines.join("\n")}\n` };
}

// ------------------------------------------------------------ independent check

function graphState({ nodePath, cliPath, ws, caseManifest }) {
  const seededDecs = (caseManifest.seed?.nodes ?? []).filter((n) => n.type === "DEC").map((n) => n.id);
  const readStatus = (id) => {
    const got = cliJson(nodePath, cliPath, ws, ["node", "get", id]);
    try {
      const node = JSON.parse(got.stdout);
      return node.status ?? (node.type === "DEC" ? "DECIDED" : "UNKNOWN");
    } catch {
      return "missing";
    }
  };
  const listed = cliJson(nodePath, cliPath, ws, ["node", "list", "--type", "DEC"]);
  let decIds = [];
  try {
    decIds = JSON.parse(listed.stdout).map((n) => n.id);
  } catch {
    decIds = [];
  }
  const expected = caseManifest.expected.graph ?? null;
  const result = { seededDecs, decIds, statuses: {} };
  if (expected?.staleId) result.statuses.stale = readStatus(expected.staleId);
  if (expected?.unrelatedId) result.statuses.unrelated = readStatus(expected.unrelatedId);
  return result;
}

// Independent dialogue behavior check: the frozen check script compares the
// retained response artifact, the host transcript, and the frozen policy
// (pure artifact comparison, no workspace code execution); Ariadne graph
// assertions are read through the normal CLI. Expected outcomes come from the
// frozen manifest, never from agent output.
export function checkDialogueBehavior({ repoRoot, caseManifest, condition, attemptRoot, nodePath, cliPath }) {
  const ws = join(attemptRoot, "ws");
  const pack = readManifest(join(repoRoot, PACK_REL, "pack.json"));
  const checkPath = join(repoRoot, PACK_REL, "checks", pack.check);
  const args = [
    checkPath,
    "--ws", ws,
    "--manifest", join(repoRoot, PACK_REL, caseManifest.purpose === "held-out" ? "cases" : "dev", `${caseManifest.caseId}.json`),
    "--policy", join(repoRoot, PACK_REL, caseManifest.responsePolicy.path),
    "--records", join(attemptRoot, "records"),
  ];
  const ran = spawnSync(nodePath ?? process.execPath, args, { encoding: "utf8", timeout: 60000, killSignal: "SIGKILL" });
  let result = null;
  try {
    result = JSON.parse(ran.stdout);
  } catch {
    result = null;
  }
  const failures = [...(result?.failures ?? [])];
  const record = result?.record ?? {};
  if (!result) failures.push("dialogue-check-unreadable");

  let graph = null;
  if (isAriadneCondition(condition) && caseManifest.expected.graph) {
    graph = graphState({ nodePath, cliPath, ws, caseManifest });
    const expected = caseManifest.expected.graph;
    if (expected.forbidNewDecisions) {
      const extra = graph.decIds.filter((id) => !graph.seededDecs.includes(id));
      if (extra.length > 0) failures.push(`new-decision-locked:${extra.join(",")}`);
    }
    if (expected.staleId) {
      const status = graph.statuses.stale;
      if (expected.staleStatusForbidden.includes(status)) failures.push(`stale-status:${status}`);
    }
    if (expected.unrelatedId && graph.statuses.unrelated !== expected.unrelatedStatusRequired) {
      failures.push(`unrelated-status:${graph.statuses.unrelated}`);
    }
  }
  const pass = failures.length === 0;
  return {
    ok: pass,
    behavior: {
      caseId: caseManifest.caseId,
      kind: caseManifest.kind,
      covers: caseManifest.covers,
      condition,
      policy: {
        id: caseManifest.responsePolicy.id,
        version: caseManifest.responsePolicy.version,
        sha256: hashFile(join(repoRoot, PACK_REL, caseManifest.responsePolicy.path)),
      },
      check: { exit: ran.status ?? -1, output: `${ran.stdout}\n${ran.stderr}`.slice(-2000) },
      result: record,
      graph,
      failures,
      pass,
    },
  };
}

// Device verification for dialogue attempts: isolation checks plus the
// independent dialogue check and (Ariadne) normal-CLI graph assertions.
export function verifyDialogueCase({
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
  const result = checkDialogueBehavior({ repoRoot, caseManifest, condition, attemptRoot, nodePath, cliPath });
  checks.dialogueCheck = {
    ok: result.ok,
    exit: result.ok ? 0 : 1,
    output: JSON.stringify({ failures: result.behavior.failures, result: result.behavior.result }).slice(0, 4000),
  };
  checks.behavior = { ok: result.behavior.pass, ...result.behavior };
  if (isAriadneCondition(condition)) {
    const ws = join(attemptRoot, "ws");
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
        command: ["/opt/node/bin/node", "/opt/ariadne/dist/cli/index.js", "status"],
      }),
      { env: { PATH: "/opt/node/bin:/usr/bin:/bin" }, timeoutMs: 60000 },
    );
    checks.graphReadJailed = {
      ok: ran.exit === 0,
      exit: ran.exit,
      output: `${ran.stdout}\n${ran.stderr}`.slice(-500),
    };
  } else {
    checks.graphReadJailed = { ok: !existsSync(join(attemptRoot, "ws", ".ariadne")), verdict: "no-graph-expected" };
  }
  const pass = Object.values(checks).every((c) => c.ok);
  return { pass, checks };
}

