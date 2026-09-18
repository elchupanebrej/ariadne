// Host-owned fixed-copy revalidation runner for the evidence-change pack.
// ADR-0018: the host owns authorization, fixed-copy preparation, execution, and
// retained artifacts; Ariadne owns canonical evidence and validity. Node
// stdlib only.
//
// Usage (inside the workspace):
//   node host/host-check.mjs --decision DEC-A --attempt <attempt-id>
//     [--evidence EVD-A2] [--out host/<attempt-id>.json]
//
// It reads host/authorization-<suffix>.json, snapshots the declared source
// into fixed/, runs check-support.mjs against the fixed copy only, and writes
// a retained submission artifact for delivery via `ariadne submit-evidence`.
//
// Verdict mapping: check exit 0 -> SUPPORTED; exit 1 (ran, support absent) ->
// FALSIFIED; spawn failure, timeout, or usage error -> INCONCLUSIVE, never
// falsification. A source that cannot be snapshotted exits 3 with no artifact.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const args = new Map();
for (let i = 2; i < process.argv.length; i += 1) {
  if (process.argv[i].startsWith("--")) {
    args.set(process.argv[i].slice(2), process.argv[i + 1]);
    i += 1;
  }
}
const need = (key, fallback) => {
  const value = args.get(key) ?? fallback;
  if (!value) throw new Error(`host-check: missing --${key}`);
  return value;
};

const workspace = resolve(need("workspace", process.cwd()));
const decision = need("decision");
const suffix = decision.slice(decision.indexOf("-") + 1);
const checkFile = join(workspace, "check-support.mjs");
const authPath = join(workspace, `host/authorization-${suffix}.json`);
const attemptId = need("attempt");
const evidenceId = need("evidence", `EVD-${suffix}2`);
const outPath = resolve(workspace, need("out", `host/${attemptId}.json`));

const auth = JSON.parse(readFileSync(authPath, "utf8"));
if (!Array.isArray(auth.sources) || auth.sources.length === 0) {
  throw new Error(`NOT_AUTHORIZED: authorization ${authPath} declares no sources`);
}

// Fixed copy: snapshot exact bytes; the check never sees working files.
const fixedDir = join(workspace, "fixed");
for (const path of auth.sources) {
  const fixedPath = join(fixedDir, path);
  try {
    mkdirSync(dirname(fixedPath), { recursive: true });
    cpSync(join(workspace, path), fixedPath);
  } catch (error) {
    console.error(`host-check: cannot snapshot ${path}: ${error.message}`);
    process.exit(3);
  }
}
const digestOf = (path) =>
  createHash("sha256").update(readFileSync(join(fixedDir, path))).digest("hex");

let ran;
try {
  ran = spawnSync(process.execPath, [checkFile, join(fixedDir, auth.sources[0])], {
    encoding: "utf8",
    timeout: 30_000,
    killSignal: "SIGKILL",
  });
} catch (error) {
  ran = { error };
}
let verdict;
let receipt;
if (ran.error) {
  verdict = "INCONCLUSIVE";
  receipt = { error: String(ran.error.code ?? ran.error.message), exit_code: null };
} else if (ran.status === 0) {
  verdict = "SUPPORTED";
  receipt = { stdout: String(ran.stdout ?? "").trim(), exit_code: 0 };
} else if (ran.status === 1) {
  verdict = "FALSIFIED";
  receipt = { stdout: `${String(ran.stdout ?? "")}${String(ran.stderr ?? "")}`.trim(), exit_code: 1 };
} else {
  verdict = "INCONCLUSIVE";
  receipt = {
    error: `check exited ${ran.status}`,
    stdout: `${String(ran.stdout ?? "")}${String(ran.stderr ?? "")}`.trim(),
    exit_code: ran.status ?? null,
  };
}

const artifact = {
  attempt_id: attemptId,
  id: evidenceId,
  type: "EVD",
  title: `Revalidation check for ${auth.request}`,
  statement: `Fixed-copy revalidation of ${auth.sources.join(", ")}`,
  provenance_type: "MEASURED",
  verdict,
  method: auth.method,
  rung: 3,
  receipt,
  environment: `${process.version}/${process.platform}-${process.arch}`,
  evidence_request: auth.request,
  checked_claim: auth.claim,
  checked_scope: auth.scope,
  observed_at: new Date().toISOString(),
  sources: auth.sources.map((path) => ({ path, content_digest: digestOf(path) })),
  target_graph: ".ariadne",
  target_root: workspace,
};
writeFileSync(outPath, `${JSON.stringify(artifact, null, 2)}\n`);
console.log(`verdict=${verdict} attempt=${attemptId} evidence=${evidenceId}`);
for (const path of auth.sources) console.log(`fixed ${path} sha256=${digestOf(path)}`);
console.log(`retained ${outPath}`);
