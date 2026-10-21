import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  freezeTrialPlan,
  deriveTrialRequests,
  validateExecutionReceipt,
  validateQualitativeReceipt,
  aggregateTrialResults,
  createStoreArtifactResolver,
  computeHostConfigDigest,
  type TrialPlanInput,
  type TrialPlan,
  type TrialRequest,
  type ExecutionReceipt,
  type QualitativeReceipt,
  type ArtifactResolver,
  type TrustPolicy,
  type HostConfig,
} from "../../src/evolution-lab/composition/trial-receipts.js";
import { FileAnalysisArtifactStore } from "../../src/evolution-lab/composition/store.js";
import { runComposeCommand } from "../../src/evolution-lab/cli/compose.js";
import { computeCanonicalDigest } from "../../src/evolution-lab/composition/canonical-serialization.js";

describe("S06 Accept Task-Bound Host Execution and Qualitative Receipts (Ticket 11)", () => {
  let tempDir: string;
  let store: FileAnalysisArtifactStore;
  let resolver: ArtifactResolver;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "ariadne-trial-receipts-"));
    store = new FileAnalysisArtifactStore(tempDir);
    resolver = createStoreArtifactResolver(store);
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  function createSamplePlanInput(): TrialPlanInput {
    return {
      track: "source-fidelity",
      claim_refs: ["claim:fidelity:b1", "claim:fidelity:b2"],
      baseline_artifact_set_ref: {
        kind: "ArtifactSet",
        id: "source-a-original",
        revision: "a".repeat(64),
      },
      candidate_artifact_set_ref: {
        kind: "ArtifactSet",
        id: "source-a-reconstructed",
        revision: "b".repeat(64),
      },
      tasks: [
        {
          task_id: "task:tdd-cycle",
          task_digest: "1".repeat(64),
          fixture_digest: "2".repeat(64),
          checker_digest: "3".repeat(64),
          rubric_digest: "4".repeat(64),
        },
        {
          task_id: "task:refactor-clean",
          task_digest: "5".repeat(64),
          fixture_digest: "6".repeat(64),
          checker_digest: "7".repeat(64),
          rubric_digest: "8".repeat(64),
        },
      ],
      applicability: [
        {
          subject_ref: {
            kind: "SourceSkill",
            id: "skill:superpowers:test-driven-development",
            revision: "c".repeat(64),
          },
          applicable: true,
          rationale: "Core TDD skill must preserve original behavior",
        },
        {
          subject_ref: {
            kind: "SourceSkill",
            id: "skill:superpowers:code-reviewer",
            revision: "d".repeat(64),
          },
          applicable: false,
          rationale: "Excluded from TDD track",
        },
      ],
      hard_constraints: ["zero_unhandled_exceptions", "no_network_leaks"],
      host_config_digest: "e".repeat(64),
      seed_schedule: [42],
      iteration_schedule: [1, 2],
      metrics_thresholds: {
        duration_ms: { max: 15000, unit: "ms" },
        tokens_used: { max: 8000, unit: "tokens" },
      },
      confidence_stopping_rule: {
        rule_name: "fixed_sample_coverage",
        min_samples: 2,
        max_samples: 5,
        target_precision: 500,
      },
      allowed_na_rationale: {},
    };
  }

  it("freezes preregistered trial plan with deterministic digests and derives cell requests", () => {
    const input = createSamplePlanInput();
    const plan1 = freezeTrialPlan(input);
    const plan2 = freezeTrialPlan(input);

    expect(plan1.plan_digest).toBe(plan2.plan_digest);
    expect(plan1.plan_id).toMatch(/^plan-[a-f0-9]{16}$/);
    expect(plan1.track).toBe("source-fidelity");

    const hostConfig: HostConfig = {
      host_id: "host-evaluator-01",
      model: "test-model-4",
      provider: "test-provider",
      configuration: { temperature: 0.0, env_fingerprint: "linux-x64-v1" },
    };
    const requests = deriveTrialRequests(plan1, hostConfig);

    // Applicable subjects: 1. Tasks: 2. Iterations: 2. Seeds: 1 -> 1 * 2 * 2 * 1 = 4 requests
    expect(requests).toHaveLength(4);
    for (const req of requests) {
      expect(req.plan_digest).toBe(plan1.plan_digest);
      expect(req.track).toBe("source-fidelity");
      expect(req.subject_ref.id).toBe("skill:superpowers:test-driven-development");
      expect(req.trial_id).toBeDefined();
      expect(req.host_config.config_digest).toBeDefined();
      expect(req.applicable).toBe(true);
    }

    // Trial IDs are deterministic and distinct
    const trialIds = new Set(requests.map((r) => r.trial_id));
    expect(trialIds.size).toBe(4);
  });

  it("validates execution receipt with inspectable traces, loaded definitions and finite metrics", async () => {
    const plan = freezeTrialPlan(createSamplePlanInput());
    const hostConfig: HostConfig = {
      host_id: "host-evaluator-01",
      model: "test-model-4",
      provider: "test-provider",
      configuration: { env_fingerprint: "linux-x64-v1" },
    };
    const [request] = deriveTrialRequests(plan, hostConfig);

    // Put required artifacts in store
    const traceHash = await store.putArtifact("Execution command trace log: success", "ariadne.log");
    const checkerHash = await store.putArtifact("Checker verdict: PASS, assertions: 12/12", "ariadne.log");
    const outputHash = await store.putArtifact("Produced test results JSON", "ariadne.data");

    const validReceipt: ExecutionReceipt = {
      schema_version: "2.0.0",
      receipt_id: "receipt-1234",
      trial_id: request.trial_id,
      plan_digest: plan.plan_digest,
      track: "source-fidelity",
      subject_ref: request.subject_ref,
      host_identity: {
        host_id: "host-evaluator-01",
        trust_boundary: "verified_host",
        version: "1.0.0",
      },
      loaded_definitions: [
        {
          ref: { kind: "BundleDefinition", id: "bundle:core:tdd", revision: "f".repeat(64) },
          definition_id: "bundle:core:tdd",
          digest: "f".repeat(64),
        },
      ],
      environment: {
        runtime: "node-22",
        platform: "linux",
        env_fingerprint: "linux-x64-v1",
      },
      run_handle: "run-handle-001",
      execution_timestamp: "2026-10-21T18:00:00Z",
      duration_ms: 3200,
      command_trace_ref: traceHash,
      output_artifact_hashes: {
        "results.json": outputHash,
      },
      checker_output_ref: checkerHash,
      exit_status: { code: 0 },
      failures: [],
      measured_metrics: {
        duration_ms: { value: 3200, unit: "ms" },
        tokens_used: { value: 2450, unit: "tokens" },
      },
      assertion_identities: ["assert:no-syntax-error", "assert:exit-code-0", "assert:full-test-pass"],
      evidence_provenance: "live_host_execution",
    };

    const outcome = await validateExecutionReceipt(request, validReceipt, resolver, {
      trusted_hosts: ["host-evaluator-01"],
    });

    expect(outcome.valid).toBe(true);
    expect(outcome.errors).toHaveLength(0);
  });

  it("validates separate qualitative receipt bound to actual trial artifacts and rubric", async () => {
    const plan = freezeTrialPlan(createSamplePlanInput());
    const hostConfig: HostConfig = {
      host_id: "host-evaluator-01",
      model: "test-model-4",
      provider: "test-provider",
      configuration: { env_fingerprint: "linux-x64-v1" },
    };
    const [request] = deriveTrialRequests(plan, hostConfig);

    const artifactHash = await store.putArtifact("Model output narrative to judge", "ariadne.data");

    const validQualitative: QualitativeReceipt = {
      schema_version: "2.0.0",
      receipt_id: "qual-1234",
      trial_id: request.trial_id,
      plan_digest: plan.plan_digest,
      track: "source-fidelity",
      subject_ref: request.subject_ref,
      trial_artifact_refs: {
        "output.md": artifactHash,
      },
      rubric_digest: request.rubric_digest,
      rubric_version: "1.0.0",
      judge_identity: {
        judge_id: "external-expert-rubric-judge",
        model: "expert-judge-v1",
      },
      rationale: "Observed red-green-refactor cadence followed accurately without skipped phases.",
      uncertainty: 0.05,
      item_verdicts: {
        "item:red-step": { score: 1.0, verdict: "pass", rationale: "Wrote failing test first" },
        "item:green-step": { score: 1.0, verdict: "pass", rationale: "Implemented minimal code to pass" },
        "item:refactor-step": { score: 1.0, verdict: "pass", rationale: "Refactored cleanly" },
      },
    };

    const outcome = await validateQualitativeReceipt(request, validQualitative, request.rubric_digest, resolver);
    expect(outcome.valid).toBe(true);
    expect(outcome.errors).toHaveLength(0);
  });

  it("rejects falsifying cases: wrong subject, wrong track, stale config, non-finite metrics, missing logs (D14, D15, D17)", async () => {
    const plan = freezeTrialPlan(createSamplePlanInput());
    const hostConfig: HostConfig = {
      host_id: "host-evaluator-01",
      model: "test-model-4",
      provider: "test-provider",
      configuration: { env_fingerprint: "linux-x64-v1" },
    };
    const [request] = deriveTrialRequests(plan, hostConfig);

    const traceHash = await store.putArtifact("Trace", "ariadne.log");
    const checkerHash = await store.putArtifact("Checker", "ariadne.log");

    const baseReceipt: ExecutionReceipt = {
      schema_version: "2.0.0",
      receipt_id: "receipt-falsify",
      trial_id: request.trial_id,
      plan_digest: plan.plan_digest,
      track: "source-fidelity",
      subject_ref: request.subject_ref,
      host_identity: { host_id: "host-evaluator-01", trust_boundary: "verified_host" },
      loaded_definitions: [{ ref: { kind: "BundleDefinition", id: "b1", revision: "0".repeat(64) }, definition_id: "b1", digest: "0".repeat(64) }],
      environment: { runtime: "node-22", platform: "linux", env_fingerprint: "linux-x64-v1" },
      run_handle: "h-1",
      execution_timestamp: "2026-10-21T18:00:00Z",
      duration_ms: 1200,
      command_trace_ref: traceHash,
      output_artifact_hashes: {},
      checker_output_ref: checkerHash,
      exit_status: { code: 0 },
      failures: [],
      measured_metrics: { duration_ms: { value: 1200, unit: "ms" } },
      assertion_identities: ["assert:1"],
      evidence_provenance: "live_host_execution",
    };

    // 1. Wrong subject
    const wrongSubject = { ...baseReceipt, subject_ref: { ...baseReceipt.subject_ref, id: "foreign-skill" } };
    const r1 = await validateExecutionReceipt(request, wrongSubject, resolver);
    expect(r1.valid).toBe(false);
    expect(r1.errors.some((e) => e.includes("WRONG_SUBJECT"))).toBe(true);

    // 2. Wrong track (mixing universal-quality into source-fidelity)
    const wrongTrack: ExecutionReceipt = { ...baseReceipt, track: "universal-quality" };
    const r2 = await validateExecutionReceipt(request, wrongTrack, resolver);
    expect(r2.valid).toBe(false);
    expect(r2.errors.some((e) => e.includes("WRONG_TRACK"))).toBe(true);

    // 3. Stale configuration fingerprint
    const staleConfig: ExecutionReceipt = {
      ...baseReceipt,
      environment: { ...baseReceipt.environment, env_fingerprint: "stale-env-fingerprint" },
    };
    const r3 = await validateExecutionReceipt(request, staleConfig, resolver);
    expect(r3.valid).toBe(false);
    expect(r3.errors.some((e) => e.includes("STALE_CONFIGURATION"))).toBe(true);

    // 4. Non-finite / impossible measurements (NaN, Infinity, negative values)
    const nonFinite: ExecutionReceipt = {
      ...baseReceipt,
      measured_metrics: {
        tokens_used: { value: NaN, unit: "tokens" },
        duration_ms: { value: -500, unit: "ms" },
      },
    };
    const r4 = await validateExecutionReceipt(request, nonFinite, resolver);
    expect(r4.valid).toBe(false);
    expect(r4.errors.some((e) => e.includes("IMPOSSIBLE_MEASUREMENTS"))).toBe(true);

    // 5. Unavailable logs / artifacts
    const missingArtifact: ExecutionReceipt = {
      ...baseReceipt,
      command_trace_ref: "non-existent-artifact-digest",
    };
    const r5 = await validateExecutionReceipt(request, missingArtifact, resolver);
    expect(r5.valid).toBe(false);
    expect(r5.errors.some((e) => e.includes("UNAVAILABLE_ARTIFACTS"))).toBe(true);

    // 6. Untrusted self-report rejected by trust policy
    const untrustedSelfReport: ExecutionReceipt = {
      ...baseReceipt,
      host_identity: { host_id: "unverified-agent", trust_boundary: "untrusted_self_report" },
    };
    const r6 = await validateExecutionReceipt(request, untrustedSelfReport, resolver, {
      allow_untrusted_self_report: false,
    });
    expect(r6.valid).toBe(false);
    expect(r6.errors.some((e) => e.includes("UNVERIFIED_HOST"))).toBe(true);

    // 7. Fabricated replacement receipt (empty receipt when runner is absent)
    const fabricatedReceipt: ExecutionReceipt = {
      ...baseReceipt,
      duration_ms: 0,
      measured_metrics: {},
      assertion_identities: [],
      loaded_definitions: [],
    };
    const r7 = await validateExecutionReceipt(request, fabricatedReceipt, resolver);
    expect(r7.valid).toBe(false);
    expect(r7.errors.some((e) => e.includes("FABRICATED_RECEIPT") || e.includes("MISMATCHED_LOAD_TRACE"))).toBe(true);
  });

  it("aggregates planned applicable cells retaining failures, strata and evaluating stopping rules", async () => {
    const plan = freezeTrialPlan(createSamplePlanInput());
    const hostConfig: HostConfig = {
      host_id: "host-evaluator-01",
      model: "test-model-4",
      provider: "test-provider",
      configuration: { env_fingerprint: "linux-x64-v1" },
    };
    const requests = deriveTrialRequests(plan, hostConfig);

    const traceHash = await store.putArtifact("Trace content", "ariadne.log");
    const checkerHash = await store.putArtifact("Checker content", "ariadne.log");

    // Case A: Partial submissions -> remaining cells stay in pending_cells and missing_work
    const partialExecutions: ExecutionReceipt[] = [
      {
        schema_version: "2.0.0",
        receipt_id: "rec-cell-1",
        trial_id: requests[0].trial_id,
        plan_digest: plan.plan_digest,
        track: "source-fidelity",
        subject_ref: requests[0].subject_ref,
        host_identity: { host_id: "host-evaluator-01", trust_boundary: "verified_host" },
        loaded_definitions: [{ ref: { kind: "BundleDefinition", id: "b1", revision: "0".repeat(64) }, definition_id: "b1", digest: "0".repeat(64) }],
        environment: { runtime: "node-22", platform: "linux", env_fingerprint: "linux-x64-v1" },
        run_handle: "h-1",
        execution_timestamp: "2026-10-21T18:00:00Z",
        duration_ms: 2500,
        command_trace_ref: traceHash,
        output_artifact_hashes: {},
        checker_output_ref: checkerHash,
        exit_status: { code: 0 },
        failures: [],
        measured_metrics: {
          duration_ms: { value: 2500, unit: "ms" },
          tokens_used: { value: 3100, unit: "tokens" },
        },
        assertion_identities: ["assert:ok"],
        evidence_provenance: "live_host_execution",
      },
    ];

    const partialComparison = aggregateTrialResults(plan, partialExecutions);
    expect(partialComparison.executed_cells).toBe(1);
    expect(partialComparison.total_planned_cells).toBe(4);
    expect(partialComparison.pending_cells).toHaveLength(3);
    expect(partialComparison.missing_work).toHaveLength(3);
    expect(partialComparison.overall_status).toBe("pending");
    expect(partialComparison.strata_by_task["task:tdd-cycle"]).toBeDefined();
    expect(partialComparison.strata_by_subject["skill:superpowers:test-driven-development"]).toBeDefined();

    // Case B: Full submissions with one failure -> retained explicitly, overall status failed
    const allExecutions: ExecutionReceipt[] = requests.map((req, idx) => ({
      schema_version: "2.0.0",
      receipt_id: `rec-cell-${idx}`,
      trial_id: req.trial_id,
      plan_digest: plan.plan_digest,
      track: "source-fidelity",
      subject_ref: req.subject_ref,
      host_identity: { host_id: "host-evaluator-01", trust_boundary: "verified_host" },
      loaded_definitions: [{ ref: { kind: "BundleDefinition", id: "b1", revision: "0".repeat(64) }, definition_id: "b1", digest: "0".repeat(64) }],
      environment: { runtime: "node-22", platform: "linux", env_fingerprint: "linux-x64-v1" },
      run_handle: `h-${idx}`,
      execution_timestamp: "2026-10-21T18:00:00Z",
      duration_ms: 2000 + idx * 500,
      command_trace_ref: traceHash,
      output_artifact_hashes: {},
      checker_output_ref: checkerHash,
      exit_status: idx === 3 ? { code: 1 } : { code: 0 },
      failures: idx === 3 ? ["Assertion failure in refactor phase"] : [],
      measured_metrics: {
        duration_ms: { value: 2000 + idx * 500, unit: "ms" },
        tokens_used: { value: 3000 + idx * 200, unit: "tokens" },
      },
      assertion_identities: ["assert:ok"],
      evidence_provenance: "live_host_execution",
    }));

    const failureComparison = aggregateTrialResults(plan, allExecutions);
    expect(failureComparison.executed_cells).toBe(4);
    expect(failureComparison.passed_cells).toBe(3);
    expect(failureComparison.failed_cells).toBe(1);
    expect(failureComparison.pending_cells).toHaveLength(0);
    expect(failureComparison.overall_status).toBe("failed");
    expect(failureComparison.cell_results.find((c) => c.status === "failed")).toBeDefined();

    // Case C: Insufficient precision stopping rule -> inconclusive without padding metrics
    const strictPlanInput = {
      ...createSamplePlanInput(),
      confidence_stopping_rule: {
        rule_name: "high_precision_rule",
        min_samples: 10, // requires 10 samples
        max_samples: 20,
      },
    };
    const strictPlan = freezeTrialPlan(strictPlanInput);
    const strictRequests = deriveTrialRequests(strictPlan, hostConfig);
    // Submit 4 passing executions matching strictPlan (less than min_samples of 10)
    const passingExecutions: ExecutionReceipt[] = strictRequests.map((req, idx) => ({
      schema_version: "2.0.0",
      receipt_id: `rec-strict-${idx}`,
      trial_id: req.trial_id,
      plan_digest: strictPlan.plan_digest,
      track: "source-fidelity",
      subject_ref: req.subject_ref,
      host_identity: { host_id: "host-evaluator-01", trust_boundary: "verified_host" },
      loaded_definitions: [{ ref: { kind: "BundleDefinition", id: "b1", revision: "0".repeat(64) }, definition_id: "b1", digest: "0".repeat(64) }],
      environment: { runtime: "node-22", platform: "linux", env_fingerprint: "linux-x64-v1" },
      run_handle: `h-strict-${idx}`,
      execution_timestamp: "2026-10-21T18:00:00Z",
      duration_ms: 2000,
      command_trace_ref: traceHash,
      output_artifact_hashes: {},
      checker_output_ref: checkerHash,
      exit_status: { code: 0 },
      failures: [],
      measured_metrics: {
        duration_ms: { value: 2000, unit: "ms" },
        tokens_used: { value: 3000, unit: "tokens" },
      },
      assertion_identities: ["assert:ok"],
      evidence_provenance: "live_host_execution",
    }));

    const inconclusiveComparison = aggregateTrialResults(strictPlan, passingExecutions);
    expect(inconclusiveComparison.executed_cells).toBe(4);
    expect(inconclusiveComparison.pending_cells).toHaveLength(0);
    expect(inconclusiveComparison.stopping_rule_satisfied).toBe(false);
    expect(inconclusiveComparison.overall_status).toBe("inconclusive");
  });

  it("enforces strict track separation and distinguishes live host execution from surrogate replay", async () => {
    const fidelityPlan = freezeTrialPlan(createSamplePlanInput());
    const universalPlan = freezeTrialPlan({
      ...createSamplePlanInput(),
      track: "universal-quality",
    });

    const hostConfig: HostConfig = {
      host_id: "host-evaluator-01",
      model: "test-model-4",
      provider: "test-provider",
      configuration: { env_fingerprint: "linux-x64-v1" },
    };
    const [fidelityReq] = deriveTrialRequests(fidelityPlan, hostConfig);
    const [universalReq] = deriveTrialRequests(universalPlan, hostConfig);

    const traceHash = await store.putArtifact("Trace", "ariadne.log");
    const checkerHash = await store.putArtifact("Checker", "ariadne.log");

    const liveReceipt: ExecutionReceipt = {
      schema_version: "2.0.0",
      receipt_id: "live-rec-1",
      trial_id: fidelityReq.trial_id,
      plan_digest: fidelityPlan.plan_digest,
      track: "source-fidelity",
      subject_ref: fidelityReq.subject_ref,
      host_identity: { host_id: "host-evaluator-01", trust_boundary: "verified_host" },
      loaded_definitions: [{ ref: { kind: "BundleDefinition", id: "b1", revision: "0".repeat(64) }, definition_id: "b1", digest: "0".repeat(64) }],
      environment: { runtime: "node-22", platform: "linux", env_fingerprint: "linux-x64-v1" },
      run_handle: "live-handle",
      execution_timestamp: "2026-10-21T18:00:00Z",
      duration_ms: 1800,
      command_trace_ref: traceHash,
      output_artifact_hashes: {},
      checker_output_ref: checkerHash,
      exit_status: { code: 0 },
      failures: [],
      measured_metrics: { duration_ms: { value: 1800, unit: "ms" } },
      assertion_identities: ["assert:1"],
      evidence_provenance: "live_host_execution",
    };

    const replayReceipt: ExecutionReceipt = {
      ...liveReceipt,
      receipt_id: "replay-rec-1",
      evidence_provenance: "recorded_surrogate_replay",
    };

    // Track mixing attempt: try to aggregate a universal-quality receipt into a source-fidelity plan
    const mixedReceipt: ExecutionReceipt = {
      ...liveReceipt,
      track: "universal-quality",
    };

    expect(() => aggregateTrialResults(fidelityPlan, [mixedReceipt])).toThrow(/TRACK_MISMATCH/);

    // Provenance labeling: verify live vs replay counts are recorded explicitly
    const compWithLive = aggregateTrialResults(fidelityPlan, [liveReceipt]);
    expect(compWithLive.provenance_breakdown.live_host_execution_count).toBe(1);
    expect(compWithLive.provenance_breakdown.recorded_surrogate_replay_count).toBe(0);

    const compWithReplay = aggregateTrialResults(fidelityPlan, [replayReceipt]);
    expect(compWithReplay.provenance_breakdown.live_host_execution_count).toBe(0);
    expect(compWithReplay.provenance_breakdown.recorded_surrogate_replay_count).toBe(1);
  });

  it("exposes public deterministic commands through evolution-lab compose CLI", async () => {
    const input = createSamplePlanInput();
    const planPath = join(tempDir, "sample-plan.json");
    await writeFile(planPath, JSON.stringify(input, null, 2));

    // 1. compose trial-plan
    const resPlan = await runComposeCommand(["trial-plan", "--plan", planPath, "--json"], {
      cwd: tempDir,
    });
    expect(resPlan.exitCode).toBe(0);
    const planJson = JSON.parse(resPlan.stdout);
    expect(planJson.status).toBe("success");
    expect(planJson.data.plan_digest).toBeDefined();

    const frozenPlan: TrialPlan = planJson.data;

    // 2. Derive requests and create execution receipts
    const hostConfig: HostConfig = {
      host_id: "host-evaluator-01",
      model: "test-model-4",
      provider: "test-provider",
      configuration: { env_fingerprint: "linux-x64-v1" },
    };
    const requests = deriveTrialRequests(frozenPlan, hostConfig);

    const traceHash = await store.putArtifact("Trace", "ariadne.log");
    const checkerHash = await store.putArtifact("Checker", "ariadne.log");

    const executions: ExecutionReceipt[] = requests.map((req, idx) => ({
      schema_version: "2.0.0",
      receipt_id: `rec-cli-${idx}`,
      trial_id: req.trial_id,
      plan_digest: frozenPlan.plan_digest,
      track: "source-fidelity",
      subject_ref: req.subject_ref,
      host_identity: { host_id: "host-evaluator-01", trust_boundary: "verified_host" },
      loaded_definitions: [{ ref: { kind: "BundleDefinition", id: "b1", revision: "0".repeat(64) }, definition_id: "b1", digest: "0".repeat(64) }],
      environment: { runtime: "node-22", platform: "linux", env_fingerprint: "linux-x64-v1" },
      run_handle: `h-cli-${idx}`,
      execution_timestamp: "2026-10-21T18:00:00Z",
      duration_ms: 1500,
      command_trace_ref: traceHash,
      output_artifact_hashes: {},
      checker_output_ref: checkerHash,
      exit_status: { code: 0 },
      failures: [],
      measured_metrics: {
        duration_ms: { value: 1500, unit: "ms" },
        tokens_used: { value: 2000, unit: "tokens" },
      },
      assertion_identities: ["assert:cli"],
      evidence_provenance: "live_host_execution",
    }));

    const execsPath = join(tempDir, "executions.json");
    await writeFile(execsPath, JSON.stringify(executions, null, 2));

    // 3. compose eval-summary
    const resSummary = await runComposeCommand(
      ["eval-summary", "--plan", planPath, "--executions", execsPath, "--json"],
      { cwd: tempDir },
    );
    expect(resSummary.exitCode).toBe(0);
    const summaryJson = JSON.parse(resSummary.stdout);
    expect(summaryJson.status).toBe("success");
    expect(summaryJson.data.executed_cells).toBe(4);
    expect(summaryJson.data.overall_status).toBe("passed");
    expect(summaryJson.data.metrics.duration_ms).toBeDefined();
    expect(summaryJson.data.provenance_breakdown.live_host_execution_count).toBe(4);
  });
});
