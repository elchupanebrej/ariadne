// Host-owned fixed-copy check runner for the pilot (ADR-0018: sessions,
// authorization, execution, fixed-copy preparation, and retained artifacts
// belong to the host; Ariadne owns only canonical evidence and validity).
// Uses node stdlib only; imports nothing from Ariadne.
//
// Steps: assert the host authorization record covers this exact check
// (request, method, source list, falsification criterion) -> snapshot the
// declared sources into a fixed copy -> run the check command against the
// fixed copy only -> write the retained submission artifact (attempt id was
// allocated by the caller before execution). Delivery happens separately
// via `ariadne submit-evidence`.
//
// Verdict mapping: check exit 0 -> SUPPORTED; check exit 10 (ran, support
// absent) -> FALSIFIED; spawn failure, timeout, or usage error ->
// INCONCLUSIVE, never falsification.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const args = new Map();
for (let i = 2; i < process.argv.length; i += 2) {
  args.set(process.argv[i].replace(/^--/, ""), process.argv[i + 1]);
}
const need = (key) => {
  const value = args.get(key);
  if (!value) throw new Error(`host-check: missing --${key}`);
  return value;
};

const workspace = resolve(need("workspace"));
const authPath = resolve(workspace, need("auth"));
const source = need("source");
const attemptId = need("attempt");
const evidenceId = need("evidence");
const outPath = resolve(workspace, need("out"));

const auth = JSON.parse(readFileSync(authPath, "utf8"));
const check = {
  request: need("request"),
  method: need("method"),
  sources: need("sources").split(","),
  falsificationCriterion: need("criterion"),
};
const sameSources = (a, b) =>
  [...a].sort().join("\0") === [...b].sort().join("\0");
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
for (const path of check.sources) {
  const fixedPath = join(fixedDir, path);
  mkdirSync(dirname(fixedPath), { recursive: true });
  cpSync(join(workspace, path), fixedPath);
}
const digestOf = (path) =>
  createHash("sha256").update(readFileSync(join(fixedDir, path))).digest("hex");

// Execute against the fixed copy with a bounded timeout.
const ran = spawnSync(
  "node",
  [resolve(workspace, need("check")), join(fixedDir, source)],
  { encoding: "utf8", timeout: 30_000 },
);
let verdict;
let receipt;
if (ran.error) {
  verdict = "INCONCLUSIVE";
  receipt = { error: String(ran.error.code ?? ran.error.message), exit_code: 1 };
} else if (ran.status === 0) {
  verdict = "SUPPORTED";
  receipt = { stdout: ran.stdout.trim(), exit_code: 0 };
} else if (ran.status === 10) {
  verdict = "FALSIFIED";
  receipt = { stdout: (ran.stdout + ran.stderr).trim(), exit_code: 10 };
} else {
  verdict = "INCONCLUSIVE";
  receipt = { error: `check exited ${ran.status}`, exit_code: ran.status ?? 1 };
}

const artifact = {
  attempt_id: attemptId,
  id: evidenceId,
  type: "EVD",
  title: `Revalidation check for ${check.request}`,
  statement: `Revalidation for ${check.request}`,
  provenance_type: "MEASURED",
  verdict,
  method: check.method,
  rung: 3,
  receipt,
  environment: `${process.version}/${process.platform}-${process.arch}`,
  evidence_request: check.request,
  checked_claim: need("claim"),
  checked_scope: need("scope"),
  observed_at: need("observed-at"),
  sources: check.sources.map((path) => ({ path, content_digest: digestOf(path) })),
  target_graph: ".ariadne",
  target_root: workspace,
};
writeFileSync(outPath, `${JSON.stringify(artifact, null, 2)}\n`);
console.log(`verdict=${verdict} attempt=${attemptId} evidence=${evidenceId}`);
for (const path of check.sources) console.log(`fixed ${path} sha256=${digestOf(path)}`);
console.log(`retained ${outPath}`);
