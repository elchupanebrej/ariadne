import { z } from "zod";

export const TALOS_VERSION = "1.0.0" as const;

export const TalosViolationSchema = z.object({
  entity: z.string().min(1),
  code: z.string().min(1),
  message: z.string().min(1),
  severity: z.enum(["warning", "fatal"]).default("fatal"),
});
export type TalosViolation = z.infer<typeof TalosViolationSchema>;

export const TalosSkillReportSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  status: z.enum(["PASS", "FAIL"]),
  line_count: z.number().int().min(0),
  byte_size: z.number().int().min(0),
  has_skill_file: z.boolean(),
  has_verification_suite: z.boolean(),
  has_verify_script: z.boolean(),
  structural_fidelity_score: z.number().min(0).max(1),
  violations: z.array(TalosViolationSchema),
});
export type TalosSkillReport = z.infer<typeof TalosSkillReportSchema>;

export const TalosWorkflowReportSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  status: z.enum(["PASS", "FAIL"]),
  transition_count: z.number().int().min(0),
  context_pointers_valid: z.boolean(),
  violations: z.array(TalosViolationSchema),
});
export type TalosWorkflowReport = z.infer<typeof TalosWorkflowReportSchema>;

export const TalosVerificationReportSchema = z.object({
  verdict: z.enum(["PASS", "FAIL", "UNAVAILABLE"]),
  timestamp: z.string(),
  engine: z.string(),
  skills_evaluated: z.number().int().min(0),
  skills_passed: z.number().int().min(0),
  workflows_evaluated: z.number().int().min(0),
  workflows_passed: z.number().int().min(0),
  structural_fidelity_score: z.number().min(0).max(1),
  architectural_invariants_status: z.enum(["PASS", "FAIL", "UNAVAILABLE", "UNVERIFIED"]),
  skills: z.array(TalosSkillReportSchema),
  workflows: z.array(TalosWorkflowReportSchema),
  violations: z.array(TalosViolationSchema),
});
export type TalosVerificationReport = z.infer<typeof TalosVerificationReportSchema>;
