/**
 * Shared labels for legacy evidence/judgment commands. These commands prepare
 * proposals and diagnostics only; they never accept a stage or complete a
 * synthesis run.
 */
export const LEGACY_PROPOSAL_LABELS = {
  artifact_role: "legacy_evidence_proposal",
  accepted: false,
  run_complete: false,
  synthesis_completion: false,
  pending_obligations: [
    "External semantic and host work must be accepted through ariadne metis compose prepare and compose submit.",
  ],
} as const;
