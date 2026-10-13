import {
  type BasisDimension,
  type CanonicalIRDocument,
  type ComponentDefinition,
  type Framework,
  type FrameworkVersion,
  type Relationship,
  type Skill,
} from "../metamodel/schema.js";
import {
  ComparisonCellSchema,
  ComparisonMatrixSchema,
  CommitTransitionDriftSchema,
  DRIFT_CATEGORIES,
  ENTITY_LINEAGE_TYPES,
  NORMATIVE_MODALITIES,
  NormativeDeltaSchema,
  EntityLineageGraphSchema,
  EntityLineageEventSchema,
  SemanticDiffResultSchema,
  type AlignmentType,
  type AlignedPairSummary,
  type ComparisonCell,
  type ComparisonDifference,
  type ComparisonLevelResult,
  type ComparisonMatrix,
  type CommitTransitionDrift,
  type DriftCategory,
  type DriftEvidence,
  type DriftSeverity,
  type EntityLineageEvent,
  type EntityLineageGraph,
  type EntityLineageType,
  type MatrixType,
  type NormativeChangeType,
  type NormativeModality,
  type SemanticDiffResult,
} from "./schemas.js";

export type ComparisonEntity = ComponentDefinition | Skill | Framework | FrameworkVersion;

function tokenizeAndCount(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  const tokens = text.toLowerCase().replace(/[^a-z0-9_\s-]/g, " ").split(/\s+/).filter((token) => token.length > 2);
  for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
  return counts;
}

export function computeCosineSimilarity(textA: string, textB: string): number {
  if (textA === textB) return 1;
  if (!textA.trim() || !textB.trim()) return 0;
  const countsA = tokenizeAndCount(textA);
  const countsB = tokenizeAndCount(textB);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [token, count] of countsA) {
    dot += count * (countsB.get(token) ?? 0);
    normA += count * count;
  }
  for (const count of countsB.values()) normB += count * count;
  return normA === 0 || normB === 0 ? 0 : dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function computeJaccardSimilarity<T>(setA: Set<T> | readonly T[], setB: Set<T> | readonly T[]): number {
  const a = setA instanceof Set ? setA : new Set(setA);
  const b = setB instanceof Set ? setB : new Set(setB);
  if (a.size === 0 && b.size === 0) return 1;
  let intersection = 0;
  for (const value of a) if (b.has(value)) intersection += 1;
  const union = a.size + b.size - intersection;
  return union === 0 ? 1 : intersection / union;
}

function dimensionsFor(entity: ComparisonEntity, document?: CanonicalIRDocument): BasisDimension[] {
  if ("dimension" in entity) return [entity.dimension];
  if (!document) return [];
  if ("slug" in entity && "framework_id" in entity && !("repository_url" in entity)) {
    const linkedSkillVersions = document.skill_versions.filter((version) => version.skill_id === entity.id);
    const ids = new Set(linkedSkillVersions.flatMap((version) => version.component_ids));
    const components = ids.size === 0
      ? document.component_definitions
      : document.component_definitions.filter((component) => ids.has(component.id));
    return [...new Set(components.map((component) => component.dimension))];
  }
  return [...new Set(document.component_definitions.map((component) => component.dimension))];
}

function entityName(entity: ComparisonEntity, document?: CanonicalIRDocument): string {
  if ("name" in entity) return entity.name;
  if ("version_tag" in entity) return entity.version_tag ?? entity.commit_sha;
  return document?.framework.name ?? entity.id;
}

function entityDescription(entity: ComparisonEntity, document?: CanonicalIRDocument): string {
  if ("description" in entity) return entity.description || entity.name;
  if ("version_tag" in entity) return `${document?.framework.name ?? "framework"} ${entity.version_tag ?? entity.commit_sha}`;
  return `${entityName(entity, document)} ${entity.id}`;
}

function entityAttributes(entity: ComparisonEntity): Record<string, unknown> | undefined {
  return "attributes" in entity ? entity.attributes as Record<string, unknown> : undefined;
}

function addDimensionDifferences(source: BasisDimension[], target: BasisDimension[]): ComparisonDifference[] {
  const sourceSet = new Set(source);
  const targetSet = new Set(target);
  const differences: ComparisonDifference[] = [];
  for (const dimension of sourceSet) {
    if (!targetSet.has(dimension)) differences.push({ dimension, path: "dimension", type: "missing_in_target", description: `Dimension ${dimension} is present in source and missing in target` });
  }
  for (const dimension of targetSet) {
    if (!sourceSet.has(dimension)) differences.push({ dimension, path: "dimension", type: "missing_in_source", description: `Dimension ${dimension} is present in target and missing in source` });
  }
  return differences;
}

export function compareEntitiesAtComponentLevel(
  entityA: ComparisonEntity,
  entityB: ComparisonEntity,
  docA?: CanonicalIRDocument,
  docB?: CanonicalIRDocument,
): ComparisonLevelResult {
  const dimensionsA = dimensionsFor(entityA, docA);
  const dimensionsB = dimensionsFor(entityB, docB);
  const basisOverlap = dimensionsA.filter((dimension) => dimensionsB.includes(dimension));
  const basisScore = computeJaccardSimilarity(dimensionsA, dimensionsB);
  const textScore = computeCosineSimilarity(entityDescription(entityA, docA), entityDescription(entityB, docB));
  const differences = addDimensionDifferences(dimensionsA, dimensionsB);
  const attributesA = entityAttributes(entityA);
  const attributesB = entityAttributes(entityB);
  if (attributesA && attributesB && "dimension" in entityA && "dimension" in entityB && entityA.dimension === entityB.dimension) {
    const keys = new Set([...Object.keys(attributesA), ...Object.keys(attributesB)]);
    for (const key of keys) {
      if (JSON.stringify(attributesA[key]) === JSON.stringify(attributesB[key])) continue;
      differences.push({
        dimension: entityA.dimension,
        path: `attributes.${key}`,
        type: "attribute_mismatch",
        source_value: attributesA[key],
        target_value: attributesB[key],
        description: `Attribute '${key}' differs between the aligned components`,
      });
    }
  }
  return { score: clamp(0.6 * basisScore + 0.4 * textScore), basisOverlap, differences };
}

function relationshipsFor(document: CanonicalIRDocument, entityId?: string): Relationship[] {
  return entityId
    ? document.relationships.filter((relationship) => relationship.source_id === entityId || relationship.target_id === entityId)
    : document.relationships;
}

export function compareGraphsAtStructuralLevel(
  docA: CanonicalIRDocument,
  docB: CanonicalIRDocument,
  sourceEntityId?: string,
  targetEntityId?: string,
): { score: number; differences: ComparisonDifference[] } {
  const relationshipsA = relationshipsFor(docA, sourceEntityId);
  const relationshipsB = relationshipsFor(docB, targetEntityId);
  const kindsA = new Set(relationshipsA.map((relationship) => relationship.kind));
  const kindsB = new Set(relationshipsB.map((relationship) => relationship.kind));
  const differences: ComparisonDifference[] = [];
  for (const kind of kindsA) {
    if (!kindsB.has(kind)) differences.push({ path: "relationships.kind", type: "topology_mismatch", source_value: kind, description: `Relationship kind '${kind}' exists in source but not target` });
  }
  for (const kind of kindsB) {
    if (!kindsA.has(kind)) differences.push({ path: "relationships.kind", type: "topology_mismatch", target_value: kind, description: `Relationship kind '${kind}' exists in target but not source` });
  }
  const kindScore = computeJaccardSimilarity(kindsA, kindsB);
  const degreeRatio = Math.min(relationshipsA.length, relationshipsB.length) / Math.max(relationshipsA.length, relationshipsB.length, 1);
  return { score: clamp(0.7 * kindScore + 0.3 * degreeRatio), differences };
}

function commonArrayAttributes(attributesA?: Record<string, unknown>, attributesB?: Record<string, unknown>): string | undefined {
  if (!attributesA || !attributesB) return undefined;
  for (const key of ["invariants", "side_effects", "terminal_conditions", "rules", "heuristics"]) {
    if (Array.isArray(attributesA[key]) && Array.isArray(attributesB[key])) return key;
  }
  return undefined;
}

export function compareAtBehavioralLevel(
  entityA: ComparisonEntity,
  entityB: ComparisonEntity,
  docA?: CanonicalIRDocument,
  docB?: CanonicalIRDocument,
): { score: number; differences: ComparisonDifference[] } {
  const attributesA = entityAttributes(entityA);
  const attributesB = entityAttributes(entityB);
  const comparableKey = commonArrayAttributes(attributesA, attributesB);
  if (comparableKey && attributesA && attributesB) {
    const valuesA = attributesA[comparableKey] as unknown[];
    const valuesB = attributesB[comparableKey] as unknown[];
    const score = computeJaccardSimilarity(valuesA, valuesB);
    const differences = score === 1 ? [] : [{
      path: `attributes.${comparableKey}`,
      type: "behavioral_divergence" as const,
      source_value: valuesA,
      target_value: valuesB,
      description: `Behavioral ${comparableKey.replaceAll("_", " ")} differ between the compared entities`,
    }];
    return { score: clamp(score), differences };
  }
  const textScore = computeCosineSimilarity(entityDescription(entityA, docA), entityDescription(entityB, docB));
  return { score: clamp(textScore), differences: [] };
}

function normalizeRequirement(text: string): string {
  return text.toLowerCase()
    .replace(/\b(?:must\s+not|shall\s+not|should\s+not|must|shall|required|should|recommended|may|optional)\b/gi, " ")
    .replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

function hasOpposingRequirements(entityA: ComparisonEntity, entityB: ComparisonEntity): boolean {
  if (!("normative_statement" in entityA) || !("normative_statement" in entityB)) return false;
  const baseA = normalizeRequirement(entityA.normative_statement);
  const baseB = normalizeRequirement(entityB.normative_statement);
  if (!baseA || !baseB || computeCosineSimilarity(baseA, baseB) < 0.8) return false;
  const negativeA = /\b(?:must|shall|should)\s+not\b/i.test(entityA.normative_statement);
  const negativeB = /\b(?:must|shall|should)\s+not\b/i.test(entityB.normative_statement);
  if (negativeA !== negativeB) return true;
  const attrsA = entityAttributes(entityA);
  const attrsB = entityAttributes(entityB);
  const invariantsA = attrsA?.invariants;
  const invariantsB = attrsB?.invariants;
  return Array.isArray(invariantsA) && Array.isArray(invariantsB) && invariantsA.some((left) =>
    invariantsB.some((right) => typeof left === "string" && typeof right === "string" && left !== right && normalizeRequirement(left) === normalizeRequirement(right) && (/\bnever\b/i.test(left) !== /\bnever\b/i.test(right))),
  );
}

export function generateComparisonCell(
  entityA: ComparisonEntity,
  entityB: ComparisonEntity,
  docA: CanonicalIRDocument,
  docB: CanonicalIRDocument,
): ComparisonCell {
  const component = compareEntitiesAtComponentLevel(entityA, entityB, docA, docB);
  const structural = compareGraphsAtStructuralLevel(docA, docB, entityA.id, entityB.id);
  const behavioral = compareAtBehavioralLevel(entityA, entityB, docA, docB);
  const score = clamp(0.4 * component.score + 0.35 * structural.score + 0.25 * behavioral.score);
  const sourceDimensions = dimensionsFor(entityA, docA);
  const targetDimensions = dimensionsFor(entityB, docB);
  const incompatible = hasOpposingRequirements(entityA, entityB);
  let alignment: AlignmentType;
  if (incompatible) alignment = "incompatible";
  else if (score >= 0.98) alignment = "exact";
  else if (score >= 0.85) alignment = "equivalent";
  else if (score >= 0.6 && sourceDimensions.length > targetDimensions.length && targetDimensions.every((dimension) => sourceDimensions.includes(dimension))) alignment = "superset";
  else if (score >= 0.6 && targetDimensions.length > sourceDimensions.length && sourceDimensions.every((dimension) => targetDimensions.includes(dimension))) alignment = "subset";
  else if (score > 0 && component.basisOverlap.length > 0) alignment = "intersecting";
  else alignment = score > 0 ? "intersecting" : "disjoint";
  return ComparisonCellSchema.parse({
    source_id: entityA.id,
    target_id: entityB.id,
    level: "composite",
    similarity_score: score,
    alignment_type: alignment,
    basis_overlap: component.basisOverlap,
    component_score: component.score,
    structural_score: structural.score,
    behavioral_score: behavioral.score,
    differences: [...component.differences, ...structural.differences, ...behavioral.differences],
  });
}

function createMatrix(
  matrixType: MatrixType,
  rows: ComparisonEntity[],
  columns: ComparisonEntity[],
  docA: CanonicalIRDocument,
  docB: CanonicalIRDocument,
): ComparisonMatrix {
  const cells = rows.flatMap((row) => columns.map((column) => generateComparisonCell(row, column, docA, docB)));
  const sortedPairs: AlignedPairSummary[] = cells
    .filter((cell) => cell.similarity_score > 0)
    .map((cell) => ({ source_id: cell.source_id, target_id: cell.target_id, score: cell.similarity_score, alignment_type: cell.alignment_type }))
    .sort((left, right) => right.score - left.score || left.source_id.localeCompare(right.source_id) || left.target_id.localeCompare(right.target_id));
  const totalPairs = rows.length * columns.length;
  return ComparisonMatrixSchema.parse({
    matrix_id: `comparison:${matrixType}:${docA.framework.id}:${docB.framework.id}`,
    matrix_type: matrixType,
    source_label: docA.framework.name,
    target_label: docB.framework.name,
    row_ids: rows.map((entity) => entity.id),
    col_ids: columns.map((entity) => entity.id),
    cells,
    mean_similarity: cells.length === 0 ? 0 : cells.reduce((sum, cell) => sum + cell.similarity_score, 0) / cells.length,
    density: totalPairs === 0 ? 0 : cells.filter((cell) => cell.similarity_score > 0).length / totalPairs,
    highest_aligned_pairs: sortedPairs.slice(0, 10),
    generated_at: new Date().toISOString(),
  });
}

export function generateSkillSkillMatrix(docA: CanonicalIRDocument, docB: CanonicalIRDocument): ComparisonMatrix {
  return createMatrix("skill_x_skill", docA.skills, docB.skills, docA, docB);
}
export function generateSkillComponentMatrix(docA: CanonicalIRDocument, docB: CanonicalIRDocument): ComparisonMatrix {
  return createMatrix("skill_x_component", docA.skills, docB.component_definitions, docA, docB);
}
export function generateFrameworkComponentMatrix(docA: CanonicalIRDocument, docB: CanonicalIRDocument): ComparisonMatrix {
  return createMatrix("framework_x_component", [docA.framework], docB.component_definitions, docA, docB);
}
export function generateFrameworkFrameworkMatrix(docA: CanonicalIRDocument, docB: CanonicalIRDocument): ComparisonMatrix {
  return createMatrix("framework_x_framework", [docA.framework], [docB.framework], docA, docB);
}
export function generateFrameworkVersionComponentMatrix(docA: CanonicalIRDocument, docB: CanonicalIRDocument): ComparisonMatrix {
  return createMatrix("framework_version_x_component", [docA.framework_version], docB.component_definitions, docA, docB);
}
export function generateFrameworkVersionFrameworkVersionMatrix(docA: CanonicalIRDocument, docB: CanonicalIRDocument): ComparisonMatrix {
  return createMatrix("framework_version_x_framework_version", [docA.framework_version], [docB.framework_version], docA, docB);
}

export function generateAllComparisonMatrices(docA: CanonicalIRDocument, docB: CanonicalIRDocument): Record<MatrixType, ComparisonMatrix> {
  return {
    skill_x_skill: generateSkillSkillMatrix(docA, docB),
    skill_x_component: generateSkillComponentMatrix(docA, docB),
    framework_x_component: generateFrameworkComponentMatrix(docA, docB),
    framework_x_framework: generateFrameworkFrameworkMatrix(docA, docB),
    framework_version_x_component: generateFrameworkVersionComponentMatrix(docA, docB),
    framework_version_x_framework_version: generateFrameworkVersionFrameworkVersionMatrix(docA, docB),
  };
}

function clamp(value: number): number {
  return Number(Math.min(1, Math.max(0, value)).toFixed(4));
}

export interface NormativeProvision {
  provision_text: string;
  modality: NormativeModality;
  normalized_text: string;
}

const MODALITY_PATTERN = /\b(MUST\s+NOT|SHALL\s+NOT|SHOULD\s+NOT|MUST|SHALL|REQUIRED|SHOULD|RECOMMENDED|MAY|OPTIONAL)\b/gi;

export function extractNormativeProvisions(text: string): NormativeProvision[] {
  const provisions: NormativeProvision[] = [];
  const segments = text.split(/(?<=[.!?])\s+|\n+/).map((segment) => segment.trim()).filter(Boolean);
  for (const segment of segments) {
    MODALITY_PATTERN.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = MODALITY_PATTERN.exec(segment)) !== null) {
      const modalityText = match[1]!.toUpperCase().replace(/\s+/g, " ") as NormativeModality;
      if (!NORMATIVE_MODALITIES.includes(modalityText)) continue;
      provisions.push({
        provision_text: segment,
        modality: modalityText,
        normalized_text: normalizeRequirement(segment),
      });
    }
  }
  return provisions;
}

function modalityStrength(modality: NormativeModality): number {
  if (["MUST", "MUST NOT", "SHALL", "SHALL NOT", "REQUIRED"].includes(modality)) return 2;
  if (["SHOULD", "SHOULD NOT", "RECOMMENDED"].includes(modality)) return 1;
  return 0;
}

function isNegativeModality(modality: NormativeModality): boolean {
  return modality.endsWith("NOT");
}

function classifyModalityChange(before: NormativeProvision, after: NormativeProvision): NormativeChangeType | undefined {
  if (isNegativeModality(before.modality) !== isNegativeModality(after.modality)) return "altered";
  if (modalityStrength(before.modality) < modalityStrength(after.modality)) return "strengthened";
  if (modalityStrength(before.modality) > modalityStrength(after.modality)) return "weakened";
  return undefined;
}

function makeNormativeDelta(
  entityId: string,
  before: NormativeProvision | undefined,
  after: NormativeProvision | undefined,
  changeType: NormativeChangeType,
): ReturnType<typeof NormativeDeltaSchema.parse> {
  const rationale = changeType === "strengthened"
    ? "The provision now expresses a stricter obligation."
    : changeType === "weakened"
      ? "The provision now expresses a weaker obligation."
      : changeType === "added"
        ? "A new normative provision was added."
        : changeType === "removed"
          ? "A normative provision was removed."
          : "The obligation changed beyond a simple modality strengthening or weakening.";
  return NormativeDeltaSchema.parse({
    target_id: entityId,
    provision_text_before: before?.provision_text,
    provision_text_after: after?.provision_text,
    modality_before: before?.modality,
    modality_after: after?.modality,
    change_type: changeType,
    is_normative_change: changeType !== "unmodified",
    rationale,
  });
}

export function computeSemanticDiff(textBefore: string, textAfter: string, entityId = "unknown-entity"): SemanticDiffResult {
  const beforeProvisions = extractNormativeProvisions(textBefore);
  const afterProvisions = extractNormativeProvisions(textAfter);
  const unmatchedAfter = new Set(afterProvisions.map((_, index) => index));
  const matched: Array<{ before: NormativeProvision; after: NormativeProvision }> = [];
  const unmatchedBefore: NormativeProvision[] = [];

  for (const before of beforeProvisions) {
    let bestIndex = -1;
    let bestScore = 0;
    for (const index of unmatchedAfter) {
      const after = afterProvisions[index]!;
      const score = computeCosineSimilarity(before.normalized_text, after.normalized_text);
      if (score > bestScore) { bestScore = score; bestIndex = index; }
    }
    if (bestIndex >= 0 && (bestScore >= 0.25 || before.normalized_text === afterProvisions[bestIndex]!.normalized_text)) {
      matched.push({ before, after: afterProvisions[bestIndex]! });
      unmatchedAfter.delete(bestIndex);
    } else unmatchedBefore.push(before);
  }

  // If the provision count is unchanged, pair remaining clauses by order so substantive
  // rewrites are reported as altered instead of two unrelated add/remove events.
  const remainingAfter = [...unmatchedAfter].map((index) => afterProvisions[index]!);
  const pairedRemainder = unmatchedBefore.length === remainingAfter.length
    ? unmatchedBefore.map((before, index) => ({ before, after: remainingAfter[index]! }))
    : [];
  const pairedBefore = new Set(pairedRemainder.map((pair) => pair.before));
  const pairedAfter = new Set(pairedRemainder.map((pair) => pair.after));
  const deltas: ReturnType<typeof NormativeDeltaSchema.parse>[] = [];

  for (const pair of [...matched, ...pairedRemainder]) {
    const modalityChange = classifyModalityChange(pair.before, pair.after);
    if (modalityChange) {
      deltas.push(makeNormativeDelta(entityId, pair.before, pair.after, modalityChange));
      continue;
    }
    const semanticSimilarity = computeCosineSimilarity(pair.before.normalized_text, pair.after.normalized_text);
    if (semanticSimilarity < 0.4) deltas.push(makeNormativeDelta(entityId, pair.before, pair.after, "altered"));
  }
  for (const before of unmatchedBefore) {
    if (!pairedBefore.has(before)) deltas.push(makeNormativeDelta(entityId, before, undefined, "removed"));
  }
  for (const index of unmatchedAfter) {
    const after = afterProvisions[index]!;
    if (!pairedAfter.has(after)) deltas.push(makeNormativeDelta(entityId, undefined, after, "added"));
  }

  const textChanged = textBefore !== textAfter;
  const associatedDrifts = new Set<SemanticDiffResult["associated_drifts"][number]>();
  if (textChanged && deltas.length === 0) associatedDrifts.add("source-drift");
  if (deltas.length > 0) associatedDrifts.add("semantic-drift");
  if (deltas.some((delta) => delta.change_type === "strengthened")) {
    associatedDrifts.add("contract-drift");
    associatedDrifts.add("policy-drift");
  }
  if (deltas.some((delta) => delta.change_type === "weakened")) associatedDrifts.add("policy-drift");

  return SemanticDiffResultSchema.parse({
    entity_id: entityId,
    textual_variance_only: textChanged && deltas.length === 0,
    text_distance: Number((1 - computeCosineSimilarity(textBefore, textAfter)).toFixed(4)),
    normative_delta_count: deltas.length,
    normative_deltas: deltas,
    associated_drifts: [...associatedDrifts],
  });
}

const DEFAULT_SEVERITY: Record<DriftCategory, DriftSeverity> = {
  "source-drift": "benign",
  "structural-drift": "warning",
  "semantic-drift": "warning",
  "contract-drift": "breaking",
  "operation-drift": "warning",
  "workflow-drift": "warning",
  "trait-drift": "benign",
  "policy-drift": "breaking",
  "artifact-drift": "warning",
  "state-drift": "warning",
  "dependency-drift": "warning",
  "behavioral-drift": "breaking",
  "basis-drift": "warning",
  "analyzer-drift": "warning",
  "runtime-drift": "warning",
};

const PRIMARY_DRIFT_PRIORITY: DriftCategory[] = [
  "contract-drift", "policy-drift", "behavioral-drift", "workflow-drift", "operation-drift",
  "semantic-drift", "structural-drift", "dependency-drift", "artifact-drift", "state-drift",
  "basis-drift", "analyzer-drift", "runtime-drift", "trait-drift", "source-drift",
];

type ComponentDimensionDrift = Exclude<DriftCategory, "source-drift" | "structural-drift" | "semantic-drift" | "contract-drift" | "policy-drift" | "dependency-drift" | "behavioral-drift" | "basis-drift" | "analyzer-drift">;
const DIMENSION_DRIFT: Partial<Record<BasisDimension, ComponentDimensionDrift>> = {
  Operations: "operation-drift",
  Workflows: "workflow-drift",
  Traits: "trait-drift",
  Artifacts: "artifact-drift",
  State: "state-drift",
  Adapters: "runtime-drift",
};

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${stableJson(child)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

interface ComponentPair {
  before: ComponentDefinition;
  after: ComponentDefinition;
}

function componentTextSimilarity(left: ComponentDefinition, right: ComponentDefinition): number {
  return computeCosineSimilarity(
    `${left.name} ${left.description} ${left.normative_statement}`,
    `${right.name} ${right.description} ${right.normative_statement}`,
  );
}

function pairComponents(before: ComponentDefinition[], after: ComponentDefinition[]): { pairs: ComponentPair[]; removed: ComponentDefinition[]; added: ComponentDefinition[] } {
  const pairs: ComponentPair[] = [];
  const availableAfter = new Map(after.map((component) => [component.id, component]));
  const unmatchedBefore: ComponentDefinition[] = [];
  for (const component of before) {
    const exact = availableAfter.get(component.id);
    if (exact) {
      pairs.push({ before: component, after: exact });
      availableAfter.delete(exact.id);
    } else unmatchedBefore.push(component);
  }
  const remainingBefore: ComponentDefinition[] = [];
  for (const component of unmatchedBefore) {
    const candidates = [...availableAfter.values()].filter((candidate) => candidate.dimension === component.dimension);
    const sameSource = candidates
      .filter((candidate) => candidate.provenance.file_path === component.provenance.file_path)
      .sort((left, right) => Math.abs(left.provenance.line_range.start - component.provenance.line_range.start) - Math.abs(right.provenance.line_range.start - component.provenance.line_range.start));
    let matched = sameSource[0];
    if (!matched) {
      matched = candidates.map((candidate) => ({ candidate, score: componentTextSimilarity(component, candidate) }))
        .filter(({ score }) => score >= 0.55)
        .sort((left, right) => right.score - left.score || left.candidate.id.localeCompare(right.candidate.id))[0]?.candidate;
    }
    if (matched) {
      pairs.push({ before: component, after: matched });
      availableAfter.delete(matched.id);
    } else remainingBefore.push(component);
  }
  return { pairs, removed: remainingBefore, added: [...availableAfter.values()] };
}

function changedIds<T extends { id: string }>(before: T[], after: T[], project: (value: T) => unknown = (value) => value): string[] {
  const mapBefore = new Map(before.map((item) => [item.id, item]));
  const mapAfter = new Map(after.map((item) => [item.id, item]));
  return [...new Set([...mapBefore.keys(), ...mapAfter.keys()])].filter((id) => {
    const previous = mapBefore.get(id);
    const current = mapAfter.get(id);
    return stableJson(previous === undefined ? undefined : project(previous)) !== stableJson(current === undefined ? undefined : project(current));
  });
}

function withoutProvenance<T extends { provenance?: unknown }>(value: T): Omit<T, "provenance"> {
  const { provenance: _provenance, ...meaningfulFields } = value;
  return meaningfulFields;
}

function componentChanged(before: ComponentDefinition, after: ComponentDefinition): boolean {
  return stableJson({ ...before, provenance: { ...before.provenance, commit_sha: "" } }) !==
    stableJson({ ...after, provenance: { ...after.provenance, commit_sha: "" } });
}

function collectDependencyValues(value: unknown, path = "", output: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const child of value) collectDependencyValues(child, path, output);
  } else if (value !== null && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      const childPath = path ? `${path}.${key}` : key;
      if (/(?:dependency|dependencies|package|packages|imports|prerequisite|external_tool)/i.test(key)) output.push(`${childPath}:${stableJson(child)}`);
      else collectDependencyValues(child, childPath, output);
    }
  }
  return output.sort();
}

function containsChange(before: unknown, after: unknown): boolean {
  return stableJson(before) !== stableJson(after);
}

function isGuardrail(component: ComponentDefinition): boolean {
  const searchable = `${component.name} ${component.description} ${component.normative_statement} ${JSON.stringify(component.attributes)}`;
  return component.dimension === "Policies" || /guardrail|safety|permission|forbidden|must not|should not|push directly|security/i.test(searchable);
}

export function classifyCommitDrift(
  docV1: CanonicalIRDocument,
  docV2: CanonicalIRDocument,
  commitFrom = docV1.framework_version.commit_sha,
  commitTo = docV2.framework_version.commit_sha,
): CommitTransitionDrift {
  const evidenceByCategory = new Map<DriftCategory, DriftEvidence>();
  const record = (category: DriftCategory, entityIds: string[], summary: string, severity = DEFAULT_SEVERITY[category], details?: Record<string, unknown>): void => {
    const existing = evidenceByCategory.get(category);
    if (existing) {
      existing.affected_entities = [...new Set([...existing.affected_entities, ...entityIds])];
      existing.evidence_summary = `${existing.evidence_summary}; ${summary}`;
      if (details) existing.diff_details = { ...(existing.diff_details ?? {}), ...details };
      if (severity === "breaking") existing.severity = "breaking";
      return;
    }
    evidenceByCategory.set(category, {
      drift_category: category,
      severity,
      affected_entities: [...new Set(entityIds)],
      evidence_summary: summary,
      ...(details ? { diff_details: details } : {}),
    });
  };

  if (docV1.basis_version !== docV2.basis_version || docV1.framework_version.basis_version !== docV2.framework_version.basis_version) {
    record("basis-drift", [docV1.framework.id], `Basis version changed from ${docV1.basis_version} to ${docV2.basis_version}`);
  }
  if (docV1.analyzer_version !== docV2.analyzer_version || docV1.framework_version.analyzer_version !== docV2.framework_version.analyzer_version) {
    record("analyzer-drift", [docV1.framework.id], `Analyzer version changed from ${docV1.analyzer_version} to ${docV2.analyzer_version}`);
  }

  const componentTransition = pairComponents(docV1.component_definitions, docV2.component_definitions);
  const workflowChanges = changedIds(docV1.workflow_definitions, docV2.workflow_definitions, withoutProvenance);
  const artifactChanges = changedIds(docV1.artifact_definitions, docV2.artifact_definitions, withoutProvenance);
  const relationshipChanges = changedIds(docV1.relationships, docV2.relationships, (relationship) => ({
    id: relationship.id,
    kind: relationship.kind,
    source_id: relationship.source_id,
    target_id: relationship.target_id,
    metadata: relationship.metadata,
  }));
  const changedRelationshipKinds = [...docV1.relationships, ...docV2.relationships]
    .filter((relationship) => relationshipChanges.includes(relationship.id))
    .map((relationship) => relationship.kind);
  const skillChanges = changedIds(docV1.skills, docV2.skills);
  const movedComponents = componentTransition.pairs.filter((pair) => pair.before.provenance.file_path !== pair.after.provenance.file_path);
  const structuralChanges = [
    ...skillChanges,
    ...relationshipChanges,
    ...artifactChanges.filter((id) => !docV1.artifact_definitions.some((entity) => entity.id === id && docV2.artifact_definitions.some((next) => next.id === id))),
    ...workflowChanges.filter((id) => !docV1.workflow_definitions.some((entity) => entity.id === id && docV2.workflow_definitions.some((next) => next.id === id))),
    ...componentTransition.removed.map((component) => component.id),
    ...componentTransition.added.map((component) => component.id),
    ...movedComponents.map((pair) => pair.after.id),
  ];
  if (structuralChanges.length > 0) record("structural-drift", structuralChanges, "Entity identity, source location, or relationship topology changed across the transition");
  if (workflowChanges.length > 0) record("workflow-drift", workflowChanges, "Workflow definitions or execution steps changed");
  if (artifactChanges.length > 0) record("artifact-drift", artifactChanges, "Artifact definitions or output contracts changed");
  if (changedRelationshipKinds.includes("precedes")) record("workflow-drift", relationshipChanges, "Workflow ordering relationships changed");
  if (changedRelationshipKinds.includes("invokes")) record("operation-drift", relationshipChanges, "Operation invocation relationships changed");

  const changedPairs = componentTransition.pairs.filter((pair) => componentChanged(pair.before, pair.after));
  const changedComponents = [...changedPairs.map((pair) => pair.after), ...componentTransition.added, ...componentTransition.removed];
  const sourceChanges = changedPairs.length > 0 || componentTransition.added.length > 0 || componentTransition.removed.length > 0 ||
    skillChanges.length > 0 || artifactChanges.length > 0 || workflowChanges.length > 0 || relationshipChanges.length > 0 || containsChange(docV1.remainder, docV2.remainder);
  if (sourceChanges) record("source-drift", changedComponents.map((component) => component.id), "Source-derived canonical records changed");

  for (const pair of changedPairs) {
    const id = pair.after.id;
    const diff = computeSemanticDiff(pair.before.normative_statement, pair.after.normative_statement, id);
    const attributesChanged = stableJson(pair.before.attributes) !== stableJson(pair.after.attributes);
    const descriptionChanged = pair.before.description !== pair.after.description;
    if (pair.after.dimension === "Contracts" && (attributesChanged || diff.normative_delta_count > 0)) {
      record("contract-drift", [id], "Contract attributes or normative obligations changed");
    } else if (pair.after.dimension === "Policies" && (attributesChanged || diff.normative_delta_count > 0)) {
      record("policy-drift", [id], "Policy guardrails or permissions changed");
    } else if (pair.after.dimension === "Verification" && (attributesChanged || diff.normative_delta_count > 0)) {
      record("behavioral-drift", [id], "Verification behavior changed");
    } else if (pair.after.dimension === "Traits" && (attributesChanged || descriptionChanged)) {
      record("trait-drift", [id], "Behavioral traits, tone, or principles changed");
    } else if (attributesChanged || diff.normative_delta_count > 0) {
      const category = DIMENSION_DRIFT[pair.after.dimension];
      if (category) record(category, [id], `${pair.after.dimension} attributes changed`);
    }
    if (diff.normative_delta_count > 0 || ((pair.after.dimension === "Policies" || pair.after.dimension === "Traits") && (attributesChanged || descriptionChanged))) {
      record("semantic-drift", [id], "Normative provision or behavioral intent changed");
    }
    if (diff.normative_deltas.some((delta) => delta.change_type === "strengthened")) {
      if (pair.after.dimension === "Contracts") record("contract-drift", [id], "An obligation was strengthened", "breaking");
      if (isGuardrail(pair.after)) record("policy-drift", [id], "A guardrail obligation was strengthened", "breaking");
    }
    if (diff.normative_deltas.some((delta) => delta.change_type === "weakened")) {
      const severity = isGuardrail(pair.after) || pair.after.dimension === "Contracts" ? "breaking" : "warning";
      if (pair.after.dimension === "Contracts") record("contract-drift", [id], "A contract obligation was weakened", "breaking");
      record("policy-drift", [id], "A policy or guardrail obligation was weakened", severity);
    }
  }

  for (const component of [...componentTransition.added, ...componentTransition.removed]) {
    if (component.dimension === "Adapters") record("runtime-drift", [component.id], "Runtime adapter component was added or removed");
    else if (component.dimension === "Operations") record("operation-drift", [component.id], "Operation component was added or removed");
    else if (component.dimension === "Workflows") record("workflow-drift", [component.id], "Workflow component was added or removed");
  }

  const dependenciesBefore = collectDependencyValues(docV1);
  const dependenciesAfter = collectDependencyValues(docV2);
  if (stableJson(dependenciesBefore) !== stableJson(dependenciesAfter)) record("dependency-drift", [docV2.framework.id], "External dependencies or tool prerequisites changed");
  if (containsChange(docV1.evaluations ?? [], docV2.evaluations ?? [])) record("behavioral-drift", [docV2.framework.id], "Evaluation outcomes or execution traces changed", "breaking");
  if (containsChange(docV1.framework.default_adapter, docV2.framework.default_adapter) || changedComponents.some((component) => component.dimension === "Adapters")) {
    record("runtime-drift", [docV2.framework.id], "Runtime adapter or platform configuration changed");
  }

  const driftVector = Object.fromEntries(DRIFT_CATEGORIES.map((category) => [category, evidenceByCategory.has(category)])) as Record<DriftCategory, boolean>;
  const activeCategories = PRIMARY_DRIFT_PRIORITY.filter((category) => driftVector[category]);
  const lineageEvents = detectEntityLineageEvents(docV1, docV2, commitTo).events;
  const hasIdentityTransition = lineageEvents.some((event) => ["created", "renamed", "moved", "split", "merged"].includes(event.event_type));
  let primary = activeCategories[0] ?? "source-drift";
  if (driftVector["trait-drift"] && driftVector["semantic-drift"]) primary = "trait-drift";
  if (driftVector["runtime-drift"] && driftVector["dependency-drift"]) primary = "runtime-drift";
  if (hasIdentityTransition && driftVector["structural-drift"]) primary = "structural-drift";
  const detectedDrifts = [...evidenceByCategory.values()];
  return CommitTransitionDriftSchema.parse({
    commit_from: commitFrom,
    commit_to: commitTo,
    detected_drifts: detectedDrifts,
    drift_vector: driftVector,
    primary_drift: primary,
    secondary_drifts: activeCategories.filter((category) => category !== primary),
    is_breaking: detectedDrifts.some((drift) => drift.severity === "breaking"),
    drift_count: detectedDrifts.length,
  });
}

interface TrackedEntity {
  id: string;
  name: string;
  description: string;
  kind: string;
  filePath?: string;
  deprecated: boolean;
}

function trackedEntities(document: CanonicalIRDocument): Map<string, TrackedEntity> {
  const entities = new Map<string, TrackedEntity>();
  for (const skill of document.skills) {
    entities.set(skill.id, { id: skill.id, name: skill.name, description: skill.description, kind: "Skill", deprecated: /@deprecated|deprecated:/i.test(skill.description) });
  }
  for (const component of document.component_definitions) {
    entities.set(component.id, {
      id: component.id, name: component.name, description: `${component.description}\n${component.normative_statement}`,
      kind: component.dimension, filePath: component.provenance.file_path,
      deprecated: /@deprecated|deprecated:/i.test(component.description),
    });
  }
  for (const artifact of document.artifact_definitions) {
    const description = [artifact.format, artifact.mime_type, artifact.schema_ref].filter(Boolean).join(" ");
    entities.set(artifact.id, { id: artifact.id, name: artifact.name, description, kind: "ArtifactDefinition", deprecated: /@deprecated|deprecated:/i.test(artifact.name) });
  }
  for (const workflow of document.workflow_definitions) {
    const description = workflow.steps.map((step) => `${step.operation_id} ${step.branch_condition ?? ""}`).join(" ");
    entities.set(workflow.id, { id: workflow.id, name: workflow.name, description, kind: "WorkflowDefinition", deprecated: /@deprecated|deprecated:/i.test(workflow.name) });
  }
  return entities;
}

function entitySimilarity(left: TrackedEntity, right: TrackedEntity): number {
  return Math.max(computeCosineSimilarity(left.name, right.name), computeCosineSimilarity(left.description, right.description));
}

export function detectEntityLineageEvents(
  docV1: CanonicalIRDocument,
  docV2: CanonicalIRDocument,
  commitSha = docV2.framework_version.commit_sha,
  historicalRemovedIds: Set<string> = new Set(),
): { events: EntityLineageEvent[]; graph: EntityLineageGraph } {
  const before = trackedEntities(docV1);
  const after = trackedEntities(docV2);
  const events: EntityLineageEvent[] = [];
  const edges: EntityLineageGraph["edges"] = [];
  const counts = Object.fromEntries(ENTITY_LINEAGE_TYPES.map((eventType) => [eventType, 0])) as Record<EntityLineageType, number>;
  const handledBefore = new Set<string>();
  const handledAfter = new Set<string>();
  const nodeId = (entityId: string, side: "before" | "after") => `node:${entityId}:${side === "before" ? docV1.framework_version.commit_sha : commitSha}`;

  const emit = (type: EntityLineageType, ancestorIds: string[], descendantIds: string[], confidence: number, rationale: string): void => {
    const eventId = `lineage:${type}:${[...ancestorIds, "to", ...descendantIds].join(":")}`;
    events.push(EntityLineageEventSchema.parse({
      event_id: eventId, event_type: type, ancestor_ids: ancestorIds, descendant_ids: descendantIds,
      commit_sha: commitSha, confidence_score: confidence, rationale,
    }));
    counts[type] += 1;
    for (const ancestor of ancestorIds) for (const descendant of descendantIds) edges.push({
      source: nodeId(ancestor, "before"), target: nodeId(descendant, "after"), event_type: type,
      confidence, commit_sha: commitSha,
    });
  };

  for (const [id, previous] of before) {
    const current = after.get(id);
    if (!current) continue;
    handledBefore.add(id);
    handledAfter.add(id);
    if (current.deprecated && !previous.deprecated) emit("deprecated", [id], [id], 1, `Entity '${id}' was marked deprecated`);
    else if (previous.filePath && current.filePath && previous.filePath !== current.filePath) emit("moved", [id], [id], 0.95, `Entity '${id}' moved from '${previous.filePath}' to '${current.filePath}'`);
    else if (stableJson(previous) !== stableJson(current)) emit("modified", [id], [id], 1, `Entity '${id}' changed while retaining its identity`);
  }

  const unmatchedBefore = [...before.values()].filter((entity) => !handledBefore.has(entity.id));
  const unmatchedAfter = [...after.values()].filter((entity) => !handledAfter.has(entity.id));
  for (const oldEntity of unmatchedBefore) {
    if (handledBefore.has(oldEntity.id)) continue;
    const descendants = unmatchedAfter.filter((candidate) => !handledAfter.has(candidate.id) && candidate.kind === oldEntity.kind && entitySimilarity(oldEntity, candidate) >= 0.22);
    if (descendants.length >= 2) {
      emit("split", [oldEntity.id], descendants.map((entity) => entity.id), 0.9, `Entity '${oldEntity.id}' split into ${descendants.length} related entities`);
      handledBefore.add(oldEntity.id);
      for (const entity of descendants) handledAfter.add(entity.id);
    }
  }
  for (const newEntity of unmatchedAfter) {
    if (handledAfter.has(newEntity.id)) continue;
    const ancestors = unmatchedBefore.filter((candidate) => !handledBefore.has(candidate.id) && candidate.kind === newEntity.kind && entitySimilarity(candidate, newEntity) >= 0.22);
    if (ancestors.length >= 2) {
      emit("merged", ancestors.map((entity) => entity.id), [newEntity.id], 0.9, `${ancestors.length} related entities merged into '${newEntity.id}'`);
      handledAfter.add(newEntity.id);
      for (const entity of ancestors) handledBefore.add(entity.id);
    }
  }
  for (const oldEntity of unmatchedBefore) {
    if (handledBefore.has(oldEntity.id)) continue;
    for (const newEntity of unmatchedAfter) {
      if (handledAfter.has(newEntity.id) || oldEntity.kind !== newEntity.kind) continue;
      const score = entitySimilarity(oldEntity, newEntity);
      const narrowed = /specializ|strict|only|specific|narrow/i.test(`${newEntity.id} ${newEntity.name} ${newEntity.description}`);
      if (oldEntity.filePath && newEntity.filePath && oldEntity.filePath === newEntity.filePath) {
        emit("modified", [oldEntity.id], [newEntity.id], Math.max(0.7, score), `Entity at '${oldEntity.filePath}' changed while retaining its source location`);
        handledBefore.add(oldEntity.id);
        handledAfter.add(newEntity.id);
        break;
      }
      if (oldEntity.filePath && newEntity.filePath && oldEntity.filePath !== newEntity.filePath && score >= 0.85) {
        emit("moved", [oldEntity.id], [newEntity.id], score, `Entity moved from '${oldEntity.filePath}' to '${newEntity.filePath}'`);
        handledBefore.add(oldEntity.id);
        handledAfter.add(newEntity.id);
        break;
      }
      if (score >= 0.65 && narrowed) {
        emit("specialized", [oldEntity.id], [newEntity.id], score, `Entity '${oldEntity.id}' was specialized as '${newEntity.id}'`);
        handledBefore.add(oldEntity.id);
        handledAfter.add(newEntity.id);
        break;
      }
      if (score >= 0.85) {
        emit("renamed", [oldEntity.id], [newEntity.id], score, `Entity '${oldEntity.id}' was renamed to '${newEntity.id}'`);
        handledBefore.add(oldEntity.id);
        handledAfter.add(newEntity.id);
        break;
      }
    }
  }
  for (const entity of unmatchedAfter) {
    if (handledAfter.has(entity.id)) continue;
    const type = historicalRemovedIds.has(entity.id) ? "reintroduced" : "created";
    emit(type, [], [entity.id], 1, type === "created" ? `Entity '${entity.id}' was created` : `Entity '${entity.id}' reappeared after a recorded removal`);
    handledAfter.add(entity.id);
  }
  for (const entity of unmatchedBefore) {
    if (handledBefore.has(entity.id)) continue;
    emit("removed", [entity.id], [], 1, `Entity '${entity.id}' was removed`);
    handledBefore.add(entity.id);
  }

  const makeNode = (entity: TrackedEntity, side: "before" | "after") => ({
    id: nodeId(entity.id, side), entity_id: entity.id,
    commit_sha: side === "before" ? docV1.framework_version.commit_sha : commitSha,
    kind: entity.kind, name: entity.name,
  });
  const graph = EntityLineageGraphSchema.parse({
    nodes: [...[...before.values()].map((entity) => makeNode(entity, "before")), ...[...after.values()].map((entity) => makeNode(entity, "after"))],
    edges,
    root_entities: [...before.keys()],
    leaf_entities: [...after.keys()],
    event_counts: counts,
  });
  return { events, graph };
}
