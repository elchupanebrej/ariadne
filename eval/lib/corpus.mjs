// Corpus registry for routine evaluation (delivery ticket 07). Host-side,
// per ADR-0018.
//
// The twelve held-out cases (six evidence-change, three engineering, three
// dialogue) plus the development examples are registered here with their
// case group, skill coverage, classification (held-out / regression /
// development), and content hashes. The registry is the frozen corpus
// manifest: `eval/run.sh corpus verify` fails when a pack, fixture, policy,
// or case manifest drifts from what was frozen. A case used to tune Ariadne
// is reclassified as a regression example (append-only history) and stops
// counting as independent held-out evidence.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { loadDialoguePack, validateCaseManifest as validateDialogueCase } from "./dialogue.mjs";
import { loadEngineeringPack, validateCaseManifest as validateEngineeringCase } from "./engineering.mjs";
import { hashFile, hashTree, readManifest, stableStringify, writeManifest } from "./freeze.mjs";
import { loadEvidencePack, validateCaseManifest as validateEvidenceCase } from "./scenarios.mjs";

export const CORPUS_VERSION = "corpus-v1";
export const REGISTRY_REL = "eval/corpus/registry.json";
export const PACK_IDS = ["evidence-change", "engineering", "dialogue"];

// Stable case identity: hash of the manifest object (not the file bytes), so
// formatting-only edits do not read as content drift. Attempt freeze records
// use the same function.
export function caseHash(manifest) {
  return createHash("sha256").update(stableStringify(manifest)).digest("hex");
}

function loadPacks(repoRoot, home) {
  return {
    "evidence-change": loadEvidencePack(repoRoot, home),
    engineering: loadEngineeringPack(repoRoot, home),
    dialogue: loadDialoguePack(repoRoot, home),
  };
}

function validateFor(packId) {
  if (packId === "engineering") return validateEngineeringCase;
  if (packId === "dialogue") return validateDialogueCase;
  return validateEvidenceCase;
}

function caseDirFor(pack, manifest) {
  return manifest.caseId in pack.cases ? "cases" : "dev";
}

export function caseManifestPath(pack, manifest) {
  return join(pack.root, caseDirFor(pack, manifest), `${manifest.caseId}.json`);
}

function fixtureHash(packId, pack, manifest) {
  if (packId === "evidence-change") return pack.templateHash.root;
  if (packId === "engineering") return hashTree(join(pack.root, "fixtures", manifest.caseId)).root;
  return hashTree(join(pack.root, manifest.fixture)).root;
}

function policyHash(packId, pack, manifest) {
  if (packId !== "dialogue") return null;
  return hashFile(join(pack.root, manifest.responsePolicy.path));
}

// Engineering carries a frozen per-case independent check; dialogue's shared
// check is hashed once at pack level; the evidence template hash covers its
// shared check and host-side runner.
function checkHash(packId, pack, manifest) {
  if (packId !== "engineering") return null;
  return hashFile(join(pack.root, "checks", `${manifest.caseId}.mjs`));
}

function observeCase(packId, pack, manifest) {
  return {
    caseId: manifest.caseId,
    packId,
    group: packId,
    purpose: manifest.purpose,
    covers: manifest.covers,
    kind: manifest.kind ?? null,
    skill: manifest.matt.skill,
    dependencies: manifest.matt.dependencies ?? [],
    manifestSha256: hashFile(caseManifestPath(pack, manifest)),
    fixtureSha256: fixtureHash(packId, pack, manifest),
    policySha256: policyHash(packId, pack, manifest),
    checkSha256: checkHash(packId, pack, manifest),
  };
}

export function observeCorpus(repoRoot, home = homedir()) {
  const packs = loadPacks(repoRoot, home);
  const observed = {};
  for (const packId of PACK_IDS) {
    for (const manifest of Object.values(packs[packId].all)) {
      observed[manifest.caseId] = observeCase(packId, packs[packId], manifest);
    }
  }
  return { packs, observed };
}

function packBlock(packId, pack) {
  return {
    version: pack.pack.version,
    packSha256: hashFile(join(pack.root, "pack.json")),
    ...(packId === "evidence-change" ? { templateSha256: pack.templateHash.root } : {}),
    ...(packId === "dialogue"
      ? { checkSha256: hashFile(join(pack.root, "checks", pack.pack.check)) }
      : {}),
  };
}

function classificationOf(observedEntry, prior) {
  const priorClassification = prior?.cases?.[observedEntry.caseId]?.classification;
  if (priorClassification) return priorClassification;
  return observedEntry.purpose === "held-out" ? "held-out" : "development";
}

// Build a registry from the current packs, preserving recorded
// classifications and their append-only history from the prior registry.
export function buildRegistry(observed, prior = null, packs = null) {
  const cases = {};
  for (const [caseId, entry] of Object.entries(observed)) {
    const history = prior?.cases?.[caseId]?.history;
    cases[caseId] = {
      ...entry,
      classification: classificationOf(entry, prior),
      ...(history ? { history } : {}),
    };
  }
  return {
    version: CORPUS_VERSION,
    packs: packs
      ? Object.fromEntries(PACK_IDS.map((id) => [id, packBlock(id, packs[id])]))
      : prior?.packs ?? {},
    cases,
  };
}

export function registryHash(registry) {
  const cases = Object.fromEntries(Object.entries(registry?.cases ?? {}).map(([id, entry]) => [id, {
    packId: entry.packId,
    classification: entry.classification,
    manifestSha256: entry.manifestSha256,
    fixtureSha256: entry.fixtureSha256,
    policySha256: entry.policySha256 ?? null,
    checkSha256: entry.checkSha256 ?? null,
  }]));
  return createHash("sha256").update(stableStringify({ version: registry.version, packs: registry.packs, cases })).digest("hex");
}

export function detectRegistryDrift(registry, observed) {
  const drift = [];
  if (!registry) return [{ caseId: "*", field: "registry", frozen: "present", current: "missing" }];
  for (const [caseId, frozen] of Object.entries(registry.cases ?? {})) {
    const current = observed[caseId];
    if (!current) {
      drift.push({ caseId, field: "case", frozen: "registered", current: "missing from packs" });
      continue;
    }
    for (const field of ["packId", "manifestSha256", "fixtureSha256", "policySha256", "checkSha256"]) {
      if ((frozen[field] ?? null) !== (current[field] ?? null)) {
        drift.push({ caseId, field, frozen: frozen[field] ?? null, current: current[field] ?? null });
      }
    }
  }
  for (const caseId of Object.keys(observed)) {
    if (!(caseId in (registry.cases ?? {}))) {
      drift.push({ caseId, field: "registry", frozen: "unregistered", current: "present in packs" });
    }
  }
  return drift;
}

// Load the corpus: current pack observation plus the committed registry.
// A missing registry is reported as drift (the corpus was never frozen)
// rather than silently classified.
export function loadCorpus({ repoRoot, home = homedir() }) {
  const { packs, observed } = observeCorpus(repoRoot, home);
  const registryPath = join(repoRoot, REGISTRY_REL);
  let registry = null;
  try {
    registry = readManifest(registryPath);
  } catch {
    registry = null;
  }
  const drift = detectRegistryDrift(registry, observed);
  const cases = {};
  for (const [caseId, entry] of Object.entries(observed)) {
    cases[caseId] = { ...entry, classification: classificationOf(entry, registry) };
  }
  return {
    repoRoot,
    home,
    registryPath,
    registry,
    packs,
    observed,
    cases,
    drift,
    registryHash: registry ? registryHash(registry) : null,
  };
}

export function verifyCorpus(corpus) {
  return { ok: corpus.drift.length === 0, drift: corpus.drift, registryHash: corpus.registryHash };
}

// A new evaluation series must freeze cases whose hashes match the committed
// registry: creating from a drifted or unfrozen corpus would bake unknown
// content into fresh evidence. Development-only series are exempt (they use
// the dev fixture, not corpus cases).
export function assertCorpusIntegrity(corpus, caseIds) {
  const relevant = caseIds.filter((caseId) => caseId !== "dev" && corpus.cases[caseId]);
  if (relevant.length === 0) return;
  if (!corpus.registry) {
    throw new Error("corpus registry is missing: run eval/run.sh corpus freeze before an evaluation series");
  }
  if (corpus.drift.length > 0) {
    const list = corpus.drift.map((d) => `${d.caseId}:${d.field}`).join(", ");
    throw new Error(`corpus registry drift detected (${list}); run eval/run.sh corpus verify and refreeze `
      + "before creating an evaluation series");
  }
}

export function freezeCorpus({ repoRoot, home = homedir(), at = new Date().toISOString() }) {
  const { packs, observed } = observeCorpus(repoRoot, home);
  let prior = null;
  try {
    prior = readManifest(join(repoRoot, REGISTRY_REL));
  } catch {
    prior = null;
  }
  const registry = { ...buildRegistry(observed, prior, packs), frozenAt: at };
  mkdirSync(dirname(join(repoRoot, REGISTRY_REL)), { recursive: true });
  writeManifest(join(repoRoot, REGISTRY_REL), registry);
  return registry;
}

// Reclassify a held-out case as a regression example: tuning-informed, no
// longer independent held-out evidence. Append-only; regression cannot slide
// back to held-out.
export function reclassifyCase({ registry, caseId, reason, by = "operator", at = new Date().toISOString() }) {
  if (!registry?.cases?.[caseId]) throw new Error(`unknown corpus case: ${caseId}`);
  if (!reason || typeof reason !== "string" || reason.trim().length === 0) {
    throw new Error("a reclassification reason is required");
  }
  const entry = registry.cases[caseId];
  if (entry.classification === "regression") throw new Error(`${caseId} is already a regression example`);
  if (entry.classification === "development") {
    throw new Error(`${caseId} is a development example; only held-out cases can become regression examples`);
  }
  const history = [
    ...(entry.history ?? []),
    { from: entry.classification, to: "regression", reason, by, at },
  ];
  return {
    ...registry,
    cases: {
      ...registry.cases,
      [caseId]: { ...entry, classification: "regression", history },
    },
  };
}

function writeJsonPretty(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function requireSources(sources) {
  const missing = sources.filter((s) => !existsSync(s.src)).map((s) => s.src);
  if (missing.length > 0) throw new Error(`prepared case is missing required source(s): ${missing.join(", ")}`);
}

function copySources(sources) {
  for (const source of sources) {
    if (source.tree) {
      cpSync(source.src, source.dst, { recursive: true });
    } else {
      mkdirSync(dirname(source.dst), { recursive: true });
      cpSync(source.src, source.dst);
    }
  }
}

// Register an independently prepared, frozen case into a pack. The source
// directory mirrors the pack layout: the case JSON at its top level plus the
// pack-required companions (engineering: fixtures/<caseId>/ and
// checks/<caseId>.mjs; dialogue: the manifest fixture and policy paths).
// The pack list and registry are updated; callers refreeze the registry.
export function registerCase({
  repoRoot,
  home = homedir(),
  packId,
  sourceDir,
  reason = "independently prepared frozen case",
  by = "operator",
  at = new Date().toISOString(),
}) {
  if (!PACK_IDS.includes(packId)) throw new Error(`unknown pack: ${packId}`);
  const { packs, observed } = observeCorpus(repoRoot, home);
  const pack = packs[packId];
  const files = readdirSync(sourceDir).filter((f) => f.endsWith(".json") && statSync(join(sourceDir, f)).isFile());
  if (files.length !== 1) throw new Error(`prepared case directory must hold exactly one case JSON (found ${files.length})`);
  const manifest = readManifest(join(sourceDir, files[0]));
  validateFor(packId)(manifest, files[0]);
  if (files[0] !== `${manifest.caseId}.json`) {
    throw new Error(`case file ${files[0]} must be named ${manifest.caseId}.json`);
  }
  if (observed[manifest.caseId]) throw new Error(`case already registered in a pack: ${manifest.caseId}`);

  const sources = [];
  if (packId === "engineering") {
    sources.push(
      { src: join(sourceDir, "fixtures", manifest.caseId), dst: join(pack.root, "fixtures", manifest.caseId), tree: true },
      { src: join(sourceDir, "checks", `${manifest.caseId}.mjs`), dst: join(pack.root, "checks", `${manifest.caseId}.mjs`) },
    );
  } else if (packId === "dialogue") {
    sources.push(
      { src: join(sourceDir, manifest.fixture), dst: join(pack.root, manifest.fixture), tree: true },
      { src: join(sourceDir, manifest.responsePolicy.path), dst: join(pack.root, manifest.responsePolicy.path) },
    );
  }
  requireSources(sources);
  const caseFile = join(pack.root, manifest.purpose === "held-out" ? "cases" : "dev", `${manifest.caseId}.json`);
  copySources(sources);
  writeJsonPretty(caseFile, manifest);

  const packData = readManifest(join(pack.root, "pack.json"));
  const listKey = manifest.purpose === "held-out" ? "cases" : "development";
  if (!packData[listKey].includes(manifest.caseId)) packData[listKey].push(manifest.caseId);
  writeJsonPretty(join(pack.root, "pack.json"), packData);

  let current;
  try {
    current = readManifest(join(repoRoot, REGISTRY_REL));
  } catch {
    current = null;
  }
  if (current) {
    const refreshed = observeCorpus(repoRoot, home).observed[manifest.caseId];
    current = {
      ...current,
      cases: {
        ...current.cases,
        [manifest.caseId]: {
          ...refreshed,
          classification: refreshed.purpose === "held-out" ? "held-out" : "development",
          history: [{ from: null, to: refreshed.purpose === "held-out" ? "held-out" : "development", reason, by, at }],
        },
      },
    };
    writeManifest(join(repoRoot, REGISTRY_REL), current);
  }
  return {
    caseId: manifest.caseId,
    packId,
    purpose: manifest.purpose,
    classification: manifest.purpose === "held-out" ? "held-out" : "development",
    manifestPath: caseFile,
    sources,
  };
}

// Frozen snapshot stored with a series so resume can detect incompatible
// corpus versions instead of silently mixing them.
export function frozenCorpusFor(caseIds, corpus) {
  const cases = {};
  for (const caseId of caseIds) {
    const entry = corpus.cases[caseId];
    if (!entry) continue;
    cases[caseId] = {
      packId: entry.packId,
      classification: entry.classification,
      manifestSha256: entry.manifestSha256,
      fixtureSha256: entry.fixtureSha256,
      ...(entry.policySha256 ? { policySha256: entry.policySha256 } : {}),
      ...(entry.checkSha256 ? { checkSha256: entry.checkSha256 } : {}),
    };
  }
  return {
    version: corpus.registry?.version ?? "unfrozen",
    registryHash: corpus.registryHash,
    cases,
  };
}

export function detectCorpusMismatch(state, corpus) {
  const frozen = state?.config?.corpus;
  if (!frozen?.cases) {
    return { ok: true, drift: [], note: "series predates corpus freezing; no frozen case hashes to compare" };
  }
  const drift = [];
  for (const [caseId, record] of Object.entries(frozen.cases)) {
    const current = corpus.cases[caseId];
    if (!current) {
      drift.push({ caseId, field: "case", frozen: "present", current: "missing" });
      continue;
    }
    for (const field of ["manifestSha256", "fixtureSha256", "policySha256", "checkSha256"]) {
      if ((record[field] ?? null) !== (current[field] ?? null)) {
        drift.push({ caseId, field, frozen: record[field] ?? null, current: current[field] ?? null });
      }
    }
  }
  return { ok: drift.length === 0, drift, registryHash: frozen.registryHash ?? null };
}

export function heldOutCases(corpus) {
  return Object.values(corpus.cases)
    .filter((entry) => entry.classification === "held-out")
    .map((entry) => entry.caseId)
    .sort();
}
