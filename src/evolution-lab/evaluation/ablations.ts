import { createHash } from "node:crypto";
import {
  BASIS_DIMENSIONS,
  CanonicalIRDocumentSchema,
  type CanonicalIRDocument,
  type ComponentDefinition,
} from "../metamodel/schema.js";
import { z } from "zod";

export const AblationTargetKindSchema = z.enum(["dimension", "component", "framework_origin"]);
export type AblationTargetKind = z.infer<typeof AblationTargetKindSchema>;

export const AblationSpecSchema = z.object({
  ablation_id: z.string().regex(/^abl:[a-z0-9_:-]+$/),
  kind: AblationTargetKindSchema,
  target_identifiers: z.array(z.string().min(1)).min(1),
  description: z.string().min(1),
  rationale: z.string().min(1),
});
export type AblationSpec = z.infer<typeof AblationSpecSchema>;

export const AblationCandidateSchema = z.object({
  ablation_spec: AblationSpecSchema,
  ablated_ir_document: CanonicalIRDocumentSchema,
  original_component_count: z.number().int().min(0),
  retained_component_count: z.number().int().min(0),
  pruned_component_count: z.number().int().min(0),
  pruned_relationship_count: z.number().int().min(0),
  retained_byte_count: z.number().int().min(0),
});
export type AblationCandidate = z.infer<typeof AblationCandidateSchema>;

export interface AblationMatrixOptions {
  includeDimensions?: boolean;
  includeComponents?: boolean;
  includeOrigins?: boolean;
  criticalComponentIds?: readonly string[];
}

/** Removes one dimension, component, or source origin and repairs references and graph edges. */
export function generateAblatedCandidate(
  baseInput: CanonicalIRDocument,
  specInput: AblationSpec,
): AblationCandidate {
  const base = CanonicalIRDocumentSchema.parse(baseInput);
  const spec = AblationSpecSchema.parse(specInput);
  const originalComponents = base.component_definitions;
  const removedComponentIds = new Set<string>();
  const retainedComponents = originalComponents.filter((component) => {
    const remove = matchesAblation(component, spec);
    if (remove) removedComponentIds.add(component.id);
    return !remove;
  });

  const retainedComponentIds = new Set(retainedComponents.map((component) => component.id));
  const retainedInstances = base.component_instances.filter((instance) => {
    if (retainedComponentIds.has(instance.definition_id)) return true;
    removedComponentIds.add(instance.id);
    return false;
  });
  const retainedWorkflows = base.workflow_definitions.flatMap((workflow) => {
    const steps = workflow.steps.filter((step) => retainedComponentIds.has(step.operation_id));
    if (steps.length === 0) {
      removedComponentIds.add(workflow.id);
      return [];
    }
    const stepIds = new Set(steps.map((step) => step.step_id));
    return [{ ...workflow, entry_step_id: stepIds.has(workflow.entry_step_id) ? workflow.entry_step_id : steps[0]!.step_id,
      steps: steps.map((step) => ({ ...step, next_step_ids: step.next_step_ids.filter((id) => stepIds.has(id)) })) }];
  });
  const retainedWorkflowIds = new Set(retainedWorkflows.map((workflow) => workflow.id));
  const retainedInstancesWithoutRemovedWorkflows = retainedInstances.filter((instance) =>
    !instance.workflow_context_id || retainedWorkflowIds.has(instance.workflow_context_id),
  );
  for (const instance of retainedInstances) {
    if (instance.workflow_context_id && !retainedWorkflowIds.has(instance.workflow_context_id)) removedComponentIds.add(instance.id);
  }
  const retainedRelationships = base.relationships.filter((relationship) =>
    !removedComponentIds.has(relationship.source_id) && !removedComponentIds.has(relationship.target_id),
  );
  const retainedClaims = base.extraction_claims.filter((claim) => !removedComponentIds.has(claim.subject_entity_id));
  const retainedSkillVersions = base.skill_versions.map((version) => ({
    ...version,
    component_ids: version.component_ids.filter((id) => retainedComponentIds.has(id)),
    workflow_ids: version.workflow_ids.filter((id) => retainedWorkflowIds.has(id)),
  }));
  const safeSuffix = `${spec.kind}-${hash(spec.target_identifiers.join("\n")).slice(0, 10)}`;
  const ablatedIR = CanonicalIRDocumentSchema.parse({
    ...base,
    framework: {
      ...base.framework,
      slug: `${base.framework.slug}-abl-${safeSuffix}`,
      name: `${base.framework.name} (ablated: ${spec.ablation_id})`,
    },
    framework_version: { ...base.framework_version, components_count: retainedComponents.length },
    component_definitions: retainedComponents,
    component_instances: retainedInstancesWithoutRemovedWorkflows,
    workflow_definitions: retainedWorkflows,
    relationships: retainedRelationships,
    extraction_claims: retainedClaims,
    skill_versions: retainedSkillVersions,
  });

  return AblationCandidateSchema.parse({
    ablation_spec: spec,
    ablated_ir_document: ablatedIR,
    original_component_count: originalComponents.length,
    retained_component_count: retainedComponents.length,
    pruned_component_count: originalComponents.length - retainedComponents.length,
    pruned_relationship_count: base.relationships.length - retainedRelationships.length,
    retained_byte_count: Buffer.byteLength(JSON.stringify(ablatedIR), "utf8"),
  });
}

/** Builds all present-dimension and single-component drops, plus distinct framework-origin drops for hybrids. */
export function generateAblationMatrix(
  base: CanonicalIRDocument,
  options: AblationMatrixOptions = {},
): AblationCandidate[] {
  const components = base.component_definitions;
  const candidates: AblationCandidate[] = [];
  if (options.includeDimensions ?? true) {
    const present = new Set(components.map((component) => component.dimension));
    for (const dimension of BASIS_DIMENSIONS) {
      if (!present.has(dimension)) continue;
      candidates.push(generateAblatedCandidate(base, {
        ablation_id: `abl:dimension:${dimension.toLowerCase()}`,
        kind: "dimension",
        target_identifiers: [dimension],
        description: `Remove all ${dimension} components`,
        rationale: `Measure the effect of the ${dimension} basis slice on benchmark performance and safety.`,
      }));
    }
  }
  if (options.includeComponents ?? true) {
    const requestedIds = options.criticalComponentIds
      ? new Set(options.criticalComponentIds)
      : undefined;
    for (const component of [...components].sort((left, right) => left.id.localeCompare(right.id))) {
      if (requestedIds && !requestedIds.has(component.id)) continue;
      const slug = hash(component.id).slice(0, 12);
      candidates.push(generateAblatedCandidate(base, {
        ablation_id: `abl:component:${slug}`,
        kind: "component",
        target_identifiers: [component.id],
        description: `Remove component ${component.name}`,
        rationale: `Measure whether component ${component.id} contributes to benchmark outcomes.`,
      }));
    }
  }
  if (options.includeOrigins ?? true) {
    const origins = [...new Set(components.map((component) => component.provenance.repository))].sort();
    if (origins.length > 1) {
      for (const origin of origins) {
        candidates.push(generateAblatedCandidate(base, {
          ablation_id: `abl:origin:${hash(origin).slice(0, 12)}`,
          kind: "framework_origin",
          target_identifiers: [origin],
          description: `Remove components originating from ${origin}`,
          rationale: "Measure the contribution of one source framework in a composed harness.",
        }));
      }
    }
  }
  return candidates;
}

function matchesAblation(component: ComponentDefinition, spec: AblationSpec): boolean {
  if (spec.kind === "dimension") return spec.target_identifiers.includes(component.dimension);
  if (spec.kind === "component") return spec.target_identifiers.includes(component.id);
  return spec.target_identifiers.includes(component.provenance.repository);
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
