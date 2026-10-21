import { readFile } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { FileAnalysisArtifactStore } from "../composition/store.js";
import {
  compilePortableSourceRealizations,
  compileSharedBundles,
  continueComposition,
  describeCompletion,
  getCompositionStatus,
  rebaseComposition,
  prepareStage,
  showWorkRequest,
  startComposition,
  submitStage,
  freezeTrialPlan,
  deriveTrialRequests,
  submitTrialReceipts,
  aggregateTrialResults,
  buildFidelityVerificationReport,
  compileWorkflowProposal,
  validateWorkflowProposal,
  compileWorkflowCandidateArtifact,
  sealGeneration,
} from "../composition/coordinator.js";
import { GenerationSealError } from "../composition/generation.js";
import type {
  ComposeRequest,
  StageId,
  WorkSubmission,
  TrialPlan,
  TrialPlanInput,
  ExecutionReceipt,
  QualitativeReceipt,
  SourceRealizationArtifactSet,
  SkillSemanticFidelityVerdict,
  WorkflowProposalInput,
} from "../composition/types.js";
import type { BehavioralFidelityReport } from "../reconstruction/behavioral-oracle.js";
import { DEFAULT_HARNESS_LAB_DIR } from "../ingestion/storage.js";
import { migrateLegacyState } from "../composition/legacy-migration.js";

export interface ComposeCommandOptions {
  cwd?: string;
  storageRoot?: string;
}

export interface ComposeCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export async function runComposeCommand(
  argv: readonly string[],
  options: ComposeCommandOptions = {},
): Promise<ComposeCommandResult> {
  const startedAt = Date.now();
  const cwd = options.cwd ?? process.cwd();
  const storageRoot = options.storageRoot ?? resolve(cwd, DEFAULT_HARNESS_LAB_DIR);

  const isJson = argv.includes("--json");
  const filteredArgs = argv.filter((a) => a !== "--json");

  const subcommand = filteredArgs[0];

  function emitJson(status: "success" | "error", data: unknown, diagnostics: Array<{ code: string; message: string }> = []): string {
    return JSON.stringify({
      status,
      command: "compose",
      execution_time_ms: Date.now() - startedAt,
      data,
      diagnostics,
    }, null, 2) + "\n";
  }

  if (!subcommand || subcommand === "--help" || subcommand === "-h") {
    const help = `Usage:
  evolution-lab compose start --request <file> --out <analysis-root> [--json]
  evolution-lab compose status --run <id> [--out <analysis-root>] [--json]
  evolution-lab compose rebase --run <id> --base <generation> [--out <analysis-root>] [--json]
  evolution-lab compose seal --run <id> --request <file> [--out <analysis-root>] [--json]
  evolution-lab compose migrate --legacy-root <path> --out <isolated-root> [--json]
`;
    return { exitCode: 0, stdout: help, stderr: "" };
  }

  try {
    if (subcommand === "migrate") {
      let legacyRoot: string | undefined;
      let outDir: string | undefined;

      for (let i = 1; i < filteredArgs.length; i++) {
        if (filteredArgs[i] === "--legacy-root" && i + 1 < filteredArgs.length) {
          legacyRoot = filteredArgs[++i];
        } else if (filteredArgs[i] === "--out" && i + 1 < filteredArgs.length) {
          outDir = filteredArgs[++i];
        }
      }

      if (!legacyRoot) throw new Error("Missing required argument --legacy-root <path>");
      if (!outDir) throw new Error("Missing required argument --out <isolated-root>");
      const migration = await migrateLegacyState({ legacyRoot, outDir, cwd });

      if (isJson) {
        return { exitCode: 0, stdout: emitJson("success", migration), stderr: "" };
      }
      return {
        exitCode: 0,
        stdout: `Migration ${migration.migration_id}\nProgress: ${migration.progress.current}\nPending repairs: ${migration.pending_repair_count}\nCutover ready: no\n`,
        stderr: "",
      };
    }

    if (subcommand === "seal") {
      let runId: string | undefined;
      let requestFile: string | undefined;
      let outDir: string | undefined;

      for (let i = 1; i < filteredArgs.length; i++) {
        if (filteredArgs[i] === "--run" && i + 1 < filteredArgs.length) {
          runId = filteredArgs[++i];
        } else if (filteredArgs[i] === "--request" && i + 1 < filteredArgs.length) {
          requestFile = filteredArgs[++i];
        } else if (filteredArgs[i] === "--out" && i + 1 < filteredArgs.length) {
          outDir = filteredArgs[++i];
        }
      }

      if (!runId) throw new Error("Missing required argument --run <id>");
      if (!requestFile) throw new Error("Missing required argument --request <file>");

      const absRequest = isAbsolute(requestFile) ? requestFile : resolve(cwd, requestFile);
      const absOutDir = outDir ? (isAbsolute(outDir) ? outDir : resolve(cwd, outDir)) : resolve(cwd, ".harness-lab", "composition");
      const raw = JSON.parse(await readFile(absRequest, "utf8")) as Record<string, unknown>;
      const encodedArtifacts = raw.artifact_content_base64;
      if (!encodedArtifacts || typeof encodedArtifacts !== "object" || Array.isArray(encodedArtifacts)) {
        throw new Error("Seal request requires artifact_content_base64 keyed by complete output path");
      }
      const artifactBytes: Record<string, Buffer> = {};
      for (const [path, encoded] of Object.entries(encodedArtifacts as Record<string, unknown>)) {
        if (typeof encoded !== "string") throw new Error(`Base64 artifact content for '${path}' must be a string`);
        artifactBytes[path] = Buffer.from(encoded, "base64");
      }
      const { artifact_content_base64: _encoded, ...sealRequest } = raw;
      const store = new FileAnalysisArtifactStore(absOutDir);
      const result = await sealGeneration(runId, { ...sealRequest, artifact_bytes: artifactBytes } as any, store);
      const exitCode = result.decision === "approved" ? 0 : 3;

      if (isJson) {
        return {
          exitCode,
          stdout: emitJson(result.decision === "approved" ? "success" : "error", result),
          stderr: result.decision === "approved" ? "" : `${result.gate_report.blocked_obligations.length} required generation obligations remain blocked\n`,
        };
      }
      return {
        exitCode,
        stdout: `Run: ${result.status.run_id}\nSeal: ${result.decision}\nGeneration: ${result.generation?.generation_ref ?? "none"}\nApproval: ${result.status.approval_state}\nActivation: ${result.status.activation_state}\nComplete: ${result.status.run_complete}\n`,
        stderr: result.decision === "approved" ? "" : `${result.gate_report.blocked_obligations.length} required generation obligations remain blocked\n`,
      };
    }

    if (subcommand === "start") {
      let requestPath: string | undefined;
      let outDir: string | undefined;

      for (let i = 1; i < filteredArgs.length; i++) {
        if (filteredArgs[i] === "--request" && i + 1 < filteredArgs.length) {
          requestPath = filteredArgs[++i];
        } else if (filteredArgs[i] === "--out" && i + 1 < filteredArgs.length) {
          outDir = filteredArgs[++i];
        }
      }

      if (!requestPath) {
        throw new Error("Missing required argument --request <file>");
      }
      if (!outDir) {
        throw new Error("Missing required argument --out <dir>");
      }

      const absRequestPath = isAbsolute(requestPath) ? requestPath : resolve(cwd, requestPath);
      const absOutDir = isAbsolute(outDir) ? outDir : resolve(cwd, outDir);

      const requestContent = await readFile(absRequestPath, "utf8");
      const request = JSON.parse(requestContent) as ComposeRequest;
      request.out_dir = absOutDir;

      const store = new FileAnalysisArtifactStore(absOutDir);
      const runStatus = await startComposition(request, store, { storageRoot });

      if (isJson) {
        return {
          exitCode: 0,
          stdout: emitJson("success", runStatus),
          stderr: "",
        };
      }

      return {
        exitCode: 0,
        stdout: `Composition run initialized: ${runStatus.run_id}\nStage: ${runStatus.stage}\nStatus: ${runStatus.status}\nPending obligations: ${runStatus.pending_obligations.length}\n`,
        stderr: "",
      };
    }

    if (subcommand === "status") {
      let runId: string | undefined;
      let outDir: string | undefined;

      for (let i = 1; i < filteredArgs.length; i++) {
        if (filteredArgs[i] === "--run" && i + 1 < filteredArgs.length) {
          runId = filteredArgs[++i];
        } else if (filteredArgs[i] === "--out" && i + 1 < filteredArgs.length) {
          outDir = filteredArgs[++i];
        }
      }

      if (!runId) {
        throw new Error("Missing required argument --run <id>");
      }

      const absOutDir = outDir ? (isAbsolute(outDir) ? outDir : resolve(cwd, outDir)) : resolve(cwd, ".harness-lab", "composition");
      const store = new FileAnalysisArtifactStore(absOutDir);
      const runStatus = await getCompositionStatus(runId, store);

      if (isJson) {
        return {
          exitCode: 0,
          stdout: emitJson("success", runStatus),
          stderr: "",
        };
      }

      return {
        exitCode: 0,
        stdout: `Run: ${runStatus.run_id}\nStage: ${runStatus.stage}\nStatus: ${runStatus.status}\nComplete: ${runStatus.run_complete}\nApproval: ${runStatus.approval_state}\nActivation: ${runStatus.activation_state}\nPending: ${runStatus.pending_obligations.length}\n`,
        stderr: "",
      };
    }

    if (subcommand === "rebase") {
      let runId: string | undefined;
      let baseGeneration: string | undefined;
      let outDir: string | undefined;

      for (let i = 1; i < filteredArgs.length; i++) {
        if (filteredArgs[i] === "--run" && i + 1 < filteredArgs.length) {
          runId = filteredArgs[++i];
        } else if (filteredArgs[i] === "--base" && i + 1 < filteredArgs.length) {
          baseGeneration = filteredArgs[++i];
        } else if (filteredArgs[i] === "--out" && i + 1 < filteredArgs.length) {
          outDir = filteredArgs[++i];
        }
      }

      if (!runId) throw new Error("Missing required argument --run <id>");
      if (!baseGeneration) throw new Error("Missing required argument --base <generation>");

      const absOutDir = outDir ? (isAbsolute(outDir) ? outDir : resolve(cwd, outDir)) : resolve(cwd, ".harness-lab", "composition");
      const store = new FileAnalysisArtifactStore(absOutDir);
      const invalidationPlan = await rebaseComposition(runId, baseGeneration, store);

      if (isJson) {
        return {
          exitCode: 0,
          stdout: emitJson("success", invalidationPlan),
          stderr: "",
        };
      }
      return {
        exitCode: 0,
        stdout: `Rebased run ${runId} from ${invalidationPlan.previous_base_generation} to ${invalidationPlan.base_generation}\nInvalidated results: ${invalidationPlan.invalidated_results.length}\nReopened obligations: ${invalidationPlan.reopened_obligations.length}\n`,
        stderr: "",
      };
    }

    if (subcommand === "prepare") {
      let runId: string | undefined;
      let stage: string | undefined;
      let outDir: string | undefined;

      for (let i = 1; i < filteredArgs.length; i++) {
        if (filteredArgs[i] === "--run" && i + 1 < filteredArgs.length) {
          runId = filteredArgs[++i];
        } else if (filteredArgs[i] === "--stage" && i + 1 < filteredArgs.length) {
          stage = filteredArgs[++i];
        } else if (filteredArgs[i] === "--out" && i + 1 < filteredArgs.length) {
          outDir = filteredArgs[++i];
        }
      }

      if (!runId) throw new Error("Missing required argument --run <id>");
      if (!stage) throw new Error("Missing required argument --stage <stage>");

      const absOutDir = outDir ? (isAbsolute(outDir) ? outDir : resolve(cwd, outDir)) : resolve(cwd, ".harness-lab", "composition");
      const store = new FileAnalysisArtifactStore(absOutDir);
      const workSet = await prepareStage(runId, stage as StageId, store, { storageRoot });

      if (isJson) {
        return {
          exitCode: 0,
          stdout: emitJson("success", workSet),
          stderr: "",
        };
      }

      return {
        exitCode: 0,
        stdout: `Prepared work request ${workSet.request.request_id} for stage ${stage}\nScope items: ${workSet.request.scope.length}\n`,
        stderr: "",
      };
    }

    if (subcommand === "show") {
      let requestId: string | undefined;
      let pageStr: string | undefined;
      let outDir: string | undefined;

      for (let i = 1; i < filteredArgs.length; i++) {
        if (filteredArgs[i] === "--request" && i + 1 < filteredArgs.length) {
          requestId = filteredArgs[++i];
        } else if (filteredArgs[i] === "--page" && i + 1 < filteredArgs.length) {
          pageStr = filteredArgs[++i];
        } else if (filteredArgs[i] === "--out" && i + 1 < filteredArgs.length) {
          outDir = filteredArgs[++i];
        }
      }

      if (!requestId) throw new Error("Missing required argument --request <id>");
      const page = pageStr ? parseInt(pageStr, 10) : 1;

      const absOutDir = outDir ? (isAbsolute(outDir) ? outDir : resolve(cwd, outDir)) : resolve(cwd, ".harness-lab", "composition");
      const store = new FileAnalysisArtifactStore(absOutDir);
      const pageResult = await showWorkRequest(requestId, store, page);

      if (isJson) {
        return {
          exitCode: 0,
          stdout: emitJson("success", pageResult),
          stderr: "",
        };
      }

      return {
        exitCode: 0,
        stdout: `Request: ${pageResult.request.request_id}\nPage: ${pageResult.page}/${pageResult.total_pages}\nItems: ${pageResult.items.length}/${pageResult.total_items}\n`,
        stderr: "",
      };
    }

    if (subcommand === "submit") {
      let runId: string | undefined;
      let submissionFile: string | undefined;
      let outDir: string | undefined;

      for (let i = 1; i < filteredArgs.length; i++) {
        if (filteredArgs[i] === "--run" && i + 1 < filteredArgs.length) {
          runId = filteredArgs[++i];
        } else if (filteredArgs[i] === "--submission" && i + 1 < filteredArgs.length) {
          submissionFile = filteredArgs[++i];
        } else if (filteredArgs[i] === "--out" && i + 1 < filteredArgs.length) {
          outDir = filteredArgs[++i];
        }
      }

      if (!runId) throw new Error("Missing required argument --run <id>");
      if (!submissionFile) throw new Error("Missing required argument --submission <file>");

      const absSubmission = isAbsolute(submissionFile) ? submissionFile : resolve(cwd, submissionFile);
      const absOutDir = outDir ? (isAbsolute(outDir) ? outDir : resolve(cwd, outDir)) : resolve(cwd, ".harness-lab", "composition");

      const subContent = await readFile(absSubmission, "utf8");
      const submission = JSON.parse(subContent) as WorkSubmission;

      const store = new FileAnalysisArtifactStore(absOutDir);
      const submitResult = await submitStage(runId, submission, store);
      const completionReport = await describeCompletion(runId, store);

      if (isJson) {
        return {
          exitCode: 0,
          stdout: emitJson("success", { ...submitResult, completion_report: completionReport }),
          stderr: "",
        };
      }

      return {
        exitCode: 0,
        stdout: `Accepted submission: ${submitResult.accepted_submission_ref}\nResolved keys: ${submitResult.resolved_keys.length}\nPending keys: ${submitResult.pending_keys.length}\nStage status: ${submitResult.stage_status}\n`,
        stderr: "",
      };
    }

    if (subcommand === "continue") {
      let runId: string | undefined;
      let outDir: string | undefined;

      for (let i = 1; i < filteredArgs.length; i++) {
        if (filteredArgs[i] === "--run" && i + 1 < filteredArgs.length) {
          runId = filteredArgs[++i];
        } else if (filteredArgs[i] === "--out" && i + 1 < filteredArgs.length) {
          outDir = filteredArgs[++i];
        }
      }

      if (!runId) throw new Error("Missing required argument --run <id>");

      const absOutDir = outDir ? (isAbsolute(outDir) ? outDir : resolve(cwd, outDir)) : resolve(cwd, ".harness-lab", "composition");
      const store = new FileAnalysisArtifactStore(absOutDir);
      const runStatus = await continueComposition(runId, store);

      if (isJson) {
        return {
          exitCode: 0,
          stdout: emitJson("success", runStatus),
          stderr: "",
        };
      }

      return {
        exitCode: 0,
        stdout: `Run: ${runStatus.run_id}\nStage: ${runStatus.stage}\nStatus: ${runStatus.status}\nPending obligations: ${runStatus.pending_obligations.length}\n`,
        stderr: "",
      };
    }

    if (subcommand === "compile") {
      let runId: string | undefined;
      let outDir: string | undefined;

      for (let i = 1; i < filteredArgs.length; i++) {
        if (filteredArgs[i] === "--run" && i + 1 < filteredArgs.length) {
          runId = filteredArgs[++i];
        } else if (filteredArgs[i] === "--out" && i + 1 < filteredArgs.length) {
          outDir = filteredArgs[++i];
        }
      }

      if (!runId) throw new Error("Missing required argument --run <id>");

      const absOutDir = outDir ? (isAbsolute(outDir) ? outDir : resolve(cwd, outDir)) : resolve(cwd, ".harness-lab", "composition");
      const store = new FileAnalysisArtifactStore(absOutDir);
      let runStatus = await getCompositionStatus(runId, store);
      let bundleSet: any;

      if (!runStatus.stage_roots.S05_bundles) {
        const bundleRes = await compileSharedBundles(runStatus, store);
        bundleSet = bundleRes.artifactSet;
        runStatus = bundleRes.updatedStatus;
      } else {
        bundleSet = await store.getJson(runStatus.stage_roots.S05_bundles);
      }

      const realRes = await compilePortableSourceRealizations(runStatus, store);
      runStatus = realRes.updatedStatus;

      const result = {
        artifactSet: bundleSet,
        realizations: realRes.artifactSet,
        status: runStatus,
      };

      if (isJson) {
        return {
          exitCode: 0,
          stdout: emitJson("success", result),
          stderr: "",
        };
      }

      return {
        exitCode: 0,
        stdout: `Compiled ${Object.keys(bundleSet?.bundles || {}).length} bundles and ${Object.keys(realRes.artifactSet.realizations).length} source realizations for run ${runStatus.run_id}\nArtifactSet: ${realRes.artifactSet.artifact_set_ref}\n`,
        stderr: "",
      };
    }

    if (subcommand === "trial-plan") {
      let planFile: string | undefined;
      for (let i = 1; i < filteredArgs.length; i++) {
        if (filteredArgs[i] === "--plan" && i + 1 < filteredArgs.length) {
          planFile = filteredArgs[++i];
        }
      }
      if (!planFile) throw new Error("Missing required argument --plan <file>");

      const absPlan = isAbsolute(planFile) ? planFile : resolve(cwd, planFile);
      const raw = await readFile(absPlan, "utf8");
      const planInput = JSON.parse(raw) as TrialPlanInput;
      const frozenPlan = freezeTrialPlan(planInput);

      if (isJson) {
        return {
          exitCode: 0,
          stdout: emitJson("success", frozenPlan),
          stderr: "",
        };
      }
      return {
        exitCode: 0,
        stdout: `Frozen TrialPlan ${frozenPlan.plan_id} (digest: ${frozenPlan.plan_digest})\nTrack: ${frozenPlan.track}\nTasks: ${frozenPlan.tasks.length}\n`,
        stderr: "",
      };
    }

    if (subcommand === "submit-receipts") {
      let runId: string | undefined;
      let planFile: string | undefined;
      let execsFile: string | undefined;
      let qualFile: string | undefined;
      let outDir: string | undefined;

      for (let i = 1; i < filteredArgs.length; i++) {
        if (filteredArgs[i] === "--run" && i + 1 < filteredArgs.length) {
          runId = filteredArgs[++i];
        } else if (filteredArgs[i] === "--plan" && i + 1 < filteredArgs.length) {
          planFile = filteredArgs[++i];
        } else if (filteredArgs[i] === "--executions" && i + 1 < filteredArgs.length) {
          execsFile = filteredArgs[++i];
        } else if (filteredArgs[i] === "--qualitative" && i + 1 < filteredArgs.length) {
          qualFile = filteredArgs[++i];
        } else if (filteredArgs[i] === "--out" && i + 1 < filteredArgs.length) {
          outDir = filteredArgs[++i];
        }
      }

      if (!runId) throw new Error("Missing required argument --run <id>");
      if (!planFile) throw new Error("Missing required argument --plan <file>");
      if (!execsFile) throw new Error("Missing required argument --executions <file>");

      const absPlan = isAbsolute(planFile) ? planFile : resolve(cwd, planFile);
      const absExecs = isAbsolute(execsFile) ? execsFile : resolve(cwd, execsFile);
      const rawPlan = JSON.parse(await readFile(absPlan, "utf8"));
      const plan: TrialPlan = rawPlan.plan_digest ? rawPlan : freezeTrialPlan(rawPlan as TrialPlanInput);
      const execs = JSON.parse(await readFile(absExecs, "utf8")) as ExecutionReceipt[];

      let qual: QualitativeReceipt[] | undefined;
      if (qualFile) {
        const absQual = isAbsolute(qualFile) ? qualFile : resolve(cwd, qualFile);
        qual = JSON.parse(await readFile(absQual, "utf8")) as QualitativeReceipt[];
      }

      const absOutDir = outDir ? (isAbsolute(outDir) ? outDir : resolve(cwd, outDir)) : resolve(cwd, ".harness-lab", "composition");
      const store = new FileAnalysisArtifactStore(absOutDir);

      const submitRes = await submitTrialReceipts(runId, plan, execs, store, { qualitative: qual });

      if (isJson) {
        return {
          exitCode: 0,
          stdout: emitJson("success", submitRes),
          stderr: "",
        };
      }
      return {
        exitCode: 0,
        stdout: `Submitted trial receipts for run ${runId}\nValid executions: ${Object.values(submitRes.validationResults).filter((v) => v.valid).length}/${execs.length}\nOverall comparison status: ${submitRes.comparisonResult?.overall_status ?? "unaggregated"}\n`,
        stderr: "",
      };
    }

    if (subcommand === "eval-summary") {
      let planFile: string | undefined;
      let execsFile: string | undefined;
      let qualFile: string | undefined;

      for (let i = 1; i < filteredArgs.length; i++) {
        if (filteredArgs[i] === "--plan" && i + 1 < filteredArgs.length) {
          planFile = filteredArgs[++i];
        } else if (filteredArgs[i] === "--executions" && i + 1 < filteredArgs.length) {
          execsFile = filteredArgs[++i];
        } else if (filteredArgs[i] === "--qualitative" && i + 1 < filteredArgs.length) {
          qualFile = filteredArgs[++i];
        }
      }

      if (!planFile) throw new Error("Missing required argument --plan <file>");
      if (!execsFile) throw new Error("Missing required argument --executions <file>");

      const absPlan = isAbsolute(planFile) ? planFile : resolve(cwd, planFile);
      const absExecs = isAbsolute(execsFile) ? execsFile : resolve(cwd, execsFile);
      const rawPlan = JSON.parse(await readFile(absPlan, "utf8"));
      const plan: TrialPlan = rawPlan.plan_digest ? rawPlan : freezeTrialPlan(rawPlan as TrialPlanInput);
      const execs = JSON.parse(await readFile(absExecs, "utf8")) as ExecutionReceipt[];

      let qual: QualitativeReceipt[] | undefined;
      if (qualFile) {
        const absQual = isAbsolute(qualFile) ? qualFile : resolve(cwd, qualFile);
        qual = JSON.parse(await readFile(absQual, "utf8")) as QualitativeReceipt[];
      }

      const comparison = aggregateTrialResults(plan, execs, qual);

      if (isJson) {
        return {
          exitCode: 0,
          stdout: emitJson("success", comparison),
          stderr: "",
        };
      }
      return {
        exitCode: 0,
        stdout: `Comparison: ${comparison.comparison_id}\nTrack: ${comparison.track}\nOverall status: ${comparison.overall_status}\nExecuted: ${comparison.executed_cells}/${comparison.total_planned_cells}\nPassed: ${comparison.passed_cells}, Failed: ${comparison.failed_cells}, Inconclusive: ${comparison.inconclusive_cells}, Pending: ${comparison.pending_cells.length}\n`,
        stderr: "",
      };
    }

    if (subcommand === "verify-fidelity") {
      let runId: string | undefined;
      let realFile: string | undefined;
      let semFile: string | undefined;
      let diffFile: string | undefined;

      for (let i = 1; i < filteredArgs.length; i++) {
        if (filteredArgs[i] === "--run" && i + 1 < filteredArgs.length) {
          runId = filteredArgs[++i];
        } else if (filteredArgs[i] === "--realizations" && i + 1 < filteredArgs.length) {
          realFile = filteredArgs[++i];
        } else if (filteredArgs[i] === "--semantic" && i + 1 < filteredArgs.length) {
          semFile = filteredArgs[++i];
        } else if (filteredArgs[i] === "--differential" && i + 1 < filteredArgs.length) {
          diffFile = filteredArgs[++i];
        }
      }

      if (!runId) throw new Error("Missing required argument --run <id>");
      if (!realFile) throw new Error("Missing required argument --realizations <file>");
      if (!semFile) throw new Error("Missing required argument --semantic <file>");
      if (!diffFile) throw new Error("Missing required argument --differential <file>");

      const absReal = isAbsolute(realFile) ? realFile : resolve(cwd, realFile);
      const absSem = isAbsolute(semFile) ? semFile : resolve(cwd, semFile);
      const absDiff = isAbsolute(diffFile) ? diffFile : resolve(cwd, diffFile);

      const realizationSet = JSON.parse(await readFile(absReal, "utf8")) as SourceRealizationArtifactSet;
      const semanticVerdicts = JSON.parse(await readFile(absSem, "utf8")) as Record<string, SkillSemanticFidelityVerdict>;
      const differentialReports = JSON.parse(await readFile(absDiff, "utf8")) as Record<string, BehavioralFidelityReport>;

      const report = buildFidelityVerificationReport({
        runId,
        realizationSet,
        semanticVerdicts,
        differentialReportsByFramework: differentialReports,
      });

      if (isJson) {
        return {
          exitCode: 0,
          stdout: emitJson("success", report),
          stderr: "",
        };
      }
      return {
        exitCode: 0,
        stdout: `Fidelity Verification Report: ${report.report_id}\nOverall verdict: ${report.overall_verdict}\nFrameworks: ${report.evaluated_frameworks.join(", ")}\n`,
        stderr: "",
      };
    }

    if (subcommand === "workflow-proposal") {
      let propFile: string | undefined;
      for (let i = 1; i < filteredArgs.length; i++) {
        if (filteredArgs[i] === "--proposal" && i + 1 < filteredArgs.length) {
          propFile = filteredArgs[++i];
        }
      }
      if (!propFile) throw new Error("Missing required argument --proposal <file>");

      const absProp = isAbsolute(propFile) ? propFile : resolve(cwd, propFile);
      const raw = await readFile(absProp, "utf8");
      const input = JSON.parse(raw) as WorkflowProposalInput;

      const compiledProposal = compileWorkflowProposal(input);
      const validation = validateWorkflowProposal(compiledProposal);
      const candidateArtifact = compileWorkflowCandidateArtifact(compiledProposal);

      const result = {
        proposal: compiledProposal,
        validation,
        candidate_artifact: candidateArtifact,
      };

      if (!validation.valid) {
        if (isJson) {
          return {
            exitCode: 2,
            stdout: emitJson("error", result, validation.errors.map((e) => ({ code: "INVALID_PROPOSAL", message: e }))),
            stderr: validation.errors.join("\n") + "\n",
          };
        }
        return {
          exitCode: 2,
          stdout: "",
          stderr: `Invalid workflow proposal:\n${validation.errors.join("\n")}\n`,
        };
      }

      if (isJson) {
        return {
          exitCode: 0,
          stdout: emitJson("success", result),
          stderr: "",
        };
      }
      return {
        exitCode: 0,
        stdout: `Workflow Candidate: ${candidateArtifact.candidate_id} (${candidateArtifact.candidate_digest})\nPhases: ${candidateArtifact.total_phases}\nTerminals: ${candidateArtifact.terminal_states.join(", ")}\n`,
        stderr: "",
      };
    }

    throw new Error(`Unknown compose subcommand '${subcommand}'`);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    const code = (err as any)?.code || "COMPOSE_ERROR";
    let exitCode = 2;
    if (
      err instanceof GenerationSealError && ["MISSING_STAGE_ROOT", "STALE_STAGE_ROOT", "PENDING_OBLIGATIONS", "EVIDENCE_ROOT_MISSING", "CAS_ROOT_MISSING"].includes(err.code) ||
      code === "UNCOVERED_OBLIGATION" ||
      code === "REDUNDANCY_DETECTED" ||
      code === "REQUIRED_OBLIGATION_REJECTED" ||
      code === "PENDING_CELLS" ||
      code === "UNSUPPORTED_OBLIGATION" ||
      code === "MISSING_DEPENDENCY" ||
      code === "DEPENDENCY_CYCLE"
    ) {
      exitCode = 3;
    } else if (code === "VERDICT_CONFLICT" || code === "RUN_CHANGED" || code === "STALE_REVISION" || code === "STALE_GATE_EVIDENCE") {
      exitCode = 4;
    }

    if (isJson) {
      return {
        exitCode,
        stdout: emitJson("error", null, [{ code: "COMPOSE_ERROR", message }]),
        stderr: message + "\n",
      };
    }
    return {
      exitCode,
      stdout: "",
      stderr: `Error [${code}]: ${message}\n`,
    };
  }
}
