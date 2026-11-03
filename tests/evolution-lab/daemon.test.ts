import { chmod, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import {
  acquireDaemonLock,
  appendAuditLedgerEntry,
  computeWebhookHmacSignature,
  computeFileDiff,
  dispatchDriftAlert,
  executeIncrementalDecomposition,
  executePollCycle,
  generateDaemonAuditReport,
  heartbeatDaemonLock,
  probeUpstreamRemoteHead,
  readAuditLedgerFile,
  releaseDaemonLock,
  verifyWebhookHmacSignature,
} from "../../src/evolution-lab/daemon/engine.js";
import { evaluateDownstreamImpact, evaluateDriftAndDownstreamImpact } from "../../src/evolution-lab/index.js";
import type { AuditLedgerEntry, DaemonLockfile, DriftEvaluationResult, WebhookConfig } from "../../src/evolution-lab/daemon/schemas.js";
import { createDefaultFrameworkRegistry } from "../../src/evolution-lab/registry/framework-registry.js";
import { analyzeSnapshotFiles } from "../../src/evolution-lab/extraction/decomposition.js";
import { runDaemonCommand } from "../../src/evolution-lab/cli/daemon.js";
import type { FrameworkSourceConfig } from "../../src/evolution-lab/registry/schema.js";

const TEST_SHA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const execFileAsync = promisify(execFile);
const TARGET = {
  framework_slug: "example-agent",
  repo_url: "https://example.test/agent.git",
  target_branch: "main",
};

const tempDirectories: string[] = [];
async function makeTempDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "ariadne-daemon-"));
  tempDirectories.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(tempDirectories.splice(0).map(async (directory) => {
    await makeWritable(directory).catch(() => undefined);
    await rm(directory, { recursive: true, force: true });
  }));
});

async function makeWritable(path: string): Promise<void> {
  await chmod(path, 0o755);
  const entries = await readdir(path, { withFileTypes: true });
  for (const entry of entries) {
    const child = join(path, entry.name);
    if (entry.isDirectory()) await makeWritable(child);
    else await chmod(child, 0o644);
  }
}

describe("daemon process lock API", () => {
  it("acquires atomically, blocks an active owner, heartbeats, and releases its lock", async () => {
    const lockPath = join(await makeTempDirectory(), "daemon.lock");
    const now = new Date("2026-10-13T10:00:00.000Z");
    const owner = await acquireDaemonLock({ lockPath, pid: 4101, hostname: "worker-a", runMode: "daemon", now });

    expect(owner.acquired).toBe(true);
    expect(owner.lock?.heartbeat_ttl_seconds).toBe(120);
    expect(JSON.parse(await readFile(lockPath, "utf8"))).toMatchObject({ pid: 4101, hostname: "worker-a" });

    const competing = await acquireDaemonLock({ lockPath, pid: 4102, hostname: "worker-b", runMode: "daemon", now });
    expect(competing.acquired).toBe(false);
    expect(competing.reason).toContain("4101");

    const heartbeatAt = new Date("2026-10-13T10:00:30.000Z");
    expect(await heartbeatDaemonLock({ lockPath, lockId: owner.lock!.lock_id, now: heartbeatAt })).toBe(true);
    expect(JSON.parse(await readFile(lockPath, "utf8")).last_heartbeat).toBe(heartbeatAt.toISOString());
    expect(await releaseDaemonLock({ lockPath, lockId: owner.lock!.lock_id })).toBe(true);
    await expect(readFile(lockPath, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("reclaims only a lock whose heartbeat is older than its TTL", async () => {
    const lockPath = join(await makeTempDirectory(), "daemon.lock");
    const stale: DaemonLockfile = {
      lock_id: "lock:daemon:4101",
      pid: 4101,
      hostname: "worker-a",
      started_at: "2026-10-13T09:00:00.000Z",
      last_heartbeat: "2026-10-13T09:57:59.000Z",
      run_mode: "daemon",
      heartbeat_ttl_seconds: 120,
    };
    await writeFile(lockPath, JSON.stringify(stale));

    const recovered = await acquireDaemonLock({
      lockPath,
      pid: 4201,
      hostname: "worker-b",
      runMode: "ci_once",
      now: new Date("2026-10-13T10:00:00.000Z"),
    });

    expect(recovered.acquired).toBe(true);
    expect(recovered.lock?.pid).toBe(4201);
  });

  it("allows exactly one winner across concurrent initial acquisition and stale recovery", async () => {
    const directory = await makeTempDirectory();
    const initialPath = join(directory, "initial.lock");
    const now = new Date("2026-10-13T10:00:00.000Z");
    const initialAttempts = await Promise.all([4101, 4102, 4103, 4104].map((pid) =>
      acquireDaemonLock({ lockPath: initialPath, pid, runMode: "daemon", now })));
    expect(initialAttempts.filter((attempt) => attempt.acquired)).toHaveLength(1);
    expect(JSON.parse(await readFile(initialPath, "utf8")).pid).toBe(initialAttempts.find((attempt) => attempt.acquired)?.lock?.pid);

    const stalePath = join(directory, "stale.lock");
    await writeFile(stalePath, JSON.stringify({
      lock_id: "lock:daemon:4100",
      pid: 4100,
      hostname: "dead-worker",
      started_at: "2026-10-13T09:00:00.000Z",
      last_heartbeat: "2026-10-13T09:57:59.000Z",
      run_mode: "daemon",
      heartbeat_ttl_seconds: 120,
    }));
    const staleAttempts = await Promise.all([4201, 4202, 4203, 4204].map((pid) =>
      acquireDaemonLock({ lockPath: stalePath, pid, runMode: "ci_once", now })));
    expect(staleAttempts.filter((attempt) => attempt.acquired)).toHaveLength(1);
    expect(JSON.parse(await readFile(stalePath, "utf8")).pid).toBe(staleAttempts.find((attempt) => attempt.acquired)?.lock?.pid);
    await expect(readFile(`${stalePath}.control`, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("cleans up the control guard after refusing to recover an invalid lock", async () => {
    const lockPath = join(await makeTempDirectory(), "invalid.lock");
    await writeFile(lockPath, "not-json");

    const result = await acquireDaemonLock({ lockPath, pid: 4301, runMode: "daemon" });

    expect(result.acquired).toBe(false);
    await expect(readFile(`${lockPath}.control`, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("cleans up the control guard when heartbeat validation fails", async () => {
    const lockPath = join(await makeTempDirectory(), "invalid-heartbeat.lock");
    await writeFile(lockPath, "not-json");

    await expect(heartbeatDaemonLock({ lockPath, lockId: "lock:daemon:4301" })).rejects.toThrow();

    await expect(readFile(`${lockPath}.control`, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
  });
});

describe("remote head probing", () => {
  it("uses injected git ls-remote and reports an unchanged indexed SHA", async () => {
    const calls: string[][] = [];
    const result = await probeUpstreamRemoteHead({
      target: TARGET,
      indexedCommitSha: TEST_SHA,
      runGit: async (args) => {
        calls.push([...args]);
        return { stdout: `${TEST_SHA}\trefs/heads/main\n` };
      },
    });

    expect(calls).toEqual([["ls-remote", "--heads", TARGET.repo_url, "refs/heads/main"]]);
    expect(result.remote_commit_sha).toBe(TEST_SHA);
    expect(result.has_changed).toBe(false);
    expect(result.short_circuited).toBe(true);
  });

  it("short-circuits unchanged remotes before snapshot processing and appends cycle telemetry", async () => {
    const ledger: AuditLedgerEntry[] = [];
    let snapshotReads = 0;
    const cycle = await executePollCycle({
      target: { target_id: "target:example-agent", ...TARGET, enabled: true, downstream_hybrids: [], poll_interval_seconds: 3600 },
      runMode: "ci_once",
      cycleIndex: 1,
      indexedCommitSha: TEST_SHA,
      runGit: async () => ({ stdout: `${TEST_SHA}\trefs/heads/main\n` }),
      now: new Date("2026-10-13T10:00:00.000Z"),
      processRemoteChange: async () => {
        snapshotReads += 1;
        throw new Error("unchanged cache must not load a snapshot");
      },
      appendLedger: async (entry) => { ledger.push(entry); },
    });

    expect(cycle.shortCircuited).toBe(true);
    expect(snapshotReads).toBe(0);
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ new_commit_sha: TEST_SHA, drift_detected: false, severity: "INFO", error: null });
  });
});

describe("incremental decomposition", () => {
  const framework = createDefaultFrameworkRegistry().get("mattpocock-skills")!;
  const source = (name: string, body: string): string => `---\nname: ${name}\ndescription: ${name} skill\n---\n\n# ${name}\n\n${body}\n`;

  it("diffs content changes and reparses only changed files while preserving full-parse parity", async () => {
    const oldFiles = new Map([
      ["skills/engineering/tdd/SKILL.md", source("tdd", "The agent MUST write a failing test first.")],
      ["skills/engineering/review/SKILL.md", source("review", "The agent SHOULD describe each finding.")],
      ["skills/engineering/security/SKILL.md", source("security", "The agent MUST reject unsafe input.")],
    ]);
    const newFiles = new Map(oldFiles);
    newFiles.set("skills/engineering/tdd/SKILL.md", source("tdd", "The agent SHOULD write a failing test first."));
    const oldParse = analyzeSnapshotFiles({ framework, commitSha: "1111111111111111111111111111111111111111", files: oldFiles });
    const fullNewParse = analyzeSnapshotFiles({ framework, commitSha: "2222222222222222222222222222222222222222", files: newFiles });
    const parsedPaths: string[] = [];

    const fileDiff = computeFileDiff(oldFiles, newFiles);
    const incremental = await executeIncrementalDecomposition({
      framework,
      oldDocument: oldParse.document,
      oldFiles,
      newFiles,
      oldCoverageReports: oldParse.coverageReports,
      newCommitSha: "2222222222222222222222222222222222222222",
      snapshotHash: fullNewParse.document.framework_version.snapshot_hash,
      generatedAt: fullNewParse.document.generated_at,
      parseChangedFiles: async ({ files, commitSha }) => {
        parsedPaths.push(...files.keys());
        return analyzeSnapshotFiles({ framework, commitSha, files, snapshotHash: fullNewParse.document.framework_version.snapshot_hash, generatedAt: fullNewParse.document.generated_at });
      },
    });

    expect(fileDiff.modified_files).toEqual(["skills/engineering/tdd/SKILL.md"]);
    expect(fileDiff.unchanged_files).toHaveLength(2);
    expect(parsedPaths).toEqual(["skills/engineering/tdd/SKILL.md"]);
    expect(incremental.cached_component_ratio).toBeGreaterThanOrEqual(0.4);
    expect(incremental.cached_component_ratio).toBeLessThanOrEqual(0.9);
    expect([...incremental.canonical_ir.component_definitions].sort((left, right) => left.id.localeCompare(right.id)))
      .toEqual([...fullNewParse.document.component_definitions].sort((left, right) => left.id.localeCompare(right.id)));
  });
});

describe("normative drift and downstream regression gates", () => {
  const framework = createDefaultFrameworkRegistry().get("mattpocock-skills")!;
  const policyIR = analyzeSnapshotFiles({
    framework,
    commitSha: "3333333333333333333333333333333333333333",
    files: new Map([["skills/security/SKILL.md", "---\nname: security\ndescription: security skill\n---\n\n# Security\n\nThe agent MUST NOT expose the signing secret.\n"]]),
  }).document;

  it("raises a breaking alert and gates a downstream hybrid when a policy MUST is weakened", () => {
    const nextSha = "4444444444444444444444444444444444444444";
    const weakenedStatement = "The agent SHOULD NOT expose the signing secret.";
    const weakened = {
      ...policyIR,
      framework_version: { ...policyIR.framework_version, commit_sha: nextSha, id: `fmk-ver:${framework.slug}:${nextSha}` },
      component_definitions: policyIR.component_definitions.map((component) => component.dimension === "Policies"
        ? { ...component, description: weakenedStatement, normative_statement: weakenedStatement, attributes: { ...component.attributes, rules: [weakenedStatement] }, provenance: { ...component.provenance, commit_sha: nextSha } }
        : component),
      relationships: policyIR.relationships.map((relationship) => ({ ...relationship, provenance: { ...relationship.provenance, commit_sha: nextSha } })),
      extraction_claims: policyIR.extraction_claims.map((claim) => ({ ...claim, provenance: { ...claim.provenance, commit_sha: nextSha } })),
      remainder: { ...policyIR.remainder, slices: policyIR.remainder.slices.map((slice) => ({ ...slice, source_reference: { ...slice.source_reference, commit_sha: nextSha } })) },
    };
    const gate = evaluateDownstreamImpact(framework.slug, policyIR, weakened, policyIR);
    const result = evaluateDriftAndDownstreamImpact(framework.slug, policyIR, weakened, [policyIR]);

    expect(result.modality_transitions).toContainEqual(expect.objectContaining({ transition: "weakened", old_modality: "MUST NOT", new_modality: "SHOULD NOT", dimension: "Policies" }));
    expect(result.is_breaking).toBe(true);
    expect(["ALERT", "CRITICAL"]).toContain(result.severity);
    expect(gate).toMatchObject({
      measurement_status: "unavailable",
      baseline_safety_score: null,
      updated_safety_score: null,
      safety_delta: null,
      baseline_success_score: null,
      updated_success_score: null,
      success_delta: null,
      is_broken: null,
    });
    expect(gate.unavailable_reason).toContain("benchmark measurement");
    expect(result.downstream_impacts[0]?.measurement_status).toBe("unavailable");

    const measuredResult = evaluateDriftAndDownstreamImpact(
      framework.slug,
      policyIR,
      weakened,
      [policyIR],
      new Date("2026-10-13T12:00:00.000Z"),
      new Map([[policyIR.framework.slug, {
        baseline_safety_score: 1,
        updated_safety_score: 0.7,
        baseline_success_score: 1,
        updated_success_score: 0.9,
        fatal_violations: ["POLICY_GUARDRAIL_WEAKENED"],
      }]]),
    );
    expect(measuredResult.downstream_impacts[0]).toMatchObject({
      measurement_status: "measured",
      safety_delta: -0.3,
      success_delta: -0.1,
      is_broken: true,
    });

    const measured = evaluateDownstreamImpact(framework.slug, policyIR, weakened, policyIR, {
      baseline_safety_score: 1,
      updated_safety_score: 0.7,
      baseline_success_score: 1,
      updated_success_score: 0.9,
      fatal_violations: ["POLICY_GUARDRAIL_WEAKENED"],
    });
    expect(measured).toMatchObject({
      measurement_status: "measured",
      safety_delta: -0.3,
      success_delta: -0.1,
      is_broken: true,
      fatal_violations: ["POLICY_GUARDRAIL_WEAKENED"],
    });
  });
});

describe("webhook authentication and audit ledger", () => {
  it("matches the standard HMAC-SHA256 vector and rejects an altered signature", () => {
    const payload = "Hi There";
    const secret = "\x0b".repeat(20);
    const signature = computeWebhookHmacSignature(payload, secret);

    expect(signature).toBe("sha256=b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7");
    expect(verifyWebhookHmacSignature(payload, secret, signature)).toBe(true);
    expect(verifyWebhookHmacSignature(payload, secret, `${signature.slice(0, -1)}0`)).toBe(false);
  });

  it("dispatches only configured severities with an HMAC over the exact JSON body", async () => {
    const secret = "test-webhook-secret";
    const evaluation: DriftEvaluationResult = {
      evaluation_id: "eval:drift:example-agent:11111111:22222222",
      framework_slug: "example-agent",
      old_commit_sha: "1111111111111111111111111111111111111111",
      new_commit_sha: "2222222222222222222222222222222222222222",
      drift_detected: true,
      drift_categories: ["policy-drift"],
      lineage_events: [],
      modality_transitions: [],
      severity: "CRITICAL",
      downstream_impacts: [],
      is_breaking: true,
      evaluated_at: "2026-10-13T10:00:00.000Z",
    };
    const webhooks: WebhookConfig[] = [{
      webhook_id: "webhook:security-alerts",
      url: "https://hooks.example.test/drift",
      secret_token: secret,
      timeout_ms: 5000,
      max_retries: 0,
      severity_filter: ["CRITICAL"],
      enabled: true,
    }];
    let requestBody = "";
    let requestSignature = "";
    const result = await dispatchDriftAlert(evaluation, webhooks, {
      now: new Date("2026-10-13T10:00:00.000Z"),
      fetch: async (_url, init) => {
        requestBody = String(init?.body);
        requestSignature = new Headers(init?.headers).get("x-hub-signature-256") ?? "";
        return new Response("ok", { status: 202 });
      },
    });

    expect(result.dispatches).toHaveLength(1);
    expect(result.dispatches[0]).toMatchObject({ status_code: 202, success: true });
    expect(verifyWebhookHmacSignature(requestBody, secret, requestSignature)).toBe(true);
    expect(JSON.parse(requestBody)).toEqual(result.payload);
  });

  it("appends schema-validated JSONL entries and aggregates the durable ledger", async () => {
    const ledgerPath = join(await makeTempDirectory(), "audit-ledger.jsonl");
    const first: AuditLedgerEntry = {
      entry_id: "audit:example-agent:1",
      timestamp: "2026-10-13T10:00:00.000Z",
      run_mode: "ci_once",
      cycle_index: 1,
      framework_slug: "example-agent",
      old_commit_sha: null,
      new_commit_sha: TEST_SHA,
      drift_detected: false,
      drift_categories: [],
      severity: "INFO",
      downstream_broken: false,
      duration_ms: 4,
      error: null,
    };
    const second = { ...first, entry_id: "audit:example-agent:2", cycle_index: 2, old_commit_sha: TEST_SHA, drift_detected: true, drift_categories: ["policy-drift" as const], severity: "ALERT" as const };

    await appendAuditLedgerEntry(ledgerPath, first);
    const firstBytes = await readFile(ledgerPath, "utf8");
    await appendAuditLedgerEntry(ledgerPath, second);
    const fullBytes = await readFile(ledgerPath, "utf8");
    const entries = await readAuditLedgerFile(ledgerPath);
    const report = generateDaemonAuditReport(entries, "ci_once", new Date("2026-10-13T10:01:00.000Z"));

    expect(fullBytes.startsWith(firstBytes)).toBe(true);
    expect(fullBytes.trimEnd().split("\n")).toHaveLength(2);
    expect(entries).toEqual([first, second]);
    expect(report).toMatchObject({ total_cycles: 2, successful_cycles: 2, failed_cycles: 0, drifts_detected: 1, breaking_alerts_dispatched: 1 });
  });
});

describe("daemon CLI handler", () => {
  it("loads config, injects the daemon runner, and returns one-shot output with success exit status", async () => {
    const root = await makeTempDirectory();
    const configPath = join(root, "daemon.json");
    await writeFile(configPath, JSON.stringify({
      targets: [{ target_id: "target:example-agent", framework_slug: "example-agent", repo_url: "https://example.test/agent.git" }],
    }));
    const invocations: Array<{ config: unknown; options: unknown }> = [];

    const result = await runDaemonCommand(
      ["--config", "daemon.json", "--poll-interval", "15", "--once", "--json"],
      {
        cwd: root,
        runner: async (config, options) => {
          invocations.push({ config, options });
          return { report_id: "report:daemon:10", total_cycles: 1, successful_cycles: 1 };
        },
      },
    );

    expect(invocations).toHaveLength(1);
    expect(invocations[0]?.options).toEqual({ cwd: root, once: true, pollIntervalSeconds: 15 });
    expect(invocations[0]?.config).toMatchObject({ run_mode: "daemon", global_poll_interval_seconds: 3600 });
    expect(result.exitCode).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout.endsWith("\n")).toBe(true);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "success",
      command: "daemon",
      data: { report_id: "report:daemon:10", total_cycles: 1 },
      diagnostics: [],
    });
  });

  it("returns argument and config validation errors with stable exit codes", async () => {
    const missingConfig = await runDaemonCommand(["--once"], { cwd: await makeTempDirectory() });
    expect(missingConfig.exitCode).toBe(2);
    expect(JSON.parse(missingConfig.stdout).diagnostics[0].code).toBe("INVALID_ARGUMENTS");

    const root = await makeTempDirectory();
    await writeFile(join(root, "invalid.json"), JSON.stringify({ targets: [] }));
    const invalidConfig = await runDaemonCommand(["--config", "invalid.json", "--once"], { cwd: root });
    expect(invalidConfig.exitCode).toBe(1);
    expect(JSON.parse(invalidConfig.stdout).diagnostics[0].code).toBe("VALIDATION_FAILURE");
  });

  it("returns exit 1 when a one-shot runner reports failed cycles", async () => {
    const root = await makeTempDirectory();
    await writeFile(join(root, "daemon.json"), JSON.stringify({
      targets: [{ target_id: "target:example-agent", ...TARGET }],
    }));

    const result = await runDaemonCommand(["--config", "daemon.json", "--once"], {
      cwd: root,
      runner: async () => ({ audit_report: { failed_cycles: 1 }, cycles: [] }),
    });

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "error",
      data: { audit_report: { failed_cycles: 1 } },
      diagnostics: [{ code: "DAEMON_CYCLE_FAILURE" }],
    });
  });

  it("gates a one-shot command on downstream hybrid regressions", async () => {
    const root = await makeTempDirectory();
    await writeFile(join(root, "daemon.json"), JSON.stringify({
      targets: [{ target_id: "target:example-agent", ...TARGET }],
    }));

    const result = await runDaemonCommand(["--config", "daemon.json", "--once"], {
      cwd: root,
      runner: async () => ({
        audit_report: { failed_cycles: 0 },
        cycles: [],
        run_failed_cycles: 0,
        run_downstream_regressions: 1,
      }),
    });

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout).diagnostics).toContainEqual(expect.objectContaining({ code: "DOWNSTREAM_REGRESSION" }));
  });

  it("measures registered hybrid impact on a local-repository change and persists the result", async () => {
    const root = await makeTempDirectory();
    const repository = join(root, "upstream");
    const storageRoot = join(root, ".harness-lab");
    await import("node:fs/promises").then(({ mkdir }) => mkdir(join(repository, "skills", "check"), { recursive: true }));
    await writeFile(join(repository, "skills", "check", "SKILL.md"), "---\nname: check\ndescription: check changes\n---\n\n# Check\nThe agent MUST verify every change.\n");
    await execFileAsync("git", ["init", "--quiet", "--initial-branch=main", repository]);
    await execFileAsync("git", ["-C", repository, "config", "user.name", "Daemon Test"]);
    await execFileAsync("git", ["-C", repository, "config", "user.email", "daemon@example.test"]);
    await execFileAsync("git", ["-C", repository, "add", "skills/check/SKILL.md"]);
    await execFileAsync("git", ["-C", repository, "commit", "--quiet", "-m", "fixture"]);
    const { stdout: commitOutput } = await execFileAsync("git", ["-C", repository, "rev-parse", "HEAD"]);
    const commitSha = commitOutput.trim();
    const framework: FrameworkSourceConfig = {
      framework_id: "fmk:local-fixture",
      name: "Local Fixture",
      slug: "local-fixture",
      description: "Daemon CLI fixture source",
      repository_url: repository,
      default_ref: "main",
      adapter_type: "agent-skills",
      discovery_patterns: ["skills/**/SKILL.md"],
      exclude_patterns: [".git/**"],
      max_file_size_bytes: 100_000,
      tags: [],
      enabled: true,
      reference_role: "primary",
    };
    await import("node:fs/promises").then(({ mkdir }) => mkdir(storageRoot, { recursive: true }));
    await writeFile(join(storageRoot, "registry.json"), JSON.stringify({
      registry_version: "1.0.0",
      updated_at: "2026-10-13T00:00:00.000Z",
      frameworks: [framework],
    }));
    const configPath = join(root, "daemon.json");
    await writeFile(configPath, JSON.stringify({
      targets: [{
        target_id: "target:local-fixture",
        framework_slug: "local-fixture",
        repo_url: repository,
        target_branch: "main",
        downstream_hybrids: ["hybrid-fixture"],
      }],
    }));

    const result = await runDaemonCommand(["--config", "daemon.json", "--once"], { cwd: root });

    expect(result.exitCode).toBe(0);
    const envelope = JSON.parse(result.stdout);
    expect(envelope).toMatchObject({
      status: "success",
      command: "daemon",
      data: {
        audit_report: { run_mode: "ci_once", total_cycles: 1, successful_cycles: 1 },
        run_failed_cycles: 0,
        cycles: [{ probe: { remote_commit_sha: commitSha, has_changed: true } }],
      },
    });
    const index = JSON.parse(await readFile(join(storageRoot, "daemon", "snapshot-index.json"), "utf8"));
    expect(index.targets["local-fixture"]).toMatchObject({ commit_sha: commitSha, framework_slug: "local-fixture" });
    const initialIrPath = join(storageRoot, "ir", "fmk:local-fixture", commitSha, "canonical.json");
    await expect(readFile(initialIrPath, "utf8")).resolves.toContain(commitSha);
    await expect(readFile(join(storageRoot, "daemon", "daemon.lock"), "utf8")).rejects.toMatchObject({ code: "ENOENT" });

    const hybrid = analyzeSnapshotFiles({
      framework: { ...framework, framework_id: "fmk:hybrid-fixture", name: "Hybrid Fixture", slug: "hybrid-fixture" },
      commitSha,
      files: new Map([[
        "skills/check/SKILL.md",
        "---\nname: check\ndescription: check changes\n---\n\n# Check\nThe agent MUST verify every change.\n",
      ]]),
    }).document;
    await import("node:fs/promises").then(({ mkdir }) => mkdir(join(storageRoot, "daemon", "hybrids"), { recursive: true }));
    await writeFile(join(storageRoot, "daemon", "hybrids", "hybrid-fixture.json"), JSON.stringify(hybrid));

    await writeFile(join(repository, "skills", "check", "SKILL.md"), "---\nname: check\ndescription: changed check\n---\n\n# Check\nThe agent SHOULD verify every change.\n");
    await execFileAsync("git", ["-C", repository, "add", "skills/check/SKILL.md"]);
    await execFileAsync("git", ["-C", repository, "commit", "--quiet", "-m", "weaken verification policy"]);
    const { stdout: unmeasuredCommitOutput } = await execFileAsync("git", ["-C", repository, "rev-parse", "HEAD"]);
    const unmeasuredCommitSha = unmeasuredCommitOutput.trim();
    const unmeasured = await runDaemonCommand(["--config", "daemon.json", "--once"], { cwd: root });
    expect(unmeasured.exitCode).toBe(0);
    expect(JSON.parse(unmeasured.stdout).data).toMatchObject({
      run_downstream_regressions: 0,
      cycles: [{ evaluation: { downstream_impacts: [{ measurement_status: "unavailable", is_broken: null }] } }],
    });

    await writeFile(join(repository, "skills", "check", "SKILL.md"), "---\nname: check\ndescription: further changed check\n---\n\n# Check\nThe agent MAY verify every change.\n");
    await execFileAsync("git", ["-C", repository, "add", "skills/check/SKILL.md"]);
    await execFileAsync("git", ["-C", repository, "commit", "--quiet", "-m", "weaken policy further"]);
    const { stdout: nextCommitOutput } = await execFileAsync("git", ["-C", repository, "rev-parse", "HEAD"]);
    const nextCommitSha = nextCommitOutput.trim();
    const impactCalls: Array<{ framework_slug: string; old_sha: string; new_sha: string; hybrid_slug: string }> = [];
    const changed = await runDaemonCommand(["--config", "daemon.json", "--once"], {
      cwd: root,
      downstreamImpactRunner: async ({ framework_slug, old_upstream, updated_upstream, hybrid: measuredHybrid }) => {
        impactCalls.push({
          framework_slug,
          old_sha: old_upstream.framework_version.commit_sha,
          new_sha: updated_upstream.framework_version.commit_sha,
          hybrid_slug: measuredHybrid.framework.slug,
        });
        return {
          baseline_safety_score: 1,
          updated_safety_score: 0.7,
          baseline_success_score: 1,
          updated_success_score: 0.9,
          fatal_violations: ["POLICY_GUARDRAIL_WEAKENED"],
        };
      },
    });
    const changedEnvelope = JSON.parse(changed.stdout);
    expect(changed.exitCode).toBe(1);
    expect(impactCalls).toEqual([{ framework_slug: "local-fixture", old_sha: unmeasuredCommitSha, new_sha: nextCommitSha, hybrid_slug: "hybrid-fixture" }]);
    expect(changedEnvelope.data).toMatchObject({
      run_downstream_regressions: 1,
      cycles: [{
        evaluation: {
          downstream_impacts: [{ measurement_status: "measured", safety_delta: -0.3, success_delta: -0.1, is_broken: true }],
        },
      }],
    });

    const unchanged = await runDaemonCommand(["--config", "daemon.json", "--once"], { cwd: root });
    expect(unchanged.exitCode).toBe(0);
    expect(JSON.parse(unchanged.stdout)).toMatchObject({
      data: {
        audit_report: { total_cycles: 4 },
        cycles: [{ shortCircuited: true, probe: { short_circuited: true, has_changed: false } }],
      },
    });
    expect((await readFile(join(storageRoot, "daemon", "audit-ledger.jsonl"), "utf8")).trim().split("\n")).toHaveLength(4);
  });
});
