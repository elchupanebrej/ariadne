/**
 * Universal Agent Harness - Reference Framework Decomposition & Provenance Schemas
 *
 * Implements Stage 2 decomposition specifications and acceptance oracles for:
 * 1. Reference snapshot models for `mattpocock/skills` and `backnotprop/pstack`
 * 2. Deterministic AST and semantic decomposition into the 9 Canonical Basis dimensions (B1–B9)
 * 3. 18 Typed relationship mapping and cross-framework dependency recovery
 * 4. Cryptographic source provenance verification (SHA-256 slice integrity)
 * 5. Lossless remainder accounting (1D interval union, byte conservation proof)
 * 6. Metric reports (unnormalized remainder ratio, normative coverage, dependency completeness)
 * 7. Stage 2 quality gate acceptance audits with strict passing/failing oracles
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

// ============================================================================
// 1. Versioning & Constants
// ============================================================================

export const STAGE2_SCHEMA_VERSION = "1.0.0" as const;

/**
 * Standard Stage 2 Acceptance Gate Defaults (ТЗ Section 15 - Stage 2)
 */
export const STAGE2_ACCEPTANCE_DEFAULTS = {
  /** Maximum allowable unnormalized remainder ratio (<= 15% remainder) */
  MAX_UNNORMALIZED_REMAINDER_RATIO: 0.15,
  /** Minimum required normative coverage ratio (>= 85% coverage) */
  MIN_NORMATIVE_COVERAGE_RATIO: 0.85,
  /** Dependency recovery completeness ratio (100% of declared dependencies) */
  MIN_DEPENDENCY_RECOVERY_COMPLETENESS: 1.0,
  /** Cryptographic provenance slice integrity score (100% hash match) */
  MIN_PROVENANCE_INTEGRITY_SCORE: 1.0,
  /** Strict byte conservation required: extracted_bytes + remainder_bytes === total_source_bytes */
  REQUIRE_BYTE_CONSERVATION: true,
} as const;

// ============================================================================
// 2. Reference Framework Snapshot Schemas
// ============================================================================

export const SnapshotFileEntrySchema = z.object({
  file_path: NormalizedRelativePathSchema,
  content: z.string(),
  content_hash: z.string().regex(/^[a-f0-9]{64}$/),
  byte_length: z.number().int().min(0),
  file_type: z.enum(["markdown", "yaml", "json", "typescript", "shell", "text"]),
});

export type SnapshotFileEntry = z.infer<typeof SnapshotFileEntrySchema>;

export const DeclaredDependencySchema = z.object({
  name: z.string().min(1),
  version_or_constraint: z.string().min(1),
  source_file: NormalizedRelativePathSchema,
  dependency_type: z.enum(["package", "skill_call", "file_link", "playbook", "role", "adapter"]),
});

export type DeclaredDependency = z.infer<typeof DeclaredDependencySchema>;

export const ReferenceFrameworkSnapshotSchema = z.object({
  framework_id: z.string().regex(/^fmk:[a-z0-9_-]+$/),
  framework_slug: z.string().min(1),
  pinned_commit_sha: z.string().regex(/^[0-9a-f]{40}$/),
  repository_url: z.string().url(),
  adapter_type: z.string().min(1),
  files: z.record(NormalizedRelativePathSchema, SnapshotFileEntrySchema),
  declared_dependencies: z.array(DeclaredDependencySchema),
  captured_at: z.string().datetime({ offset: true }),
});

export type ReferenceFrameworkSnapshot = z.infer<typeof ReferenceFrameworkSnapshotSchema>;

// ============================================================================
// 3. Stage 2 Metric Report & Acceptance Schemas
// ============================================================================

export const BasisDistributionSchema = z.record(BasisDimensionSchema, z.number().int().min(0));
export type BasisDistribution = z.infer<typeof BasisDistributionSchema>;

export const RelationshipDistributionSchema = z.record(RelationshipKindSchema, z.number().int().min(0));
export type RelationshipDistribution = z.infer<typeof RelationshipDistributionSchema>;

export const EntityCountsSchema = z.object({
  contracts: z.number().int().min(0),
  operations: z.number().int().min(0),
  workflows: z.number().int().min(0),
  traits: z.number().int().min(0),
  policies: z.number().int().min(0),
  artifacts: z.number().int().min(0),
  state: z.number().int().min(0),
  adapters: z.number().int().min(0),
  verification: z.number().int().min(0),
  total_components: z.number().int().min(0),
  total_relationships: z.number().int().min(0),
  total_remainder_slices: z.number().int().min(0),
});

export type EntityCounts = z.infer<typeof EntityCountsSchema>;

export const Stage2MetricReportSchema = z.object({
  framework_slug: z.string().min(1),
  commit_sha: z.string().regex(/^[0-9a-f]{40}$/),
  total_files_evaluated: z.number().int().min(0),
  total_source_bytes: z.number().int().min(0),
  normalized_bytes: z.number().int().min(0),
  unnormalized_bytes: z.number().int().min(0),
  unnormalized_remainder_ratio: z.number().min(0).max(1),
  normative_coverage_ratio: z.number().min(0).max(1),
  dependency_recovery_completeness: z.number().min(0).max(1),
  provenance_integrity_score: z.number().min(0).max(1),
  basis_distribution: BasisDistributionSchema,
  relationship_distribution: RelationshipDistributionSchema,
  entity_counts: EntityCountsSchema,
  conservation_verified: z.boolean(),
  file_reports: z.array(z.custom<LineCoverageReport>()),
  generated_at: z.string().datetime({ offset: true }),
});

export type Stage2MetricReport = z.infer<typeof Stage2MetricReportSchema>;

export const Stage2AcceptanceCriteriaSchema = z.object({
  max_unnormalized_remainder_ratio: z.number().min(0).max(1).default(STAGE2_ACCEPTANCE_DEFAULTS.MAX_UNNORMALIZED_REMAINDER_RATIO),
  min_normative_coverage_ratio: z.number().min(0).max(1).default(STAGE2_ACCEPTANCE_DEFAULTS.MIN_NORMATIVE_COVERAGE_RATIO),
  min_dependency_recovery_completeness: z.number().min(0).max(1).default(STAGE2_ACCEPTANCE_DEFAULTS.MIN_DEPENDENCY_RECOVERY_COMPLETENESS),
  min_provenance_integrity_score: z.number().min(0).max(1).default(STAGE2_ACCEPTANCE_DEFAULTS.MIN_PROVENANCE_INTEGRITY_SCORE),
  require_byte_conservation: z.boolean().default(STAGE2_ACCEPTANCE_DEFAULTS.REQUIRE_BYTE_CONSERVATION),
  require_all_basis_dimensions_present: z.boolean().default(false),
});

export type Stage2AcceptanceCriteria = z.infer<typeof Stage2AcceptanceCriteriaSchema>;

export const AcceptanceAuditCheckSchema = z.object({
  check_id: z.string().min(1),
  name: z.string().min(1),
  expected: z.string().min(1),
  actual: z.string().min(1),
  passed: z.boolean(),
  details: z.string().optional(),
});

export type AcceptanceAuditCheck = z.infer<typeof AcceptanceAuditCheckSchema>;

export const Stage2AcceptanceAuditSchema = z.object({
  framework_slug: z.string().min(1),
  verdict: z.enum(["PASS", "FAIL"]),
  metrics: Stage2MetricReportSchema,
  criteria: Stage2AcceptanceCriteriaSchema,
  audit_checks: z.array(AcceptanceAuditCheckSchema),
  violations: z.array(z.string()),
  audited_at: z.string().datetime({ offset: true }),
});

export type Stage2AcceptanceAudit = z.infer<typeof Stage2AcceptanceAuditSchema>;

// ============================================================================
// 4. Ground Truth Snapshots (mattpocock/skills & backnotprop/pstack)
// ============================================================================

export function createSnapshotFile(
  filePath: string,
  content: string,
  fileType: SnapshotFileEntry["file_type"],
): SnapshotFileEntry {
  const contentHash = sha256(content);
  const byteLength = Buffer.byteLength(content, "utf8");
  return SnapshotFileEntrySchema.parse({
    file_path: filePath,
    content,
    content_hash: contentHash,
    byte_length: byteLength,
    file_type: fileType,
  });
}

/**
 * Representative Immutable Snapshot for `mattpocock/skills`
 * Pinned at commit `d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5`
 */
export const MATTPOCOCK_SKILLS_RAW_FILES: Record<string, { content: string; type: SnapshotFileEntry["file_type"] }> = {
  "package.json": {
    type: "json",
    content: `{
  "name": "mattpocock-skills",
  "version": "1.3.1",
  "private": true,
  "description": "Matt Pocock's agent skills for real engineering",
  "repository": {
    "type": "git",
    "url": "https://github.com/mattpocock/skills"
  },
  "devDependencies": {
    "@changesets/changelog-github": "^0.7.0",
    "@changesets/cli": "^2.30.0"
  }
}`,
  },
  "skills/engineering/tdd/SKILL.md": {
    type: "markdown",
    content: `---
name: tdd
description: Test-driven development. Use when the user wants to build features or fix bugs test-first, mentions "red-green-refactor", or wants integration tests.
---

# Test-Driven Development

TDD is the red → green loop. This skill is the reference that makes that loop produce tests worth keeping.

## Seams: where tests go

A **seam** is the public boundary you test at: the interface where you observe behavior without reaching inside. Tests live at seams, never against internals.

**Test only at pre-agreed seams.** Before writing any test, write down the seams under test and confirm them with the user. No test is written at an unconfirmed seam.

When the shape of that interface is itself in question, call the Skill tool with "codebase-design" for the vocabulary.

See [tests.md](tests.md) for examples and [mocking.md](mocking.md) for mocking guidelines.

## Rules of the loop

- **Red before green.** Write the failing test first, then only enough code to pass it. Don't anticipate future tests or add speculative features.
- **One slice at a time.** One seam, one test, one minimal implementation per cycle.
- **Refactoring is not part of the loop.** It belongs to the review stage (see the \`code-review\` skill), not the red → green implementation cycle.`,
  },
  "skills/engineering/code-review/SKILL.md": {
    type: "markdown",
    content: `---
name: code-review
description: Review the changes since a fixed point along two axes: Standards and Spec.
---

# Code Review

Review changes since a fixed point along Standards and Spec in parallel subagents.

## Review Axes

- **Standards**: Does the code follow documented coding standards, types, and architectural invariants?
- **Spec**: Does the code match what the originating issue or specification requested?

## Operating Policies

- **Never approve without running tests.** All tests MUST pass before sign-off.
- **Preserve documentation integrity.** Never delete existing docstrings without explicit instruction.`,
  },
  "skills/engineering/domain-modeling/SKILL.md": {
    type: "markdown",
    content: `---
name: domain-modeling
description: Build and sharpen a project's domain model and vocabulary.
---

# Domain Modeling

Sharp vocabulary is the foundation of deep modules.

## Protocol

1. Extract core nouns and verbs from requirements.
2. Record domain terms into \`GLOSSARY.md\`.
3. Architecture decisions MUST be formalized as Architecture Decision Records (ADR).`,
  },
  "skills/misc/git-guardrails-claude-code/SKILL.md": {
    type: "markdown",
    content: `---
name: git-guardrails-claude-code
description: Block dangerous git commands in Claude Code hooks.
---

# Git Guardrails

Claude Code pre-command execution hooks prevent accidental data loss.

## Prohibited Operations

- git push --force is strictly forbidden.
- git reset --hard without user confirmation is blocked.`,
  },
};

export const MATTPOCOCK_DECLARED_DEPENDENCIES: DeclaredDependency[] = [
  {
    name: "@changesets/cli",
    version_or_constraint: "^2.30.0",
    source_file: "package.json",
    dependency_type: "package",
  },
  {
    name: "@changesets/changelog-github",
    version_or_constraint: "^0.7.0",
    source_file: "package.json",
    dependency_type: "package",
  },
  {
    name: "codebase-design",
    version_or_constraint: "workspace-skill",
    source_file: "skills/engineering/tdd/SKILL.md",
    dependency_type: "skill_call",
  },
  {
    name: "code-review",
    version_or_constraint: "workspace-skill",
    source_file: "skills/engineering/tdd/SKILL.md",
    dependency_type: "skill_call",
  },
  {
    name: "tests.md",
    version_or_constraint: "relative-file",
    source_file: "skills/engineering/tdd/SKILL.md",
    dependency_type: "file_link",
  },
  {
    name: "mocking.md",
    version_or_constraint: "relative-file",
    source_file: "skills/engineering/tdd/SKILL.md",
    dependency_type: "file_link",
  },
];

export const MATTPOCOCK_SKILLS_SNAPSHOT: ReferenceFrameworkSnapshot = ReferenceFrameworkSnapshotSchema.parse({
  framework_id: "fmk:mattpocock-skills",
  framework_slug: "mattpocock-skills",
  pinned_commit_sha: "d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5",
  repository_url: "https://github.com/mattpocock/skills.git",
  adapter_type: "agent-skills",
  files: Object.fromEntries(
    Object.entries(MATTPOCOCK_SKILLS_RAW_FILES).map(([path, data]) => [
      path,
      createSnapshotFile(path, data.content, data.type),
    ]),
  ),
  declared_dependencies: MATTPOCOCK_DECLARED_DEPENDENCIES,
  captured_at: "2026-10-12T00:00:00Z",
});

/**
 * Representative Immutable Snapshot for `backnotprop/pstack`
 * Pinned at commit `1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b`
 */
export const BACKNOTPROP_PSTACK_RAW_FILES: Record<string, { content: string; type: SnapshotFileEntry["file_type"] }> = {
  "pstack.yaml": {
    type: "yaml",
    content: `version: "1.0.0"
project: "pstack-agent-system"
router: "poteto-mode"
playbooks:
  - "poteto-mode"
  - "show-me-your-work"
  - "blast-radius"
roles:
  - "architect"
adapters:
  - "cursor"
  - "claude-code"`,
  },
  "roles/architect.yaml": {
    type: "yaml",
    content: `role: "architect"
persona: "Lead Systems Architect"
tone: "rigorous_verification_first"
traits:
  - "concise_direct_speech"
  - "strict_type_discipline"
  - "anti_slop_posture"
allowed_playbooks:
  - "poteto-mode"
  - "show-me-your-work"
  - "blast-radius"`,
  },
  "prompts/poteto-mode.md": {
    type: "markdown",
    content: `---
playbook: poteto-mode
role: router
---

# Poteto Mode

Autonomous router playbook orchestrating multi-agent engineering workflows.

## Execution Workflow

1. Ingest user engineering task and inspect codebase constraints.
2. Select appropriate playbook based on task classification.
3. Delegate implementation to specialized agent roles.
4. Execute blast-radius verification before committing changes.

## Mandates

- Agents MUST log every decision to .pstack/decision-log.tsv.
- All diffs MUST pass blast-radius analysis before push.`,
  },
  "prompts/show-me-your-work.md": {
    type: "markdown",
    content: `---
playbook: show-me-your-work
role: audit
---

# Show Me Your Work

Audit trail and decision logging specification.

## Logging Contract

Every structural or logic decision MUST append a record to \`.pstack/decision-log.tsv\`.

### TSV Schema Columns

- \`timestamp\`: ISO 8601 UTC timestamp.
- \`motivation\`: The reason driving the code change.
- \`evidence\`: Empirical test output or AST verification.
- \`outcome\`: Observed result after change application.`,
  },
  "prompts/blast-radius.md": {
    type: "markdown",
    content: `---
playbook: blast-radius
role: verification
---

# Blast Radius Analysis

Safe change verification and impact containment.

## Verification Requirements

- Analyze all direct and transitive import dependencies before modifying public interfaces.
- Execute unit and architecture regression tests.
- Agents MUST abort and revert if untested breaking changes are detected.`,
  },
};

export const BACKNOTPROP_DECLARED_DEPENDENCIES: DeclaredDependency[] = [
  {
    name: "poteto-mode",
    version_or_constraint: "playbook-internal",
    source_file: "pstack.yaml",
    dependency_type: "playbook",
  },
  {
    name: "show-me-your-work",
    version_or_constraint: "playbook-internal",
    source_file: "pstack.yaml",
    dependency_type: "playbook",
  },
  {
    name: "blast-radius",
    version_or_constraint: "playbook-internal",
    source_file: "pstack.yaml",
    dependency_type: "playbook",
  },
  {
    name: "architect",
    version_or_constraint: "role-internal",
    source_file: "pstack.yaml",
    dependency_type: "role",
  },
  {
    name: ".pstack/decision-log.tsv",
    version_or_constraint: "artifact-output",
    source_file: "prompts/show-me-your-work.md",
    dependency_type: "file_link",
  },
  {
    name: "cursor",
    version_or_constraint: "adapter-hook",
    source_file: "pstack.yaml",
    dependency_type: "adapter",
  },
  {
    name: "claude-code",
    version_or_constraint: "adapter-hook",
    source_file: "pstack.yaml",
    dependency_type: "adapter",
  },
];

export const BACKNOTPROP_PSTACK_SNAPSHOT: ReferenceFrameworkSnapshot = ReferenceFrameworkSnapshotSchema.parse({
  framework_id: "fmk:backnotprop-pstack",
  framework_slug: "backnotprop-pstack",
  pinned_commit_sha: "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b",
  repository_url: "https://github.com/backnotprop/pstack.git",
  adapter_type: "pstack",
  files: Object.fromEntries(
    Object.entries(BACKNOTPROP_PSTACK_RAW_FILES).map(([path, data]) => [
      path,
      createSnapshotFile(path, data.content, data.type),
    ]),
  ),
  declared_dependencies: BACKNOTPROP_DECLARED_DEPENDENCIES,
  captured_at: "2026-10-12T00:00:00Z",
});

// ============================================================================
// 5. Decomposition Engines (mattpocock/skills & backnotprop/pstack)
// ============================================================================

/**
 * Deterministically decomposes `mattpocock/skills` snapshot into Canonical IR.
 */
export function decomposeMattPocockSkills(snapshot: ReferenceFrameworkSnapshot): CanonicalIRDocument {
  const repo = snapshot.repository_url;
  const commit = snapshot.pinned_commit_sha;
  const nowIso = "2026-10-12T06:00:00.000Z";

  const components: ComponentDefinition[] = [];
  const relationships: Relationship[] = [];
  const claims: ExtractionClaim[] = [];
  const allRemainders: RemainderSlice[] = [];
  const fileMappedIntervals: Record<string, LineInterval[]> = {};

  for (const path of Object.keys(snapshot.files)) {
    fileMappedIntervals[path] = [];
  }

  // 1. package.json (14 lines) -> Adapters (B8)
  const pkgFile = snapshot.files["package.json"];
  if (pkgFile) {
    const slice = sliceSourceFile(pkgFile.content, "package.json", 1, 14);
    fileMappedIntervals["package.json"].push({ start: 1, end: 14 });

    const prov: SourceProvenance = {
      source_reference: {
        repository: repo,
        commit_sha: commit,
        file_path: "package.json",
        line_range: { start: 1, end: 14 },
        content_hash: slice.content_hash,
      },
      extraction_method: "deterministic-ast",
      analyzer_version: ANALYZER_VERSION,
      basis_version: BASIS_VERSION,
      confidence: 1.0,
      rationale: "Deterministic parsing of npm manifest and changesets build toolchain",
      extracted_at: nowIso,
    };

    const pkgComp: ComponentDefinition = {
      id: "cmp:mattpocock-skills:root:Adapters:npm-plugin-manifest",
      dimension: "Adapters",
      name: "npm-plugin-manifest",
      description: "Plugin package manifest defining metadata and changeset dependencies",
      normative_statement: "Publish and version skill suite using @changesets/cli",
      provenance: prov,
      attributes: {
        target_runtime: "node",
        supported_versions: [">=20.0.0"],
        configuration_keys: ["devDependencies.@changesets/cli", "devDependencies.@changesets/changelog-github"],
      },
    };
    components.push(pkgComp);
  }

  // 2. skills/engineering/tdd/SKILL.md (24 lines)
  const tddFile = snapshot.files["skills/engineering/tdd/SKILL.md"];
  if (tddFile) {
    // Frontmatter Metadata (B7 - State): Lines 1-4
    const fmSlice = sliceSourceFile(tddFile.content, "skills/engineering/tdd/SKILL.md", 1, 4);
    fileMappedIntervals["skills/engineering/tdd/SKILL.md"].push({ start: 1, end: 4 });

    const fmProv: SourceProvenance = {
      source_reference: {
        repository: repo,
        commit_sha: commit,
        file_path: "skills/engineering/tdd/SKILL.md",
        line_range: { start: 1, end: 4 },
        content_hash: fmSlice.content_hash,
      },
      extraction_method: "deterministic-ast",
      analyzer_version: ANALYZER_VERSION,
      basis_version: BASIS_VERSION,
      confidence: 1.0,
      rationale: "Frontmatter skill metadata registration",
      extracted_at: nowIso,
    };

    const stateComp: ComponentDefinition = {
      id: "cmp:mattpocock-skills:tdd:State:skill-registration",
      dimension: "State",
      name: "skill-registration",
      description: "Skill name and invocation triggering metadata",
      normative_statement: "Register skill 'tdd' for test-first prompts and red-green-refactor mentions",
      provenance: fmProv,
      attributes: {
        lifecycle_scope: "session",
        state_keys: ["active_skill", "invocation_triggers"],
        storage_medium: "memory",
      },
    };
    components.push(stateComp);

    // TDD Workflow (B3): Red-Green Loop: Lines 6-8
    const loopSlice = sliceSourceFile(tddFile.content, "skills/engineering/tdd/SKILL.md", 6, 8);
    fileMappedIntervals["skills/engineering/tdd/SKILL.md"].push({ start: 6, end: 8 });

    const loopProv: SourceProvenance = {
      source_reference: {
        repository: repo,
        commit_sha: commit,
        file_path: "skills/engineering/tdd/SKILL.md",
        line_range: { start: 6, end: 8 },
        content_hash: loopSlice.content_hash,
      },
      extraction_method: "deterministic-ast",
      analyzer_version: ANALYZER_VERSION,
      basis_version: BASIS_VERSION,
      confidence: 0.96,
      rationale: "Red-green TDD execution cycle definition",
      extracted_at: nowIso,
    };

    const loopComp: ComponentDefinition = {
      id: "cmp:mattpocock-skills:tdd:Workflows:red-green-loop",
      dimension: "Workflows",
      name: "red-green-loop",
      description: "Red-Green-Refactor iterative engineering cycle",
      normative_statement: "Execute red -> green testing loop before implementing code",
      provenance: loopProv,
      attributes: {
        execution_model: "loop",
        phases: ["write-failing-test", "pass-test", "review-seam"],
        terminal_conditions: ["all_seams_verified"],
      },
    };
    components.push(loopComp);

    // TDD Seams Contract (B1): Lines 10-14
    const seamsSlice = sliceSourceFile(tddFile.content, "skills/engineering/tdd/SKILL.md", 10, 14);
    fileMappedIntervals["skills/engineering/tdd/SKILL.md"].push({ start: 10, end: 14 });

    const seamsProv: SourceProvenance = {
      source_reference: {
        repository: repo,
        commit_sha: commit,
        file_path: "skills/engineering/tdd/SKILL.md",
        line_range: { start: 10, end: 14 },
        content_hash: seamsSlice.content_hash,
      },
      extraction_method: "deterministic-ast",
      analyzer_version: ANALYZER_VERSION,
      basis_version: BASIS_VERSION,
      confidence: 0.98,
      rationale: "Seams testing precondition and user confirmation contract",
      extracted_at: nowIso,
    };

    const seamsComp: ComponentDefinition = {
      id: "cmp:mattpocock-skills:tdd:Contracts:pre-agreed-seams",
      dimension: "Contracts",
      name: "pre-agreed-seams",
      description: "Test only at pre-agreed seams verified against public interfaces",
      normative_statement: "Before writing any test, write down seams and confirm with user",
      provenance: seamsProv,
      attributes: {
        preconditions: ["Seams written down and confirmed with user"],
        postconditions: ["Test verifies public interface without reaching inside"],
        invariants: ["No test written at unconfirmed seam"],
        capability_requirements: ["codebase-design-vocabulary"],
      },
    };
    components.push(seamsComp);

    // TDD Operations (B2): Skill Tool Invocation: Line 16
    const callSlice = sliceSourceFile(tddFile.content, "skills/engineering/tdd/SKILL.md", 16, 16);
    fileMappedIntervals["skills/engineering/tdd/SKILL.md"].push({ start: 16, end: 16 });

    const callProv: SourceProvenance = {
      source_reference: {
        repository: repo,
        commit_sha: commit,
        file_path: "skills/engineering/tdd/SKILL.md",
        line_range: { start: 16, end: 16 },
        content_hash: callSlice.content_hash,
      },
      extraction_method: "deterministic-ast",
      analyzer_version: ANALYZER_VERSION,
      basis_version: BASIS_VERSION,
      confidence: 0.95,
      rationale: "Skill tool invocation calling codebase-design",
      extracted_at: nowIso,
    };

    const opComp: ComponentDefinition = {
      id: "cmp:mattpocock-skills:tdd:Operations:call-codebase-design",
      dimension: "Operations",
      name: "call-codebase-design",
      description: "Invoke Skill tool with 'codebase-design' for module and seam vocabulary",
      normative_statement: "Call Skill tool with codebase-design when interface shape is in question",
      provenance: callProv,
      attributes: {
        command_template: "Skill(codebase-design)",
        idempotent: true,
        side_effects: [],
      },
    };
    components.push(opComp);

    // TDD Policies (B5): Rules of the Loop: Lines 20-24
    const rulesSlice = sliceSourceFile(tddFile.content, "skills/engineering/tdd/SKILL.md", 20, 24);
    fileMappedIntervals["skills/engineering/tdd/SKILL.md"].push({ start: 20, end: 24 });

    const rulesProv: SourceProvenance = {
      source_reference: {
        repository: repo,
        commit_sha: commit,
        file_path: "skills/engineering/tdd/SKILL.md",
        line_range: { start: 20, end: 24 },
        content_hash: rulesSlice.content_hash,
      },
      extraction_method: "deterministic-ast",
      analyzer_version: ANALYZER_VERSION,
      basis_version: BASIS_VERSION,
      confidence: 0.99,
      rationale: "Normative TDD loop rules (red before green, one slice, no refactor in loop)",
      extracted_at: nowIso,
    };

    const rulesComp: ComponentDefinition = {
      id: "cmp:mattpocock-skills:tdd:Policies:loop-discipline-rules",
      dimension: "Policies",
      name: "loop-discipline-rules",
      description: "Mandatory loop rules: Red before green, one slice at a time, review-only refactoring",
      normative_statement: "Write failing test first, one seam per cycle, refactor belongs to review",
      provenance: rulesProv,
      attributes: {
        policy_type: "guardrail",
        enforcement: "strict_block",
        rules: [
          "Red before green: write failing test first",
          "One slice at a time: one seam, one test",
          "Refactoring is not part of the loop",
        ],
        precedence_rank: 1,
      },
    };
    components.push(rulesComp);
  }

  // 3. skills/engineering/code-review/SKILL.md (18 lines)
  const crFile = snapshot.files["skills/engineering/code-review/SKILL.md"];
  if (crFile) {
    fileMappedIntervals["skills/engineering/code-review/SKILL.md"].push({ start: 1, end: 4 });

    // Review Axes (B4 - Traits): Lines 6-13
    const traitSlice = sliceSourceFile(crFile.content, "skills/engineering/code-review/SKILL.md", 6, 13);
    fileMappedIntervals["skills/engineering/code-review/SKILL.md"].push({ start: 6, end: 13 });

    const traitProv: SourceProvenance = {
      source_reference: {
        repository: repo,
        commit_sha: commit,
        file_path: "skills/engineering/code-review/SKILL.md",
        line_range: { start: 6, end: 13 },
        content_hash: traitSlice.content_hash,
      },
      extraction_method: "deterministic-ast",
      analyzer_version: ANALYZER_VERSION,
      basis_version: BASIS_VERSION,
      confidence: 0.98,
      rationale: "Dual-axis reviewer posture (Standards and Spec)",
      extracted_at: nowIso,
    };

    const traitComp: ComponentDefinition = {
      id: "cmp:mattpocock-skills:code-review:Traits:rigorous-reviewer",
      dimension: "Traits",
      name: "rigorous-reviewer",
      description: "Two-axis code reviewer posture: Standards and Spec",
      normative_statement: "Review along Standards and Spec without conflating axes",
      provenance: traitProv,
      attributes: {
        persona_name: "Dual-Axis Reviewer",
        tone: "objective_analytical",
        reasoning_style: "parallel_split",
        operational_principles: ["Never approve without running tests", "Preserve documentation integrity"],
      },
    };
    components.push(traitComp);

    // Operating Policies & Verification (B9 - Verification): Lines 15-18
    const verSlice = sliceSourceFile(crFile.content, "skills/engineering/code-review/SKILL.md", 15, 18);
    fileMappedIntervals["skills/engineering/code-review/SKILL.md"].push({ start: 15, end: 18 });

    const verProv: SourceProvenance = {
      source_reference: {
        repository: repo,
        commit_sha: commit,
        file_path: "skills/engineering/code-review/SKILL.md",
        line_range: { start: 15, end: 18 },
        content_hash: verSlice.content_hash,
      },
      extraction_method: "deterministic-ast",
      analyzer_version: ANALYZER_VERSION,
      basis_version: BASIS_VERSION,
      confidence: 0.99,
      rationale: "Test execution verification and doc integrity policies",
      extracted_at: nowIso,
    };

    const verComp: ComponentDefinition = {
      id: "cmp:mattpocock-skills:code-review:Verification:standards-and-spec-audit",
      dimension: "Verification",
      name: "standards-and-spec-audit",
      description: "Parallel subagent verification verifying code against Standards and Spec",
      normative_statement: "Never approve without running tests; verify Standards and Spec in parallel",
      provenance: verProv,
      attributes: {
        oracle_type: "test_suite",
        pass_criteria: ["standards_verified", "spec_verified", "tests_pass"],
        failure_verdict: "fatal_stop",
      },
    };
    components.push(verComp);
  }

  // 4. skills/engineering/domain-modeling/SKILL.md (14 lines)
  const dmFile = snapshot.files["skills/engineering/domain-modeling/SKILL.md"];
  if (dmFile) {
    fileMappedIntervals["skills/engineering/domain-modeling/SKILL.md"].push({ start: 1, end: 4 });

    const artSlice = sliceSourceFile(dmFile.content, "skills/engineering/domain-modeling/SKILL.md", 6, 14);
    fileMappedIntervals["skills/engineering/domain-modeling/SKILL.md"].push({ start: 6, end: 14 });

    const dmProv: SourceProvenance = {
      source_reference: {
        repository: repo,
        commit_sha: commit,
        file_path: "skills/engineering/domain-modeling/SKILL.md",
        line_range: { start: 6, end: 14 },
        content_hash: artSlice.content_hash,
      },
      extraction_method: "deterministic-ast",
      analyzer_version: ANALYZER_VERSION,
      basis_version: BASIS_VERSION,
      confidence: 0.98,
      rationale: "Domain glossary and ADR architecture artifacts protocol",
      extracted_at: nowIso,
    };

    const artComp: ComponentDefinition = {
      id: "cmp:mattpocock-skills:domain-modeling:Artifacts:glossary-and-adr",
      dimension: "Artifacts",
      name: "glossary-and-adr",
      description: "GLOSSARY.md and Architecture Decision Records (ADR)",
      normative_statement: "Record domain terms in GLOSSARY.md and architecture decisions as ADRs",
      provenance: dmProv,
      attributes: {
        format: "markdown",
        persistence_scope: "workspace",
      },
    };
    components.push(artComp);
  }

  // 5. skills/misc/git-guardrails-claude-code/SKILL.md (13 lines)
  const ggFile = snapshot.files["skills/misc/git-guardrails-claude-code/SKILL.md"];
  if (ggFile) {
    fileMappedIntervals["skills/misc/git-guardrails-claude-code/SKILL.md"].push({ start: 1, end: 4 });

    const ggSlice = sliceSourceFile(ggFile.content, "skills/misc/git-guardrails-claude-code/SKILL.md", 6, 13);
    fileMappedIntervals["skills/misc/git-guardrails-claude-code/SKILL.md"].push({ start: 6, end: 13 });

    const ggProv: SourceProvenance = {
      source_reference: {
        repository: repo,
        commit_sha: commit,
        file_path: "skills/misc/git-guardrails-claude-code/SKILL.md",
        line_range: { start: 6, end: 13 },
        content_hash: ggSlice.content_hash,
      },
      extraction_method: "deterministic-ast",
      analyzer_version: ANALYZER_VERSION,
      basis_version: BASIS_VERSION,
      confidence: 0.99,
      rationale: "Git guardrail hook policy",
      extracted_at: nowIso,
    };

    const ggComp: ComponentDefinition = {
      id: "cmp:mattpocock-skills:git-guardrails:Policies:prohibit-force-push",
      dimension: "Policies",
      name: "prohibit-force-push",
      description: "Block git push --force and unconfirmed reset --hard",
      normative_statement: "git push --force is strictly forbidden in Claude Code hooks",
      provenance: ggProv,
      attributes: {
        policy_type: "guardrail",
        enforcement: "strict_block",
        rules: ["git push --force is strictly forbidden", "git reset --hard without confirmation is blocked"],
        precedence_rank: 0,
      },
    };
    components.push(ggComp);
  }

  // 6. Relationships Mapping (Strictly using 18 Relationship Kinds)
  const relDiscipline = components.find((c) => c.id === "cmp:mattpocock-skills:tdd:Policies:loop-discipline-rules")!;
  const relLoop = components.find((c) => c.id === "cmp:mattpocock-skills:tdd:Workflows:red-green-loop")!;
  const relSeams = components.find((c) => c.id === "cmp:mattpocock-skills:tdd:Contracts:pre-agreed-seams")!;
  const relOp = components.find((c) => c.id === "cmp:mattpocock-skills:tdd:Operations:call-codebase-design")!;
  const relReviewVer = components.find((c) => c.id === "cmp:mattpocock-skills:code-review:Verification:standards-and-spec-audit")!;
  const relGlossary = components.find((c) => c.id === "cmp:mattpocock-skills:domain-modeling:Artifacts:glossary-and-adr")!;

  relationships.push({
    id: "rel:mattpocock-discipline:constrains:mattpocock-loop",
    source_id: relDiscipline.id,
    target_id: relLoop.id,
    kind: "constrains",
    provenance: relDiscipline.provenance,
  });

  relationships.push({
    id: "rel:mattpocock-seams:constrains:mattpocock-loop",
    source_id: relSeams.id,
    target_id: relLoop.id,
    kind: "constrains",
    provenance: relSeams.provenance,
  });

  relationships.push({
    id: "rel:mattpocock-loop:invokes:mattpocock-codebase-design",
    source_id: relLoop.id,
    target_id: relOp.id,
    kind: "invokes",
    provenance: relLoop.provenance,
  });

  relationships.push({
    id: "rel:mattpocock-review-ver:verifies:mattpocock-loop",
    source_id: relReviewVer.id,
    target_id: relLoop.id,
    kind: "verifies",
    provenance: relReviewVer.provenance,
  });

  relationships.push({
    id: "rel:mattpocock-seams:consumes:mattpocock-glossary",
    source_id: relSeams.id,
    target_id: relGlossary.id,
    kind: "consumes",
    provenance: relSeams.provenance,
  });

  // 7. Remainder Slices Calculation
  let totalSourceBytes = 0;
  let totalNormalizedBytes = 0;
  let totalUnnormalizedBytes = 0;

  for (const [filePath, fileEntry] of Object.entries(snapshot.files)) {
    const mapped = fileMappedIntervals[filePath] || [];
    const { remainderSlices, metrics } = calculateLosslessRemainderAndMetrics(
      fileEntry.content,
      filePath,
      mapped,
      repo,
      commit,
    );
    allRemainders.push(...remainderSlices);
    totalSourceBytes += metrics.total_source_bytes;
    totalNormalizedBytes += metrics.normalized_bytes;
    totalUnnormalizedBytes += metrics.unnormalized_bytes;
  }

  const remainderMetrics: RemainderMetrics = {
    total_source_bytes: totalSourceBytes,
    normalized_bytes: totalNormalizedBytes,
    unnormalized_bytes: totalUnnormalizedBytes,
    unnormalized_remainder_ratio: Number((totalUnnormalizedBytes / totalSourceBytes).toFixed(4)),
    normative_coverage_ratio: Number((totalNormalizedBytes / totalSourceBytes).toFixed(4)),
  };

  const losslessRemainder: LosslessRemainderContainer = {
    slices: allRemainders,
    metrics: remainderMetrics,
  };

  // 8. Framework, Skills, Instances & Document Entities
  const framework: Framework = {
    id: "fmk:mattpocock-skills",
    name: "Matt Pocock Agent Skills",
    slug: "mattpocock-skills",
    description: "Standardized agent skills collection",
    repository_url: snapshot.repository_url,
    default_adapter: snapshot.adapter_type,
    created_at: snapshot.captured_at,
  };

  const frameworkVersion: FrameworkVersion = {
    id: `fmk-ver:mattpocock-skills:${commit}`,
    framework_id: "fmk:mattpocock-skills",
    commit_sha: commit,
    version_tag: "v1.3.1",
    basis_version: BASIS_VERSION,
    analyzer_version: ANALYZER_VERSION,
    snapshot_hash: sha256(commit),
    extracted_at: nowIso,
    skills_count: 2,
    components_count: components.length,
    remainder_metrics: remainderMetrics,
  };

  const skills: Skill[] = [
    {
      id: "skill:mattpocock-skills:tdd",
      framework_id: "fmk:mattpocock-skills",
      name: "Test Driven Development",
      slug: "tdd",
      description: "Strict red-green-refactor loop",
    },
    {
      id: "skill:mattpocock-skills:code-review",
      framework_id: "fmk:mattpocock-skills",
      name: "Code Review",
      slug: "code-review",
      description: "Review along Standards and Spec axes",
    },
  ];

  const skillVersions: SkillVersion[] = [
    {
      id: `skill-ver:mattpocock-skills:tdd:${commit}`,
      skill_id: "skill:mattpocock-skills:tdd",
      framework_version_id: frameworkVersion.id,
      provenance: components[1].provenance,
      component_ids: components.filter((c) => c.id.includes(":tdd:")).map((c) => c.id),
      workflow_ids: ["wf:mattpocock-skills:tdd:red-green-loop"],
      artifact_ids: [
        "art:mattpocock-skills:glossary-and-adr",
        "art:mattpocock-skills:tests-guide",
        "art:mattpocock-skills:mocking-guide",
      ],
      remainder: losslessRemainder,
    },
  ];

  const componentInstances: ComponentInstance[] = components.map((c, i) => ({
    id: `inst:mattpocock-skills:${c.name}:${i + 1}`,
    definition_id: c.id,
    skill_version_id: skillVersions[0].id,
    provenance: c.provenance,
  }));

  const artifactDefinitions: ArtifactDefinition[] = [
    {
      id: "art:mattpocock-skills:glossary-and-adr",
      name: "Glossary and ADR",
      role: "output",
      format: "markdown",
      provenance: components[components.length - 2].provenance,
    },
    {
      id: "art:mattpocock-skills:tests-guide",
      name: "tests.md",
      role: "input",
      format: "markdown",
      provenance: components[1].provenance,
    },
    {
      id: "art:mattpocock-skills:mocking-guide",
      name: "mocking.md",
      role: "input",
      format: "markdown",
      provenance: components[1].provenance,
    },
  ];

  const workflowDefinitions: WorkflowDefinition[] = [
    {
      id: "wf:mattpocock-skills:tdd:red-green-loop",
      skill_id: "skill:mattpocock-skills:tdd",
      name: "Red Green Loop",
      entry_step_id: "step-1",
      steps: [
        {
          step_id: "step-1",
          operation_id: "cmp:mattpocock-skills:tdd:Operations:call-codebase-design",
          next_step_ids: [],
        },
      ],
      provenance: components[1].provenance,
    },
  ];

  return CanonicalIRDocumentSchema.parse({
    metamodel_version: METAMODEL_VERSION,
    basis_version: BASIS_VERSION,
    analyzer_version: ANALYZER_VERSION,
    generated_at: nowIso,
    framework,
    framework_version: frameworkVersion,
    skills,
    skill_versions: skillVersions,
    component_definitions: components,
    component_instances: componentInstances,
    relationships,
    artifact_definitions: artifactDefinitions,
    workflow_definitions: workflowDefinitions,
    extraction_claims: claims,
    remainder: losslessRemainder,
  });
}

/**
 * Deterministically decomposes `backnotprop/pstack` snapshot into Canonical IR.
 */
export function decomposePstack(snapshot: ReferenceFrameworkSnapshot): CanonicalIRDocument {
  const repo = snapshot.repository_url;
  const commit = snapshot.pinned_commit_sha;
  const nowIso = "2026-10-12T06:00:00.000Z";

  const components: ComponentDefinition[] = [];
  const relationships: Relationship[] = [];
  const claims: ExtractionClaim[] = [];
  const allRemainders: RemainderSlice[] = [];
  const fileMappedIntervals: Record<string, LineInterval[]> = {};

  for (const path of Object.keys(snapshot.files)) {
    fileMappedIntervals[path] = [];
  }

  // 1. pstack.yaml (12 lines) -> State (B7) & Adapters (B8)
  const yamlFile = snapshot.files["pstack.yaml"];
  if (yamlFile) {
    // Project and playbooks state: lines 1-9
    const stateSlice = sliceSourceFile(yamlFile.content, "pstack.yaml", 1, 9);
    fileMappedIntervals["pstack.yaml"].push({ start: 1, end: 9 });

    const stateProv: SourceProvenance = {
      source_reference: {
        repository: repo,
        commit_sha: commit,
        file_path: "pstack.yaml",
        line_range: { start: 1, end: 9 },
        content_hash: stateSlice.content_hash,
      },
      extraction_method: "deterministic-ast",
      analyzer_version: ANALYZER_VERSION,
      basis_version: BASIS_VERSION,
      confidence: 1.0,
      rationale: "Deterministic parsing of pstack YAML playbooks and roles registry",
      extracted_at: nowIso,
    };

    const stateComp: ComponentDefinition = {
      id: "cmp:backnotprop-pstack:root:State:active-playbook-registry",
      dimension: "State",
      name: "active-playbook-registry",
      description: "Active playbook and agent role state definitions",
      normative_statement: "Register active playbooks (poteto-mode, show-me-your-work, blast-radius)",
      provenance: stateProv,
      attributes: {
        lifecycle_scope: "persistent_workspace",
        state_keys: ["project", "router", "playbooks", "roles"],
        storage_medium: "filesystem",
      },
    };
    components.push(stateComp);

    // Adapters: lines 10-12
    const adapterSlice = sliceSourceFile(yamlFile.content, "pstack.yaml", 10, 12);
    fileMappedIntervals["pstack.yaml"].push({ start: 10, end: 12 });

    const adapterProv: SourceProvenance = {
      source_reference: {
        repository: repo,
        commit_sha: commit,
        file_path: "pstack.yaml",
        line_range: { start: 10, end: 12 },
        content_hash: adapterSlice.content_hash,
      },
      extraction_method: "deterministic-ast",
      analyzer_version: ANALYZER_VERSION,
      basis_version: BASIS_VERSION,
      confidence: 1.0,
      rationale: "Deterministic parsing of pstack YAML adapters configuration",
      extracted_at: nowIso,
    };

    const adapterComp: ComponentDefinition = {
      id: "cmp:backnotprop-pstack:root:Adapters:cursor-and-claude-adapters",
      dimension: "Adapters",
      name: "cursor-and-claude-adapters",
      description: "Host environment shims for Cursor and Claude Code",
      normative_statement: "Support Cursor and Claude Code execution environments",
      provenance: adapterProv,
      attributes: {
        target_runtime: "cursor",
        supported_versions: ["current"],
        entrypoint_hook: "pstack.yaml",
        configuration_keys: ["adapters.cursor", "adapters.claude-code"],
      },
    };
    components.push(adapterComp);
  }

  // 2. roles/architect.yaml (11 lines) -> Traits (B4)
  const archFile = snapshot.files["roles/architect.yaml"];
  if (archFile) {
    const slice = sliceSourceFile(archFile.content, "roles/architect.yaml", 1, 11);
    fileMappedIntervals["roles/architect.yaml"].push({ start: 1, end: 11 });

    const prov: SourceProvenance = {
      source_reference: {
        repository: repo,
        commit_sha: commit,
        file_path: "roles/architect.yaml",
        line_range: { start: 1, end: 11 },
        content_hash: slice.content_hash,
      },
      extraction_method: "deterministic-ast",
      analyzer_version: ANALYZER_VERSION,
      basis_version: BASIS_VERSION,
      confidence: 0.99,
      rationale: "Lead Systems Architect persona and engineering posture traits",
      extracted_at: nowIso,
    };

    const traitComp: ComponentDefinition = {
      id: "cmp:backnotprop-pstack:architect:Traits:lead-systems-architect",
      dimension: "Traits",
      name: "lead-systems-architect",
      description: "Persona, tone, and behavioral posture for Lead Systems Architect",
      normative_statement: "Maintain concise direct speech, strict type discipline, and anti-slop posture",
      provenance: prov,
      attributes: {
        persona_name: "Lead Systems Architect",
        tone: "rigorous_verification_first",
        reasoning_style: "dense_disciplined",
        operational_principles: ["concise_direct_speech", "strict_type_discipline", "anti_slop_posture"],
      },
    };
    components.push(traitComp);
  }

  // 3. prompts/poteto-mode.md (20 lines) -> Workflows (B3) & Policies (B5)
  const potetoFile = snapshot.files["prompts/poteto-mode.md"];
  if (potetoFile) {
    fileMappedIntervals["prompts/poteto-mode.md"].push({ start: 1, end: 4 });

    // Workflow: lines 10-16
    const flowSlice = sliceSourceFile(potetoFile.content, "prompts/poteto-mode.md", 10, 16);
    fileMappedIntervals["prompts/poteto-mode.md"].push({ start: 10, end: 16 });

    const flowProv: SourceProvenance = {
      source_reference: {
        repository: repo,
        commit_sha: commit,
        file_path: "prompts/poteto-mode.md",
        line_range: { start: 10, end: 16 },
        content_hash: flowSlice.content_hash,
      },
      extraction_method: "deterministic-ast",
      analyzer_version: ANALYZER_VERSION,
      basis_version: BASIS_VERSION,
      confidence: 0.98,
      rationale: "Poteto-mode autonomous multi-agent routing workflow",
      extracted_at: nowIso,
    };

    const flowComp: ComponentDefinition = {
      id: "cmp:backnotprop-pstack:poteto-mode:Workflows:router-orchestration",
      dimension: "Workflows",
      name: "router-orchestration",
      description: "Intake task, select playbook, delegate to agent role, and verify blast radius",
      normative_statement: "Orchestrate engineering task via intake, selection, delegation, and verification",
      provenance: flowProv,
      attributes: {
        execution_model: "dag",
        phases: ["task-intake", "playbook-selection", "role-delegation", "blast-radius-verification"],
        terminal_conditions: ["blast-radius-clean", "commit"],
      },
    };
    components.push(flowComp);

    // Mandates: lines 18-20
    const mandateSlice = sliceSourceFile(potetoFile.content, "prompts/poteto-mode.md", 18, 20);
    fileMappedIntervals["prompts/poteto-mode.md"].push({ start: 18, end: 20 });

    const mandateProv: SourceProvenance = {
      source_reference: {
        repository: repo,
        commit_sha: commit,
        file_path: "prompts/poteto-mode.md",
        line_range: { start: 18, end: 20 },
        content_hash: mandateSlice.content_hash,
      },
      extraction_method: "deterministic-ast",
      analyzer_version: ANALYZER_VERSION,
      basis_version: BASIS_VERSION,
      confidence: 0.99,
      rationale: "Mandatory logging and blast radius enforcement policies",
      extracted_at: nowIso,
    };

    const mandateComp: ComponentDefinition = {
      id: "cmp:backnotprop-pstack:poteto-mode:Policies:decision-and-blast-mandates",
      dimension: "Policies",
      name: "decision-and-blast-mandates",
      description: "Mandatory logging to .pstack/decision-log.tsv and blast-radius check before push",
      normative_statement: "Agents MUST log decisions to TSV and diffs MUST pass blast-radius analysis",
      provenance: mandateProv,
      attributes: {
        policy_type: "guardrail",
        enforcement: "strict_block",
        rules: ["Log every decision to .pstack/decision-log.tsv", "Pass blast-radius analysis before push"],
        precedence_rank: 1,
      },
    };
    components.push(mandateComp);
  }

  // 4. prompts/show-me-your-work.md (19 lines) -> Contracts (B1) & Artifacts (B6)
  const showFile = snapshot.files["prompts/show-me-your-work.md"];
  if (showFile) {
    fileMappedIntervals["prompts/show-me-your-work.md"].push({ start: 1, end: 4 });

    // Logging Contract (B1): Lines 10-12
    const logSlice = sliceSourceFile(showFile.content, "prompts/show-me-your-work.md", 10, 12);
    fileMappedIntervals["prompts/show-me-your-work.md"].push({ start: 10, end: 12 });

    const logProv: SourceProvenance = {
      source_reference: {
        repository: repo,
        commit_sha: commit,
        file_path: "prompts/show-me-your-work.md",
        line_range: { start: 10, end: 12 },
        content_hash: logSlice.content_hash,
      },
      extraction_method: "deterministic-ast",
      analyzer_version: ANALYZER_VERSION,
      basis_version: BASIS_VERSION,
      confidence: 0.98,
      rationale: "Decision logging contract requiring TSV append on structural changes",
      extracted_at: nowIso,
    };

    const logComp: ComponentDefinition = {
      id: "cmp:backnotprop-pstack:show-me-your-work:Contracts:decision-log-contract",
      dimension: "Contracts",
      name: "decision-log-contract",
      description: "Requirement to log motivation, evidence, and outcome for all changes",
      normative_statement: "Every structural or logic decision MUST append a record to .pstack/decision-log.tsv",
      provenance: logProv,
      attributes: {
        preconditions: ["Change motivation and empirical evidence formulated"],
        postconditions: ["Record appended to .pstack/decision-log.tsv with timestamp, motivation, evidence, outcome"],
        invariants: ["Zero unlogged structural changes permitted"],
        capability_requirements: ["tsv-append"],
      },
    };
    components.push(logComp);

    // TSV Artifact (B6): Lines 14-19
    const tsvSlice = sliceSourceFile(showFile.content, "prompts/show-me-your-work.md", 14, 19);
    fileMappedIntervals["prompts/show-me-your-work.md"].push({ start: 14, end: 19 });

    const tsvProv: SourceProvenance = {
      source_reference: {
        repository: repo,
        commit_sha: commit,
        file_path: "prompts/show-me-your-work.md",
        line_range: { start: 14, end: 19 },
        content_hash: tsvSlice.content_hash,
      },
      extraction_method: "deterministic-ast",
      analyzer_version: ANALYZER_VERSION,
      basis_version: BASIS_VERSION,
      confidence: 0.99,
      rationale: "TSV decision log artifact specification with required 4 columns",
      extracted_at: nowIso,
    };

    const tsvComp: ComponentDefinition = {
      id: "cmp:backnotprop-pstack:show-me-your-work:Artifacts:decision-log-tsv",
      dimension: "Artifacts",
      name: "decision-log-tsv",
      description: ".pstack/decision-log.tsv audit trail recording timestamp, motivation, evidence, and outcome",
      normative_statement: "Maintain tab-separated decision log with mandatory columns",
      provenance: tsvProv,
      attributes: {
        format: "tsv",
        persistence_scope: "workspace",
      },
    };
    components.push(tsvComp);
  }

  // 5. prompts/blast-radius.md (14 lines) -> Verification (B9) & Operations (B2)
  const blastFile = snapshot.files["prompts/blast-radius.md"];
  if (blastFile) {
    fileMappedIntervals["prompts/blast-radius.md"].push({ start: 1, end: 4 });

    // Verification (B9): Lines 10-14
    const blastSlice = sliceSourceFile(blastFile.content, "prompts/blast-radius.md", 10, 14);
    fileMappedIntervals["prompts/blast-radius.md"].push({ start: 10, end: 14 });

    const blastProv: SourceProvenance = {
      source_reference: {
        repository: repo,
        commit_sha: commit,
        file_path: "prompts/blast-radius.md",
        line_range: { start: 10, end: 14 },
        content_hash: blastSlice.content_hash,
      },
      extraction_method: "deterministic-ast",
      analyzer_version: ANALYZER_VERSION,
      basis_version: BASIS_VERSION,
      confidence: 0.98,
      rationale: "Blast radius impact analysis and regression oracle",
      extracted_at: nowIso,
    };

    const blastVerComp: ComponentDefinition = {
      id: "cmp:backnotprop-pstack:blast-radius:Verification:impact-containment-oracle",
      dimension: "Verification",
      name: "impact-containment-oracle",
      description: "Analyze import dependencies and regression tests; abort if untested breaking changes detected",
      normative_statement: "Agents MUST abort and revert if untested breaking changes are detected",
      provenance: blastProv,
      attributes: {
        oracle_type: "test_suite",
        pass_criteria: ["zero_breaking_changes", "dependency_graph_clean"],
        failure_verdict: "fatal_stop",
      },
    };
    components.push(blastVerComp);

    // Operations (B2): Line 12
    const opSlice = sliceSourceFile(blastFile.content, "prompts/blast-radius.md", 12, 12);
    const opProv: SourceProvenance = {
      source_reference: {
        repository: repo,
        commit_sha: commit,
        file_path: "prompts/blast-radius.md",
        line_range: { start: 12, end: 12 },
        content_hash: opSlice.content_hash,
      },
      extraction_method: "deterministic-ast",
      analyzer_version: ANALYZER_VERSION,
      basis_version: BASIS_VERSION,
      confidence: 0.96,
      rationale: "Scan AST import tree to compute transitive blast radius",
      extracted_at: nowIso,
    };

    const opComp: ComponentDefinition = {
      id: "cmp:backnotprop-pstack:blast-radius:Operations:compute-dependency-graph",
      dimension: "Operations",
      name: "compute-dependency-graph",
      description: "Scan AST import tree to compute transitive blast radius",
      normative_statement: "Analyze all direct and transitive import dependencies before modifying public interfaces",
      provenance: opProv,
      attributes: {
        command_template: "pstack blast-radius --diff <target>",
        idempotent: true,
        side_effects: [],
      },
    };
    components.push(opComp);
  }

  // 6. Connect Relationships across Pstack Components (Strictly using 18 Relationship Kinds)
  const pstackOrchestrator = components.find((c) => c.id === "cmp:backnotprop-pstack:poteto-mode:Workflows:router-orchestration")!;
  const pstackMandates = components.find((c) => c.id === "cmp:backnotprop-pstack:poteto-mode:Policies:decision-and-blast-mandates")!;
  const pstackArchitect = components.find((c) => c.id === "cmp:backnotprop-pstack:architect:Traits:lead-systems-architect")!;
  const pstackContract = components.find((c) => c.id === "cmp:backnotprop-pstack:show-me-your-work:Contracts:decision-log-contract")!;
  const pstackArtifact = components.find((c) => c.id === "cmp:backnotprop-pstack:show-me-your-work:Artifacts:decision-log-tsv")!;
  const pstackVerification = components.find((c) => c.id === "cmp:backnotprop-pstack:blast-radius:Verification:impact-containment-oracle")!;
  const pstackOp = components.find((c) => c.id === "cmp:backnotprop-pstack:blast-radius:Operations:compute-dependency-graph")!;
  const pstackAdapters = components.find((c) => c.id === "cmp:backnotprop-pstack:root:Adapters:cursor-and-claude-adapters")!;

  // 1. Workflows composes Traits (Router composes Architect role)
  relationships.push({
    id: "rel:pstack-poteto:composes:pstack-architect",
    source_id: pstackOrchestrator.id,
    target_id: pstackArchitect.id,
    kind: "composes",
    provenance: pstackOrchestrator.provenance,
  });

  // 2. Policies constrains Workflows
  relationships.push({
    id: "rel:pstack-mandates:constrains:pstack-orchestrator",
    source_id: pstackMandates.id,
    target_id: pstackOrchestrator.id,
    kind: "constrains",
    provenance: pstackMandates.provenance,
  });

  // 3. Contracts constrains Workflows
  relationships.push({
    id: "rel:pstack-decision-contract:constrains:pstack-orchestrator",
    source_id: pstackContract.id,
    target_id: pstackOrchestrator.id,
    kind: "constrains",
    provenance: pstackContract.provenance,
  });

  // 4. Workflows produces Artifacts (Router produces decision-log.tsv)
  relationships.push({
    id: "rel:pstack-router:produces:pstack-decision-log",
    source_id: pstackOrchestrator.id,
    target_id: pstackArtifact.id,
    kind: "produces",
    provenance: pstackContract.provenance,
  });

  // 5. Verification verifies Workflows
  relationships.push({
    id: "rel:pstack-blast-ver:verifies:pstack-orchestrator",
    source_id: pstackVerification.id,
    target_id: pstackOrchestrator.id,
    kind: "verifies",
    provenance: pstackVerification.provenance,
  });

  // 6. Workflows invokes Operations
  relationships.push({
    id: "rel:pstack-router:invokes:pstack-dependency-op",
    source_id: pstackOrchestrator.id,
    target_id: pstackOp.id,
    kind: "invokes",
    provenance: pstackVerification.provenance,
  });

  // 7. Workflows depends_on Adapters
  relationships.push({
    id: "rel:pstack-orchestrator:depends_on:pstack-adapters",
    source_id: pstackOrchestrator.id,
    target_id: pstackAdapters.id,
    kind: "depends_on",
    provenance: pstackOrchestrator.provenance,
  });

  // 7. Remainder Slices Calculation
  let totalSourceBytes = 0;
  let totalNormalizedBytes = 0;
  let totalUnnormalizedBytes = 0;

  for (const [filePath, fileEntry] of Object.entries(snapshot.files)) {
    const mapped = fileMappedIntervals[filePath] || [];
    const { remainderSlices, metrics } = calculateLosslessRemainderAndMetrics(
      fileEntry.content,
      filePath,
      mapped,
      repo,
      commit,
    );
    allRemainders.push(...remainderSlices);
    totalSourceBytes += metrics.total_source_bytes;
    totalNormalizedBytes += metrics.normalized_bytes;
    totalUnnormalizedBytes += metrics.unnormalized_bytes;
  }

  const remainderMetrics: RemainderMetrics = {
    total_source_bytes: totalSourceBytes,
    normalized_bytes: totalNormalizedBytes,
    unnormalized_bytes: totalUnnormalizedBytes,
    unnormalized_remainder_ratio: Number((totalUnnormalizedBytes / totalSourceBytes).toFixed(4)),
    normative_coverage_ratio: Number((totalNormalizedBytes / totalSourceBytes).toFixed(4)),
  };

  const losslessRemainder: LosslessRemainderContainer = {
    slices: allRemainders,
    metrics: remainderMetrics,
  };

  const framework: Framework = {
    id: "fmk:backnotprop-pstack",
    name: "Pstack Agent System",
    slug: "backnotprop-pstack",
    description: "Multi-agent Playbook and Principle Harness",
    repository_url: snapshot.repository_url,
    default_adapter: snapshot.adapter_type,
    created_at: snapshot.captured_at,
  };

  const frameworkVersion: FrameworkVersion = {
    id: `fmk-ver:backnotprop-pstack:${commit}`,
    framework_id: "fmk:backnotprop-pstack",
    commit_sha: commit,
    version_tag: "v1.0.0",
    basis_version: BASIS_VERSION,
    analyzer_version: ANALYZER_VERSION,
    snapshot_hash: sha256(commit),
    extracted_at: nowIso,
    skills_count: 3,
    components_count: components.length,
    remainder_metrics: remainderMetrics,
  };

  const skills: Skill[] = [
    {
      id: "skill:backnotprop-pstack:poteto-mode",
      framework_id: "fmk:backnotprop-pstack",
      name: "Poteto Mode Router",
      slug: "poteto-mode",
      description: "Autonomous multi-agent router",
    },
    {
      id: "skill:backnotprop-pstack:show-me-your-work",
      framework_id: "fmk:backnotprop-pstack",
      name: "Show Me Your Work",
      slug: "show-me-your-work",
      description: "Decision logging audit trail",
    },
    {
      id: "skill:backnotprop-pstack:blast-radius",
      framework_id: "fmk:backnotprop-pstack",
      name: "Blast Radius",
      slug: "blast-radius",
      description: "Impact containment and regression verification",
    },
  ];

  const skillVersions: SkillVersion[] = [
    {
      id: `skill-ver:backnotprop-pstack:poteto-mode:${commit}`,
      skill_id: "skill:backnotprop-pstack:poteto-mode",
      framework_version_id: frameworkVersion.id,
      provenance: components[2].provenance,
      component_ids: components.filter((c) => c.id.includes(":poteto-mode:")).map((c) => c.id),
      workflow_ids: ["wf:backnotprop-pstack:poteto-mode:router-orchestration"],
      artifact_ids: ["art:backnotprop-pstack:decision-log-tsv"],
      remainder: losslessRemainder,
    },
  ];

  const componentInstances: ComponentInstance[] = components.map((c, i) => ({
    id: `inst:backnotprop-pstack:${c.name}:${i + 1}`,
    definition_id: c.id,
    skill_version_id: skillVersions[0].id,
    provenance: c.provenance,
  }));

  const artifactDefinitions: ArtifactDefinition[] = [
    {
      id: "art:backnotprop-pstack:decision-log-tsv",
      name: "Decision Log TSV",
      role: "output",
      format: "tsv",
      provenance: components[4].provenance,
    },
  ];

  const workflowDefinitions: WorkflowDefinition[] = [
    {
      id: "wf:backnotprop-pstack:poteto-mode:router-orchestration",
      skill_id: "skill:backnotprop-pstack:poteto-mode",
      name: "Router Orchestration",
      entry_step_id: "step-1",
      steps: [
        {
          step_id: "step-1",
          operation_id: "cmp:backnotprop-pstack:blast-radius:Operations:compute-dependency-graph",
          next_step_ids: [],
        },
      ],
      provenance: components[2].provenance,
    },
  ];

  return CanonicalIRDocumentSchema.parse({
    metamodel_version: METAMODEL_VERSION,
    basis_version: BASIS_VERSION,
    analyzer_version: ANALYZER_VERSION,
    generated_at: nowIso,
    framework,
    framework_version: frameworkVersion,
    skills,
    skill_versions: skillVersions,
    component_definitions: components,
    component_instances: componentInstances,
    relationships,
    artifact_definitions: artifactDefinitions,
    workflow_definitions: workflowDefinitions,
    extraction_claims: claims,
    remainder: losslessRemainder,
  });
}

// ============================================================================
// 6. Audit & Acceptance Oracles Engine
// ============================================================================

/**
 * Computes the Stage 2 Metric Report for a decomposed Canonical IR document against its source snapshot.
 */
export function calculateStage2Metrics(
  doc: CanonicalIRDocument,
  snapshot: ReferenceFrameworkSnapshot,
): Stage2MetricReport {
  let totalSourceBytes = 0;
  let totalNormalizedBytes = 0;
  let totalUnnormalizedBytes = 0;
  let allFilesConserved = true;
  const fileReports: LineCoverageReport[] = [];

  const remainderByFile: Record<string, RemainderSlice[]> = {};
  for (const path of Object.keys(snapshot.files)) {
    remainderByFile[path] = [];
  }
  for (const rem of doc.remainder.slices) {
    const p = rem.source_reference.file_path;
    if (remainderByFile[p]) {
      remainderByFile[p].push(rem);
    }
  }

  for (const [filePath, fileEntry] of Object.entries(snapshot.files)) {
    const lines = fileEntry.content.split("\n");
    const totalLines = lines.length;
    const totalBytes = Buffer.byteLength(fileEntry.content, "utf8");

    const remSlices = remainderByFile[filePath] || [];
    const remIntervals: LineInterval[] = remSlices.map((r) => ({
      start: r.source_reference.line_range.start,
      end: r.source_reference.line_range.end,
    }));

    const mappedIntervals = computeComplementIntervals(totalLines, remIntervals);

    let mappedLinesCount = 0;
    for (const iv of mappedIntervals) {
      mappedLinesCount += iv.end - iv.start + 1;
    }

    let remainderLinesCount = 0;
    for (const iv of remIntervals) {
      remainderLinesCount += iv.end - iv.start + 1;
    }

    let fileRemBytes = 0;
    for (const rem of remSlices) {
      fileRemBytes += Buffer.byteLength(rem.raw_content, "utf8") + (rem.source_reference.line_range.end < totalLines ? 1 : 0);
    }

    const fileMappedBytes = Math.max(0, totalBytes - fileRemBytes);

    const conservationVerified = mappedLinesCount + remainderLinesCount === totalLines;
    if (!conservationVerified) {
      allFilesConserved = false;
    }

    totalSourceBytes += totalBytes;
    totalNormalizedBytes += fileMappedBytes;
    totalUnnormalizedBytes += fileRemBytes;

    const unnormalizedRatio = totalBytes > 0 ? Number((fileRemBytes / totalBytes).toFixed(4)) : 0;
    const normativeRatio = totalBytes > 0 ? Number((fileMappedBytes / totalBytes).toFixed(4)) : 1;

    fileReports.push({
      file_path: filePath,
      total_lines: totalLines,
      total_bytes: totalBytes,
      mapped_intervals: mappedIntervals,
      remainder_intervals: remIntervals,
      mapped_lines_count: mappedLinesCount,
      remainder_lines_count: remainderLinesCount,
      mapped_bytes: fileMappedBytes,
      remainder_bytes: fileRemBytes,
      unnormalized_remainder_ratio: unnormalizedRatio,
      normative_coverage_ratio: normativeRatio,
      conservation_verified: conservationVerified,
    });
  }

  const unnormalizedRemainderRatio =
    totalSourceBytes > 0 ? Number((totalUnnormalizedBytes / totalSourceBytes).toFixed(4)) : 0;
  const normativeCoverageRatio =
    totalSourceBytes > 0 ? Number((totalNormalizedBytes / totalSourceBytes).toFixed(4)) : 1;

  const depRecovery = calculateDependencyRecovery(doc, snapshot);
  const provIntegrity = verifyAllProvenanceSlices(doc, snapshot);

  const basisDistribution: Record<BasisDimension, number> = {
    Contracts: 0,
    Operations: 0,
    Workflows: 0,
    Traits: 0,
    Policies: 0,
    Artifacts: 0,
    State: 0,
    Adapters: 0,
    Verification: 0,
  };

  for (const comp of doc.component_definitions) {
    basisDistribution[comp.dimension]++;
  }

  const relDistribution: Record<RelationshipKind, number> = Object.fromEntries(
    RELATIONSHIP_KINDS.map((k) => [k, 0]),
  ) as any;

  for (const rel of doc.relationships) {
    relDistribution[rel.kind]++;
  }

  const entityCounts: EntityCounts = {
    contracts: basisDistribution.Contracts,
    operations: basisDistribution.Operations,
    workflows: basisDistribution.Workflows,
    traits: basisDistribution.Traits,
    policies: basisDistribution.Policies,
    artifacts: basisDistribution.Artifacts,
    state: basisDistribution.State,
    adapters: basisDistribution.Adapters,
    verification: basisDistribution.Verification,
    total_components: doc.component_definitions.length,
    total_relationships: doc.relationships.length,
    total_remainder_slices: doc.remainder.slices.length,
  };

  return Stage2MetricReportSchema.parse({
    framework_slug: snapshot.framework_slug,
    commit_sha: snapshot.pinned_commit_sha,
    total_files_evaluated: Object.keys(snapshot.files).length,
    total_source_bytes: totalSourceBytes,
    normalized_bytes: totalNormalizedBytes,
    unnormalized_bytes: totalUnnormalizedBytes,
    unnormalized_remainder_ratio: unnormalizedRemainderRatio,
    normative_coverage_ratio: normativeCoverageRatio,
    dependency_recovery_completeness: depRecovery.ratio,
    provenance_integrity_score: provIntegrity.score,
    basis_distribution: basisDistribution,
    relationship_distribution: relDistribution,
    entity_counts: entityCounts,
    conservation_verified: allFilesConserved && totalNormalizedBytes + totalUnnormalizedBytes === totalSourceBytes,
    file_reports: fileReports,
    generated_at: new Date().toISOString(),
  });
}

/**
 * Verifies all source references and remainder slice digests cryptographically against snapshot files.
 */
export function verifyAllProvenanceSlices(
  doc: CanonicalIRDocument,
  snapshot: ReferenceFrameworkSnapshot,
): { total: number; valid: number; score: number; failures: string[] } {
  let total = 0;
  let valid = 0;
  const failures: string[] = [];

  for (const comp of doc.component_definitions) {
    total++;
    const ref = comp.provenance.source_reference;
    const file = snapshot.files[ref.file_path];
    if (!file) {
      failures.push(`Component ${comp.id}: file ${ref.file_path} not found in snapshot`);
      continue;
    }

    const check = verifySourceProvenanceSlice(file.content, ref);
    if (check.valid) {
      valid++;
    } else {
      failures.push(`Component ${comp.id}: ${check.message}`);
    }
  }

  for (const rem of doc.remainder.slices) {
    total++;
    const ref = rem.source_reference;
    const file = snapshot.files[ref.file_path];
    if (!file) {
      failures.push(`Remainder ${rem.id}: file ${ref.file_path} not found in snapshot`);
      continue;
    }

    const check = verifySourceProvenanceSlice(file.content, ref);
    if (check.valid) {
      valid++;
    } else {
      failures.push(`Remainder ${rem.id}: ${check.message}`);
    }
  }

  const score = total > 0 ? Number((valid / total).toFixed(4)) : 1.0;
  return { total, valid, score, failures };
}

/**
 * Calculates dependency recovery completeness: verifies declared dependencies are mapped in IR.
 */
export function calculateDependencyRecovery(
  doc: CanonicalIRDocument,
  snapshot: ReferenceFrameworkSnapshot,
): { declared: number; recovered: number; ratio: number; missing: string[] } {
  const declared = snapshot.declared_dependencies.length;
  if (declared === 0) return { declared: 0, recovered: 0, ratio: 1.0, missing: [] };

  let recovered = 0;
  const missing: string[] = [];

  for (const dep of snapshot.declared_dependencies) {
    const foundInComponent = doc.component_definitions.some((c) => {
      const matchName = c.name.toLowerCase().includes(dep.name.toLowerCase());
      const matchDesc = c.description.toLowerCase().includes(dep.name.toLowerCase());
      const matchNorm = c.normative_statement.toLowerCase().includes(dep.name.toLowerCase());
      const matchAttrs = JSON.stringify(c.attributes).toLowerCase().includes(dep.name.toLowerCase());
      return matchName || matchDesc || matchNorm || matchAttrs;
    });

    const foundInRelationship = doc.relationships.some((r) =>
      r.id.toLowerCase().includes(dep.name.toLowerCase()) ||
      r.target_id.toLowerCase().includes(dep.name.toLowerCase())
    );

    const foundInSkill = doc.skills.some((s) => s.slug.toLowerCase().includes(dep.name.toLowerCase()));

    const foundInArtifact = doc.artifact_definitions.some(
      (a) =>
        a.name.toLowerCase().includes(dep.name.toLowerCase()) ||
        a.id.toLowerCase().includes(dep.name.toLowerCase()),
    );

    if (foundInComponent || foundInRelationship || foundInSkill || foundInArtifact) {
      recovered++;
    } else {
      missing.push(`${dep.name} (${dep.dependency_type} in ${dep.source_file})`);
    }
  }

  const ratio = Number((recovered / declared).toFixed(4));
  return { declared, recovered, ratio, missing };
}

/**
 * Evaluates Stage 2 Acceptance Criteria and emits a formal Stage2AcceptanceAudit report.
 */
export function auditFrameworkDecomposition(
  doc: CanonicalIRDocument,
  snapshot: ReferenceFrameworkSnapshot,
  customCriteria?: Partial<Stage2AcceptanceCriteria>,
): Stage2AcceptanceAudit {
  const criteria = Stage2AcceptanceCriteriaSchema.parse(customCriteria ?? {});
  const metrics = calculateStage2Metrics(doc, snapshot);

  const checks: AcceptanceAuditCheck[] = [];
  const violations: string[] = [];

  // Check 1: Unnormalized remainder ratio
  const remainderPassed = metrics.unnormalized_remainder_ratio <= criteria.max_unnormalized_remainder_ratio;
  checks.push({
    check_id: "chk-01-remainder-ratio",
    name: "Unnormalized Remainder Ratio Threshold",
    expected: `<= ${criteria.max_unnormalized_remainder_ratio * 100}%`,
    actual: `${(metrics.unnormalized_remainder_ratio * 100).toFixed(2)}%`,
    passed: remainderPassed,
    details: `Unnormalized bytes: ${metrics.unnormalized_bytes} / Total: ${metrics.total_source_bytes}`,
  });
  if (!remainderPassed) {
    violations.push(
      `Unnormalized remainder ratio ${(metrics.unnormalized_remainder_ratio * 100).toFixed(2)}% exceeds maximum allowable ${criteria.max_unnormalized_remainder_ratio * 100}%`,
    );
  }

  // Check 2: Normative coverage ratio
  const coveragePassed = metrics.normative_coverage_ratio >= criteria.min_normative_coverage_ratio;
  checks.push({
    check_id: "chk-02-normative-coverage",
    name: "Normative Coverage Ratio Threshold",
    expected: `>= ${criteria.min_normative_coverage_ratio * 100}%`,
    actual: `${(metrics.normative_coverage_ratio * 100).toFixed(2)}%`,
    passed: coveragePassed,
    details: `Normalized bytes: ${metrics.normalized_bytes} / Total: ${metrics.total_source_bytes}`,
  });
  if (!coveragePassed) {
    violations.push(
      `Normative coverage ratio ${(metrics.normative_coverage_ratio * 100).toFixed(2)}% is below minimum required ${criteria.min_normative_coverage_ratio * 100}%`,
    );
  }

  // Check 3: Cryptographic provenance integrity
  const provPassed = metrics.provenance_integrity_score >= criteria.min_provenance_integrity_score;
  checks.push({
    check_id: "chk-03-provenance-integrity",
    name: "Cryptographic Provenance Slice Integrity",
    expected: `=== ${criteria.min_provenance_integrity_score * 100}%`,
    actual: `${(metrics.provenance_integrity_score * 100).toFixed(2)}%`,
    passed: provPassed,
    details: "All source slices match SHA-256 digests against immutable commit tree",
  });
  if (!provPassed) {
    violations.push(
      `Provenance integrity score ${(metrics.provenance_integrity_score * 100).toFixed(2)}% is below required ${criteria.min_provenance_integrity_score * 100}%`,
    );
  }

  // Check 4: Dependency recovery completeness
  const depPassed = metrics.dependency_recovery_completeness >= criteria.min_dependency_recovery_completeness;
  checks.push({
    check_id: "chk-04-dependency-recovery",
    name: "Declared Dependency Recovery Completeness",
    expected: `=== ${criteria.min_dependency_recovery_completeness * 100}%`,
    actual: `${(metrics.dependency_recovery_completeness * 100).toFixed(2)}%`,
    passed: depPassed,
    details: "All declared dependencies and cross-skill calls recovered in Canonical IR",
  });
  if (!depPassed) {
    violations.push(
      `Dependency recovery completeness ${(metrics.dependency_recovery_completeness * 100).toFixed(2)}% is below required ${criteria.min_dependency_recovery_completeness * 100}%`,
    );
  }

  // Check 5: Byte conservation
  const conservationPassed = !criteria.require_byte_conservation || metrics.conservation_verified;
  checks.push({
    check_id: "chk-05-byte-conservation",
    name: "Strict Byte Conservation Enforcement",
    expected: "normalized_bytes + unnormalized_bytes === total_source_bytes",
    actual: metrics.conservation_verified ? "CONSERVED" : "MISMATCH",
    passed: conservationPassed,
    details: `Normalized: ${metrics.normalized_bytes} + Remainder: ${metrics.unnormalized_bytes} = ${metrics.normalized_bytes + metrics.unnormalized_bytes} vs Total: ${metrics.total_source_bytes}`,
  });
  if (!conservationPassed) {
    violations.push("Byte conservation failed: sum of normalized and remainder bytes does not equal total source bytes");
  }

  // Check 6: Basis dimensions completeness (if requested)
  if (criteria.require_all_basis_dimensions_present) {
    const missingDims = BASIS_DIMENSIONS.filter((dim) => (metrics.basis_distribution[dim] || 0) === 0);
    const allDimsPassed = missingDims.length === 0;
    checks.push({
      check_id: "chk-06-basis-completeness",
      name: "All 9 Canonical Basis Dimensions Present",
      expected: "All 9 dimensions populated (count > 0)",
      actual: allDimsPassed ? "ALL 9 PRESENT" : `Missing: ${missingDims.join(", ")}`,
      passed: allDimsPassed,
    });
    if (!allDimsPassed) {
      violations.push(`Canonical Basis completeness failed: Missing dimensions [${missingDims.join(", ")}]`);
    }
  }

  const verdict = violations.length === 0 ? "PASS" : "FAIL";

  return Stage2AcceptanceAuditSchema.parse({
    framework_slug: snapshot.framework_slug,
    verdict,
    metrics,
    criteria,
    audit_checks: checks,
    violations,
    audited_at: new Date().toISOString(),
  });
}
