import { readFile } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { FileAnalysisArtifactStore } from "../composition/store.js";
import type { CompileSharedBundlesOptions } from "../composition/bundle-compilation.js";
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

class InvalidComposeArgumentsError extends Error {
  readonly code = "INVALID_ARGUMENTS";
}

class InvalidComposeInputError extends Error {
  readonly code = "INVALID_INPUT";
}

const VALIDATION_ERROR_NAMES = new Set([
  "InventoryError",
  "AtomizationError",
  "BasisAuditError",
  "RelationScopeError",
  "SharedCoreError",
  "CompositionPlanError",
  "BundleCompilationError",
  "SourceRealizationError",
  "GenerationSealError",
  "LegacyMigrationError",
  "ZodError",
]);

async function readInputText(path: string): Promise<string> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    throw new InvalidComposeInputError(
      `Unable to read input file '${path}': ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

function parseInputJson<T>(content: string, path: string): T {
  try {
    return JSON.parse(content) as T;
  } catch (error) {
    throw new InvalidComposeInputError(
      `Unable to parse JSON input file '${path}': ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

async function readInputJson<T>(path: string): Promise<T> {
  return parseInputJson<T>(await readInputText(path), path);
}

function parseOptionValues(argv: readonly string[], acceptedOptions: readonly string[]): Record<string, string> {
  const accepted = new Set(acceptedOptions);
  const values: Record<string, string> = {};
  for (let index = 1; index < argv.length; index++) {
    const option = argv[index];
    if (accepted.has(option) && index + 1 < argv.length) {
      values[option] = argv[++index];
    }
  }
  return values;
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
  evolution-lab compose compile --run <id> [--assets <file>] [--out <analysis-root>] [--json]
  evolution-lab compose rebase --run <id> --base <generation> [--out <analysis-root>] [--json]
  evolution-lab compose seal --run <id> --request <file> [--out <analysis-root>] [--json]
  evolution-lab compose migrate --legacy-root <path> --out <isolated-root> [--json]
`;
    return { exitCode: 0, stdout: help, stderr: "" };
  }

  try {
    if (subcommand === "migrate") {
      const parsed = parseOptionValues(filteredArgs, ["--legacy-root", "--out"]);
      const legacyRoot = parsed["--legacy-root"];
      const outDir = parsed["--out"];

      if (!legacyRoot) throw new InvalidComposeArgumentsError("Missing required argument --legacy-root <path>");
      if (!outDir) throw new InvalidComposeArgumentsError("Missing required argument --out <isolated-root>");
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
      const parsed = parseOptionValues(filteredArgs, ["--run", "--request", "--out"]);
      const runId = parsed["--run"];
      const requestFile = parsed["--request"];
      const outDir = parsed["--out"];

      if (!runId) throw new InvalidComposeArgumentsError("Missing required argument --run <id>");
      if (!requestFile) throw new InvalidComposeArgumentsError("Missing required argument --request <file>");

      const absRequest = isAbsolute(requestFile) ? requestFile : resolve(cwd, requestFile);
      const absOutDir = outDir ? (isAbsolute(outDir) ? outDir : resolve(cwd, outDir)) : resolve(cwd, ".harness-lab", "composition");
      const raw = await readInputJson<Record<string, unknown>>(absRequest);
      const encodedArtifacts = raw.artifact_content_base64;
      if (!encodedArtifacts || typeof encodedArtifacts !== "object" || Array.isArray(encodedArtifacts)) {
        throw new InvalidComposeInputError("Seal request requires artifact_content_base64 keyed by complete output path");
      }
      const artifactBytes: Record<string, Buffer> = {};
      for (const [path, encoded] of Object.entries(encodedArtifacts as Record<string, unknown>)) {
        if (typeof encoded !== "string") {
          throw new InvalidComposeInputError(`Base64 artifact content for '${path}' must be a string`);
        }
        artifactBytes[path] = Buffer.from(encoded, "base64");
      }
      const { artifact_content_base64: _encoded, ...sealRequest } = raw;
      const store = new FileAnalysisArtifactStore(absOutDir);
      const result = await sealGeneration(runId, { ...sealRequest, artifact_bytes: artifactBytes } as any, store);
      const exitCode = result.decision === "approved" ? 0 : 1;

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
      const parsed = parseOptionValues(filteredArgs, ["--request", "--out"]);
      const requestPath = parsed["--request"];
      const outDir = parsed["--out"];

      if (!requestPath) {
        throw new InvalidComposeArgumentsError("Missing required argument --request <file>");
      }
      if (!outDir) {
        throw new InvalidComposeArgumentsError("Missing required argument --out <dir>");
      }

      const absRequestPath = isAbsolute(requestPath) ? requestPath : resolve(cwd, requestPath);
      const absOutDir = isAbsolute(outDir) ? outDir : resolve(cwd, outDir);

      const request = await readInputJson<ComposeRequest>(absRequestPath);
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
      const parsed = parseOptionValues(filteredArgs, ["--run", "--out"]);
      const runId = parsed["--run"];
      const outDir = parsed["--out"];

      if (!runId) {
        throw new InvalidComposeArgumentsError("Missing required argument --run <id>");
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
      const parsed = parseOptionValues(filteredArgs, ["--run", "--base", "--out"]);
      const runId = parsed["--run"];
      const baseGeneration = parsed["--base"];
      const outDir = parsed["--out"];

      if (!runId) throw new InvalidComposeArgumentsError("Missing required argument --run <id>");
      if (!baseGeneration) throw new InvalidComposeArgumentsError("Missing required argument --base <generation>");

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
      const parsed = parseOptionValues(filteredArgs, ["--run", "--stage", "--out"]);
      const runId = parsed["--run"];
      const stage = parsed["--stage"];
      const outDir = parsed["--out"];

      if (!runId) throw new InvalidComposeArgumentsError("Missing required argument --run <id>");
      if (!stage) throw new InvalidComposeArgumentsError("Missing required argument --stage <stage>");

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
      const parsed = parseOptionValues(filteredArgs, ["--request", "--page", "--out"]);
      const requestId = parsed["--request"];
      const pageStr = parsed["--page"];
      const outDir = parsed["--out"];

      if (!requestId) throw new InvalidComposeArgumentsError("Missing required argument --request <id>");
      const page = pageStr ? parseInt(pageStr, 10) : 1;
      if (Number.isNaN(page) || page < 1) throw new InvalidComposeArgumentsError("Argument --page must be a positive integer");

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
      const parsed = parseOptionValues(filteredArgs, ["--run", "--submission", "--out"]);
      const runId = parsed["--run"];
      const submissionFile = parsed["--submission"];
      const outDir = parsed["--out"];

      if (!runId) throw new InvalidComposeArgumentsError("Missing required argument --run <id>");
      if (!submissionFile) throw new InvalidComposeArgumentsError("Missing required argument --submission <file>");

      const absSubmission = isAbsolute(submissionFile) ? submissionFile : resolve(cwd, submissionFile);
      const absOutDir = outDir ? (isAbsolute(outDir) ? outDir : resolve(cwd, outDir)) : resolve(cwd, ".harness-lab", "composition");

      const submission = await readInputJson<WorkSubmission>(absSubmission);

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
      const parsed = parseOptionValues(filteredArgs, ["--run", "--out"]);
      const runId = parsed["--run"];
      const outDir = parsed["--out"];

      if (!runId) throw new InvalidComposeArgumentsError("Missing required argument --run <id>");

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
      const parsed = parseOptionValues(filteredArgs, ["--run", "--out", "--assets"]);
      const runId = parsed["--run"];
      const outDir = parsed["--out"];
      const assetsFile = parsed["--assets"];

      if (!runId) throw new InvalidComposeArgumentsError("Missing required argument --run <id>");

      const absOutDir = outDir ? (isAbsolute(outDir) ? outDir : resolve(cwd, outDir)) : resolve(cwd, ".harness-lab", "composition");
      const store = new FileAnalysisArtifactStore(absOutDir);
      let runStatus = await getCompositionStatus(runId, store);
      let bundleSet: any;

      if (!runStatus.stage_roots.S05_bundles) {
        const assets: CompileSharedBundlesOptions["assets"] = assetsFile
          ? await readInputJson<CompileSharedBundlesOptions["assets"]>(isAbsolute(assetsFile) ? assetsFile : resolve(cwd, assetsFile))
          : undefined;
        const bundleRes = await compileSharedBundles(runStatus, store, { assets });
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
      const parsed = parseOptionValues(filteredArgs, ["--plan"]);
      const planFile = parsed["--plan"];
      if (!planFile) throw new InvalidComposeArgumentsError("Missing required argument --plan <file>");

      const absPlan = isAbsolute(planFile) ? planFile : resolve(cwd, planFile);
      const planInput = await readInputJson<TrialPlanInput>(absPlan);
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
      const parsed = parseOptionValues(filteredArgs, ["--run", "--plan", "--executions", "--qualitative", "--out"]);
      const runId = parsed["--run"];
      const planFile = parsed["--plan"];
      const execsFile = parsed["--executions"];
      const qualFile = parsed["--qualitative"];
      const outDir = parsed["--out"];

      if (!runId) throw new InvalidComposeArgumentsError("Missing required argument --run <id>");
      if (!planFile) throw new InvalidComposeArgumentsError("Missing required argument --plan <file>");
      if (!execsFile) throw new InvalidComposeArgumentsError("Missing required argument --executions <file>");

      const absPlan = isAbsolute(planFile) ? planFile : resolve(cwd, planFile);
      const absExecs = isAbsolute(execsFile) ? execsFile : resolve(cwd, execsFile);
      const rawPlan = await readInputJson<any>(absPlan);
      const plan: TrialPlan = rawPlan.plan_digest ? rawPlan : freezeTrialPlan(rawPlan as TrialPlanInput);
      const execs = await readInputJson<ExecutionReceipt[]>(absExecs);

      let qual: QualitativeReceipt[] | undefined;
      if (qualFile) {
        const absQual = isAbsolute(qualFile) ? qualFile : resolve(cwd, qualFile);
        qual = await readInputJson<QualitativeReceipt[]>(absQual);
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
      const parsed = parseOptionValues(filteredArgs, ["--plan", "--executions", "--qualitative"]);
      const planFile = parsed["--plan"];
      const execsFile = parsed["--executions"];
      const qualFile = parsed["--qualitative"];

      if (!planFile) throw new InvalidComposeArgumentsError("Missing required argument --plan <file>");
      if (!execsFile) throw new InvalidComposeArgumentsError("Missing required argument --executions <file>");

      const absPlan = isAbsolute(planFile) ? planFile : resolve(cwd, planFile);
      const absExecs = isAbsolute(execsFile) ? execsFile : resolve(cwd, execsFile);
      const rawPlan = await readInputJson<any>(absPlan);
      const plan: TrialPlan = rawPlan.plan_digest ? rawPlan : freezeTrialPlan(rawPlan as TrialPlanInput);
      const execs = await readInputJson<ExecutionReceipt[]>(absExecs);

      let qual: QualitativeReceipt[] | undefined;
      if (qualFile) {
        const absQual = isAbsolute(qualFile) ? qualFile : resolve(cwd, qualFile);
        qual = await readInputJson<QualitativeReceipt[]>(absQual);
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
      const parsed = parseOptionValues(filteredArgs, ["--run", "--realizations", "--semantic", "--differential"]);
      const runId = parsed["--run"];
      const realFile = parsed["--realizations"];
      const semFile = parsed["--semantic"];
      const diffFile = parsed["--differential"];

      if (!runId) throw new InvalidComposeArgumentsError("Missing required argument --run <id>");
      if (!realFile) throw new InvalidComposeArgumentsError("Missing required argument --realizations <file>");
      if (!semFile) throw new InvalidComposeArgumentsError("Missing required argument --semantic <file>");
      if (!diffFile) throw new InvalidComposeArgumentsError("Missing required argument --differential <file>");

      const absReal = isAbsolute(realFile) ? realFile : resolve(cwd, realFile);
      const absSem = isAbsolute(semFile) ? semFile : resolve(cwd, semFile);
      const absDiff = isAbsolute(diffFile) ? diffFile : resolve(cwd, diffFile);

      const realizationSet = await readInputJson<SourceRealizationArtifactSet>(absReal);
      const semanticVerdicts = await readInputJson<Record<string, SkillSemanticFidelityVerdict>>(absSem);
      const differentialReports = await readInputJson<Record<string, BehavioralFidelityReport>>(absDiff);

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
      const parsed = parseOptionValues(filteredArgs, ["--proposal"]);
      const propFile = parsed["--proposal"];
      if (!propFile) throw new InvalidComposeArgumentsError("Missing required argument --proposal <file>");

      const absProp = isAbsolute(propFile) ? propFile : resolve(cwd, propFile);
      const input = await readInputJson<WorkflowProposalInput>(absProp);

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
            exitCode: 1,
            stdout: emitJson("error", result, validation.errors.map((e) => ({ code: "INVALID_PROPOSAL", message: e }))),
            stderr: validation.errors.join("\n") + "\n",
          };
        }
        return {
          exitCode: 1,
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

    throw new InvalidComposeArgumentsError(`Unknown compose subcommand '${subcommand}'`);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    const code = (err as any)?.code || "COMPOSE_ERROR";
    const invalidResource = code === "RUN_NOT_FOUND" || /^(Composition run '.+' not found|Run .+ not found)/.test(message);
    const invalidArgumentCode = ["OUTPUT_ALREADY_EXISTS", "INVALID_LEGACY_ROOT", "OVERLAPPING_MIGRATION_PATHS"].includes(code);
    const validationMessage = err instanceof Error && /^(?:Invalid work submission:|Invalid .*proposal|ComposeRequest requires|Rebase requires|Source-vector update requires|Source vector for run .+ is unchanged|Submission for stage .+ is not supported|Stage preparation for .+ is not yet supported|[A-Z][A-Z0-9_]+:)/.test(message);
    const validationError = err instanceof InvalidComposeInputError ||
      err instanceof Error && (VALIDATION_ERROR_NAMES.has(err.name) || validationMessage);
    const exitCode = err instanceof InvalidComposeArgumentsError || invalidArgumentCode
      ? 2
      : invalidResource
        ? 2
        : validationError
          ? 1
          : 3;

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
