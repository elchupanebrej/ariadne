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
 * Validate `input` as a source-bound Evidence Result and append it through
 * the public graph boundary. Malformed input throws before any graph access,
 * and the append itself is atomic, so failures record nothing.
 */
export const submitEvidenceResult = async (
  graph: EpistemicGraph,
  input: unknown,
): Promise<EvidenceNode> => {
  const observation = EvidenceObservationSchema.parse(input);
  const node = await graph.addNode("EVD", observation.id, observation.title ?? observation.statement, {
    ...observation,
    provenance_type: observation.provenance_type ?? "MEASURED",
  });
  return node as EvidenceNode;
};
