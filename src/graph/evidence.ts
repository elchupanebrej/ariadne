/**
 * Source-bound Evidence Result submission.
 *
 * A new observation records its Evidence Request reference, verification
 * method, checked claim and scope, observation time, declared source paths
 * with checked whole-file content digests, and an outcome. The outcome reuses
 * the Evidence Result verdict vocabulary: SUPPORTED is confirmation,
 * FALSIFIED is explicit falsification, INCONCLUSIVE is incomplete
 * verification. Timeouts, launch failures, and interruptions are incomplete
 * verification, never falsification.
 *
 * Binding rules: each declared source needs a repository-relative `path` and
 * a `content_digest` over the exact bytes checked (uncommitted content
 * included). A Git revision may accompany a binding as extra context but can
 * never replace the digest, and `observed_at` alone establishes no binding.
 * Missing or empty `sources` stay unknown and incomplete; they are never
 * fabricated or backfilled with present-day digests.
 *
 * Submission validates the whole observation before touching the graph, so a
 * malformed observation throws and records nothing. The returned node id is
 * the canonical Evidence Result reference.
 *
 * Durable delivery (user stories 18-21): the host allocates `attempt_id`
 * before execution and durably retains the complete artifact (attempt
 * identifier, target graph/root, observation fields, supporting output or
 * its durable reference) before delivery. Host artifacts are delivery
 * material; only the graph's accepted Evidence Result is authoritative
 * epistemic evidence. The same attempt with the exact same payload returns
 * the existing canonical reference (resubmission recovers a lost
 * acknowledgement); a different payload under the same attempt is rejected
 * with IDEMPOTENCY_CONFLICT without changing the original. A new execution
 * allocates a new attempt identifier and records a distinct observation even
 * when statement and outcome match. Attempt identity is recorded on the
 * canonical EVD node, so uniqueness survives reopen; there is no
 * host-attempt lifecycle ledger and Ariadne never infers whether the host
 * should rerun a check. Concurrent duplicate deliveries serialize on the
 * graph append inside `batch`, so they collapse to one authoritative result.
 *
 * Persisted-format compatibility: this extension is additive and optional, so
 * no Persisted-Format Version change was needed. The journal envelope stays
 * at schemaVersion 1, historical records without bindings still parse, old
 * passthrough readers preserve the new fields instead of discarding them,
 * and the journal layer refuses schemaVersion > 1 rather than ignoring it.
 *
 * Execution and authorization stay host-owned: the host reads files,
 * computes digests over its fixed check inputs (see `computeContentDigest`),
 * and retains submission artifacts. This slice records observations only and
 * adds no source-change-driven reopening.
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import { AriadneError } from "../core/errors.js";
import {
  EvidenceNodeSchema,
  type EvidenceNode,
  type SourceBinding,
} from "../core/schemas/nodes.js";
import type { EpistemicGraph } from "./epistemic-graph.js";

export type { EvidenceNode, SourceBinding };

/**
 * Whole-file content digest for a source binding. The host supplies the exact
 * bytes it checked; Ariadne never reads working files itself.
 */
export const computeContentDigest = (content: string | Uint8Array): string =>
  createHash("sha256").update(content).digest("hex");

const hasText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";

const present = (value: unknown): boolean => {
  if (typeof value === "string") return value.trim() !== "";
  if (Array.isArray(value)) return value.length > 0;
  return typeof value === "object" && value !== null && Object.keys(value).length > 0;
};

/**
 * A submittable source-bound observation. `verdict`, `observed_at`, a
 * verification method, and supporting output (or its durable reference) are
 * required; the request reference, checked claim/scope, and source bindings
 * are accepted when known and stay unknown when absent.
 */
export const EvidenceObservationSchema = EvidenceNodeSchema.extend({
  verdict: z.enum(["SUPPORTED", "FALSIFIED", "INCONCLUSIVE"]),
  observed_at: z
    .string()
    .min(1)
    .refine((value) => !Number.isNaN(Date.parse(value)), {
      message: "observed_at must be a parseable date",
    }),
}).superRefine((node, context) => {
  if (!hasText(node.method) && !hasText(node.methodology)) {
    context.addIssue({
      code: "custom",
      path: ["method"],
      message: "Source-bound evidence requires a verification method",
    });
  }
  if (
    !present(node.receipt) &&
    !hasText(node.stdout_digest) &&
    !hasText(node.telemetry_reference)
  ) {
    context.addIssue({
      code: "custom",
      path: ["receipt"],
      message:
        "Source-bound evidence requires supporting check output or a durable reference",
    });
  }
});

export type EvidenceObservation = z.infer<typeof EvidenceObservationSchema>;

/**
 * A durable submission artifact: the retained observation plus the
 * host-assigned attempt identifier allocated before execution.
 */
export const EvidenceSubmissionArtifactSchema = EvidenceObservationSchema.refine(
  (value) => typeof value.attempt_id === "string" && value.attempt_id.trim() !== "",
  {
    message: "attempt_id must be a non-empty host-assigned identifier",
    path: ["attempt_id"],
  },
);

export type EvidenceSubmissionArtifact = z.infer<typeof EvidenceSubmissionArtifactSchema>;

const stableStringify = (value: unknown): string => {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, child]) => child !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([key, child]) => `${JSON.stringify(key)}:${stableStringify(child)}`);
  return `{${entries.join(",")}}`;
};

const samePayload = (left: unknown, right: unknown): boolean =>
  stableStringify(left) === stableStringify(right);

/**
 * Validate `input` as a source-bound Evidence Result and append it through
 * the public graph boundary. Malformed input throws before any graph access,
 * and the append itself is atomic, so failures record nothing.
 *
 * Without `attempt_id` this is the single-attempt path (ticket 01). With
 * `attempt_id` it is the durable path: the check-and-append runs inside one
 * `batch` lock hold, so concurrent duplicate deliveries serialize on the
 * graph append. Identical resubmission returns the existing node; a
 * differing payload under the same attempt throws IDEMPOTENCY_CONFLICT and
 * records nothing.
 */
export const submitEvidenceResult = async (
  graph: EpistemicGraph,
  input: unknown,
): Promise<EvidenceNode> => {
  const raw = input as { attempt_id?: unknown } | null;
  if (raw === null || typeof raw !== "object" || raw.attempt_id === undefined) {
    const observation = EvidenceObservationSchema.parse(input);
    const node = await graph.addNode("EVD", observation.id, observation.title ?? observation.statement, {
      ...observation,
      provenance_type: observation.provenance_type ?? "MEASURED",
    });
    return node as EvidenceNode;
  }

  const artifact = EvidenceSubmissionArtifactSchema.parse(input);
  const candidate = EvidenceNodeSchema.parse({
    ...artifact,
    type: "EVD",
    id: artifact.id,
    title: artifact.title ?? artifact.statement,
    statement: artifact.statement,
    provenance_type: artifact.provenance_type ?? "MEASURED",
  }) as EvidenceNode;

  return (await graph.batch(async (batch) => {
    const existing = batch.graph.nodes.find(
      (node) =>
        node.type === "EVD" &&
        (node as { attempt_id?: unknown }).attempt_id === artifact.attempt_id,
    ) as EvidenceNode | undefined;
    if (existing !== undefined) {
      if (samePayload(existing, candidate)) return existing;
      throw new AriadneError({
        code: "IDEMPOTENCY_CONFLICT",
        message: `Conflicting payload under attempt '${artifact.attempt_id}': existing result ${existing.id} differs. Resubmit the retained artifact unchanged to recover the acknowledgement, or allocate a new attempt identifier for a new execution.`,
        detail: { attempt_id: artifact.attempt_id, evidence_id: existing.id },
      });
    }
    if (batch.graph.nodes.some((node) => node.id === candidate.id)) {
      throw new Error(`Node ${candidate.id} already exists`);
    }
    batch.appendEvents([{ kind: "node", node: candidate }]);
    return candidate;
  })) as EvidenceNode;
};
