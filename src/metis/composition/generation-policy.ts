import { z } from "zod";

/** The host chooses trusted identities; mandatory evidence quality cannot be relaxed. */
export const GenerationApprovalPolicySchema = z.object({
  schema_version: z.literal("1.0.0"),
  policy_version: z.literal("mandatory-live-evidence-1"),
  trusted_hosts: z.array(z.string().min(1)).min(1).refine((hosts) => new Set(hosts).size === hosts.length, "Trusted hosts must be unique"),
  required_evidence_provenance: z.tuple([z.literal("live_host_execution")]),
  allow_surrogate_replay: z.literal(false),
  allow_untrusted_self_report: z.literal(false),
}).strict();
export type GenerationApprovalPolicy = z.infer<typeof GenerationApprovalPolicySchema>;
