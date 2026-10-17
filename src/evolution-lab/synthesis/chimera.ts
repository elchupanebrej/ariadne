import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  BASIS_VERSION,
  METAMODEL_VERSION,
  type BasisDimension,
  type CanonicalIRDocument,
  type ComponentDefinition,
  type Skill,
  type SkillVersion,
  BasisDimensionSchema,
  CanonicalIRDocumentSchema,
} from "../metamodel/schema.js";
import { renderPortableSkill } from "../reconstruction/reconstructors.js";
import { SubstrateSkillModeSchema, type SubstrateSkillMode } from "../substrate/schema.js";

export const CHIMERA_VERSION = "1.0.0" as const;

export const ModalSkillManifestSchema = z.object({
  name: z.string().min(1),
  description: z.string(),
  version: z.literal("1.0.0"),
  modes: z.array(SubstrateSkillModeSchema).min(1),
  tools: z.array(z.string()),
  compatibility: z.array(z.enum(["claude-code", "gemini-cli", "opencode"])),
  canonical_basis_dimensions: z.array(BasisDimensionSchema),
});
export type ModalSkillManifest = z.infer<typeof ModalSkillManifestSchema>;

export const JudgmentRequestSchema = z.object({
  request_id: z.string().min(1),
  schema_version: z.literal("1.0.0"),
  created_at: z.string(),
  intent: z.string().min(1),
  equivalence_class_id: z.string().min(1),
  source_skills: z.array(
    z.object({
      framework_id: z.string(),
      skill_slug: z.string(),
      component_count: z.number(),
      differing_policies: z.array(z.string()),
    }),
  ),
  invariant_core_components: z.array(z.string()),
  proposed_modes: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
      default: z.boolean().optional(),
      condition_predicate: z.string().optional(),
      policy_assignments: z.array(z.string()),
    }),
  ),
  evaluation_rubric: z.object({
    criteria: z.array(z.string()),
    non_compensatory_invariants: z.array(z.string()),
  }),
  status: z.enum(["pending_agent_review", "approved", "rejected"]),
  judgment: z
    .object({
      reviewer_agent_id: z.string().optional(),
      approved_modes: z.array(z.string()).optional(),
      rationale: z.string().optional(),
      signed_at: z.string().optional(),
    })
    .optional(),
});
export type JudgmentRequest = z.infer<typeof JudgmentRequestSchema>;

export interface ChimeraSynthesisInput {
  targetSkillSlug: string;
  targetSkillName?: string;
  sourceDocuments: CanonicalIRDocument[];
  equivalenceClassId?: string;
  customModes?: SubstrateSkillMode[];
}

export interface ChimeraSynthesisResult {
  unified_skill_slug: string;
  unified_skill_name: string;
  reconstructed_markdown: string;
  manifest: ModalSkillManifest;
  judgment_request: JudgmentRequest;
  canonical_document: CanonicalIRDocument;
}

/**
 * Chimera Dialectical Synthesis Engine
 *
 * Merges competing implementations of an equivalence class (e.g. `mattpocock:tdd`
 * vs `superpowers:test-driven-development`) into a single unified Modal Semantic Core.
 * Extracts the invariant shared core statements and parameterizes divergent policies into
 * named execution modes declared in frontmatter (`modes: [standard, fast-inline, strict-isolated]`).
 * Emits ADR-0031 compliant `JudgmentRequest` artifacts for external agent validation.
 */
export class ChimeraSynthesizer {
  synthesizeModalCore(input: ChimeraSynthesisInput): ChimeraSynthesisResult {
    const slug = input.targetSkillSlug.toLowerCase().replace(/[^a-z0-9_-]+/g, "-");
    const name = input.targetSkillName ?? titleCase(slug);
    const equivalenceClassId = input.equivalenceClassId ?? `eq:${slug}`;
    const now = new Date().toISOString();

    // 1. Gather all matching skills from source documents
    const matchedSourceSkills: Array<{
      document: CanonicalIRDocument;
      skill: Skill;
      version?: SkillVersion;
      components: ComponentDefinition[];
    }> = [];

    for (const doc of input.sourceDocuments) {
      CanonicalIRDocumentSchema.parse(doc);
      for (const skill of doc.skills) {
        if (
          isSkillMatchingIntent(skill.slug, slug) ||
          isSkillMatchingIntent(skill.name, slug)
        ) {
          const version = doc.skill_versions.find((v) => v.skill_id === skill.id);
          const components = doc.component_definitions.filter((c) =>
            version ? version.component_ids.includes(c.id) : true,
          );
          matchedSourceSkills.push({ document: doc, skill, version, components });
        }
      }
    }

    if (matchedSourceSkills.length === 0) {
      throw new Error(`No matching skills found for intent '${slug}' across source documents`);
    }

    // 2. Separate invariant shared core from divergent policies
    const allComponents = matchedSourceSkills.flatMap((s) => s.components);
    const invariantCoreComponents: ComponentDefinition[] = [];
    const policyComponents: ComponentDefinition[] = [];

    for (const component of allComponents) {
      if (component.dimension === "Policies") {
        policyComponents.push(component);
      } else {
        // Contracts, Operations, Verification, Workflows, Traits are part of the core
        if (!invariantCoreComponents.some((existing) => isEquivalentComponent(existing, component))) {
          invariantCoreComponents.push(component);
        }
      }
    }

    // 3. Construct Modal Execution Policies
    const modes: SubstrateSkillMode[] = input.customModes ?? [
      {
        name: "standard",
        description: "Balanced standard workflow with automated test verification.",
        default: true,
      },
      {
        name: "fast-inline",
        description: "Lightweight single-process loop for targeted bugfixes without worktree overhead.",
        condition_predicate: "task.scope == 'small' || task.isolated == false",
      },
      {
        name: "strict-isolated",
        description: "Quarantined git worktree with subagent review for cross-module changes.",
        condition_predicate: "task.scope == 'large' || task.isolated == true",
      },
    ];

    // Partition policies into modes
    const modeAssignments = new Map<string, string[]>();
    for (const mode of modes) {
      modeAssignments.set(mode.name, []);
    }

    for (const policy of policyComponents) {
      const lower = `${policy.name} ${policy.description} ${policy.normative_statement}`.toLowerCase();
      if (lower.includes("fast") || lower.includes("inline") || lower.includes("quick")) {
        modeAssignments.get("fast-inline")?.push(policy.id);
      } else if (
        lower.includes("strict") ||
        lower.includes("isolated") ||
        lower.includes("worktree") ||
        lower.includes("review")
      ) {
        modeAssignments.get("strict-isolated")?.push(policy.id);
      } else {
        modeAssignments.get("standard")?.push(policy.id);
      }
    }

    // 4. Generate Reconstructed Portable Markdown with Modal Sections
    const dimensions = [
      ...new Set(invariantCoreComponents.map((c) => c.dimension)),
    ] as BasisDimension[];
    if (!dimensions.includes("Policies")) dimensions.push("Policies");

    const baseMarkdown = renderPortableSkill({
      name,
      description: `Unified modal semantic core for ${name}, synthesizing best practices across harnesses.`,
      frameworkName: "Chimera Synthesis Core",
      components: [...invariantCoreComponents, ...policyComponents],
      remainders: matchedSourceSkills.flatMap((s) => s.version?.remainder.slices ?? []),
      modes,
    });

    const modalMarkdown = appendModalMarkdownSections(baseMarkdown, modes, modeAssignments, policyComponents);

    // 5. Construct ADR-0031 JudgmentRequest
    const sourceSkillSummaries = matchedSourceSkills.map((s) => ({
      framework_id: s.document.framework.id,
      skill_slug: s.skill.slug,
      component_count: s.components.length,
      differing_policies: s.components
        .filter((c) => c.dimension === "Policies")
        .map((c) => `${c.name}: ${c.normative_statement}`),
    }));

    const judgmentRequestId = `judgment:synthesis:${createHash("sha256")
      .update(`${equivalenceClassId}:${slug}:${matchedSourceSkills.map((s) => s.skill.id).join(",")}`)
      .digest("hex")
      .slice(0, 16)}`;

    const judgmentRequest: JudgmentRequest = {
      request_id: judgmentRequestId,
      schema_version: "1.0.0",
      created_at: now,
      intent: slug,
      equivalence_class_id: equivalenceClassId,
      source_skills: sourceSkillSummaries,
      invariant_core_components: invariantCoreComponents.map((c) => c.id),
      proposed_modes: modes.map((mode) => ({
        name: mode.name,
        description: mode.description,
        default: mode.default,
        condition_predicate: mode.condition_predicate,
        policy_assignments: modeAssignments.get(mode.name) ?? [],
      })),
      evaluation_rubric: {
        criteria: [
          "Preserves core Red-Green-Refactor invariant",
          "Eliminates destructive policy collisions without silent pruning",
          "Allows developer selection between fast-inline and strict-isolated modes",
          "Maintains 100% byte and component traceability to source frameworks",
        ],
        non_compensatory_invariants: [
          "Never suppress fast developer feedback in trivial bugfix contexts",
          "Never bypass worktree isolation when modifying cross-cutting architectural invariants",
        ],
      },
      status: "pending_agent_review",
    };

    const manifest: ModalSkillManifest = {
      name,
      description: `Unified modal semantic core for ${name}.`,
      version: "1.0.0",
      modes,
      tools: ["shell"],
      compatibility: ["claude-code", "gemini-cli", "opencode"],
      canonical_basis_dimensions: dimensions,
    };

    // 6. Build Synthesized CanonicalIRDocument
    const synthesizedDoc = buildSynthesizedCanonicalIR({
      slug,
      name,
      sources: matchedSourceSkills,
      coreComponents: invariantCoreComponents,
      policyComponents,
      now,
    });

    return {
      unified_skill_slug: slug,
      unified_skill_name: name,
      reconstructed_markdown: modalMarkdown,
      manifest,
      judgment_request: judgmentRequest,
      canonical_document: synthesizedDoc,
    };
  }
}

function isSkillMatchingIntent(skillSlugOrName: string, targetIntent: string): boolean {
  const normSkill = skillSlugOrName.toLowerCase().replace(/[^a-z0-9]/g, "");
  const normTarget = targetIntent.toLowerCase().replace(/[^a-z0-9]/g, "");

  if (normSkill === normTarget) return true;
  if (normTarget === "tdd" && (normSkill.includes("tdd") || normSkill.includes("testdriven"))) return true;
  if (normSkill.includes(normTarget) || normTarget.includes(normSkill)) return true;
  return false;
}

function isEquivalentComponent(a: ComponentDefinition, b: ComponentDefinition): boolean {
  if (a.dimension !== b.dimension) return false;
  const normA = a.name.toLowerCase().replace(/[^a-z0-9]/g, "");
  const normB = b.name.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (normA === normB) return true;
  return a.normative_statement === b.normative_statement;
}

function appendModalMarkdownSections(
  markdown: string,
  modes: SubstrateSkillMode[],
  assignments: Map<string, string[]>,
  policies: ComponentDefinition[],
): string {
  const modalLines = [
    "## Execution Modes",
    "",
    "This skill synthesizes multiple harness implementations into a single Modal Semantic Core.",
    "Select the appropriate execution mode based on task complexity and environment:",
    "",
  ];

  for (const mode of modes) {
    const defaultTag = mode.default ? " (default)" : "";
    modalLines.push(`### Mode: \`${mode.name}\`${defaultTag}`);
    modalLines.push(mode.description);
    if (mode.condition_predicate) {
      modalLines.push(`- **Condition Predicate:** \`${mode.condition_predicate}\``);
    }
    const policyIds = assignments.get(mode.name) ?? [];
    if (policyIds.length > 0) {
      modalLines.push("- **Active Policies:**");
      for (const id of policyIds) {
        const policy = policies.find((p) => p.id === id);
        if (policy) {
          modalLines.push(`  - **${policy.name}**: ${policy.normative_statement || policy.description}`);
        }
      }
    }
    modalLines.push("");
  }

  // Insert before the last section
  const lastSectionIdx = markdown.indexOf("## Preserved Remainder");
  if (lastSectionIdx !== -1) {
    return `${markdown.slice(0, lastSectionIdx)}${modalLines.join("\n")}\n${markdown.slice(lastSectionIdx)}`;
  }

  return `${markdown}\n\n${modalLines.join("\n")}`;
}

function buildSynthesizedCanonicalIR(params: {
  slug: string;
  name: string;
  sources: Array<{ document: CanonicalIRDocument; skill: Skill; components: ComponentDefinition[] }>;
  coreComponents: ComponentDefinition[];
  policyComponents: ComponentDefinition[];
  now: string;
}): CanonicalIRDocument {
  const frameworkId = "fmk:chimera-core";
  const commitSha = "0000000000000000000000000000000000000000";
  const skillId = `skill:${params.slug}:unified`;
  const skillVersionId = `skill-ver:${params.slug}:unified:${commitSha}`;

  const allComponents = [...params.coreComponents, ...params.policyComponents];

  return CanonicalIRDocumentSchema.parse({
    metamodel_version: METAMODEL_VERSION,
    basis_version: BASIS_VERSION,
    analyzer_version: "1.0.0",
    generated_at: params.now,
    framework: {
      id: frameworkId,
      name: "Chimera Synthesis Core",
      slug: "chimera-core",
      description: "Synthesized modal core repository",
      repository_url: "chimera://core",
      default_adapter: "agent-skills",
      created_at: params.now,
    },
    framework_version: {
      id: `fmk-ver:chimera-core:${commitSha}`,
      framework_id: frameworkId,
      commit_sha: commitSha,
      basis_version: BASIS_VERSION,
      analyzer_version: "1.0.0",
      snapshot_hash: "0".repeat(64),
      extracted_at: params.now,
      skills_count: 1,
      components_count: allComponents.length,
      remainder_metrics: {
        total_source_bytes: 0,
        normalized_bytes: 0,
        unnormalized_bytes: 0,
        unnormalized_remainder_ratio: 0,
        normative_coverage_ratio: 1,
      },
    },
    skills: [
      {
        id: skillId,
        framework_id: frameworkId,
        name: params.name,
        slug: params.slug,
        description: `Synthesized modal skill for ${params.name}`,
      },
    ],
    skill_versions: [
      {
        id: skillVersionId,
        skill_id: skillId,
        framework_version_id: `fmk-ver:chimera-core:${commitSha}`,
        provenance: {
          repository: "chimera://core",
          commit_sha: commitSha,
          file_path: `skills/${params.slug}/SKILL.md`,
          line_range: { start: 1, end: 1 },
          content_hash: "0".repeat(64),
          extraction_method: "deterministic-ast",
          analyzer_version: "1.0.0",
          basis_version: "1.0.0",
          confidence: 1,
          rationale: "Synthesized modal semantic core.",
        },
        component_ids: allComponents.map((c) => c.id),
        workflow_ids: [],
        artifact_ids: [],
        remainder: {
          slices: [],
          metrics: {
            total_source_bytes: 0,
            normalized_bytes: 0,
            unnormalized_bytes: 0,
            unnormalized_remainder_ratio: 0,
            normative_coverage_ratio: 1,
          },
        },
      },
    ],
    component_definitions: allComponents,
    component_instances: [],
    relationships: [],
    artifact_definitions: [],
    workflow_definitions: [],
    extraction_claims: [],
    remainder: {
      slices: [],
      metrics: {
        total_source_bytes: 0,
        normalized_bytes: 0,
        unnormalized_bytes: 0,
        unnormalized_remainder_ratio: 0,
        normative_coverage_ratio: 1,
      },
    },
  });
}

function titleCase(text: string): string {
  return text
    .split(/[-_\s]+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
