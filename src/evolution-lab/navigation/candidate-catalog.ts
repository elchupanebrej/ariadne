import { z } from "zod";
import {
  MicroSkillFrontmatterSchema,
  type MicroSkillFrontmatter,
} from "../substrate/manifest-schema.js";
import {
  TALOS_GATE_NAMES,
  TalosVerificationAttestationSchema,
  type TalosVerificationAttestation,
} from "../talos/barrier.js";

export const EVIDENTIARY_LADDER_METHODS = {
  1: "Static Plausibility",
  2: "Compilation & Static Analysis",
  3: "Example-Based Unit Tests",
  4: "Property-Based Tests",
  5: "Mutation Testing",
  6: "Integration & Contract Tests",
  7: "Load & Benchmark Testing",
  8: "Fault Injection & Chaos",
  9: "Canary & Dark Launching",
  10: "Production Observability",
} as const;

export const EvidentiaryRungSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
  z.literal(7),
  z.literal(8),
  z.literal(9),
  z.literal(10),
]);
export type EvidentiaryRung = z.infer<typeof EvidentiaryRungSchema>;

export const SkillVerificationEvidenceSchema = z.object({
  claim_id: z.string().min(1),
  rung: EvidentiaryRungSchema,
  evidence_refs: z.array(z.string().min(1)).min(1),
});
export type SkillVerificationEvidence = z.infer<typeof SkillVerificationEvidenceSchema>;

/**
 * Data declared alongside a promoted substrate manifest. Task capabilities and
 * optional runtime preferences are explicit metadata; neither is inferred from
 * canonical basis dimensions or provenance labels.
 */
export const SkillCatalogCandidateInputSchema = z.object({
  manifest: MicroSkillFrontmatterSchema,
  gate_attestation: TalosVerificationAttestationSchema,
  task_capabilities: z.array(z.string().min(1)).default([]),
  preferred_host_capabilities: z.array(z.string().min(1)).default([]),
  verification_evidence: z.array(SkillVerificationEvidenceSchema).default([]),
}).superRefine((candidate, ctx) => {
  const taskCapabilities = candidate.task_capabilities;
  if (new Set(taskCapabilities).size !== taskCapabilities.length) {
    ctx.addIssue({ code: "custom", path: ["task_capabilities"], message: "Task capability ids must be unique" });
  }
  const claimIds = candidate.verification_evidence.map(({ claim_id }) => claim_id);
  if (new Set(claimIds).size !== claimIds.length) {
    ctx.addIssue({ code: "custom", path: ["verification_evidence"], message: "Evidence claim ids must be unique" });
  }
});
export type SkillCatalogCandidateInput = z.input<typeof SkillCatalogCandidateInputSchema>;

export const SkillCatalogGateStateSchema = z.object({
  status: z.literal("passed"),
  attestation_id: z.string().min(1),
  evaluated_at: z.string().min(1),
  gates: z.record(z.string(), z.literal(true)),
  tested_skills: z.array(z.string().min(1)),
}).superRefine((state, ctx) => {
  if (
    Object.keys(state.gates).length !== TALOS_GATE_NAMES.length ||
    TALOS_GATE_NAMES.some((name) => state.gates[name] !== true)
  ) {
    ctx.addIssue({ code: "custom", path: ["gates"], message: "Catalog gate state must include every passing Talos gate" });
  }
  if (state.tested_skills.length === 0) {
    ctx.addIssue({ code: "custom", path: ["tested_skills"], message: "Catalog refuses to trust an unbound blanket attestation with no tested skills" });
  }
});

export const ApprovedSkillCatalogEntrySchema = z.object({
  skill_id: z.string().min(1),
  manifest: MicroSkillFrontmatterSchema,
  gate_state: SkillCatalogGateStateSchema,
  task_capabilities: z.array(z.string().min(1)),
  preferred_host_capabilities: z.array(z.string().min(1)),
  verification_evidence: z.array(SkillVerificationEvidenceSchema),
}).superRefine((entry, ctx) => {
  if (entry.skill_id !== entry.manifest.name) {
    ctx.addIssue({ code: "custom", path: ["skill_id"], message: "Skill id must match manifest name" });
  }
  if (!entry.gate_state.tested_skills.includes(entry.skill_id)) {
    ctx.addIssue({ code: "custom", path: ["gate_state", "tested_skills"], message: "Skill must be named in its gate attestation" });
  }
});
export type ApprovedSkillCatalogEntry = z.infer<typeof ApprovedSkillCatalogEntrySchema>;

export const SkillCatalogRejectionReasonSchema = z.enum([
  "gate-failed",
  "gate-attestation-incomplete",
  "skill-not-attested",
]);
export type SkillCatalogRejectionReason = z.infer<typeof SkillCatalogRejectionReasonSchema>;

export const RejectedSkillCatalogEntrySchema = z.object({
  skill_id: z.string().min(1),
  reason: SkillCatalogRejectionReasonSchema,
});

export const SkillCatalogSchema = z.object({
  schema_version: z.literal("1.0.0"),
  skills: z.array(ApprovedSkillCatalogEntrySchema),
  rejected: z.array(RejectedSkillCatalogEntrySchema),
}).superRefine((catalog, ctx) => {
  const skillIds = catalog.skills.map(({ skill_id }) => skill_id);
  if (new Set(skillIds).size !== skillIds.length) {
    ctx.addIssue({ code: "custom", path: ["skills"], message: "Catalog skill ids must be unique" });
  }
});
export type SkillCatalog = z.infer<typeof SkillCatalogSchema>;

function rejectionReason(
  skillId: string,
  attestation: TalosVerificationAttestation,
): SkillCatalogRejectionReason | undefined {
  if (
    !attestation.all_gates_passed ||
    attestation.gates.some((gate) => !gate.passed || (gate as any).status !== "passed")
  ) {
    return "gate-failed";
  }

  const passedGates = new Set(
    attestation.gates
      .filter((gate) => gate.passed && (!("status" in gate) || (gate as any).status === "passed"))
      .map((gate) => gate.gate_name),
  );
  if (
    attestation.gates.length !== TALOS_GATE_NAMES.length ||
    TALOS_GATE_NAMES.some((name) => !passedGates.has(name))
  ) {
    return "gate-attestation-incomplete";
  }

  if (!attestation.tested_skills.includes(skillId)) {
    return "skill-not-attested";
  }

  return undefined;
}

/** Builds the gate-approved catalog and keeps excluded gate records auditable. */
export function buildSkillCatalog(
  candidates: readonly SkillCatalogCandidateInput[],
): SkillCatalog {
  const skills: ApprovedSkillCatalogEntry[] = [];
  const rejected: Array<{ skill_id: string; reason: SkillCatalogRejectionReason }> = [];
  const seen = new Set<string>();

  for (const rawCandidate of candidates) {
    const candidate = SkillCatalogCandidateInputSchema.parse(rawCandidate);
    const skillId = candidate.manifest.name;
    if (seen.has(skillId)) {
      throw new Error(`Duplicate skill id '${skillId}' in candidate catalog input`);
    }
    seen.add(skillId);

    const reason = rejectionReason(skillId, candidate.gate_attestation);
    if (reason) {
      rejected.push({ skill_id: skillId, reason });
      continue;
    }

    const gateState = Object.fromEntries(
      candidate.gate_attestation.gates.map((gate) => [gate.gate_name, true] as const),
    );
    skills.push({
      skill_id: skillId,
      manifest: candidate.manifest,
      gate_state: {
        status: "passed",
        attestation_id: candidate.gate_attestation.attestation_id,
        evaluated_at: candidate.gate_attestation.evaluated_at,
        gates: gateState,
        tested_skills: candidate.gate_attestation.tested_skills,
      },
      task_capabilities: candidate.task_capabilities,
      preferred_host_capabilities: candidate.preferred_host_capabilities,
      verification_evidence: candidate.verification_evidence,
    });
  }

  skills.sort((left, right) => left.skill_id.localeCompare(right.skill_id));
  rejected.sort((left, right) => left.skill_id.localeCompare(right.skill_id));
  return SkillCatalogSchema.parse({ schema_version: "1.0.0", skills, rejected });
}

