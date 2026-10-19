import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ASSIMILATION_STATES,
  AssimilationSessionManifestSchema,
  AssimilationStagingManager,
  AssimilationStateSchema,
  ALLOWED_STATE_TRANSITIONS,
  ActiveSessionConflictError,
  InvalidStateTransitionError,
  ProvenanceIndexSchema,
  createDefaultProvenanceIndex,
  runTalosVerificationBarrier,
  TalosGateResultSchema,
  TalosVerificationAttestationSchema,
  createDefaultMasterThreadManifest,
  createDefaultCommandProjectionTable,
  type AssimilationSourceTarget,
  type GitPlumbingCommitResult,
  type ProvenanceIndex,
} from "../../src/evolution-lab/index.js";

const TEST_OLD_COMMIT = "1111111111111111111111111111111111111111";
const TEST_NEW_COMMIT = "2222222222222222222222222222222222222222";

describe("Continuous Assimilation State Lifecycle & Staging Isolation", () => {
  let tempDir: string;
  let baseDir: string;
  let mockGitCommits: Array<{ paths: string[]; message: string }>;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "ariadne-lifecycle-"));
    baseDir = join(tempDir, ".harness-lab");
    mockGitCommits = [];
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  const createMockGitRunner = () => {
    return async (paths: string[], message: string): Promise<GitPlumbingCommitResult> => {
      mockGitCommits.push({ paths, message });
      return {
        treeSha: "4444444444444444444444444444444444444444",
        commitSha: "5555555555555555555555555555555555555555",
      };
    };
  };

  const sampleSourceTarget: AssimilationSourceTarget = {
    repo_url: "https://github.com/mattpocock/skills.git",
    target_branch: "main",
    old_commit_sha: TEST_OLD_COMMIT,
    new_commit_sha: TEST_NEW_COMMIT,
  };

  describe("Lifecycle Schemas & 9-State FSM Transitions", () => {
    it("validates all 9 states in AssimilationStateSchema", () => {
      expect(ASSIMILATION_STATES).toEqual([
        "IDLE",
        "DETECTED",
        "DIGESTING",
        "DIFFING",
        "AWAITING_ADJUDICATION",
        "RE_WEAVING",
        "VERIFYING",
        "COMMITTED",
        "ROLLED_BACK",
      ]);

      for (const state of ASSIMILATION_STATES) {
        expect(AssimilationStateSchema.parse(state)).toBe(state);
      }
      expect(() => AssimilationStateSchema.parse("UNKNOWN_STATE")).toThrow();
    });

    it("enforces allowed state transitions and rejects illegal transitions", async () => {
      const manager = new AssimilationStagingManager({
        baseDir,
        cwd: tempDir,
      });

      let manifest = await manager.initSession("mattpocock-skills", sampleSourceTarget);
      expect(manifest.state).toBe("DETECTED");

      // Valid forward progression: DETECTED -> DIGESTING
      manifest = await manager.transition(manifest, "DIGESTING");
      expect(manifest.state).toBe("DIGESTING");

      // DIGESTING -> DIFFING
      manifest = await manager.transition(manifest, "DIFFING");
      expect(manifest.state).toBe("DIFFING");

      // Illegal transition: DIFFING -> COMMITTED (must go through RE_WEAVING -> VERIFYING)
      await expect(manager.transition(manifest, "COMMITTED")).rejects.toThrow(
        InvalidStateTransitionError,
      );

      // Fast-path: DIFFING -> RE_WEAVING
      manifest = await manager.transition(manifest, "RE_WEAVING");
      expect(manifest.state).toBe("RE_WEAVING");

      // RE_WEAVING -> VERIFYING
      manifest = await manager.transition(manifest, "VERIFYING");
      expect(manifest.state).toBe("VERIFYING");

      // VERIFYING -> COMMITTED
      manifest = await manager.transition(manifest, "COMMITTED");
      expect(manifest.state).toBe("COMMITTED");

      // Check persistence in session.json
      const sessionPath = join(manifest.staged_paths.staging_root, "session.json");
      if (existsSync(sessionPath)) {
        const raw = await readFile(sessionPath, "utf8");
        const onDisk = AssimilationSessionManifestSchema.parse(JSON.parse(raw));
        expect(onDisk.state).toBe("COMMITTED");
      }
    });

    it("allows slow-path transition through AWAITING_ADJUDICATION and failure rollback", async () => {
      const manager = new AssimilationStagingManager({
        baseDir,
        cwd: tempDir,
      });

      let manifest = await manager.initSession("obra-superpowers", sampleSourceTarget);
      manifest = await manager.transition(manifest, "DIGESTING");
      manifest = await manager.transition(manifest, "DIFFING");

      // Slow-path: DIFFING -> AWAITING_ADJUDICATION
      manifest = await manager.transition(manifest, "AWAITING_ADJUDICATION");
      expect(manifest.state).toBe("AWAITING_ADJUDICATION");

      // Resume: AWAITING_ADJUDICATION -> RE_WEAVING
      manifest = await manager.transition(manifest, "RE_WEAVING");
      expect(manifest.state).toBe("RE_WEAVING");

      // Error transition to ROLLED_BACK
      manifest = await manager.transition(manifest, "ROLLED_BACK", "Operator aborted");
      expect(manifest.state).toBe("ROLLED_BACK");
      expect(manifest.error_details).toBe("Operator aborted");
    });
  });

  describe("Session Concurrency, Heartbeat, and Stale Lock Recovery", () => {
    it("provisions staging directory with isolated paths and lock info", async () => {
      const manager = new AssimilationStagingManager({
        baseDir,
        cwd: tempDir,
      });

      const manifest = await manager.initSession("mattpocock-skills", sampleSourceTarget);

      expect(existsSync(manifest.staged_paths.staging_root)).toBe(true);
      expect(existsSync(manifest.staged_paths.skills_dir)).toBe(true);
      expect(manifest.lock_info.pid).toBe(process.pid);
      expect(manifest.lock_info.ttl_seconds).toBe(300);

      const sessionFile = join(manifest.staged_paths.staging_root, "session.json");
      expect(existsSync(sessionFile)).toBe(true);
      const raw = await readFile(sessionFile, "utf8");
      expect(JSON.parse(raw).session_id).toBe(manifest.session_id);
    });

    it("blocks competing active session while one is in progress", async () => {
      const manager = new AssimilationStagingManager({
        baseDir,
        cwd: tempDir,
      });

      await manager.initSession("mattpocock-skills", sampleSourceTarget);

      // Attempting to init another session while first is active throws conflict
      await expect(
        manager.initSession("mattpocock-skills", sampleSourceTarget),
      ).rejects.toThrow(ActiveSessionConflictError);
    });

    it("heartbeat updates last_heartbeat timestamp on disk", async () => {
      let currentTime = new Date("2026-10-19T10:00:00.000Z");
      const manager = new AssimilationStagingManager({
        baseDir,
        cwd: tempDir,
        now: () => currentTime,
      });

      let manifest = await manager.initSession("mattpocock-skills", sampleSourceTarget);
      expect(manifest.lock_info.last_heartbeat).toBe("2026-10-19T10:00:00.000Z");

      currentTime = new Date("2026-10-19T10:02:30.000Z");
      manifest = await manager.heartbeat(manifest);
      expect(manifest.lock_info.last_heartbeat).toBe("2026-10-19T10:02:30.000Z");

      const sessionFile = join(manifest.staged_paths.staging_root, "session.json");
      const onDisk = JSON.parse(await readFile(sessionFile, "utf8"));
      expect(onDisk.lock_info.last_heartbeat).toBe("2026-10-19T10:02:30.000Z");
    });

    it("automatically recovers stale lock when heartbeat exceeds TTL", async () => {
      const startTime = new Date("2026-10-19T10:00:00.000Z");
      const manager1 = new AssimilationStagingManager({
        baseDir,
        cwd: tempDir,
        ttlSeconds: 60,
        now: () => startTime,
      });

      const manifest1 = await manager1.initSession("mattpocock-skills", sampleSourceTarget);
      const staleSessionDir = manifest1.staged_paths.staging_root;
      expect(existsSync(staleSessionDir)).toBe(true);

      // Advance time beyond TTL (120 seconds later)
      const laterTime = new Date("2026-10-19T10:02:00.000Z");
      const manager2 = new AssimilationStagingManager({
        baseDir,
        cwd: tempDir,
        ttlSeconds: 60,
        now: () => laterTime,
      });

      // Recover stale locks
      const evicted = await manager2.recoverStaleLocks();
      expect(evicted).toContain(manifest1.session_id);
      expect(existsSync(staleSessionDir)).toBe(false);

      // Now initializing a new session succeeds cleanly
      const manifest2 = await manager2.initSession("mattpocock-skills", sampleSourceTarget);
      expect(manifest2.session_id).not.toBe(manifest1.session_id);
      expect(existsSync(manifest2.staged_paths.staging_root)).toBe(true);
    });
  });

  describe("Talos 4-Gate Invariant Barrier", () => {
    async function populateStagingFixtures(stagingPaths: {
      staging_root: string;
      skills_dir: string;
      thread_manifest: string;
      projections_file: string;
      provenance_file: string;
    }): Promise<void> {
      // 1. Skill with valid frontmatter, scripts, and B7 test suite
      const tddDir = join(stagingPaths.skills_dir, "tdd");
      await mkdir(join(tddDir, "scripts"), { recursive: true });
      await mkdir(join(tddDir, "tests"), { recursive: true });

      await writeFile(
        join(tddDir, "scripts", "run.sh"),
        "#!/usr/bin/env bash\necho 'running tdd'",
      );

      const skillContent = `---
name: tdd
description: Canonical test-driven development red-green-refactor cycle
version: "1.0.0"
compatibility: ["claude-code", "gemini-cli"]
canonical_basis_dimensions: ["Verification", "Workflows"]
dependencies: []
context_in:
  - type: TASK_PROMPT
    required: true
context_out:
  - type: DIFF_RANGE
    required: true
scripts:
  - name: run
    operation_id: op:run
    path: scripts/run.sh
    executable: true
provenance:
  canonical_ast_hash: "sha256:4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a"
  primary_source:
    framework_id: "fmk:mattpocock-skills"
    commit_sha: "49dd158d1076134a641b33efb035946536778336"
    source_path: "skills/tdd/SKILL.md"
---

# Test-Driven Development
Canonical RGR workflow.
`;
      await writeFile(join(tddDir, "SKILL.md"), skillContent);
      await writeFile(
        join(tddDir, "tests", "verify.test.ts"),
        `import { describe, it, expect } from "vitest";\ndescribe("tdd", () => { it("passes", () => { expect(true).toBe(true); }); });`,
      );

      // 2. Thread Manifest
      const defaultThread = createDefaultMasterThreadManifest();
      await writeFile(stagingPaths.thread_manifest, JSON.stringify(defaultThread, null, 2));

      // 3. Projections Table
      const defaultProjections = createDefaultCommandProjectionTable();
      await writeFile(
        stagingPaths.projections_file,
        JSON.stringify(defaultProjections, null, 2),
      );

      // 4. Provenance Index
      const provIndex: ProvenanceIndex = {
        schema_version: "1.0.0",
        updated_at: new Date().toISOString(),
        framework_revisions: {
          "fmk:mattpocock-skills": {
            repo_url: "https://github.com/mattpocock/skills.git",
            last_assimilated_commit: "49dd158d1076134a641b33efb035946536778336",
            assimilated_at: new Date().toISOString(),
            total_components_extracted: 1,
          },
        },
        components: {
          "atom:tdd": {
            component_id: "atom:tdd",
            dimension: "B7",
            canonical_ast_hash:
              "sha256:4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a",
            primary_source: {
              framework_id: "fmk:mattpocock-skills",
              framework_slug: "mattpocock-skills",
              commit_sha: "49dd158d1076134a641b33efb035946536778336",
              source_path: "skills/tdd/SKILL.md",
              line_range: [1, 50],
            },
            lineage_sources: [],
          },
        },
      };
      await writeFile(stagingPaths.provenance_file, JSON.stringify(provIndex, null, 2));
    }

    it("passes all 4 gates on a fully compliant staging environment and signs attestation", async () => {
      const manager = new AssimilationStagingManager({
        baseDir,
        cwd: tempDir,
      });

      const manifest = await manager.initSession("mattpocock-skills", sampleSourceTarget);
      await populateStagingFixtures(manifest.staged_paths);

      const attestation = await runTalosVerificationBarrier(manifest.staged_paths, {
        sessionId: manifest.session_id,
        testRunner: async () => ({ passed: true }),
        archOracleRunner: async () => ({ passed: true }),
      });

      expect(attestation.all_gates_passed).toBe(true);
      expect(attestation.gates).toHaveLength(4);
      expect(attestation.gates.every((g) => g.passed)).toBe(true);
      expect(attestation.tested_skills).toEqual(["tdd"]);
      expect(attestation.thread_evidentiary_rung).toBeGreaterThanOrEqual(4);

      // Verify signed attestation was written to staging root
      const attestationPath = join(
        manifest.staged_paths.staging_root,
        "verification-attestation.json",
      );
      expect(existsSync(attestationPath)).toBe(true);
      const onDisk = TalosVerificationAttestationSchema.parse(
        JSON.parse(await readFile(attestationPath, "utf8")),
      );
      expect(onDisk.all_gates_passed).toBe(true);
    });

    it("Gate 1 fails when SKILL.md frontmatter is invalid or corrupt", async () => {
      const manager = new AssimilationStagingManager({
        baseDir,
        cwd: tempDir,
      });
      const manifest = await manager.initSession("mattpocock-skills", sampleSourceTarget);
      await populateStagingFixtures(manifest.staged_paths);

      // Corrupt SKILL.md frontmatter
      const tddSkillPath = join(manifest.staged_paths.skills_dir, "tdd", "SKILL.md");
      await writeFile(tddSkillPath, "not frontmatter at all\n# Raw text without header");

      const attestation = await runTalosVerificationBarrier(manifest.staged_paths, {
        sessionId: manifest.session_id,
        testRunner: async () => ({ passed: true }),
        archOracleRunner: async () => ({ passed: true }),
      });

      expect(attestation.all_gates_passed).toBe(false);
      const gate1 = attestation.gates.find((g) => g.gate_name === "SCHEMA_AND_AST_GATE")!;
      expect(gate1.passed).toBe(false);
      expect(gate1.violations.some((v) => v.includes("frontmatter"))).toBe(true);
    });

    it("Gate 2 fails when Kahn DAG cycle is introduced in micro-skill dependencies", async () => {
      const manager = new AssimilationStagingManager({
        baseDir,
        cwd: tempDir,
      });
      const manifest = await manager.initSession("mattpocock-skills", sampleSourceTarget);
      await populateStagingFixtures(manifest.staged_paths);

      // Introduce circular dependency: skill-a <-> skill-b
      const skillADir = join(manifest.staged_paths.skills_dir, "skill-a");
      const skillBDir = join(manifest.staged_paths.skills_dir, "skill-b");
      await mkdir(join(skillADir, "tests"), { recursive: true });
      await mkdir(join(skillBDir, "tests"), { recursive: true });
      await writeFile(
        join(skillADir, "tests", "verify.test.ts"),
        `describe("a", () => { it("ok", () => {}); });`,
      );
      await writeFile(
        join(skillBDir, "tests", "verify.test.ts"),
        `describe("b", () => { it("ok", () => {}); });`,
      );

      const skillAFrontmatter = `---
name: skill-a
version: "1.0.0"
compatibility: ["claude-code"]
dependencies:
  - id: skill-b
    kind: subskill
---
# Skill A
`;
      const skillBFrontmatter = `---
name: skill-b
version: "1.0.0"
compatibility: ["claude-code"]
dependencies:
  - id: skill-a
    kind: subskill
---
# Skill B
`;
      await writeFile(join(skillADir, "SKILL.md"), skillAFrontmatter);
      await writeFile(join(skillBDir, "SKILL.md"), skillBFrontmatter);

      const attestation = await runTalosVerificationBarrier(manifest.staged_paths, {
        sessionId: manifest.session_id,
        testRunner: async () => ({ passed: true }),
        archOracleRunner: async () => ({ passed: true }),
      });

      expect(attestation.all_gates_passed).toBe(false);
      const gate2 = attestation.gates.find(
        (g) => g.gate_name === "KAHN_DAG_CHAINABILITY_GATE",
      )!;
      expect(gate2.passed).toBe(false);
      expect(gate2.violations.some((v) => v.includes("cycle"))).toBe(true);
    });

    it("Gate 3 fails when autonomous B7 test suite fails", async () => {
      const manager = new AssimilationStagingManager({
        baseDir,
        cwd: tempDir,
      });
      const manifest = await manager.initSession("mattpocock-skills", sampleSourceTarget);
      await populateStagingFixtures(manifest.staged_paths);

      const attestation = await runTalosVerificationBarrier(manifest.staged_paths, {
        sessionId: manifest.session_id,
        testRunner: async (_slug) => ({
          passed: false,
          failures: ["AssertionError: expected false to be true in tests/verify.test.ts"],
        }),
        archOracleRunner: async () => ({ passed: true }),
      });

      expect(attestation.all_gates_passed).toBe(false);
      const gate3 = attestation.gates.find((g) => g.gate_name === "B7_AUTONOMOUS_TESTS_GATE")!;
      expect(gate3.passed).toBe(false);
      expect(gate3.violations.some((v) => v.includes("AssertionError"))).toBe(true);
    });

    it("Gate 4 fails when Architecture Oracle detects violations or Moirai hysteresis rejects candidate", async () => {
      const manager = new AssimilationStagingManager({
        baseDir,
        cwd: tempDir,
      });
      const manifest = await manager.initSession("mattpocock-skills", sampleSourceTarget);
      await populateStagingFixtures(manifest.staged_paths);

      // Simulating Architecture Oracle failure
      const attestation = await runTalosVerificationBarrier(manifest.staged_paths, {
        sessionId: manifest.session_id,
        testRunner: async () => ({ passed: true }),
        archOracleRunner: async () => ({
          passed: false,
          violations: ["ADR-0017 violation: unauthorized import of src/graph/storage.ts"],
        }),
      });

      expect(attestation.all_gates_passed).toBe(false);
      const gate4 = attestation.gates.find(
        (g) => g.gate_name === "ARCHITECTURE_ORACLE_AND_BENCHMARK_GATE",
      )!;
      expect(gate4.passed).toBe(false);
      expect(gate4.violations.some((v) => v.includes("ADR-0017"))).toBe(true);
    });
  });

  describe("Rollback & Atomic Promotion", () => {
    it("rollback unlinks staging directory and leaves canonical directories completely untouched", async () => {
      const manager = new AssimilationStagingManager({
        baseDir,
        cwd: tempDir,
      });

      const manifest = await manager.initSession("mattpocock-skills", sampleSourceTarget);
      const stagingRoot = manifest.staged_paths.staging_root;
      expect(existsSync(stagingRoot)).toBe(true);

      const canonicalSubstrate = join(baseDir, "substrate");
      expect(existsSync(canonicalSubstrate)).toBe(false);

      const rollbackResult = await manager.rollback(
        manifest,
        "Talos Gate 3 Verification Failure: 2 tests failed",
      );

      expect(rollbackResult.success).toBe(true);
      expect(rollbackResult.state).toBe("ROLLED_BACK");
      expect(rollbackResult.reason).toContain("Gate 3 Verification Failure");

      // Zero mutation: staging directory unlinked, canonical substrate untouched
      expect(existsSync(stagingRoot)).toBe(false);
      expect(existsSync(canonicalSubstrate)).toBe(false);

      // Audit ledger records critical failure
      const auditLogPath = join(baseDir, "daemon", "audit-ledger.jsonl");
      expect(existsSync(auditLogPath)).toBe(true);
      const ledgerContent = await readFile(auditLogPath, "utf8");
      expect(ledgerContent).toContain("ROLLBACK_TRIGGERED");
      expect(ledgerContent).toContain("CRITICAL");
    });

    it("promotes staged artifacts atomically into canonical substrate with git plumbing commit", async () => {
      const manager = new AssimilationStagingManager({
        baseDir,
        cwd: tempDir,
        gitPlumbingRunner: createMockGitRunner(),
      });

      let manifest = await manager.initSession("mattpocock-skills", sampleSourceTarget);

      // Populate staged fixtures
      const tddDir = join(manifest.staged_paths.skills_dir, "tdd");
      await mkdir(join(tddDir, "tests"), { recursive: true });
      await writeFile(
        join(tddDir, "SKILL.md"),
        `---\nname: tdd\nversion: "1.0.0"\ncompatibility: ["claude-code"]\n---\n# TDD\n`,
      );
      await writeFile(
        join(manifest.staged_paths.thread_manifest),
        JSON.stringify(createDefaultMasterThreadManifest(), null, 2),
      );
      await writeFile(
        join(manifest.staged_paths.projections_file),
        JSON.stringify(createDefaultCommandProjectionTable(), null, 2),
      );
      await writeFile(
        join(manifest.staged_paths.provenance_file),
        JSON.stringify(createDefaultProvenanceIndex(), null, 2),
      );

      // Advance through states to VERIFYING
      manifest = await manager.transition(manifest, "DIGESTING");
      manifest = await manager.transition(manifest, "DIFFING");
      manifest = await manager.transition(manifest, "RE_WEAVING");
      manifest = await manager.transition(manifest, "VERIFYING");

      // Promote
      const promoteResult = await manager.promote(manifest);

      expect(promoteResult.success).toBe(true);
      expect(promoteResult.state).toBe("COMMITTED");
      expect(promoteResult.commit_sha).toBe("5555555555555555555555555555555555555555");

      // Verify canonical substrate was populated
      const canonicalSubstrate = join(baseDir, "substrate");
      expect(existsSync(join(canonicalSubstrate, "skills", "tdd", "SKILL.md"))).toBe(true);
      expect(existsSync(join(canonicalSubstrate, "thread", "master-thread.json"))).toBe(true);
      expect(existsSync(join(canonicalSubstrate, "projections", "commands.json"))).toBe(true);
      expect(existsSync(join(canonicalSubstrate, "provenance.json"))).toBe(true);

      // Verify staging directory unlinked
      expect(existsSync(manifest.staged_paths.staging_root)).toBe(false);

      // Verify git plumbing commit was called with correct message
      expect(mockGitCommits).toHaveLength(1);
      expect(mockGitCommits[0].message).toContain("chore(substrate): assimilate mattpocock-skills");

      // Verify audit ledger
      const auditLogPath = join(baseDir, "daemon", "audit-ledger.jsonl");
      const ledgerContent = await readFile(auditLogPath, "utf8");
      expect(ledgerContent).toContain("PROMOTION_SUCCESS");
      expect(ledgerContent).toContain("COMMITTED");
    });
  });

  describe("Provenance Merkle Index & Dual-Linking", () => {
    it("validates ProvenanceIndexSchema and dual-linking between SKILL.md and provenance.json", () => {
      const astHash = "sha256:4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a";
      const primarySource = {
        framework_id: "fmk:mattpocock-skills",
        framework_slug: "mattpocock-skills",
        commit_sha: "49dd158d1076134a641b33efb035946536778336",
        source_path: "skills/tdd/SKILL.md",
        line_range: [1, 50] as [number, number],
      };

      const provIndex: ProvenanceIndex = {
        schema_version: "1.0.0",
        updated_at: new Date().toISOString(),
        framework_revisions: {
          "fmk:mattpocock-skills": {
            repo_url: "https://github.com/mattpocock/skills.git",
            last_assimilated_commit: "49dd158d1076134a641b33efb035946536778336",
            assimilated_at: new Date().toISOString(),
            total_components_extracted: 1,
          },
        },
        components: {
          "atom:tdd": {
            component_id: "atom:tdd",
            dimension: "B7",
            canonical_ast_hash: astHash,
            primary_source: primarySource,
            lineage_sources: [
              {
                framework_id: "fmk:obra-superpowers",
                commit_sha: "8e7c10b2a3d0f04c6e1122a9f538e12d44901bca",
                relation: "ALTERNATIVE_MODE",
                discovered_at: new Date().toISOString(),
              },
            ],
          },
        },
      };

      const parsed = ProvenanceIndexSchema.parse(provIndex);
      expect(parsed.components["atom:tdd"].canonical_ast_hash).toBe(astHash);
      expect(parsed.components["atom:tdd"].primary_source.commit_sha).toBe(
        primarySource.commit_sha,
      );
      expect(parsed.components["atom:tdd"].lineage_sources[0].relation).toBe(
        "ALTERNATIVE_MODE",
      );
    });
  });
});
