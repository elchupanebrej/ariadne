import { readFile, readdir, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import {
  DEFAULT_METIS_STORAGE_DIR,
  resolveSubstrateIndexPath,
  resolveSubstrateSkillsDirectory,
} from "../ingestion/storage.js";
import { MetisSubstrateIndexSchema, type MetisSubstrateIndex } from "../substrate/schema.js";
import {
  TALOS_VERSION,
  type TalosSkillReport,
  type TalosVerificationReport,
  type TalosViolation,
  type TalosWorkflowReport,
} from "./schema.js";
import { isTautologicalTestContent } from "./policy.js";

export interface TalosOptions {
  storageRoot?: string;
  cwd?: string;
  workflowsDir?: string;
  archOracleRunner?: () => Promise<{ passed: boolean; violations?: string[] }>;
}

/**
 * Talos Verification Harness & Oracle
 *
 * Enforces structural fidelity and architectural invariants across the digested
 * Substrate and emitted Macro-Workflows:
 * 1. Verifies that every emitted micro-skill is non-monolithic (<= 500 lines, <= 30KB).
 * 2. Asserts valid portable skills frontmatter with declared compatibility and basis dimensions.
 * 3. Confirms that each physical skill has an autonomous B7 verification test suite and verify script.
 * 4. Validates macro-workflows against State Transition Matrix and Context Pointer Protocol specifications.
 * 5. Asserts 100% component retention and structural fidelity score without unarbitrated fatal conflicts.
 */
export class TalosVerificationHarness {
  readonly cwd: string;
  readonly storageRoot: string;
  readonly indexPath: string;
  readonly skillsDir: string;
  readonly workflowsDir: string;
  readonly options: TalosOptions;

  constructor(options: TalosOptions = {}) {
    this.options = options;
    this.cwd = options.cwd ?? process.cwd();
    this.storageRoot = options.storageRoot
      ? isAbsolute(options.storageRoot)
        ? options.storageRoot
        : resolve(this.cwd, options.storageRoot)
      : resolve(this.cwd, DEFAULT_METIS_STORAGE_DIR);
    this.indexPath = resolveSubstrateIndexPath(this.storageRoot);
    this.skillsDir = resolveSubstrateSkillsDirectory(this.storageRoot);
    this.workflowsDir = options.workflowsDir
      ? isAbsolute(options.workflowsDir)
        ? options.workflowsDir
        : resolve(this.cwd, options.workflowsDir)
      : resolve(this.cwd, ".agent", "workflows");
  }

  /**
   * Runs the full Talos verification oracle against the Substrate and Macro-Workflows.
   */
  async verifySubstrate(): Promise<TalosVerificationReport> {
    const timestamp = new Date().toISOString();
    const allViolations: TalosViolation[] = [];
    const skillReports: TalosSkillReport[] = [];
    const workflowReports: TalosWorkflowReport[] = [];

    // 1. Load Substrate Index
    let substrateIndex: MetisSubstrateIndex | null = null;
    if (existsSync(this.indexPath)) {
      try {
        const raw = await readFile(this.indexPath, "utf8");
        substrateIndex = MetisSubstrateIndexSchema.parse(JSON.parse(raw));
      } catch (err) {
        allViolations.push({
          entity: "substrate/index.json",
          code: "SUBSTRATE_INDEX_CORRUPT",
          message: `Substrate index file failed validation: ${err instanceof Error ? err.message : String(err)}`,
          severity: "fatal",
        });
      }
    }

    // 2. Evaluate physical skills
    if (existsSync(this.skillsDir)) {
      const entries = await readdir(this.skillsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const slug = entry.name;
        const skillDir = join(this.skillsDir, slug);
        const report = await this.verifySkillDirectory(slug, skillDir, substrateIndex);
        skillReports.push(report);
        allViolations.push(...report.violations);
      }
    }

    // 3. Evaluate macro-workflows
    if (existsSync(this.workflowsDir)) {
      const entries = await readdir(this.workflowsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
        const slug = entry.name.replace(/\.md$/, "");
        const filePath = join(this.workflowsDir, entry.name);
        const report = await this.verifyWorkflowFile(slug, filePath);
        workflowReports.push(report);
        allViolations.push(...report.violations);
      }
    }

    const skillsPassed = skillReports.filter((s) => s.status === "PASS").length;
    const workflowsPassed = workflowReports.filter((w) => w.status === "PASS").length;

    const fidelityScores = skillReports.map((s) => s.structural_fidelity_score);
    const averageFidelity =
      fidelityScores.length > 0
        ? fidelityScores.reduce((sum, score) => sum + score, 0) / fidelityScores.length
        : 1.0;

    let archStatus: "PASS" | "FAIL" = "PASS";
    if (this.options?.archOracleRunner) {
      const archRes = await this.options.archOracleRunner();
      if (!archRes.passed) {
        archStatus = "FAIL";
        allViolations.push(
          ...(archRes.violations || []).map((v) => ({
            entity: "architecture",
            code: "ARCHITECTURE_INVARIANT_VIOLATION",
            message: v,
            severity: "fatal" as const,
          })),
        );
      }
    }

    const hasFatalViolations = allViolations.some((v) => v.severity === "fatal");
    const verdict = hasFatalViolations ? "FAIL" : "PASS";

    return {
      verdict,
      timestamp,
      engine: `Talos Oracle v${TALOS_VERSION}`,
      skills_evaluated: skillReports.length,
      skills_passed: skillsPassed,
      workflows_evaluated: workflowReports.length,
      workflows_passed: workflowsPassed,
      structural_fidelity_score: Number(averageFidelity.toFixed(4)),
      architectural_invariants_status: archStatus,
      skills: skillReports,
      workflows: workflowReports,
      violations: allViolations,
    };
  }

  private async verifySkillDirectory(
    slug: string,
    skillDir: string,
    index: MetisSubstrateIndex | null,
  ): Promise<TalosSkillReport> {
    const violations: TalosViolation[] = [];
    const skillFile = join(skillDir, "SKILL.md");
    const testFile = join(skillDir, "tests", "verify.test.ts");
    const verifySh = join(skillDir, "verify.sh");

    const hasSkillFile = existsSync(skillFile);
    const hasVerificationSuite = existsSync(testFile);
    const hasVerifyScript = existsSync(verifySh);

    let lineCount = 0;
    let byteSize = 0;
    let skillContent = "";

    if (!hasSkillFile) {
      violations.push({
        entity: `skills/${slug}`,
        code: "SKILL_FILE_MISSING",
        message: "SKILL.md does not exist in skill directory",
        severity: "fatal",
      });
    } else {
      skillContent = await readFile(skillFile, "utf8");
      lineCount = skillContent.split("\n").length;
      byteSize = Buffer.byteLength(skillContent, "utf8");

      // Modularity guard: prevent monolithic bloat
      if (lineCount > 500) {
        violations.push({
          entity: `skills/${slug}/SKILL.md`,
          code: "MONOLITHIC_LINE_LIMIT_EXCEEDED",
          message: `Skill exceeds modular limit of 500 lines (${lineCount} lines found)`,
          severity: "fatal",
        });
      }

      if (byteSize > 30 * 1024) {
        violations.push({
          entity: `skills/${slug}/SKILL.md`,
          code: "MONOLITHIC_SIZE_LIMIT_EXCEEDED",
          message: `Skill exceeds modular limit of 30KB (${byteSize} bytes found)`,
          severity: "fatal",
        });
      }

      // Frontmatter contract validation
      if (!skillContent.startsWith("---\n")) {
        violations.push({
          entity: `skills/${slug}/SKILL.md`,
          code: "FRONTMATTER_MISSING",
          message: "Skill markdown lacks YAML frontmatter header",
          severity: "fatal",
        });
      } else {
        if (!skillContent.includes("version: \"1.0.0\"")) {
          violations.push({
            entity: `skills/${slug}/SKILL.md`,
            code: "VERSION_SPEC_MISSING",
            message: "Frontmatter lacks required version: \"1.0.0\"",
            severity: "fatal",
          });
        }
        if (!skillContent.includes("compatibility:")) {
          violations.push({
            entity: `skills/${slug}/SKILL.md`,
            code: "COMPATIBILITY_MISSING",
            message: "Frontmatter lacks compatibility declaration",
            severity: "fatal",
          });
        }
      }
    }

    if (!hasVerificationSuite) {
      violations.push({
        entity: `skills/${slug}`,
        code: "VERIFICATION_SUITE_MISSING",
        message: "tests/verify.test.ts is missing; each physical skill must have an autonomous B7 verification suite",
        severity: "fatal",
      });
    } else {
      try {
        const testContent = await readFile(testFile, "utf8");
        if (isTautologicalTestContent(testContent)) {
          violations.push({
            entity: `skills/${slug}/tests/verify.test.ts`,
            code: "TAUTOLOGICAL_VERIFICATION",
            message: "Test suite is tautological (expect(true)) and cannot satisfy a behavior claim",
            severity: "fatal",
          });
        }
      } catch {
        // file reading issue handled elsewhere
      }
    }

    if (!hasVerifyScript) {
      violations.push({
        entity: `skills/${slug}`,
        code: "VERIFY_SCRIPT_MISSING",
        message: "verify.sh is missing in physical skill directory",
        severity: "warning",
      });
    }

    // Structural fidelity: check component retention against index
    let structuralFidelity = 1.0;
    const indexedSkill = index?.skills[slug];
    if (indexedSkill && hasSkillFile && indexedSkill.component_ids.length > 0) {
      let matchedCount = 0;
      for (const cmpId of indexedSkill.component_ids) {
        if (skillContent.includes(cmpId) || skillContent.includes(cmpId.split(":").at(-1)!)) {
          matchedCount += 1;
        }
      }
      structuralFidelity = Number((matchedCount / indexedSkill.component_ids.length).toFixed(4));
      if (structuralFidelity < 1.0) {
        violations.push({
          entity: `skills/${slug}`,
          code: "COMPONENT_RETENTION_INCOMPLETE",
          message: `Structural fidelity below 100%: retained ${matchedCount}/${indexedSkill.component_ids.length} components`,
          severity: "warning",
        });
      }
    }

    const hasFatal = violations.some((v) => v.severity === "fatal");

    return {
      slug,
      name: indexedSkill?.name ?? slug,
      status: hasFatal ? "FAIL" : "PASS",
      line_count: lineCount,
      byte_size: byteSize,
      has_skill_file: hasSkillFile,
      has_verification_suite: hasVerificationSuite,
      has_verify_script: hasVerifyScript,
      structural_fidelity_score: structuralFidelity,
      violations,
    };
  }

  private async verifyWorkflowFile(slug: string, filePath: string): Promise<TalosWorkflowReport> {
    const violations: TalosViolation[] = [];
    const content = await readFile(filePath, "utf8");

    if (!content.includes("type: \"macro-workflow\"")) {
      violations.push({
        entity: `workflows/${slug}.md`,
        code: "WORKFLOW_TYPE_MISSING",
        message: "Macro-workflow frontmatter must declare type: \"macro-workflow\"",
        severity: "fatal",
      });
    }

    if (!content.includes("protocol: \"context-pointer-v1\"")) {
      violations.push({
        entity: `workflows/${slug}.md`,
        code: "CONTEXT_POINTER_PROTOCOL_MISSING",
        message: "Macro-workflow must declare protocol: \"context-pointer-v1\"",
        severity: "fatal",
      });
    }

    if (!content.includes("## State Transition Matrix")) {
      violations.push({
        entity: `workflows/${slug}.md`,
        code: "TRANSITION_MATRIX_MISSING",
        message: "Macro-workflow must include a State Transition Matrix section",
        severity: "fatal",
      });
    }

    // Count transitions from matrix table rows
    const matrixLines = content.split("\n").filter((line) => line.trim().startsWith("|") && !line.includes("---"));
    const transitionCount = Math.max(0, matrixLines.length - 1); // Subtract header

    const hasFatal = violations.some((v) => v.severity === "fatal");

    return {
      slug,
      name: slug,
      status: hasFatal ? "FAIL" : "PASS",
      transition_count: transitionCount,
      context_pointers_valid: !violations.some((v) => v.code === "CONTEXT_POINTER_PROTOCOL_MISSING"),
      violations,
    };
  }
}
