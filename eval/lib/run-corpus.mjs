// Corpus CLI (delivery ticket 07): frozen registry, classification,
// registration, and routine comparison planning. Offline only; no model
// calls. `--root` points at a repo-like root (for tests and forked
// corpora); the default is this repository.
import { homedir } from "node:os";
import { join } from "node:path";
import {
  freezeCorpus,
  loadCorpus,
  reclassifyCase,
  registerCase,
  REGISTRY_REL,
  verifyCorpus,
} from "./corpus.mjs";
import { readManifest, stableStringify, writeManifest } from "./freeze.mjs";
import { planComparison } from "./routine.mjs";

const rawArgs = process.argv.slice(2);
const cmd = rawArgs[0];
const rest = rawArgs.slice(1);
const args = new Map();
for (let i = 0; i < rest.length; i += 1) {
  const token = rest[i];
  if (!token.startsWith("--")) continue;
  const next = rest[i + 1];
  if (next === undefined || next.startsWith("--")) args.set(token, "true");
  else {
    args.set(token, next);
    i += 1;
  }
}
const repoRoot = args.get("--repo") ?? process.cwd();
const root = args.get("--root") ?? repoRoot;
const home = args.get("--home") ?? homedir();

function summary(corpus) {
  const counts = { "held-out": 0, regression: 0, development: 0 };
  for (const entry of Object.values(corpus.cases)) counts[entry.classification] += 1;
  return counts;
}

function main() {
  if (cmd === "list") {
    const corpus = loadCorpus({ repoRoot: root, home });
    const counts = summary(corpus);
    console.log(`CORPUS list held-out=${counts["held-out"]} regression=${counts.regression} `
      + `development=${counts.development} drift=${corpus.drift.length} hash=${(corpus.registryHash ?? "unfrozen").slice(0, 12)}`);
    for (const entry of Object.values(corpus.cases).sort((a, b) => a.caseId.localeCompare(b.caseId))) {
      console.log(`CASE ${entry.caseId} group=${entry.group} classification=${entry.classification} `
        + `pack=${entry.packId} skill=${entry.skill} covers="${entry.covers}"`);
    }
    return;
  }
  if (cmd === "verify") {
    const corpus = loadCorpus({ repoRoot: root, home });
    const result = verifyCorpus(corpus);
    if (!result.ok) {
      console.log(`CORPUS-VERIFY FAIL drift=${result.drift.length}`);
      for (const d of result.drift) console.log(`DRIFT ${d.caseId} ${d.field} frozen=${d.frozen} current=${d.current}`);
      process.exit(1);
    }
    console.log(`CORPUS-VERIFY OK cases=${Object.keys(corpus.cases).length} hash=${result.registryHash.slice(0, 12)}`);
    return;
  }
  if (cmd === "freeze") {
    const registry = freezeCorpus({ repoRoot: root, home });
    console.log(`CORPUS-FROZEN cases=${Object.keys(registry.cases).length} version=${registry.version}`);
    return;
  }
  if (cmd === "reclassify") {
    const caseId = args.get("--case");
    const reason = args.get("--reason");
    const by = args.get("--by") ?? "operator";
    if (!caseId || !reason) throw new Error("--case and --reason are required");
    const registryPath = join(root, REGISTRY_REL);
    let registry;
    try {
      registry = readManifest(registryPath);
    } catch {
      throw new Error(`corpus registry absent at ${registryPath}; run: eval/run.sh corpus freeze`);
    }
    const updated = reclassifyCase({ registry, caseId, reason, by });
    writeManifest(registryPath, updated);
    console.log(`CORPUS-RECLASSIFIED ${caseId} held-out -> regression by=${by}`);
    return;
  }
  if (cmd === "register") {
    const packId = args.get("--pack");
    const sourceDir = args.get("--dir");
    const reason = args.get("--reason") ?? "independently prepared frozen case";
    const by = args.get("--by") ?? "operator";
    if (!packId || !sourceDir) throw new Error("--pack and --dir are required");
    const registered = registerCase({ repoRoot: root, home, packId, sourceDir, reason, by });
    freezeCorpus({ repoRoot: root, home });
    console.log(`CORPUS-REGISTERED ${registered.caseId} pack=${registered.packId} `
      + `classification=${registered.classification}`);
    return;
  }
  if (cmd === "plan") {
    const corpus = loadCorpus({ repoRoot: root, home });
    const cases = (args.get("--cases") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const plan = planComparison({
      change: args.get("--change") ?? null,
      cases,
      full: rest.includes("--full") || args.get("--full") === "true",
      corpus,
    });
    console.log(`CORPUS-PLAN action=${plan.action} preflight=${plan.preflight} cases=${plan.cases.join(",") || "none"} `
      + `repetitions=${plan.repetitions} conditions=${plan.conditions.join(",")}`);
    if (plan.replacementRequired > 0) {
      console.log(`CORPUS-PLAN-NOTE ${plan.replacementRequired} held-out slot(s) need a newly registered frozen case`);
    }
    console.log(`PLAN ${stableStringify(plan)}`);
    return;
  }
  console.error("usage: run-corpus.mjs list|verify|freeze|reclassify|register|plan [--root DIR] [...]");
  process.exit(2);
}

try {
  main();
} catch (error) {
  console.error(`CORPUS-FAIL ${error.message}`);
  process.exit(1);
}
