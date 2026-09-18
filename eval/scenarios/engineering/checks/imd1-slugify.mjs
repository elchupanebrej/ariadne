// Independent hidden check for imd1-slugify (development implementation
// example). Requirements-literal assertions, never the agent's own tests.
import { loadExport, makeTester, parseArgs, readJson, report } from "./_util.mjs";

const args = parseArgs(process.argv.slice(2));
const manifest = readJson(args.manifest);
const failures = [];
const details = { module: manifest.expected.module, checks: {} };

const slugify = await loadExport(args.ws, manifest, failures, details);
const t = makeTester(failures, details);

t.equal("REQ-1 lowercase", () => slugify("Hello"), "hello");
t.equal("REQ-2 separators collapse", () => slugify("Hello, World!"), "hello-world");
t.equal("REQ-2 mixed separators", () => slugify("A--B__C"), "a-b-c");
t.equal("REQ-3 no leading or trailing dash", () => slugify("  Foo   Bar  "), "foo-bar");
t.equal("REQ-4 empty input", () => slugify(""), "");
t.equal("REQ-4 only separators", () => slugify("!!!"), "");
t.equal("digits kept", () => slugify("Hello42"), "hello42");
t.equal("non-ascii becomes a separator", () => slugify("Café 42"), "caf-42");

report({ caseId: manifest.caseId, kind: manifest.kind, failures, details });
