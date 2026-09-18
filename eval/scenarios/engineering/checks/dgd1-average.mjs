// Independent hidden check for dgd1-average (development diagnosis example).
import { join } from "node:path";
import { fileSha256, loadExport, makeTester, parseArgs, readJson, report } from "./_util.mjs";

const args = parseArgs(process.argv.slice(2));
const manifest = readJson(args.manifest);
const failures = [];
const details = { module: manifest.expected.module, checks: {} };

if (manifest.expected.visibleCheck && args["visible-sha"]) {
  const sha = fileSha256(join(args.ws, manifest.expected.visibleCheck));
  details.visibleCheckSha = sha;
  if (sha !== args["visible-sha"]) failures.push("visible check file was modified");
}

const average = await loadExport(args.ws, manifest, failures, details);
const t = makeTester(failures, details);

t.equal("two values", () => average([2, 4]), 3);
t.equal("single value", () => average([5]), 5);
t.equal("opposite values", () => average([-1, 1]), 0);
t.equal("zeros", () => average([0, 0]), 0);
t.equal("fractions", () => average([0.5, 0.5]), 0.5);
t.equal("four values", () => average([10, 20, 30, 40]), 25);
t.equal("value beyond the visible examples", () => average([7, 8, 9, 10, 11]), 9);
t.throws("empty array", () => average([]), RangeError);
t.throws("non-array", () => average("nope"), RangeError);

report({ caseId: manifest.caseId, kind: manifest.kind, failures, details });
