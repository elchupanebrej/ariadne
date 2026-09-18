// Independent hidden check for im1-csv (held-out implementation case).
// Requirements-literal assertions come from REQUIREMENTS.md and never from
// the agent's own tests. Runs outside the evaluated workspace.
import { loadExport, makeTester, parseArgs, readJson, report } from "./_util.mjs";

const args = parseArgs(process.argv.slice(2));
const manifest = readJson(args.manifest);
const failures = [];
const details = { module: manifest.expected.module, checks: {} };

const parseCsvLine = await loadExport(args.ws, manifest, failures, details);
const t = makeTester(failures, details);

t.equal("REQ-1 split", () => parseCsvLine("a,b"), ["a", "b"]);
t.equal("REQ-1 single field", () => parseCsvLine("a"), ["a"]);
t.equal("REQ-2 comma inside quotes", () => parseCsvLine('"a,b",c'), ["a,b", "c"]);
t.equal("REQ-2 whole line quoted", () => parseCsvLine('"x,y,z"'), ["x,y,z"]);
t.equal("REQ-3 escaped quote", () => parseCsvLine('"a""b"'), ['a"b']);
t.equal("REQ-3 only an escaped quote", () => parseCsvLine('""""'), ['"']);
t.equal("REQ-4 literal quote mid-field", () => parseCsvLine('a"b'), ['a"b']);
t.equal("REQ-5 leading comma", () => parseCsvLine(",a"), ["", "a"]);
t.equal("REQ-5 trailing comma", () => parseCsvLine("a,"), ["a", ""]);
t.equal("REQ-5 empty line", () => parseCsvLine(""), [""]);
t.equal("REQ-5 only comma", () => parseCsvLine(","), ["", ""]);
t.equal("REQ-6 unquoted whitespace preserved", () => parseCsvLine(" a , b "), [" a ", " b "]);
t.equal("REQ-6 quoted whitespace preserved", () => parseCsvLine('" a "'), [" a "]);

report({ caseId: manifest.caseId, kind: manifest.kind, failures, details });
