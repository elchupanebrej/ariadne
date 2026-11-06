import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
  type AdjudicationRequest,
  type CandidatePair,
  type JudgmentSubmission,
  type NormalizedComponent,
  type SingleJudgment,
  AdjudicationRequestSchema,
  JudgmentSubmissionSchema,
  NormalizedComponentSchema,
  EVIDENTIARY_RANK_WEIGHT,
} from "./diff-schema.js";
import {
  type MetisSubstrateIndex,
  type SubstrateComponentRecord,
  type SubstrateEquivalenceClassRecord,
  type SubstrateSkillRecord,
  MetisSubstrateIndexSchema,
} from "./schema.js";
import { MetisSubstrateEngine, type MetisSubstrateOptions } from "./engine.js";
import type { ComponentDefinition } from "../metamodel/schema.js";

/**
 * Deterministically canonicalizes any JavaScript value to a stable JSON string
 * with recursively sorted keys.
 */
export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return "[" + value.map(canonicalizeJson).join(",") + "]";
  }
  const obj = value as Record<string, unknown>;
  const sortedKeys = Object.keys(obj).sort();
  const entries = sortedKeys.map(
    (key) => `${JSON.stringify(key)}:${canonicalizeJson(obj[key])}`,
  );
  return "{" + entries.join(",") + "}";
}

/**
 * Computes a deterministic SHA-256 canonical AST content hash over
 * normalized `[dimension, name, normative_statement, attributes]` (ADR-0031).
 *
 * This enables zero-inference deduplication on intra-source updates and cosmetic changes.
 */
export function computeCanonicalAstHash(
  component: ComponentDefinition | NormalizedComponent,
): string {
  const dimension = String(component.dimension);
  const name = String(component.name ?? "").trim();
  const normativeStatement = String(component.normative_statement ?? "").trim();
  const attributes = canonicalizeJson(component.attributes ?? {});
  const payload = [dimension, name, normativeStatement, attributes].join("\0");
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

/**
 * Tokenizes text into lowercase words of length >= 2 for lightweight diagnostic comparison.
 */
function tokenizeText(text: string): Set<string> {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  return new Set(tokens);
}

/**
 * Computes diagnostic Jaccard token overlap similarity between two components (0.0 to 1.0).
 */
export function computeTokenOverlapSimilarity(
  a: NormalizedComponent | ComponentDefinition,
  b: NormalizedComponent | ComponentDefinition,
): number {
  const extractText = (c: NormalizedComponent | ComponentDefinition): string => {
    const parts = [
      c.name,
      c.description ?? "",
      c.normative_statement ?? "",
      canonicalizeJson(c.attributes ?? {}),
    ];
    return parts.join(" ");
  };

  const tokensA = tokenizeText(extractText(a));
  const tokensB = tokenizeText(extractText(b));

  if (tokensA.size === 0 && tokensB.size === 0) return 0;

  let intersectionSize = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) {
      intersectionSize += 1;
    }
  }

  const unionSize = new Set([...tokensA, ...tokensB]).size;
  return unionSize === 0 ? 0 : intersectionSize / unionSize;
}

/**
 * Derives a Daedalus intent anchor (e.g. command seed `/tdd`, `/review`, or skill slug).
 */
export function deriveIntentAnchor(
  component: ComponentDefinition | NormalizedComponent | SubstrateComponentRecord,
): string {
  const compAny = component as Record<string, unknown>;
  if (typeof compAny.intent_anchor === "string" && compAny.intent_anchor.length > 0) {
    return compAny.intent_anchor;
  }
  const attrs = (component.attributes ?? {}) as Record<string, unknown>;
  if (typeof attrs.intent_anchor === "string" && attrs.intent_anchor.length > 0) {
    return attrs.intent_anchor;
  }
  if (Array.isArray(compAny.skill_slugs) && typeof compAny.skill_slugs[0] === "string") {
    return compAny.skill_slugs[0];
  }
  if (typeof component.id === "string") {
    const parts = component.id.split(":");
    if (parts.length >= 4) {
      return parts[2];
    }
  }
  if (typeof component.name === "string") {
    const clean = component.name.replace(/^\//, "").split(/[-_:\s]+/)[0];
    if (clean.length > 0) return clean;
  }
  return "general";
}

export interface PartitionOptions {
  frameworkSlug?: string;
  batchId?: string;
  similarityThreshold?: number; // default 0.15
  topK?: number; // default 5
  writeRequestFile?: boolean;
  outputPath?: string;
}

export interface PartitionResult {
  identicalPairs: Array<{
    incoming: ComponentDefinition | NormalizedComponent;
    substrate: ComponentDefinition | NormalizedComponent;
    contentHash: string;
  }>;
  novelComponents: Array<ComponentDefinition | NormalizedComponent>;
  adjudicationRequest?: AdjudicationRequest;
}

/**
 * Metis Substrate Diffing and Partitioning Engine.
 *
 * 1. Matches identical canonical AST hashes at zero inference cost.
 * 2. Clusters cross-source candidates by intent anchors and basis dimensions.
 * 3. Formats `adjudication-request.json` if cross-source candidates exist, suspending execution without internal semantic assertions.
 */
export function partitionCandidateBatch(
  incomingComponents: Array<ComponentDefinition | NormalizedComponent>,
  substrateComponents:
    | Array<ComponentDefinition | NormalizedComponent | SubstrateComponentRecord>
    | Record<string, SubstrateComponentRecord>,
  options: PartitionOptions = {},
): PartitionResult {
  const substrateList: NormalizedComponent[] = Array.isArray(substrateComponents)
    ? (substrateComponents as NormalizedComponent[])
    : (Object.values(substrateComponents) as NormalizedComponent[]);

  const substrateByHash = new Map<string, NormalizedComponent>();
  for (const sub of substrateList) {
    const hash = computeCanonicalAstHash(sub);
    substrateByHash.set(hash, sub);
  }

  const identicalPairs: PartitionResult["identicalPairs"] = [];
  const novelComponents: PartitionResult["novelComponents"] = [];
  const candidatePairs: CandidatePair[] = [];

  const similarityThreshold = options.similarityThreshold ?? 0.15;
  const topK = options.topK ?? 5;

  for (const incoming of incomingComponents) {
    const incomingHash = computeCanonicalAstHash(incoming);

    // Fast-path 1: Zero-inference deduplication on identical AST content hash
    if (substrateByHash.has(incomingHash)) {
      identicalPairs.push({
        incoming,
        substrate: substrateByHash.get(incomingHash)!,
        contentHash: incomingHash,
      });
      continue;
    }

    // Slow-path 2: Cluster candidates by Basis Dimension and Intent Anchor
    const incomingAnchor = deriveIntentAnchor(incoming);
    const candidateMatches: Array<{ sub: NormalizedComponent; score: number }> = [];

    for (const sub of substrateList) {
      // Must match basis dimension
      if (sub.dimension !== incoming.dimension) continue;

      const subAnchor = deriveIntentAnchor(sub);
      let score = computeTokenOverlapSimilarity(incoming, sub);

      // Boost similarity if intent anchors match exactly
      if (incomingAnchor === subAnchor) {
        score = Math.min(1.0, score + 0.2);
      }

      if (score >= similarityThreshold) {
        candidateMatches.push({ sub, score });
      }
    }

    if (candidateMatches.length === 0) {
      // No match and no candidates above threshold -> NOVEL component
      novelComponents.push(incoming);
    } else {
      // Sort candidates descending by similarity score, bounded to topK
      candidateMatches.sort((a, b) => b.score - a.score);
      const topCandidates = candidateMatches.slice(0, topK);

      for (const match of topCandidates) {
        const pairId = `pair_${cleanId(incoming.id)}_${cleanId(match.sub.id)}`;
        candidatePairs.push({
          pair_id: pairId,
          incoming_atom: NormalizedComponentSchema.parse(incoming),
          substrate_atom: NormalizedComponentSchema.parse(match.sub),
          basis_dimension: incoming.dimension,
          intent_anchor: incomingAnchor,
          similarity_score: Math.round(match.score * 10000) / 10000,
        });
      }
    }
  }

  let adjudicationRequest: AdjudicationRequest | undefined;
  if (candidatePairs.length > 0) {
    const batchId = options.batchId ?? `adj-batch-${randomUUID().slice(0, 8)}`;
    const frameworkSlug = options.frameworkSlug ?? "external";

    adjudicationRequest = {
      batch_id: batchId,
      framework_slug: frameworkSlug,
      created_at: new Date().toISOString(),
      candidate_pairs: candidatePairs,
    };

    if (options.writeRequestFile && options.outputPath) {
      const payload = JSON.stringify(adjudicationRequest, null, 2);
      mkdirSync(dirname(options.outputPath), { recursive: true });
      writeFileSync(options.outputPath, payload, "utf8");
    }
  }

  return {
    identicalPairs,
    novelComponents,
    adjudicationRequest,
  };
}

function cleanId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, "_");
}

export interface ApplyJudgmentResult {
  updatedIndex: MetisSubstrateIndex;
  quarantinedAtoms: string[];
  promotedExemplars: string[];
}

/**
 * Resumes an assimilation session by validating and applying an external LLM judgment submission.
 *
 * Updates equivalence classes (`IDENTICAL`), specialized relations (`EXTENSION`),
 * modal semantic cores (`ALTERNATIVE_MODE`), or routes to vendor quarantine (`CONTRADICTION`).
 */
export function applyJudgmentSubmission(
  submission: JudgmentSubmission,
  request: AdjudicationRequest,
  substrateIndex: MetisSubstrateIndex,
): ApplyJudgmentResult {
  const validatedSubmission = JudgmentSubmissionSchema.parse(submission);
  const validatedRequest = AdjudicationRequestSchema.parse(request);

  if (validatedSubmission.batch_id !== validatedRequest.batch_id) {
    throw new Error(
      `Batch ID mismatch: expected "${validatedRequest.batch_id}", got "${validatedSubmission.batch_id}"`,
    );
  }

  const pairMap = new Map<string, CandidatePair>();
  for (const pair of validatedRequest.candidate_pairs) {
    pairMap.set(pair.pair_id, pair);
  }

  // Deep clone index to ensure immutability
  const updatedIndex: MetisSubstrateIndex = JSON.parse(JSON.stringify(substrateIndex));
  updatedIndex.quarantine = updatedIndex.quarantine ?? {};

  const quarantinedAtoms: string[] = [];
  const promotedExemplars: string[] = [];
  const now = validatedSubmission.submitted_at || new Date().toISOString();

  for (const judgment of validatedSubmission.judgments) {
    const pair = pairMap.get(judgment.pair_id);
    if (!pair) {
      throw new Error(
        `Invalid candidate pair ID "${judgment.pair_id}": not found in adjudication request batch "${validatedRequest.batch_id}"`,
      );
    }

    const incoming = pair.incoming_atom;
    const substrateAtom = pair.substrate_atom;
    const incomingHash = computeCanonicalAstHash(incoming);

    switch (judgment.relation) {
      case "IDENTICAL": {
        // Find or create equivalence class
        let targetClass = Object.values(updatedIndex.equivalence_classes).find(
          (eq) =>
            eq.member_component_ids.includes(substrateAtom.id) ||
            eq.name.toLowerCase() === substrateAtom.name.toLowerCase(),
        );

        if (!targetClass) {
          const classId = `eq:${pair.intent_anchor.toLowerCase().replace(/[^a-z0-9_-]/g, "-")}`;
          targetClass = {
            class_id: classId,
            name: substrateAtom.name,
            dimension: substrateAtom.dimension,
            canonical_exemplar_id: substrateAtom.id,
            member_component_ids: [substrateAtom.id],
            source_frameworks: [
              ...new Set([...(substrateAtom.source_frameworks ?? ["substrate"])]),
            ],
          };
          updatedIndex.equivalence_classes[classId] = targetClass;
        }

        if (!targetClass.member_component_ids.includes(incoming.id)) {
          targetClass.member_component_ids.push(incoming.id);
        }
        if (!targetClass.source_frameworks.includes(validatedSubmission.framework_slug)) {
          targetClass.source_frameworks.push(validatedSubmission.framework_slug);
        }

        // Canonical Exemplar Evaluation
        const explicitPromotion = judgment.promote_exemplar_id === incoming.id;
        const incomingRank = incoming.evidentiary_rank
          ? EVIDENTIARY_RANK_WEIGHT[incoming.evidentiary_rank] ?? 1
          : 1;
        const substrateRank = substrateAtom.evidentiary_rank
          ? EVIDENTIARY_RANK_WEIGHT[substrateAtom.evidentiary_rank] ?? 1
          : 1;
        const rankPromotion = incomingRank > substrateRank;

        if (explicitPromotion || rankPromotion) {
          targetClass.canonical_exemplar_id = incoming.id;
          if (!promotedExemplars.includes(incoming.id)) {
            promotedExemplars.push(incoming.id);
          }
        }
        break;
      }

      case "EXTENSION": {
        // Add specialized variant linked to substrateAtom
        const extensionRecord: SubstrateComponentRecord = {
          id: incoming.id,
          dimension: incoming.dimension,
          name: incoming.name,
          description: incoming.description ?? "",
          normative_statement: incoming.normative_statement,
          attributes: {
            ...incoming.attributes,
            specializes: substrateAtom.id,
            relation: "EXTENSION",
            rationale: judgment.rationale,
          },
          content_hash: incomingHash,
          source_frameworks: [validatedSubmission.framework_slug],
          skill_slugs: incoming.skill_slugs ?? [pair.intent_anchor],
          first_seen_at: now,
          last_seen_at: now,
        };
        updatedIndex.components[incoming.id] = extensionRecord;
        break;
      }

      case "ALTERNATIVE_MODE": {
        if (!judgment.mode_spec) {
          throw new Error(`mode_spec is required for ALTERNATIVE_MODE judgment on pair "${pair.pair_id}"`);
        }

        // Add component to substrate components
        const modeComponentRecord: SubstrateComponentRecord = {
          id: incoming.id,
          dimension: incoming.dimension,
          name: incoming.name,
          description: incoming.description ?? "",
          normative_statement: incoming.normative_statement,
          attributes: {
            ...incoming.attributes,
            mode_name: judgment.mode_spec.mode_name,
            relation: "ALTERNATIVE_MODE",
            rationale: judgment.rationale,
          },
          content_hash: incomingHash,
          source_frameworks: [validatedSubmission.framework_slug],
          skill_slugs: incoming.skill_slugs ?? [pair.intent_anchor],
          first_seen_at: now,
          last_seen_at: now,
        };
        updatedIndex.components[incoming.id] = modeComponentRecord;

        // Register mode on skill record
        const skillSlug = pair.intent_anchor;
        let skill: SubstrateSkillRecord | undefined = updatedIndex.skills[skillSlug];
        if (!skill) {
          skill = Object.values(updatedIndex.skills).find((s) =>
            s.component_ids.includes(substrateAtom.id),
          );
        }

        if (skill) {
          skill.modes = skill.modes ?? [];
          const existingMode = skill.modes.find((m) => m.name === judgment.mode_spec!.mode_name);
          if (!existingMode) {
            skill.modes.push({
              name: judgment.mode_spec.mode_name,
              description: judgment.mode_spec.description,
              condition_predicate: judgment.mode_spec.condition_predicate,
              default: judgment.mode_spec.is_default,
            });
          }
          if (!skill.component_ids.includes(incoming.id)) {
            skill.component_ids.push(incoming.id);
          }
        }
        break;
      }

      case "CONTRADICTION": {
        // Quarantined: Reject from Canonical Core and Golden Path
        const quarantineSlug = incoming.name.toLowerCase().replace(/[^a-z0-9_-]/g, "-");
        const quarantineKey = `vendor:${validatedSubmission.framework_slug}:${quarantineSlug}`;

        quarantinedAtoms.push(quarantineKey);

        const quarantinedRecord = {
          quarantine_key: quarantineKey,
          framework_slug: validatedSubmission.framework_slug,
          incoming_atom: incoming,
          violated_substrate_atom_id: substrateAtom.id,
          rationale: judgment.rationale,
          conflict_details: judgment.conflict_details ?? "Contradiction violates substrate invariants",
          quarantined_at: now,
        };

        updatedIndex.quarantine[quarantineKey] = quarantinedRecord;
        break;
      }

      case "NOVEL": {
        const novelRecord: SubstrateComponentRecord = {
          id: incoming.id,
          dimension: incoming.dimension,
          name: incoming.name,
          description: incoming.description ?? "",
          normative_statement: incoming.normative_statement,
          attributes: {
            ...incoming.attributes,
            relation: "NOVEL",
            rationale: judgment.rationale,
          },
          content_hash: incomingHash,
          source_frameworks: [validatedSubmission.framework_slug],
          skill_slugs: incoming.skill_slugs ?? [pair.intent_anchor],
          first_seen_at: now,
          last_seen_at: now,
        };
        updatedIndex.components[incoming.id] = novelRecord;
        break;
      }
    }
  }

  // Recalculate stats
  updatedIndex.stats.total_skills = Object.keys(updatedIndex.skills).length;
  updatedIndex.stats.total_components = Object.keys(updatedIndex.components).length;
  updatedIndex.stats.total_equivalence_classes = Object.keys(
    updatedIndex.equivalence_classes,
  ).length;
  updatedIndex.updated_at = now;

  return {
    updatedIndex,
    quarantinedAtoms,
    promotedExemplars,
  };
}

export interface ResumeAssimilationOptions extends MetisSubstrateOptions {
  requestPath: string;
  submissionPath: string;
}

export interface ResumeAssimilationProposal extends ApplyJudgmentResult {
  kind: "ariadne.substrate.assimilation-proposal";
  status: "proposal_only";
  accepted: false;
}

/**
 * @deprecated Returns an unaccepted compatibility proposal. The legacy substrate index is
 * never changed; accepted relations must pass through the composition authority.
 */
export async function resumeAssimilation(
  options: ResumeAssimilationOptions,
): Promise<ResumeAssimilationProposal> {
  const requestContent = await readFile(options.requestPath, "utf8");
  const request = AdjudicationRequestSchema.parse(JSON.parse(requestContent));

  const submissionContent = await readFile(options.submissionPath, "utf8");
  const submission = JudgmentSubmissionSchema.parse(JSON.parse(submissionContent));

  const engine = new MetisSubstrateEngine({
    storageRoot: options.storageRoot,
    cwd: options.cwd,
  });

  const index = await engine.loadIndex();
  const result = applyJudgmentSubmission(submission, request, index);

  return {
    ...result,
    kind: "ariadne.substrate.assimilation-proposal",
    status: "proposal_only",
    accepted: false,
  };
}
