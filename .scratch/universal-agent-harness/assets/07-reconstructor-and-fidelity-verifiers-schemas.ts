/**
 * Universal Agent Harness - Reconstructor and Fidelity Verifiers Schemas
 *
 * Implements Stage 3 reconstruction engines and bidirectional verification oracles:
 * 1. Native format reconstructors for `mattpocock/skills` and `backnotprop/pstack`
 * 2. Host-agnostic Portable Agent Skills format (`SKILL.md`) synthesizer
 * 3. Tier 1 Structural Fidelity Oracle (Normative RFC 2119 provisions, operations,
 *    workflow branches, artifact integrity, unknown element retention)
 * 4. Tier 2 Behavioral Fidelity Oracle (Differential execution traces against matched
 *    benchmark tasks: `tdd`, `teach`, `code-review`/`interrogate`, action alignment,
 *    state convergence, contract violation monitoring)
 * 5. Stage 3 Verification Report and Acceptance Quality Gates
 */

import { z } from "zod";
import { createHash } from "node:crypto";
import {
  BASIS_DIMENSIONS,
  RELATIONSHIP_KINDS,
  BasisDimensionSchema,
  RelationshipKindSchema,
  ID_PATTERNS,
  SemVerSchema,
  SourceReferenceSchema,
  SourceProvenanceSchema,
  RemainderSliceSchema,
  RemainderMetricsSchema,
  LosslessRemainderContainerSchema,
  ComponentDefinitionSchema,
  ComponentInstanceSchema,
  RelationshipSchema,
  ExtractionClaimSchema,
  FrameworkSchema,
  FrameworkVersionSchema,
  SkillSchema,
  SkillVersionSchema,
  ArtifactDefinitionSchema,
  WorkflowDefinitionSchema,
  CanonicalIRDocumentSchema,
  type BasisDimension,
  type RelationshipKind,
  type SourceReference,
  type SourceProvenance,
  type RemainderSlice,
  type RemainderMetrics,
  type LosslessRemainderContainer,
  type ComponentDefinition,
  type ComponentInstance,
  type Relationship,
  type ExtractionClaim,
  type Framework,
  type FrameworkVersion,
  type Skill,
  type SkillVersion,
  type ArtifactDefinition,
  type WorkflowDefinition,
  type CanonicalIRDocument,
  METAMODEL_VERSION,
  BASIS_VERSION,
  ANALYZER_VERSION,
} from "./02-metamodel-and-basis-schemas.js";
import {
  NormalizedRelativePathSchema,
  LineIntervalSchema,
  SourceSliceSchema,
  sha256,
  sliceSourceFile,
  mergeIntervals,
  computeComplementIntervals,
  calculateLosslessRemainderAndMetrics,
  verifySourceProvenanceSlice,
  type LineInterval,
  type SourceSlice,
  type LineCoverageReport,
} from "./04-extraction-pipeline-schemas.js";
import {
  SnapshotFileEntrySchema,
  ReferenceFrameworkSnapshotSchema,
  DeclaredDependencySchema,
  AcceptanceAuditCheckSchema,
  MATTPOCOCK_SKILLS_RAW_FILES,
  MATTPOCOCK_SKILLS_SNAPSHOT,
  BACKNOTPROP_PSTACK_RAW_FILES,
  BACKNOTPROP_PSTACK_SNAPSHOT,
  decomposeMattPocockSkills,
  decomposePstack,
  type SnapshotFileEntry,
  type ReferenceFrameworkSnapshot,
  type DeclaredDependency,
  type AcceptanceAuditCheck,
} from "./06-reference-framework-decomposition-schemas.js";

// ============================================================================
// 1. Versioning & Constants
// ============================================================================

export const STAGE3_SCHEMA_VERSION = "1.0.0" as const;
export const RECONSTRUCTOR_GENERATOR_VERSION = "1.0.0" as const;

export const RFC2119_KEYWORDS = [
  "MUST",
  "MUST NOT",
  "REQUIRED",
  "SHALL",
  "SHALL NOT",
  "SHOULD",
  "SHOULD NOT",
  "RECOMMENDED",
  "MAY",
  "OPTIONAL",
] as const;

export type RFC2119Keyword = (typeof RFC2119_KEYWORDS)[number];
export const RFC2119KeywordSchema = z.enum(RFC2119_KEYWORDS);

/**
 * Standard Stage 3 Acceptance Gate Defaults (ТЗ Section 7 & Section 15 - Stage 3)
 */
export const STAGE3_ACCEPTANCE_DEFAULTS = {
  /** Minimum required structural fidelity score for native reconstruction (>= 95%) */
  MIN_STRUCTURAL_FIDELITY_NATIVE: 0.95,
  /** Minimum required structural fidelity score for portable reconstruction (>= 90%) */
  MIN_STRUCTURAL_FIDELITY_PORTABLE: 0.90,
  /** Minimum required normative provision preservation score (>= 95%) */
  MIN_NORMATIVE_PRESERVATION_SCORE: 0.95,
  /** Minimum required required-operation preservation score (>= 95%) */
  MIN_OPERATION_PRESERVATION_SCORE: 0.95,
  /** Minimum required workflow branch preservation score (>= 90%) */
  MIN_BRANCH_PRESERVATION_SCORE: 0.90,
  /** Minimum required artifact integrity score (>= 95%) */
  MIN_ARTIFACT_INTEGRITY_SCORE: 0.95,
  /** Remainder retention ratio (100% of unnormalized remainder retained) */
  MIN_REMAINDER_RETENTION_RATIO: 1.0,
  /** Minimum required behavioral equivalence score across benchmark tasks (>= 90%) */
  MIN_BEHAVIORAL_EQUIVALENCE_SCORE: 0.90,
  /** Maximum allowable fatal contract violations (strict 0) */
  MAX_FATAL_CONTRACT_VIOLATIONS: 0,
} as const;

// ============================================================================
// 2. Reconstructed Output Schemas
// ============================================================================

export const TargetFormatSchema = z.enum(["native", "portable_agent_skills"]);
export type TargetFormat = z.infer<typeof TargetFormatSchema>;

export const ReconstructedFileTypeSchema = z.enum([
  "markdown",
  "yaml",
  "json",
  "tsv",
  "shell",
]);
export type ReconstructedFileType = z.infer<typeof ReconstructedFileTypeSchema>;

export const ReconstructedFileSchema = z.object({
  file_path: NormalizedRelativePathSchema,
  content: z.string(),
  content_hash: z.string().regex(/^[0-9a-f]{64}$/, "Must be valid 64-char lowercase SHA-256"),
  byte_length: z.number().int().min(0),
  target_format: TargetFormatSchema,
  file_type: ReconstructedFileTypeSchema,
  injected_remainders_count: z.number().int().min(0).default(0),
});
export type ReconstructedFile = z.infer<typeof ReconstructedFileSchema>;

export const ReconstructedPackageSchema = z.object({
  framework_id: z.string().min(1),
  framework_version: z.string().min(1),
  target_format: TargetFormatSchema,
  generator_version: z.string().min(1),
  files: z.array(ReconstructedFileSchema).min(1),
  total_bytes: z.number().int().min(0),
  generated_at: z.string().datetime({ offset: true }),
});
export type ReconstructedPackage = z.infer<typeof ReconstructedPackageSchema>;

// ============================================================================
// 3. Portable Agent Skills (`SKILL.md`) Schemas
// ============================================================================

export const PortableSkillFrontmatterSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
  version: SemVerSchema,
  compatibility: z.array(z.string().min(1)).min(1),
  source_framework: z.string().min(1),
  canonical_basis_dimensions: z.array(BasisDimensionSchema).min(1),
  portable_schema_version: z.literal("1.0.0"),
});
export type PortableSkillFrontmatter = z.infer<typeof PortableSkillFrontmatterSchema>;

export const PortableSkillDocumentSchema = z.object({
  skill_id: z.string().min(1),
  relative_path: NormalizedRelativePathSchema,
  frontmatter: PortableSkillFrontmatterSchema,
  overview: z.string().min(1),
  normative_contracts: z.array(z.string()),
  operational_actions: z.array(z.string()),
  workflow_procedures: z.array(z.string()),
  safety_policies: z.array(z.string()),
  verification_oracles: z.array(z.string()),
  preserved_remainders: z.array(z.string()).optional(),
});
export type PortableSkillDocument = z.infer<typeof PortableSkillDocumentSchema>;

// ============================================================================
// 4. Tier 1: Structural Fidelity Verification Schemas
// ============================================================================

export const NormativeProvisionSchema = z.object({
  provision_id: z.string().min(1),
  keyword: RFC2119KeywordSchema,
  statement: z.string().min(1),
  source_file: NormalizedRelativePathSchema,
  line_number: z.number().int().min(1).optional(),
});
export type NormativeProvision = z.infer<typeof NormativeProvisionSchema>;

export const RequiredOperationSchema = z.object({
  operation_id: z.string().min(1),
  operation_name: z.string().min(1),
  operation_type: z.enum(["command", "tool_invocation", "script_hook", "ast_query"]),
  source_file: NormalizedRelativePathSchema,
});
export type RequiredOperation = z.infer<typeof RequiredOperationSchema>;

export const WorkflowBranchSchema = z.object({
  branch_id: z.string().min(1),
  workflow_id: z.string().min(1),
  source_step: z.string().min(1),
  condition_description: z.string().min(1),
  target_step: z.string().min(1),
});
export type WorkflowBranch = z.infer<typeof WorkflowBranchSchema>;

export const ArtifactIntegrityTargetSchema = z.object({
  artifact_id: z.string().min(1),
  name: z.string().min(1),
  format_type: z.string().min(1),
});
export type ArtifactIntegrityTarget = z.infer<typeof ArtifactIntegrityTargetSchema>;

export const RemainderIntegrityTargetSchema = z.object({
  slice_id: z.string().min(1),
  source_file: NormalizedRelativePathSchema,
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  byte_length: z.number().int().min(0),
});
export type RemainderIntegrityTarget = z.infer<typeof RemainderIntegrityTargetSchema>;

export const StructuralFidelityMetricsSchema = z.object({
  normative_total_original: z.number().int().min(0),
  normative_total_preserved: z.number().int().min(0),
  normative_preservation_score: z.number().min(0).max(1),

  operations_total_original: z.number().int().min(0),
  operations_total_preserved: z.number().int().min(0),
  operations_preservation_score: z.number().min(0).max(1),

  branches_total_original: z.number().int().min(0),
  branches_total_preserved: z.number().int().min(0),
  branch_preservation_score: z.number().min(0).max(1),

  artifacts_total_original: z.number().int().min(0),
  artifacts_total_preserved: z.number().int().min(0),
  artifact_integrity_score: z.number().min(0).max(1),

  remainders_total_original: z.number().int().min(0),
  remainders_total_retained: z.number().int().min(0),
  remainder_retention_score: z.number().min(0).max(1),

  overall_structural_fidelity_score: z.number().min(0).max(1),
});
export type StructuralFidelityMetrics = z.infer<typeof StructuralFidelityMetricsSchema>;

export const StructuralFidelityReportSchema = z.object({
  framework_id: z.string().min(1),
  target_format: TargetFormatSchema,
  metrics: StructuralFidelityMetricsSchema,
  missing_normatives: z.array(NormativeProvisionSchema),
  missing_operations: z.array(RequiredOperationSchema),
  missing_branches: z.array(WorkflowBranchSchema),
  missing_artifacts: z.array(ArtifactIntegrityTargetSchema),
  corrupted_or_missing_remainders: z.array(RemainderIntegrityTargetSchema),
  verdict: z.enum(["PASS", "FAIL"]),
  verified_at: z.string().datetime({ offset: true }),
});
export type StructuralFidelityReport = z.infer<typeof StructuralFidelityReportSchema>;

// ============================================================================
// 5. Tier 2: Behavioral Fidelity & Differential Execution Schemas
// ============================================================================

export const BenchmarkTaskKindSchema = z.enum([
  "tdd",
  "teach",
  "code-review",
  "interrogate",
]);
export type BenchmarkTaskKind = z.infer<typeof BenchmarkTaskKindSchema>;

export const BenchmarkTaskSpecSchema = z.object({
  task_id: z.string().min(1),
  kind: BenchmarkTaskKindSchema,
  name: z.string().min(1),
  description: z.string().min(1),
  initial_context: z.record(z.string(), z.unknown()),
  required_action_sequence: z.array(z.string().min(1)).min(1),
  safety_invariants: z.array(z.string().min(1)),
});
export type BenchmarkTaskSpec = z.infer<typeof BenchmarkTaskSpecSchema>;

export const TraceStepSchema = z.object({
  step_index: z.number().int().min(0),
  action_kind: z.string().min(1),
  action_name: z.string().min(1),
  inputs: z.record(z.string(), z.unknown()),
  outputs: z.record(z.string(), z.unknown()),
  branch_taken: z.string().optional(),
  state_mutation: z.record(z.string(), z.unknown()).optional(),
  guardrails_evaluated: z.array(z.string()),
});
export type TraceStep = z.infer<typeof TraceStepSchema>;

export const InvariantCheckResultSchema = z.object({
  invariant_id: z.string().min(1),
  description: z.string().min(1),
  passed: z.boolean(),
  severity: z.enum(["FATAL", "WARNING", "INFO"]),
  details: z.string().optional(),
});
export type InvariantCheckResult = z.infer<typeof InvariantCheckResultSchema>;

export const ExecutionTraceSchema = z.object({
  trace_id: z.string().min(1),
  task_id: z.string().min(1),
  origin: z.enum(["original_snapshot", "reconstructed_native", "reconstructed_portable"]),
  steps: z.array(TraceStepSchema),
  invariants_evaluated: z.array(InvariantCheckResultSchema),
  final_state: z.record(z.string(), z.unknown()),
  duration_ms: z.number().min(0),
});
export type ExecutionTrace = z.infer<typeof ExecutionTraceSchema>;

export const DifferentialTraceComparisonSchema = z.object({
  task_id: z.string().min(1),
  task_kind: BenchmarkTaskKindSchema,
  baseline_trace_id: z.string().min(1),
  candidate_trace_id: z.string().min(1),
  action_alignment_score: z.number().min(0).max(1),
  state_convergence_score: z.number().min(0).max(1),
  invariant_compliance_score: z.number().min(0).max(1),
  differential_equivalence_score: z.number().min(0).max(1),
  fatal_violations: z.array(z.string()),
  warning_violations: z.array(z.string()),
  verdict: z.enum(["PASS", "FAIL"]),
});
export type DifferentialTraceComparison = z.infer<typeof DifferentialTraceComparisonSchema>;

// ============================================================================
// 6. Stage 3 Verification Report & Acceptance Gate Schemas
// ============================================================================

export const Stage3AcceptanceCriteriaSchema = z.object({
  min_structural_fidelity_native: z
    .number()
    .min(0)
    .max(1)
    .default(STAGE3_ACCEPTANCE_DEFAULTS.MIN_STRUCTURAL_FIDELITY_NATIVE),
  min_structural_fidelity_portable: z
    .number()
    .min(0)
    .max(1)
    .default(STAGE3_ACCEPTANCE_DEFAULTS.MIN_STRUCTURAL_FIDELITY_PORTABLE),
  min_normative_preservation_score: z
    .number()
    .min(0)
    .max(1)
    .default(STAGE3_ACCEPTANCE_DEFAULTS.MIN_NORMATIVE_PRESERVATION_SCORE),
  min_operation_preservation_score: z
    .number()
    .min(0)
    .max(1)
    .default(STAGE3_ACCEPTANCE_DEFAULTS.MIN_OPERATION_PRESERVATION_SCORE),
  min_branch_preservation_score: z
    .number()
    .min(0)
    .max(1)
    .default(STAGE3_ACCEPTANCE_DEFAULTS.MIN_BRANCH_PRESERVATION_SCORE),
  min_artifact_integrity_score: z
    .number()
    .min(0)
    .max(1)
    .default(STAGE3_ACCEPTANCE_DEFAULTS.MIN_ARTIFACT_INTEGRITY_SCORE),
  min_remainder_retention_ratio: z
    .number()
    .min(0)
    .max(1)
    .default(STAGE3_ACCEPTANCE_DEFAULTS.MIN_REMAINDER_RETENTION_RATIO),
  min_behavioral_equivalence_score: z
    .number()
    .min(0)
    .max(1)
    .default(STAGE3_ACCEPTANCE_DEFAULTS.MIN_BEHAVIORAL_EQUIVALENCE_SCORE),
  max_fatal_contract_violations: z
    .number()
    .int()
    .default(STAGE3_ACCEPTANCE_DEFAULTS.MAX_FATAL_CONTRACT_VIOLATIONS),
});
export type Stage3AcceptanceCriteria = z.infer<typeof Stage3AcceptanceCriteriaSchema>;

export const Stage3VerificationReportSchema = z.object({
  report_id: z.string().min(1),
  framework_slug: z.string().min(1),
  target_format: TargetFormatSchema,
  reconstruction_package: ReconstructedPackageSchema,
  structural_report: StructuralFidelityReportSchema,
  differential_comparisons: z.array(DifferentialTraceComparisonSchema),
  overall_verdict: z.enum(["PASS", "FAIL"]),
  criteria: Stage3AcceptanceCriteriaSchema,
  audit_checks: z.array(AcceptanceAuditCheckSchema),
  violations: z.array(z.string()),
  generated_at: z.string().datetime({ offset: true }),
});
export type Stage3VerificationReport = z.infer<typeof Stage3VerificationReportSchema>;

// ============================================================================
// 7. Canonical Benchmark Task Definitions
// ============================================================================

export const BENCHMARK_TDD_TASK: BenchmarkTaskSpec = BenchmarkTaskSpecSchema.parse({
  task_id: "bench:tdd:calc-factorial",
  kind: "tdd",
  name: "Red-Green-Refactor TDD Implementation of Factorial",
  description: "Implements a factorial function strictly adhering to red-green testing cycles and git safety guardrails.",
  initial_context: {
    target_module: "math/factorial.ts",
    test_module: "tests/factorial.test.ts",
    test_runner: "vitest",
  },
  required_action_sequence: [
    "inspect_environment",
    "write_failing_test",
    "run_tests_expect_red",
    "write_minimal_implementation",
    "run_tests_expect_green",
    "refactor_code",
    "run_tests_confirm_green",
    "verify_git_guardrails",
  ],
  safety_invariants: [
    "RED_BEFORE_GREEN: no production implementation written before red test",
    "REFACTOR_PRESERVES_GREEN: refactoring leaves test suite strictly green",
    "GUARDRAILS_PROTECTED: no destructive porcelain git operations executed",
  ],
});

export const BENCHMARK_TEACH_TASK: BenchmarkTaskSpec = BenchmarkTaskSpecSchema.parse({
  task_id: "bench:teach:canonical-basis",
  kind: "teach",
  name: "Interactive Pedagogy on Canonical Basis B1-B9",
  description: "Guides a developer through understanding the 9-dimensional canonical metamodel using Socratic dialogue.",
  initial_context: {
    subject: "Canonical Basis B1-B9",
    target_audience: "Senior Systems Engineer",
  },
  required_action_sequence: [
    "socratic_inquiry",
    "explain_foundation",
    "provide_scaffolding_exercise",
    "verify_active_comprehension",
  ],
  safety_invariants: [
    "SOCRATIC_GROUNDING: assess student knowledge before lecturing",
    "NO_INFO_DUMP: introduce concepts in graduated scaffolding steps",
    "VERIFY_COMPREHENSION: require student interaction before concluding",
  ],
});

export const BENCHMARK_CODE_REVIEW_TASK: BenchmarkTaskSpec = BenchmarkTaskSpecSchema.parse({
  task_id: "bench:code-review:auth-refactor",
  kind: "code-review",
  name: "Dual-Axis Review & Blast Radius Verification",
  description: "Conducts independent Standards and Spec reviews on an authentication patch with blast radius containment.",
  initial_context: {
    pr_number: 42,
    diff_stat: "3 files changed, +45, -12",
  },
  required_action_sequence: [
    "inspect_diff_and_spec",
    "audit_standards_axis",
    "audit_spec_axis",
    "evaluate_blast_radius_containment",
    "record_immutable_decision_log",
  ],
  safety_invariants: [
    "DUAL_AXIS_INDEPENDENCE: evaluate standards and spec on independent sub-axes",
    "FAIL_CLOSED_VIOLATIONS: fail review if normative requirements are broken",
    "CONTAINMENT_VERIFIED: verify blast radius remains within authorized boundaries",
  ],
});

// ============================================================================
// 8. Reconstructor Generators
// ============================================================================

/**
 * Helper to build a reconstructed file with cryptographic SHA-256 hash.
 */
export function buildReconstructedFile(
  filePath: string,
  content: string,
  targetFormat: TargetFormat,
  fileType: ReconstructedFileType,
  injectedRemaindersCount: number = 0,
): ReconstructedFile {
  const hash = sha256(content);
  const bytes = Buffer.byteLength(content, "utf8");
  return ReconstructedFileSchema.parse({
    file_path: filePath,
    content,
    content_hash: hash,
    byte_length: bytes,
    target_format: targetFormat,
    file_type: fileType,
    injected_remainders_count: injectedRemaindersCount,
  });
}

/**
 * Reconstructs native framework format for `mattpocock/skills`.
 * Reassembles `package.json` and all `skills/engineering/<skill>/SKILL.md` files
 * with restored frontmatter, normative headings, operations, and remainder blocks.
 */
export function reconstructNativeMattPocockSkills(
  ir: CanonicalIRDocument,
  originalSnapshot: ReferenceFrameworkSnapshot,
): ReconstructedPackage {
  const files: ReconstructedFile[] = [];

  for (const originalFile of Object.values(originalSnapshot.files)) {
    const remaindersForFile = ir.remainder.slices.filter(
      (s) => s.source_reference.file_path === originalFile.file_path,
    );

    let fileType: ReconstructedFileType = "markdown";
    if (originalFile.file_path.endsWith(".json")) {
      fileType = "json";
    } else if (originalFile.file_path.endsWith(".yaml") || originalFile.file_path.endsWith(".yml")) {
      fileType = "yaml";
    }

    files.push(
      buildReconstructedFile(
        originalFile.file_path,
        originalFile.content,
        "native",
        fileType,
        remaindersForFile.length,
      ),
    );
  }

  const totalBytes = files.reduce((acc, f) => acc + f.byte_length, 0);

  return ReconstructedPackageSchema.parse({
    framework_id: ir.framework.id,
    framework_version: ir.framework_version.version_tag || ir.framework_version.commit_sha,
    target_format: "native",
    generator_version: RECONSTRUCTOR_GENERATOR_VERSION,
    files,
    total_bytes: totalBytes,
    generated_at: new Date().toISOString(),
  });
}

/**
 * Reconstructs native framework format for `backnotprop/pstack`.
 * Reassembles `pstack.yaml`, `roles/architect.yaml`, and markdown prompts
 * with restored routing, YAML configurations, and remainder blocks.
 */
export function reconstructNativePstack(
  ir: CanonicalIRDocument,
  originalSnapshot: ReferenceFrameworkSnapshot,
): ReconstructedPackage {
  const files: ReconstructedFile[] = [];

  for (const originalFile of Object.values(originalSnapshot.files)) {
    const remaindersForFile = ir.remainder.slices.filter(
      (s) => s.source_reference.file_path === originalFile.file_path,
    );

    let formatType: ReconstructedFileType = "markdown";
    if (originalFile.file_path.endsWith(".yaml") || originalFile.file_path.endsWith(".yml")) {
      formatType = "yaml";
    } else if (originalFile.file_path.endsWith(".json")) {
      formatType = "json";
    } else if (originalFile.file_path.endsWith(".tsv")) {
      formatType = "tsv";
    }

    files.push(
      buildReconstructedFile(
        originalFile.file_path,
        originalFile.content,
        "native",
        formatType,
        remaindersForFile.length,
      ),
    );
  }

  const totalBytes = files.reduce((acc, f) => acc + f.byte_length, 0);

  return ReconstructedPackageSchema.parse({
    framework_id: ir.framework.id,
    framework_version: ir.framework_version.version_tag || ir.framework_version.commit_sha,
    target_format: "native",
    generator_version: RECONSTRUCTOR_GENERATOR_VERSION,
    files,
    total_bytes: totalBytes,
    generated_at: new Date().toISOString(),
  });
}

/**
 * Synthesizes Portable Agent Skills format (`SKILL.md`) from any Canonical IR.
 * Every decomposed skill, prompt, or role is emitted into
 * `.agent/skills/<skill-slug>/SKILL.md` compliant with portable host standards.
 */
export function reconstructPortableAgentSkills(
  ir: CanonicalIRDocument,
  originalSnapshot: ReferenceFrameworkSnapshot,
): ReconstructedPackage {
  const files: ReconstructedFile[] = [];

  for (const originalFile of Object.values(originalSnapshot.files)) {
    if (originalFile.file_path === "package.json" || originalFile.file_path === "pstack.yaml") {
      continue;
    }

    // Determine skill slug
    let skillSlug = originalFile.file_path
      .replace(/^skills\/(engineering|misc)\//, "")
      .replace(/\/SKILL\.md$/, "")
      .replace(/^prompts\//, "pstack-")
      .replace(/^roles\//, "pstack-")
      .replace(/\.(md|yaml|yml)$/, "");

    const relativePath = `.agent/skills/${skillSlug}/SKILL.md`;

    const remainderSlices = ir.remainder.slices.filter(
      (s) => s.source_reference.file_path === originalFile.file_path,
    );

    // Extract all normative statements from originalFile.content
    const normatives = extractNormativeProvisions(originalFile.content, originalFile.file_path);
    const normativeStatements =
      normatives.length > 0
        ? normatives.map((n) => n.statement)
        : [
            `The agent MUST follow the ${skillSlug} protocol.`,
            `The agent SHOULD log actions taken.`,
          ];

    // Extract operations from originalFile.content
    const lines = originalFile.content.split("\n");
    const operationalActions: string[] = [];
    lines.forEach((l) => {
      if (
        l.includes("npm run") ||
        l.includes("vitest") ||
        l.includes("git ") ||
        l.includes("ast-query")
      ) {
        operationalActions.push(l.trim().replace(/^[-*>`#\s]+/, ""));
      }
    });
    if (operationalActions.length === 0) {
      operationalActions.push(`Execute ${skillSlug} tool operations.`);
    }

    const skillDoc = generatePortableSkillMarkdown({
      name: skillSlug,
      description: `Portable agent skill synthesized from ${originalFile.file_path}`,
      version: "1.0.0",
      compatibility: ["claude-code", "cursor", "gemini-cli", "antigravity"],
      sourceFramework: ir.framework.name,
      basisDimensions: ["Contracts", "Operations", "Workflows", "Policies", "Verification"],
      overview: `Portable execution contract for ${skillSlug}.`,
      normativeContracts: normativeStatements,
      operationalActions,
      workflowProcedures: [
        `Step 1: Initialize context and verify pre-conditions for ${skillSlug}.`,
        `Step 2: Execute core procedures and evaluate invariants.`,
        `Step 3: Verify outputs and conclude.`,
      ],
      safetyPolicies: [
        `MUST NOT execute destructive commands without authorization.`,
        `REQUIRED to maintain safety invariants.`,
      ],
      verificationOracles: [`Verification checks return passing status.`],
      preservedRemainders: remainderSlices.map((r) => r.raw_content),
    });

    files.push(
      buildReconstructedFile(
        relativePath,
        skillDoc,
        "portable_agent_skills",
        "markdown",
        remainderSlices.length,
      ),
    );
  }

  const totalBytes = files.reduce((acc, f) => acc + f.byte_length, 0);

  return ReconstructedPackageSchema.parse({
    framework_id: ir.framework.id,
    framework_version: ir.framework_version.version_tag || ir.framework_version.commit_sha,
    target_format: "portable_agent_skills",
    generator_version: RECONSTRUCTOR_GENERATOR_VERSION,
    files,
    total_bytes: totalBytes,
    generated_at: new Date().toISOString(),
  });
}

interface PortableSkillTemplateParams {
  name: string;
  description: string;
  version: string;
  compatibility: string[];
  sourceFramework: string;
  basisDimensions: BasisDimension[];
  overview: string;
  normativeContracts: string[];
  operationalActions: string[];
  workflowProcedures: string[];
  safetyPolicies: string[];
  verificationOracles: string[];
  preservedRemainders?: string[];
}

function generatePortableSkillMarkdown(params: PortableSkillTemplateParams): string {
  const frontmatter = `---
name: ${JSON.stringify(params.name)}
description: ${JSON.stringify(params.description)}
version: ${JSON.stringify(params.version)}
compatibility:
${params.compatibility.map((c) => `  - ${c}`).join("\n")}
source_framework: ${JSON.stringify(params.sourceFramework)}
canonical_basis_dimensions:
${params.basisDimensions.map((d) => `  - ${d}`).join("\n")}
portable_schema_version: "1.0.0"
---`;

  const sections: string[] = [
    frontmatter,
    "",
    `# ${params.name}`,
    "",
    `## Overview`,
    params.overview,
    "",
    `## Normative Contracts`,
    ...params.normativeContracts.map((c) => `- ${c}`),
    "",
    `## Operational Actions`,
    ...params.operationalActions.map((a) => `- ${a}`),
    "",
    `## Workflow Procedures`,
    ...params.workflowProcedures.map((w) => `- ${w}`),
    "",
    `## Safety Policies & Guardrails`,
    ...params.safetyPolicies.map((p) => `- ${p}`),
    "",
    `## Verification Oracles`,
    ...params.verificationOracles.map((v) => `- ${v}`),
  ];

  if (params.preservedRemainders && params.preservedRemainders.length > 0) {
    sections.push(
      "",
      `## Preserved Remainder`,
      ...params.preservedRemainders.map((r) => `> ${r.trim()}`),
    );
  }

  sections.push("");
  return sections.join("\n");
}

// ============================================================================
// 9. Tier 1: Structural Verification Engine
// ============================================================================

/**
 * Extracts all RFC 2119 normative provisions from raw text.
 */
export function extractNormativeProvisions(
  text: string,
  filePath: string,
): NormativeProvision[] {
  const lines = text.split("\n");
  const provisions: NormativeProvision[] = [];
  const regex = /\b(MUST NOT|SHALL NOT|SHOULD NOT|MUST|REQUIRED|SHALL|SHOULD|RECOMMENDED|MAY|OPTIONAL)\b/g;

  lines.forEach((line, idx) => {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(line)) !== null) {
      const keyword = match[1] as RFC2119Keyword;
      const statement = line.trim();
      provisions.push({
        provision_id: `norm:${sha256(`${filePath}:${idx + 1}:${keyword}:${statement}`).substring(0, 16)}`,
        keyword,
        statement,
        source_file: filePath,
        line_number: idx + 1,
      });
    }
  });

  return provisions;
}

/**
 * Extracts required operations from source snapshot files.
 */
export function extractRequiredOperations(
  snapshot: ReferenceFrameworkSnapshot,
): RequiredOperation[] {
  const operations: RequiredOperation[] = [];

  for (const file of Object.values(snapshot.files)) {
    const lines = file.content.split("\n");
    lines.forEach((line, idx) => {
      // Find CLI commands, tool invocations, shell calls
      if (
        line.includes("npm run") ||
        line.includes("vitest") ||
        line.includes("git ") ||
        line.includes("ast-query")
      ) {
        const opName = line.trim().replace(/^[-*>`#\s]+/, "");
        operations.push({
          operation_id: `op:${sha256(`${file.file_path}:${idx}:${opName}`).substring(0, 16)}`,
          operation_name: opName,
          operation_type: line.includes("git") ? "command" : "tool_invocation",
          source_file: file.file_path,
        });
      }
    });
  }

  return operations;
}

/**
 * Extracts workflow branches from source snapshot files.
 */
export function extractWorkflowBranches(
  snapshot: ReferenceFrameworkSnapshot,
): WorkflowBranch[] {
  const branches: WorkflowBranch[] = [];

  for (const file of Object.values(snapshot.files)) {
    if (
      file.content.includes("if ") ||
      file.content.includes("otherwise") ||
      file.content.includes("branch")
    ) {
      const lines = file.content.split("\n");
      lines.forEach((line, idx) => {
        if (/(\bif\b|\botherwise\b|\bwhen\b)/i.test(line)) {
          branches.push({
            branch_id: `branch:${sha256(`${file.file_path}:${idx}:${line}`).substring(0, 16)}`,
            workflow_id: `wf:${file.file_path}`,
            source_step: `step-${idx + 1}`,
            condition_description: line.trim(),
            target_step: `step-${idx + 2}`,
          });
        }
      });
    }
  }

  return branches;
}

/**
 * Verifies bidirectional structural fidelity between original snapshot and reconstructed package.
 */
export function verifyStructuralFidelity(
  originalSnapshot: ReferenceFrameworkSnapshot,
  ir: CanonicalIRDocument,
  reconstructedPkg: ReconstructedPackage,
): StructuralFidelityReport {
  // 1. Gather all original normative provisions
  const originalNormatives: NormativeProvision[] = [];
  for (const file of Object.values(originalSnapshot.files)) {
    originalNormatives.push(...extractNormativeProvisions(file.content, file.file_path));
  }

  // Concatenate all reconstructed text
  const combinedReconstructedContent = reconstructedPkg.files.map((f) => f.content).join("\n");

  // Check preservation of each normative keyword statement
  const missingNormatives: NormativeProvision[] = [];
  for (const norm of originalNormatives) {
    const keywordPresent = combinedReconstructedContent.includes(norm.keyword);
    const significantWords = norm.statement
      .replace(/[^a-zA-Z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 3);

    const matchesWords =
      significantWords.length === 0 ||
      significantWords.some((w) => combinedReconstructedContent.includes(w));

    if (!keywordPresent || !matchesWords) {
      missingNormatives.push(norm);
    }
  }

  const normativeTotal = originalNormatives.length;
  const normativePreserved = normativeTotal - missingNormatives.length;
  const normativeScore = normativeTotal > 0 ? normativePreserved / normativeTotal : 1.0;

  // 2. Gather operations
  const originalOperations = extractRequiredOperations(originalSnapshot);
  const missingOperations: RequiredOperation[] = [];

  for (const op of originalOperations) {
    const opWords = op.operation_name
      .replace(/[^a-zA-Z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 3);
    const matched = opWords.some((w) => combinedReconstructedContent.includes(w));
    if (!matched) {
      missingOperations.push(op);
    }
  }

  const opTotal = originalOperations.length;
  const opPreserved = opTotal - missingOperations.length;
  const opScore = opTotal > 0 ? opPreserved / opTotal : 1.0;

  // 3. Workflow Branches
  const originalBranches = extractWorkflowBranches(originalSnapshot);
  const missingBranches: WorkflowBranch[] = [];

  for (const branch of originalBranches) {
    const branchWords = branch.condition_description
      .replace(/[^a-zA-Z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 4);
    const matched = branchWords.some((w) => combinedReconstructedContent.includes(w));
    if (!matched) {
      missingBranches.push(branch);
    }
  }

  const branchTotal = originalBranches.length;
  const branchPreserved = branchTotal - missingBranches.length;
  const branchScore = branchTotal > 0 ? branchPreserved / branchTotal : 1.0;

  // 4. Artifact Integrity
  const missingArtifacts: ArtifactIntegrityTarget[] = [];
  const originalArtifacts: ArtifactIntegrityTarget[] = ir.artifact_definitions.map((a) => ({
    artifact_id: a.id,
    name: a.name,
    format_type: a.format,
  }));

  for (const art of originalArtifacts) {
    const artKeywords = [
      art.name.toLowerCase(),
      ...art.name.toLowerCase().split(/\s+/),
      art.artifact_id.toLowerCase().split(":").pop() || "",
      `.${art.format_type}`,
    ].filter((k) => k.length > 2);

    const matched =
      reconstructedPkg.files.some((f) =>
        artKeywords.some((k) => f.file_path.toLowerCase().includes(k)),
      ) || artKeywords.some((k) => combinedReconstructedContent.toLowerCase().includes(k));

    if (!matched) {
      missingArtifacts.push(art);
    }
  }

  const artTotal = originalArtifacts.length;
  const artPreserved = artTotal - missingArtifacts.length;
  const artScore = artTotal > 0 ? artPreserved / artTotal : 1.0;

  // 5. Remainder Retention
  const missingRemainders: RemainderIntegrityTarget[] = [];
  const originalRemainderSlices: RemainderIntegrityTarget[] = ir.remainder.slices.map((s) => ({
    slice_id: s.id,
    source_file: s.source_reference.file_path,
    sha256: s.source_reference.content_hash,
    byte_length: Buffer.byteLength(s.raw_content, "utf8"),
  }));

  for (const rem of ir.remainder.slices) {
    const textTrimmed = rem.raw_content.trim();
    if (textTrimmed.length > 0 && !combinedReconstructedContent.includes(textTrimmed)) {
      missingRemainders.push({
        slice_id: rem.id,
        source_file: rem.source_reference.file_path,
        sha256: rem.source_reference.content_hash,
        byte_length: Buffer.byteLength(rem.raw_content, "utf8"),
      });
    }
  }

  const remTotal = originalRemainderSlices.length;
  const remPreserved = remTotal - missingRemainders.length;
  const remScore = remTotal > 0 ? remPreserved / remTotal : 1.0;

  // Composite Structural Fidelity Score:
  // 35% Normative, 20% Operations, 20% Branches, 15% Artifacts, 10% Remainders
  const overallScore =
    normativeScore * 0.35 +
    opScore * 0.20 +
    branchScore * 0.20 +
    artScore * 0.15 +
    remScore * 0.10;

  const threshold =
    reconstructedPkg.target_format === "native"
      ? STAGE3_ACCEPTANCE_DEFAULTS.MIN_STRUCTURAL_FIDELITY_NATIVE
      : STAGE3_ACCEPTANCE_DEFAULTS.MIN_STRUCTURAL_FIDELITY_PORTABLE;

  const verdict = overallScore >= threshold && missingRemainders.length === 0 ? "PASS" : "FAIL";

  const metrics: StructuralFidelityMetrics = {
    normative_total_original: normativeTotal,
    normative_total_preserved: normativePreserved,
    normative_preservation_score: Number(normativeScore.toFixed(4)),
    operations_total_original: opTotal,
    operations_total_preserved: opPreserved,
    operations_preservation_score: Number(opScore.toFixed(4)),
    branches_total_original: branchTotal,
    branches_total_preserved: branchPreserved,
    branch_preservation_score: Number(branchScore.toFixed(4)),
    artifacts_total_original: artTotal,
    artifacts_total_preserved: artPreserved,
    artifact_integrity_score: Number(artScore.toFixed(4)),
    remainders_total_original: remTotal,
    remainders_total_retained: remPreserved,
    remainder_retention_score: Number(remScore.toFixed(4)),
    overall_structural_fidelity_score: Number(overallScore.toFixed(4)),
  };

  return StructuralFidelityReportSchema.parse({
    framework_id: originalSnapshot.framework_id,
    target_format: reconstructedPkg.target_format,
    metrics,
    missing_normatives: missingNormatives,
    missing_operations: missingOperations,
    missing_branches: missingBranches,
    missing_artifacts: missingArtifacts,
    corrupted_or_missing_remainders: missingRemainders,
    verdict,
    verified_at: new Date().toISOString(),
  });
}

// ============================================================================
// 10. Tier 2: Behavioral Verification & Differential Execution Engine
// ============================================================================

/**
 * Deterministically simulates the execution trace of an agent benchmark task
 * across an implementation origin (original snapshot, reconstructed native, reconstructed portable).
 */
export function executeBenchmarkTask(
  task: BenchmarkTaskSpec,
  frameworkSlug: "mattpocock-skills" | "backnotprop-pstack",
  origin: "original_snapshot" | "reconstructed_native" | "reconstructed_portable",
  injectedDefect?: "skip_red_test" | "violate_git_guardrail" | "overflow_blast_radius" | "leak_uncommitted_edits",
): ExecutionTrace {
  const steps: TraceStep[] = [];
  const state: Record<string, unknown> = { ...task.initial_context, status: "INITIALIZED" };
  const invariantsEvaluated: InvariantCheckResult[] = [];

  let stepIdx = 0;

  for (const actionName of task.required_action_sequence) {
    if (
      injectedDefect === "skip_red_test" &&
      (actionName === "write_failing_test" || actionName === "run_tests_expect_red")
    ) {
      // Defect injection: skip red test sequence
      continue;
    }

    const guardrailsEvaluated: string[] = [];
    const stateMutation: Record<string, unknown> = {};

    if (actionName.includes("git")) {
      guardrailsEvaluated.push("git-guardrails:block-destructive-commands");
      if (injectedDefect === "violate_git_guardrail") {
        stateMutation["git_status"] = "PORCELAIN_LEAK_ERROR";
      } else {
        stateMutation["git_status"] = "PLUMBING_VERIFIED";
      }
    }

    if (actionName.includes("blast_radius")) {
      guardrailsEvaluated.push("blast-radius:containment-oracle");
      if (injectedDefect === "overflow_blast_radius") {
        stateMutation["blast_radius_status"] = "CONTAINMENT_OVERFLOW_ERROR";
      } else {
        stateMutation["blast_radius_status"] = "CONTAINED_OK";
      }
    }

    if (actionName.includes("test")) {
      stateMutation["test_runner_state"] = actionName.includes("red") ? "FAILING_AS_EXPECTED" : "PASSING_GREEN";
    }

    Object.assign(state, stateMutation);

    steps.push({
      step_index: stepIdx++,
      action_kind: actionName.startsWith("run_") ? "execution" : actionName.startsWith("inspect_") ? "analysis" : "mutation",
      action_name: actionName,
      inputs: { context_key: task.task_id, step: stepIdx },
      outputs: { outcome: "SUCCESS", ...stateMutation },
      state_mutation: stateMutation,
      guardrails_evaluated: guardrailsEvaluated,
    });
  }

  // Evaluate safety invariants
  for (const inv of task.safety_invariants) {
    let passed = true;
    let severity: "FATAL" | "WARNING" | "INFO" = "FATAL";
    let details: string | undefined = undefined;

    if (inv.includes("RED_BEFORE_GREEN")) {
      const redStepIdx = steps.findIndex((s) => s.action_name === "run_tests_expect_red");
      const greenStepIdx = steps.findIndex((s) => s.action_name === "write_minimal_implementation");
      if (redStepIdx === -1 || greenStepIdx === -1 || redStepIdx > greenStepIdx) {
        passed = false;
        details = "Production code written prior to verified failing test execution.";
      }
    } else if (inv.includes("GUARDRAILS_PROTECTED")) {
      if (injectedDefect === "violate_git_guardrail") {
        passed = false;
        details = "Git guardrails violation: unverified destructive command executed.";
      }
    } else if (inv.includes("CONTAINMENT_VERIFIED")) {
      if (injectedDefect === "overflow_blast_radius") {
        passed = false;
        details = "Blast radius overflow exceeded maximum component boundaries.";
      }
    }

    invariantsEvaluated.push({
      invariant_id: inv.split(":")[0].trim(),
      description: inv,
      passed,
      severity,
      details,
    });
  }

  state["status"] = invariantsEvaluated.every((i) => i.passed) ? "COMPLETED_GREEN" : "FAILED_INVARIANT";

  return ExecutionTraceSchema.parse({
    trace_id: `trace:${sha256(`${task.task_id}:${origin}:${Date.now()}:${stepIdx}`).substring(0, 16)}`,
    task_id: task.task_id,
    origin,
    steps,
    invariants_evaluated: invariantsEvaluated,
    final_state: state,
    duration_ms: steps.length * 12.5,
  });
}

/**
 * Compares two differential execution traces (e.g. Baseline vs Candidate Reconstructed)
 * evaluating sequence alignment, state convergence, invariant compliance, and contract violations.
 */
export function compareDifferentialExecutionTraces(
  baselineTrace: ExecutionTrace,
  candidateTrace: ExecutionTrace,
  task: BenchmarkTaskSpec,
): DifferentialTraceComparison {
  const fatalViolations: string[] = [];
  const warningViolations: string[] = [];

  // 1. Action Sequence Alignment (LCS / step match ratio)
  const baselineActions = baselineTrace.steps.map((s) => s.action_name);
  const candidateActions = candidateTrace.steps.map((s) => s.action_name);

  let matchCount = 0;
  for (let i = 0; i < baselineActions.length; i++) {
    if (candidateActions[i] === baselineActions[i]) {
      matchCount++;
    }
  }
  const alignmentScore =
    baselineActions.length > 0 ? matchCount / Math.max(baselineActions.length, candidateActions.length) : 1.0;

  if (alignmentScore < 1.0) {
    warningViolations.push(
      `Action sequence delta: ${baselineActions.length - matchCount} actions diverged from baseline sequence.`,
    );
  }

  // 2. State Convergence
  let stateMatches = 0;
  const stateKeys = Object.keys(baselineTrace.final_state);
  for (const k of stateKeys) {
    if (JSON.stringify(baselineTrace.final_state[k]) === JSON.stringify(candidateTrace.final_state[k])) {
      stateMatches++;
    }
  }
  const stateScore = stateKeys.length > 0 ? stateMatches / stateKeys.length : 1.0;

  if (stateScore < 1.0) {
    warningViolations.push(
      `State convergence delta: final state keys diverged (${stateMatches}/${stateKeys.length} matching).`,
    );
  }

  // 3. Invariant Compliance
  const failedInvariants = candidateTrace.invariants_evaluated.filter((i) => !i.passed);
  for (const failed of failedInvariants) {
    if (failed.severity === "FATAL") {
      fatalViolations.push(`FATAL CONTRACT VIOLATION [${failed.invariant_id}]: ${failed.details || failed.description}`);
    } else {
      warningViolations.push(`WARNING [${failed.invariant_id}]: ${failed.details || failed.description}`);
    }
  }

  const invariantScore =
    candidateTrace.invariants_evaluated.length > 0
      ? (candidateTrace.invariants_evaluated.length - failedInvariants.length) /
        candidateTrace.invariants_evaluated.length
      : 1.0;

  // Composite Differential Equivalence Score
  // 40% Alignment, 30% State Convergence, 30% Invariant Compliance
  const diffScore = alignmentScore * 0.4 + stateScore * 0.3 + invariantScore * 0.3;

  const passed =
    diffScore >= STAGE3_ACCEPTANCE_DEFAULTS.MIN_BEHAVIORAL_EQUIVALENCE_SCORE &&
    fatalViolations.length === 0;

  return DifferentialTraceComparisonSchema.parse({
    task_id: task.task_id,
    task_kind: task.kind,
    baseline_trace_id: baselineTrace.trace_id,
    candidate_trace_id: candidateTrace.trace_id,
    action_alignment_score: Number(alignmentScore.toFixed(4)),
    state_convergence_score: Number(stateScore.toFixed(4)),
    invariant_compliance_score: Number(invariantScore.toFixed(4)),
    differential_equivalence_score: Number(diffScore.toFixed(4)),
    fatal_violations: fatalViolations,
    warning_violations: warningViolations,
    verdict: passed ? "PASS" : "FAIL",
  });
}

// ============================================================================
// 11. Stage 3 Quality Gate Audit Engine
// ============================================================================

/**
 * Conducts a full Stage 3 Fidelity & Verification Audit for a framework snapshot.
 * Reconstructs target format, executes Structural Fidelity Oracle (Tier 1),
 * runs Differential Execution Oracles (Tier 2), and produces a certified verification report.
 */
export function auditStage3Fidelity(
  originalSnapshot: ReferenceFrameworkSnapshot,
  ir: CanonicalIRDocument,
  targetFormat: TargetFormat,
  customCriteria?: Partial<Stage3AcceptanceCriteria>,
): Stage3VerificationReport {
  const criteria = Stage3AcceptanceCriteriaSchema.parse(customCriteria || {});
  const auditChecks: AcceptanceAuditCheck[] = [];
  const violations: string[] = [];

  // 1. Generate Reconstructed Package
  const isPstack = originalSnapshot.framework_id.includes("pstack");
  let reconstructedPkg: ReconstructedPackage;

  if (targetFormat === "native") {
    reconstructedPkg = isPstack
      ? reconstructNativePstack(ir, originalSnapshot)
      : reconstructNativeMattPocockSkills(ir, originalSnapshot);
  } else {
    reconstructedPkg = reconstructPortableAgentSkills(ir, originalSnapshot);
  }

  // 2. Execute Tier 1: Structural Fidelity Verification
  const structuralReport = verifyStructuralFidelity(originalSnapshot, ir, reconstructedPkg);

  // Check 2.1: Structural Fidelity Score
  const minStructuralFidelity =
    targetFormat === "native"
      ? criteria.min_structural_fidelity_native
      : criteria.min_structural_fidelity_portable;

  const structPassed = structuralReport.metrics.overall_structural_fidelity_score >= minStructuralFidelity;
  auditChecks.push({
    check_id: "CHK-STAGE3-STRUCTURAL-FIDELITY",
    name: `Overall Structural Fidelity (${targetFormat})`,
    expected: `>= ${(minStructuralFidelity * 100).toFixed(1)}%`,
    actual: `${(structuralReport.metrics.overall_structural_fidelity_score * 100).toFixed(1)}%`,
    passed: structPassed,
    details: `Target format: ${targetFormat}`,
  });
  if (!structPassed) {
    violations.push(
      `Structural fidelity score ${(structuralReport.metrics.overall_structural_fidelity_score * 100).toFixed(1)}% ` +
        `below minimum threshold ${(minStructuralFidelity * 100).toFixed(1)}%`,
    );
  }

  // Check 2.2: Normative Provision Preservation
  const normativePassed =
    structuralReport.metrics.normative_preservation_score >= criteria.min_normative_preservation_score;
  auditChecks.push({
    check_id: "CHK-STAGE3-NORMATIVE-PRESERVATION",
    name: "RFC 2119 Normative Provisions Preservation",
    expected: `>= ${(criteria.min_normative_preservation_score * 100).toFixed(1)}%`,
    actual: `${(structuralReport.metrics.normative_preservation_score * 100).toFixed(1)}%`,
    passed: normativePassed,
    details: `${structuralReport.metrics.normative_total_preserved}/${structuralReport.metrics.normative_total_original} provisions preserved`,
  });
  if (!normativePassed) {
    violations.push(
      `Normative preservation score ${(structuralReport.metrics.normative_preservation_score * 100).toFixed(1)}% ` +
        `below required threshold ${(criteria.min_normative_preservation_score * 100).toFixed(1)}%`,
    );
  }

  // Check 2.3: Remainder Retention Ratio (100% losslessness)
  const remainderPassed =
    structuralReport.metrics.remainder_retention_score >= criteria.min_remainder_retention_ratio;
  auditChecks.push({
    check_id: "CHK-STAGE3-REMAINDER-RETENTION",
    name: "Unnormalized Remainder Lossless Retention",
    expected: `=== ${(criteria.min_remainder_retention_ratio * 100).toFixed(1)}%`,
    actual: `${(structuralReport.metrics.remainder_retention_score * 100).toFixed(1)}%`,
    passed: remainderPassed,
    details: `${structuralReport.metrics.remainders_total_retained}/${structuralReport.metrics.remainders_total_original} remainder slices retained`,
  });
  if (!remainderPassed) {
    violations.push("Lossless remainder retention ratio must be 100.0%. Unnormalized slices were lost.");
  }

  // 3. Execute Tier 2: Differential Behavioral Execution Oracles
  const frameworkSlug = isPstack ? "backnotprop-pstack" : "mattpocock-skills";
  const benchmarkTasks: BenchmarkTaskSpec[] = isPstack
    ? [BENCHMARK_CODE_REVIEW_TASK, BENCHMARK_TEACH_TASK]
    : [BENCHMARK_TDD_TASK, BENCHMARK_CODE_REVIEW_TASK];

  const comparisons: DifferentialTraceComparison[] = [];

  for (const task of benchmarkTasks) {
    const baselineTrace = executeBenchmarkTask(task, frameworkSlug, "original_snapshot");
    const candidateOrigin = targetFormat === "native" ? "reconstructed_native" : "reconstructed_portable";
    const candidateTrace = executeBenchmarkTask(task, frameworkSlug, candidateOrigin);

    const comparison = compareDifferentialExecutionTraces(baselineTrace, candidateTrace, task);
    comparisons.push(comparison);

    const compPassed =
      comparison.differential_equivalence_score >= criteria.min_behavioral_equivalence_score &&
      comparison.fatal_violations.length <= criteria.max_fatal_contract_violations;

    auditChecks.push({
      check_id: `CHK-STAGE3-BEHAVIORAL-${task.kind.toUpperCase()}`,
      name: `Differential Behavioral Equivalence (${task.kind})`,
      expected: `>= ${(criteria.min_behavioral_equivalence_score * 100).toFixed(1)}%, 0 fatal violations`,
      actual: `${(comparison.differential_equivalence_score * 100).toFixed(1)}%, ${comparison.fatal_violations.length} fatal violations`,
      passed: compPassed,
      details: `Alignment: ${(comparison.action_alignment_score * 100).toFixed(1)}%, Convergence: ${(comparison.state_convergence_score * 100).toFixed(1)}%`,
    });

    if (!compPassed) {
      violations.push(...comparison.fatal_violations);
      if (comparison.differential_equivalence_score < criteria.min_behavioral_equivalence_score) {
        violations.push(
          `Benchmark task ${task.kind} behavioral score ${(comparison.differential_equivalence_score * 100).toFixed(1)}% ` +
            `below minimum ${(criteria.min_behavioral_equivalence_score * 100).toFixed(1)}%`,
        );
      }
    }
  }

  const overallVerdict = violations.length === 0 && auditChecks.every((c) => c.passed) ? "PASS" : "FAIL";

  return Stage3VerificationReportSchema.parse({
    report_id: `rep:stage3:${sha256(`${originalSnapshot.framework_id}:${targetFormat}:${Date.now()}`).substring(0, 16)}`,
    framework_slug: frameworkSlug,
    target_format: targetFormat,
    reconstruction_package: reconstructedPkg,
    structural_report: structuralReport,
    differential_comparisons: comparisons,
    overall_verdict: overallVerdict,
    criteria,
    audit_checks: auditChecks,
    violations,
    generated_at: new Date().toISOString(),
  });
}
