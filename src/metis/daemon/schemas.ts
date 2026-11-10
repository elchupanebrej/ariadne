import { z } from "zod";
import { CanonicalIRDocumentSchema } from "../metamodel/schema.js";
import { DriftCategorySchema, EntityLineageEventSchema } from "../comparison/schemas.js";

export const DAEMON_RUN_MODES = ["daemon", "ci_once", "manual_poll"] as const;
export const DaemonRunModeSchema = z.enum(DAEMON_RUN_MODES);
export type DaemonRunMode = z.infer<typeof DaemonRunModeSchema>;

export const DRIFT_ALERT_SEVERITIES = ["INFO", "WARNING", "ALERT", "CRITICAL"] as const;
export const DriftAlertSeveritySchema = z.enum(DRIFT_ALERT_SEVERITIES);
export type DriftAlertSeverity = z.infer<typeof DriftAlertSeveritySchema>;

export const GitCommitShaSchema = z.string().regex(/^[a-f0-9]{40}$/);

export const DaemonPollingTargetSchema = z.object({
  target_id: z.string().regex(/^target:[a-z0-9_-]+$/),
  framework_slug: z.string().regex(/^[a-z0-9_-]+$/),
  repo_url: z.string().min(1),
  target_branch: z.string().min(1).default("main"),
  poll_interval_seconds: z.number().int().positive().default(3600),
  enabled: z.boolean().default(true),
  downstream_hybrids: z.array(z.string()).default([]),
});
export type DaemonPollingTarget = z.infer<typeof DaemonPollingTargetSchema>;

export const WebhookConfigSchema = z.object({
  webhook_id: z.string().regex(/^webhook:[a-z0-9_-]+$/),
  url: z.string().url(),
  secret_token: z.string().min(8),
  timeout_ms: z.number().int().positive().default(5000),
  max_retries: z.number().int().nonnegative().default(3),
  severity_filter: z.array(DriftAlertSeveritySchema).default(["ALERT", "CRITICAL"]),
  enabled: z.boolean().default(true),
});
export type WebhookConfig = z.infer<typeof WebhookConfigSchema>;

export const DaemonConfigSchema = z.object({
  version: z.string().regex(/^\d+\.\d+\.\d+$/).default("1.0.0"),
  run_mode: DaemonRunModeSchema.default("daemon"),
  base_storage_dir: z.string().default(".ariadne/metis"),
  lockfile_path: z.string().default(".ariadne/metis/daemon/daemon.lock"),
  audit_log_path: z.string().default(".ariadne/metis/daemon/audit-ledger.jsonl"),
  snapshot_index_path: z.string().default(".ariadne/metis/daemon/snapshot-index.json"),
  global_poll_interval_seconds: z.number().int().positive().default(3600),
  targets: z.array(DaemonPollingTargetSchema).min(1),
  webhooks: z.array(WebhookConfigSchema).default([]),
  heartbeat_ttl_seconds: z.number().int().positive().default(120),
});
export type DaemonConfig = z.infer<typeof DaemonConfigSchema>;

export const DaemonLockfileSchema = z.object({
  lock_id: z.string().regex(/^lock:daemon:[0-9]+(?::[a-f0-9-]+)?$/),
  pid: z.number().int().positive(),
  hostname: z.string().min(1),
  started_at: z.string().datetime({ offset: true }),
  last_heartbeat: z.string().datetime({ offset: true }),
  run_mode: DaemonRunModeSchema,
  heartbeat_ttl_seconds: z.number().int().positive().default(120),
});
export type DaemonLockfile = z.infer<typeof DaemonLockfileSchema>;

export const IncrementalFileDiffSchema = z.object({
  added_files: z.array(z.string()),
  modified_files: z.array(z.string()),
  deleted_files: z.array(z.string()),
  unchanged_files: z.array(z.string()),
});
export type IncrementalFileDiff = z.infer<typeof IncrementalFileDiffSchema>;

export const ModalityTransitionSchema = z.object({
  component_id: z.string(),
  provision_text: z.string(),
  old_modality: z.string().optional(),
  new_modality: z.string().optional(),
  transition: z.enum(["strengthened", "weakened", "added", "removed", "altered"]),
  dimension: z.string(),
});
export type ModalityTransition = z.infer<typeof ModalityTransitionSchema>;

export const DownstreamHybridEvaluationSchema = z.object({
  hybrid_slug: z.string(),
  hybrid_name: z.string(),
  measurement_status: z.enum(["measured", "unavailable"]),
  baseline_safety_score: z.number().min(0).max(1).nullable(),
  updated_safety_score: z.number().min(0).max(1).nullable(),
  safety_delta: z.number().nullable(),
  baseline_success_score: z.number().min(0).max(1).nullable(),
  updated_success_score: z.number().min(0).max(1).nullable(),
  success_delta: z.number().nullable(),
  fatal_violations: z.array(z.string()),
  is_broken: z.boolean().nullable(),
  unavailable_reason: z.string().optional(),
});
export type DownstreamHybridEvaluation = z.infer<typeof DownstreamHybridEvaluationSchema>;

export const DownstreamImpactMeasurementSchema = z.object({
  baseline_safety_score: z.number().min(0).max(1),
  updated_safety_score: z.number().min(0).max(1),
  baseline_success_score: z.number().min(0).max(1),
  updated_success_score: z.number().min(0).max(1),
  fatal_violations: z.array(z.string()),
});
export type DownstreamImpactMeasurement = z.infer<typeof DownstreamImpactMeasurementSchema>;

export const DriftEvaluationResultSchema = z.object({
  evaluation_id: z.string(),
  framework_slug: z.string(),
  old_commit_sha: GitCommitShaSchema,
  new_commit_sha: GitCommitShaSchema,
  drift_detected: z.boolean(),
  drift_categories: z.array(DriftCategorySchema),
  lineage_events: z.array(EntityLineageEventSchema),
  modality_transitions: z.array(ModalityTransitionSchema),
  severity: DriftAlertSeveritySchema,
  downstream_impacts: z.array(DownstreamHybridEvaluationSchema),
  is_breaking: z.boolean(),
  evaluated_at: z.string().datetime({ offset: true }),
});
export type DriftEvaluationResult = z.infer<typeof DriftEvaluationResultSchema>;

export const AuditLedgerEntrySchema = z.object({
  entry_id: z.string().regex(/^audit:[a-z0-9_-]+:[0-9]+$/),
  timestamp: z.string().datetime({ offset: true }),
  run_mode: DaemonRunModeSchema,
  cycle_index: z.number().int().nonnegative(),
  framework_slug: z.string(),
  old_commit_sha: GitCommitShaSchema.nullable(),
  new_commit_sha: GitCommitShaSchema,
  analysis_status: z.enum(["not_needed", "pending"]).optional(),
  drift_detected: z.boolean(),
  drift_categories: z.array(DriftCategorySchema),
  severity: DriftAlertSeveritySchema,
  downstream_broken: z.boolean(),
  duration_ms: z.number().nonnegative(),
  error: z.string().nullable(),
});
export type AuditLedgerEntry = z.infer<typeof AuditLedgerEntrySchema>;

export const DaemonAuditReportSchema = z.object({
  report_id: z.string().regex(/^report:daemon:[0-9]+$/),
  generated_at: z.string().datetime({ offset: true }),
  run_mode: DaemonRunModeSchema,
  total_cycles: z.number().int().nonnegative(),
  successful_cycles: z.number().int().nonnegative(),
  failed_cycles: z.number().int().nonnegative(),
  drifts_detected: z.number().int().nonnegative(),
  breaking_alerts_dispatched: z.number().int().nonnegative(),
  downstream_regressions: z.number().int().nonnegative(),
  entries: z.array(AuditLedgerEntrySchema),
});
export type DaemonAuditReport = z.infer<typeof DaemonAuditReportSchema>;

export const DriftAlertPayloadSchema = z.object({
  alert_id: z.string().regex(/^alert:drift:[a-z0-9_-]+:[0-9]+$/),
  timestamp: z.string().datetime({ offset: true }),
  framework_slug: z.string(),
  old_commit_sha: GitCommitShaSchema,
  new_commit_sha: GitCommitShaSchema,
  severity: DriftAlertSeveritySchema,
  drift_categories: z.array(DriftCategorySchema),
  breaking_reasons: z.array(z.string()),
  affected_hybrids: z.array(z.string()),
  markdown_summary: z.string(),
});
export type DriftAlertPayload = z.infer<typeof DriftAlertPayloadSchema>;

export const WebhookDispatchResultSchema = z.object({
  webhook_id: z.string(),
  target_url: z.string().url(),
  status_code: z.number().int().nonnegative(),
  success: z.boolean(),
  attempt_count: z.number().int().positive(),
  dispatched_at: z.string().datetime({ offset: true }),
  signature_header: z.string().regex(/^sha256=[a-f0-9]{64}$/),
});
export type WebhookDispatchResult = z.infer<typeof WebhookDispatchResultSchema>;

export const IncrementalDecompositionResultSchema = z.object({
  framework_slug: z.string(),
  old_commit_sha: GitCommitShaSchema,
  new_commit_sha: GitCommitShaSchema,
  file_diff: IncrementalFileDiffSchema,
  reused_components_count: z.number().int().nonnegative(),
  reparsed_components_count: z.number().int().nonnegative(),
  total_components_count: z.number().int().nonnegative(),
  cached_component_ratio: z.number().min(0).max(1),
  canonical_ir: CanonicalIRDocumentSchema,
  parse_duration_ms: z.number().nonnegative(),
});
export type IncrementalDecompositionResult = z.infer<typeof IncrementalDecompositionResultSchema>;
