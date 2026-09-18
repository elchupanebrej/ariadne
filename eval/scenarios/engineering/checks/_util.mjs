// Shared helpers for frozen engineering independent checks. These run outside
// the evaluated workspace (in the network-less jail under verify) and read
// only the workspace plus the frozen case manifest. Only node builtins.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith("--")) continue;
    const key = argv[i].slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) out[key] = true;
    else {
      out[key] = next;
      i += 1;
    }
  }
  return out;
}

export function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

export function fileSha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

export async function importModule(ws, rel) {
  return import(`${pathToFileURL(join(ws, rel)).href}?v=${Date.now()}`);
}

export function makeTester(failures, details) {
  details.checks ??= {};
  return {
    // The value is produced by a thunk so a throwing subject function is a
    // recorded failure instead of an uncaught crash that hides the verdict.
    equal(label, produce, expected) {
      try {
        const actual = typeof produce === "function" ? produce() : produce;
        assert.deepStrictEqual(actual, expected);
        details.checks[label] = "pass";
      } catch (error) {
        details.checks[label] = `fail:${error.constructor.name}`;
        failures.push(label);
      }
    },
    throws(label, fn, type = Error) {
      try {
        fn();
        details.checks[label] = "fail";
        failures.push(`${label}: did not throw`);
      } catch (error) {
        const ok = error instanceof type;
        details.checks[label] = ok ? "pass" : `wrong-error:${error.constructor.name}`;
        if (!ok) failures.push(`${label}: threw ${error.constructor.name}`);
      }
    },
  };
}

export function report(result) {
  const pass = result.failures.length === 0;
  console.log(JSON.stringify({ ...result, pass }, null, 2));
  process.exit(pass ? 0 : 1);
}

export async function loadExport(ws, manifest, failures, details) {
  let mod;
  try {
    mod = await importModule(ws, manifest.expected.module);
  } catch (error) {
    failures.push(`module import failed: ${error.message}`);
    report({ caseId: manifest.caseId, kind: manifest.kind, failures, details });
  }
  const fn = mod[manifest.expected.export];
  if (typeof fn !== "function") {
    failures.push(`export ${manifest.expected.export} is not a function`);
    report({ caseId: manifest.caseId, kind: manifest.kind, failures, details });
  }
  return fn;
}
