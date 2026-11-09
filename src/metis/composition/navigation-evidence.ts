import { z } from "zod";
import { computeCanonicalDigest } from "./canonical-serialization.js";
import { TALOS_GATE_NAMES } from "../talos/policy.js";

const DigestSchema = z.string().regex(/^[a-f0-9]{64}$/);
const ObjectRefSchema = z.object({ kind: z.string().min(1), id: z.string().min(1), revision: z.string().min(1) }).strict();

export const BundleNavigationSubjectSchema = z.object({
  artifact_set_ref: z.string().min(1),
  bundle_ref: z.string().min(1),
  content_hash: DigestSchema,
}).strict();

const EvidenceReceiptBindingSchema = z.object({
  trial_id: z.string().min(1),
  execution_receipt_id: z.string().min(1),
  qualitative_receipt_id: z.string().min(1),
  item_key: z.string().min(1),
}).strict();

export const BundleScopedGateReceiptSchema = EvidenceReceiptBindingSchema.extend({
  gate_name: z.string().min(1),
  status: z.enum(["passed", "failed", "pending", "not_applicable"]),
  applicability: z.enum(["applicable", "not_applicable"]).optional(),
  applicability_rationale: z.string().trim().min(1).optional(),
  receipt_ref: DigestSchema,
  evidence_root: DigestSchema,
  evidence_refs: z.array(z.string().min(1)).min(2),
  subject: BundleNavigationSubjectSchema,
}).strict().superRefine((receipt, context) => {
  const architectureGate = TALOS_GATE_NAMES[3];
  if (receipt.status === "not_applicable") {
    if (receipt.gate_name !== architectureGate || receipt.applicability !== "not_applicable" || !receipt.applicability_rationale) {
      context.addIssue({
        code: "custom",
        path: ["status"],
        message: "Only the architecture gate may be not_applicable, with a scoped applicability rationale",
      });
    }
    return;
  }
  if (receipt.applicability === "not_applicable" || receipt.applicability_rationale !== undefined) {
    context.addIssue({
      code: "custom",
      path: ["applicability"],
      message: "Only an explicit non-applicable result may carry an N/A applicability claim or rationale",
    });
  }
});

export const BundleScopedClaimEvidenceSchema = EvidenceReceiptBindingSchema.extend({
  claim_id: z.string().min(1),
  rung: z.number().int().min(1).max(10),
  evidence_refs: z.array(z.string().min(1)).min(2),
  receipt_ref: DigestSchema,
  evidence_root: DigestSchema,
  subject: BundleNavigationSubjectSchema,
}).strict();

export const BundleNavigationEvidenceSchema = z.object({
  source_stage: z.enum(["S06", "S08"]),
  plan_digest: DigestSchema,
  candidate_ref: ObjectRefSchema,
  bundle_ref: z.string().min(1),
  artifact_set_ref: z.string().min(1),
  content_hash: DigestSchema,
  evidence_refs: z.array(z.string().min(1)).min(2),
  evidence_root: DigestSchema,
  gate_receipts: z.array(BundleScopedGateReceiptSchema),
  claim_evidence: z.array(BundleScopedClaimEvidenceSchema),
}).strict().superRefine((value, context) => {
  const names = value.gate_receipts.map((receipt) => receipt.gate_name);
  if (new Set(names).size !== names.length) {
    context.addIssue({ code: "custom", path: ["gate_receipts"], message: "Bundle gate receipt names must be unique" });
  }
  const claims = value.claim_evidence.map((item) => item.claim_id);
  if (new Set(claims).size !== claims.length) {
    context.addIssue({ code: "custom", path: ["claim_evidence"], message: "Bundle claim evidence IDs must be unique" });
  }
  if (new Set(value.evidence_refs).size !== value.evidence_refs.length) {
    context.addIssue({ code: "custom", path: ["evidence_refs"], message: "Bundle evidence refs must be unique" });
  }
  const evidenceRefs = [
    ...value.gate_receipts.flatMap((receipt) => receipt.evidence_refs),
    ...value.claim_evidence.flatMap((claim) => claim.evidence_refs),
  ];
  if (evidenceRefs.some((ref) => !value.evidence_refs.includes(ref))) {
    context.addIssue({ code: "custom", path: ["evidence_refs"], message: "Bundle evidence root omits a referenced accepted receipt" });
  }
  const receiptRefs = [...value.gate_receipts.map((receipt) => receipt.receipt_ref), ...value.claim_evidence.map((claim) => claim.receipt_ref)].sort();
  const expectedEvidenceRoot = computeCanonicalDigest({
    plan_digest: value.plan_digest,
    candidate_ref: value.candidate_ref,
    bundle_ref: value.bundle_ref,
    artifact_set_ref: value.artifact_set_ref,
    content_hash: value.content_hash,
    receipt_refs: receiptRefs,
    evidence_refs: [...value.evidence_refs].sort(),
  }, "ariadne.navigation.bundle-evidence");
  if (value.evidence_root !== expectedEvidenceRoot) {
    context.addIssue({ code: "custom", path: ["evidence_root"], message: "Bundle evidence root does not cover its accepted receipt and evidence refs" });
  }
  const checkReceipt = (
    receipt: z.infer<typeof BundleScopedGateReceiptSchema> | z.infer<typeof BundleScopedClaimEvidenceSchema>,
    index: number,
    path: "gate_receipts" | "claim_evidence",
    domain: string,
  ) => {
    const { receipt_ref, evidence_root, ...payload } = receipt;
    const expectedRef = computeCanonicalDigest(payload, domain);
    if (receipt_ref !== expectedRef) {
      context.addIssue({ code: "custom", path: [path, index, "receipt_ref"], message: "Bundle receipt ref does not match its immutable receipt content" });
    }
    if (receipt.evidence_root !== value.evidence_root) {
      context.addIssue({ code: "custom", path: [path, index, "evidence_root"], message: "Bundle receipt is outside the accepted evidence root" });
    }
    if (receipt.subject.artifact_set_ref !== value.artifact_set_ref ||
      receipt.subject.bundle_ref !== value.bundle_ref || receipt.subject.content_hash !== value.content_hash) {
      context.addIssue({ code: "custom", path: [path, index, "subject"], message: "Bundle receipt does not bind the exact S05 artifact and content" });
    }
    const notApplicableGate = "gate_name" in receipt && receipt.status === "not_applicable";
    const expectedRefs = [
      `execution:${receipt.execution_receipt_id}`,
      notApplicableGate
        ? `qualitative:${receipt.qualitative_receipt_id}`
        : `qualitative:${receipt.qualitative_receipt_id}#${receipt.item_key}`,
    ];
    if (expectedRefs.some((ref) => !receipt.evidence_refs.includes(ref))) {
      context.addIssue({ code: "custom", path: [path, index, "evidence_refs"], message: "Bundle receipt omits its exact execution and qualitative references" });
    }
  };
  value.gate_receipts.forEach((receipt, index) => checkReceipt(receipt, index, "gate_receipts", "ariadne.navigation.bundle-gate-receipt"));
  value.claim_evidence.forEach((receipt, index) => checkReceipt(receipt, index, "claim_evidence", "ariadne.navigation.bundle-claim-receipt"));
});

export type BundleNavigationEvidence = z.infer<typeof BundleNavigationEvidenceSchema>;

export function validateBundleNavigationEvidenceBindings(
  evidenceValue: unknown,
  context: {
    source_stage: "S06" | "S08";
    plan_digest: string;
    artifact_set_ref: string;
    bundle_artifact_set_revision: string;
    candidate_ref: { kind: string; id: string; revision: string };
    plan_claim_refs: readonly string[];
    plan_hard_constraints: readonly string[];
    plan_qualitative_keys: readonly string[];
    cells: readonly {
      trial_id: string;
      status: "passed" | "failed" | "inconclusive" | "pending";
      execution_receipt?: {
        receipt_id: string;
        plan_digest: string;
        subject_ref: { kind: string; id: string; revision: string };
        host_identity: { trust_boundary: string };
        evidence_provenance: string;
        loaded_definitions: Array<{ ref: { kind: string; id: string; revision: string }; definition_id: string; digest: string }>;
        exit_status: { code: number; signal?: string };
        failures: string[];
        command_trace_ref: string;
        checker_output_ref: string;
        output_artifact_hashes: Record<string, string>;
      };
      qualitative_receipt?: {
        receipt_id: string;
        plan_digest: string;
        subject_ref: { kind: string; id: string; revision: string };
        trial_artifact_refs: Record<string, string>;
        item_verdicts: Record<string, { verdict: "pass" | "fail" | "inconclusive"; rationale?: string }>;
      };
    }[];
  },
): string[] {
  const parsed = BundleNavigationEvidenceSchema.safeParse(evidenceValue);
  if (!parsed.success) return parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
  const evidence = parsed.data;
  const errors: string[] = [];
  if (!DigestSchema.safeParse(context.bundle_artifact_set_revision).success) {
    errors.push("Accepted S05 bundle artifact-set root is required to bind loaded-definition witnesses");
  }
  if (evidence.source_stage !== context.source_stage || evidence.plan_digest !== context.plan_digest) {
    errors.push("Evidence stage or frozen plan digest does not match the accepted trial result");
  }
  if (evidence.artifact_set_ref !== context.artifact_set_ref ||
    evidence.candidate_ref.kind !== context.candidate_ref.kind || evidence.candidate_ref.id !== context.candidate_ref.id ||
    evidence.candidate_ref.revision !== context.candidate_ref.revision) {
    errors.push("Evidence S05 subject or candidate artifact reference differs from the accepted trial plan");
  }
  const receipts = [
    ...evidence.gate_receipts.map((receipt) => ({ ...receipt, role: "gate" as const })),
    ...evidence.claim_evidence.map((receipt) => ({ ...receipt, role: "claim" as const })),
  ];
  for (const receipt of receipts) {
    const cell = context.cells.find((candidate) => candidate.trial_id === receipt.trial_id);
    const execution = cell?.execution_receipt;
    const qualitative = cell?.qualitative_receipt;
    if (!cell || !execution || !qualitative || execution.receipt_id !== receipt.execution_receipt_id || qualitative.receipt_id !== receipt.qualitative_receipt_id) {
      errors.push(`Receipt '${receipt.receipt_ref}' does not resolve to accepted execution and qualitative receipts`);
      continue;
    }
    if (execution.plan_digest !== context.plan_digest || qualitative.plan_digest !== context.plan_digest ||
      execution.subject_ref.kind !== evidence.candidate_ref.kind || execution.subject_ref.id !== evidence.candidate_ref.id || execution.subject_ref.revision !== evidence.candidate_ref.revision ||
      qualitative.subject_ref.kind !== evidence.candidate_ref.kind || qualitative.subject_ref.id !== evidence.candidate_ref.id || qualitative.subject_ref.revision !== evidence.candidate_ref.revision ||
      execution.host_identity.trust_boundary !== "verified_host" || execution.evidence_provenance !== "live_host_execution") {
      errors.push(`Receipt '${receipt.receipt_ref}' is not bound to verified live execution for this plan and candidate`);
    }
    if (!execution.loaded_definitions.some((loaded) => loaded.ref.kind === "ArtifactSet" &&
      loaded.ref.id === evidence.artifact_set_ref && loaded.ref.revision === context.bundle_artifact_set_revision &&
      loaded.definition_id === evidence.bundle_ref && loaded.digest === evidence.content_hash)) {
      errors.push(`Receipt '${receipt.receipt_ref}' does not prove loading the exact S05 bundle bytes`);
    }
    const qualitativeItem = qualitative.item_verdicts[receipt.item_key];
    const verdict = qualitativeItem?.verdict;
    const nonApplicableGate = receipt.role === "gate" && receipt.status === "not_applicable";
    if (!verdict && !nonApplicableGate) {
      errors.push(`Receipt '${receipt.receipt_ref}' references an absent qualitative item '${receipt.item_key}'`);
      continue;
    }
    const expectedStatus = verdict === "pass" ? "passed" : verdict === "fail" ? "failed" : "pending";
    if (receipt.role === "gate") {
      if (receipt.gate_name !== receipt.item_key) {
        errors.push(`Gate '${receipt.gate_name}' must bind the exact frozen trial item '${receipt.item_key}'`);
      }
      if (receipt.status !== "not_applicable" && receipt.status !== expectedStatus) {
        errors.push(`Gate '${receipt.gate_name}' status differs from its accepted qualitative verdict`);
      }
      if (receipt.status === "not_applicable" &&
        (receipt.gate_name !== TALOS_GATE_NAMES[3] || !receipt.applicability_rationale?.trim())) {
        errors.push(`Gate '${receipt.gate_name}' is not supported as a policy-scoped non-applicable requirement`);
      }
      if ((receipt.status === "passed" || receipt.status === "not_applicable") && cell.status !== "passed") {
        errors.push(`Gate '${receipt.gate_name}' cannot establish eligibility because its accepted execution cell is '${cell.status}'`);
      }
      if ((receipt.status === "passed" || receipt.status === "not_applicable") && (execution.exit_status.code !== 0 || execution.failures.length > 0)) {
        errors.push(`Gate '${receipt.gate_name}' cannot pass because its accepted execution receipt failed`);
      }
    }
    if (receipt.role === "claim" && (receipt.claim_id !== receipt.item_key || verdict !== "pass")) {
      errors.push(`Claim '${receipt.claim_id}' must resolve to its passing qualitative item with the same claim key`);
    }
    if (receipt.role === "gate" && !context.plan_hard_constraints.includes(receipt.item_key) &&
      !context.plan_qualitative_keys.includes(receipt.item_key)) {
      errors.push(`Gate '${receipt.gate_name}' verdict key '${receipt.item_key}' is outside the frozen trial scope`);
    }
    if (receipt.role === "claim" && !context.plan_claim_refs.includes(receipt.claim_id)) {
      errors.push(`Claim '${receipt.claim_id}' is outside the frozen trial claim scope`);
    }
    const resolvableRefs = new Set([
      `execution:${execution.receipt_id}`,
      `qualitative:${qualitative.receipt_id}#${receipt.item_key}`,
      ...(nonApplicableGate ? [`qualitative:${qualitative.receipt_id}`] : []),
      `artifact:${execution.command_trace_ref}`,
      `artifact:${execution.checker_output_ref}`,
      ...Object.values(execution.output_artifact_hashes).map((ref) => `artifact:${ref}`),
      ...Object.values(qualitative.trial_artifact_refs).map((ref) => `artifact:${ref}`),
    ]);
    if (receipt.evidence_refs.some((ref) => !resolvableRefs.has(ref))) {
      errors.push(`Receipt '${receipt.receipt_ref}' contains evidence references outside its accepted trial artifacts`);
    }
  }
  const allEvidenceRefs = new Set(receipts.flatMap((receipt) => receipt.evidence_refs));
  if (evidence.evidence_refs.some((ref) => !allEvidenceRefs.has(ref))) {
    errors.push("Bundle evidence contains an unbound evidence reference");
  }
  return errors;
}
