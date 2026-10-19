import { createHash } from "node:crypto";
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
import {
  SubstrateSkillModeSchema,
  SubstrateSkillRecordSchema,
  MetisSubstrateIndexSchema,
  type SubstrateSkillMode,
  type SubstrateSkillRecord,
  type MetisSubstrateIndex,
} from "../substrate/schema.js";
import {
  MicroSkillFrontmatterSchema,
  MicroSkillDependencySchema,
  HermeticScriptDescriptorSchema,
  HermeticReferenceDescriptorSchema,
  MicroSkillProvenanceSchema,
  ContextInContractSchema,
  ContextOutContractSchema,
  type MicroSkillFrontmatter,
  type MicroSkillDependency,
  type ContextInContract,
  type ContextOutContract,
  type MicroSkillProvenance,
} from "../substrate/manifest-schema.js";
import { parseMicroSkillFrontmatter } from "../substrate/manifest-parser.js";

export const CHIMERA_VERSION = "1.0.0" as const;

export const ModalSkillManifestSchema = z
  .object({
    name: z.string().min(1),
    description: z.string().default(""),
    version: z.string().default("1.0.0"),
    modes: z.array(SubstrateSkillModeSchema).min(1),
    tools: z.array(z.string()).default(["shell"]),
    compatibility: z
      .array(z.enum(["claude-code", "gemini-cli", "opencode"]))
      .default(["claude-code", "gemini-cli", "opencode"]),
    canonical_basis_dimensions: z.array(BasisDimensionSchema).default([]),
    aliases: z.array(z.string()).optional(),
    dependencies: z.array(MicroSkillDependencySchema).optional(),
    scripts: z.array(HermeticScriptDescriptorSchema).optional(),
    references: z.array(HermeticReferenceDescriptorSchema).optional(),
    provenance: MicroSkillProvenanceSchema.optional(),
    context_in: z.array(ContextInContractSchema).optional(),
    context_out: z.array(ContextOutContractSchema).optional(),
  })
  .passthrough();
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

export interface ModalCoreSynthesisInput {
  targetSkillSlug?: string;
  skillSlug?: string;
  targetSkillName?: string;
  skillName?: string;
  description?: string;
  sourceDocuments?: CanonicalIRDocument[];
  sharedComponents?: ComponentDefinition[];
  divergentComponents?:
    | Array<{
        mode: string;
        components: ComponentDefinition[];
      }>
    | Record<string, ComponentDefinition[]>;
  modeComponents?: Record<string, ComponentDefinition[]>;
  customModes?: SubstrateSkillMode[];
  modes?: SubstrateSkillMode[];
  modeBlocks?: Record<string, string>;
  coreBody?: string;
  equivalenceClassId?: string;
  sourceFrameworks?: string[];
  tools?: string[];
  compatibility?: Array<"claude-code" | "gemini-cli" | "opencode">;
  dependencies?: MicroSkillDependency[];
  context_in?: ContextInContract[];
  context_out?: ContextOutContract[];
  aliases?: string[];
  provenance?: MicroSkillProvenance;
}

export interface ChimeraSynthesisResult {
  unified_skill_slug: string;
  unified_skill_name: string;
  reconstructed_markdown: string;
  manifest: ModalSkillManifest;
  judgment_request: JudgmentRequest;
  canonical_document: CanonicalIRDocument;
}

export interface SynthesizedModalSkillResult extends ChimeraSynthesisResult {
  physical_skill_markdown: string;
  frontmatter: MicroSkillFrontmatter;
  skill_record: SubstrateSkillRecord;
  modes: SubstrateSkillMode[];
  shared_components: ComponentDefinition[];
  mode_assignments: Record<string, string[]>;
}

/**
 * Formats a ModalSkillManifest into valid YAML frontmatter compliant with MicroSkillFrontmatterSchema.
 */
function formatFrontmatterYaml(manifest: ModalSkillManifest): string {
  const lines: string[] = ["---"];

  lines.push(`name: ${JSON.stringify(manifest.name)}`);
  lines.push(`description: ${JSON.stringify(manifest.description || "")}`);
  lines.push(`version: ${JSON.stringify(manifest.version || "1.0.0")}`);

  if (manifest.aliases && manifest.aliases.length > 0) {
    lines.push("aliases:");
    for (const a of manifest.aliases) {
      lines.push(`  - ${JSON.stringify(a)}`);
    }
  }

  const tools = manifest.tools && manifest.tools.length > 0 ? manifest.tools : ["shell"];
  lines.push("tools:");
  for (const t of tools) {
    lines.push(`  - ${JSON.stringify(t)}`);
  }

  const compatibility =
    manifest.compatibility && manifest.compatibility.length > 0
      ? manifest.compatibility
      : ["claude-code", "gemini-cli", "opencode"];
  lines.push("compatibility:");
  for (const c of compatibility) {
    lines.push(`  - ${JSON.stringify(c)}`);
  }

  if (manifest.canonical_basis_dimensions && manifest.canonical_basis_dimensions.length > 0) {
    lines.push("canonical_basis_dimensions:");
    for (const d of manifest.canonical_basis_dimensions) {
      lines.push(`  - ${JSON.stringify(d)}`);
    }
  }

  if (manifest.context_in && manifest.context_in.length > 0) {
    lines.push("context_in:");
    for (const item of manifest.context_in) {
      lines.push(`  - type: ${JSON.stringify(item.type)}`);
      lines.push(`    required: ${item.required !== false}`);
      if (item.fallback) lines.push(`    fallback: ${JSON.stringify(item.fallback)}`);
      if (item.description) lines.push(`    description: ${JSON.stringify(item.description)}`);
    }
  }

  if (manifest.context_out && manifest.context_out.length > 0) {
    lines.push("context_out:");
    for (const item of manifest.context_out) {
      lines.push(`  - type: ${JSON.stringify(item.type)}`);
      lines.push(`    required: ${item.required !== false}`);
      if (item.description) lines.push(`    description: ${JSON.stringify(item.description)}`);
    }
  }

  if (manifest.dependencies && manifest.dependencies.length > 0) {
    lines.push("dependencies:");
    for (const dep of manifest.dependencies) {
      lines.push(`  - id: ${JSON.stringify(dep.id)}`);
      lines.push(`    kind: ${JSON.stringify(dep.kind)}`);
      if (dep.mode) lines.push(`    mode: ${JSON.stringify(dep.mode)}`);
      lines.push(`    required: ${dep.required !== false}`);
      if (dep.description) lines.push(`    description: ${JSON.stringify(dep.description)}`);
    }
  }

  if (manifest.provenance) {
    lines.push("provenance:");
    lines.push(`  canonical_ast_hash: ${JSON.stringify(manifest.provenance.canonical_ast_hash)}`);
    lines.push(`  primary_source: ${JSON.stringify(manifest.provenance.primary_source)}`);
    if (manifest.provenance.lineage_sources && manifest.provenance.lineage_sources.length > 0) {
      lines.push("  lineage_sources:");
      for (const s of manifest.provenance.lineage_sources) {
        lines.push(`    - ${JSON.stringify(s)}`);
      }
    }
  }

  if (manifest.modes && manifest.modes.length > 0) {
    lines.push("modes:");
    for (const mode of manifest.modes) {
      lines.push(`  - name: ${JSON.stringify(mode.name)}`);
      lines.push(`    description: ${JSON.stringify(mode.description)}`);
      if (mode.default) {
        lines.push(`    default: true`);
      }
      if (mode.condition_predicate) {
        lines.push(`    condition_predicate: ${JSON.stringify(mode.condition_predicate)}`);
      }
    }
  }

  lines.push("---");
  return lines.join("\n");
}

/**
 * Renders physical SKILL.md content formatted with valid YAML frontmatter compliant
 * with MicroSkillFrontmatterSchema, shared core markdown body, and conditional execution
 * blocks keyed by active mode under an `## Execution Modes` header.
 */
export function renderModalSkillMarkdown(
  manifest: ModalSkillManifest,
  coreBody: string,
  modeBlocks: Record<string, string> = {},
): string {
  const frontmatterYaml = formatFrontmatterYaml(manifest);

  const sections: string[] = [];
  // Strip any existing "## Execution Modes" from coreBody to avoid duplicate sections
  const cleanedCore = coreBody.replace(/\n*## Execution Modes[\s\S]*$/, "").trim();
  if (cleanedCore) {
    sections.push(cleanedCore);
  } else {
    sections.push(`# ${manifest.name}\n\n${manifest.description}`);
  }

  if (manifest.modes && manifest.modes.length > 0) {
    const modalLines: string[] = [
      "## Execution Modes",
      "",
      "This skill synthesizes multiple execution modes into a single Modal Semantic Core. Select the appropriate mode based on task requirements:",
      "",
    ];

    for (const mode of manifest.modes) {
      const defaultTag = mode.default ? " (default)" : "";
      modalLines.push(`### Mode: \`${mode.name}\`${defaultTag}`);
      modalLines.push(mode.description);
      if (mode.condition_predicate) {
        modalLines.push(`- **Condition Predicate:** \`${mode.condition_predicate}\``);
      }
      const blockContent = modeBlocks[mode.name]?.trim();
      if (blockContent) {
        modalLines.push("");
        modalLines.push(blockContent);
      }
      modalLines.push("");
    }

    sections.push(modalLines.join("\n").trim());
  }

  return `${frontmatterYaml}\n\n${sections.join("\n\n")}\n`;
}

/**
 * Resolves the active execution mode for a skill from the declared modes list.
 * Selects the matching mode if specified.
 * Falls back to the mode marked `default: true`, or the first mode in the list if no default is declared.
 */
export function resolveActiveSkillMode(
  modes: SubstrateSkillMode[],
  requestedMode?: string,
): SubstrateSkillMode {
  if (!modes || modes.length === 0) {
    throw new Error("No modes available to resolve");
  }

  if (requestedMode) {
    const matched = modes.find((m) => m.name === requestedMode);
    if (matched) {
      return matched;
    }
  }

  const defaultMode = modes.find((m) => m.default === true);
  if (defaultMode) {
    return defaultMode;
  }

  return modes[0]!;
}

/**
 * Registers a synthesized modal skill in the Metis Substrate canonical index.
 * Updates stats and index timestamp, ensuring index schema validity.
 */
export function registerModalSkillInSubstrate(
  substrateIndex: MetisSubstrateIndex,
  skillRecord: SubstrateSkillRecord,
): MetisSubstrateIndex {
  const validatedRecord = SubstrateSkillRecordSchema.parse(skillRecord);
  const validatedIndex = MetisSubstrateIndexSchema.parse(substrateIndex);

  const updatedSkills = {
    ...validatedIndex.skills,
    [validatedRecord.slug]: validatedRecord,
  };

  const updatedStats = {
    ...validatedIndex.stats,
    total_skills: Object.keys(updatedSkills).length,
  };

  const updatedIndex: MetisSubstrateIndex = {
    ...validatedIndex,
    skills: updatedSkills,
    stats: updatedStats,
    updated_at: new Date().toISOString(),
  };

  return MetisSubstrateIndexSchema.parse(updatedIndex);
}

/**
 * Synthesizes a unified Modal Semantic Core from shared invariant components and divergent mode-specific components.
 * Emits physical SKILL.md markdown with MicroSkillFrontmatterSchema compliant YAML frontmatter and conditional execution blocks.
 */
export function synthesizeModalSemanticCore(
  input: ModalCoreSynthesisInput,
): SynthesizedModalSkillResult {
  const rawSlug = input.targetSkillSlug ?? input.skillSlug;
  if (!rawSlug) {
    throw new Error("Target skill slug must be provided in ModalCoreSynthesisInput");
  }
  const slug = rawSlug.toLowerCase().replace(/[^a-z0-9_-]+/g, "-");
  const name = input.targetSkillName ?? input.skillName ?? titleCase(slug);
  const description =
    input.description ?? `Unified modal semantic core for ${name}, synthesizing best practices across harnesses.`;
  const equivalenceClassId = input.equivalenceClassId ?? `eq:${slug}`;
  const now = new Date().toISOString();

  const invariantCoreComponents: ComponentDefinition[] = [];
  const modeComponentsMap = new Map<string, ComponentDefinition[]>();

  if (input.sharedComponents) {
    for (const c of input.sharedComponents) {
      if (!invariantCoreComponents.some((existing) => isEquivalentComponent(existing, c))) {
        invariantCoreComponents.push(c);
      }
    }
  }

  if (input.modeComponents) {
    for (const [modeName, comps] of Object.entries(input.modeComponents)) {
      if (!modeComponentsMap.has(modeName)) {
        modeComponentsMap.set(modeName, []);
      }
      modeComponentsMap.get(modeName)!.push(...comps);
    }
  }

  if (input.divergentComponents) {
    if (Array.isArray(input.divergentComponents)) {
      for (const item of input.divergentComponents) {
        if (!modeComponentsMap.has(item.mode)) {
          modeComponentsMap.set(item.mode, []);
        }
        modeComponentsMap.get(item.mode)!.push(...item.components);
      }
    } else {
      for (const [modeName, comps] of Object.entries(input.divergentComponents)) {
        if (!modeComponentsMap.has(modeName)) {
          modeComponentsMap.set(modeName, []);
        }
        modeComponentsMap.get(modeName)!.push(...comps);
      }
    }
  }

  const matchedSourceSkills: Array<{
    document: CanonicalIRDocument;
    skill: Skill;
    version?: SkillVersion;
    components: ComponentDefinition[];
  }> = [];

  if (input.sourceDocuments && input.sourceDocuments.length > 0) {
    for (const doc of input.sourceDocuments) {
      CanonicalIRDocumentSchema.parse(doc);
      for (const skill of doc.skills) {
        if (isSkillMatchingIntent(skill.slug, slug) || isSkillMatchingIntent(skill.name, slug)) {
          const version = doc.skill_versions.find((v) => v.skill_id === skill.id);
          const components = doc.component_definitions.filter((c) =>
            version ? version.component_ids.includes(c.id) : true,
          );
          matchedSourceSkills.push({ document: doc, skill, version, components });
        }
      }
    }

    const allComponents = matchedSourceSkills.flatMap((s) => s.components);
    for (const component of allComponents) {
      if (component.dimension === "Policies") {
        const lower = `${component.name} ${component.description} ${component.normative_statement ?? ""}`.toLowerCase();
        let targetMode = "standard";
        if (lower.includes("fast") || lower.includes("inline") || lower.includes("quick")) {
          targetMode = "fast-inline";
        } else if (
          lower.includes("strict") ||
          lower.includes("isolated") ||
          lower.includes("worktree") ||
          lower.includes("review")
        ) {
          targetMode = "strict-isolated";
        }
        if (!modeComponentsMap.has(targetMode)) {
          modeComponentsMap.set(targetMode, []);
        }
        modeComponentsMap.get(targetMode)!.push(component);
      } else {
        if (!invariantCoreComponents.some((existing) => isEquivalentComponent(existing, component))) {
          invariantCoreComponents.push(component);
        }
      }
    }
  }

  const modes: SubstrateSkillMode[] = input.modes ?? input.customModes ?? [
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

  for (const modeName of modeComponentsMap.keys()) {
    if (!modes.some((m) => m.name === modeName)) {
      modes.push({
        name: modeName,
        description: `Execution mode for ${modeName}`,
      });
    }
  }

  if (!modes.some((m) => m.default)) {
    const std = modes.find((m) => m.name === "standard");
    if (std) {
      std.default = true;
    } else if (modes.length > 0) {
      modes[0]!.default = true;
    }
  }

  const modeAssignments: Record<string, string[]> = {};
  const modeBlocks: Record<string, string> = { ...(input.modeBlocks ?? {}) };

  for (const mode of modes) {
    const comps = modeComponentsMap.get(mode.name) ?? [];
    modeAssignments[mode.name] = comps.map((c) => c.id);

    if (!modeBlocks[mode.name] && comps.length > 0) {
      const lines: string[] = [];
      for (const comp of comps) {
        lines.push(`- **${comp.name}**: ${comp.normative_statement || comp.description}`);
      }
      modeBlocks[mode.name] = lines.join("\n");
    }
  }

  let coreBody = input.coreBody;
  if (!coreBody) {
    const coreLines: string[] = [
      `# ${name}`,
      "",
      description,
      "",
      "## Invariant Shared Core",
      "",
    ];

    const contracts = invariantCoreComponents.filter((c) => c.dimension === "Contracts");
    if (contracts.length > 0) {
      coreLines.push("### Contracts & Invariants");
      for (const c of contracts) {
        coreLines.push(`- **${c.name}**: ${c.normative_statement || c.description}`);
      }
      coreLines.push("");
    }

    const operations = invariantCoreComponents.filter((c) => c.dimension === "Operations");
    if (operations.length > 0) {
      coreLines.push("### Operational Core");
      for (const op of operations) {
        coreLines.push(`- **${op.name}**: ${op.description}`);
      }
      coreLines.push("");
    }

    const others = invariantCoreComponents.filter(
      (c) => c.dimension !== "Contracts" && c.dimension !== "Operations",
    );
    if (others.length > 0) {
      coreLines.push("### Core Specifications");
      for (const o of others) {
        coreLines.push(`- **${o.name}** (${o.dimension}): ${o.normative_statement || o.description}`);
      }
      coreLines.push("");
    }

    coreBody = coreLines.join("\n").trim();
  }

  const allPolicyComponents = Array.from(modeComponentsMap.values()).flat();
  const allComponents = [...invariantCoreComponents, ...allPolicyComponents];
  const dimensions = [...new Set(allComponents.map((c) => c.dimension))] as BasisDimension[];
  if (allPolicyComponents.length > 0 && !dimensions.includes("Policies")) {
    dimensions.push("Policies");
  }
  if (dimensions.length === 0) {
    dimensions.push("Contracts");
  }

  const manifest: ModalSkillManifest = {
    name,
    description,
    version: "1.0.0",
    modes,
    tools: input.tools ?? ["shell"],
    compatibility: input.compatibility ?? ["claude-code", "gemini-cli", "opencode"],
    canonical_basis_dimensions: dimensions,
    aliases: input.aliases,
    context_in: input.context_in,
    context_out: input.context_out,
    dependencies: input.dependencies,
    provenance: input.provenance,
  };

  const physicalSkillMarkdown = renderModalSkillMarkdown(manifest, coreBody, modeBlocks);
  const parsedFrontmatter = parseMicroSkillFrontmatter(physicalSkillMarkdown);

  const contentHash = createHash("sha256").update(physicalSkillMarkdown, "utf8").digest("hex");
  const sourceFrameworks = input.sourceFrameworks ?? [
    ...new Set(matchedSourceSkills.map((s) => s.document.framework.id)),
  ];

  const skillRecord: SubstrateSkillRecord = {
    slug,
    name,
    description,
    version: "1.0.0",
    source_frameworks: sourceFrameworks.length > 0 ? sourceFrameworks : ["chimera://core"],
    component_ids: allComponents.map((c) => c.id),
    remainder_slice_ids: matchedSourceSkills.flatMap((s) => s.version?.remainder.slices.map((sl) => sl.id) ?? []),
    content_hash: contentHash,
    canonical_basis_dimensions: dimensions,
    physical_path: `skills/${slug}`,
    verification_suite_path: `skills/${slug}/tests/verify.test.ts`,
    modes,
    digested_at: now,
  };

  const sourceSkillSummaries =
    matchedSourceSkills.length > 0
      ? matchedSourceSkills.map((s) => ({
          framework_id: s.document.framework.id,
          skill_slug: s.skill.slug,
          component_count: s.components.length,
          differing_policies: s.components
            .filter((c) => c.dimension === "Policies")
            .map((c) => `${c.name}: ${c.normative_statement}`),
        }))
      : [
          {
            framework_id: "chimera://core",
            skill_slug: slug,
            component_count: allComponents.length,
            differing_policies: allPolicyComponents.map((c) => `${c.name}: ${c.normative_statement || c.description}`),
          },
        ];

  const judgmentRequestId = `judgment:synthesis:${createHash("sha256")
    .update(`${equivalenceClassId}:${slug}:${allComponents.map((c) => c.id).join(",")}`)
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
      policy_assignments: modeAssignments[mode.name] ?? [],
    })),
    evaluation_rubric: {
      criteria: [
        `Preserves core invariant contracts and operations for ${name}`,
        "Eliminates destructive policy collisions without silent pruning",
        "Allows developer selection across declared execution modes",
        "Maintains component traceability to source frameworks",
      ],
      non_compensatory_invariants: [
        "Never suppress developer feedback in fast iteration contexts",
        "Never bypass isolation when modifying cross-cutting architectural invariants",
      ],
    },
    status: "pending_agent_review",
  };

  const synthesizedDoc = buildSynthesizedCanonicalIR({
    slug,
    name,
    sources: matchedSourceSkills,
    coreComponents: invariantCoreComponents,
    policyComponents: allPolicyComponents,
    now,
  });

  return {
    unified_skill_slug: slug,
    unified_skill_name: name,
    physical_skill_markdown: physicalSkillMarkdown,
    reconstructed_markdown: physicalSkillMarkdown,
    manifest,
    frontmatter: parsedFrontmatter.frontmatter,
    skill_record: skillRecord,
    modes,
    shared_components: invariantCoreComponents,
    mode_assignments: modeAssignments,
    judgment_request: judgmentRequest,
    canonical_document: synthesizedDoc,
  };
}

/**
 * Chimera Dialectical Synthesis Engine
 *
 * Merges competing implementations of an equivalence class into a single unified Modal Semantic Core.
 * Extracts the invariant shared core statements and parameterizes divergent policies into
 * named execution modes declared in frontmatter (`modes: [standard, fast-inline, strict-isolated]`).
 * Emits ADR-0031 compliant `JudgmentRequest` artifacts for external agent validation.
 */
export class ChimeraSynthesizer {
  synthesizeModalCore(input: ChimeraSynthesisInput): ChimeraSynthesisResult {
    return synthesizeModalSemanticCore(input);
  }

  synthesizeModalSemanticCore(input: ModalCoreSynthesisInput): SynthesizedModalSkillResult {
    return synthesizeModalSemanticCore(input);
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

function normalizeComponentForCanonicalIR(
  comp: ComponentDefinition,
  frameworkSlug: string,
  skillSlug: string,
  commitSha: string,
): ComponentDefinition {
  const compIdPattern =
    /^cmp:[a-z0-9_-]+:[a-z0-9_-]+:(Contracts|Operations|Workflows|Traits|Policies|Artifacts|State|Adapters|Verification):[a-z0-9_-]+$/;

  const compSlug = comp.name.toLowerCase().replace(/[^a-z0-9_-]+/g, "-") || "comp";
  const id = compIdPattern.test(comp.id)
    ? comp.id
    : `cmp:${frameworkSlug}:${skillSlug}:${comp.dimension}:${compSlug}`;

  const provenance =
    comp.provenance &&
    typeof comp.provenance === "object" &&
    "commit_sha" in comp.provenance &&
    typeof comp.provenance.commit_sha === "string" &&
    /^[a-f0-9]{40}$/.test(comp.provenance.commit_sha)
      ? comp.provenance
      : {
          repository: "chimera://core",
          commit_sha: commitSha,
          file_path: `skills/${skillSlug}/SKILL.md`,
          line_range: { start: 1, end: 1 },
          content_hash: "0".repeat(64),
          extraction_method: "deterministic-ast" as const,
          analyzer_version: "1.0.0",
          basis_version: "1.0.0",
          confidence: 1,
          rationale: "Synthesized modal semantic core component.",
        };

  const normative_statement = comp.normative_statement || comp.description || comp.name;

  let attributes: Record<string, unknown> = { ...(comp.attributes ?? {}) };
  switch (comp.dimension) {
    case "Contracts":
      attributes = {
        preconditions: Array.isArray(attributes.preconditions) ? attributes.preconditions : [],
        postconditions: Array.isArray(attributes.postconditions) ? attributes.postconditions : [],
        invariants: Array.isArray(attributes.invariants)
          ? attributes.invariants
          : [normative_statement],
        required_capabilities: Array.isArray(attributes.required_capabilities)
          ? attributes.required_capabilities
          : [],
        ...attributes,
      };
      break;
    case "Policies":
      attributes = {
        guardrail_type:
          typeof attributes.guardrail_type === "string" ? attributes.guardrail_type : "behavioral",
        enforcement_level:
          typeof attributes.enforcement_level === "string"
            ? attributes.enforcement_level
            : "mandatory",
        rules: Array.isArray(attributes.rules) ? attributes.rules : [normative_statement],
        ...attributes,
      };
      break;
    case "Operations":
      attributes = {
        execution_type:
          typeof attributes.execution_type === "string" ? attributes.execution_type : "shell",
        side_effects: Array.isArray(attributes.side_effects) ? attributes.side_effects : [],
        ...attributes,
      };
      break;
    case "Workflows":
      attributes = {
        workflow_type:
          typeof attributes.workflow_type === "string" ? attributes.workflow_type : "sequential",
        phases: Array.isArray(attributes.phases) ? attributes.phases : ["execution"],
        terminal_conditions: Array.isArray(attributes.terminal_conditions)
          ? attributes.terminal_conditions
          : ["success"],
        transition_edges: Array.isArray(attributes.transition_edges)
          ? attributes.transition_edges
          : [],
        ...attributes,
      };
      break;
    case "Traits":
      attributes = {
        heuristics: Array.isArray(attributes.heuristics) ? attributes.heuristics : [],
        ...attributes,
      };
      break;
    case "Artifacts":
      attributes = {
        artifact_type:
          typeof attributes.artifact_type === "string" ? attributes.artifact_type : "file",
        persistence_scope:
          typeof attributes.persistence_scope === "string"
            ? attributes.persistence_scope
            : "session",
        ...attributes,
      };
      break;
    case "State":
      attributes = {
        state_scope: typeof attributes.state_scope === "string" ? attributes.state_scope : "local",
        storage_backend:
          typeof attributes.storage_backend === "string" ? attributes.storage_backend : "memory",
        keys: Array.isArray(attributes.keys) ? attributes.keys : [],
        ...attributes,
      };
      break;
    case "Adapters":
      attributes = {
        target_platform:
          typeof attributes.target_platform === "string" ? attributes.target_platform : "posix",
        connection_config:
          typeof attributes.connection_config === "object" && attributes.connection_config
            ? attributes.connection_config
            : {},
        ...attributes,
      };
      break;
    case "Verification":
      attributes = {
        oracle_type:
          typeof attributes.oracle_type === "string"
            ? attributes.oracle_type
            : "automated-test",
        pass_criteria: Array.isArray(attributes.pass_criteria)
          ? attributes.pass_criteria
          : ["exit_code_zero"],
        assertion_rules: Array.isArray(attributes.assertion_rules) ? attributes.assertion_rules : [],
        verdict_mapping:
          typeof attributes.verdict_mapping === "object" && attributes.verdict_mapping
            ? attributes.verdict_mapping
            : { pass: "PASS", fail: "FAIL" },
        ...attributes,
      };
      break;
  }

  return {
    ...comp,
    id,
    normative_statement,
    provenance,
    attributes,
  } as ComponentDefinition;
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

  const rawComponents = [...params.coreComponents, ...params.policyComponents];
  const allComponents = rawComponents.map((c) =>
    normalizeComponentForCanonicalIR(c, "chimera-core", params.slug, commitSha),
  );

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
