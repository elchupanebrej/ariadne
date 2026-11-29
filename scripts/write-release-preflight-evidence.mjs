#!/usr/bin/env node

import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { mkdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { verifyReleaseNotes } from "./check-release-notes.mjs";

function argument(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function bundledSkillDirs(packageJson) {
  return (packageJson.files ?? []).filter((file) => file.startsWith(".agents/skills/"));
}

function evidencePath(path) {
  return relative(process.cwd(), resolve(path)).split(sep).join("/");
}

function tarEntries(tarball) {
  return execFileSync("tar", ["-tzf", tarball], { encoding: "utf8" })
    .split("\n")
    .map((entry) => entry.trim().replace(/^\.\//, ""))
    .filter(Boolean)
    .sort();
}

const FORBIDDEN_ENTRIES = [
  { pattern: /^package\/(?:src|tests?|scripts|\.github|\.scratch|\.planning)(?:\/|$)/, label: "source, test, workflow, or scratch content" },
  { pattern: /^package\/tsconfig.*\.json$/, label: "TypeScript configuration" },
  { pattern: /^package\/vitest\.config\.ts$/, label: "Vitest configuration" },
];

export function assertProductionTarball(entries, packageJson) {
  const files = packageJson.files ?? [];
  const required = [
    "package/package.json",
    "package/README.md",
    "package/LICENSE",
    "package/dist/index.js",
    "package/dist/index.d.ts",
    "package/dist/cli/index.js",
    ...bundledSkillDirs(packageJson).map((dir) => `package/${dir}/SKILL.md`),
  ];
  for (const entry of required) {
    if (!entries.includes(entry)) throw new Error(`release tarball is missing ${entry}`);
  }

  for (const entry of entries) {
    const forbidden = FORBIDDEN_ENTRIES.find(({ pattern }) => pattern.test(entry));
    if (forbidden) throw new Error(`release tarball contains forbidden entry ${entry}: ${forbidden.label}`);
  }

  const allowed = (entry) =>
    /^package\/(?:package\.json|README\.md|LICENSE)$/.test(entry) ||
    files.some((file) => entry === `package/${file}` || entry.startsWith(`package/${file}/`));
  for (const entry of entries) {
    if (!allowed(entry)) throw new Error(`release tarball contains unapproved entry ${entry}`);
  }

  const packageName = packageJson.name;
  const packageVersion = packageJson.version;
  if (!packageName || !packageVersion) throw new Error("package.json must declare name and version");
}

export async function writePreflightEvidence({
  tarball,
  output = "release-evidence/EVD-RELEASE-PRE.json",
  tag = process.env.GITHUB_REF_NAME ?? `v${JSON.parse(readFileSync(resolve("package.json"), "utf8")).version}`,
  commit = process.env.GITHUB_SHA ?? null,
  benchmarkSummaries = [],
} = {}) {
  if (!tarball) throw new Error("--tarball is required for release preflight evidence");
  const packageJson = JSON.parse(readFileSync(resolve("package.json"), "utf8"));
  const tarballPath = resolve(tarball);
  const entries = tarEntries(tarballPath);
  assertProductionTarball(entries, packageJson);
  if (benchmarkSummaries.length === 0) throw new Error("at least one benchmark summary is required");
  const summaries = benchmarkSummaries.map((path) => JSON.parse(readFileSync(resolve(path), "utf8")));
  if (summaries.some((summary) => summary.kind !== "capacity-performance-summary" || summary.passed !== true)) {
    throw new Error("release benchmark summaries must all be passing authoritative summaries");
  }
  const releaseNotes = await verifyReleaseNotes({ version: packageJson.version });
  const canonicalSkills = bundledSkillDirs(packageJson).map((file) => file.slice(".agents/skills/".length));
  const evidence = {
    schemaVersion: 1,
    kind: "release-preflight-evidence",
    package: { name: packageJson.name, version: packageJson.version },
    tag,
    commit,
    gates: {
      releaseNotes: true,
      build: true,
      typecheck: true,
      test: true,
      benchmark: true,
      tarballAllowlist: true,
      cleanConsumer: true,
    },
    releaseNotes: {
      version: releaseNotes.version,
      sha256: createHash("sha256").update(`${releaseNotes.notes}\n`).digest("hex"),
    },
    benchmark: summaries,
    tarball: {
      file: evidencePath(tarballPath),
      sha256: sha256(tarballPath),
      entries,
      canonicalSkills,
    },
  };
  mkdirSync(dirname(resolve(output)), { recursive: true });
  await writeFile(resolve(output), `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
  console.log(`Wrote release preflight evidence to ${resolve(output)}`);
  return evidence;
}

async function main() {
  const benchmarkSummaries = [];
  for (let index = 0; index < process.argv.length; index += 1) {
    if (process.argv[index] === "--benchmark-summary" && process.argv[index + 1]) {
      benchmarkSummaries.push(process.argv[index + 1]);
    }
  }
  await writePreflightEvidence({
    tarball: argument("--tarball"),
    output: argument("--output"),
    benchmarkSummaries,
  });
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
