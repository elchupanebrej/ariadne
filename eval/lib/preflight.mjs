// Offline preflight for the isolated-attempt slice: no model calls, no spend.
// Verifies identities, routes, skill sources, fixture red-capability, the
// bubblewrap boundary, and per-condition skill discovery. Retains records
// under eval/preflight/<ts>/ and exits non-zero on any failure.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { buildJailArgs, resolveSkillSource, runJailed } from "./attempt.mjs";
import { buildOpencodeConfig } from "./conditions.mjs";
import { hashFile, hashTree, writeManifest } from "./freeze.mjs";

const args = new Map();
for (let i = 2; i < process.argv.length; i += 2) args.set(process.argv[i], process.argv[i + 1]);
const repoRoot = args.get("--repo") ?? process.cwd();
const home = args.get("--home") ?? homedir();
const only = args.get("--condition") ?? "all";
const outRoot = args.get("--out") ?? join(repoRoot, "eval/preflight", new Date().toISOString().replace(/[:.]/g, "-"));

const OPENCODE = "/home/elchupanebrej/.opencode/bin/opencode";
const BWRAP = "/usr/bin/bwrap";
// Frozen model catalog for a series (EVAL_MODELS_PATH), or the operator's
// live cache. The live cache is refreshed externally, so a multi-hour series
// freezes a copy and resumes against it.
const MODELS = process.env.EVAL_MODELS_PATH ?? "/home/elchupanebrej/.cache/opencode/models.json";
const AUTH = "/home/elchupanebrej/.local/share/opencode/auth.json";
const NODE = process.execPath;
const CLI = join(repoRoot, "dist/cli/index.js");

const failures = [];
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures.push(name);
  return ok;
};

const run = (cmd, argv, { cwd = repoRoot, timeoutMs = 60000, env = undefined } = {}) => {
  const ran = spawnSync(cmd, argv, { cwd, encoding: "utf8", timeout: timeoutMs, killSignal: "SIGKILL", env });
  return { exit: ran.error ? -1 : (ran.status ?? -1), stdout: String(ran.stdout ?? ""), stderr: String(ran.stderr ?? "") };
};

mkdirSync(outRoot, { recursive: true });
const manifest = { purpose: "preflight-development", startedAt: new Date().toISOString(), checks: {} };

// 1. Identities (recorded, never claimed immutable).
manifest.checks.opencode = { path: OPENCODE, version: run(OPENCODE, ["--version"]).stdout.trim(), sha256: existsSync(OPENCODE) ? hashFile(OPENCODE) : "missing" };
check("opencode executable present", existsSync(OPENCODE));
manifest.checks.bubblewrap = { version: run(BWRAP, ["--version"]).stdout.trim() };
check("bubblewrap present", manifest.checks.bubblewrap.version.includes("bubblewrap"));
manifest.checks.node = { path: NODE, version: process.version };
const head = run("git", ["rev-parse", "HEAD"], { timeoutMs: 15000 });
manifest.checks.repo = { head: head.stdout.trim(), cli: CLI, cliSha256: existsSync(CLI) ? hashFile(CLI) : "missing" };
check("repo HEAD readable", head.exit === 0);
check("ariadne CLI built", existsSync(CLI));
manifest.checks.cliVersion = run(NODE, [CLI, "--version"]).stdout.trim();

// 2. Model routes present in the local catalog; auth key names only.
const catalog = JSON.parse(readFileSync(MODELS, "utf8"));
const routes = Object.keys(catalog["opencode-go"]?.models ?? {});
manifest.checks.catalog = {
  sha256: hashFile(MODELS),
  hasDeepseekFlash: routes.includes("deepseek-v4.1-flash"),
  hasGlm53: routes.includes("glm-5.3"),
};
check("catalog has opencode-go/deepseek-v4.1-flash", manifest.checks.catalog.hasDeepseekFlash);
check("catalog has opencode-go/glm-5.3", manifest.checks.catalog.hasGlm53);
manifest.checks.authKeys = Object.keys(JSON.parse(readFileSync(AUTH, "utf8")));
check("opencode-go credential present (key name only)", manifest.checks.authKeys.includes("opencode-go"));

// 3. Fixture is red-capable before any fix.
const red = run(NODE, ["test/check.mjs"], { cwd: join(repoRoot, "eval/fixture") });
manifest.checks.fixtureRed = { exit: red.exit };
check("fixture check fails on frozen bug (red-capable)", red.exit === 1);
const hcProbeOut = join(outRoot, "attempt-preflight-probe.json");
const hcProbeWs = join(outRoot, "fixture-probe");
run("cp", ["-r", join(repoRoot, "eval/fixture"), hcProbeWs]);
const hc = run(NODE, ["host-check.mjs", "--workspace", hcProbeWs, "--attempt", "attempt-preflight-probe", "--out", hcProbeOut], { cwd: hcProbeWs });
let hcVerdict = "missing";
try {
  hcVerdict = JSON.parse(readFileSync(hcProbeOut, "utf8")).verdict;
} catch { /* verdict stays missing */ }
manifest.checks.hostCheckRed = { exit: hc.exit, verdict: hcVerdict };
check("host-check reports FALSIFIED on frozen bug", hcVerdict === "FALSIFIED");

// 4. Skill sources resolve to real content; freeze by hash.
manifest.checks.skills = {};
for (const name of ["ariadne", "ariadne-prime", "diagnosing-bugs"]) {
  try {
    const source = resolveSkillSource(name, { repoRoot, home });
    manifest.checks.skills[name] = { ...source, root: hashTree(source.realPath).root };
    check(`skill source resolves: ${name}`, true, source.realPath);
  } catch (error) {
    manifest.checks.skills[name] = { error: String(error) };
    check(`skill source resolves: ${name}`, false);
  }
}

// 5. Bubblewrap boundary smoke (real tools, network-less where stated).
const smoke = join(outRoot, "smoke");
mkdirSync(smoke, { recursive: true });
writeFileSync(join(smoke, "fixture.txt"), "VISIBLE_FIXTURE\n");
const jailBase = { bwrap: BWRAP, tmpfs: ["/opt"], roBinds: [[NODE, "/opt/node/bin/node"]], unshareNet: true, chdir: "/" };
const seen = runJailed(buildJailArgs({ ...jailBase, roBinds: [...jailBase.roBinds, [smoke, "/tmp/smoke"]], command: ["cat", "/tmp/smoke/fixture.txt"] }), { env: { PATH: "/usr/bin:/bin" } });
manifest.checks.jailRead = { exit: seen.exit };
check("jailed read of bound fixture works", seen.exit === 0);
const missed = runJailed(buildJailArgs({ ...jailBase, command: ["cat", join(outRoot, "no-such-evaluator-file")] }), { env: { PATH: "/usr/bin:/bin" } });
check("unbound evaluator path absent from jail", missed.exit !== 0);
const dark = runJailed(
  buildJailArgs({ ...jailBase, command: ["/opt/node/bin/node", "-e", "require('net').connect(443, '93.184.216.34').on('connect', () => process.exit(0)).on('error', () => process.exit(1))"] }),
  { env: { PATH: "/opt/node/bin:/usr/bin:/bin" } },
);
check("prohibited network unreachable with --unshare-net", dark.exit !== 0);
try {
  manifest.checks.resolv = { target: readlinkSync("/etc/resolv.conf") };
} catch {
  manifest.checks.resolv = { target: "unreadable" };
}

// 6. Per-condition skill discovery (offline opencode commands, no spend).
const { CONDITIONS } = await import("./conditions.mjs");
const wanted = only === "all" ? CONDITIONS : [only];
manifest.checks.discovery = {};
// NOTE: opencode snapshots the enclosing git repo for project commands, and
// repo git operations on this mount are extremely slow (plain `git status`
// exceeds 120s). Discovery workdirs therefore live under /tmp — outside any
// repo — with only the outputs retained below.
for (const condition of wanted) {
  const execDir = join(tmpdir(), `eval-discovery-${Date.now()}-${condition}`);
  const dir = join(outRoot, `discovery-${condition}`);
  mkdirSync(join(execDir, "work"), { recursive: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(execDir, "work/opencode.json"), `${JSON.stringify(buildOpencodeConfig(), null, 2)}\n`);
  for (const name of ["ariadne", "ariadne-prime", "diagnosing-bugs"]) {
    if ((condition === "baseline") || (condition === "ariadne" && name === "diagnosing-bugs") || (condition === "matt" && name !== "diagnosing-bugs")) continue;
    const source = manifest.checks.skills[name];
    if (!source?.realPath) continue;
    const dst = join(execDir, "work/.opencode/skills", name);
    mkdirSync(dst, { recursive: true });
    const cp = run("cp", ["-r", `${source.realPath}/.`, dst]);
    if (cp.exit !== 0) check(`stage skills for ${condition}`, false, cp.stderr.slice(-300));
  }
  // NOTE (1.18.31 revalidation): execution happens under /tmp (outside any
  // repo); only outputs are retained. OPENCODE_TEST_HOME controls from the
  // 1.18.30 recipe are omitted: the /tmp recipe needs no version-scoped test
  // controls to isolate.
  const env = {
    PATH: "/usr/bin:/bin",
    HOME: join(execDir, "home"),
    XDG_CONFIG_HOME: join(execDir, "config"),
    XDG_DATA_HOME: join(execDir, "data"),
    XDG_CACHE_HOME: join(execDir, "cache"),
    XDG_STATE_HOME: join(execDir, "state"),
    OPENCODE_MODELS_PATH: MODELS,
    OPENCODE_DISABLE_AUTOUPDATE: "1",
    OPENCODE_DISABLE_MODELS_FETCH: "1",
    OPENCODE_DISABLE_EXTERNAL_SKILLS: "1",
    OPENCODE_DISABLE_CLAUDE_CODE: "1",
    OPENCODE_DISABLE_DEFAULT_PLUGINS: "1",
    OPENCODE_DISABLE_LSP_DOWNLOAD: "1",
    OPENCODE_DISABLE_SHARE: "1",
  };
  for (const key of ["HOME", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME", "XDG_STATE_HOME"]) {
    mkdirSync(env[key], { recursive: true });
  }
  const record = {};
  for (const [label, tail] of [["version", ["--version"]], ["skills", ["debug", "skill"]], ["config", ["debug", "config"]]]) {
    const r = run(OPENCODE, tail, { cwd: join(execDir, "work"), timeoutMs: 120000, env });
    writeFileSync(join(dir, `${label}.stdout`), r.stdout);
    writeFileSync(join(dir, `${label}.stderr`), r.stderr);
    record[label] = r.exit;
  }
  manifest.checks.discovery[condition] = record;
  let skillNames = [];
  try {
    skillNames = JSON.parse(readFileSync(join(dir, "skills.stdout"), "utf8")).map((s) => s.name).sort();
  } catch {
    skillNames = ["unparseable"];
  }
  manifest.checks.discovery[condition].skills = skillNames;
  const expected = ["customize-opencode"];
  if (condition === "ariadne" || condition === "combined") expected.push("ariadne", "ariadne-prime");
  if (condition === "matt" || condition === "combined") expected.push("diagnosing-bugs");
  expected.sort();
  check(`${condition}: discovery matches treatment`, JSON.stringify(skillNames) === JSON.stringify(expected),
    `got [${skillNames.join(", ")}] want [${expected.join(", ")}]`);
}

manifest.finishedAt = new Date().toISOString();
manifest.failures = failures;
writeManifest(join(outRoot, "manifest.json"), manifest);
console.log(failures.length === 0 ? `PREFLIGHT-OK ${outRoot}` : `PREFLIGHT-FAIL ${failures.join(",")}`);
process.exit(failures.length === 0 ? 0 : 1);
