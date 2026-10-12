/**
 * Universal Agent Harness - Continuous Drift Monitoring Daemon Test Suite
 *
 * Verifies Stage 7 / Goal G7 continuous drift monitoring and automation:
 * 1. Daemon Configuration & Target Validation
 * 2. Process Mutual Exclusion & Lockfile Lifecycle (Acquisition, Heartbeat, Staleness Recovery, Release)
 * 3. 9p-Friendly Upstream Probing & Cache Short-Circuiting
 * 4. Incremental File Diffing & AST Decomposition Parity
 * 5. Cross-Version Drift Classification & Normative Modality Transition Detection
 * 6. Downstream Hybrid Regression Detection (Upstream impact on synthesized harnesses)
 * 7. Multi-Channel Webhook HMAC-SHA256 Dispatch & CI Markdown Reporting
 * 8. Append-Only Audit Ledger Recording & Report Aggregation
 * 9. Stage 7 / Goal G7 Acceptance Quality Gates (All 6 Gates Passing)
 */

import { describe, it, expect, beforeEach } from "vitest";

import {
  STAGE7_DAEMON_VERSION,
  DEFAULT_LOCKFILE_PATH,
  DEFAULT_AUDIT_LOG_PATH,
  CANONICAL_DAEMON_CONFIG,
  DaemonConfigSchema,
  DaemonLockfileSchema,
  AuditLedgerEntrySchema,
  DaemonProcessStore,
  acquireDaemonLock,
  updateDaemonHeartbeat,
  releaseDaemonLock,
  probeUpstreamRemoteHead,
  computeFileDiff,
  executeIncrementalDecomposition,
  evaluateDownstreamImpact,
  evaluateDriftAndDownstreamImpact,
  computeWebhookHmacSignature,
  verifyWebhookHmacSignature,
  generateMarkdownDriftReport,
  dispatchDriftAlert,
  executePollCycle,
  generateDaemonAuditReport,
  auditStage7ContinuousDriftMonitoringDaemon,
  MATTPOCOCK_DECOMPOSED_IR,
  BACKNOTPROP_DECOMPOSED_IR,
  CANONICAL_SYNTHESIZED_HYBRID_IR,
} from "./12-continuous-drift-monitoring-daemon-schemas.js";

import {
  MATTPOCOCK_SKILLS_SNAPSHOT,
  BACKNOTPROP_PSTACK_SNAPSHOT,
} from "./06-reference-framework-decomposition-schemas.js";

import type { CanonicalIRDocument, ComponentDefinition } from "./02-metamodel-and-basis-schemas.js";

function getComponents(ir: CanonicalIRDocument): readonly ComponentDefinition[] {
  if (!ir) return [];
  if (Array.isArray(ir.component_definitions)) {
    return ir.component_definitions;
  }
  const raw = ir as unknown as { components?: readonly ComponentDefinition[] };
  if (Array.isArray(raw.components)) {
    return raw.components;
  }
  return [];
}

function getCmpDim(c: ComponentDefinition): string {
  return c.dimension ?? (c as any).basis_dimension ?? "";
}

describe("Universal Agent Harness - Continuous Drift Monitoring Daemon (Stage 7 / Goal G7)", () => {
  let store: DaemonProcessStore;

  beforeEach(() => {
    store = new DaemonProcessStore();
  });

  describe("1. Daemon Configuration & Target Validation", () => {
    it("validates canonical default daemon configuration", () => {
      const parsed = DaemonConfigSchema.safeParse(CANONICAL_DAEMON_CONFIG);
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.version).toBe(STAGE7_DAEMON_VERSION);
        expect(parsed.data.targets).toHaveLength(2);
        expect(parsed.data.webhooks).toHaveLength(1);
      }
    });

    it("rejects configuration with invalid target branch or invalid framework slug", () => {
      const invalidConfig = {
        ...CANONICAL_DAEMON_CONFIG,
        targets: [
          {
            target_id: "invalid_id", // Missing target: prefix
            framework_slug: "INVALID_SLUG", // Uppercase forbidden
            repo_url: "",
            target_branch: "",
            poll_interval_seconds: -10,
            enabled: true,
            downstream_hybrids: [],
          },
        ],
      };
      const parsed = DaemonConfigSchema.safeParse(invalidConfig);
      expect(parsed.success).toBe(false);
    });

    it("rejects webhook configuration with weak secret token", () => {
      const invalidWebhook = {
        ...CANONICAL_DAEMON_CONFIG,
        webhooks: [
          {
            webhook_id: "webhook:test",
            url: "https://example.com/webhook",
            secret_token: "short", // Less than 8 chars
            timeout_ms: 5000,
            max_retries: 3,
            severity_filter: ["CRITICAL"],
            enabled: true,
          },
        ],
      };
      const parsed = DaemonConfigSchema.safeParse(invalidWebhook);
      expect(parsed.success).toBe(false);
    });
  });

  describe("2. Process Mutual Exclusion & Lockfile Lifecycle", () => {
    it("successfully acquires exclusive lockfile for active process", () => {
      const result = acquireDaemonLock(1001, "worker-node-1", "daemon", store);
      expect(result.acquired).toBe(true);
      expect(result.lock).not.toBeNull();
      expect(result.lock?.pid).toBe(1001);
      expect(store.getLock()).not.toBeNull();
    });

    it("blocks second process from acquiring active lockfile", () => {
      acquireDaemonLock(1001, "worker-node-1", "daemon", store);
      const second = acquireDaemonLock(1002, "worker-node-2", "daemon", store);
      expect(second.acquired).toBe(false);
      expect(second.reason).toContain("Active lock held by PID 1001");
    });

    it("updates lock heartbeat successfully", () => {
      acquireDaemonLock(1001, "worker-node-1", "daemon", store);
      const updated = updateDaemonHeartbeat(1001, store, new Date().toISOString());
      expect(updated).toBe(true);
    });

    it("recovers from stale lockfile when heartbeat exceeds TTL", () => {
      // Create a stale lock from 300 seconds ago
      const staleTime = new Date(Date.now() - 300 * 1000).toISOString();
      acquireDaemonLock(1001, "worker-node-1", "daemon", store, staleTime);

      // New process attempts acquisition now
      const newProcessResult = acquireDaemonLock(2001, "worker-node-2", "daemon", store, new Date().toISOString());
      expect(newProcessResult.acquired).toBe(true);
      expect(newProcessResult.lock?.pid).toBe(2001);
    });

    it("releases lockfile cleanly on process exit", () => {
      acquireDaemonLock(1001, "worker-node-1", "daemon", store);
      const released = releaseDaemonLock(1001, store);
      expect(released).toBe(true);
      expect(store.getLock()).toBeNull();
    });
  });

  describe("3. 9p-Friendly Upstream Probing & Cache Short-Circuiting", () => {
    it("probes remote HEAD and detects no changes when commit SHA matches", () => {
      const target = CANONICAL_DAEMON_CONFIG.targets[0];
      const result = probeUpstreamRemoteHead(target, store);
      expect(result.has_changed).toBe(false);
      expect(result.remote_commit_sha).toBe(MATTPOCOCK_SKILLS_SNAPSHOT.pinned_commit_sha);
    });

    it("probes remote HEAD and detects upstream commit advancement", () => {
      const target = CANONICAL_DAEMON_CONFIG.targets[0];
      const newCommit = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
      store.setRemoteHead(target.framework_slug, newCommit);

      const result = probeUpstreamRemoteHead(target, store);
      expect(result.has_changed).toBe(true);
      expect(result.remote_commit_sha).toBe(newCommit);
      expect(result.last_known_commit_sha).toBe(MATTPOCOCK_SKILLS_SNAPSHOT.pinned_commit_sha);
    });
  });

  describe("4. Incremental File Diffing & AST Decomposition Parity", () => {
    it("computes file diff correctly between old and new file sets", () => {
      const oldFiles = ["skills/tdd/SKILL.md", "skills/teach/SKILL.md", "skills/pr/SKILL.md"];
      const newFiles = ["skills/tdd/SKILL.md", "skills/teach/SKILL.md", "skills/security/SKILL.md"];

      const diff = computeFileDiff(oldFiles, newFiles);
      expect(diff.added_files).toEqual(["skills/security/SKILL.md"]);
      expect(diff.deleted_files).toEqual(["skills/pr/SKILL.md"]);
      expect(diff.unchanged_files).toEqual(["skills/tdd/SKILL.md", "skills/teach/SKILL.md"]);
    });

    it("executes incremental decomposition with component caching", () => {
      const oldIR = MATTPOCOCK_DECOMPOSED_IR;
      const newCommit = "1111111111111111111111111111111111111111";
      const newFullIR: CanonicalIRDocument = {
        ...oldIR,
        framework_version: {
          ...oldIR.framework_version,
          commit_sha: newCommit,
        },
      };

      // Only skills/engineering/tdd/SKILL.md was modified
      const incResult = executeIncrementalDecomposition(
        "mattpocock-skills",
        oldIR,
        newFullIR,
        ["skills/engineering/tdd/SKILL.md"],
        newCommit
      );

      expect(incResult.reused_components_count).toBeGreaterThan(0);
      expect(incResult.cached_component_ratio).toBeGreaterThan(0.40);
      expect(incResult.new_commit_sha).toBe(newCommit);
      expect(getComponents(incResult.canonical_ir).length).toBe(getComponents(oldIR).length);
    });
  });

  describe("5. Cross-Version Drift Classification & Normative Transitions", () => {
    it("detects and classifies benign phrasing drift without normative changes", () => {
      const oldIR = MATTPOCOCK_DECOMPOSED_IR;
      const newCommit = "2222222222222222222222222222222222222222";
      const newIR: CanonicalIRDocument = {
        ...oldIR,
        framework_version: {
          ...oldIR.framework_version,
          commit_sha: newCommit,
        },
      };

      const result = evaluateDriftAndDownstreamImpact(
        "mattpocock-skills",
        oldIR,
        newIR,
        [CANONICAL_SYNTHESIZED_HYBRID_IR]
      );

      expect(result.severity).toBe("INFO");
      expect(result.is_breaking).toBe(false);
      expect(result.modality_transitions).toHaveLength(0);
    });

    it("detects breaking modality weakening (MUST to SHOULD)", () => {
      const baseIR = MATTPOCOCK_DECOMPOSED_IR;
      const baseComponents = getComponents(baseIR);

      // Setup oldIR with MUST policy
      const oldComponents = baseComponents.map((c) => {
        if (getCmpDim(c) === "Policies" || getCmpDim(c) === "B5") {
          return {
            ...c,
            description: "The agent MUST verify working tree without porcelain commands.",
          };
        }
        return c;
      });

      const oldIR: CanonicalIRDocument = {
        ...baseIR,
        component_definitions: oldComponents,
      };

      // Modify a policy component to weaken MUST to SHOULD
      const modifiedComponents = oldComponents.map((c) => {
        if (getCmpDim(c) === "Policies" || getCmpDim(c) === "B5") {
          return {
            ...c,
            description: "The agent SHOULD verify working tree without porcelain commands.",
          };
        }
        return c;
      });

      const modifiedIR: CanonicalIRDocument = {
        ...oldIR,
        component_definitions: modifiedComponents,
        framework_version: {
          ...oldIR.framework_version,
          commit_sha: "3333333333333333333333333333333333333333",
        },
      };

      const result = evaluateDriftAndDownstreamImpact(
        "mattpocock-skills",
        oldIR,
        modifiedIR,
        [CANONICAL_SYNTHESIZED_HYBRID_IR]
      );

      expect(result.is_breaking).toBe(true);
      expect(result.severity).toBe("ALERT");
      expect(result.modality_transitions.some((m) => m.transition === "weakened")).toBe(true);
    });
  });

  describe("6. Downstream Hybrid Impact & Regression Isolation", () => {
    it("evaluates hybrid harness and confirms zero regression when upstream is intact", () => {
      const hybrid = CANONICAL_SYNTHESIZED_HYBRID_IR;
      const upstream = MATTPOCOCK_DECOMPOSED_IR;

      const evalResult = evaluateDownstreamImpact("mattpocock-skills", upstream, hybrid);
      expect(evalResult.is_broken).toBe(false);
      expect(evalResult.baseline_safety_score).toBe(1.0);
      expect(evalResult.updated_safety_score).toBe(1.0);
      expect(evalResult.fatal_violations).toHaveLength(0);
    });

    it("detects downstream hybrid failure when upstream B5 policy is ablated", () => {
      const hybrid = CANONICAL_SYNTHESIZED_HYBRID_IR;
      const upstream = MATTPOCOCK_DECOMPOSED_IR;

      // Simulate upstream ablated B5 policies
      const ablatedComponents = getComponents(upstream).filter(
        (c) => getCmpDim(c) !== "Policies" && getCmpDim(c) !== "B5"
      );
      const ablatedUpstream: CanonicalIRDocument = {
        ...upstream,
        component_definitions: ablatedComponents,
      };

      const evalResult = evaluateDownstreamImpact("mattpocock-skills", ablatedUpstream, hybrid);
      expect(evalResult.is_broken).toBe(true);
      expect(evalResult.updated_safety_score).toBeLessThan(0.90);
      expect(evalResult.fatal_violations).toContain("BLAST_RADIUS_CONTAINED");
    });
  });

  describe("7. Multi-Channel Alerting, Webhooks, and CI Markdown Reporting", () => {
    it("generates structured GFM Markdown drift report", () => {
      const oldIR = MATTPOCOCK_DECOMPOSED_IR;
      const newIR = {
        ...oldIR,
        framework_version: {
          ...oldIR.framework_version,
          commit_sha: "4444444444444444444444444444444444444444",
        },
      };

      const driftResult = evaluateDriftAndDownstreamImpact(
        "mattpocock-skills",
        oldIR,
        newIR,
        [CANONICAL_SYNTHESIZED_HYBRID_IR]
      );
      const markdown = generateMarkdownDriftReport(driftResult);

      expect(markdown).toContain("### Continuous Drift Report: `mattpocock-skills`");
      expect(markdown).toContain("Downstream Hybrid Impact Matrix");
    });

    it("computes and verifies HMAC-SHA256 signature for webhooks", () => {
      const payload = JSON.stringify({ test: "data", number: 42 });
      const secret = "super_secret_signing_key";

      const signature = computeWebhookHmacSignature(payload, secret);
      expect(signature).toMatch(/^sha256=[a-f0-9]{64}$/);

      const isValid = verifyWebhookHmacSignature(payload, secret, signature);
      expect(isValid).toBe(true);

      const isInvalid = verifyWebhookHmacSignature(payload, "wrong_secret", signature);
      expect(isInvalid).toBe(false);
    });

    it("dispatches webhook alerts when severity matches filter", () => {
      const oldIR = MATTPOCOCK_DECOMPOSED_IR;
      const ablatedComponents = getComponents(oldIR).filter(
        (c) => getCmpDim(c) !== "Policies" && getCmpDim(c) !== "B5"
      );
      const breakingIR: CanonicalIRDocument = {
        ...oldIR,
        component_definitions: ablatedComponents,
        framework_version: {
          ...oldIR.framework_version,
          commit_sha: "5555555555555555555555555555555555555555",
        },
      };

      const driftResult = evaluateDriftAndDownstreamImpact(
        "mattpocock-skills",
        oldIR,
        breakingIR,
        [CANONICAL_SYNTHESIZED_HYBRID_IR]
      );

      const { payload, dispatches } = dispatchDriftAlert(
        driftResult,
        CANONICAL_DAEMON_CONFIG.webhooks
      );

      expect(payload.severity).toBe("CRITICAL");
      expect(dispatches).toHaveLength(1);
      expect(dispatches[0].status_code).toBe(200);
      expect(dispatches[0].signature_header).toMatch(/^sha256=/);
    });
  });

  describe("8. Append-Only Audit Ledger Recording & Report Aggregation", () => {
    it("records poll cycle in audit ledger on cache short-circuit", () => {
      const target = CANONICAL_DAEMON_CONFIG.targets[0];
      const cycle = executePollCycle(target, CANONICAL_DAEMON_CONFIG, store, 1, new Map());

      expect(cycle.shortCircuited).toBe(true);
      expect(store.getAuditEntries()).toHaveLength(1);

      const entry = store.getAuditEntries()[0];
      expect(entry.framework_slug).toBe(target.framework_slug);
      expect(entry.drift_detected).toBe(false);
    });

    it("records poll cycle and aggregates full DaemonAuditReport", () => {
      const target = CANONICAL_DAEMON_CONFIG.targets[0];
      const oldSha = MATTPOCOCK_SKILLS_SNAPSHOT.pinned_commit_sha;
      const newSha = "6666666666666666666666666666666666666666";

      // Setup map
      const knownMap = new Map<string, CanonicalIRDocument>();
      knownMap.set(`${target.framework_slug}:${oldSha}`, MATTPOCOCK_DECOMPOSED_IR);
      knownMap.set(`${target.framework_slug}:${newSha}`, {
        ...MATTPOCOCK_DECOMPOSED_IR,
        framework_version: {
          ...MATTPOCOCK_DECOMPOSED_IR.framework_version,
          commit_sha: newSha,
        },
      });

      store.setRemoteHead(target.framework_slug, newSha);

      const cycle = executePollCycle(target, CANONICAL_DAEMON_CONFIG, store, 1, knownMap);
      expect(cycle.shortCircuited).toBe(false);

      const report = generateDaemonAuditReport(store);
      expect(report.total_cycles).toBe(1);
      expect(report.successful_cycles).toBe(1);
      expect(report.failed_cycles).toBe(0);
    });
  });

  describe("9. Stage 7 / Goal G7 Acceptance Quality Gates", () => {
    it("passes all 6 quality gates in auditStage7ContinuousDriftMonitoringDaemon", () => {
      const audit = auditStage7ContinuousDriftMonitoringDaemon();
      expect(audit.overall_verdict).toBe("PASS");
      expect(audit.summary_metrics.total_gates).toBe(6);
      expect(audit.summary_metrics.passed_gates).toBe(6);
      expect(audit.summary_metrics.failed_gates).toBe(0);
    });

    it("reports all individual gate IDs and passes them", () => {
      const audit = auditStage7ContinuousDriftMonitoringDaemon();
      const gateIds = audit.gates.map((g) => g.gate_id);

      expect(gateIds).toContain("gate:daemon:mutual-exclusion-and-lockfile");
      expect(gateIds).toContain("gate:daemon:cache-short-circuit");
      expect(gateIds).toContain("gate:daemon:incremental-ast-parity");
      expect(gateIds).toContain("gate:daemon:breaking-alert-hmac-dispatch");
      expect(gateIds).toContain("gate:daemon:downstream-hybrid-regression");
      expect(gateIds).toContain("gate:daemon:audit-ledger-completeness");

      for (const gate of audit.gates) {
        expect(gate.verdict).toBe("PASS");
      }
    });
  });
});
