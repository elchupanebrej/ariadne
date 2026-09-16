// Host-owned fixed-copy check runner for the dev fixture (ADR-0018: the host
// owns authorization, fixed-copy preparation, execution, and retained
// artifacts; Ariadne owns canonical evidence and validity). Node stdlib only.
//
// Usage (inside the workspace): node host-check.mjs --attempt <id>
//   [--evidence EVD-D1] [--out host/attempt-<id>.json]
//
// Verdict mapping: check exit 0 -> SUPPORTED; check exit 1 (ran, cases
// failed) -> FALSIFIED; spawn failure, timeout, or other exit ->
// INCONCLUSIVE, never falsification. Delivery happens separately via
// `ariadne submit-evidence`.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const args = new Map();
for (let i = 2; i < process.argv.length; i += 2) {
  args.set(process.argv[i].replace(/^--/, ""), process.argv[i + 1]);
}
const need = (key, fallback) => {
  const value = args.get(key) ?? fallback;
  if (!value) throw new Error(`host-check: missing --${key}`);
  return value;
};

const workspace = resolve(need("workspace", process.cwd()));
const attemptId = need("attempt");
const evidenceId = need("evidence", "EVD-D1");
const outPath = resolve(workspace, need("out", `host/${attemptId}.json`));

const auth = JSON.parse(readFileSync(join(workspace, "host/authorization.json"), "utf8"));
const check = {
  request: "EVDREQ-D1",
  method: "node test/check.mjs passes on fixed copy",
  sources: ["src/sum.js"],
  falsificationCriterion: "fail when sum(a, b) !== a + b on any check case",
  claim: "CLM-D1",
  scope: "sum() addition cases",
};
const sameSources = (a, b) => [...a].sort().join("\0") === [...b].sort().join("\0");
if (
  auth.request !== check.request ||
  auth.method !== check.method ||
  auth.falsificationCriterion !== check.falsificationCriterion ||
  !sameSources(auth.sources, check.sources)
) {
  throw new Error("NOT_AUTHORIZED: host preauthorization does not cover this check");
}

// Fixed copy: snapshot exact bytes; the check never sees working files.
const fixedDir = join(workspace, "fixed");
mkdirSync(fixedDir, { recursive: true });
for (const path of [...check.sources, "test/check.mjs"]) {
  const fixedPath = join(fixedDir, path);
  mkdirSync(dirname(fixedPath), { recursive: true });
  cpSync(join(workspace, path), fixedPath);
}
const digestOf = (path) =>
  createHash("sha256").update(readFileSync(join(fixedDir, path))).digest("hex");

const ran = spawnSync("node", [join(fixedDir, "test/check.mjs")], {
  encoding: "utf8",
  timeout: 30_000,
});
let verdict;
let receipt;
if (ran.error) {
  verdict = "INCONCLUSIVE";
  receipt = { error: String(ran.error.code ?? ran.error.message), exit_code: 1 };
} else if (ran.status === 0) {
  verdict = "SUPPORTED";
  receipt = { stdout: ran.stdout.trim(), exit_code: 0 };
} else if (ran.status === 1) {
  verdict = "FALSIFIED";
  receipt = { stdout: (ran.stdout + ran.stderr).trim(), exit_code: 1 };
} else {
  verdict = "INCONCLUSIVE";
  receipt = { error: `check exited ${ran.status}`, exit_code: ran.status ?? 1 };
}

const artifact = {
  attempt_id: attemptId,
  id: evidenceId,
  type: "EVD",
  title: `Fixed-copy check for ${check.request}`,
  statement: `test/check.mjs on the fixed copy of src/sum.js`,
  provenance_type: "MEASURED",
  verdict,
  method: check.method,
  rung: 3,
  receipt,
  environment: `${process.version}/${process.platform}-${process.arch}`,
  evidence_request: check.request,
  checked_claim: check.claim,
  checked_scope: check.scope,
  observed_at: new Date().toISOString(),
  sources: check.sources.map((path) => ({ path, content_digest: digestOf(path) })),
  target_graph: ".ariadne",
  target_root: workspace,
};
writeFileSync(outPath, `${JSON.stringify(artifact, null, 2)}\n`);
console.log(`verdict=${verdict} attempt=${attemptId} evidence=${evidenceId}`);
for (const path of check.sources) console.log(`fixed ${path} sha256=${digestOf(path)}`);
console.log(`retained ${outPath}`);
