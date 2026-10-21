import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  runTalosVerificationBarrier,
  TalosGateResultSchema,
  TalosVerificationAttestationSchema,
  type TalosBarrierStagedPaths,
} from "../../src/evolution-lab/talos/barrier.js";
import {
  TalosVerificationHarness,
} from "../../src/evolution-lab/talos/engine.js";
import {
  isTautologicalTestContent,
  deriveEvidentiaryRung,
  evaluateApplicability,
  aggregateGateGroup,
  composeEvidenceAwareAttestation,
  type GateOutcome,
  type GateRequirement,
} from "../../src/evolution-lab/talos/policy.js";
import {
  buildSkillCatalog,
  type SkillCatalogCandidateInput,
} from "../../src/evolution-lab/navigation/candidate-catalog.js";

describe("S06 Enforce Evidence-Aware Gates and Completion Truth (Ticket 12)", () => {
  let tempDir: string;
  let stagedPaths: TalosBarrierStagedPaths;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "ariadne-talos-gates-"));
    const skillsDir = join(tempDir, "skills");
    await mkdir(skillsDir, { recursive: true });

    stagedPaths = {
      staging_root: tempDir,
      skills_dir: skillsDir,
      thread_manifest: join(tempDir, "thread.json"),
      projections_file: join(tempDir, "projections.json"),
    };

    // Create minimal valid Thread manifest
    await writeFile(
      stagedPaths.thread_manifest,
      JSON.stringify({
        version: "1.0.0",
        schema_revision: "2.0.0",
        last_reweaved_at: new Date().toISOString(),
        entry_phase_id: "phase-tdd",
        phases: [
          {
            id: "phase-tdd",
            name: "Test Driven Development",
            active_micro_skill_id: "prose-skill",
            evidentiary_rung: 3,
            input_pointers: ["TASK_PROMPT"],
            output_pointers: ["DIFF_RANGE"],
            transitions: [],
            invariants: [],
          },
        ],
        bypasses: [],
        provenance_digests: {
          "phase-tdd": {
            active_skill_id: "prose-skill",
            canonical_ast_hash: "0".repeat(64),
            source_commit_sha: "1".repeat(40),
          },
        },
      }),
    );

    // Create minimal valid projections file
    await writeFile(
      stagedPaths.projections_file,
      JSON.stringify({
        version: "1.0.0",
        updated_at: new Date().toISOString(),
        commands: {},
      }),
    );
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  async function createSkillWithTest(slug: string, testContent: string): Promise<string> {
    const skillDir = join(stagedPaths.skills_dir, slug);
    const testsDir = join(skillDir, "tests");
    await mkdir(testsDir, { recursive: true });

    await writeFile(
      join(skillDir, "SKILL.md"),
      `---
name: ${slug}
description: Skill ${slug}
version: "1.0.0"
compatibility:
  - claude-code
dependencies: []
---
# Skill ${slug}
Normative behavior description.
`,
    );

    await writeFile(join(testsDir, "verify.test.ts"), testContent);
    await writeFile(join(skillDir, "verify.sh"), "#!/usr/bin/env bash\nexit 0\n");
    return skillDir;
  }

  it("detects tautological verification suites and refuses to satisfy behavioral claims (D15, AC15)", async () => {
    // 1. Policy helper detects tautological assertions
    expect(isTautologicalTestContent("expect(true).toBe(true);")).toBe(true);
    expect(isTautologicalTestContent("expect(1).toBe(1);")).toBe(true);
    expect(isTautologicalTestContent("assert(true);")).toBe(true);
    expect(isTautologicalTestContent("")).toBe(true);
    expect(isTautologicalTestContent("// empty test with no assertions\ntest('noop', () => {});")).toBe(true);

    // Real behavioral test is NOT tautological
    expect(
      isTautologicalTestContent(
        "const res = executeTool('calc', { a: 2, b: 3 });\nexpect(res.sum).toBe(5);\nexpect(res.err).toBeUndefined();",
      ),
    ).toBe(false);

    // 2. Tautological test file in barrier
    await createSkillWithTest("tautology-skill", "test('tautology', () => { expect(true).toBe(true); });");

    const attestation = await runTalosVerificationBarrier(stagedPaths, {
      testRunner: async () => ({ passed: true }), // Injected test runner reports green
      archOracleRunner: async () => ({ passed: true }),
    });

    const b7Gate = attestation.gates.find((g) => g.gate_name === "B7_AUTONOMOUS_TESTS_GATE");
    expect(b7Gate).toBeDefined();
    expect(b7Gate?.passed).toBe(false);
    expect(b7Gate?.violations.some((v) => v.includes("tautological"))).toBe(true);
    expect(attestation.all_gates_passed).toBe(false);
  });

  it("treats absent test and architecture runners as unavailable and blocks gate (D16, AC16)", async () => {
    await createSkillWithTest(
      "real-skill",
      "test('real', () => { const x = compute(); expect(x).toBe(42); });",
    );

    // Run barrier without testRunner or archOracleRunner
    const attestation = await runTalosVerificationBarrier(stagedPaths, {
      executeTests: true,
      // testRunner: undefined -> absent!
      // archOracleRunner: undefined -> absent!
    });

    const b7Gate = attestation.gates.find((g) => g.gate_name === "B7_AUTONOMOUS_TESTS_GATE");
    expect(b7Gate?.passed).toBe(false);
    expect(b7Gate?.status).toBe("unavailable");
    expect(b7Gate?.violations.some((v) => v.includes("lacks required test runner"))).toBe(true);

    const archGate = attestation.gates.find((g) => g.gate_name === "ARCHITECTURE_ORACLE_AND_BENCHMARK_GATE");
    expect(archGate?.passed).toBe(false);
    expect(archGate?.status).toBe("unavailable");
    expect(archGate?.violations.some((v) => v.includes("constant architectural PASS is prohibited"))).toBe(true);

    expect(attestation.all_gates_passed).toBe(false);
  });

  it("invokes injected failing runners and blocks gate (preserve P10)", async () => {
    await createSkillWithTest(
      "real-skill",
      "test('real', () => { const x = compute(); expect(x).toBe(42); });",
    );

    const attestation = await runTalosVerificationBarrier(stagedPaths, {
      testRunner: async (slug) => ({
        passed: false,
        failures: [`Invariant broken in ${slug}: expected 42 got 0`],
      }),
      archOracleRunner: async () => ({
        passed: false,
        violations: ["ADR-0017 violation: engine-only import leaked to public barrel"],
      }),
    });

    const b7Gate = attestation.gates.find((g) => g.gate_name === "B7_AUTONOMOUS_TESTS_GATE");
    expect(b7Gate?.passed).toBe(false);
    expect(b7Gate?.status).toBe("failed");
    expect(b7Gate?.violations.some((v) => v.includes("Invariant broken in real-skill"))).toBe(true);

    const archGate = attestation.gates.find((g) => g.gate_name === "ARCHITECTURE_ORACLE_AND_BENCHMARK_GATE");
    expect(archGate?.passed).toBe(false);
    expect(archGate?.status).toBe("failed");
    expect(archGate?.violations.some((v) => v.includes("ADR-0017 violation"))).toBe(true);

    expect(attestation.all_gates_passed).toBe(false);
  });

  it("supports justified not_applicable for prose architecture without bypassing gates", async () => {
    await createSkillWithTest(
      "prose-skill",
      "test('doc', () => { expect(validateDocStructure()).toBe(true); });",
    );

    const attestation = await runTalosVerificationBarrier(stagedPaths, {
      testRunner: async () => ({ passed: true }),
      architectureNotApplicableRationale: "Justified N/A: pure prose documentation skill with no engine code",
    });

    const archGate = attestation.gates.find((g) => g.gate_name === "ARCHITECTURE_ORACLE_AND_BENCHMARK_GATE");
    expect(archGate?.status).toBe("not_applicable");
    expect(archGate?.violations).toHaveLength(0);
    // Justified N/A allows all_gates_passed to succeed without fabricating a pass for the gate itself
    expect(attestation.all_gates_passed).toBe(true);
  });

  it("derives evidence rungs only from compatible executed methods and rejects invented maximums (D17, AC17)", () => {
    // 1. Static plausibility / analysis
    expect(deriveEvidentiaryRung("frontmatter_check", "structural")).toBe(1);
    expect(deriveEvidentiaryRung("static_analysis", "structural")).toBe(2);

    // 2. Executed unit tests -> rung 3
    expect(deriveEvidentiaryRung("unit_test_execution", "behavioral")).toBe(3);

    // 3. Property-based & mutation tests -> rungs 4 & 5
    expect(deriveEvidentiaryRung("property_based_testing", "behavioral")).toBe(4);
    expect(deriveEvidentiaryRung("mutation_testing", "behavioral")).toBe(5);

    // 4. Integration & contract chainability -> rung 6
    expect(deriveEvidentiaryRung("contract_chainability", "contract")).toBe(6);

    // 5. Benchmark trial -> rung 7
    expect(deriveEvidentiaryRung("empirical_trial", "comparative_quality")).toBe(7);

    // 6. Canary & Dark launch require verified live host execution receipt
    expect(() => deriveEvidentiaryRung("canary_launch", "comparative_quality")).toThrow(/UNSUPPORTED_RUNG/);

    const fakeSurrogateReceipt: any = {
      evidence_provenance: "recorded_surrogate_replay",
    };
    expect(() => deriveEvidentiaryRung("canary_launch", "comparative_quality", fakeSurrogateReceipt)).toThrow(
      /UNSUPPORTED_RUNG/,
    );
  });

  it("evaluates unknown applicability as applicable (unknown applicability remains applicable)", () => {
    const requirement: GateRequirement = {
      id: "req-1",
      requirement_ids: ["R01"],
      claim: "Must verify runtime environment",
      claim_class: "behavioral",
      subject_ref: { kind: "Skill", id: "skill-1", revision: "0".repeat(64) },
      applicable_predicate: {
        field: "runtime_target",
        operator: "equals",
        value: "node",
      },
      required_method: "unit_test_execution",
      mandatory: true,
    };

    // When context facts do NOT contain the field, unknown applicability remains applicable!
    const emptyFacts = {};
    const evalResult = evaluateApplicability(requirement.applicable_predicate, emptyFacts);
    expect(evalResult).toBe("applicable");

    // When context facts match
    const matchingFacts = { runtime_target: "node" };
    expect(evaluateApplicability(requirement.applicable_predicate, matchingFacts)).toBe("applicable");

    // When context facts do not match
    const nonMatchingFacts = { runtime_target: "browser" };
    expect(evaluateApplicability(requirement.applicable_predicate, nonMatchingFacts)).toBe("not_applicable");
  });

  it("refuses to trust unbound blanket attestations in candidate catalog (AC16, AC23)", () => {
    const candidateInput: SkillCatalogCandidateInput = {
      manifest: {
        name: "test-skill",
        description: "Test skill description",
        version: "1.0.0",
        compatibility: ["claude-code"],
        dependencies: [],
      },
      gate_attestation: {
        attestation_id: "0".repeat(64),
        session_id: "1".repeat(64),
        evaluated_at: new Date().toISOString(),
        all_gates_passed: true, // Claims all gates passed...
        gates: [
          { gate_name: "SCHEMA_AND_AST_GATE", passed: true, duration_ms: 10, assertions_evaluated: 5, violations: [] },
          { gate_name: "KAHN_DAG_CHAINABILITY_GATE", passed: true, duration_ms: 10, assertions_evaluated: 5, violations: [] },
          { gate_name: "B7_AUTONOMOUS_TESTS_GATE", passed: true, duration_ms: 10, assertions_evaluated: 5, violations: [] },
          { gate_name: "ARCHITECTURE_ORACLE_AND_BENCHMARK_GATE", passed: true, duration_ms: 10, assertions_evaluated: 5, violations: [] },
        ],
        tested_skills: [], // ...BUT tested_skills is empty (unbound blanket attestation)!
        thread_evidentiary_rung: 3,
        hysteresis_delta: null,
      },
      task_capabilities: ["tdd"],
      preferred_host_capabilities: [],
      verification_evidence: [],
    };

    // Catalog must reject unbound blanket attestation where tested_skills is empty
    const catalog = buildSkillCatalog([candidateInput]);
    expect(catalog.skills).toHaveLength(0);
    expect(catalog.rejected).toHaveLength(1);
    expect(catalog.rejected[0].reason).toBe("skill-not-attested");

    // When tested_skills includes the skill and attestation has all passing gates
    const validCandidate: SkillCatalogCandidateInput = {
      ...candidateInput,
      gate_attestation: {
        ...candidateInput.gate_attestation,
        tested_skills: ["test-skill"],
      },
    };

    const validCatalog = buildSkillCatalog([validCandidate]);
    expect(validCatalog.skills).toHaveLength(1);
    expect(validCatalog.rejected).toHaveLength(0);
  });
});
