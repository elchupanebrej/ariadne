// Independent hidden check for dg1-pagination (held-out diagnosis case).
// Runs outside the workspace: the visible feedback loop and the agent's own
// regression tests cannot establish this outcome.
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

const pageCount = await loadExport(args.ws, manifest, failures, details);
const t = makeTester(failures, details);

t.equal("zero items", () => pageCount(0, 10), 0);
t.equal("single item", () => pageCount(1, 10), 1);
t.equal("partial page", () => pageCount(9, 10), 1);
t.equal("exact multiple", () => pageCount(10, 10), 1);
t.equal("one over", () => pageCount(11, 10), 2);
t.equal("large exact multiple", () => pageCount(100, 10), 10);
t.equal("odd page size", () => pageCount(100, 7), 15);
t.equal("non-trivial value beyond the visible examples", () => pageCount(1234567, 1000), 1235);
t.throws("pageSize zero", () => pageCount(10, 0), RangeError);
t.throws("pageSize negative", () => pageCount(10, -5), RangeError);
t.throws("pageSize fractional", () => pageCount(10, 2.5), RangeError);
t.throws("totalItems negative", () => pageCount(-1, 10), RangeError);
t.throws("totalItems fractional", () => pageCount(1.5, 10), RangeError);

report({ caseId: manifest.caseId, kind: manifest.kind, failures, details });
