import { z } from "zod";
import { canonicalSerialize, computeCanonicalDigest } from "../composition/canonical-serialization.js";
import { BundleDefinitionSchema, CompiledNavigationBundleSchema, type AcceptedBundleCatalog } from "./accepted-bundle-catalog.js";
import type { CompiledBundle } from "../composition/types.js";
import { compileSelectedThread } from "../reconstruction/moirai-engine.js";
import { MasterThreadManifestV3Schema, type MasterThreadManifestV3 } from "../reconstruction/moirai-schema.js";
import { NormalizedRelativePathSchema } from "../ingestion/manifest.js";
import { isHermeticLocalPath } from "../substrate/manifest-schema.js";
import { sha256 } from "./digest.js";
import { NavigationSlugConflictError } from "./projection.js";
import { AcceptedBundleCatalogSchema, buildAcceptedBundleCatalog } from "./accepted-bundle-catalog.js";
import { AcceptedNavigationTaskSchema, planAcceptedNavigationRoute } from "./accepted-route-planner.js";
import { recommendFromAcceptedBundleCatalog } from "./accepted-recommendation.js";

export const ACCEPTED_NAVIGATION_PROJECTION_VERSION = "1.0.0" as const;

export const ACCEPTED_NAVIGATION_PATHS = {
  catalog: ".harness-lab/navigation/bundle-catalog.json",
  masterPath: ".harness-lab/navigation/master-path.json",
  candidateManifest: ".harness-lab/navigation/candidate-manifest.json",
  navigatorSkill: ".agents/skills/ariadne-navigator/SKILL.md",
  exampleTask: ".harness-lab/navigation/examples/task.json",
} as const;

const DigestSchema = z.string().regex(/^[a-f0-9]{64}$/);
const BundleDefinitionRecordSchema = z.record(z.string(), BundleDefinitionSchema);
const CompiledBundleRecordSchema = z.record(z.string(), CompiledNavigationBundleSchema);

export const AcceptedNavigationProjectionInputSchema = z.object({
  selection_status: z.literal("selected"),
  input_roots: z.object({
    S04: DigestSchema,
    S05: DigestSchema,
    S06: DigestSchema,
    S09: DigestSchema,
  }).strict(),
  accepted_composition: z.object({
    composition_ref: z.string().min(1),
    plan_root: DigestSchema,
    plan: z.object({
      plan_ref: z.string().min(1),
      core_ref: z.string().min(1),
      bundle_specs: BundleDefinitionRecordSchema,
      source_realizations: z.record(z.string(), z.object({
        source_skill_id: z.string().min(1),
        ordered_bundle_instances: z.array(z.object({ bundle_ref: z.string().min(1) }).passthrough()),
      }).passthrough()),
    }).passthrough(),
  }).passthrough(),
  compiled_bundles: CompiledBundleRecordSchema,
  gate_evidence: z.array(z.unknown()),
  accepted_atom_refs: z.array(z.string().min(1)),
  quarantined_atom_refs: z.array(z.string().min(1)),
  thread: MasterThreadManifestV3Schema,
  declared_overlays: z.array(z.string().min(1)),
  namespace_inventory: z.object({
    digest: DigestSchema,
    existing_skill_slugs: z.array(z.string().min(1)),
  }).strict(),
}).strict();
export type AcceptedNavigationProjectionInput = z.input<typeof AcceptedNavigationProjectionInputSchema>;

export const AcceptedNavigationProjectionFileSchema = z.object({
  path: NormalizedRelativePathSchema,
  role: z.enum(["bundle-catalog", "master-path", "candidate-manifest", "navigator", "discovery-skill", "asset", "example"]),
  content: z.string(),
  content_hash: DigestSchema,
  byte_length: z.number().int().nonnegative(),
  executable: z.boolean().optional(),
}).strict();
export type AcceptedNavigationProjectionFile = z.infer<typeof AcceptedNavigationProjectionFileSchema>;

const InputStageSchema = z.object({
  stage: z.enum(["S04", "S05", "S06", "S09"]),
  input_root: DigestSchema,
  input_identity: z.string().min(1),
  output_digests: z.record(z.string(), DigestSchema),
}).strict();

export const AcceptedNavigationOwnershipManifestSchema = z.object({
  schema_version: z.literal("1.0.0"),
  candidate: z.literal(true),
  approval_status: z.literal("unapproved"),
  host_pilot: z.literal("pending"),
  generation_seal: z.literal("pending"),
  renderer_version: z.literal(ACCEPTED_NAVIGATION_PROJECTION_VERSION),
  projection_input_root: DigestSchema,
  input_stages: z.array(InputStageSchema).length(4),
  namespace_provenance: z.object({
    declared_overlays: z.array(z.string().min(1)),
    inventory_digest: DigestSchema,
    existing_skill_slugs: z.array(z.string().min(1)),
  }).strict(),
  expected_outputs: z.array(NormalizedRelativePathSchema).min(1),
  output_digests: z.record(z.string(), DigestSchema),
}).strict().superRefine((manifest, context) => {
  if (new Set(manifest.expected_outputs).size !== manifest.expected_outputs.length) {
    context.addIssue({ code: "custom", path: ["expected_outputs"], message: "Owned output paths must be unique" });
  }
  for (const path of Object.keys(manifest.output_digests)) {
    if (!manifest.expected_outputs.includes(path) || path === ACCEPTED_NAVIGATION_PATHS.candidateManifest) {
      context.addIssue({ code: "custom", path: ["output_digests", path], message: `Output digest '${path}' has no non-recursive owned output` });
    }
  }
  for (const stage of manifest.input_stages) {
    for (const path of Object.keys(stage.output_digests)) {
      if (!manifest.expected_outputs.includes(path) || path === ACCEPTED_NAVIGATION_PATHS.candidateManifest) {
        context.addIssue({ code: "custom", path: ["input_stages"], message: `Stage '${stage.stage}' claims unowned output '${path}'` });
      }
    }
  }
});
export type AcceptedNavigationOwnershipManifest = z.infer<typeof AcceptedNavigationOwnershipManifestSchema>;

export interface AcceptedNavigationProjection {
  status: {
    candidate: true;
    approval_status: "unapproved";
    host_pilot: "pending";
    generation_seal: "pending";
  };
  catalog: AcceptedBundleCatalog;
  master_path: MasterThreadManifestV3;
  examples: { task: z.infer<typeof AcceptedNavigationTaskSchema> };
  ownership_manifest: AcceptedNavigationOwnershipManifest;
  outputs: AcceptedNavigationProjectionFile[];
}

export class AcceptedNavigationProjectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AcceptedNavigationProjectionError";
  }
}

/** Compiles an exact selected Thread and accepted bundle closure into unapproved discovery artifacts. */
export function compileAcceptedNavigationProjection(inputValue: unknown): AcceptedNavigationProjection {
  const input = AcceptedNavigationProjectionInputSchema.parse(inputValue);
  const thread = compileSelectedThread(input.thread);
  const catalog = buildAcceptedBundleCatalog({
    accepted_composition: input.accepted_composition,
    compiled_bundles: input.compiled_bundles as Record<string, CompiledBundle>,
    gate_evidence: input.gate_evidence,
    thread,
    accepted_atom_refs: input.accepted_atom_refs,
    quarantined_atom_refs: input.quarantined_atom_refs,
  });
  AcceptedBundleCatalogSchema.parse(catalog);

  const slugByBundleId = assignSkillSlugs(catalog, input.namespace_inventory.existing_skill_slugs);
  const exampleTask = buildExampleTask(thread, catalog);
  const validatedExample = AcceptedNavigationTaskSchema.parse(exampleTask);
  const exampleRoute = planAcceptedNavigationRoute(thread, catalog, validatedExample);
  if (exampleRoute.status === "no-route") {
    throw new AcceptedNavigationProjectionError(`Cannot emit a runnable task example: ${exampleRoute.violations.join("; ")}`);
  }
  const recommendation = recommendFromAcceptedBundleCatalog(catalog, validatedExample);
  if (recommendation.outcome === "no-match") {
    throw new AcceptedNavigationProjectionError("Generated task example is not recommendable from the accepted bundle catalog");
  }

  const generated: AcceptedNavigationProjectionFile[] = [];
  addJsonOutput(generated, ACCEPTED_NAVIGATION_PATHS.catalog, "bundle-catalog", catalog);
  addJsonOutput(generated, ACCEPTED_NAVIGATION_PATHS.masterPath, "master-path", thread);
  addJsonOutput(generated, ACCEPTED_NAVIGATION_PATHS.exampleTask, "example", validatedExample);
  addTextOutput(generated, ACCEPTED_NAVIGATION_PATHS.navigatorSkill, "navigator", renderNavigatorSkill(validatedExample, exampleRoute));
  for (const bundle of catalog.bundles) {
    const slug = slugByBundleId.get(bundle.bundle_ref.id)!;
    const skillPath = `.agents/skills/${slug}/SKILL.md`;
    addTextOutput(generated, skillPath, "discovery-skill", renderBundleSkill(bundle, slug, catalog.thread_evidence));
    addJsonOutput(generated, `.agents/skills/${slug}/assets/manifest.json`, "asset", bundle.compiled_bundle.localized_assets.map((asset) => ({
      asset_ref: asset.asset_ref,
      path: asset.relative_path,
      content_digest: asset.content_digest,
      git_mode: asset.git_mode,
      asset_kind: asset.asset_kind,
      byte_length: asset.byte_length,
      materialized: asset.content !== undefined,
    })).sort((left, right) => left.asset_ref.localeCompare(right.asset_ref)));
    for (const asset of bundle.compiled_bundle.localized_assets) {
      if (asset.content === undefined) continue;
      const relativePath = NormalizedRelativePathSchema.parse(asset.relative_path);
      if (!isHermeticLocalPath(relativePath)) throw new AcceptedNavigationProjectionError(`Asset '${asset.asset_ref}' has a non-hermetic path`);
      if (sha256(asset.content) !== asset.content_digest) throw new AcceptedNavigationProjectionError(`Asset '${asset.asset_ref}' bytes do not match its accepted digest`);
      addTextOutput(generated, `.agents/skills/${slug}/${relativePath}`, "asset", asset.content, asset.git_mode === "100755");
    }
  }

  ensureUniqueOutputPaths(generated);
  generated.sort((left, right) => left.path.localeCompare(right.path));
  const outputDigests = Object.fromEntries(generated.map((output) => [output.path, output.content_hash] as const));
  const stageIdentity = makeStageIdentities(input, thread);
  const projectionInputRoot = computeCanonicalDigest({
    renderer_version: ACCEPTED_NAVIGATION_PROJECTION_VERSION,
    input_stages: stageIdentity,
    declared_overlays: sortedUnique(input.declared_overlays),
    namespace_inventory_digest: input.namespace_inventory.digest,
    existing_skill_slugs: sortedUnique(input.namespace_inventory.existing_skill_slugs.map(normalizeSkillSlug)),
  }, "ariadne.navigation.projection.input", ACCEPTED_NAVIGATION_PROJECTION_VERSION);
  const ownershipManifest = AcceptedNavigationOwnershipManifestSchema.parse({
    schema_version: "1.0.0",
    candidate: true,
    approval_status: "unapproved",
    host_pilot: "pending",
    generation_seal: "pending",
    renderer_version: ACCEPTED_NAVIGATION_PROJECTION_VERSION,
    projection_input_root: projectionInputRoot,
    input_stages: stageIdentity.map((stage) => ({
      ...stage,
      output_digests: outputDigests,
    })),
    namespace_provenance: {
      declared_overlays: sortedUnique(input.declared_overlays),
      inventory_digest: input.namespace_inventory.digest,
      existing_skill_slugs: sortedUnique(input.namespace_inventory.existing_skill_slugs.map(normalizeSkillSlug)),
    },
    expected_outputs: [...generated.map((output) => output.path), ACCEPTED_NAVIGATION_PATHS.candidateManifest].sort((left, right) => left.localeCompare(right)),
    output_digests: outputDigests,
  });
  addJsonOutput(generated, ACCEPTED_NAVIGATION_PATHS.candidateManifest, "candidate-manifest", ownershipManifest);
  generated.sort((left, right) => left.path.localeCompare(right.path));
  return {
    status: { candidate: true, approval_status: "unapproved", host_pilot: "pending", generation_seal: "pending" },
    catalog,
    master_path: thread,
    examples: { task: validatedExample },
    ownership_manifest: ownershipManifest,
    outputs: generated,
  };
}

export function detectAcceptedNavigationDrift(
  manifestInput: unknown,
  actualOutputs: readonly Pick<AcceptedNavigationProjectionFile, "path" | "content">[],
): string[] {
  const manifest = AcceptedNavigationOwnershipManifestSchema.parse(manifestInput);
  const expectedPaths = new Set(manifest.expected_outputs);
  const actualByPath = new Map<string, string>();
  const drift = new Set<string>();
  for (const output of actualOutputs) {
    if (actualByPath.has(output.path)) drift.add(output.path);
    actualByPath.set(output.path, output.content);
    if (!expectedPaths.has(output.path)) drift.add(output.path);
  }
  for (const path of expectedPaths) {
    const content = actualByPath.get(path);
    if (content === undefined) {
      drift.add(path);
      continue;
    }
    const expected = path === ACCEPTED_NAVIGATION_PATHS.candidateManifest
      ? stableJson(manifest)
      : undefined;
    const digest = expected === undefined ? manifest.output_digests[path] : sha256(expected);
    if (!digest || sha256(content) !== digest) drift.add(path);
  }
  return [...drift].sort((left, right) => left.localeCompare(right));
}

function assignSkillSlugs(catalog: AcceptedBundleCatalog, existingSlugs: readonly string[]): Map<string, string> {
  const used = new Set(existingSlugs.map(normalizeSkillSlug));
  if (used.has("ariadne-navigator")) throw new NavigationSlugConflictError("ariadne-navigator");
  used.add("ariadne-navigator");
  const result = new Map<string, string>();
  for (const bundle of catalog.bundles) {
    const slug = normalizeSkillSlug(bundle.bundle_ref.id);
    if (used.has(slug)) throw new NavigationSlugConflictError(slug);
    used.add(slug);
    result.set(bundle.bundle_ref.id, slug);
  }
  return result;
}

function buildExampleTask(thread: MasterThreadManifestV3, catalog: AcceptedBundleCatalog) {
  const phase = thread.phases.find((candidate) => candidate.phase_id === thread.entry_phase_id);
  if (!phase) throw new AcceptedNavigationProjectionError(`Selected Thread entry phase '${thread.entry_phase_id}' is missing`);
  const bundle = catalog.bundles.find((item) => item.bundle_ref.id === phase.bundle_ref.id);
  if (!bundle?.task_capabilities[0]) throw new AcceptedNavigationProjectionError("Selected Thread has no accepted capability for a generated task example");
  const facts: Record<string, unknown> = {};
  for (const predicate of [
    ...thread.transitions.flatMap((edge) => edge.guard_predicate ? [edge.guard_predicate] : []),
    ...thread.bypasses.map((edge) => edge.guard_predicate),
    ...thread.phases.flatMap((item) => item.mode_bindings.flatMap((binding) => [binding.bundle_guard, ...(binding.selection_guard ? [binding.selection_guard] : [])])),
  ]) choosePredicateFacts(predicate, facts);
  const context: Record<string, string> = {};
  const pointers = new Set(thread.phases.flatMap((item) => [...item.input_pointers, ...item.output_pointers]));
  for (const candidate of catalog.bundles) {
    for (const pointer of [...Object.keys(candidate.definition.typed_contracts.inputs), ...Object.keys(candidate.definition.typed_contracts.outputs)]) {
      pointers.add(pointer);
    }
  }
  for (const pointer of pointers) {
    if (!ContextPointerForExample(pointer)) continue;
    const factValue = facts[pointer];
    context[pointer] = typeof factValue === "string" ? factValue : exampleContextValue(pointer);
  }
  const hostCapabilities = sortedUnique(catalog.bundles.flatMap((candidate) => [
    ...(candidate.definition.runtime_requirements?.required_bins ?? []),
    ...candidate.compiled_bundle.package_dependencies,
  ]));
  return {
    schema_version: "1.0.0",
    task_id: "generated-navigation-example",
    requirements: [{ capability_id: bundle.task_capabilities[0], mandatory: true, applicability_facts: {} }],
    hard_constraints: {},
    host_capabilities: hostCapabilities,
    context,
    preferred_modes: [],
    verification_claims: [],
    operation: "recommend",
    facts,
  };
}

function choosePredicateFacts(predicate: unknown, facts: Record<string, unknown>): void {
  if (!predicate || typeof predicate !== "object" || !("kind" in predicate)) return;
  const node = predicate as Record<string, unknown>;
  const field = typeof node.field === "string" ? node.field : undefined;
  if (field) {
    if (node.kind === "field_exists" && !Object.hasOwn(facts, field)) facts[field] = "example-value";
    if (node.kind === "equals" && !Object.hasOwn(facts, field)) facts[field] = node.value;
    if (node.kind === "in" && !Object.hasOwn(facts, field) && Array.isArray(node.values) && node.values.length > 0) facts[field] = node.values[0];
  }
  if (node.kind === "and" && Array.isArray(node.children)) node.children.forEach((child) => choosePredicateFacts(child, facts));
  if (node.kind === "or" && Array.isArray(node.children) && node.children[0]) choosePredicateFacts(node.children[0], facts);
  if (node.kind === "not") {
    const child = node.child as Record<string, unknown> | undefined;
    if (child?.kind === "equals" && typeof child.field === "string" && !Object.hasOwn(facts, child.field)) {
      facts[child.field] = child.value === "example-value" ? "another-example-value" : "example-value";
    } else if (child?.kind === "field_exists" && typeof child.field === "string") {
      delete facts[child.field];
    } else if (child?.kind === "not") {
      choosePredicateFacts(child.child, facts);
    }
  }
}

function renderNavigatorSkill(
  task: z.infer<typeof AcceptedNavigationTaskSchema>,
  route: Exclude<ReturnType<typeof planAcceptedNavigationRoute>, { status: "no-route" }>,
): string {
  const routeSteps = route.status === "routed" ? route.route.steps : route.routes[0]!.steps;
  const firstBundle = routeSteps[0]?.bundle_ref.id ?? "none";
  return [
    "---",
    'name: "ariadne-navigator"',
    'description: "Discovers accepted bundle capabilities and composes valid Thread v3 routes."',
    'version: "1.0.0"',
    "tools:",
    '  - "shell"',
    'compatibility: ["framework-neutral"]',
    "candidate_status: unapproved",
    "host_pilot: pending",
    "generation_seal: pending",
    "---",
    "",
    "# Ariadne Navigator",
    "",
    "This generated navigation set is a candidate. Check that the installed `evolution-lab nav --help` reports support for navigation schema `1.0.0` before using it. If the command or schema is unavailable, ask the host to install a compatible Ariadne CLI.",
    "",
    "The selected Thread v3 is at .harness-lab/navigation/master-path.json; its eligible bundle catalog is at .harness-lab/navigation/bundle-catalog.json. The host must pin this candidate with --candidate-manifest " + ACCEPTED_NAVIGATION_PATHS.candidateManifest + " for pilot commands. This candidate is not an approved generation.",
    "",
    "## Example task",
    "",
    "The compiler generated and schema-validated this task from the selected Thread and accepted catalog:",
    "",
    "```json",
    stableJson(task).trimEnd(),
    "```",
    "",
    "## Host-owned handoff",
    "",
    "Use `nav open`, `nav catalog`, `nav recommend`, and `nav route` with this pinned candidate manifest. Recommendation is the default. Automatic routing requires explicit user authorization and still returns one step at a time.",
    "For the example profile, the first accepted bundle is " + firstBundle + ". Load that exact bundle through nav load and verify its referenced definition and asset digests before showing its instruction to the user.",
    "The host owns task interpretation, user permission, execution, inspection, context bindings, and its cursor/result envelope. Ariadne does not infer completion from files or store task progress. Follow only the declared Thread transitions, guards, bypasses, gates, recovery bounds, and route context resolutions. If any input is missing or ambiguous, return a checkpoint; do not present a partial route as executable.",
    "",
  ].join("\n");
}

function renderBundleSkill(
  bundle: AcceptedBundleCatalog["bundles"][number],
  slug: string,
  threadEvidence: AcceptedBundleCatalog["thread_evidence"],
): string {
  const definition = bundle.definition;
  const sections = [
    "---",
    `name: ${JSON.stringify(slug)}`,
    `description: ${JSON.stringify(definition.capability_metadata.description)}`,
    'version: "1.0.0"',
    "candidate_status: unapproved",
    `bundle_ref: ${JSON.stringify(bundle.bundle_ref)}`,
    `task_capabilities: ${JSON.stringify(bundle.task_capabilities)}`,
    `source_skill_ids: ${JSON.stringify(bundle.source_skill_ids)}`,
    `runtime_requirements: ${JSON.stringify(definition.runtime_requirements ?? {})}`,
    `dependencies: ${JSON.stringify(definition.dependencies)}`,
    `typed_contracts: ${JSON.stringify(definition.typed_contracts)}`,
    "---",
    "",
    `# ${definition.capability_metadata.task_type}`,
    "",
    definition.single_responsibility_claim,
    "",
    "## Accepted operational definitions",
  ];
  for (const [bodyId, body] of Object.entries(bundle.compiled_bundle.canonical_bodies).sort(([left], [right]) => left.localeCompare(right))) {
    sections.push("", `### ${bodyId}`, "", body);
  }
  sections.push("", "## Declared modes");
  for (const [modeId, mode] of Object.entries(bundle.compiled_bundle.rendered_modes).sort(([left], [right]) => left.localeCompare(right))) {
    sections.push("", `### ${mode.mode_name} (${modeId})`, "", `Predicate: ${stableJson(mode.predicate).trim()}`, "", `Typed parameters: ${stableJson(mode.typed_parameters).trim()}`, "", mode.rendered_body);
  }
  sections.push("", "## Gate and evidence references", "", stableJson({
    gate_state: bundle.gate_state,
    verification_evidence: bundle.verification_evidence,
    scoped_thread_evidence: threadEvidence.filter((evidence) =>
      evidence.scope.kind === "whole-workflow" || bundle.phase_ids.includes(evidence.scope.phase_id),
    ),
  }).trim(), "", "Candidate discovery does not approve or seal this bundle. Resolve each asset through the pinned candidate loader and verify its recorded digest.", "");
  return sections.join("\n");
}

function makeStageIdentities(input: z.infer<typeof AcceptedNavigationProjectionInputSchema>, thread: MasterThreadManifestV3) {
  return [
    {
      stage: "S04" as const,
      input_root: input.input_roots.S04,
      input_identity: `${input.accepted_composition.composition_ref}@${input.accepted_composition.plan_root}`,
    },
    {
      stage: "S05" as const,
      input_root: input.input_roots.S05,
      input_identity: computeCanonicalDigest(Object.entries(input.compiled_bundles)
        .map(([bundleId, bundle]) => ({ bundle_id: bundleId, content_hash: bundle.content_hash }))
        .sort((left, right) => left.bundle_id.localeCompare(right.bundle_id)), "ariadne.navigation.s05-input"),
    },
    {
      stage: "S06" as const,
      input_root: input.input_roots.S06,
      input_identity: computeCanonicalDigest({
        accepted_atom_refs: sortedUnique(input.accepted_atom_refs),
        quarantined_atom_refs: sortedUnique(input.quarantined_atom_refs),
      }, "ariadne.navigation.s06-input"),
    },
    {
      stage: "S09" as const,
      input_root: input.input_roots.S09,
      input_identity: `${thread.thread_ref.id}@${thread.thread_ref.revision};${thread.selection_ref.id};${thread.selected_candidate_ref.id}`,
    },
  ];
}

function addJsonOutput(
  outputs: AcceptedNavigationProjectionFile[],
  path: string,
  role: AcceptedNavigationProjectionFile["role"],
  value: unknown,
): void {
  addTextOutput(outputs, path, role, stableJson(value));
}

function addTextOutput(
  outputs: AcceptedNavigationProjectionFile[],
  path: string,
  role: AcceptedNavigationProjectionFile["role"],
  content: string,
  executable?: boolean,
): void {
  outputs.push(AcceptedNavigationProjectionFileSchema.parse({
    path,
    role,
    content,
    content_hash: sha256(content),
    byte_length: Buffer.byteLength(content, "utf8"),
    ...(executable === undefined ? {} : { executable }),
  }));
}

function ensureUniqueOutputPaths(outputs: readonly AcceptedNavigationProjectionFile[]): void {
  const paths = new Set<string>();
  for (const output of outputs) {
    if (paths.has(output.path)) throw new AcceptedNavigationProjectionError(`Generated navigation output path '${output.path}' conflicts with another owned output`);
    paths.add(output.path);
  }
}

function normalizeSkillSlug(value: string): string {
  const slug = value.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!slug) throw new AcceptedNavigationProjectionError(`Cannot construct a generated skill slug from '${value}'`);
  return slug;
}

function sortedUnique(values: readonly string[]): string[] {
  return [...new Set(values)].sort((left, right) => left.localeCompare(right));
}

function stableJson(value: unknown): string {
  return `${JSON.stringify(JSON.parse(canonicalSerialize(value, false)), null, 2)}\n`;
}

function ContextPointerForExample(value: string): boolean {
  return ["TASK_PROMPT", "DIFF_RANGE", "PLAN_POINTER", "TARGET_PATHS", "WORKTREE_ROOT", "DOMAIN_CONTEXT"].includes(value);
}

function exampleContextValue(pointer: string): string {
  const examples: Record<string, string> = {
    TASK_PROMPT: "Implement the selected accepted task profile.",
    DIFF_RANGE: "HEAD~1..HEAD",
    PLAN_POINTER: ".harness-lab/examples/plan.json",
    TARGET_PATHS: "src/example.ts",
    WORKTREE_ROOT: ".",
    DOMAIN_CONTEXT: "Example domain context for the selected task.",
  };
  return examples[pointer] ?? "Example context value.";
}

