import { z } from "zod";
import { NormalizedRelativePathSchema } from "../ingestion/manifest.js";
import { parseMicroSkillFrontmatter } from "../substrate/manifest-parser.js";
import {
  isHermeticLocalPath,
  type MicroSkillDependency,
} from "../substrate/manifest-schema.js";
import {
  buildSkillCatalog,
  SkillCatalogCandidateInputSchema,
  SkillCatalogSchema,
  type SkillCatalogCandidateInput,
  type SkillCatalog,
} from "./candidate-catalog.js";
import { recommendSkill, SkillRecommendationTaskSchema } from "./recommendation.js";
import { sha256 } from "./digest.js";
import {
  planTaskRoute,
  RouteSkillSchema,
  RouteTaskSchema,
  type RouteSkill,
  type TaskRouteDecision,
} from "./route-planner.js";
import {
  MasterThreadManifestSchema,
  type MasterThreadManifest,
} from "../reconstruction/moirai-schema.js";

export const NAVIGATION_PROJECTION_VERSION = "1.0.0" as const;

export const NAVIGATION_PROJECTION_PATHS = {
  masterPath: ".ariadne/metis/navigation/master-path.json",
  skillCatalog: ".ariadne/metis/navigation/skill-catalog.json",
  generationManifest: ".ariadne/metis/navigation/generation-manifest.json",
  navigatorSkill: ".agents/skills/ariadne-navigator/SKILL.md",
} as const;

export const NavigationProjectionSkillSchema = z.object({
  candidate: SkillCatalogCandidateInputSchema,
  source_path: NormalizedRelativePathSchema,
  content: z.string().min(1),
  source_content_hash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  supporting_files: z.array(z.object({
    path: z.string().min(1).refine(isHermeticLocalPath, {
      message: "Skill support path must be local and cannot contain parent directory traversal",
    }),
    content: z.string(),
    source_content_hash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  })).default([]),
});
export type NavigationProjectionSkill = z.input<typeof NavigationProjectionSkillSchema>;

export const NavigationProjectionInputSchema = z.object({
  snapshot_id: z.string().min(1),
  declared_overlays: z.array(z.string().min(1)).default([]),
  master_thread: MasterThreadManifestSchema,
  skills: z.array(NavigationProjectionSkillSchema).min(1),
  /** Existing unmanaged skill names. Previously managed paths are reconciled by promotion. */
  existing_skill_slugs: z.array(z.string().min(1)).default([]),
});
export type NavigationProjectionInput = z.input<typeof NavigationProjectionInputSchema>;

export const NavigationProjectionFileSchema = z.object({
  path: NormalizedRelativePathSchema,
  role: z.enum(["master-path", "skill-catalog", "navigator", "accepted-skill", "candidate-skill", "generation-manifest"]),
  content: z.string(),
  content_hash: z.string().regex(/^[a-f0-9]{64}$/),
  byte_length: z.number().int().nonnegative(),
  executable: z.boolean().optional(),
}).strict();
export type NavigationProjectionFile = z.infer<typeof NavigationProjectionFileSchema>;

const GateStateSnapshotSchema = z.object({
  status: z.literal("passed"),
  gates: z.record(z.string(), z.literal(true)),
  attestations: z.array(z.object({
    attestation_id: z.string().uuid(),
    evaluated_at: z.string().datetime({ offset: true }),
    tested_skills: z.array(z.string().min(1)),
  })),
});

export const NavigationProvenanceLinkSchema = z.object({
  output_path: NormalizedRelativePathSchema,
  snapshot_id: z.string().min(1),
  source_ref: z.string().min(1),
  source_path: z.string().optional(),
  source_content_hash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  skill_id: z.string().optional(),
});
export type NavigationProvenanceLink = z.infer<typeof NavigationProvenanceLinkSchema>;

export const NavigationGenerationManifestSchema = z.object({
  schema_version: z.literal("1.0.0"),
  snapshot_id: z.string().min(1),
  gate_state: GateStateSnapshotSchema,
  declared_overlays: z.array(z.string().min(1)),
  generator_version: z.literal(NAVIGATION_PROJECTION_VERSION),
  expected_outputs: z.array(NormalizedRelativePathSchema).min(1),
  output_digests: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)),
  provenance_links: z.array(NavigationProvenanceLinkSchema),
}).superRefine((manifest, context) => {
  const outputs = new Set(manifest.expected_outputs);
  if (outputs.size !== manifest.expected_outputs.length) {
    context.addIssue({ code: "custom", path: ["expected_outputs"], message: "Expected output paths must be unique" });
  }
  const manifestPath = NAVIGATION_PROJECTION_PATHS.generationManifest;
  for (const path of manifest.expected_outputs) {
    if (path !== manifestPath && !Object.hasOwn(manifest.output_digests, path)) {
      context.addIssue({ code: "custom", path: ["output_digests", path], message: `Missing output digest for '${path}'` });
    }
  }
  for (const path of Object.keys(manifest.output_digests)) {
    if (!outputs.has(path) || path === manifestPath) {
      context.addIssue({ code: "custom", path: ["output_digests", path], message: `Digest path '${path}' is not a digestible managed output` });
    }
  }
  for (const [index, link] of manifest.provenance_links.entries()) {
    if (link.snapshot_id !== manifest.snapshot_id) {
      context.addIssue({ code: "custom", path: ["provenance_links", index, "snapshot_id"], message: "Every provenance link must resolve to the approved snapshot" });
    }
    if (!outputs.has(link.output_path)) {
      context.addIssue({ code: "custom", path: ["provenance_links", index, "output_path"], message: "Provenance output must be in the expected output set" });
    }
  }
});
export type NavigationGenerationManifest = z.infer<typeof NavigationGenerationManifestSchema>;

export interface NavigationProjection {
  snapshot_id: string;
  catalog: SkillCatalog;
  master_path: MasterThreadManifest;
  route_skills: RouteSkill[];
  outputs: NavigationProjectionFile[];
  generation_manifest: NavigationGenerationManifest;
}

export class NavigationSlugConflictError extends Error {
  readonly slug: string;

  constructor(slug: string) {
    super(`Generated skill slug '${slug}' conflicts with an existing skill; refusing to overwrite it`);
    this.name = "NavigationSlugConflictError";
    this.slug = slug;
  }
}

/**
 * Turns one approved substrate snapshot into the complete static navigation
 * output set. It is pure and deterministic so the promotion layer can stage,
 * validate, and atomically activate the returned files.
 */
export function compileNavigationProjection(inputValue: unknown): NavigationProjection {
  const input = NavigationProjectionInputSchema.parse(inputValue);
  const thread = MasterThreadManifestSchema.parse(input.master_thread);
  const catalog = buildSkillCatalog(withMasterPhaseCapabilities(
    input.skills.map(({ candidate }) => candidate),
    thread,
  ));
  if (catalog.skills.length === 0) {
    throw new Error("Navigation projection requires at least one gate-approved skill");
  }
  const acceptedSkillsById = new Map(
    catalog.skills.map((entry) => [entry.skill_id, entry] as const),
  );
  const sourceById = new Map(input.skills.map((skill) => [skill.candidate.manifest.name, skill] as const));
  const slugBySkillId = new Map<string, string>();
  const usedSlugs = new Set<string>();
  const existingSlugs = new Set(input.existing_skill_slugs.map(normalizeSkillSlug));
  if (existingSlugs.has("ariadne-navigator")) {
    throw new NavigationSlugConflictError("ariadne-navigator");
  }
  for (const existingSlug of input.existing_skill_slugs) usedSlugs.add(normalizeSkillSlug(existingSlug));
  usedSlugs.add("ariadne-navigator");

  for (const entry of catalog.skills) {
    const slug = normalizeSkillSlug(entry.manifest.name);
    if (usedSlugs.has(slug)) throw new NavigationSlugConflictError(slug);
    usedSlugs.add(slug);
    slugBySkillId.set(entry.skill_id, slug);
    const source = sourceById.get(entry.skill_id);
    if (!source) throw new Error(`Approved skill '${entry.skill_id}' is missing its canonical content source`);
    const parsedSource = parseMicroSkillFrontmatter(source.content);
    if (parsedSource.frontmatter.name !== entry.manifest.name) {
      throw new Error(`Skill source '${source.source_path}' declares '${parsedSource.frontmatter.name}', expected '${entry.manifest.name}'`);
    }
    const actualHash = sha256(source.content);
    if (source.source_content_hash && source.source_content_hash !== actualHash) {
      throw new Error(`Skill source '${source.source_path}' content hash does not match the approved snapshot`);
    }
    const declaredSupportFiles = new Set([
      ...entry.manifest.scripts.map((file) => file.path),
      ...entry.manifest.references.map((file) => file.path),
    ]);
    const suppliedSupportFiles = new Set(source.supporting_files.map((file) => file.path));
    for (const path of declaredSupportFiles) {
      if (!suppliedSupportFiles.has(path)) {
        throw new Error(`Skill '${entry.skill_id}' is missing declared support file '${path}'`);
      }
    }
    if (suppliedSupportFiles.size !== source.supporting_files.length) {
      throw new Error(`Skill '${entry.skill_id}' has duplicate support file paths`);
    }
    for (const file of source.supporting_files) {
      const hash = sha256(file.content);
      if (file.source_content_hash && file.source_content_hash !== hash) {
        throw new Error(`Skill support file '${file.path}' content hash does not match the approved snapshot`);
      }
    }
    for (const dependency of entry.manifest.dependencies) {
      if (!acceptedSkillsById.has(dependency.id)) {
        throw new Error(`Skill '${entry.skill_id}' references dependency '${dependency.id}' outside the gate-approved snapshot`);
      }
    }
  }

  for (const phase of thread.phases) {
    const approvedSkill = acceptedSkillsById.get(phase.active_micro_skill_id);
    if (!approvedSkill) {
      throw new Error(`Master Path phase '${phase.id}' references skill '${phase.active_micro_skill_id}' without a gate-approved projection`);
    }
    const provenance = thread.provenance_digests[phase.id];
    if (!provenance || provenance.active_skill_id !== phase.active_micro_skill_id) {
      throw new Error(`Master Path phase '${phase.id}' has no matching approved-skill provenance`);
    }
  }

  const routeSkills = routeSkillsFromCatalog(catalog, thread);
  const gateState = createGateStateSnapshot(catalog);
  const overlays = [...new Set(input.declared_overlays)].sort((left, right) => left.localeCompare(right));
  const skillProvenance = catalog.skills.map((entry) => {
    const source = sourceById.get(entry.skill_id)!;
    return {
      skill_id: entry.skill_id,
      slug: slugBySkillId.get(entry.skill_id)!,
      path: `.agents/skills/${slugBySkillId.get(entry.skill_id)!}/SKILL.md`,
      source_path: source.source_path,
      source_content_hash: sha256(source.content),
      source_snapshot_id: input.snapshot_id,
    };
  });

  const masterPath = {
    schema_version: "1.0.0",
    snapshot_id: input.snapshot_id,
    gate_state: gateState,
    declared_overlays: overlays,
    ...thread,
    phase_provenance: Object.fromEntries(thread.phases.map((phase) => [
      phase.id,
      { ...thread.provenance_digests[phase.id]!, source_snapshot_id: input.snapshot_id },
    ])),
    skill_references: thread.phases.map((phase) => {
      const skill = skillProvenance.find((item) => item.skill_id === phase.active_micro_skill_id)!;
      return {
        phase_id: phase.id,
        skill_id: phase.active_micro_skill_id,
        path: skill.path,
        snapshot_id: input.snapshot_id,
        canonical_ast_hash: thread.provenance_digests[phase.id]!.canonical_ast_hash,
      };
    }),
    route_skills: routeSkills,
  };
  const catalogDocument = {
    schema_version: "1.0.0",
    snapshot_id: input.snapshot_id,
    gate_state: gateState,
    declared_overlays: overlays,
    skills: catalog.skills.map((entry) => ({
      ...entry,
      source_snapshot_id: input.snapshot_id,
      projection_path: skillProvenance.find((item) => item.skill_id === entry.skill_id)!.path,
      source: skillProvenance.find((item) => item.skill_id === entry.skill_id),
    })),
    rejected: catalog.rejected,
  };

  const generated: NavigationProjectionFile[] = [];
  const provenanceLinks: NavigationProvenanceLink[] = [];
  addJsonOutput(generated, NAVIGATION_PROJECTION_PATHS.masterPath, "master-path", masterPath);
  addJsonOutput(generated, NAVIGATION_PROJECTION_PATHS.skillCatalog, "skill-catalog", catalogDocument);
  addTextOutput(
    generated,
    NAVIGATION_PROJECTION_PATHS.navigatorSkill,
    "navigator",
    renderUniversalNavigatorSkill(input.snapshot_id),
  );
  for (const skill of catalog.skills) {
    const source = sourceById.get(skill.skill_id)!;
    const path = `.agents/skills/${slugBySkillId.get(skill.skill_id)!}/SKILL.md`;
    addTextOutput(generated, path, "accepted-skill", source.content);
    provenanceLinks.push({
      output_path: path,
      snapshot_id: input.snapshot_id,
      source_ref: "approved-substrate-skill",
      source_path: source.source_path,
      source_content_hash: sha256(source.content),
      skill_id: skill.skill_id,
    });
    for (const supportFile of source.supporting_files) {
      const supportPath = `${path.slice(0, path.lastIndexOf("/"))}/${supportFile.path}`;
      const executable = skill.manifest.scripts.find((script) => script.path === supportFile.path)?.executable;
      addTextOutput(generated, supportPath, "accepted-skill", supportFile.content, executable);
      provenanceLinks.push({
        output_path: supportPath,
        snapshot_id: input.snapshot_id,
        source_ref: "approved-substrate-skill-support-file",
        source_path: `${source.source_path.slice(0, source.source_path.lastIndexOf("/"))}/${supportFile.path}`,
        source_content_hash: sha256(supportFile.content),
        skill_id: skill.skill_id,
      });
    }
  }

  const generatedPaths = new Set<string>();
  for (const file of generated) {
    if (generatedPaths.has(file.path)) {
      throw new Error(`Navigation projection generated duplicate output path '${file.path}'`);
    }
    generatedPaths.add(file.path);
  }

  const expectedOutputs = [
    ...generated.map((file) => file.path),
    NAVIGATION_PROJECTION_PATHS.generationManifest,
  ].sort((left, right) => left.localeCompare(right));
  provenanceLinks.push(
    {
      output_path: NAVIGATION_PROJECTION_PATHS.masterPath,
      snapshot_id: input.snapshot_id,
      source_ref: "approved-master-thread",
      source_content_hash: sha256(JSON.stringify(thread)),
    },
    { output_path: NAVIGATION_PROJECTION_PATHS.skillCatalog, snapshot_id: input.snapshot_id, source_ref: "gate-approved-skill-catalog" },
    { output_path: NAVIGATION_PROJECTION_PATHS.navigatorSkill, snapshot_id: input.snapshot_id, source_ref: "universal-navigation-contract" },
  );
  const outputDigests = Object.fromEntries(
    generated.map((file) => [file.path, file.content_hash] as const),
  );
  const generationManifest = NavigationGenerationManifestSchema.parse({
    schema_version: "1.0.0",
    snapshot_id: input.snapshot_id,
    gate_state: gateState,
    declared_overlays: overlays,
    generator_version: NAVIGATION_PROJECTION_VERSION,
    expected_outputs: expectedOutputs,
    // The manifest path is in expected_outputs; it omits its own digest to avoid a self-referential hash.
    output_digests: outputDigests,
    provenance_links: provenanceLinks.sort((left, right) =>
      `${left.output_path}:${left.skill_id ?? ""}:${left.source_ref}`.localeCompare(`${right.output_path}:${right.skill_id ?? ""}:${right.source_ref}`),
    ),
  });
  addJsonOutput(generated, NAVIGATION_PROJECTION_PATHS.generationManifest, "generation-manifest", generationManifest);
  generated.sort((left, right) => left.path.localeCompare(right.path));

  return {
    snapshot_id: input.snapshot_id,
    catalog,
    master_path: thread,
    route_skills: routeSkills,
    outputs: generated,
    generation_manifest: generationManifest,
  };
}

/** Builds the route planner's machine-readable catalog from approved entries. */
export function routeSkillsFromCatalog(
  catalogValue: unknown,
  manifestValue: unknown,
): RouteSkill[] {
  const catalog = SkillCatalogSchema.parse(catalogValue);
  const manifest = MasterThreadManifestSchema.parse(manifestValue);
  const phaseIdsBySkill = new Map<string, string[]>();
  const gatesBySkill = new Map<string, Set<"review" | "validation">>();
  for (const phase of manifest.phases) {
    phaseIdsBySkill.set(phase.active_micro_skill_id, [
      ...(phaseIdsBySkill.get(phase.active_micro_skill_id) ?? []),
      phase.id,
    ]);
    if (phase.gate && phase.gate.applicability !== "not_applicable") {
      const gates = gatesBySkill.get(phase.active_micro_skill_id) ?? new Set();
      gates.add(phase.gate.kind);
      gatesBySkill.set(phase.active_micro_skill_id, gates);
    }
  }
  return catalog.skills.map((entry) => RouteSkillSchema.parse({
    id: entry.skill_id,
    gate_approved: entry.gate_state.status === "passed",
    task_capabilities: entry.task_capabilities,
    gate_kinds: [...(gatesBySkill.get(entry.skill_id) ?? [])].sort(),
    standalone: !phaseIdsBySkill.has(entry.skill_id),
    dependencies: entry.manifest.dependencies.map((dependency: MicroSkillDependency & { invocation_phase_id?: string }) => ({
      id: dependency.id,
      kind: dependency.kind,
      required: dependency.required,
      invocation_phase_id: dependency.invocation_phase_id,
    })),
    context_in: entry.manifest.context_in,
    context_out: entry.manifest.context_out,
  }));
}

/** Public request seam used by callers that have generated catalog artifacts. */
export function recommendFromNavigationCatalog(catalog: unknown, task: unknown) {
  return recommendSkill(inspectNavigationCatalog(catalog), SkillRecommendationTaskSchema.parse(task));
}

/** Validates and returns the approved catalog for host-side catalog inspection. */
export function inspectNavigationCatalog(catalog: unknown): SkillCatalog {
  return SkillCatalogSchema.parse(catalog);
}

/** Public request seam used by callers that have generated Master Path artifacts. */
export function planNavigationRoute(manifest: unknown, catalog: unknown, task: unknown): TaskRouteDecision {
  const routeSkills = routeSkillsFromCatalog(catalog, manifest);
  return planTaskRoute(manifest, routeSkills, RouteTaskSchema.parse(task));
}

function createGateStateSnapshot(catalog: SkillCatalog) {
  const attestationById = new Map<string, {
    attestation_id: string;
    evaluated_at: string;
    tested_skills: string[];
  }>();
  for (const skill of catalog.skills) {
    const gate = skill.gate_state;
    attestationById.set(gate.attestation_id, {
      attestation_id: gate.attestation_id,
      evaluated_at: gate.evaluated_at,
      tested_skills: [...gate.tested_skills].sort((left, right) => left.localeCompare(right)),
    });
  }
  return GateStateSnapshotSchema.parse({
    status: "passed",
    gates: Object.fromEntries(Object.keys(catalog.skills[0]!.gate_state.gates).sort().map((name) => [name, true])),
    attestations: [...attestationById.values()].sort((left, right) => left.attestation_id.localeCompare(right.attestation_id)),
  });
}

function normalizeSkillSlug(value: string): string {
  const slug = value.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!slug) throw new Error(`Cannot construct a generated skill slug from '${value}'`);
  return slug;
}

function renderUniversalNavigatorSkill(snapshotId: string): string {
  return [
    "---",
    'name: "ariadne-navigator"',
    'description: "Inspects approved skills, recommends capabilities, and composes valid Master Path routes."',
    'version: "1.0.0"',
    'tools:',
    '  - "shell"',
    'compatibility:',
    '  - "framework-neutral"',
    'source_snapshot_id: ' + JSON.stringify(snapshotId),
    '---',
    "",
    "# Ariadne Skill Navigator",
    "",
    "Use only the gate-approved entries in `.ariadne/metis/navigation/skill-catalog.json` and the declared transitions in `.ariadne/metis/navigation/master-path.json`.",
    "",
    "## Operations",
    "",
    "- Catalog inspection: list approved `skill_id`, description, dependencies, context contracts, runtime tools, and verification evidence.",
    "- A catalog capability `master-phase:<phase-id>` records that the Master Thread explicitly selects that skill for the named phase; it is not a claim of broader task support.",
    "- One-skill recommendation: call `recommendFromNavigationCatalog(catalog, task)`. Recommendation is the default. Explain task fit, contract compatibility, runtime compatibility, and verification evidence separately; show incomparable candidates as a shortlist.",
    "- Task route: call `planNavigationRoute(masterPath, catalog, task)`. Follow the explicit entry phase, transitions, bypasses, applicable gates, dependencies, and context contracts. If the result is `no-route`, report its gap and do not present a partial route.",
    "",
    "## Automatic Mode",
    "",
    "Automatic mode is available only when the user explicitly requests it. Present exactly one next step for the host to execute. The host owns task state, context, execution, and the loop; wait for the host to inspect and report that step's result before considering another transition.",
    "",
    "The navigator is a framework-neutral projection. It does not declare native host discovery manifests or own an agent runtime.",
    "",
  ].join("\n");
}

function addJsonOutput(
  files: NavigationProjectionFile[],
  path: string,
  role: NavigationProjectionFile["role"],
  value: unknown,
): void {
  addTextOutput(files, path, role, `${JSON.stringify(value, null, 2)}\n`);
}

/**
 * A Master Thread phase explicitly names the skill selected for that phase.
 * Preserve that declaration as a requestable capability; it does not assert
 * that the skill supports any broader natural-language task category.
 */
function withMasterPhaseCapabilities(
  candidates: readonly SkillCatalogCandidateInput[],
  thread: MasterThreadManifest,
): SkillCatalogCandidateInput[] {
  const capabilitiesBySkill = new Map<string, Set<string>>();
  for (const phase of thread.phases) {
    const capabilities = capabilitiesBySkill.get(phase.active_micro_skill_id) ?? new Set<string>();
    capabilities.add(`master-phase:${phase.id}`);
    capabilitiesBySkill.set(phase.active_micro_skill_id, capabilities);
  }
  return candidates.map((candidate) => ({
    ...candidate,
    task_capabilities: [...new Set([
      ...(candidate.task_capabilities ?? []),
      ...(capabilitiesBySkill.get(candidate.manifest.name) ?? []),
    ])].sort((left, right) => left.localeCompare(right)),
  }));
}

function addTextOutput(
  files: NavigationProjectionFile[],
  path: string,
  role: NavigationProjectionFile["role"],
  content: string,
  executable?: boolean,
): void {
  const validated = NavigationProjectionFileSchema.parse({
    path,
    role,
    content,
    content_hash: sha256(content),
    byte_length: Buffer.byteLength(content, "utf8"),
    ...(executable === undefined ? {} : { executable }),
  });
  files.push(validated);
}

