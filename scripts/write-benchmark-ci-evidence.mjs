#!/usr/bin/env node

import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const AUTHORITATIVE_NODE_VERSIONS = new Map([
  ["v24.22.3", 24],
  ["v26.13.1", 26],
]);
const REQUIRED_CAPACITIES = {
  nodes: 10000,
  edges: 25000,
  events: 50000,
  cards: 10000,
  reports: 50,
  processes: 2,
};
const REQUIRED_THRESHOLDS = {
  fastMs: 100,
  standardMs: 1500,
  batchMs: 10000,
  rssBytes: 671088640,
  maxConcurrentProcesses: 2,
};
const REQUIRED_SAMPLES = {
  runs: 5,
  seed: 42,
  fastIterations: 20,
  standardIterations: 10,
  batchIterations: 5,
};

function argument(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

function fail(message) {
  throw new Error(message);
}

function sameFields(actual, expected) {
  if (!actual || typeof actual !== "object") return false;
  const actualKeys = Object.keys(actual).sort();
  const expectedKeys = Object.keys(expected).sort();
  return (
    actualKeys.length === expectedKeys.length &&
    actualKeys.every((key, index) => key === expectedKeys[index] && actual[key] === expected[key])
  );
}

function isAuthoritativeRuntime(runtime) {
  return (
    runtime?.platform === "linux" &&
    runtime?.arch === "x64" &&
    AUTHORITATIVE_NODE_VERSIONS.get(runtime?.nodeVersion) === runtime?.nodeMajor
  );
}

const summaryPath = resolve(process.cwd(), argument("--summary", "benchmark-evidence/EVD-BENCH-SUMMARY.json"));
const outputPath = resolve(process.cwd(), argument("--output", "EVD-CI-PASS.json"));
const summary = JSON.parse(await readFile(summaryPath, "utf8"));

if (
  summary.kind !== "capacity-performance-summary" ||
  summary.passed !== true ||
  summary.authoritative !== true ||
  summary.tier !== "ceiling"
) {
  fail("cannot create a CI pass receipt from a missing, non-authoritative, or failed benchmark summary");
}
if (summary.seed !== 42 || summary.requiredRuns !== 5 || summary.completedRuns !== 5) {
  fail("benchmark summary must contain five completed seed-42 ceiling runs");
}
if (!sameFields(summary.samples, REQUIRED_SAMPLES)) fail("benchmark summary has unapproved sample counts");
if (!sameFields(summary.capacities, REQUIRED_CAPACITIES)) fail("benchmark summary has unapproved declared capacities");
if (!sameFields(summary.thresholds, REQUIRED_THRESHOLDS)) fail("benchmark summary has unapproved thresholds");

if (!Array.isArray(summary.runtimes) || summary.runtimes.length !== 5) {
  fail("benchmark summary must identify exactly one runtime across five runs");
}
const runtimes = new Map(
  summary.runtimes.map((runtime) => [
    JSON.stringify([runtime.platform, runtime.arch, runtime.nodeVersion, runtime.nodeMajor]),
    runtime,
  ]),
);
const runtime = runtimes.size === 1 ? runtimes.values().next().value : null;
if (!runtime) fail("benchmark summary must identify exactly one runtime across five runs");
if (!isAuthoritativeRuntime(runtime)) {
  fail(`benchmark summary runtime '${runtime.nodeVersion}' is not an authoritative Linux x64 Node 24.22.3/26.13.1 runtime`);
}

if (
  !Array.isArray(summary.evidenceFiles) ||
  summary.evidenceFiles.length !== 5 ||
  new Set(summary.evidenceFiles).size !== 5
) {
  fail("benchmark summary must reference five unique Evidence Results");
}
if (!summary.worst || typeof summary.worst !== "object") fail("benchmark summary is missing worst-case evidence");
if (summary.worst.memory?.valid !== true || summary.worst.memory?.passed !== true) {
  fail("benchmark summary lacks a valid passing attributable RSS measurement");
}
if (summary.worst.concurrency?.passed !== true || summary.worst.concurrency?.observed > 2) {
  fail("benchmark summary lacks a passing two-process concurrency measurement");
}
const worstMetrics = Object.values(summary.worst.metrics ?? {});
if (worstMetrics.length === 0 || worstMetrics.some((metric) => metric?.passed !== true)) {
  fail("benchmark summary contains a failed or missing latency metric");
}

const receipt = {
  schemaVersion: 1,
  kind: "ci-capacity-performance-gate",
  timestamp: new Date().toISOString(),
  commitSha: process.env.GITHUB_SHA ?? null,
  matrixJob: process.env.GITHUB_JOB ?? null,
  workflowEvent: process.env.GITHUB_EVENT_NAME ?? null,
  benchmarkOnly: process.env.BENCHMARK_ONLY === "true",
  runner: {
    name: process.env.RUNNER_NAME ?? null,
    os: process.env.RUNNER_OS ?? null,
    environment: process.env.RUNNER_ENVIRONMENT ?? null,
  },
  runtime,
  benchmark: {
    tier: summary.tier,
    seed: summary.seed,
    requiredRuns: summary.requiredRuns,
    completedRuns: summary.completedRuns,
    samples: summary.samples,
    capacities: summary.capacities,
    thresholds: summary.thresholds,
    evidenceFiles: summary.evidenceFiles,
    worst: summary.worst,
  },
  all_passed: summary.passed,
};

await writeFile(outputPath, `${JSON.stringify(receipt, null, 2)}\n`, "utf8");
console.log(`Wrote CI pass evidence to ${outputPath}`);
