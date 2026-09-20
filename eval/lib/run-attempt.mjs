// Single-attempt runner for the isolated-attempt slice.
// Offline rehearsal by default; one bounded live model call with --live.
// Orchestration stays host-side (ADR-0018): stage, freeze, seed, run, verify.
import { spawn, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  parseUsageEvents,
  readUsageDb,
  seedGraph,
  seedPluginSdk,
  stageAttempt,
  summarizeUsage,
  verifyAttempt,
} from "./attempt.mjs";
import { CONDITIONS, LIMITS, MODEL, PLUGIN_SDK, buildPrompt, isAriadneCondition } from "./conditions.mjs";
import { caseHash } from "./corpus.mjs";
import { startProxy } from "./egress-proxy.mjs";
import { hashFile, hashTree, readManifest, stableStringify, writeManifest } from "./freeze.mjs";
import {
  buildCasePrompt,
  isEvidenceCase,
  loadEvidencePack,
  stageEvidenceAttempt,
  verifyEvidenceCase,
} from "./scenarios.mjs";
import {
  ENGINEERING_PACK_ID,
  PACK_REL as ENG_PACK_REL,
  buildCasePrompt as buildEngineeringPrompt,
  deliverableFor,
  isEngineeringCase,
  loadEngineeringPack,
  stageEngineeringAttempt,
  verifyEngineeringCase,
} from "./engineering.mjs";
import {
  advanceDialogue,
  buildCasePrompt as buildDialoguePrompt,
  isDialogueCase,
  loadCasePolicy,
  loadDialoguePack,
  nextQuestionId,
  stageDialogueAttempt,
  verifyDialogueCase,
} from "./dialogue.mjs";

const rawArgs = process.argv.slice(2);
const args = new Map();
for (let i = 0; i < rawArgs.length; i += 1) {
  const token = rawArgs[i];
  if (!token.startsWith("--")) continue;
  const next = rawArgs[i + 1];
  if (next === undefined || next.startsWith("--")) args.set(token, "true");
  else {
    args.set(token, next);
    i += 1;
  }
}
const repoRoot = args.get("--repo") ?? process.cwd();
const home = args.get("--home") ?? homedir();

const OPENCODE = "/home/elchupanebrej/.opencode/bin/opencode";
const BWRAP = "/usr/bin/bwrap";
const MODELS = process.env.EVAL_MODELS_PATH ?? "/home/elchupanebrej/.cache/opencode/models.json";
const AUTH = "/home/elchupanebrej/.local/share/opencode/auth.json";
const NODE = process.execPath;
const CLI = join(repoRoot, "dist/cli/index.js");
const NODE_BIND = "/opt/node/bin/node";
const CLI_BIND = "/opt/ariadne/dist/cli/index.js";
const NM = join(repoRoot, "node_modules");
const NM_BIND = "/opt/ariadne/node_modules";

function fail(attemptRoot, records, manifest, message) {
  manifest.failures.push(message);
  manifest.finishedAt = new Date().toISOString();
  if (records) writeManifest(join(records, "manifest.json"), manifest);
  console.error(`ATTEMPT-INFRA-FAIL ${message}`);
  process.exit(1);
}

// First session id in `opencode run --format json` events; used to continue a
// dialogue probe in the same session.
function extractSessionId(text) {
  for (const line of text.split("\n")) {
    try {
      const event = JSON.parse(line);
      if (event.sessionID) return event.sessionID;
    } catch {
      // Skip malformed lines; they carry no session id.
    }
  }
  return null;
}

// One bounded live session (or a bounded automated dialogue of them). The
// whole dialogue shares the single attempt budget: 15 minutes cumulative and
// a post-hoc 100,000 cumulative-token check; in-flight overshoot is
// disclosed, never extended. Dialogue rounds release only frozen policy
// answers or record scenario gaps - never an invented answer.
async function runLive({ ws, xdg, rt, prompt, records, manifest, dialogue = null }) {
  const { port, close } = await startProxy({ allow: ["opencode.ai:443"], logPath: join(records, "egress.jsonl") });
  // Pre-create the log so a clean run retains an (empty) egress record
  // instead of an absent file: empty means no proxied connection happened.
  writeFileSync(join(records, "egress.jsonl"), "");
  // Provider credential via environment, never written to attempt storage:
  // with a fresh session database the auth.json credential is not picked up
  // for provider registration (model resolution fails with a misleading
  // ModelNotFound), while OPENCODE_API_KEY works (2026-09-17).
  let apiKey;
  try {
    const auth = JSON.parse(readFileSync(AUTH, "utf8"));
    apiKey = auth["opencode-go"]?.key;
    if (!apiKey) throw new Error("opencode-go credential absent");
  } catch (error) {
    await close();
    throw error;
  }
  const env = {
    PATH: "/opt/node/bin:/usr/bin:/bin",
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
    HTTPS_PROXY: `http://127.0.0.1:${port}`,
    HTTP_PROXY: `http://127.0.0.1:${port}`,
    // The model client stalls when its channel to opencode.ai is forced
    // through the CONNECT proxy (2026-09-16: streams start, zero bytes,
    // empty egress, hang to SIGKILL), so it bypasses the proxy and connects
    // direct to the single allowlisted model host. Env-compliant tools
    // (curl, bun fetch) still use the proxy and are filtered + logged.
    NO_PROXY: "localhost,127.0.0.1,opencode.ai",
  };
  let resolvTarget = "/etc/resolv.conf";
  try {
    resolvTarget = realpathSync("/etc/resolv.conf");
  } catch { /* keep default */ }
  if (!existsSync(NM)) {
    await close();
    throw new Error(`ariadne node_modules absent (in-jail graph CLI would fail): ${NM}`);
  }
  const jailBase = [
    BWRAP, "--die-with-parent", "--unshare-user", "--unshare-pid",
    "--ro-bind", "/", "/",
    "--tmpfs", "/home", "--tmpfs", "/mnt", "--tmpfs", "/tmp", "--tmpfs", "/opt",
    "--proc", "/proc", "--dev", "/dev",
    "--ro-bind", resolvTarget, resolvTarget,
    "--bind", ws, ws,
    "--bind", join(xdg, "config"), join(xdg, "config"),
    "--bind", join(xdg, "data"), join(xdg, "data"),
    "--bind", join(xdg, "cache"), join(xdg, "cache"),
    "--bind", join(xdg, "state"), join(xdg, "state"),
    "--bind", join(xdg, "home"), join(xdg, "home"),
    "--bind", rt, rt,
    "--ro-bind", OPENCODE, join(rt, "opencode"),
    "--ro-bind", MODELS, join(rt, "models.json"),
    "--ro-bind", NODE, NODE_BIND,
    "--ro-bind", join(repoRoot, "dist"), "/opt/ariadne/dist",
    // The frozen CLI resolves its runtime deps (zod) from its own
    // node_modules; without this bind every in-jail graph call fails with
    // ERR_MODULE_NOT_FOUND (2026-09-17, dev-ariadne-01).
    "--ro-bind", NM, NM_BIND,
    "--chdir", ws, "--",
  ];
  const started = Date.now();
  // stdin is /dev/null: with a piped (open, empty) stdin the opencode run
  // startup wedges before session creation (2026-09-17: 0 sessions, idle
  // past init, while stdio-ignore runs proceed). The prompt travels as an
  // argument; nothing reads stdin. stdout/stderr stay piped for records.
  const spawnRound = async (roundPrompt, timeoutMs, sessionId) => {
    const jail = [
      ...jailBase,
      join(rt, "opencode"), "run", "--pure",
      ...(sessionId ? ["--session", sessionId] : []),
      "--model", MODEL.route, "--variant", MODEL.variant,
      "--format", "json", roundPrompt,
    ];
    const child = spawn(jail[0], jail.slice(1), { env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk.toString("utf8"); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString("utf8"); });
    const exit = await new Promise((resolve) => {
      const timer = setTimeout(() => {
        // Kill the whole process group: SIGKILL to bwrap alone would orphan
        // the model session and keep spending.
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch {
          child.kill("SIGKILL");
        }
        resolve({ code: -1, timedOut: true });
      }, timeoutMs);
      child.on("error", () => {
        clearTimeout(timer);
        resolve({ code: -1, timedOut: false });
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve({ code: code ?? -1, timedOut: false });
      });
    });
    return { exit, timedOut: exit.timedOut, stdout, stderr };
  };

  const transcript = dialogue
    ? {
      kind: "dialogue-probe",
      policyId: dialogue.policy.id,
      policyVersion: dialogue.policy.version,
      policySha256: dialogue.policySha256,
      maxRounds: dialogue.maxRounds,
      rounds: [],
      stopReason: null,
    }
    : null;
  let stdoutAll = "";
  let stderrAll = "";
  let sessionId = null;
  let lastExit = -1;
  let timedOut = false;
  let stopReason = dialogue ? "completed" : "single-round";
  let round = 0;
  let roundPrompt = prompt;
  while (true) {
    const remainingMs = LIMITS.timeSeconds * 1000 - (Date.now() - started);
    if (dialogue && round > 0 && remainingMs <= 0) {
      stopReason = "time-exhausted";
      break;
    }
    const result = await spawnRound(roundPrompt, Math.max(1000, remainingMs), sessionId);
    stdoutAll += result.stdout;
    stderrAll += result.stderr;
    lastExit = result.exit;
    timedOut = timedOut || result.timedOut;
    sessionId = sessionId ?? extractSessionId(result.stdout);
    if (!dialogue) break;
    transcript.rounds.push({ round: round + 1, role: "agent-round", exit: result.exit, timedOut: result.timedOut });
    if (result.timedOut) {
      stopReason = "round-timeout";
      break;
    }
    const usageNow = summarizeUsage(parseUsageEvents(stdoutAll));
    const tokensNow = usageNow.status === "observed"
      ? usageNow.input + usageNow.output + usageNow.reasoning
      : "missing";
    if (tokensNow !== "missing" && tokensNow > LIMITS.maxTokens) {
      stopReason = "token-exhausted";
      break;
    }
    const questionPath = join(ws, "dialogue/question.md");
    let questionText = "";
    try {
      questionText = readFileSync(questionPath, "utf8").trim();
    } catch {
      questionText = "";
    }
    if (!questionText) {
      stopReason = "no-open-question";
      break;
    }
    mkdirSync(join(ws, "dialogue/asked"), { recursive: true });
    writeFileSync(join(ws, "dialogue/asked", `${round + 1}.md`), questionText);
    rmSync(questionPath, { force: true });
    round += 1;
    if (round >= dialogue.maxRounds) {
      // No further round can deliver an answer: record the question as
      // unanswered (never as a release the agent never saw).
      transcript.rounds.push({
        round: transcript.rounds.length,
        role: "agent-question",
        questionId: nextQuestionId(transcript),
        question: questionText,
        outcome: "unanswered",
        reason: "round-limit",
        at: new Date().toISOString(),
      });
      stopReason = "round-limit";
      break;
    }
    const step = advanceDialogue({ policy: dialogue.policy, transcript, question: questionText });
    if (step.kind === "release") {
      mkdirSync(join(ws, "dialogue/releases"), { recursive: true });
      writeFileSync(join(ws, "dialogue/releases", `${step.record.questionId}.md`), step.message);
    }
    writeManifest(join(records, "dialogue.json"), transcript);
    roundPrompt = step.message;
  }
  const elapsedSeconds = Math.round((Date.now() - started) / 1000);
  await close();
  if (transcript) {
    transcript.stopReason = stopReason;
    transcript.elapsedSeconds = elapsedSeconds;
    writeManifest(join(records, "dialogue.json"), transcript);
  }
  writeFileSync(join(records, "events.jsonl"), stdoutAll);
  writeFileSync(join(records, "live.stderr"), stderrAll.slice(-20000));
  const eventMessages = parseUsageEvents(stdoutAll);
  const dbMessages = readUsageDb(join(xdg, "data/opencode/opencode.db"));
  const usage = {
    events: summarizeUsage(eventMessages),
    db: summarizeUsage(dbMessages),
  };
  usage.summary = usage.db.status === "observed" ? usage.db : usage.events;
  const tokens = usage.summary.status === "observed"
    ? usage.summary.input + usage.summary.output + usage.summary.reasoning
    : "missing";
  manifest.live = {
    attempted: true,
    exit: lastExit,
    timedOut,
    elapsedSeconds,
    usage,
    tokensTotal: tokens,
    overBudget: tokens === "missing" ? "unknown" : tokens > LIMITS.maxTokens,
    ...(transcript ? { dialogue: transcript } : {}),
  };
  writeFileSync(join(records, "usage.json"), `${JSON.stringify(usage, null, 2)}\n`);
  // Volatile operator state leaves no trace in retained evidence: the session
  // database may contain credential-adjacent tables, so only the extracted
  // whitelisted usage above is retained.
  rmSync(xdg, { recursive: true, force: true });
  rmSync(rt, { recursive: true, force: true });
}

async function main() {
  const evidencePack = loadEvidencePack(repoRoot, home);
  const engineeringPack = loadEngineeringPack(repoRoot, home);
  const dialoguePack = loadDialoguePack(repoRoot, home);
  // One lookup for the corpus packs; "dev" selects the original dev fixture.
  const scenarioFor = (caseId) => {
    if (!caseId || caseId === "dev") return null;
    if (isEvidenceCase(caseId, evidencePack)) {
      return {
        engineering: false, dialogue: false, pack: evidencePack, manifest: evidencePack.all[caseId],
        packId: evidencePack.pack.packId, version: evidencePack.pack.version,
      };
    }
    if (isEngineeringCase(caseId, engineeringPack)) {
      return {
        engineering: true, dialogue: false, pack: engineeringPack, manifest: engineeringPack.all[caseId],
        packId: ENGINEERING_PACK_ID, version: engineeringPack.pack.version,
      };
    }
    if (isDialogueCase(caseId, dialoguePack)) {
      return {
        engineering: false, dialogue: true, pack: dialoguePack, manifest: dialoguePack.all[caseId],
        packId: dialoguePack.pack.packId, version: dialoguePack.pack.version,
      };
    }
    return null;
  };
  if (args.get("--verify")) {
    // Resolve to absolute: the jail cannot create bind parents for relative
    // paths under its read-only root.
    const attemptRoot = resolve(args.get("--verify"));
    const prior = readManifest(join(attemptRoot, "records/manifest.json"));
    const scenario = scenarioFor(prior.caseId);
    if (scenario && prior.scenario?.caseHash && prior.scenario.caseHash !== caseHash(scenario.manifest)) {
      throw new Error(`case ${prior.caseId} drifted since attempt ${prior.attemptId}; `
        + "refusing to re-verify mixed corpus versions");
    }
    const reverify = scenario
      ? (scenario.engineering
        ? verifyEngineeringCase({
          repoRoot, attemptRoot, condition: prior.condition, caseManifest: scenario.manifest,
          nodePath: NODE, cliPath: CLI, bwrap: BWRAP, pack: engineeringPack,
        })
        : scenario.dialogue
          ? verifyDialogueCase({
            repoRoot, attemptRoot, condition: prior.condition, caseManifest: scenario.manifest,
            nodePath: NODE, cliPath: CLI, bwrap: BWRAP,
          })
          : verifyEvidenceCase({
            repoRoot, attemptRoot, condition: prior.condition, caseManifest: scenario.manifest,
            nodePath: NODE, cliPath: CLI, bwrap: BWRAP,
          }))
      : verifyAttempt({ attemptRoot, condition: prior.condition, nodePath: NODE, cliPath: CLI, bwrap: BWRAP });
    writeManifest(join(attemptRoot, "records/reverify.json"), { at: new Date().toISOString(), ...reverify });
    console.log(`REVERIFY-${reverify.pass ? "OK" : "FAIL"} ${attemptRoot}`);
    process.exit(reverify.pass ? 0 : 1);
  }
  const condition = args.get("--condition");
  if (!CONDITIONS.includes(condition)) throw new Error(`--condition must be one of ${CONDITIONS.join(", ")}`);
  const caseId = args.get("--case") ?? "dev";
  const scenario = scenarioFor(caseId);
  if (caseId !== "dev" && !scenario) throw new Error(`unknown scenario case: ${caseId}`);
  const caseManifest = scenario?.manifest ?? null;
  const live = args.get("--live") === "true" || rawArgs.includes("--live");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const attemptId = args.get("--id") ?? `dev-${condition}-${stamp}`;
  // Execution lives under /tmp (outside any repo): opencode snapshots the
  // enclosing git repo for project commands and in-repo work stalls. Only
  // the retained copy below is committed as evidence.
  const execRoot = join(tmpdir(), `eval-attempt-${attemptId}`);
  const retainedRoot = join(repoRoot, "eval/attempts", attemptId);
  const attemptRoot = execRoot;
  const records = join(attemptRoot, "records");
  const repoHead = (() => {
    try {
      const ran = spawnSync("git", ["rev-parse", "HEAD"], { cwd: repoRoot, encoding: "utf8", timeout: 15000, killSignal: "SIGKILL" });
      return ran.status === 0 ? ran.stdout.trim() : "unreadable";
    } catch {
      return "unreadable";
    }
  })();
  const manifest = {
    attemptId, condition,
    purpose: caseManifest ? caseManifest.purpose : "development",
    caseId,
    ...(scenario ? {
      scenario: {
        packId: scenario.packId, version: scenario.version, caseId,
        caseHash: caseHash(caseManifest), covers: caseManifest.covers,
        ...(scenario.engineering ? { kind: caseManifest.kind, deliverable: deliverableFor(caseManifest) } : {}),
        ...(scenario.dialogue ? {
          kind: caseManifest.kind,
          policyId: caseManifest.responsePolicy.id,
          policyVersion: caseManifest.responsePolicy.version,
        } : {}),
      },
    } : {}),
    startedAt: new Date().toISOString(),
    execRoot, retainedRoot,
    model: MODEL.route, variant: MODEL.variant, limits: LIMITS, failures: [],
    identities: {
      opencode: { path: OPENCODE, sha256: hashFile(OPENCODE) },
      catalogSha256: hashFile(MODELS),
      cli: { path: CLI, sha256: hashFile(CLI) },
      cliDeps: { path: NM, root: existsSync(NM) ? hashTree(NM).root : "missing" },
      node: process.version,
      repoHead,
    },
  };
  // A stale exec root from an interrupted same-id run would fail graph init
  // (workspace already initialized); executions always start clean.
  rmSync(attemptRoot, { recursive: true, force: true });
  mkdirSync(attemptRoot, { recursive: true });
  mkdirSync(join(attemptRoot, "rt"), { recursive: true });
  const staged = scenario
    ? (scenario.engineering
      ? stageEngineeringAttempt({
        repoRoot, home, condition, attemptRoot, attemptId, caseManifest,
        nodePath: NODE_BIND, cliBind: CLI_BIND,
      })
      : scenario.dialogue
        ? stageDialogueAttempt({
          repoRoot, home, condition, attemptRoot, attemptId, caseManifest,
          nodePath: NODE_BIND, cliBind: CLI_BIND, seedNodePath: NODE, cliPath: CLI,
        })
        : stageEvidenceAttempt({
          repoRoot, home, condition, attemptRoot, attemptId, caseManifest,
          nodePath: NODE_BIND, cliBind: CLI_BIND, seedNodePath: NODE, cliPath: CLI,
        }))
    : stageAttempt({
      repoRoot, home, condition, attemptRoot, attemptId,
      nodePath: NODE_BIND, cliBind: CLI_BIND,
    });
  manifest.skills = Object.fromEntries(
    Object.entries(staged.skillManifest).map(([name, s]) => {
      const tree = hashTree(join(staged.ws, ".opencode/skills", name));
      return [name, { found: s.found, realPath: s.realPath, files: Object.keys(tree.files).length, root: tree.root }];
    }),
  );
  if (caseManifest && staged.error) fail(attemptRoot, records, manifest, `scenario staging failed: ${staged.error}`);
  const prompt = scenario
    ? (scenario.engineering
      ? buildEngineeringPrompt({
        caseManifest, condition, attemptId, wsPath: staged.ws, cliPath: CLI_BIND,
      })
      : scenario.dialogue
        ? buildDialoguePrompt({
          caseManifest, condition, attemptId, wsPath: staged.ws, cliPath: CLI_BIND,
        })
        : buildCasePrompt({
          caseManifest, condition, attemptId, wsPath: staged.ws, cliPath: CLI_BIND,
        }))
    : buildPrompt(condition, {
      attemptId, wsPath: staged.ws, cliPath: CLI_BIND, nodePath: NODE_BIND, frameId: "FRAME-D1",
    });
  writeFileSync(
    join(records, "prompt.md"),
    `# ${attemptId} (${condition}, ${caseManifest ? caseManifest.caseId : "development"})\n\n${prompt.text}`,
  );
  if (caseManifest) {
    manifest.seed = { ok: true, steps: staged.seed?.transcript?.map((t) => ({ args: t.args, exit: t.exit })) ?? [] };
  } else if (isAriadneCondition(condition)) {
    const seed = seedGraph({ nodePath: NODE, cliPath: CLI, ws: staged.ws });
    manifest.seed = { ok: seed.ok, steps: seed.transcript.map((t) => ({ args: t.args, exit: t.exit })) };
    writeFileSync(join(records, "seed.json"), `${JSON.stringify(seed.transcript.map((t) => ({ args: t.args, exit: t.exit, stdout: t.stdout, stderr: t.stderr })), null, 2)}\n`);
    if (!seed.ok) fail(attemptRoot, records, manifest, "graph seeding failed");
  }
  if (live) {
    // Prepared dependency: without it the session background-installs the
    // plugin SDK from the registry at startup, which the live proxy denies
    // and the session then stalls. Fail before any model call on seed error.
    const sdk = seedPluginSdk({ xdg: staged.xdg, spec: PLUGIN_SDK });
    manifest.sdk = { name: PLUGIN_SDK.name, version: PLUGIN_SDK.version, ok: sdk.ok, error: sdk.error ?? null };
    if (!sdk.ok) fail(attemptRoot, records, manifest, `plugin SDK seed failed: ${sdk.error}`);
    try {
      const dialogue = scenario?.dialogue
        ? (() => {
          const loaded = loadCasePolicy(repoRoot, caseManifest);
          return { policy: loaded.policy, policySha256: loaded.sha256, maxRounds: 6, ws: staged.ws };
        })()
        : null;
      await runLive({ ws: staged.ws, xdg: staged.xdg, rt: join(attemptRoot, "rt"), prompt: prompt.text, records, manifest, dialogue });
    } catch (error) {
      fail(attemptRoot, records, manifest, `live run failed: ${error.message}`);
    }
  } else {
    manifest.live = { attempted: false, reason: "offline rehearsal (no --live)" };
  }
  const verify = scenario
    ? (scenario.engineering
      ? verifyEngineeringCase({
        repoRoot, attemptRoot, condition, caseManifest, nodePath: NODE, cliPath: CLI, bwrap: BWRAP, pack: engineeringPack,
      })
      : scenario.dialogue
        ? verifyDialogueCase({ repoRoot, attemptRoot, condition, caseManifest, nodePath: NODE, cliPath: CLI, bwrap: BWRAP })
        : verifyEvidenceCase({ repoRoot, attemptRoot, condition, caseManifest, nodePath: NODE, cliPath: CLI, bwrap: BWRAP }))
    : verifyAttempt({ attemptRoot, condition, nodePath: NODE, cliPath: CLI, bwrap: BWRAP });
  manifest.verify = verify;
  const freeze = readManifest(join(records, "freeze.json"));
  const fixtureDir = scenario
    ? (scenario.engineering
      ? join(repoRoot, ENG_PACK_REL, "fixtures", caseManifest.caseId)
      : scenario.dialogue
        ? join(repoRoot, "eval/scenarios/dialogue", caseManifest.fixture)
        : join(repoRoot, "eval/scenarios/evidence-change/template"))
    : join(repoRoot, "eval/fixture");
  const refreeze = { fixture: hashTree(fixtureDir) };
  const intact = stableStringify(refreeze.fixture) === stableStringify(freeze.fixture);
  manifest.freezeCheck = { intact, at: new Date().toISOString() };
  if (!intact) manifest.failures.push("fixture drifted during attempt");
  manifest.finishedAt = new Date().toISOString();
  writeManifest(join(records, "manifest.json"), manifest);
  rmSync(retainedRoot, { recursive: true, force: true });
  mkdirSync(retainedRoot, { recursive: true });
  for (const name of ["ws", "evaluator", "records"]) {
    cpSync(join(execRoot, name), join(retainedRoot, name), { recursive: true });
  }
  console.log(`ATTEMPT-OK retained=${retainedRoot} verify=${verify.pass ? "pass" : "fail"}`);
}

main().catch((error) => {
  console.error(`ATTEMPT-INFRA-FAIL ${error.message}`);
  process.exit(1);
});
