import { createHash } from "node:crypto";
import {
  ANALYZER_VERSION,
  BASIS_VERSION,
  type BasisDimension,
  CanonicalIRDocumentSchema,
  METAMODEL_VERSION,
  RELATIONSHIP_CONTRACTS,
  type ArtifactDefinition,
  type CanonicalIRDocument,
  type ComponentDefinition,
  type Relationship,
  type RemainderMetrics,
  type WorkflowDefinition,
} from "../metamodel/schema.js";
import { NativeReconstructor, PortableSkillsReconstructor, type ReconstructionPackage } from "../reconstruction/reconstructors.js";
import {
  HybridCanonicalIRDocumentSchema,
  HybridComponentDefinitionSchema,
  DetectedPolicyConflictSchema,
  ReconciledResolutionSchema,
  type DetectedPolicyConflict,
  type ReconciledResolution,
  type HybridCanonicalIRDocument,
  type HybridComponentDefinition,
  type HybridizationRecipe,
  type SourceFrameworkSelection,
  parseHybridizationRecipe,
} from "./schemas.js";

export interface SynthesisResult {
  recipe: HybridizationRecipe;
  document: HybridCanonicalIRDocument;
  reconstruction: ReconstructionPackage;
}

export interface ArbitrationResult {
  components: HybridComponentDefinition[];
  resolutions: ReconciledResolution[];
  suppressed_component_ids: string[];
  unresolved_fatal_count: number;
}

export class UnresolvedSynthesisConflictError extends Error {
  constructor(readonly conflicts: readonly DetectedPolicyConflict[]) {
    const details = conflicts.map((conflict) => `${conflict.category}: ${conflict.description}`).join("; ");
    super(`Synthesis stopped: ${conflicts.length} unresolved conflict(s) could not be arbitrated. Add explicit recipe rules to resolve them. ${details}`);
    this.name = "UnresolvedSynthesisConflictError";
  }
}

/** Applies the recipe's deterministic arbitration strategy to detected collisions. */
export function reconcilePolicies(
  conflicts: readonly DetectedPolicyConflict[],
  components: readonly HybridComponentDefinition[],
  recipeInput: unknown,
): ArbitrationResult {
  const recipe = parseHybridizationRecipe(recipeInput);
  const byId = new Map(components.map((component) => [component.id, {
    ...component,
    reconciled_conflicts: [...component.reconciled_conflicts],
  }]));
  const suppressed = new Set<string>();
  const resolutions: ReconciledResolution[] = [];
  let unresolvedFatalCount = 0;

  for (const conflict of conflicts) {
    const left = byId.get(conflict.entity_a_id);
    const right = byId.get(conflict.entity_b_id);
    if (!left || !right) {
      const dimension = left?.dimension ?? right?.dimension;
      const configuredStrategy = (dimension ? recipe.dimension_arbitration_defaults[dimension] : undefined) ?? recipe.arbitration_strategy;
      const unresolved = conflict.severity === "fatal" || configuredStrategy === "fail-closed";
      if (unresolved) unresolvedFatalCount += 1;
      resolutions.push(ReconciledResolutionSchema.parse({
        conflict_id: conflict.conflict_id,
        category: conflict.category,
        status: unresolved ? "unresolved_fatal" : "suppressed",
        strategy_applied: configuredStrategy,
        justification: "The conflict references a component that is not part of the selected hybrid graph.",
      }));
      continue;
    }

    const explicitRule = recipe.explicit_rules.find((rule) => {
      if (rule.conflict_category && rule.conflict_category !== conflict.category) return false;
      const pattern = new RegExp(rule.target_component_pattern, "i");
      return pattern.test(conflict.entity_a_id) || pattern.test(conflict.entity_b_id) ||
        pattern.test(conflict.description) || pattern.test(conflict.normative_a ?? "") || pattern.test(conflict.normative_b ?? "");
    });

    const configuredStrategy = recipe.dimension_arbitration_defaults[left.dimension]
      ?? recipe.dimension_arbitration_defaults[right.dimension]
      ?? recipe.arbitration_strategy;
    const strategy = explicitRule
      ? "explicit-override"
      : configuredStrategy === "explicit-override"
        ? "conservative-most-restrictive"
        : configuredStrategy;
    const failClosedConfigured = configuredStrategy === "fail-closed";
    let winner: HybridComponentDefinition | undefined;
    let loser: HybridComponentDefinition | undefined;
    let union = false;
    let reconciledText: string | undefined;
    let justification: string;
    let status: ReconciledResolution["status"] = "resolved";

    if (!explicitRule && strategy === "fail-closed") {
      unresolvedFatalCount += 1;
      resolutions.push(ReconciledResolutionSchema.parse({
        conflict_id: conflict.conflict_id,
        category: conflict.category,
        status: "unresolved_fatal",
        strategy_applied: strategy,
        justification: "Fail-closed arbitration does not resolve conflicts without an explicit recipe rule.",
      }));
      continue;
    }

    if (explicitRule?.action === "combine_multiplexed") {
      union = true;
      reconciledText = `Both behaviors are retained in their source-scoped modes by rule ${explicitRule.rule_id}.`;
      justification = explicitRule.justification;
    } else if (explicitRule) {
      winner = componentForPrefix(explicitRule.winning_source_prefix, left, right);
      if (!winner) {
        const unresolved = conflict.severity === "fatal" || failClosedConfigured;
        if (unresolved) unresolvedFatalCount += 1;
        status = unresolved ? "unresolved_fatal" : "suppressed";
        justification = `Explicit rule '${explicitRule.rule_id}' names a source outside this conflict.`;
        resolutions.push(ReconciledResolutionSchema.parse({
          conflict_id: conflict.conflict_id,
          category: conflict.category,
          status,
          strategy_applied: "explicit-override",
          justification,
        }));
        continue;
      }
      loser = winner.id === left.id ? right : left;
      if (explicitRule.action === "override_text") {
        if (!explicitRule.custom_text) throw new Error(`Explicit rule '${explicitRule.rule_id}' requires custom_text for override_text`);
        winner.description = explicitRule.custom_text;
        winner.normative_statement = explicitRule.custom_text;
        reconciledText = explicitRule.custom_text;
      }
      status = explicitRule.action === "suppress_lower" ? "suppressed" : "resolved";
      justification = explicitRule.justification;
    } else if (strategy === "synthesis-union") {
      union = true;
      reconciledText = "Both behaviors are retained under distinct source-scoped execution modes.";
      justification = "Union arbitration scopes each behavior to its original source namespace.";
    } else {
      const selected = strategy === "strict-precedence"
        ? winnerByPriority(left, right, recipe)
        : winnerByConservatism(left, right, recipe);
      if (selected.unresolved && conflict.severity === "fatal") {
        unresolvedFatalCount += 1;
        status = "unresolved_fatal";
        justification = selected.unresolved;
        resolutions.push(ReconciledResolutionSchema.parse({
          conflict_id: conflict.conflict_id,
          category: conflict.category,
          status,
          strategy_applied: strategy,
          justification,
        }));
        continue;
      }
      winner = selected.unresolved
        ? (left.id.localeCompare(right.id) <= 0 ? left : right)
        : selected.winner;
      if (!winner) throw new Error("Conflict arbitration did not select a winner");
      loser = winner.id === left.id ? right : left;
      justification = strategy === "strict-precedence"
        ? selected.unresolved ? `Equal source priorities; stable component ID ordering selected ${namespaceOf(winner)}.` : `Source priority rank ${selected.rank} wins under strict precedence.`
        : `The more restrictive source policy wins (${namespaceOf(winner)}).`;
      if (configuredStrategy === "explicit-override") {
        justification = `No explicit rule matched; ${justification}`;
      }
      if (configuredStrategy === "explicit-override") reconciledText = winner.normative_statement;
    }

    if (union) {
      for (const component of [left, right]) {
        component.description = `Scoped to ${namespaceOf(component)} mode. ${component.description}`;
        component.normative_statement = `Within ${namespaceOf(component)} mode, ${component.normative_statement}`;
        component.reconciled_conflicts.push(conflict.conflict_id);
      }
    } else if (winner && loser) {
      winner.reconciled_conflicts.push(conflict.conflict_id);
      suppressed.add(loser.id);
    }

    resolutions.push(ReconciledResolutionSchema.parse({
      conflict_id: conflict.conflict_id,
      category: conflict.category,
      status,
      ...(winner ? { winning_entity_id: winner.id, winning_source_prefix: namespaceOf(winner) } : {}),
      strategy_applied: strategy,
      ...(reconciledText ? { reconciled_text: reconciledText } : {}),
      justification,
    }));
  }

  return {
    components: [...byId.values()].filter((component) => !suppressed.has(component.id)),
    resolutions,
    suppressed_component_ids: [...suppressed].sort(),
    unresolved_fatal_count: unresolvedFatalCount,
  };
}

/** Detects the four policy and behavior collision classes defined by the synthesis contract. */
export function detectPolicyConflicts(
  components: readonly HybridComponentDefinition[],
  relationships: readonly Relationship[] = [],
): DetectedPolicyConflict[] {
  const conflicts = new Map<string, DetectedPolicyConflict>();
  for (let leftIndex = 0; leftIndex < components.length; leftIndex += 1) {
    const left = components[leftIndex]!;
    for (let rightIndex = leftIndex + 1; rightIndex < components.length; rightIndex += 1) {
      const right = components[rightIndex]!;
      const leftNamespace = namespaceOf(left);
      const rightNamespace = namespaceOf(right);
      if (leftNamespace === rightNamespace) continue;
      const leftText = searchableText(left);
      const rightText = searchableText(right);
      const sharedScope = sharedPolicyDomains(leftText, rightText);
      const leftPolarity = normativePolarity(leftText);
      const rightPolarity = normativePolarity(rightText);

      if (sharedScope.length > 0 && leftPolarity !== "none" && rightPolarity !== "none" && leftPolarity !== rightPolarity) {
        addConflict(conflicts, {
          category: "GUARDRAIL_COLLISION",
          severity: leftPolarity.startsWith("mandatory") && rightPolarity.startsWith("mandatory") ? "fatal" : "warning",
          left,
          right,
          description: `Contradictory normative requirements for ${sharedScope.join(", ")}.`,
          normativeA: left.normative_statement,
          normativeB: right.normative_statement,
        });
      }

      const permissionA = permissionMode(leftText);
      const permissionB = permissionMode(rightText);
      if ((permissionA === "permissive" && permissionB === "restricted") || (permissionB === "permissive" && permissionA === "restricted")) {
        addConflict(conflicts, {
          category: "PRECEDENCE_COLLISION",
          severity: "warning",
          left,
          right,
          description: "Conflicting execution authority: unrestricted access overlaps with a sandbox or allowlist boundary.",
          normativeA: left.normative_statement,
          normativeB: right.normative_statement,
        });
      }

      if (resourceDimensionsOverlap(left, right) && resourcesOverlap(left, right) && resourceConfiguration(left) !== resourceConfiguration(right)) {
        addConflict(conflicts, {
          category: "RESOURCE_COLLISION",
          severity: "warning",
          left,
          right,
          description: `Conflicting storage or mutation rules for shared resource '${resourceKeys(left).find((key) => resourceKeys(right).includes(key)) ?? left.name}'.`,
          normativeA: left.normative_statement,
          normativeB: right.normative_statement,
        });
      }

      const pathA = executionPathMode(leftText);
      const pathB = executionPathMode(rightText);
      if (left.dimension === "Workflows" && right.dimension === "Workflows" && pathA && pathB && pathA !== pathB) {
        addConflict(conflicts, {
          category: "LIFECYCLE_COLLISION",
          severity: "fatal",
          left,
          right,
          description: "Incompatible workflow termination policies: unbounded retry conflicts with a bounded retry limit.",
          normativeA: left.normative_statement,
          normativeB: right.normative_statement,
        });
      }
    }
  }

  const componentById = new Map(components.map((component) => [component.id, component]));
  for (const relationship of relationships) {
    if (relationship.kind !== "conflicts_with") continue;
    const left = componentById.get(relationship.source_id);
    const right = componentById.get(relationship.target_id);
    if (!left || !right || namespaceOf(left) === namespaceOf(right)) continue;
    addConflict(conflicts, {
      category: "GUARDRAIL_COLLISION",
      severity: "warning",
      left,
      right,
      description: "The source relationship explicitly marks these components as mutually exclusive.",
      normativeA: left.normative_statement,
      normativeB: right.normative_statement,
    });
  }
  return [...conflicts.values()].sort((left, right) => left.conflict_id.localeCompare(right.conflict_id));
}

const SYNTHESIS_TIMESTAMP = "2026-01-01T00:00:00.000Z";

interface ValidatedSource {
  selection: SourceFrameworkSelection;
  document: CanonicalIRDocument;
}

interface HybridGraph {
  relationships: Relationship[];
  artifactDefinitions: ArtifactDefinition[];
  workflowDefinitions: WorkflowDefinition[];
  prunedRelationshipIds: string[];
}

/** Builds a validated hybrid Canonical IR and runs its selected reconstruction target. */
export function synthesizeHybridHarness(
  sourceDocuments: ReadonlyMap<string, CanonicalIRDocument>,
  recipeInput: unknown,
): SynthesisResult {
  const recipe = parseHybridizationRecipe(recipeInput);
  const slug = safeSlug(recipe.recipe_id.split(":").at(-1) ?? recipe.name);
  const frameworkId = `fmk:${slug}`;
  const commitSha = hash(`${recipe.recipe_id}\n${recipe.sources.map((source) => `${source.framework_id}@${source.commit_sha}`).join("\n")}`).slice(0, 40);
  const frameworkVersionId = `fmk-ver:${slug}:${commitSha}`;
  const skillId = `skill:${slug}:hybrid`;
  const skillVersionId = `skill-ver:${slug}:hybrid:${commitSha}`;
  const components: HybridComponentDefinition[] = [];
  const componentSources: HybridCanonicalIRDocument["synthesis"]["component_sources"] = {};
  const remainderSources: HybridCanonicalIRDocument["synthesis"]["remainder_sources"] = {};
  const sourceFiles = new Map<string, string | Buffer>();
  const validatedSources: ValidatedSource[] = [];
  const sourceEntityMaps = new Map<string, Map<string, string>>();
  const usedIds = new Set<string>();
  let normalizedBytes = 0;

  for (const selection of recipe.sources) {
    const rawDocument = sourceDocuments.get(selection.framework_id);
    if (!rawDocument) throw new Error(`Canonical IR not found for source '${selection.framework_id}'`);
    const source = CanonicalIRDocumentSchema.parse(rawDocument);
    if (source.framework.id !== selection.framework_id) {
      throw new Error(`IR framework '${source.framework.id}' does not match recipe source '${selection.framework_id}'`);
    }
    if (source.framework_version.commit_sha !== selection.commit_sha) {
      throw new Error(`IR commit '${source.framework_version.commit_sha}' does not match recipe source '${selection.framework_id}@${selection.commit_sha}'`);
    }
    validatedSources.push({ selection, document: source });
    const sourceEntityMap = new Map<string, string>([[source.framework.id, frameworkId]]);
    for (const skill of source.skills) sourceEntityMap.set(skill.id, skillId);
    sourceEntityMaps.set(selection.namespace_prefix, sourceEntityMap);

    const selected = source.component_definitions.filter((component) => {
      if (selection.include_dimensions && !selection.include_dimensions.includes(component.dimension)) return false;
      if (selection.include_component_ids && !selection.include_component_ids.includes(component.id)) return false;
      return !selection.exclude_component_ids.includes(component.id);
    });

    for (const original of selected) {
      const dimension = recipe.dimension_overrides.find((override) =>
        override.source_namespace === selection.namespace_prefix && override.source_component_id === original.id,
      )?.dimension ?? original.dimension;
      const componentSlug = safeSlug(original.id.split(":").at(-1) ?? original.name);
      let hybridId = `cmp:${slug}:${selection.namespace_prefix}:${dimension}:${componentSlug}`;
      if (usedIds.has(hybridId)) hybridId = `${hybridId}-${hash(original.id).slice(0, 8)}`;
      usedIds.add(hybridId);

      const path = `components/${selection.namespace_prefix}/${componentSlug}-${hash(original.id).slice(0, 8)}.md`;
      const content = [`# ${original.name}`, original.description, `Normative statement: ${original.normative_statement}`].join("\n");
      sourceFiles.set(path, content);
      normalizedBytes += Buffer.byteLength(content, "utf8");
      const sourceReference = {
        repository: `hybrid://${slug}`,
        commit_sha: commitSha,
        file_path: path,
        line_range: { start: 1, end: content.split("\n").length },
        content_hash: hash(content),
        extraction_method: "manual-curation" as const,
        analyzer_version: ANALYZER_VERSION,
        basis_version: BASIS_VERSION,
        confidence: original.provenance.confidence,
        rationale: `Synthesized from ${selection.framework_id} component ${original.id}`,
      };
      const sourceTuple = {
        source_namespace: selection.namespace_prefix,
        framework_id: selection.framework_id,
        commit_sha: selection.commit_sha,
        source_component_id: original.id,
        provenance: original.provenance,
      };
      const component = HybridComponentDefinitionSchema.parse({
        ...original,
        id: hybridId,
        dimension,
        attributes: dimension === original.dimension
          ? original.attributes
          : attributesForDimension(dimension, original),
        provenance: sourceReference,
        hybrid_sources: [sourceTuple],
        reconciled_conflicts: [],
      });
      components.push(component);
      sourceEntityMap.set(original.id, hybridId);
      componentSources[hybridId] = [sourceTuple];
    }
  }

  const graph = rewireSourceGraph(validatedSources, sourceEntityMaps, components, recipe, {
    frameworkId,
    skillId,
    recipeId: recipe.recipe_id,
    slug,
    commitSha,
  });
  const detectedConflicts = detectPolicyConflicts(components, graph.relationships);
  const arbitration = reconcilePolicies(detectedConflicts, components, recipe);
  const unresolvedFatalConflicts = arbitration.resolutions
    .filter((resolution) => resolution.status === "unresolved_fatal")
    .map((resolution) => detectedConflicts.find((conflict) => conflict.conflict_id === resolution.conflict_id))
    .filter((conflict): conflict is DetectedPolicyConflict => conflict !== undefined);
  if (unresolvedFatalConflicts.length > 0) throw new UnresolvedSynthesisConflictError(unresolvedFatalConflicts);
  components.splice(0, components.length, ...arbitration.components);
  for (const key of Object.keys(componentSources)) delete componentSources[key];
  sourceFiles.clear();
  normalizedBytes = 0;
  for (const component of components) {
    const path = component.provenance.file_path;
    const content = renderComponentSource(component);
    sourceFiles.set(path, content);
    normalizedBytes += Buffer.byteLength(content, "utf8");
    const updated = HybridComponentDefinitionSchema.parse({
      ...component,
      provenance: {
        ...component.provenance,
        line_range: { start: 1, end: content.split("\n").length },
        content_hash: hash(content),
      },
    });
    components[components.indexOf(component)] = updated;
    componentSources[updated.id] = updated.hybrid_sources;
  }

  const remainderSlices: CanonicalIRDocument["remainder"]["slices"] = [];
  let unnormalizedBytes = 0;
  for (const { selection, document: source } of validatedSources) {
    for (const original of source.remainder.slices) {
      const sliceBytes = remainderBytes(original.raw_content, original.content_encoding);
      const remainderId = `rem:${hash(`${selection.namespace_prefix}\n${original.id}\n${original.source_reference.content_hash}`).slice(0, 16)}`;
      const path = `remainders/${selection.namespace_prefix}/${hash(`${original.id}\n${original.source_reference.file_path}`).slice(0, 16)}.txt`;
      const encoding = original.content_encoding ?? "utf8";
      const lineCount = Math.max(1, original.raw_content.split("\n").length);
      sourceFiles.set(path, encoding === "base64" ? sliceBytes : original.raw_content);
      const sourceReference = {
        ...original.source_reference,
        repository: `hybrid://${slug}`,
        commit_sha: commitSha,
        file_path: path,
        line_range: { start: 1, end: encoding === "base64" ? 1 : lineCount },
        content_hash: hash(sliceBytes),
        rationale: `Losslessly preserved from ${selection.framework_id} remainder ${original.id}`,
      };
      remainderSlices.push({
        ...original,
        id: remainderId,
        source_reference: sourceReference,
      });
      remainderSources[remainderId] = {
        source_namespace: selection.namespace_prefix,
        framework_id: selection.framework_id,
        commit_sha: selection.commit_sha,
        source_remainder_id: original.id,
        provenance: original.source_reference,
      };
      unnormalizedBytes += sliceBytes.byteLength;
    }
  }

  const remainderMetrics: RemainderMetrics = {
    total_source_bytes: normalizedBytes + unnormalizedBytes,
    normalized_bytes: normalizedBytes,
    unnormalized_bytes: unnormalizedBytes,
    unnormalized_remainder_ratio: normalizedBytes + unnormalizedBytes === 0 ? 0 : unnormalizedBytes / (normalizedBytes + unnormalizedBytes),
    normative_coverage_ratio: normalizedBytes + unnormalizedBytes === 0 ? 1 : normalizedBytes / (normalizedBytes + unnormalizedBytes),
  };
  const remainder = { slices: remainderSlices, metrics: remainderMetrics };
  const generatedAt = new Date().toISOString();
  const syntheticSourceReference = {
    repository: `hybrid://${slug}`,
    commit_sha: commitSha,
    file_path: "recipe.json",
    line_range: { start: 1, end: 1 },
    content_hash: hash(JSON.stringify(recipe)),
    extraction_method: "manual-curation" as const,
    analyzer_version: ANALYZER_VERSION,
    basis_version: BASIS_VERSION,
    confidence: 1,
    rationale: `Hybridization recipe ${recipe.recipe_id}`,
  };
  const finalComponentIds = new Set(components.map((component) => component.id));
  const finalWorkflowDefinitions = graph.workflowDefinitions.filter((workflow) =>
    workflow.steps.every((step) => finalComponentIds.has(step.operation_id)),
  );
  const finalRelationships = pruneSuppressedRelationships(
    graph.relationships,
    components,
    graph.artifactDefinitions,
    finalWorkflowDefinitions,
    frameworkId,
    skillId,
    graph.prunedRelationshipIds,
  );
  if (sourceFiles.size === 0) sourceFiles.set("recipe.json", JSON.stringify(recipe, null, 2));
  const canonicalValue = {
    metamodel_version: METAMODEL_VERSION,
    basis_version: BASIS_VERSION,
    analyzer_version: ANALYZER_VERSION,
    generated_at: generatedAt,
    framework: {
      id: frameworkId,
      name: recipe.name,
      slug,
      description: recipe.description,
      repository_url: `hybrid://${slug}`,
      default_adapter: recipe.target_format,
      created_at: SYNTHESIS_TIMESTAMP,
      metadata: { recipe_id: recipe.recipe_id, source_framework_ids: recipe.sources.map((source) => source.framework_id) },
    },
    framework_version: {
      id: frameworkVersionId,
      framework_id: frameworkId,
      commit_sha: commitSha,
      basis_version: BASIS_VERSION,
      analyzer_version: ANALYZER_VERSION,
      snapshot_hash: hash(`${slug}:${commitSha}`),
      extracted_at: generatedAt,
      skills_count: 1,
      components_count: components.length,
      remainder_metrics: remainderMetrics,
    },
    skills: [{ id: skillId, framework_id: frameworkId, name: recipe.name, slug: "hybrid", description: recipe.description }],
    skill_versions: [{
      id: skillVersionId,
      skill_id: skillId,
      framework_version_id: frameworkVersionId,
      provenance: syntheticSourceReference,
      component_ids: components.map((component) => component.id),
      workflow_ids: [],
      artifact_ids: [],
      remainder,
    }],
    component_definitions: components,
    component_instances: [],
    relationships: finalRelationships,
    artifact_definitions: graph.artifactDefinitions,
    workflow_definitions: finalWorkflowDefinitions,
    extraction_claims: [],
    remainder,
    synthesis: {
      engine_version: "1.0.0",
      recipe_id: recipe.recipe_id,
      sources: recipe.sources,
      component_sources: componentSources,
      remainder_sources: remainderSources,
      detected_conflicts: detectedConflicts,
      resolutions: arbitration.resolutions,
      pruned_relationship_ids: [...new Set(graph.prunedRelationshipIds)].sort(),
    },
  };

  const document = HybridCanonicalIRDocumentSchema.parse(canonicalValue);
  const reconstruction = recipe.target_format === "native"
    ? new NativeReconstructor().reconstruct(document, sourceFiles)
    : new PortableSkillsReconstructor().reconstruct(document);
  return { recipe, document, reconstruction };
}

function rewireSourceGraph(
  sources: readonly ValidatedSource[],
  sourceEntityMaps: ReadonlyMap<string, ReadonlyMap<string, string>>,
  hybridComponents: readonly HybridComponentDefinition[],
  recipe: HybridizationRecipe,
  hybrid: { frameworkId: string; skillId: string; recipeId: string; slug: string; commitSha: string },
): HybridGraph {
  const relationships: Relationship[] = [];
  const artifactDefinitions: ArtifactDefinition[] = [];
  const workflowDefinitions: WorkflowDefinition[] = [];
  const prunedRelationshipIds: string[] = [];
  const entityKinds = new Map<string, string[]>();
  const sourceMaps = new Map<string, Map<string, string>>();
  const hybridComponentById = new Map(hybridComponents.map((component) => [component.id, component]));

  entityKinds.set(hybrid.frameworkId, ["Framework"]);
  entityKinds.set(hybrid.skillId, ["Skill"]);
  for (const source of sources) {
    const sourceMap = new Map(sourceEntityMaps.get(source.selection.namespace_prefix));
    if (!sourceMap) throw new Error(`Missing source entity map for namespace '${source.selection.namespace_prefix}'`);
    sourceMaps.set(source.selection.namespace_prefix, sourceMap);
    for (const original of source.document.component_definitions) {
      const mappedId = sourceMap.get(original.id);
      if (!mappedId) continue;
      const hybridComponent = hybridComponentById.get(mappedId);
      if (hybridComponent) entityKinds.set(mappedId, ["ComponentDefinition", hybridComponent.dimension]);
    }

    for (const artifact of source.document.artifact_definitions) {
      const artifactSlug = safeSlug(artifact.id.split(":").at(-1) ?? artifact.name);
      const mappedId = `art:${hybrid.slug}-${source.selection.namespace_prefix}:${artifactSlug}-${hash(artifact.id).slice(0, 8)}`;
      sourceMap.set(artifact.id, mappedId);
      artifactDefinitions.push({ ...artifact, id: mappedId });
      entityKinds.set(mappedId, ["ArtifactDefinition", "Artifacts"]);
    }

    for (const workflow of source.document.workflow_definitions) {
      const mappedSteps = workflow.steps.map((step) => ({ ...step, operation_id: sourceMap.get(step.operation_id) }));
      if (mappedSteps.some((step) => step.operation_id === undefined)) continue;
      const operationsRemainOperations = workflow.steps.every((step) => {
        const mappedId = sourceMap.get(step.operation_id);
        return mappedId !== undefined && hybridComponentById.get(mappedId)?.dimension === "Operations";
      });
      if (!operationsRemainOperations) continue;
      const workflowSlug = safeSlug(workflow.id.split(":").at(-1) ?? workflow.name);
      const mappedId = `wf:${hybrid.slug}-${source.selection.namespace_prefix}:${workflowSlug}-${hash(workflow.id).slice(0, 8)}:hybrid`;
      sourceMap.set(workflow.id, mappedId);
      workflowDefinitions.push({
        ...workflow,
        id: mappedId,
        skill_id: hybrid.skillId,
        steps: mappedSteps.map((step) => ({ ...step, operation_id: step.operation_id! })),
      });
      entityKinds.set(mappedId, ["WorkflowDefinition", "Workflows"]);
    }
  }

  for (const source of sources) {
    const sourceMap = sourceMaps.get(source.selection.namespace_prefix)!;
    for (const relationship of source.document.relationships) {
      const sourceId = sourceMap.get(relationship.source_id);
      const targetId = sourceMap.get(relationship.target_id);
      if (!sourceId || !targetId || sourceId === targetId || !relationshipContractMatches(relationship.kind, sourceId, targetId, entityKinds)) {
        prunedRelationshipIds.push(relationship.id);
        continue;
      }
      relationships.push({
        ...relationship,
        id: `rel:${hybrid.slug}-${source.selection.namespace_prefix}:${relationship.kind}:${hash(`${relationship.id}\n${source.selection.namespace_prefix}`).slice(0, 12)}`,
        source_id: sourceId,
        target_id: targetId,
        metadata: {
          ...relationship.metadata,
          synthesis_source_namespace: source.selection.namespace_prefix,
          synthesis_source_relationship_id: relationship.id,
        },
      });
    }
  }

  for (const rule of recipe.rewiring_rules) {
    const sourceId = resolveRewiringEndpoint(rule.source_id, sourceMaps, entityKinds);
    const targetId = resolveRewiringEndpoint(rule.target_id, sourceMaps, entityKinds);
    if (sourceId === targetId || !relationshipContractMatches(rule.kind, sourceId, targetId, entityKinds)) {
      throw new Error(`Rewiring rule '${rule.rule_id}' has endpoints that violate the '${rule.kind}' relationship contract`);
    }
    relationships.push({
      id: `rel:${hybrid.slug}:recipe:${hash(`${hybrid.recipeId}\n${rule.rule_id}`).slice(0, 12)}`,
      kind: rule.kind,
      source_id: sourceId,
      target_id: targetId,
      provenance: {
        repository: `hybrid://${hybrid.slug}`,
        commit_sha: hybrid.commitSha,
        file_path: "recipe.json",
        line_range: { start: 1, end: 1 },
        content_hash: hash(JSON.stringify(rule)),
        extraction_method: "manual-curation",
        analyzer_version: ANALYZER_VERSION,
        basis_version: BASIS_VERSION,
        confidence: 1,
        rationale: `Created by synthesis rewiring rule ${rule.rule_id}`,
      },
      metadata: { synthesis_rule_id: rule.rule_id },
    });
  }

  return { relationships, artifactDefinitions, workflowDefinitions, prunedRelationshipIds };
}

function resolveRewiringEndpoint(
  reference: string,
  sourceMaps: ReadonlyMap<string, ReadonlyMap<string, string>>,
  entityKinds: ReadonlyMap<string, readonly string[]>,
): string {
  if (entityKinds.has(reference)) return reference;
  const namespaceSeparator = reference.indexOf("::");
  if (namespaceSeparator > 0) {
    const namespace = reference.slice(0, namespaceSeparator);
    const sourceId = reference.slice(namespaceSeparator + 2);
    const mapped = sourceMaps.get(namespace)?.get(sourceId);
    if (!mapped) throw new Error(`Rewiring endpoint '${reference}' is excluded or unknown`);
    return mapped;
  }
  const matches = [...sourceMaps.values()]
    .map((sourceMap) => sourceMap.get(reference))
    .filter((mapped): mapped is string => mapped !== undefined);
  if (matches.length === 0) throw new Error(`Rewiring endpoint '${reference}' is excluded or unknown`);
  if (matches.length > 1) throw new Error(`Rewiring endpoint '${reference}' is ambiguous; qualify it as <namespace>::<source-id>`);
  return matches[0]!;
}

function relationshipContractMatches(
  kind: Relationship["kind"],
  sourceId: string,
  targetId: string,
  entityKinds: ReadonlyMap<string, readonly string[]>,
): boolean {
  const sourceKinds = entityKinds.get(sourceId);
  const targetKinds = entityKinds.get(targetId);
  if (!sourceKinds || !targetKinds) return false;
  const contract = RELATIONSHIP_CONTRACTS[kind];
  return sourceKinds.some((sourceKind) => contract.valid_sources.includes(sourceKind)) &&
    targetKinds.some((targetKind) => contract.valid_targets.includes(targetKind));
}

function pruneSuppressedRelationships(
  relationships: readonly Relationship[],
  components: readonly HybridComponentDefinition[],
  artifacts: readonly ArtifactDefinition[],
  workflows: readonly WorkflowDefinition[],
  frameworkId: string,
  skillId: string,
  prunedIds: string[],
): Relationship[] {
  const entityKinds = new Map<string, readonly string[]>([
    [frameworkId, ["Framework"]],
    [skillId, ["Skill"]],
    ...components.map((component) => [component.id, ["ComponentDefinition", component.dimension]] as const),
    ...artifacts.map((artifact) => [artifact.id, ["ArtifactDefinition", "Artifacts"]] as const),
    ...workflows.map((workflow) => [workflow.id, ["WorkflowDefinition", "Workflows"]] as const),
  ]);
  return relationships.filter((relationship) => {
    if (relationshipContractMatches(relationship.kind, relationship.source_id, relationship.target_id, entityKinds)) return true;
    const sourceId = relationship.metadata?.synthesis_source_relationship_id;
    prunedIds.push(typeof sourceId === "string" ? sourceId : relationship.id);
    return false;
  });
}

function remainderBytes(rawContent: string, encoding: "utf8" | "base64" | undefined): Buffer {
  if (encoding !== "base64") return Buffer.from(rawContent, "utf8");
  const bytes = Buffer.from(rawContent, "base64");
  if (bytes.toString("base64") !== rawContent) throw new Error("A source remainder contains invalid base64 content");
  return bytes;
}

function componentForPrefix(
  prefix: string,
  left: HybridComponentDefinition,
  right: HybridComponentDefinition,
): HybridComponentDefinition | undefined {
  if (namespaceOf(left) === prefix) return left;
  if (namespaceOf(right) === prefix) return right;
  return undefined;
}

function winnerByPriority(
  left: HybridComponentDefinition,
  right: HybridComponentDefinition,
  recipe: HybridizationRecipe,
): { winner?: HybridComponentDefinition; rank?: number; unresolved?: string } {
  const rank = (component: HybridComponentDefinition) => recipe.sources.find((source) => source.namespace_prefix === namespaceOf(component))?.priority_rank;
  const leftRank = rank(left);
  const rightRank = rank(right);
  if (leftRank === undefined || rightRank === undefined) return { unresolved: "Source priority is missing for one or more conflicting components." };
  if (leftRank === rightRank) return { unresolved: `Conflicting sources share priority rank ${leftRank}; no strict precedence winner exists.` };
  return leftRank < rightRank ? { winner: left, rank: leftRank } : { winner: right, rank: rightRank };
}

function winnerByConservatism(
  left: HybridComponentDefinition,
  right: HybridComponentDefinition,
  recipe: HybridizationRecipe,
): { winner?: HybridComponentDefinition; rank?: number; unresolved?: string } {
  const leftScore = restrictivenessScore(left);
  const rightScore = restrictivenessScore(right);
  if (leftScore > rightScore) return { winner: left };
  if (rightScore > leftScore) return { winner: right };
  return winnerByPriority(left, right, recipe);
}

function restrictivenessScore(component: HybridComponentDefinition): number {
  const text = searchableText(component);
  let score = 0;
  if (["must not", "shall not", "forbidden", "prohibited"].some((phrase) => text.includes(phrase))) score += 100;
  else if (["must", "shall", "required"].some((phrase) => text.includes(phrase))) score += 80;
  else if (text.includes("should not")) score += 70;
  else if (text.includes("should")) score += 60;
  else if (text.includes("may not")) score += 50;
  else if (text.includes("may")) score += 40;
  for (const phrase of ["allowlist", "whitelist", "deny by default", "approval", "bounded retry", "fail closed", "read only", "read-only"]) {
    if (text.includes(phrase)) score += 10;
  }
  for (const phrase of ["unrestricted", "arbitrary execution", "infinite retry", "unbounded loop"]) {
    if (text.includes(phrase)) score -= 10;
  }
  return score;
}

function renderComponentSource(component: HybridComponentDefinition): string {
  return [`# ${component.name}`, component.description, `Normative statement: ${component.normative_statement}`].join("\n");
}

function safeSlug(value: string): string {
  const slug = value.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  return slug || "hybrid";
}

function attributesForDimension(
  dimension: BasisDimension,
  original: ComponentDefinition,
): Record<string, unknown> {
  const sourceAttributes = original.attributes as Record<string, unknown>;
  const retained = {
    ...sourceAttributes,
    synthesis_source_dimension: original.dimension,
    synthesis_source_attributes: sourceAttributes,
  };
  switch (dimension) {
    case "Contracts":
      return { ...retained, preconditions: [], postconditions: [], invariants: [original.normative_statement], required_capabilities: [] };
    case "Operations":
      return { ...retained, execution_type: "declarative", side_effects: [] };
    case "Workflows":
      return { ...retained, workflow_type: "sequential", phases: [original.name], terminal_conditions: [], transition_edges: [] };
    case "Traits":
      return { ...retained, heuristics: [original.normative_statement] };
    case "Policies":
      return { ...retained, guardrail_type: "policy", enforcement_level: "strict", rules: [original.normative_statement] };
    case "Artifacts":
      return { ...retained, artifact_type: "document", persistence_scope: "repository" };
    case "State":
      return { ...retained, state_scope: "session", storage_backend: "declared", keys: [] };
    case "Adapters":
      return { ...retained, target_platform: "hybrid", connection_config: {} };
    case "Verification":
      return { ...retained, oracle_type: "assertion", pass_criteria: [original.normative_statement], assertion_rules: [], verdict_mapping: {} };
  }
}

function hash(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function namespaceOf(component: HybridComponentDefinition): string {
  return component.hybrid_sources[0]?.source_namespace ?? component.id.split(":")[2] ?? "";
}

function searchableText(component: HybridComponentDefinition): string {
  return [component.name, component.description, component.normative_statement, JSON.stringify(component.attributes)]
    .join(" ")
    .toLowerCase();
}

const POLICY_DOMAINS = [
  "commit", "merge", "write", "delete", "publish", "execute", "execution", "command", "shell", "tool",
  "approval", "permission", "file", "retry", "iteration", "state", "audit", "workflow", "network", "secret",
];

function sharedPolicyDomains(left: string, right: string): string[] {
  const leftWords = new Set(left.match(/[a-z0-9_-]+/g) ?? []);
  const rightWords = new Set(right.match(/[a-z0-9_-]+/g) ?? []);
  return POLICY_DOMAINS.filter((domain) => leftWords.has(domain) && rightWords.has(domain));
}

type NormativePolarity = "mandatory-required" | "mandatory-prohibited" | "advisory-required" | "advisory-prohibited" | "none";

function normativePolarity(text: string): NormativePolarity {
  const prohibited = ["must not", "shall not", "should not", "may not", "forbidden", "prohibited", "disallowed"]
    .some((phrase) => text.includes(phrase));
  const mandatory = prohibited
    ? ["must not", "shall not", "forbidden", "prohibited", "disallowed"].some((phrase) => text.includes(phrase))
    : ["must", "shall", "required"].some((phrase) => text.includes(phrase));
  const required = prohibited || ["must", "shall", "required", "should", "may"].some((phrase) => text.includes(phrase));
  if (!required) return "none";
  if (prohibited) return mandatory ? "mandatory-prohibited" : "advisory-prohibited";
  return mandatory ? "mandatory-required" : "advisory-required";
}

function permissionMode(text: string): "permissive" | "restricted" | undefined {
  if (["unrestricted", "arbitrary", "allow all", "any command", "all tools allowed"].some((phrase) => text.includes(phrase))) return "permissive";
  if (["allowlist", "whitelist", "sandbox", "prohibit arbitrary", "deny by default", "approved commands only"].some((phrase) => text.includes(phrase))) return "restricted";
  return undefined;
}

function resourceDimensionsOverlap(left: HybridComponentDefinition, right: HybridComponentDefinition): boolean {
  return ["State", "Artifacts"].includes(left.dimension) && ["State", "Artifacts"].includes(right.dimension);
}

function resourceKeys(component: HybridComponentDefinition): string[] {
  const attributes = component.attributes as Record<string, unknown>;
  const keys = Array.isArray(attributes.keys) ? attributes.keys.filter((key): key is string => typeof key === "string") : [];
  const explicit = [attributes.uri_pattern, attributes.artifact_type, attributes.state_scope]
    .filter((value): value is string => typeof value === "string");
  return [...new Set([...keys, ...explicit, component.name].map((value) => value.trim().toLowerCase()).filter(Boolean))];
}

function resourcesOverlap(left: HybridComponentDefinition, right: HybridComponentDefinition): boolean {
  const rightKeys = new Set(resourceKeys(right));
  return resourceKeys(left).some((key) => rightKeys.has(key));
}

function resourceConfiguration(component: HybridComponentDefinition): string {
  const attributes = component.attributes as Record<string, unknown>;
  const keys = Array.isArray(attributes.keys) ? [...attributes.keys].sort() : [];
  return JSON.stringify({
    keys,
    state_scope: attributes.state_scope,
    storage_backend: attributes.storage_backend,
    retention_policy: attributes.retention_policy,
    uri_pattern: attributes.uri_pattern,
    schema_format: attributes.schema_format,
    description: component.description,
  });
}

function executionPathMode(text: string): "unbounded" | "bounded" | undefined {
  if (["unbounded retry", "unbounded loop", "infinite retry", "infinite loop", "without a retry limit", "without retry limit"].some((phrase) => text.includes(phrase))) return "unbounded";
  if (["bounded retry", "max iterations", "maximum iterations", "retry limit", "iteration limit", "fail fast"].some((phrase) => text.includes(phrase))) return "bounded";
  return undefined;
}

function addConflict(
  conflicts: Map<string, DetectedPolicyConflict>,
  input: {
    category: DetectedPolicyConflict["category"];
    severity: DetectedPolicyConflict["severity"];
    left: HybridComponentDefinition;
    right: HybridComponentDefinition;
    description: string;
    normativeA?: string;
    normativeB?: string;
  },
): void {
  const [first, second] = [input.left.id, input.right.id].sort();
  const id = `cnf:${input.category}:${hash(`${input.category}\n${first}\n${second}`).slice(0, 16)}`;
  conflicts.set(id, DetectedPolicyConflictSchema.parse({
    conflict_id: id,
    category: input.category,
    severity: input.severity,
    entity_a_id: first,
    entity_b_id: second,
    source_a_prefix: namespaceOf(input.left.id === first ? input.left : input.right),
    source_b_prefix: namespaceOf(input.left.id === second ? input.left : input.right),
    description: input.description,
    ...(input.normativeA !== undefined ? { normative_a: input.normativeA } : {}),
    ...(input.normativeB !== undefined ? { normative_b: input.normativeB } : {}),
  }));
}
