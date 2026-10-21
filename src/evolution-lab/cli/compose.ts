import { readFile } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { FileAnalysisArtifactStore } from "../composition/store.js";
import {
  compilePortableSourceRealizations,
  compileSharedBundles,
  continueComposition,
  getCompositionStatus,
  prepareStage,
  showWorkRequest,
  startComposition,
  submitStage,
} from "../composition/coordinator.js";
import type { ComposeRequest, StageId, WorkSubmission } from "../composition/types.js";
import { DEFAULT_HARNESS_LAB_DIR } from "../ingestion/storage.js";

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
`;
    return { exitCode: 0, stdout: help, stderr: "" };
  }

  try {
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

      if (isJson) {
        return {
          exitCode: 0,
          stdout: emitJson("success", submitResult),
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

    throw new Error(`Unknown compose subcommand '${subcommand}'`);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    const code = (err as any)?.code || "COMPOSE_ERROR";
    let exitCode = 2;
    if (
      code === "UNCOVERED_OBLIGATION" ||
      code === "REDUNDANCY_DETECTED" ||
      code === "REQUIRED_OBLIGATION_REJECTED" ||
      code === "PENDING_CELLS" ||
      code === "UNSUPPORTED_OBLIGATION" ||
      code === "MISSING_DEPENDENCY" ||
      code === "DEPENDENCY_CYCLE"
    ) {
      exitCode = 3;
    } else if (code === "VERDICT_CONFLICT" || code === "RUN_CHANGED" || code === "STALE_REVISION") {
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
