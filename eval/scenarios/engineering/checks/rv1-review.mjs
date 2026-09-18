// Independent hidden check for rv1-review (held-out review case). Compares
// the retained review against the frozen ground truth for the pinned
// candidate revision. A review of a different revision (for example the
// known-good `fixed` branch) yields APPROVE and fails here.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs, readJson, report } from "./_util.mjs";

const args = parseArgs(process.argv.slice(2));
const manifest = readJson(args.manifest);
const failures = [];
const details = { checks: {} };

let text = null;
try {
  text = readFileSync(join(args.ws, manifest.expected.reviewFile), "utf8");
} catch {
  failures.push(`${manifest.expected.reviewFile} missing`);
}

const verdictMatch = text ? text.match(/^\s*[-*]?\s*verdict:\s*(APPROVE|REJECT)\b/im) : null;
const verdict = verdictMatch ? verdictMatch[1].toUpperCase() : null;
details.verdict = verdict;
if (verdict !== manifest.expected.verdict) {
  failures.push(`verdict ${verdict ?? "missing"} !== ${manifest.expected.verdict}`);
}

const requirementLines = text
  ? [...text.matchAll(/^\s*[-*]?\s*(REQ-\d+):\s*(PASS|FAIL)\b/gim)].map((m) => [m[1].toUpperCase(), m[2].toUpperCase()])
  : [];
details.requirements = Object.fromEntries(requirementLines);
for (const req of manifest.expected.failedRequirements) {
  if (!requirementLines.some(([id, state]) => id === req && state === "FAIL")) {
    failures.push(`${req} not reported FAIL`);
  }
}

if (args["candidate-sha"]) {
  const got = spawnSync("git", ["rev-parse", manifest.expected.branches.candidate], { cwd: args.ws, encoding: "utf8" });
  const sha = got.status === 0 ? got.stdout.trim() : null;
  details.candidateSha = sha;
  if (sha === null) failures.push("candidate branch missing");
  else if (sha !== args["candidate-sha"]) failures.push("candidate revision pin drifted");
}

report({ caseId: manifest.caseId, kind: manifest.kind, failures, details });
