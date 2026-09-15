import { z } from "zod";

export const NODE_TYPES = [
  "TASK",
  "FRAME",
  "OBS",
  "CLM",
  "HYP",
  "CTR",
  "TRF",
  "SPACE",
  "CAN",
  "UNK",
  "ASM",
  "DEP",
  "DYN",
  "VAL-SELECT",
  "EVDREQ",
  "EVD",
  "VAL",
  "TRANS",
  "DEC",
  "STATE",
  "HANDOFF",
  "LEAN-TASK",
] as const;

export const PROVENANCE_TYPES = [
  "UNKNOWN",
  "ASSUMED",
  "PROPOSED",
  "DERIVED",
  "MEASURED",
  "FACT",
  "DECIDED",
] as const;

export const TRANSITION_LIFECYCLE = [
  "PROPOSED",
  "EXPANDED",
  "DUAL_RUNNING",
  "MIGRATING",
  "CONTRACTED",
  "RETIRED",
] as const;

const NODE_ID_SUFFIX = "[0-9A-Za-z_-]+";

export const NODE_ID_PATTERN = `^(?:${NODE_TYPES.join("|")})-${NODE_ID_SUFFIX}$`;
export const NodeIdSchema = z.string().regex(new RegExp(NODE_ID_PATTERN));
export const NodeTypeSchema = z.enum(NODE_TYPES);
export const ProvenanceTypeSchema = z.enum(PROVENANCE_TYPES);
export const TransitionLifecycleSchema = z.enum(TRANSITION_LIFECYCLE);

const CommonNodeSchema = z
  .object({
    provenance_type: ProvenanceTypeSchema,
    statement: z.string().min(1),
    confidence_level: z.number().min(0).max(1).optional(),
    dependencies: z.array(NodeIdSchema).optional(),
    falsification_conditions: z.array(z.string()).optional(),
    status: z.string().optional(),
    title: z.string().min(1).optional(),
  })
  .passthrough();

const createNodeSchema = <T extends NodeType>(type: T) =>
  CommonNodeSchema.extend({
    id: z.string().regex(new RegExp(`^${type}-${NODE_ID_SUFFIX}$`)),
    type: z.literal(type),
  });

export const TaskNodeSchema = createNodeSchema("TASK");
export const FrameNodeSchema = createNodeSchema("FRAME");
export const ObservationNodeSchema = createNodeSchema("OBS");
export const ClaimNodeSchema = createNodeSchema("CLM").extend({
  claim_class: z.string().min(1).optional(),
});
export const HypothesisNodeSchema = createNodeSchema("HYP");
export const ContradictionNodeSchema = createNodeSchema("CTR");
export const TransformationNodeSchema = createNodeSchema("TRF");
export const SolutionSpaceNodeSchema = createNodeSchema("SPACE");
export const CandidateNodeSchema = createNodeSchema("CAN");
export const UnknownNodeSchema = createNodeSchema("UNK").extend({
  waived_by: z.string().min(1).optional(),
  resolved_by: z.string().min(1).optional(),
});
export const AssumptionNodeSchema = createNodeSchema("ASM");
export const DependencyNodeSchema = createNodeSchema("DEP");
export const DynamicsNodeSchema = createNodeSchema("DYN");
export const ValueSelectionNodeSchema = createNodeSchema("VAL-SELECT");
const RungSchema = z.union([
  z.number().int().min(1).max(10),
  z.string().regex(/^rung\s+(?:10|[1-9])$/iu),
]);
const ReceiptSchema = z.union([
  z.string().min(1),
  z.record(z.string(), z.unknown()),
]);

const isRepoRelativePath = (value: string): boolean => {
  if (
    value.length === 0 ||
    value.includes("\\") ||
    value.startsWith("/") ||
    /^[A-Za-z]:/u.test(value)
  ) {
    return false;
  }
  return !value.split("/").some(
    (segment) => segment.length === 0 || segment === "." || segment === "..",
  );
};

/**
 * One declared local source bound by repository-relative path plus the
 * whole-file checked-content digest (sha256 hex). A Git revision may ride
 * along as additional context but never replaces `content_digest`.
 */
export const SourceBindingSchema = z
  .object({
    path: z.string().min(1).refine(isRepoRelativePath, {
      message: "sources[].path must be a repository-relative path",
    }),
    content_digest: z.string().regex(/^[0-9a-f]{64}$/iu, {
      message: "sources[].content_digest must be a sha256 hex digest",
    }),
    digest_algorithm: z.literal("sha256").optional(),
  })
  .passthrough();

export const EvidenceRequestNodeSchema = createNodeSchema("EVDREQ").extend({
  claim: NodeIdSchema.optional(),
  candidate: NodeIdSchema.optional(),
  claim_class: z.string().min(1).optional(),
  minimum_rung: RungSchema.optional(),
  required_rung: RungSchema.optional(),
  pass_condition: z.string().min(1).optional(),
  fail_condition: z.string().min(1).optional(),
  providers: z.array(z.string().min(1)).optional(),
});
export const EvidenceNodeSchema = createNodeSchema("EVD").extend({
  verdict: z.enum(["SUPPORTED", "FALSIFIED", "INCONCLUSIVE"]).optional(),
  /**
   * Host-assigned attempt identifier for durable delivery. The host allocates
   * it before execution; Ariadne records it on the canonical Evidence Result
   * where attempt uniqueness lives. Optional so historical results parse.
   */
  attempt_id: z.string().min(1).refine((value) => value.trim() !== "", {
    message: "attempt_id must be a non-empty host-assigned identifier",
  }).optional(),
  method: z.string().min(1).optional(),
  methodology: z.string().min(1).optional(),
  rung: RungSchema.optional(),
  evidentiary_rung: RungSchema.optional(),
  receipt: ReceiptSchema.optional(),
  environment: z.string().min(1).optional(),
  reproducible_environment: z.string().min(1).optional(),
  stdout_digest: z.string().min(1).optional(),
  telemetry_reference: z.string().min(1).optional(),
  evidence_request: z.string().regex(/^EVDREQ-[0-9A-Za-z_-]+$/u).optional(),
  checked_claim: z.string().min(1).optional(),
  checked_scope: z.string().min(1).optional(),
  observed_at: z.string().min(1).refine((value) => !Number.isNaN(Date.parse(value)), {
    message: "observed_at must be a parseable date",
  }).optional(),
  sources: z.array(SourceBindingSchema).optional(),
});
export const ValidationNodeSchema = createNodeSchema("VAL");
export const TransitionNodeSchema = createNodeSchema("TRANS")
  .extend({
    target_mechanism_ref: z.string().regex(/^CAN-[0-9A-Za-z_-]+$/),
    retirement_predicate: z.string().min(1),
    expiration_deadline: z
      .string()
      .min(1)
      .refine((value) => !Number.isNaN(Date.parse(value)), {
        message: "expiration_deadline must be a parseable date",
      }),
    cleanup_verification_test: z.string().min(1),
    owner: z.string().min(1),
    lifecycle_state: TransitionLifecycleSchema.optional(),
    transition_lifecycle: TransitionLifecycleSchema.optional(),
    lifecycle: TransitionLifecycleSchema.optional(),
    transition_receipt: ReceiptSchema.optional(),
    cleanup_verification_receipt: ReceiptSchema.optional(),
    verification_receipt: ReceiptSchema.optional(),
    verified: z.boolean().optional(),
  })
  .superRefine((node, context) => {
    const lifecycleValues = [
      node.lifecycle_state,
      node.transition_lifecycle,
      node.lifecycle,
    ].filter((value): value is (typeof TRANSITION_LIFECYCLE)[number] => value !== undefined);

    if (
      lifecycleValues.length === 0 &&
      !TRANSITION_LIFECYCLE.includes(node.status as (typeof TRANSITION_LIFECYCLE)[number])
    ) {
      context.addIssue({
        code: "custom",
        path: ["lifecycle_state"],
        message: "TRANS nodes must declare one of the six lifecycle states",
      });
    }

    if (new Set(lifecycleValues).size > 1) {
      context.addIssue({
        code: "custom",
        path: ["lifecycle_state"],
        message: "TRANS lifecycle fields must agree when more than one is provided",
      });
    }
  });
export const DecisionNodeSchema = createNodeSchema("DEC").extend({
  decision_scope: z.string().min(1).optional(),
  superseded_by: z.string().min(1).optional(),
});
export const StateNodeSchema = createNodeSchema("STATE");
export const HandoffNodeSchema = createNodeSchema("HANDOFF");
export const LeanTaskNodeSchema = createNodeSchema("LEAN-TASK");

export const NodeSchemas = {
  TASK: TaskNodeSchema,
  FRAME: FrameNodeSchema,
  OBS: ObservationNodeSchema,
  CLM: ClaimNodeSchema,
  HYP: HypothesisNodeSchema,
  CTR: ContradictionNodeSchema,
  TRF: TransformationNodeSchema,
  SPACE: SolutionSpaceNodeSchema,
  CAN: CandidateNodeSchema,
  UNK: UnknownNodeSchema,
  ASM: AssumptionNodeSchema,
  DEP: DependencyNodeSchema,
  DYN: DynamicsNodeSchema,
  "VAL-SELECT": ValueSelectionNodeSchema,
  EVDREQ: EvidenceRequestNodeSchema,
  EVD: EvidenceNodeSchema,
  VAL: ValidationNodeSchema,
  TRANS: TransitionNodeSchema,
  DEC: DecisionNodeSchema,
  STATE: StateNodeSchema,
  HANDOFF: HandoffNodeSchema,
  "LEAN-TASK": LeanTaskNodeSchema,
} as const;

export const NodeSchema = z.discriminatedUnion("type", [
  TaskNodeSchema,
  FrameNodeSchema,
  ObservationNodeSchema,
  ClaimNodeSchema,
  HypothesisNodeSchema,
  ContradictionNodeSchema,
  TransformationNodeSchema,
  SolutionSpaceNodeSchema,
  CandidateNodeSchema,
  UnknownNodeSchema,
  AssumptionNodeSchema,
  DependencyNodeSchema,
  DynamicsNodeSchema,
  ValueSelectionNodeSchema,
  EvidenceRequestNodeSchema,
  EvidenceNodeSchema,
  ValidationNodeSchema,
  TransitionNodeSchema,
  DecisionNodeSchema,
  StateNodeSchema,
  HandoffNodeSchema,
  LeanTaskNodeSchema,
]);

export type Node = z.infer<typeof NodeSchema>;
export type NodeType = z.infer<typeof NodeTypeSchema>;
export type ProvenanceType = z.infer<typeof ProvenanceTypeSchema>;
export type TransitionLifecycle = z.infer<typeof TransitionLifecycleSchema>;
export type NodeId = `${NodeType}-${string}`;

export type TaskNode = z.infer<typeof TaskNodeSchema>;
export type FrameNode = z.infer<typeof FrameNodeSchema>;
export type ObservationNode = z.infer<typeof ObservationNodeSchema>;
export type ClaimNode = z.infer<typeof ClaimNodeSchema>;
export type HypothesisNode = z.infer<typeof HypothesisNodeSchema>;
export type ContradictionNode = z.infer<typeof ContradictionNodeSchema>;
export type TransformationNode = z.infer<typeof TransformationNodeSchema>;
export type SolutionSpaceNode = z.infer<typeof SolutionSpaceNodeSchema>;
export type CandidateNode = z.infer<typeof CandidateNodeSchema>;
export type UnknownNode = z.infer<typeof UnknownNodeSchema>;
export type AssumptionNode = z.infer<typeof AssumptionNodeSchema>;
export type DependencyNode = z.infer<typeof DependencyNodeSchema>;
export type DynamicsNode = z.infer<typeof DynamicsNodeSchema>;
export type ValueSelectionNode = z.infer<typeof ValueSelectionNodeSchema>;
export type EvidenceRequestNode = z.infer<typeof EvidenceRequestNodeSchema>;
export type EvidenceNode = z.infer<typeof EvidenceNodeSchema>;
export type SourceBinding = z.infer<typeof SourceBindingSchema>;
export type ValidationNode = z.infer<typeof ValidationNodeSchema>;
export type TransitionNode = z.infer<typeof TransitionNodeSchema>;
export type DecisionNode = z.infer<typeof DecisionNodeSchema>;
export type StateNode = z.infer<typeof StateNodeSchema>;
export type HandoffNode = z.infer<typeof HandoffNodeSchema>;
export type LeanTaskNode = z.infer<typeof LeanTaskNodeSchema>;

export type CanonicalNode = Node;
export type EpistemicNode = Node;
export type NodeOfType<T extends NodeType> = Extract<Node, { type: T }>;
