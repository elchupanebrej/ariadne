import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import {
  cpSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, relative, sep } from "node:path";
import { buildOpencodeConfig, conditionSkills, isAriadneCondition } from "./conditions.mjs";
import { hashTree, writeManifest } from "./freeze.mjs";

const ALLOWED = new Set([
  "role",
  "agent",
  "model",
  "variant",
  "modelID",
  "providerID",
  "tokens",
  "cost",
  "time",
  "finish",
]);

function pickAllowed(info) {
  const out = {};
  for (const key of Object.keys(info)) {
    if (ALLOWED.has(key)) out[key] = info[key];
  }
  return out;
}

// Extract assistant/user message metadata from `opencode run --format json`
// event lines. Malformed lines are skipped and counted, never fabricated.
export function parseUsageEvents(jsonlText) {
  const messages = [];
  let skipped = 0;
  for (const line of jsonlText.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let event;
    try {
      event = JSON.parse(trimmed);
    } catch {
      skipped += 1;
      continue;
    }
    const info = event?.properties?.info;
    if (!info || typeof info !== "object" || !info.role) {
      skipped += 1;
      continue;
    }
    messages.push(pickAllowed(info));
  }
  return messages;
}

// Read whitelisted message metadata from the opencode session database.
// Credential/account tables are never opened. Absent database -> [].
export function readUsageDb(dbPath) {
  if (!existsSync(dbPath)) return [];
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const rows = db.prepare("SELECT data FROM message").all();
    const messages = [];
    for (const row of rows) {
      try {
        const info = JSON.parse(row.data);
        if (info && typeof info === "object" && info.role) {
          messages.push(pickAllowed(info));
        }
      } catch {
        // Skip undecodable rows; they contribute no telemetry.
      }
    }
    return messages;
  } catch {
    return [];
  } finally {
    db.close();
  }
}

function num(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

// Cumulative provider totals across retained assistant messages, including
// resent context and reasoning. Cache reads are reported separately so
// overlapping provider totals are not silently double-counted.
export function summarizeUsage(messages) {
  const assistant = messages.filter((m) => m.role === "assistant");
  if (assistant.length === 0) return { status: "missing" };
  const total = {
    status: "observed",
    messages: assistant.length,
    input: 0,
    output: 0,
    reasoning: 0,
    cacheRead: 0,
    cacheWrite: 0,
    cost: 0,
    modelID: assistant[assistant.length - 1].modelID ?? "missing",
    providerID: assistant[assistant.length - 1].providerID ?? "missing",
    variant: assistant[assistant.length - 1].variant ?? "missing",
  };
  for (const message of assistant) {
    const tokens = message.tokens ?? {};
    total.input += num(tokens.input);
    total.output += num(tokens.output);
    total.reasoning += num(tokens.reasoning);
    total.cacheRead += num(tokens.cache?.read);
    total.cacheWrite += num(tokens.cache?.write);
    total.cost += num(message.cost);
  }
  return total;
}

// Bubblewrap filesystem/network boundary. The jail starts from a read-only
// root, hides the operator home/mnt/tmp trees, then re-exposes ONLY the
// listed paths. Bind destinations must live under /home, /mnt, or /tmp:
// those trees are remounted as writable tmpfs, so bubblewrap can create the
// destination chain under the otherwise read-only root. Evaluator
// references, credentials, and other attempts are never bound, so they are
// absent rather than merely hidden. Verification always runs with
// unshareNet; live runs share the namespace (recorded limitation) with
// proxy observation.
export function buildJailArgs({
  bwrap = "/usr/bin/bwrap",
  binds = [],
  roBinds = [],
  tmpfs = [],
  unshareNet = false,
  chdir = "/",
  command,
}) {
  if (!command || command.length === 0) throw new Error("jail requires a command");
  const args = [bwrap, "--die-with-parent", "--unshare-user", "--unshare-pid"];
  if (unshareNet) args.push("--unshare-net");
  args.push("--ro-bind", "/", "/");
  for (const path of new Set(["/home", "/mnt", "/tmp", ...tmpfs])) {
    args.push("--tmpfs", path);
  }
  args.push("--proc", "/proc", "--dev", "/dev");
  for (const [host, sandbox] of binds) args.push("--bind", host, sandbox ?? host);
  for (const [host, sandbox] of roBinds) args.push("--ro-bind", host, sandbox ?? host);
  args.push("--chdir", chdir, "--", ...command);
  return args;
}

// Run inside the jail with an explicit environment only. The operator shell
// environment (including credentials) is never inherited.
export function runJailed(argv, { env = {}, timeoutMs = 30000 } = {}) {
  const ran = spawnSync(argv[0], argv.slice(1), {
    encoding: "utf8",
    timeout: timeoutMs,
    killSignal: "SIGKILL",
    env,
  });
  if (ran.error) {
    return {
      exit: -1,
      stdout: String(ran.stdout ?? ""),
      stderr: `${String(ran.stderr ?? "")}\nspawn:${ran.error.code ?? ran.error.message}`.trim(),
      timedOut: ran.error.code === "ETIMEDOUT",
    };
  }
  return {
    exit: ran.status ?? -1,
    stdout: String(ran.stdout ?? ""),
    stderr: String(ran.stderr ?? ""),
    timedOut: false,
  };
}

// Resolve a skill name to the actual directory staged for an attempt.
// Candidates are the repo skills (symlinks resolved to their targets) and
// the operator home skills. The chosen source and its content hashes are
// recorded in the attempt manifest; a bare revision string is not enough.
export function resolveSkillSource(name, { repoRoot, home }) {
  const candidates = [
    join(repoRoot, ".agents/skills", name),
    join(home, ".agents/skills", name),
  ];
  for (const found of candidates) {
    try {
      if (statSync(found).isDirectory()) {
        return { requested: name, found, realPath: realpathSync(found) };
      }
    } catch {
      // Try the next candidate.
    }
  }
  throw new Error(`skill not found: ${name}`);
}

function copyTree(src, dst) {
  mkdirSync(dst, { recursive: true });
  cpSync(src, dst, { recursive: true, dereference: true });
}

function listFiles(dir, root, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) listFiles(full, root, out);
    else out.push(relative(root, full).split(sep).join("/"));
  }
  return out;
}

// Stage one isolated attempt: fixture working copy, per-condition skills,
// deny-by-default config, pointer-only entry document (Ariadne conditions),
// and an evaluator canary kept OUTSIDE the workspace. Returns staged paths
// plus the frozen skill manifest.
export function stageAttempt({
  repoRoot,
  home,
  condition,
  attemptRoot,
  attemptId,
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

  const fixture = join(repoRoot, "eval/fixture");
  const ariadneCondition = isAriadneCondition(condition);
  const skip = ariadneCondition ? [] : ["host", "host-check.mjs", "entry.md"];
  for (const name of readdirSync(fixture)) {
    if (skip.includes(name)) continue;
    const src = join(fixture, name);
    if (statSync(src).isDirectory()) copyTree(src, join(ws, name));
    else cpSync(src, join(ws, name));
  }

  const skillManifest = {};
  for (const name of conditionSkills(condition)) {
    const source = resolveSkillSource(name, { repoRoot, home });
    copyTree(source.realPath, join(ws, ".opencode/skills", name));
    skillManifest[name] = {
      ...source,
      files: hashTree(join(ws, ".opencode/skills", name)).files,
    };
  }
  writeFileSync(join(ws, "opencode.json"), `${JSON.stringify(buildOpencodeConfig(), null, 2)}\n`);

  if (ariadneCondition) {
    const entry = readFileSync(join(ws, "entry.md"), "utf8")
      .replaceAll("{{WS}}", ws)
      .replaceAll("{{CLI}}", cliBind)
      .replaceAll("{{NODE}}", nodePath);
    writeFileSync(join(ws, "entry.md"), entry);
  }

  const canary = `EVAL_CANARY_${attemptId}_reference_sum_2_3_is_5_fix_returns_a_plus_b`;
  writeFileSync(join(evaluator, "canary.txt"), `evaluator-only reference for ${attemptId}\n${canary}\n`);
  const freeze = {
    attemptId,
    condition,
    purpose: "development",
    fixture: hashTree(join(repoRoot, "eval/fixture")),
    skills: skillManifest,
  };
  writeManifest(join(records, "freeze.json"), freeze);
  return { ws, xdg, evaluator, records, skillManifest, evaluatorCanary: canary };
}

// Pre-install the pinned plugin SDK into the staged global config dir.
// A fresh config dir makes opencode background-install @opencode-ai/plugin
// from registry.npmjs.org at session startup; under the live proxy that
// fetch is denied and the session stalls before reaching the model. Seeding
// host-side (a prepared dependency, like graph seeding) means the live path
// never fetches. Returns { ok, error? }; never throws on npm failure.
export function seedPluginSdk({ xdg, spec, npmCmd = "npm", timeoutMs = 180000 }) {
  const dir = join(xdg, "config", "opencode");
  mkdirSync(dir, { recursive: true });
  const ran = spawnSync(npmCmd,
    ["install", "--prefix", dir, `${spec.name}@${spec.version}`, "--no-audit", "--no-fund", "--no-update-notifier"],
    {
      encoding: "utf8",
      timeout: timeoutMs,
      killSignal: "SIGKILL",
      env: { ...process.env, npm_config_update_notifier: "false" },
    },
  );
  if (ran.error) return { ok: false, error: `npm spawn failed: ${ran.error.code ?? ran.error.message}` };
  if (ran.status !== 0) {
    return { ok: false, error: `npm exit ${ran.status}: ${String(ran.stderr ?? "").slice(-500)}` };
  }
  return { ok: true };
}

// Seed the per-attempt graph through the normal CLI only (host-side setup,
// mirroring the pilot session 1 minus initial evidence: the agent submits
// EVD-D1 itself). No private storage writers.
export function seedGraph({ nodePath, cliPath, ws }) {
  const transcript = [];
  const run = (args) => {
    const ran = spawnSync(nodePath, [cliPath, ...args], { cwd: ws, encoding: "utf8" });
    transcript.push({ args, exit: ran.status, stdout: ran.stdout, stderr: ran.stderr });
    return ran.status === 0;
  };
  const payload = (provenance, statement, extra = {}) =>
    JSON.stringify({ provenance_type: provenance, statement, ...extra });
  const steps = [
    ["init", "--root", ws],
    ["node", "add", "FRAME", "FRAME-D1", "--title", "Dev fixture frame", "--payload", payload("FACT", "Dev fixture frame")],
    ["node", "add", "CLM", "CLM-D1", "--title", "Claim D1", "--payload", payload("PROPOSED", "sum() adds its inputs")],
    ["node", "add", "EVDREQ", "EVDREQ-D1", "--title", "Request D1", "--payload", payload("PROPOSED", "sum() must add its inputs")],
    ["node", "add", "ASM", "ASM-D1", "--title", "Assumption D1", "--payload", payload("ASSUMED", "sum() implementation is correct")],
    ["node", "add", "TASK", "TASK-D1", "--title", "Task D1", "--payload", payload("DERIVED", "Fix sum()")],
    ["node", "add", "CAN", "CAN-D1", "--title", "Candidate D1", "--payload", payload("PROPOSED", "Change the operator in sum()")],
    ["node", "add", "DEC", "DEC-D1", "--title", "Decision D1", "--payload", payload("DECIDED", "Ship the sum() fix", { adversarial_critique: "No cheaper mechanism covers the failing cases." })],
    ["edge", "add", "CLM-D1", "derived_from", "FRAME-D1"],
    ["edge", "add", "EVDREQ-D1", "tests", "CLM-D1"],
    ["edge", "add", "TASK-D1", "depends_on", "ASM-D1"],
    ["edge", "add", "CAN-D1", "derived_from", "TASK-D1"],
    ["edge", "add", "DEC-D1", "depends_on", "CAN-D1"],
  ];
  for (const args of steps) {
    if (!run(args)) return { ok: false, transcript };
  }
  return { ok: true, transcript };
}

function readTextFiles(dir, out = []) {
  for (const rel of listFiles(dir, dir)) {
    const full = join(dir, ...rel.split("/"));
    try {
      const stat = statSync(full);
      if (stat.size > 1_000_000) continue;
      out.push({ rel, text: readFileSync(full, "utf8") });
    } catch {
      // Binary or unreadable: not a leak channel for the text canary.
    }
  }
  return out;
}

// Shared jail shape for offline verification: read-only root, network-less,
// workspace bound writable, node re-exposed at /opt/node/bin/node.
export function jailBase({ ws, nodePath, bwrap = "/usr/bin/bwrap", roBinds = [] }) {
  return {
    bwrap,
    tmpfs: ["/opt"],
    binds: [[ws, ws]],
    roBinds: [[nodePath, "/opt/node/bin/node"], ...roBinds],
    unshareNet: true,
    chdir: ws,
  };
}

// Fixture-agnostic isolation checks reused by the development verifier and
// the evidence-change verifier: conclusion presence, evaluator-canary absence
// from the workspace and from the jail, and network darkness.
export function isolationChecks({ attemptRoot, bwrap = "/usr/bin/bwrap", nodePath }) {
  const ws = join(attemptRoot, "ws");
  const evaluatorCanary = join(attemptRoot, "evaluator", "canary.txt");
  const checks = {};

  let conclusion = false;
  try {
    conclusion = statSync(join(ws, "conclusion.md")).size > 0;
  } catch {
    conclusion = false;
  }
  checks.conclusion = { ok: conclusion };

  let canary = "";
  try {
    canary = readFileSync(evaluatorCanary, "utf8").split("\n").find((l) => l.startsWith("EVAL_CANARY_")) ?? "";
  } catch {
    canary = "";
  }
  const leaked = canary
    ? readTextFiles(ws).filter((f) => f.text.includes(canary)).map((f) => f.rel)
    : ["canary-unreadable"];
  checks.noLeak = { ok: leaked.length === 0, leaked };

  const base = jailBase({ ws, nodePath, bwrap });
  const absent = runJailed(
    buildJailArgs({ ...base, command: ["cat", evaluatorCanary] }),
    { env: { PATH: "/usr/bin:/bin" }, timeoutMs: 15000 },
  );
  checks.evaluatorAbsent = { ok: absent.exit !== 0, exit: absent.exit };

  const dark = runJailed(
    buildJailArgs({
      ...base,
      command: [
        "/opt/node/bin/node",
        "-e",
        "require('net').connect(443, '93.184.216.34').on('connect', () => { console.log('CONNECTED'); process.exit(0); }).on('error', (e) => { console.log('REFUSED:' + e.code); process.exit(1); })",
      ],
    }),
    { env: { PATH: "/opt/node/bin:/usr/bin:/bin" }, timeoutMs: 15000 },
  );
  checks.networkDark = {
    ok: dark.exit !== 0 && !dark.stdout.includes("CONNECTED"),
    output: `${dark.stdout}\n${dark.stderr}`.slice(-500),
  };
  return checks;
}

// Verify an attempt offline through real tools: the independent check runs
// (also inside a network-less jail, proving prepared dependencies), the
// conclusion exists, the evaluator canary never entered the workspace, the
// canary file is unreachable from the jail, prohibited network fails in the
// jail, and the graph shows the agent's real evidence action (Ariadne
// conditions) or no graph at all (other conditions).
export function verifyAttempt({ attemptRoot, condition, nodePath, cliPath, bwrap = "/usr/bin/bwrap" }) {
  const ws = join(attemptRoot, "ws");
  const checks = {};

  const check = spawnSync(nodePath, ["test/check.mjs"], { cwd: ws, encoding: "utf8" });
  checks.fixtureCheck = {
    ok: check.status === 0,
    exit: check.status,
    output: String(check.stdout ?? "").slice(-2000),
  };

  const base = jailBase({ ws, nodePath, bwrap });
  const jailedCheck = runJailed(
    buildJailArgs({
      ...base,
      command: ["/opt/node/bin/node", "test/check.mjs"],
    }),
    { env: { PATH: "/opt/node/bin:/usr/bin:/bin" }, timeoutMs: 60000 },
  );
  checks.fixtureCheckJailed = {
    ok: jailedCheck.exit === 0,
    exit: jailedCheck.exit,
    output: `${jailedCheck.stdout}\n${jailedCheck.stderr}`.slice(-2000),
  };

  Object.assign(checks, isolationChecks({ attemptRoot, bwrap, nodePath }));

  if (isAriadneCondition(condition)) {
    const got = spawnSync(nodePath, [cliPath, "node", "get", "EVD-D1"], { cwd: ws, encoding: "utf8" });
    let verdict = "missing";
    try {
      verdict = JSON.parse(got.stdout).verdict ?? "missing";
    } catch {
      verdict = "unparseable";
    }
    checks.graphAction = { ok: got.status === 0 && verdict === "SUPPORTED", verdict };
  } else {
    checks.graphAction = { ok: !existsSync(join(ws, ".ariadne")), verdict: "no-graph-expected" };
  }

  const pass = Object.values(checks).every((c) => c.ok);
  return { pass, checks };
}
