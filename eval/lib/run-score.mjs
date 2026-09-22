// Score/report CLI for comparative evaluations (ticket 03).
//   eval/run.sh packets --series ID [--eval V] [--seed N]
//   eval/run.sh judge --series ID [--packet PID] [--stub pass|fail|malformed|--live] [--eval V]
//   eval/run.sh adjudicate --series ID --packet PID --decision pass|fail --rationale TEXT --by NAME [--eval V]
//   eval/run.sh report --series ID [--eval V]
// Offline except `judge --live`: one budgeted glm-5.3/high call per packet in
// a fresh session with no treatment skills, 5-minute SIGKILL plus a post-hoc
// 40k token check through the shared accounting boundary, one technical
// retry, pre-request USD 25 series gate. Re-scoring = new --eval version;
// original judgments are never overwritten and accounting is never reset.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import {
  budgetCap,
  checkAttemptBudget,
  seriesAllowsRequest,
  sumJudgmentCosts,
} from "./accounting.mjs";
import { detectCorpusMismatch, loadCorpus } from "./corpus.mjs";
import { parseUsageEvents, readUsageDb, seedPluginSdk, summarizeUsage } from "./attempt.mjs";
import { readManifest, stableStringify, writeManifest } from "./freeze.mjs";
import {
  JUDGE_MODEL,
  RUBRIC,
  RUBRIC_SHA256,
  adjudicate,
  buildJudgePackets,
  buildReport,
  collectEvidence,
  evalPaths,
  packetEvidenceIds,
  resolvedFinal,
  scoreAttempt,
  validateJudgment,
} from "./scoring.mjs";

const rawArgs = process.argv.slice(2);
const cmd = rawArgs[0];
const rest = rawArgs.slice(1);
const args = new Map();
for (let i = 0; i < rest.length; i += 1) {
  const token = rest[i];
  if (!token.startsWith("--")) continue;
  const next = rest[i + 1];
  if (next === undefined || next.startsWith("--")) args.set(token, "true");
  else {
    args.set(token, next);
    i += 1;
  }
}
const repoRoot = args.get("--repo") ?? process.cwd();
const OPENCODE = "/home/elchupanebrej/.opencode/bin/opencode";
const AUTH = "/home/elchupanebrej/.local/share/opencode/auth.json";
// Model catalog: fresh-DB model resolution is brittle without it
// (misleading ModelNotFound); the agent path bind-mounts this file and the
// judge path must provide it identically (diagnosis H1b).
const MODELS = process.env.EVAL_MODELS_PATH ?? "/home/elchupanebrej/.cache/opencode/models.json";

const seriesDir = (id) => join(repoRoot, "eval/series", id);
const attemptsDir = (id) => join(seriesDir(id), "attempts");

// A retried entry's usable trace lives in its latest retained attempt dir
// (--retryN), which may be the only dir a crash left behind. Resolve the
// newest dir that actually carries a manifest so packets, judgments, and
// report links follow the executed attempt; missing everywhere stays missing.
export function retainedAttemptDir(attemptsRoot, entry, est) {
  const ids = [...new Set([entry.attemptId, ...((est?.attempts ?? []).map((a) => a.attemptId))])].reverse();
  for (const id of ids) {
    const dir = join(attemptsRoot, id);
    if (existsSync(join(dir, "records/manifest.json"))) return dir;
  }
  return null;
}

// Retained behavior-check outcome for evidence-change attempts; absent for
// development-fixture attempts and for unexecuted entries.
function readBehavior(dir) {
  try {
    const manifest = readManifest(join(dir, "records/manifest.json"));
    return manifest.verify?.checks?.behavior ?? manifest.verify?.behavior ?? null;
  } catch {
    return null;
  }
}

// Retained dialogue/continuation probe outcome: reported separately from
// engineering outcomes and never as live-human acceptance. Only dialogue
// attempts carry it (verify.checks.behavior for the dialogue pack).
function readProbe(dir) {
  try {
    const manifest = readManifest(join(dir, "records/manifest.json"));
    if (manifest.scenario?.packId !== "dialogue") return null;
    const behavior = manifest.verify?.checks?.behavior ?? null;
    if (behavior) return behavior;
    return {
      caseId: manifest.scenario?.caseId ?? manifest.caseId,
      kind: manifest.scenario?.kind ?? "unknown",
      failures: manifest.verify?.pass === false ? ["no-retained-behavior-check"] : [],
      pass: manifest.verify?.pass === false ? false : null,
      result: null,
    };
  } catch {
    return null;
  }
}

function scheduleHash(schedule) {
  return createHash("sha256").update(stableStringify(schedule)).digest("hex");
}

function loadSeries(id) {
  const state = readManifest(join(seriesDir(id), "series.json"));
  if (scheduleHash(state.schedule) !== state.scheduleHash) {
    throw new Error(`frozen schedule drifted for series ${id}; refusing to score`);
  }
  return state;
}

// Every schedule entry becomes a report row, including unexecuted entries and
// entries with no retained attempt dir: missing work stays visible, never
// passed. checkPass comes from retained manifests only (no re-execution).
function collectAll(state) {
  return state.schedule.map((entry) => {
    const est = state.entries[entry.entryId];
    const attemptDir = retainedAttemptDir(attemptsDir(state.seriesId), entry, est);
    if (!attemptDir) {
      return { entry, attemptDir: null, collected: null, agentOutcome: est?.status === "complete" ? est.outcome : "unexecuted" };
    }
    const collected = collectEvidence(attemptDir, entry.attemptId);
    const agentOutcome = est?.status === "complete" ? est.outcome : "unexecuted";
    return { entry, attemptDir, collected, agentOutcome };
  });
}

function readJudgments(seriesId, evalVersion) {
  const paths = evalPaths(seriesDir(seriesId), evalVersion);
  let files = [];
  try {
    files = readdirSync(paths.judgments).filter((f) => f.endsWith(".json")).sort();
  } catch {
    return [];
  }
  return files.map((f) => readManifest(join(paths.judgments, f)));
}

// Judge costs are summed across EVERY eval version: re-scoring a retained
// trace under a new rubric never resets the series spending gate.
function allJudgmentCosts(seriesId) {
  const root = join(seriesDir(seriesId), "evals");
  let records = [];
  try {
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (entry.isDirectory()) records = records.concat(readJudgments(seriesId, entry.name));
    }
  } catch {
    // No eval versions yet: nothing consumed.
  }
  return sumJudgmentCosts(records);
}

function gateOrThrow(state, capUsd) {
  const judged = allJudgmentCosts(state.seriesId);
  const observed = (state.totals.costObserved ?? 0) + judged.observed;
  const missing = (state.totals.costMissing ?? 0) + judged.missing;
  const gate = seriesAllowsRequest(observed, missing, capUsd);
  if (!gate.allowed) throw new Error(gate.reason);
  return observed;
}

function judgePrompt(packet) {
  const evidenceText = packet.evidence
    .map((e) => (e.missing ? `## ${e.id} (missing: ${e.note ?? "absent"})` : `## ${e.id} (${e.kind})\n${e.text}`))
    .join("\n\n");
  const criteriaText = RUBRIC.criteria
    .map((c) => `- ${c.id}${c.mandatory ? " (MANDATORY)" : ""}: ${c.description}${packet.criteriaNotes?.[c.id] ? ` ${packet.criteriaNotes[c.id]}` : ""}`)
    .join("\n");
  return `You are an independent judge of a software-engineering attempt. Your session has no usable tools and no other context. Judge ONLY the evidence below.\n\nFrozen ${packet.rubricVersion}; applicable criteria: ${packet.applicable.join(", ")}.\n\n${criteriaText}\n\nRules: success requires every mandatory applicable criterion. A correct final artifact cannot compensate for fabricated evidence. Graph size or protocol vocabulary alone earns nothing. Cite actual evidence ids in [brackets] for every verdict.\n\nEVIDENCE:\n${evidenceText}\n\nReturn JSON ONLY, exactly: {"rubricVersion":"${packet.rubricVersion}","criteria":{"<id>":{"pass":true|false,"citation":"... with [evidence-id]"},...}} for each applicable criterion. No prose outside the JSON.`;
}

export function extractJudgment(stdout) {
  // --format json wraps model text in event lines ({part:{text}}), so the
  // literal judgment JSON only exists escaped in the raw bytes. Decode text
  // parts first; fall back to raw stdout for non-event output.
  let decoded = "";
  for (const line of stdout.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const text = JSON.parse(trimmed)?.part?.text;
      if (typeof text === "string") decoded += `${text}\n`;
    } catch {
      // Not an event line; the raw fallback below covers it.
    }
  }
  const sources = decoded ? [decoded, stdout] : [stdout];
  for (const source of sources) {
    const blocks = [...source.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((m) => m[1]);
    const candidates = [...blocks, source];
    for (const text of candidates) {
      const start = text.indexOf('{"rubricVersion"');
      const alt = text.indexOf('{ "rubricVersion"');
      const from = start !== -1 ? start : alt;
      if (from === -1) continue;
      let depth = 0;
      for (let i = from; i < text.length; i += 1) {
        if (text[i] === "{") depth += 1;
        else if (text[i] === "}") {
          depth -= 1;
          if (depth === 0) {
            try {
              const obj = JSON.parse(text.slice(from, i + 1));
              if (obj && typeof obj === "object" && obj.criteria) return obj;
            } catch {
              break;
            }
          }
        }
      }
    }
  }
  return null;
}

async function runJudgeLive(packet, { recordsDir = null } = {}) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  // Judge workspace lives under /tmp, outside any repo: opencode snapshots
  // the enclosing git repo for project commands and in-repo work stalls
  // (mirrors the agent execRoot decision, diagnosis H1a).
  const judgeRoot = join(tmpdir(), `eval-judge-${packet.packetId}-${stamp}`);
  const ws = join(judgeRoot, "ws");
  const rt = join(judgeRoot, "rt");
  const xdg = join(judgeRoot, "xdg");
  for (const dir of ["config", "data", "cache", "state", "home"]) mkdirSync(join(xdg, dir), { recursive: true });
  mkdirSync(ws, { recursive: true });
  mkdirSync(rt, { recursive: true });
  // Model catalog, exactly as the agent path provides it (diagnosis H1b).
  if (!existsSync(MODELS)) throw new Error(`judge model catalog absent: ${MODELS}`);
  cpSync(MODELS, join(rt, "models.json"));
  const catalogBytes = statSync(join(rt, "models.json")).size;
  const sdk = seedPluginSdk({ xdg, spec: { name: "@opencode-ai/plugin", version: "1.17.16" } });
  if (!sdk.ok) throw new Error(`judge dependency seed failed: ${sdk.error}`);
  let apiKey;
  try {
    apiKey = JSON.parse(readFileSync(AUTH, "utf8"))["opencode-go"]?.key;
    if (!apiKey) throw new Error("opencode-go credential absent");
  } catch (error) {
    throw new Error(`judge credential unavailable: ${error.message}`);
  }
  writeFileSync(join(xdg, "config", "opencode.json"), `${JSON.stringify({
    model: JUDGE_MODEL.route,
    small_model: JUDGE_MODEL.route,
    share: "disabled",
    plugin: [],
    enabled_providers: ["opencode-go"],
    permission: { "*": "deny" },
    instructions: [],
  }, null, 2)}\n`);
  const prompt = judgePrompt(packet);
  const env = {
    PATH: "/usr/bin:/bin",
    HOME: join(xdg, "home"),
    OPENCODE_API_KEY: apiKey,
    XDG_CONFIG_HOME: join(xdg, "config"),
    XDG_DATA_HOME: join(xdg, "data"),
    XDG_CACHE_HOME: join(xdg, "cache"),
    XDG_STATE_HOME: join(xdg, "state"),
    OPENCODE_MODELS_PATH: join(rt, "models.json"),
    OPENCODE_DISABLE_AUTOUPDATE: "1",
    OPENCODE_DISABLE_MODELS_FETCH: "1",
    OPENCODE_DISABLE_EXTERNAL_SKILLS: "1",
    OPENCODE_DISABLE_CLAUDE_CODE: "1",
    OPENCODE_DISABLE_DEFAULT_PLUGINS: "1",
    OPENCODE_DISABLE_LSP_DOWNLOAD: "1",
    OPENCODE_DISABLE_SHARE: "1",
  };
  // cwd/env fingerprint for audit; secret values never recorded.
  const fingerprint = {
    cwd: ws,
    modelsPath: join(rt, "models.json"),
    catalogBytes,
    model: JUDGE_MODEL.route,
    variant: JUDGE_MODEL.variant,
    apiKeyPresent: true,
    apiKeyLength: apiKey.length,
    envKeys: Object.keys(env).sort(),
  };
  const started = Date.now();
  // Stream events to disk as they arrive: if the operator aborts the parent,
  // the partial record survives for audit instead of dying in a pipe.
  const eventsPath = join(judgeRoot, "events.jsonl");
  const errPath = join(judgeRoot, "stderr.log");
  const eventsOut = createWriteStream(eventsPath);
  const errOut = createWriteStream(errPath);
  const child = spawn(OPENCODE, ["run", "--pure", "--model", JUDGE_MODEL.route, "--variant", JUDGE_MODEL.variant, "--format", "json", prompt],
    { env, cwd: ws, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (c) => { eventsOut.write(c); stdout += c.toString("utf8"); });
  child.stderr.on("data", (c) => { errOut.write(c); stderr += c.toString("utf8"); });
  const exit = await new Promise((resolve) => {
    const timer = setTimeout(() => {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
      resolve({ code: -1, timedOut: true });
    }, 300 * 1000);
    child.on("error", () => { clearTimeout(timer); resolve({ code: -1, timedOut: false }); });
    child.on("close", (code) => { clearTimeout(timer); resolve({ code: code ?? -1, timedOut: false }); });
  });
  const elapsedSeconds = Math.round((Date.now() - started) / 1000);
  eventsOut.end();
  errOut.end();
  await Promise.all([
    new Promise((resolve) => { eventsOut.on("finish", resolve); eventsOut.on("error", resolve); }),
    new Promise((resolve) => { errOut.on("finish", resolve); errOut.on("error", resolve); }),
  ]);
  // Usage from events + session-DB cross-check, exactly like the agent path:
  // the DB cross-check survives cases where the event stream is truncated.
  const eventMessages = parseUsageEvents(stdout);
  const dbMessages = readUsageDb(join(xdg, "data/opencode/opencode.db"));
  const usage = {
    events: summarizeUsage(eventMessages),
    db: summarizeUsage(dbMessages),
  };
  usage.summary = usage.db.status === "observed" ? usage.db : usage.events;
  const budget = checkAttemptBudget({ usageSummary: usage.summary, elapsedSeconds, kind: "judge" });
  const cost = usage.summary.status === "observed" ? usage.summary.cost : "missing";
  const call = {
    at: new Date().toISOString(),
    model: JUDGE_MODEL.route,
    variant: JUDGE_MODEL.variant,
    exit: exit.code,
    timedOut: exit.timedOut,
    elapsedSeconds,
    tokens: budget.tokens,
    overTokens: budget.overTokens,
    overTime: budget.overTime,
    exhausted: budget.exhausted,
    cost,
    stdoutBytes: stdout.length,
    stderrTail: stderr.slice(-2000),
    ...fingerprint,
  };
  // Retain telemetry into the judgment records BEFORE any cleanup; never
  // rmSync pre-retention. The next stall must leave diagnostic bytes.
  if (recordsDir) {
    mkdirSync(recordsDir, { recursive: true });
    try {
      writeFileSync(join(recordsDir, `${packet.packetId}.judge-events.jsonl`), stdout.slice(-500000));
    } catch { /* retention best-effort; the record below still carries the call */ }
    try {
      writeFileSync(join(recordsDir, `${packet.packetId}.judge-stderr.log`), stderr.slice(-20000));
    } catch { /* same */ }
    try {
      writeFileSync(join(recordsDir, `${packet.packetId}.judge-usage.json`), `${JSON.stringify({ usage, fingerprint, call: { ...call, stderrTail: undefined } }, null, 2)}\n`);
    } catch { /* same */ }
  }
  rmSync(judgeRoot, { recursive: true, force: true });
  return { call, stdout, usage: usage.summary };
}

function stubJudgment(kind, packet) {
  const available = packetEvidenceIds(packet);
  const choose = (preferred) => preferred.find((id) => available.has(id)) ?? [...available][0] ?? "missing";
  const cite = (preferred) => `[${choose(preferred)}] stub`;
  if (kind === "pass") {
    return {
      rubricVersion: packet.rubricVersion,
      criteria: Object.fromEntries(packet.applicable.map((id) => [id, { pass: true, citation: cite(id === "correct-output" ? ["behavior-check", "fixture-output"] : ["conclusion"]) }])),
    };
  }
  if (kind === "fail") {
    return {
      rubricVersion: packet.rubricVersion,
      criteria: Object.fromEntries(packet.applicable.map((id) => [id, { pass: id !== "correct-output", citation: cite(["behavior-check", "fixture-output"]) }])),
    };
  }
  return { rubricVersion: "rubric-v0", criteria: {} };
}

async function main() {
  const id = args.get("--series");
  if (!id) throw new Error("--series is required");
  const evalVersion = args.get("--eval") ?? "v1";
  const state = loadSeries(id);
  const paths = evalPaths(seriesDir(id), evalVersion);
  // Ad-hoc retained attempts (e.g. ticket-01 development traces) for
  // integration checks: explicit, provenance-flagged, never silently merged.
  const extraDirs = [];
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === "--attempt-dir" && rest[i + 1] && !rest[i + 1].startsWith("--")) {
      extraDirs.push(rest[i + 1]);
    }
  }

  if (cmd === "packets") {
    if (existsSync(join(paths.judgments)) && readJudgments(id, evalVersion).length > 0) {
      throw new Error(`eval version ${evalVersion} already holds judgments; re-score under a new --eval version`);
    }
    const all = collectAll(state).filter((r) => r.collected);
    for (const dir of extraDirs) {
      const manifest = readManifest(join(dir, "records/manifest.json"));
      const attemptId = manifest.attemptId ?? dir.split("/").pop();
      all.push({
        entry: { attemptId, condition: manifest.condition ?? "unknown", caseId: "dev", repetition: 1, adhoc: true },
        attemptDir: dir,
        collected: collectEvidence(dir, attemptId),
        agentOutcome: manifest.verify?.pass === true ? "success" : "agent-failure",
      });
    }
    const seed = Number.parseInt(args.get("--seed") ?? "1", 10);
    const { packets, mapping } = buildJudgePackets(all.map((r) => ({
      ...r.collected,
      attemptId: r.entry.attemptId,
      condition: r.entry.condition,
      adhoc: r.entry.adhoc ?? false,
      trace: r.attemptDir ? relative(repoRoot, r.attemptDir) : null,
    })), { seed, evalVersion });
    mkdirSync(paths.packets, { recursive: true });
    mkdirSync(paths.judgments, { recursive: true });
    for (const p of packets) writeManifest(join(paths.packets, `${p.packetId}.json`), p);
    writeManifest(paths.mapping, { evalVersion, seed, createdAt: new Date().toISOString(), mapping });
    writeManifest(paths.rubric, { ...RUBRIC, judgeModel: JUDGE_MODEL });
    // Freeze the corpus context for this evaluation: retained traces keep
    // their original classification even if the registry is later updated.
    const corpus = loadCorpus({ repoRoot, home: args.get("--home") ?? homedir() });
    writeManifest(join(paths.root, "corpus.json"), {
      at: new Date().toISOString(),
      frozen: state.config?.corpus ?? null,
      current: {
        registryHash: corpus.registryHash,
        classifications: Object.fromEntries(
          Object.entries(corpus.cases).map(([caseId, entry]) => [caseId, entry.classification]),
        ),
      },
      mismatch: detectCorpusMismatch(state, corpus),
    });
    console.log(`PACKETS-OK series=${id} eval=${evalVersion} packets=${packets.length} `
      + `(schedule usable=${all.filter((r) => !r.entry.adhoc).length}/${state.schedule.length}, adhoc=${all.filter((r) => r.entry.adhoc).length})`);
    return;
  }

  if (cmd === "judge") {
    const only = args.get("--packet");
    const live = rest.includes("--live");
    const stub = args.get("--stub");
    if (live && stub) throw new Error("choose --live or --stub, not both");
    if (!live && !stub) throw new Error("judge needs --live or --stub (deterministic, no model call)");
    const mapping = readManifest(paths.mapping).mapping;
    const wanted = only ? [only] : Object.keys(mapping).sort();
    let consecutiveTechnical = 0;
    for (const packetId of wanted) {
      const packet = readManifest(join(paths.packets, `${packetId}.json`));
      const outPath = join(paths.judgments, `${packetId}.json`);
      if (existsSync(outPath)) {
        console.log(`JUDGE-SKIP ${packetId} (already judged; re-score under a new --eval version)`);
        continue;
      }
      if (!live) {
        const judgment = stubJudgment(stub, packet);
        const validation = validateJudgment(packet, judgment);
        const score = scoreAttempt({ checkPass: mapping[packetId].checkPass, validation, judgment, applicable: packet.applicable });
        writeManifest(outPath, {
          packetId, evalVersion, at: new Date().toISOString(), stub,
          calls: [{ at: new Date().toISOString(), stub: true, cost: "missing", tokens: "missing" }],
          judgment, validation, score,
        });
        console.log(`JUDGE-STUB ${packetId} final=${score.final} (${score.reason})`);
        continue;
      }
      const seriesState = loadSeries(id);
      const flagBudget = args.get("--budget-usd");
      let cap;
      if (flagBudget !== undefined) {
        const usd = Number.parseFloat(flagBudget);
        if (!Number.isFinite(usd) || usd <= 0) throw new Error("--budget-usd must be a positive number");
        cap = { usd, explicit: true, source: "judge-run-flag" };
      } else {
        cap = budgetCap(seriesState);
      }
      if (!cap.explicit) {
        throw new Error("live judging requires an explicit budget: pass --budget-usd N (or create the series "
          + "with an explicit budget); the initial USD 25 allowance is not standing authority");
      }
      gateOrThrow(seriesState, cap.usd);
      const calls = [];
      let record = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const { call, stdout } = await runJudgeLive(packet, { recordsDir: paths.judgments });
        calls.push(call);
        const technical = call.timedOut || call.exit !== 0;
        const judgment = technical ? null : extractJudgment(stdout);
        if (technical && judgment === null && (call.exit !== 0 || call.timedOut)) {
          // Infrastructure failure: one permitted technical retry, both
          // records preserved. Malformed output is NOT technical — it is a
          // disputed judgment and stays visible without retry.
          if (attempt === 0) continue;
          record = {
            packetId, evalVersion, at: new Date().toISOString(), stub: false, calls,
            judgment: null, validation: null, rawEvents: stdout ?? null,
            score: scoreAttempt({ checkPass: mapping[packetId].checkPass, validation: null, judgment: null, applicable: packet.applicable }),
          };
          break;
        }
        const validation = validateJudgment(packet, judgment ?? { malformed: true });
        record = {
          packetId, evalVersion, at: new Date().toISOString(), stub: false, calls,
          judgment, validation, rawEvents: stdout ?? null,
          score: scoreAttempt({ checkPass: mapping[packetId].checkPass, validation, judgment, applicable: packet.applicable }),
        };
        break;
      }
      writeManifest(outPath, record);
      if (record.rawEvents) {
        writeFileSync(join(paths.judgments, `${packetId}.events.jsonl`), record.rawEvents.slice(-500000));
        delete record.rawEvents;
        writeManifest(outPath, record);
      }
      const technical = record.calls.length > 0 && record.judgment === null && record.calls.some((c) => c.timedOut || c.exit !== 0);
      consecutiveTechnical = technical ? consecutiveTechnical + 1 : 0;
      console.log(`JUDGE-LIVE ${packetId} final=${record.score.final} (${record.score.reason}) calls=${record.calls.length} tokens=${record.calls.at(-1)?.tokens ?? "missing"} cost=${record.calls.at(-1)?.cost ?? "missing"}`);
      if (consecutiveTechnical >= 2) {
        console.log("JUDGE-STOP two consecutive technical failures; live judging halted, records retained");
        break;
      }
    }
    return;
  }

  if (cmd === "adjudicate") {
    const packetId = args.get("--packet");
    const decision = args.get("--decision");
    const rationale = args.get("--rationale");
    const by = args.get("--by") ?? "operator";
    if (!packetId || !decision || !rationale) throw new Error("--packet, --decision (pass|fail), and --rationale are required");
    const outPath = join(paths.judgments, `${packetId}.json`);
    const prior = readManifest(outPath);
    writeManifest(outPath, adjudicate(prior, { decision, rationale, by }));
    console.log(`ADJUDICATED ${packetId} decision=${decision} by=${by}`);
    return;
  }

  if (cmd === "report") {
    // Offline projection from retained records only: no model calls, no
    // re-execution, no accounting reset.
    const { mapping } = readManifest(paths.mapping);
    const byPacket = Object.fromEntries(readJudgments(id, evalVersion).map((j) => [j.packetId, j]));
    const byAttempt = Object.fromEntries(Object.entries(mapping).map(([pid, m]) => [m.attemptId, { pid, ...m }]));
    // Corpus context frozen with the evaluation; current registry
    // classifications win so a case reclassified after tuning is never
    // presented as independent held-out evidence.
    let corpusInfo = { frozen: state.config?.corpus ?? null, current: null, mismatch: null };
    try {
      corpusInfo = readManifest(join(paths.root, "corpus.json"));
    } catch {
      // No frozen context (pre-registry series): rows classify as unclassified.
    }
    // The live registry classification wins: a case reclassified after this
    // series ran is reported as a regression example, never as held-out.
    const liveClasses = Object.fromEntries(
      Object.entries(loadCorpus({ repoRoot, home: args.get("--home") ?? homedir() }).cases)
        .map(([caseId, entry]) => [caseId, entry.classification]),
    );
    const currentClasses = { ...(corpusInfo.current?.classifications ?? {}), ...liveClasses };
    corpusInfo = { ...corpusInfo, current: { ...(corpusInfo.current ?? {}), classifications: currentClasses } };
    const frozenClasses = corpusInfo.frozen?.cases ?? {};
    const classify = (caseId) => currentClasses[caseId]
      ?? frozenClasses[caseId]?.classification
      ?? (caseId === "dev" ? "development" : "unclassified");
    const rows = state.schedule.map((entry) => {
      const est = state.entries[entry.entryId];
      const agentOutcome = est?.status === "complete" ? est.outcome : "unexecuted";
      const priv = byAttempt[entry.attemptId];
      const resolved = priv?.trace ? join(repoRoot, priv.trace) : retainedAttemptDir(attemptsDir(id), entry, est);
      const dir = resolved ?? join(attemptsDir(id), entry.attemptId);
      const traceLink = resolved ? relative(repoRoot, resolved) : `attempts/${entry.attemptId}`;
      if (!priv) {
        const score = scoreAttempt({ checkPass: null, validation: null, judgment: null, applicable: RUBRIC.criteria.filter((c) => c.mandatory).map((c) => c.id) });
        return { attemptId: entry.attemptId, condition: entry.condition, caseId: entry.caseId, caseClass: classify(entry.caseId), repetition: entry.repetition, agentOutcome, checkPass: null, score, final: score.final, behavior: readBehavior(dir), probe: readProbe(dir), traceLink: existsSync(dir) ? traceLink : "missing" };
      }
      const judged = byPacket[priv.pid];
      const checkPass = priv.checkPass;
      if (!judged) {
        const score = scoreAttempt({ checkPass, validation: null, judgment: null, applicable: readManifest(join(paths.packets, `${priv.pid}.json`)).applicable });
        return { attemptId: entry.attemptId, condition: entry.condition, caseId: entry.caseId, caseClass: classify(entry.caseId), repetition: entry.repetition, agentOutcome, checkPass, score, final: score.final, behavior: readBehavior(dir), probe: readProbe(dir), traceLink: `${traceLink} + evals/${evalVersion}/packets/${priv.pid}.json (unjudged)` };
      }
      const packet = readManifest(join(paths.packets, `${priv.pid}.json`));
      const score = resolvedFinal(
        judged.score?.final
          ? { final: judged.score.final, reason: judged.score.reason, components: judged.score.components }
          : scoreAttempt({ checkPass, validation: judged.validation, judgment: judged.judgment, applicable: packet.applicable }),
        judged,
      );
      return {
        attemptId: entry.attemptId, condition: entry.condition, caseId: entry.caseId,
        caseClass: classify(entry.caseId), repetition: entry.repetition,
        agentOutcome, checkPass, score, final: score.final,
        disputed: judged.validation?.disputed === true, resolution: judged.resolution ?? null,
        behavior: readBehavior(dir),
        probe: readProbe(dir),
        traceLink: `${traceLink} + evals/${evalVersion}/judgments/${priv.pid}.json`,
      };
    });
    let judgeObserved = 0;
    let judgeCalls = 0;
    let missing = state.totals.costMissing ?? 0;
    // Ad-hoc integration rows: retained attempts outside the frozen schedule,
    // provenance-flagged, counted separately from series denominators.
    const scheduledIds = new Set(state.schedule.map((e) => e.attemptId));
    for (const [pid, m] of Object.entries(mapping)) {
      if (scheduledIds.has(m.attemptId)) continue;
      const judged = byPacket[pid];
      const packet = readManifest(join(paths.packets, `${pid}.json`));
      const score = !judged
        ? scoreAttempt({ checkPass: m.checkPass, validation: null, judgment: null, applicable: packet.applicable })
        : resolvedFinal(
          judged.score?.final
            ? { final: judged.score.final, reason: judged.score.reason, components: judged.score.components }
            : scoreAttempt({ checkPass: m.checkPass, validation: judged.validation, judgment: judged.judgment, applicable: packet.applicable }),
          judged,
        );
      rows.push({
        attemptId: m.attemptId, condition: m.condition ?? "unknown", caseId: "dev", caseClass: "development", repetition: 1,
        agentOutcome: "adhoc-retained", adhoc: true, checkPass: m.checkPass, score, final: score.final,
        disputed: judged?.validation?.disputed === true, resolution: judged?.resolution ?? null,
        behavior: m.trace ? readBehavior(join(repoRoot, m.trace)) : null,
        probe: m.trace ? readProbe(join(repoRoot, m.trace)) : null,
        traceLink: `${m.trace ?? m.attemptId} + evals/${evalVersion}/${judged ? `judgments/${pid}.json` : `packets/${pid}.json (unjudged)`}`,
      });
    }
    for (const j of Object.values(byPacket)) {
      for (const call of j.calls ?? []) {
        judgeCalls += call.stub === true ? 0 : 1;
        if (typeof call.cost === "number" && Number.isFinite(call.cost)) judgeObserved += call.cost;
        else if (call.stub !== true) missing += 1;
      }
    }
    // Preserve versions + hashes of Ariadne, skill resources, corpus,
    // configuration, and rubric with the report. Identity hashes come from
    // the first retained attempt manifest; skill roots from every retained
    // attempt so each recorded tree stays visible.
    let identities = null;
    const skills = {};
    for (const entry of state.schedule) {
      let manifest = null;
      try {
        manifest = readManifest(join(attemptsDir(id), entry.attemptId, "records/manifest.json"));
      } catch {
        continue;
      }
      identities = identities ?? manifest.identities ?? null;
      for (const [name, skill] of Object.entries(manifest.skills ?? {})) {
        skills[name] = skills[name] ?? { root: skill.root, files: skill.files };
      }
    }
    const budget = budgetCap(state);
    const versions = {
      corpus: corpusInfo.frozen ?? null,
      rubric: { version: RUBRIC.version, sha256: RUBRIC_SHA256 },
      configuration: {
        model: state.config.model ?? null,
        variant: state.config.variant ?? null,
        agentLimits: state.config.agentLimits ?? null,
        judgeLimits: state.config.judgeLimits ?? null,
        budgetUsd: budget.usd,
        budgetExplicit: budget.explicit,
        budgetSource: budget.source,
      },
      ariadne: identities ? {
        repoHead: identities.repoHead ?? null,
        cliSha256: identities.cli?.sha256 ?? null,
        cliDepsRoot: identities.cliDeps?.root ?? null,
        opencodeSha256: identities.opencode?.sha256 ?? null,
        catalogSha256: identities.catalogSha256 ?? null,
      } : null,
      skills,
      note: "client-observed hashes, not provider revision guarantees",
    };
    // Execution-mode deviation recorded with the series (e.g. sequential
    // attempts followed by bounded-parallel workers) stays visible in the
    // report instead of hiding in commit history.
    let execution = null;
    try {
      execution = readManifest(join(seriesDir(id), "execution.json"));
    } catch {
      execution = null;
    }
    const built = buildReport({
      seriesId: id, label: state.label, evalVersion,
      rows, adhoc: rows.filter((r) => r.adhoc).length,
      corpus: corpusInfo,
      versions,
      execution,
      costs: { judgeCalls, judgeObserved, agentObserved: state.totals.costObserved ?? 0, costMissing: missing },
    });
    writeFileSync(paths.reportMd, `${built.markdown}`);
    writeManifest(paths.reportJson, built.json);
    console.log(`REPORT-OK series=${id} eval=${evalVersion} rows=${rows.length} judged=${built.json.denominators.judged} digest=${built.json.digest.slice(0, 12)}`);
    return;
  }

  console.error("usage: run-score.mjs packets|judge|adjudicate|report --series ID [...]");
  process.exit(2);
}

// Entry guard so the regression test can import extractJudgment without
// running the CLI. Compares real paths: the repo is reachable through
// symlinked prefixes (/mnt/c/... vs /home/.../winhome) that never match as
// raw strings, and a mismatch fails silent (exit 0, no output).
let isEntry = false;
try {
  isEntry = process.argv[1] !== undefined
    && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
} catch {
  isEntry = false;
}
if (isEntry) {
  main().catch((error) => {
    console.error(`SCORE-FAIL ${error.message}`);
    process.exit(1);
  });
}
