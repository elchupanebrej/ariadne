import { z } from "zod";
import type { BundleDefinition, CompiledBundle, ObjectRef } from "../composition/types.js";
import type { MasterThreadManifestV3 } from "../reconstruction/moirai-schema.js";
import { canonicalSerialize, computeCanonicalDigest } from "../composition/canonical-serialization.js";
import { GateStatusSchema, TALOS_GATE_NAMES, TalosGateNameSchema } from "../talos/policy.js";
import { sha256 } from "./digest.js";
import { SkillVerificationEvidenceSchema } from "./candidate-catalog.js";

const ObjectRefSchema = z.object({
  kind: z.string().min(1),
  id: z.string().min(1),
  revision: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();

export const BundleDefinitionSchema = z.object({
  bundle_ref: z.string().min(1),
  single_responsibility_claim: z.string().min(1),
  entry_operation: z.string().min(1),
  atom_instance_refs: z.array(z.string().min(1)),
  typed_contracts: z.object({
    inputs: z.record(z.string(), z.string()),
    outputs: z.record(z.string(), z.string()),
  }),
  capability_metadata: z.object({
    task_type: z.string().min(1),
    description: z.string().min(1),
    supported_tools: z.array(z.string().min(1)).optional(),
  }),
  runtime_requirements: z.object({
    target_profiles: z.array(z.string().min(1)).optional(),
    required_bins: z.array(z.string().min(1)).optional(),
  }).optional(),
  dependencies: z.array(z.object({
    target_bundle_ref: z.string().min(1),
    kind: z.enum(["setup", "policy", "subskill", "verification"]),
    required: z.boolean(),
    invocation_site: z.string().optional(),
  })),
  asset_refs: z.array(z.string().min(1)),
  failure_behavior: z.string().optional(),
  evaluation_claims: z.array(z.string().min(1)).optional(),
}).passthrough();

const CompiledAssetSchema = z.object({
  asset_ref: z.string().min(1),
  relative_path: z.string().min(1),
  content_digest: z.string().regex(/^[a-f0-9]{64}$/),
  git_mode: z.enum(["100644", "100755"]),
  asset_kind: z.enum(["script", "template", "reference", "binary"]),
  byte_length: z.number().int().nonnegative(),
  content: z.string().optional(),
}).strict();

export const CompiledNavigationBundleSchema = z.object({
  bundle_ref: z.string().min(1),
  single_responsibility_claim: z.string().min(1),
  entry_operation: z.object({
    name: z.string().min(1),
    inputs: z.record(z.string(), z.string()),
    outputs: z.record(z.string(), z.string()),
  }),
  canonical_bodies: z.record(z.string(), z.string()).refine((bodies) => Object.keys(bodies).length > 0),
  rendered_modes: z.record(z.string(), z.object({
    mode_name: z.string().min(1),
    predicate: z.unknown(),
    typed_parameters: z.record(z.string(), z.string()),
    rendered_body: z.string(),
    is_default: z.boolean().optional(),
    forbidden_combinations: z.array(z.string()).optional(),
  })),
  dependencies: BundleDefinitionSchema.shape.dependencies,
  transitive_dependencies: z.array(z.string().min(1)),
  localized_assets: z.array(CompiledAssetSchema),
  package_dependencies: z.array(z.string().min(1)),
  usability_policy: z.object({
    policy_version: z.string().min(1),
    truncate_allowed: z.boolean(),
    full_instructions_conserved: z.boolean(),
  }),
  content_hash: z.string().regex(/^[a-f0-9]{64}$/),
  byte_length: z.number().int().nonnegative(),
}).passthrough();

const GateOutcomeSchema = z.object({
  id: z.string().min(1),
  requirement_id: z.string().min(1),
  subject_ref: ObjectRefSchema,
  status: GateStatusSchema,
  applicability: z.enum(["applicable", "not_applicable", "unknown"]),
  demonstrated_rung: z.number().int().min(1).max(10).optional(),
  receipt_refs: z.array(z.string()),
}).passthrough();

const GateGroupSchema = z.object({
  gate_name: TalosGateNameSchema,
  status: GateStatusSchema,
  passed: z.boolean(),
  outcomes: z.array(GateOutcomeSchema).min(1),
  violations: z.array(z.string()),
}).passthrough();

export const BoundBundleGateEvidenceSchema = z.object({
  subject_ref: ObjectRefSchema,
  attestation: z.object({
    schema_version: z.literal("2.0.0"),
    attestation_id: z.string().min(1),
    session_id: z.string().min(1),
    evaluated_at: z.string().min(1),
    all_gates_passed: z.boolean(),
    approval_status: z.enum(["approved", "unapproved", "rejected"]),
    tested_subjects: z.array(z.string().min(1)),
    gates: z.array(GateGroupSchema).min(1),
    derived_rungs: z.record(z.string(), z.number().int().min(1).max(10)),
    unresolved_obligations: z.array(z.string()),
    weak_evidence_notes: z.array(z.string()),
    hysteresis_delta: z.number().nullable().optional(),
  }).passthrough(),
  verification_evidence: z.array(SkillVerificationEvidenceSchema).default([]),
}).strict();

export const AcceptedBundleCatalogEntrySchema = z.object({
  bundle_ref: ObjectRefSchema,
  compiled_bundle_ref: ObjectRefSchema,
  definition: BundleDefinitionSchema,
  task_capabilities: z.array(z.string().min(1)),
  source_skill_ids: z.array(z.string().min(1)),
  phase_ids: z.array(z.string().min(1)),
  standalone: z.boolean(),
  gate_state: z.object({
    status: z.literal("passed"),
    attestation_id: z.string().min(1),
    tested_bundle_ref: ObjectRefSchema,
    applicable_gate_names: z.array(TalosGateNameSchema),
    evidence_refs: z.array(z.string().min(1)),
  }).strict(),
  gate_evidence: BoundBundleGateEvidenceSchema,
  verification_evidence: z.array(SkillVerificationEvidenceSchema),
  compiled_bundle: CompiledNavigationBundleSchema,
}).strict();
export type AcceptedBundleCatalogEntry = z.infer<typeof AcceptedBundleCatalogEntrySchema>;

export const RejectedBundleCatalogEntrySchema = z.object({
  bundle_ref: z.string().min(1),
  reason: z.enum(["gate-failed", "gate-incomplete", "not-attested"]),
}).strict();

export const AcceptedBundleCatalogSchema = z.object({
  schema_version: z.literal("1.0.0"),
  selection_ref: ObjectRefSchema,
  selected_candidate_ref: ObjectRefSchema,
  status: z.literal("unapproved-candidate"),
  thread_evidence: z.array(z.object({
    scope: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("whole-workflow") }),
      z.object({ kind: z.literal("phase"), phase_id: z.string().min(1) }),
    ]),
    claim_ref: z.string().min(1),
    status: z.enum(["supported", "inconclusive"]),
    method: z.literal("universal-quality-trial"),
    trial_plan_refs: z.array(ObjectRefSchema).min(1),
    receipt_refs: z.array(ObjectRefSchema).min(1),
  }).strict()),
  bundles: z.array(AcceptedBundleCatalogEntrySchema),
  rejected: z.array(RejectedBundleCatalogEntrySchema),
}).strict().superRefine((catalog, context) => {
  const ids = catalog.bundles.map((bundle) => bundle.bundle_ref.id);
  if (new Set(ids).size !== ids.length) {
    context.addIssue({ code: "custom", path: ["bundles"], message: "Bundle refs in the navigation catalog must be unique" });
  }
  for (const [index, bundle] of catalog.bundles.entries()) {
    const path = ["bundles", index] as (string | number)[];
    const compiled = bundle.compiled_bundle;
    const { content_hash: _contentHash, byte_length: _byteLength, ...compiledPayload } = compiled;
    const expectedGateRef = bundle.bundle_ref;
    const attestation = bundle.gate_evidence.attestation;
    const gateNames = attestation.gates.map(({ gate_name }) => gate_name);
    const applicableGateNames = [...new Set(attestation.gates
      .filter((group) => group.outcomes.some((outcome) => outcome.applicability === "applicable"))
      .map((group) => group.gate_name))].sort((left, right) => left.localeCompare(right));
    const evidenceRefs = attestation.gates.flatMap((group) => group.outcomes.flatMap((outcome) => outcome.receipt_refs))
      .sort((left, right) => left.localeCompare(right));
    const gatesPassed = gateNames.length === TALOS_GATE_NAMES.length &&
      new Set(gateNames).size === TALOS_GATE_NAMES.length &&
      TALOS_GATE_NAMES.every((gateName) => gateNames.includes(gateName)) &&
      attestation.gates.every((group) => {
        const applicable = group.outcomes.some((outcome) => outcome.applicability === "applicable");
        const outcomesPassed = group.outcomes.every((outcome) => outcome.applicability === "not_applicable"
          ? outcome.status === "not_applicable"
          : outcome.applicability === "applicable" && outcome.status === "passed");
        return outcomesPassed && (applicable
          ? group.status === "passed" && group.passed
          : group.status === "not_applicable" || (group.status === "passed" && group.passed));
      });
    if (bundle.definition.bundle_ref !== expectedGateRef.id || compiled.bundle_ref !== expectedGateRef.id ||
        !sameRef(bundle.compiled_bundle_ref, expectedGateRef) || !sameRef(bundle.gate_state.tested_bundle_ref, expectedGateRef) ||
        !sameRef(bundle.gate_evidence.subject_ref, expectedGateRef)) {
      context.addIssue({ code: "custom", path, message: "Accepted bundle definition, compiled bytes, and gate evidence must bind to one exact bundle revision" });
    }
    if (computeCanonicalDigest(compiledPayload, "ariadne.compiled.bundle", "1.0.0") !== compiled.content_hash ||
        Buffer.byteLength(canonicalSerialize(compiledPayload), "utf8") !== compiled.byte_length) {
      context.addIssue({ code: "custom", path: [...path, "compiled_bundle"], message: "Accepted bundle compiled content digest or byte length is invalid" });
    }
    if (canonicalSerialize(compiled.dependencies) !== canonicalSerialize(bundle.definition.dependencies) ||
        compiled.single_responsibility_claim !== bundle.definition.single_responsibility_claim ||
        compiled.entry_operation.name !== bundle.definition.entry_operation ||
        canonicalSerialize(compiled.entry_operation.inputs) !== canonicalSerialize(bundle.definition.typed_contracts.inputs) ||
        canonicalSerialize(compiled.entry_operation.outputs) !== canonicalSerialize(bundle.definition.typed_contracts.outputs)) {
      context.addIssue({ code: "custom", path: [...path, "compiled_bundle"], message: "Compiled bundle does not preserve its accepted definition contracts" });
    }
    if (canonicalSerialize(bundle.task_capabilities) !== canonicalSerialize([bundle.definition.capability_metadata.task_type])) {
      context.addIssue({ code: "custom", path: [...path, "task_capabilities"], message: "Catalog task capabilities must come from the accepted bundle definition" });
    }
    if (bundle.standalone !== (bundle.phase_ids.length === 0)) {
      context.addIssue({ code: "custom", path: [...path, "standalone"], message: "Standalone status must match Thread phase membership" });
    }
    if (bundle.gate_state.attestation_id !== attestation.attestation_id ||
        attestation.approval_status !== "approved" || !attestation.all_gates_passed ||
        attestation.unresolved_obligations.length > 0 || !attestation.tested_subjects.includes(expectedGateRef.id) ||
        applicableGateNames.length === 0 || canonicalSerialize(bundle.gate_state.applicable_gate_names) !== canonicalSerialize(applicableGateNames) ||
        canonicalSerialize(bundle.gate_state.evidence_refs) !== canonicalSerialize(evidenceRefs) ||
        !gatesPassed || attestation.gates.some((group) => group.outcomes.some((outcome) => !sameRef(outcome.subject_ref, expectedGateRef)))) {
      context.addIssue({ code: "custom", path: [...path, "gate_evidence"], message: "Bundle gate evidence is incomplete, failed, or not bound to the exact accepted revision" });
    }
    if (bundle.verification_evidence.some((evidence) => !(bundle.definition.evaluation_claims ?? []).includes(evidence.claim_id))) {
      context.addIssue({ code: "custom", path: [...path, "verification_evidence"], message: "Verification evidence must reference a declared bundle evaluation claim" });
    }
  }
});
export type AcceptedBundleCatalog = z.infer<typeof AcceptedBundleCatalogSchema>;

export interface AcceptedBundleCatalogInput {
  accepted_composition: {
    plan: {
      bundle_specs: Record<string, unknown>;
      source_realizations: Record<string, {
        source_skill_id: string;
        ordered_bundle_instances: Array<{ bundle_ref: string }>;
      }>;
    };
  };
  compiled_bundles: Record<string, CompiledBundle>;
  gate_evidence: unknown[];
  thread: Pick<MasterThreadManifestV3, "phases" | "selection_ref" | "selected_candidate_ref" | "evidence_vector">;
  accepted_atom_refs: string[];
  quarantined_atom_refs: string[];
}

export function buildAcceptedBundleCatalog(input: AcceptedBundleCatalogInput): AcceptedBundleCatalog {
  const plan = input.accepted_composition.plan;
  const definitions = new Map<string, BundleDefinition>();
  for (const [key, rawDefinition] of Object.entries(plan.bundle_specs)) {
    const definition = BundleDefinitionSchema.parse(rawDefinition);
    if (key !== definition.bundle_ref) {
      throw new Error(`Composition bundle key '${key}' does not match definition ref '${definition.bundle_ref}'`);
    }
    definitions.set(key, definition as BundleDefinition);
  }

  const acceptedAtoms = new Set(input.accepted_atom_refs);
  const quarantinedAtoms = new Set(input.quarantined_atom_refs);
  const sourceSkillsByBundle = new Map<string, Set<string>>();
  for (const [sourceSkillId, rawRecipe] of Object.entries(plan.source_realizations)) {
    const sourceSkill = rawRecipe.source_skill_id;
    if (!sourceSkill || sourceSkill !== sourceSkillId) {
      throw new Error(`Source realization '${sourceSkillId}' has an unbound source skill ref`);
    }
    for (const instance of rawRecipe.ordered_bundle_instances) {
      if (!definitions.has(instance.bundle_ref)) {
        throw new Error(`Source realization '${sourceSkillId}' references missing bundle '${instance.bundle_ref}'`);
      }
      const members = sourceSkillsByBundle.get(instance.bundle_ref) ?? new Set<string>();
      members.add(sourceSkillId);
      sourceSkillsByBundle.set(instance.bundle_ref, members);
    }
  }

  const compiledById = new Map<string, CompiledBundle>();
  for (const [key, rawCompiled] of Object.entries(input.compiled_bundles)) {
    const compiled = CompiledNavigationBundleSchema.parse(rawCompiled);
    if (key !== compiled.bundle_ref) throw new Error(`Compiled bundle key '${key}' does not match bundle ref '${compiled.bundle_ref}'`);
    compiledById.set(key, compiled as CompiledBundle);
  }
  const evidenceByBundle = new Map<string, z.infer<typeof BoundBundleGateEvidenceSchema>>();
  for (const rawEvidence of input.gate_evidence) {
    const evidence = BoundBundleGateEvidenceSchema.parse(rawEvidence);
    const id = evidence.subject_ref.id;
    if (evidenceByBundle.has(id)) throw new Error(`Duplicate gate attestation for bundle '${id}'`);
    evidenceByBundle.set(id, evidence);
  }

  const phaseIdsByBundle = new Map<string, string[]>();
  for (const phase of input.thread.phases) {
    phaseIdsByBundle.set(phase.bundle_ref.id, [
      ...(phaseIdsByBundle.get(phase.bundle_ref.id) ?? []),
      phase.phase_id,
    ]);
  }

  const rejected: Array<{ bundle_ref: string; reason: "gate-failed" | "gate-incomplete" | "not-attested" }> = [];
  const bundles: AcceptedBundleCatalogEntry[] = [];
  for (const [bundleId, definition] of definitions) {
    const compiled = compiledById.get(bundleId);
    if (!compiled) throw new Error(`Accepted composition bundle '${bundleId}' has no compiled S05 bundle`);
    validateDefinitionAndCompiledBundle(definition, compiled, definitions, acceptedAtoms, quarantinedAtoms);
    const expectedRef = { kind: "Bundle", id: bundleId, revision: compiled.content_hash };
    const evidence = evidenceByBundle.get(bundleId);
    if (!evidence) {
      rejected.push({ bundle_ref: bundleId, reason: "not-attested" });
      continue;
    }
    if (!sameRef(evidence.subject_ref, expectedRef) || evidence.attestation.tested_subjects.length === 0 || !evidence.attestation.tested_subjects.includes(bundleId)) {
      throw new Error(`Gate attestation for '${bundleId}' is not bound to the exact compiled bundle subject`);
    }
    const foreignOutcomes = evidence.attestation.gates.flatMap((group) => group.outcomes)
      .filter((outcome) => !sameRef(outcome.subject_ref, expectedRef));
    if (foreignOutcomes.length > 0) throw new Error(`Gate attestation for '${bundleId}' contains an outcome bound to a different subject`);
    const applicableGateNames = [...new Set(evidence.attestation.gates
      .filter((group) => group.outcomes.some((outcome) => outcome.applicability === "applicable"))
      .map((group) => group.gate_name))].sort((left, right) => left.localeCompare(right));
    const gateNames = evidence.attestation.gates.map((group) => group.gate_name);
    const completeGateSet = gateNames.length === TALOS_GATE_NAMES.length &&
      new Set(gateNames).size === TALOS_GATE_NAMES.length &&
      TALOS_GATE_NAMES.every((gateName) => gateNames.includes(gateName));
    const gateFailed = evidence.attestation.approval_status === "rejected" || evidence.attestation.gates.some((group) =>
      group.status === "failed" || group.outcomes.some((outcome) =>
        outcome.applicability === "applicable" && outcome.status === "failed",
      ),
    );
    if (gateFailed) {
      rejected.push({ bundle_ref: bundleId, reason: "gate-failed" });
      continue;
    }
    const gatePassed = evidence.attestation.approval_status === "approved" && evidence.attestation.all_gates_passed &&
      evidence.attestation.unresolved_obligations.length === 0 && applicableGateNames.length > 0 && completeGateSet &&
      evidence.attestation.gates.every((group) => {
        const applicable = group.outcomes.some((outcome) => outcome.applicability === "applicable");
        const outcomesPassed = group.outcomes.every((outcome) => outcome.applicability === "not_applicable"
          ? outcome.status === "not_applicable"
          : outcome.applicability === "applicable" && outcome.status === "passed");
        return outcomesPassed && (applicable
          ? group.status === "passed" && group.passed
          : group.status === "not_applicable" || (group.status === "passed" && group.passed));
      });
    if (!gatePassed) {
      rejected.push({ bundle_ref: bundleId, reason: "gate-incomplete" });
      continue;
    }
    for (const evidenceItem of evidence.verification_evidence) {
      if (!(definition.evaluation_claims ?? []).includes(evidenceItem.claim_id)) {
        throw new Error(`Verification evidence '${evidenceItem.claim_id}' is not declared by bundle '${bundleId}'`);
      }
    }
    bundles.push(AcceptedBundleCatalogEntrySchema.parse({
      bundle_ref: expectedRef,
      compiled_bundle_ref: expectedRef,
      definition,
      task_capabilities: [definition.capability_metadata.task_type],
      source_skill_ids: [...(sourceSkillsByBundle.get(bundleId) ?? [])].sort((left, right) => left.localeCompare(right)),
      phase_ids: [...(phaseIdsByBundle.get(bundleId) ?? [])].sort((left, right) => left.localeCompare(right)),
      standalone: !phaseIdsByBundle.has(bundleId),
      gate_state: {
        status: "passed",
        attestation_id: evidence.attestation.attestation_id,
        tested_bundle_ref: expectedRef,
        applicable_gate_names: applicableGateNames,
        evidence_refs: evidence.attestation.gates.flatMap((group) => group.outcomes.flatMap((outcome) => outcome.receipt_refs)).sort((left, right) => left.localeCompare(right)),
      },
      gate_evidence: evidence,
      verification_evidence: evidence.verification_evidence,
      compiled_bundle: compiled,
    }));
  }

  const rejectedReasonById = new Map(rejected.map(({ bundle_ref, reason }) => [bundle_ref, reason] as const));
  let removedDependency = true;
  while (removedDependency) {
    removedDependency = false;
    const eligibleBundleIds = new Set(bundles.map((bundle) => bundle.bundle_ref.id));
    for (let index = bundles.length - 1; index >= 0; index--) {
      const bundle = bundles[index]!;
      const unavailableDependency = bundle.definition.dependencies.find((dependency) =>
        dependency.required && !eligibleBundleIds.has(dependency.target_bundle_ref),
      );
      if (!unavailableDependency) continue;
      const reason = rejectedReasonById.get(unavailableDependency.target_bundle_ref) ?? "gate-incomplete";
      rejected.push({ bundle_ref: bundle.bundle_ref.id, reason });
      rejectedReasonById.set(bundle.bundle_ref.id, reason);
      bundles.splice(index, 1);
      removedDependency = true;
    }
  }

  for (const phase of input.thread.phases) {
    const compiled = compiledById.get(phase.bundle_ref.id);
    if (!compiled || !sameRef(phase.bundle_ref, { kind: "Bundle", id: compiled.bundle_ref, revision: compiled.content_hash })) {
      throw new Error(`Thread phase '${phase.phase_id}' references a missing or stale bundle revision`);
    }
    if (!bundles.some((bundle) => bundle.bundle_ref.id === phase.bundle_ref.id)) {
      throw new Error(`Thread phase '${phase.phase_id}' references bundle '${phase.bundle_ref.id}' without passing gate evidence`);
    }
  }

  for (const bundleId of evidenceByBundle.keys()) {
    if (!definitions.has(bundleId)) throw new Error(`Gate evidence references missing accepted bundle '${bundleId}'`);
  }
  return AcceptedBundleCatalogSchema.parse({
    schema_version: "1.0.0",
    selection_ref: input.thread.selection_ref,
    selected_candidate_ref: input.thread.selected_candidate_ref,
    status: "unapproved-candidate",
    thread_evidence: input.thread.evidence_vector,
    bundles: bundles.sort((left, right) => left.bundle_ref.id.localeCompare(right.bundle_ref.id)),
    rejected: rejected.sort((left, right) => left.bundle_ref.localeCompare(right.bundle_ref)),
  });
}

function validateDefinitionAndCompiledBundle(
  definition: BundleDefinition,
  compiled: CompiledBundle,
  definitions: Map<string, BundleDefinition>,
  acceptedAtoms: Set<string>,
  quarantinedAtoms: Set<string>,
): void {
  const { content_hash: _contentHash, byte_length: _byteLength, ...compiledPayload } = compiled;
  if (computeCanonicalDigest(compiledPayload, "ariadne.compiled.bundle", "1.0.0") !== compiled.content_hash) {
    throw new Error(`Compiled bundle '${definition.bundle_ref}' content digest does not match its bytes`);
  }
  if (Buffer.byteLength(canonicalSerialize(compiledPayload), "utf8") !== compiled.byte_length) {
    throw new Error(`Compiled bundle '${definition.bundle_ref}' byte length does not match its payload`);
  }
  if (compiled.bundle_ref !== definition.bundle_ref) throw new Error(`Compiled bundle ref mismatch for '${definition.bundle_ref}'`);
  if (compiled.single_responsibility_claim !== definition.single_responsibility_claim) throw new Error(`Compiled bundle claim mismatch for '${definition.bundle_ref}'`);
  if (compiled.entry_operation.name !== definition.entry_operation ||
      JSON.stringify(compiled.entry_operation.inputs) !== JSON.stringify(definition.typed_contracts.inputs) ||
      JSON.stringify(compiled.entry_operation.outputs) !== JSON.stringify(definition.typed_contracts.outputs)) {
    throw new Error(`Compiled bundle contract mismatch for '${definition.bundle_ref}'`);
  }
  if (JSON.stringify(compiled.dependencies) !== JSON.stringify(definition.dependencies)) {
    throw new Error(`Compiled bundle dependencies do not match accepted definition '${definition.bundle_ref}'`);
  }
  const expectedTransitive = transitiveDependencies(definition.bundle_ref, definitions);
  const actualTransitive = [...new Set(compiled.transitive_dependencies)].sort((left, right) => left.localeCompare(right));
  if (JSON.stringify(actualTransitive) !== JSON.stringify(expectedTransitive)) {
    throw new Error(`Compiled bundle dependency closure mismatch for '${definition.bundle_ref}'`);
  }
  for (const atomRef of definition.atom_instance_refs) {
    if (quarantinedAtoms.has(atomRef)) throw new Error(`Bundle '${definition.bundle_ref}' leaks quarantined atom '${atomRef}'`);
    if (!acceptedAtoms.has(atomRef)) throw new Error(`Bundle '${definition.bundle_ref}' references unknown accepted atom '${atomRef}'`);
  }
  const assetRefs = new Set(compiled.localized_assets.map((asset) => asset.asset_ref));
  const declaredAssetRefs = new Set(definition.asset_refs);
  if (assetRefs.size !== declaredAssetRefs.size || [...assetRefs].some((assetRef) => !declaredAssetRefs.has(assetRef))) {
    throw new Error(`Compiled asset set does not match accepted definition '${definition.bundle_ref}'`);
  }
  for (const assetRef of definition.asset_refs) {
    if (!assetRefs.has(assetRef)) throw new Error(`Bundle '${definition.bundle_ref}' references missing compiled asset '${assetRef}'`);
  }
  for (const asset of compiled.localized_assets) {
    if (asset.content !== undefined && sha256(asset.content) !== asset.content_digest) {
      throw new Error(`Compiled asset '${asset.asset_ref}' has a content digest mismatch`);
    }
  }
}

function transitiveDependencies(bundleId: string, definitions: Map<string, BundleDefinition>): string[] {
  const found = new Set<string>();
  const active = new Set<string>();
  const visit = (id: string): void => {
    if (active.has(id)) throw new Error(`Bundle dependency cycle includes '${id}'`);
    const definition = definitions.get(id);
    if (!definition) throw new Error(`Bundle dependency references missing bundle '${id}'`);
    active.add(id);
    for (const dependency of definition.dependencies) {
      if (!definitions.has(dependency.target_bundle_ref)) {
        throw new Error(`Bundle '${id}' references missing dependency '${dependency.target_bundle_ref}'`);
      }
      found.add(dependency.target_bundle_ref);
      if (!active.has(dependency.target_bundle_ref)) visit(dependency.target_bundle_ref);
    }
    active.delete(id);
  };
  visit(bundleId);
  return [...found].sort((left, right) => left.localeCompare(right));
}

function sameRef(left: ObjectRef, right: ObjectRef): boolean {
  return left.kind === right.kind && left.id === right.id && left.revision === right.revision;
}
