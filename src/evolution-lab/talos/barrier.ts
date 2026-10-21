import { readFile, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { parseMicroSkillFrontmatter } from "../substrate/manifest-parser.js";
import { ProvenanceIndexSchema } from "../substrate/lifecycle-schema.js";
import {
  MasterThreadManifestSchema,
  type CandidatePhaseEvaluation,
  type MasterPhaseDefinition,
  type MasterThreadManifest,
} from "../reconstruction/moirai-schema.js";
import {
  validateContractChainability,
  evaluateCandidateDisplacement,
} from "../reconstruction/moirai-engine.js";
import {
  CommandProjectionTableSchema,
  type CommandProjectionTable,
} from "../reconstruction/proteus-schema.js";

export const TALOS_GATE_NAMES = [
  "SCHEMA_AND_AST_GATE",
  "KAHN_DAG_CHAINABILITY_GATE",
  "B7_AUTONOMOUS_TESTS_GATE",
  "ARCHITECTURE_ORACLE_AND_BENCHMARK_GATE",
] as const;

import {
  GateStatusSchema,
  type GateStatus,
  isTautologicalTestContent,
  deriveEvidentiaryRung,
} from "./policy.js";

export const TalosGateNameSchema = z.enum(TALOS_GATE_NAMES);
export type TalosGateName = z.infer<typeof TalosGateNameSchema>;

export const TalosGateResultSchema = z.object({
  gate_name: TalosGateNameSchema,
  status: GateStatusSchema.optional().default("passed"),
  passed: z.boolean(),
  duration_ms: z.number().nonnegative(),
  assertions_evaluated: z.number().int().positive(),
  violations: z.array(z.string()),
});
export type TalosGateResult = z.infer<typeof TalosGateResultSchema>;

export const TalosVerificationAttestationSchema = z.object({
  attestation_id: z.string(),
  session_id: z.string(),
  evaluated_at: z.string(),
  all_gates_passed: z.boolean(),
  approval_status: z.enum(["approved", "unapproved", "rejected"]).optional(),
  gates: z.array(TalosGateResultSchema),
  tested_skills: z.array(z.string()),
  thread_evidentiary_rung: z.number().int().min(1).max(10),
  hysteresis_delta: z.number().nullable(),
  unresolved_obligations: z.array(z.string()).optional(),
  weak_evidence_notes: z.array(z.string()).optional(),
});
export type TalosVerificationAttestation = z.infer<typeof TalosVerificationAttestationSchema>;

export interface TalosBarrierStagedPaths {
  staging_root: string;
  skills_dir: string;
  thread_manifest: string;
  projections_file: string;
  provenance_file?: string;
}

export interface TalosBarrierOptions {
  sessionId?: string;
  testRunner?: (
    skillSlug: string,
    testFiles: string[],
  ) => Promise<{ passed: boolean; failures?: string[] }>;
  archOracleRunner?: () => Promise<{ passed: boolean; violations?: string[] }>;
  candidateEvaluation?: CandidatePhaseEvaluation;
  incumbentPhase?: MasterPhaseDefinition;
  hysteresisDelta?: number | null;
  runNpmArchTest?: boolean;
  executeTests?: boolean;
  architectureNotApplicableRationale?: string;
  cwd?: string;
}

/**
 * Talos 4-Gate Invariant Barrier
 *
 * Enforces four non-compensatory oracles against an isolated staging directory
 * before promoting mutations into the canonical Substrate:
 * 1. Gate 1: Schema & AST Gate (Zod validation of all SKILL.md, thread, commands, provenance)
 * 2. Gate 2: Kahn DAG & Context Chainability Gate (acyclic micro-skills & transitive pointer contracts)
 * 3. Gate 3: B7 Autonomous Tests Gate (100% test passage on verification suites)
 * 4. Gate 4: Architecture Oracle & Shadow Benchmark Gate (ADR-0017 boundaries & Moirai hysteresis)
 */
export async function runTalosVerificationBarrier(
  stagingPaths: TalosBarrierStagedPaths,
  options: TalosBarrierOptions = {},
): Promise<TalosVerificationAttestation> {
  const sessionId = options.sessionId ?? randomUUID();
  const testedSkills = new Set<string>();

  // ==========================================
  // GATE 1: SCHEMA & AST GATE
  // ==========================================
  const gate1Start = performance.now();
  const gate1Violations: string[] = [];
  let gate1Assertions = 0;

  // 1a. Validate staged micro-skills
  if (existsSync(stagingPaths.skills_dir)) {
    const entries = await readdir(stagingPaths.skills_dir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const slug = entry.name;
      testedSkills.add(slug);
      const skillFile = join(stagingPaths.skills_dir, slug, "SKILL.md");

      gate1Assertions++;
      if (!existsSync(skillFile)) {
        gate1Violations.push(`Skill "${slug}" lacks SKILL.md in skills directory`);
        continue;
      }

      const content = await readFile(skillFile, "utf8");
      gate1Assertions++;
      const byteSize = Buffer.byteLength(content, "utf8");
      if (byteSize > 100 * 1024) {
        gate1Violations.push(
          `Skill "${slug}/SKILL.md" exceeds modular size limit of 100KB (${byteSize} bytes found)`,
        );
      }

      gate1Assertions++;
      const lineCount = content.split(/\r?\n/).length;
      if (lineCount > 2000) {
        gate1Violations.push(
          `Skill "${slug}/SKILL.md" exceeds modular limit of 2000 lines (${lineCount} lines found)`,
        );
      }

      gate1Assertions++;
      if (!content.startsWith("---\n") && !content.startsWith("---\r\n")) {
        gate1Violations.push(`Skill "${slug}/SKILL.md" lacks YAML frontmatter header ("---")`);
      } else {
        try {
          gate1Assertions++;
          parseMicroSkillFrontmatter(content);
        } catch (err) {
          gate1Violations.push(
            `Skill "${slug}/SKILL.md" frontmatter failed schema validation: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    }
  }

  // 1b. Validate master-thread.json
  gate1Assertions++;
  let parsedThreadManifest: MasterThreadManifest | null = null;
  if (!existsSync(stagingPaths.thread_manifest)) {
    gate1Violations.push(`Thread manifest missing at ${stagingPaths.thread_manifest}`);
  } else {
    try {
      const rawThread = await readFile(stagingPaths.thread_manifest, "utf8");
      parsedThreadManifest = MasterThreadManifestSchema.parse(JSON.parse(rawThread));
    } catch (err) {
      gate1Violations.push(
        `Thread manifest failed schema validation: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  // 1c. Validate commands.json
  gate1Assertions++;
  if (!existsSync(stagingPaths.projections_file)) {
    gate1Violations.push(`Command projections file missing at ${stagingPaths.projections_file}`);
  } else {
    try {
      const rawCommands = await readFile(stagingPaths.projections_file, "utf8");
      CommandProjectionTableSchema.parse(JSON.parse(rawCommands));
    } catch (err) {
      gate1Violations.push(
        `Command projections file failed schema validation: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  // 1d. Validate provenance.json if present
  if (stagingPaths.provenance_file && existsSync(stagingPaths.provenance_file)) {
    gate1Assertions++;
    try {
      const rawProv = await readFile(stagingPaths.provenance_file, "utf8");
      ProvenanceIndexSchema.parse(JSON.parse(rawProv));
    } catch (err) {
      gate1Violations.push(
        `Provenance index failed schema validation: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  const gate1Duration = Math.round(performance.now() - gate1Start);
  const gate1Result: TalosGateResult = {
    gate_name: "SCHEMA_AND_AST_GATE",
    status: gate1Violations.length === 0 ? "passed" : "failed",
    passed: gate1Violations.length === 0,
    duration_ms: gate1Duration,
    assertions_evaluated: Math.max(1, gate1Assertions),
    violations: gate1Violations,
  };

  // ==========================================
  // GATE 2: KAHN DAG & CONTEXT CHAINABILITY GATE
  // ==========================================
  const gate2Start = performance.now();
  const gate2Violations: string[] = [];
  let gate2Assertions = 0;

  // 2a. Kahn DAG Cycle Detection on micro-skill dependencies
  if (existsSync(stagingPaths.skills_dir)) {
    const skillDeps = new Map<string, string[]>();
    const allSkillSlugs = new Set<string>();

    const entries = await readdir(stagingPaths.skills_dir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const slug = entry.name;
      allSkillSlugs.add(slug);
      const skillFile = join(stagingPaths.skills_dir, slug, "SKILL.md");
      if (existsSync(skillFile)) {
        try {
          const content = await readFile(skillFile, "utf8");
          const parsed = parseMicroSkillFrontmatter(content);
          const deps = (parsed.dependencies ?? []).map((d) => d.id);
          skillDeps.set(slug, deps);
        } catch {
          skillDeps.set(slug, []);
        }
      }
    }

    gate2Assertions++;
    // Kahn's algorithm
    const inDegree = new Map<string, number>();
    const forwardAdj = new Map<string, string[]>();

    for (const slug of allSkillSlugs) {
      inDegree.set(slug, 0);
      forwardAdj.set(slug, []);
    }

    for (const [slug, deps] of skillDeps.entries()) {
      for (const dep of deps) {
        // Strip alias prefix if present (e.g. "substrate:tdd" -> "tdd")
        const depSlug = dep.includes(":") ? dep.split(":").at(-1)! : dep;
        if (allSkillSlugs.has(depSlug)) {
          // depSlug must precede slug: depSlug -> slug
          forwardAdj.get(depSlug)?.push(slug);
          inDegree.set(slug, (inDegree.get(slug) ?? 0) + 1);
        }
      }
    }

    const queue: string[] = [];
    for (const [slug, deg] of inDegree.entries()) {
      if (deg === 0) queue.push(slug);
    }

    let visitedCount = 0;
    while (queue.length > 0) {
      const curr = queue.shift()!;
      visitedCount++;
      for (const neighbor of forwardAdj.get(curr) ?? []) {
        const nextDeg = (inDegree.get(neighbor) ?? 1) - 1;
        inDegree.set(neighbor, nextDeg);
        if (nextDeg === 0) {
          queue.push(neighbor);
        }
      }
    }

    if (visitedCount < allSkillSlugs.size) {
      gate2Violations.push(
        "Topological cycle detected in micro-skill dependencies (Kahn DAG violation)",
      );
    }
  }

  // 2b. Context Pointer Chainability Invariant on Ariadne's Thread
  if (parsedThreadManifest) {
    gate2Assertions++;
    const chainability = validateContractChainability(parsedThreadManifest.phases);
    if (!chainability.valid) {
      gate2Violations.push(...chainability.violations);
    }
  }

  const gate2Duration = Math.round(performance.now() - gate2Start);
  const gate2Result: TalosGateResult = {
    gate_name: "KAHN_DAG_CHAINABILITY_GATE",
    status: gate2Violations.length === 0 ? "passed" : "failed",
    passed: gate2Violations.length === 0,
    duration_ms: gate2Duration,
    assertions_evaluated: Math.max(1, gate2Assertions),
    violations: gate2Violations,
  };

  // ==========================================
  // GATE 3: B7 AUTONOMOUS TESTS GATE
  // ==========================================
  const gate3Start = performance.now();
  const gate3Violations: string[] = [];
  let gate3Assertions = 0;

  if (existsSync(stagingPaths.skills_dir)) {
    const entries = await readdir(stagingPaths.skills_dir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const slug = entry.name;
      const testsDir = join(stagingPaths.skills_dir, slug, "tests");

      gate3Assertions++;
      if (!existsSync(testsDir)) {
        gate3Violations.push(
          `Skill "${slug}" lacks an autonomous B7 verification suite in tests/`,
        );
        continue;
      }

      const testEntries = await readdir(testsDir, { withFileTypes: true });
      const testFiles = testEntries
        .filter((t) => t.isFile() && (t.name.endsWith(".test.ts") || t.name.endsWith(".test.js")))
        .map((t) => join(testsDir, t.name));

      gate3Assertions++;
      if (testFiles.length === 0) {
        gate3Violations.push(`Skill "${slug}" has empty tests/ directory with no test suites`);
        continue;
      }

      gate3Assertions += testFiles.length;

      let isTautological = false;
      for (const testFile of testFiles) {
        const testContent = await readFile(testFile, "utf8");
        if (testContent.trim().length === 0) {
          gate3Violations.push(`Test file ${testFile} is empty`);
        } else if (isTautologicalTestContent(testContent)) {
          isTautological = true;
          gate3Violations.push(
            `Skill "${slug}" test suite in ${testFile} is tautological (expect(true)) and cannot satisfy a behavior claim`,
          );
        }
      }

      if (options.testRunner) {
        testedSkills.add(slug);
        const testRes = await options.testRunner(slug, testFiles);
        if (!testRes.passed) {
          gate3Violations.push(
            ...(testRes.failures ?? [`Autonomous B7 tests failed for skill "${slug}"`]),
          );
        } else if (isTautological) {
          gate3Violations.push(
            `Skill "${slug}" tests executed green but are tautological; behavior claim remains unsatisfied`,
          );
        }
      } else {
        // Missing runner! Cannot pass behavioral verification without an actual test runner
        gate3Violations.push(
          `Skill "${slug}" lacks required test runner; behavioral verification is unavailable`,
        );
      }
    }
  }

  let gate3Status: GateStatus = "passed";
  if (gate3Violations.some((v) => v.includes("lacks required test runner") || v.includes("unavailable"))) {
    gate3Status = "unavailable";
  } else if (gate3Violations.length > 0) {
    gate3Status = "failed";
  }

  const gate3Duration = Math.round(performance.now() - gate3Start);
  const gate3Result: TalosGateResult = {
    gate_name: "B7_AUTONOMOUS_TESTS_GATE",
    status: gate3Status,
    passed: gate3Status === "passed",
    duration_ms: gate3Duration,
    assertions_evaluated: Math.max(1, gate3Assertions),
    violations: gate3Violations,
  };

  // ==========================================
  // GATE 4: ARCHITECTURE ORACLE & SHADOW BENCHMARK GATE
  // ==========================================
  const gate4Start = performance.now();
  const gate4Violations: string[] = [];
  let gate4Assertions = 0;
  let hysteresisDelta: number | null = options.hysteresisDelta ?? null;
  let gate4Status: GateStatus = "passed";

  // 4a. Architecture Oracle check
  gate4Assertions++;
  if (options.archOracleRunner) {
    const archRes = await options.archOracleRunner();
    if (!archRes.passed) {
      gate4Violations.push(
        ...(archRes.violations ?? [
          "Architecture oracle invariant violation (ADR-0017 engine-only imports)",
        ]),
      );
      gate4Status = "failed";
    }
  } else if (options.architectureNotApplicableRationale) {
    // Justified N/A
    gate4Status = "not_applicable";
  } else {
    // Missing arch runner! Constant architectural PASS is prohibited!
    gate4Violations.push(
      "MISSING_RUNNER: Required architecture oracle runner is not provided; constant architectural PASS is prohibited",
    );
    gate4Status = "unavailable";
  }

  // 4b. Shadow Benchmark Trial & Moirai Hysteresis Evaluation
  if (options.candidateEvaluation && options.incumbentPhase) {
    gate4Assertions++;
    const decision = evaluateCandidateDisplacement(
      options.candidateEvaluation,
      options.incumbentPhase,
    );
    hysteresisDelta = decision.token_delta ?? null;
    if (!decision.displaced) {
      gate4Violations.push(
        `Moirai two-tiered hysteresis gate rejected candidate: ${decision.reason}`,
      );
      gate4Status = "failed";
    }
  }

  const gate4Duration = Math.round(performance.now() - gate4Start);
  const gate4Result: TalosGateResult = {
    gate_name: "ARCHITECTURE_ORACLE_AND_BENCHMARK_GATE",
    status: gate4Status,
    passed: gate4Status === "passed",
    duration_ms: gate4Duration,
    assertions_evaluated: Math.max(1, gate4Assertions),
    violations: gate4Violations,
  };

  // ==========================================
  // COMPOSE SIGNED ATTESTATION
  // ==========================================
  const gates = [gate1Result, gate2Result, gate3Result, gate4Result];
  // Conjunction of mandatory applicable outcomes; not_applicable does not block approval
  const allGatesPassed = gates.every((g) => {
    if (g.status === "not_applicable") return true;
    return g.passed && g.status === "passed";
  });

  // Derive evidentiary rung strictly from compatible executed method and passed gates
  let highestRung = 1;
  if (gate1Result.passed && gate2Result.passed) {
    highestRung = 2; // Static & AST + Kahn DAG chainability
  }
  if (gate3Result.status === "passed" && testedSkills.size > 0) {
    highestRung = 3; // Executed autonomous B7 unit tests
  }
  if (gate4Result.status === "passed" && options.candidateEvaluation && options.incumbentPhase) {
    highestRung = 7; // Benchmark trial with empirical displacement
  }
  if (!allGatesPassed) {
    highestRung = Math.min(highestRung, 2);
  }

  const attestation: TalosVerificationAttestation = {
    attestation_id: randomUUID(),
    session_id: sessionId,
    evaluated_at: new Date().toISOString(),
    all_gates_passed: allGatesPassed,
    gates,
    tested_skills: [...testedSkills].sort((left, right) => left.localeCompare(right)),
    thread_evidentiary_rung: highestRung,
    hysteresis_delta: hysteresisDelta,
  };

  const validatedAttestation = TalosVerificationAttestationSchema.parse(attestation);

  // Write verification-attestation.json into staging directory
  if (existsSync(stagingPaths.staging_root)) {
    const attestationPath = join(stagingPaths.staging_root, "verification-attestation.json");
    await writeFile(attestationPath, JSON.stringify(validatedAttestation, null, 2), "utf8");
  }

  return validatedAttestation;
}
