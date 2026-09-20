// Routine-use policy engine (delivery ticket 07): which changes trigger a
// targeted comparison, a full comparison, an offline re-score, or no paid
// run at all; environment identity snapshots; and preflight validation for
// environment changes. Pure policy + hashing; no model calls. Host-side,
// per ADR-0018.
//
// Policy (accepted in the wayfinding ticket): the initial suite is advisory,
// never an automatic release gate. Local behavioral changes rerun affected
// cases in all four conditions; common-contract, model/provider, reasoning,
// host, isolation, or broad integration changes require preflight and a full
// comparison; formatting needs no paid run; judge/rubric-only changes may
// re-score retained usable traces under a new evaluation version.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { CONDITIONS } from "./conditions.mjs";
import { heldOutCases } from "./corpus.mjs";
import { hashFile, readManifest } from "./freeze.mjs";

export const CHANGE_TRIGGERS = {
  formatting: {
    action: "no-paid-run",
    preflight: false,
    full: false,
    description: "pure formatting with no behavioral impact needs no paid rerun",
  },
  "judge-rubric-only": {
    action: "rescore",
    preflight: false,
    full: false,
    description: "judge/rubric-only changes re-score retained usable traces under a new evaluation version",
  },
  "local-behavior": {
    action: "targeted",
    preflight: false,
    full: false,
    description: "local behavioral changes rerun the affected cases in all four conditions",
  },
  "common-contract": {
    action: "full",
    preflight: true,
    full: true,
    description: "common epistemic-contract changes require preflight and a full comparison",
  },
  "model-provider": {
    action: "full",
    preflight: true,
    full: true,
    description: "model/provider changes require preflight and a full comparison",
  },
  reasoning: {
    action: "full",
    preflight: true,
    full: true,
    description: "reasoning-setting changes require preflight and a full comparison",
  },
  host: {
    action: "full",
    preflight: true,
    full: true,
    description: "host changes require preflight and a full comparison",
  },
  isolation: {
    action: "full",
    preflight: true,
    full: true,
    description: "isolation changes require preflight and a full comparison",
  },
  "broad-integration": {
    action: "full",
    preflight: true,
    full: true,
    description: "broadly shared integration changes require preflight and a full comparison",
  },
};

export const PLANNED_CORPUS_SIZE = 12;

export function planComparison({ change = null, cases = [], full = false, corpus }) {
  if (!corpus) throw new Error("corpus is required to plan a comparison");
  if (!corpus.registry) {
    throw new Error("corpus registry is missing: run eval/run.sh corpus freeze before planning a comparison");
  }
  if (change !== null && !(change in CHANGE_TRIGGERS)) {
    throw new Error(`unknown change trigger: ${change} (known: ${Object.keys(CHANGE_TRIGGERS).join(", ")})`);
  }
  const trigger = change ? CHANGE_TRIGGERS[change] : null;
  const base = {
    change,
    conditions: [...CONDITIONS],
    advisory: true,
    trigger: trigger?.description ?? null,
    note: "all four conditions are retained; the suite stays advisory (not a release gate)",
  };
  if (full === true || trigger?.full === true) {
    const held = heldOutCases(corpus);
    const selected = cases.length > 0 ? [...cases] : held;
    const unknown = selected.filter((id) => !(id in corpus.cases));
    if (unknown.length > 0) throw new Error(`unknown corpus case(s): ${unknown.join(", ")}`);
    const notHeld = selected.filter((id) => !held.includes(id));
    if (notHeld.length > 0) {
      throw new Error(`a full comparison covers every held-out case; not held-out: ${notHeld.join(", ")}`);
    }
    if (selected.length !== held.length) {
      throw new Error(`a full comparison covers all ${held.length} held-out case(s); got ${selected.length}`);
    }
    return {
      ...base,
      action: "full",
      preflight: trigger?.preflight === true,
      cases: held,
      repetitions: 2,
      replacementRequired: Math.max(0, PLANNED_CORPUS_SIZE - held.length),
    };
  }
  if (trigger?.action === "no-paid-run") {
    return { ...base, action: "no-paid-run", preflight: false, cases: [], repetitions: 0 };
  }
  if (trigger?.action === "rescore") {
    return { ...base, action: "rescore", preflight: false, cases: [], repetitions: 0 };
  }
  if (!trigger) throw new Error("specify --change TYPE, or --full for a full comparison");
  if (cases.length === 0) {
    throw new Error("targeted reruns require the affected cases: pass --cases a,b (all four conditions are retained)");
  }
  const unknown = cases.filter((id) => !(id in corpus.cases));
  if (unknown.length > 0) throw new Error(`unknown corpus case(s): ${unknown.join(", ")}`);
  return {
    ...base,
    action: "targeted",
    preflight: false,
    cases: [...cases],
    repetitions: 1,
  };
}

// Hashable environment identity, frozen with a series so a resumed run can
// detect that opencode, the model catalog, the CLI, or the repo moved under
// it. Client-observed hashes, not provider revision guarantees.
export function environmentIdentity({ opencodePath, modelsPath, cliPath, repoRoot }) {
  const head = (() => {
    try {
      const ran = spawnSync("git", ["rev-parse", "HEAD"], { cwd: repoRoot, encoding: "utf8", timeout: 15000, killSignal: "SIGKILL" });
      return ran.status === 0 ? ran.stdout.trim() : "unreadable";
    } catch {
      return "unreadable";
    }
  })();
  return {
    opencodeSha256: existsSync(opencodePath) ? hashFile(opencodePath) : "missing",
    catalogSha256: existsSync(modelsPath) ? hashFile(modelsPath) : "missing",
    cliSha256: existsSync(cliPath) ? hashFile(cliPath) : "missing",
    repoHead: head,
    node: process.version,
  };
}

export function detectEnvironmentDrift(frozen, current) {
  if (!frozen) return { ok: true, drift: [], note: "series predates environment snapshots" };
  const drift = [];
  for (const [field, value] of Object.entries(frozen)) {
    if ((current[field] ?? null) !== (value ?? null)) {
      drift.push({ field, frozen: value ?? null, current: current[field] ?? null });
    }
  }
  return { ok: drift.length === 0, drift };
}

// Validate a retained preflight run for the current environment. Identity
// comparison catches binary/catalog drift after preflight; config or host
// changes that leave those files untouched remain the operator's explicit
// responsibility (documented, not claimed as proof).
export function checkPreflight({ dir, opencodePath, modelsPath }) {
  let manifest;
  try {
    manifest = readManifest(join(dir, "manifest.json"));
  } catch {
    return { ok: false, reason: `preflight manifest unreadable: ${join(dir, "manifest.json")}` };
  }
  if ((manifest.failures ?? []).length > 0) {
    return { ok: false, reason: `preflight reported failures: ${manifest.failures.join(", ")}` };
  }
  const currentOpen = existsSync(opencodePath) ? hashFile(opencodePath) : "missing";
  const currentCatalog = existsSync(modelsPath) ? hashFile(modelsPath) : "missing";
  if (manifest.checks?.opencode?.sha256 !== currentOpen) {
    return { ok: false, reason: "opencode executable differs from the preflight record; rerun preflight" };
  }
  if (manifest.checks?.catalog?.sha256 !== currentCatalog) {
    return { ok: false, reason: "model catalog differs from the preflight record; rerun preflight" };
  }
  return { ok: true, finishedAt: manifest.finishedAt ?? null };
}
