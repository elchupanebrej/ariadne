import { lstat, mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { ZodError, z } from "zod";
import { FileAnalysisArtifactStore } from "../composition/store.js";
import {
  CandidateGenerationGateReportSchema,
  CurrentLifecycleCompletionEvidenceSchema,
  HostPilotSubmissionSchema,
  sealGeneration,
  type SealGenerationInput,
} from "../composition/generation-seal.js";
import {
ActivationGitPolicySchema,
  GenerationActivationError,
  GenerationIdSchema,
  activateGeneration,
  planActivation,
  qualifyActivationFilesystem,
  qualifyTrustedGenerationStorageRoot,
  recoverActivation,
  rollbackGeneration,
  type ActivationPlan,
  type ActivationReceipt,
} from "../composition/generation-activation.js";
import { parseCompileAssetManifest } from "../composition/bundle-compilation.js";
import { importLegacyState, inventoryLegacyState } from "../composition/legacy-migration.js";
import { assessLegacyMigration } from "../composition/legacy-migration-assessment.js";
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
  updateCompositionApprovalPolicy,
  freezeTrialPlan,
  deriveTrialRequests,
  submitTrialReceipts,
  aggregateTrialResults,
  buildFidelityVerificationReport,
  compileWorkflowProposal,
  validateWorkflowProposal,
  compileWorkflowCandidateArtifact,
  replayAcceptedComposition,
} from "../composition/coordinator.js";
import { WorkSubmissionSchema } from "../composition/types.js";
import type {
  ComposeRequest,
  TrialPlan,
  TrialPlanInput,
  ExecutionReceipt,
  QualitativeReceipt,
  SourceRealizationArtifactSet,
  SkillSemanticFidelityVerdict,
  WorkflowProposalInput,
  CompletionReport,
  RunStatus,
} from "../composition/types.js";
import type { BehavioralFidelityReport } from "../reconstruction/behavioral-oracle.js";
import { DEFAULT_METIS_STORAGE_DIR } from "../ingestion/storage.js";

const ComposeRequestInputSchema = z.object({
  request_id: z.string().min(1).optional(),
  sources: z.array(z.object({
    framework_id: z.string().min(1),
    framework_slug: z.string().min(1).optional(),
    repository_locator: z.string().min(1).optional(),
    commit_sha: z.string().min(1),
    discovery_adapter: z.string().min(1).optional(),
    registered_aliases: z.array(z.string().min(1)).optional(),
  }).passthrough()).min(1),
  base_generation: z.string().optional(),
  hard_invariants: z.array(z.string()).optional(),
  task_domain_policy: z.string().optional(),
  host_policy: z.string().refine((value) => value.trim().length > 0, "Must not be empty").optional(),
  discovery_policy: z.record(z.string(), z.unknown()).optional(),
  evaluation_policy: z.record(z.string(), z.unknown()).optional(),
  out_dir: z.string().min(1),
  compiler_version: z.string().optional(),
  policy_version: z.string().optional(),
}).passthrough();
const StageIdInputSchema = z.enum(["S01", "S02", "S03", "S04", "S07", "S08", "S09"]);
const SealGenerationInputSchema = z.strictObject({
  run_id: z.string().min(1),
  candidate_manifest: z.string().min(1),
  snapshot_root: z.string().min(1),
  generation_root: z.string().min(1),
  host_pilot: HostPilotSubmissionSchema,
  candidate_gate_report: CandidateGenerationGateReportSchema.optional(),
  completion_evidence: CurrentLifecycleCompletionEvidenceSchema,
  passthrough_skill_slugs: z.array(z.string().min(1)),
});
const LifecycleDigestSchema = z.string().regex(/^[a-f0-9]{64}$/);
const ExpectedActiveSchema = z.union([z.literal("none"), GenerationIdSchema]);

type LifecycleOptionMap = Record<string, string>;

function parseLifecycleOptions(
  args: readonly string[],
  command: string,
  allowedOptions: readonly string[],
): LifecycleOptionMap {
  const result: LifecycleOptionMap = {};
  for (let index = 0; index < args.length; index += 1) {
    const option = args[index]!;
    if (!allowedOptions.includes(option)) {
      throw Object.assign(new Error(`Unknown ${command} argument '${option}'`), { code: "INVALID_ARGUMENTS" });
    }
    if (result[option] !== undefined) {
      throw Object.assign(new Error(`${option} may only be supplied once`), { code: "INVALID_ARGUMENTS" });
    }
    const value = args[index + 1];
    if (!value || value.startsWith("--")) {
      throw Object.assign(new Error(`${option} requires a value`), { code: "INVALID_ARGUMENTS" });
    }
    result[option] = value;
    index += 1;
  }
  return result;
}

function resolveCliPath(path: string, cwd: string): string {
  return isAbsolute(path) ? resolve(path) : resolve(cwd, path);
}

export interface ComposeCommandOptions {
  cwd?: string;
  storageRoot?: string;
}

export interface ComposeCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

async function loadAssetsManifest(path: string | undefined, cwd: string) {
  if (!path) return undefined;
  const absPath = isAbsolute(path) ? path : resolve(cwd, path);
  return parseCompileAssetManifest(JSON.parse(await readFile(absPath, "utf8")));
}

function pathsOverlap(left: string, right: string): boolean {
  const isWithin = (parent: string, candidate: string) => {
    const rel = relative(parent, candidate);
    return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
  };
  return isWithin(left, right) || isWithin(right, left);
}

async function canonicalizePathWithMissingSuffix(path: string): Promise<string> {
  let cursor = resolve(path);
  const missingSuffix: string[] = [];

  while (true) {
    try {
      const existingAncestor = await realpath(cursor);
      return resolve(existingAncestor, ...missingSuffix.reverse());
    } catch (error: unknown) {
      if (!isMissingPathError(error)) throw error;
      const parent = dirname(cursor);
      if (parent === cursor) throw error;
      missingSuffix.push(basename(cursor));
      cursor = parent;
    }
  }
}

function isMissingPathError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

export async function runComposeCommand(
  argv: readonly string[],
  options: ComposeCommandOptions = {},
): Promise<ComposeCommandResult> {
  const startedAt = Date.now();
  const cwd = options.cwd ?? process.cwd();
  const storageRootFlag = argv.indexOf("--storage-root");
  const storageRootValue = storageRootFlag >= 0 ? argv[storageRootFlag + 1] : undefined;
  const storageRoot = storageRootValue && !storageRootValue.startsWith("--")
    ? resolveCliPath(storageRootValue, cwd)
    : options.storageRoot
      ? resolveCliPath(options.storageRoot, cwd)
      : resolve(cwd, DEFAULT_METIS_STORAGE_DIR);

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

  async function withCompletionReport<T extends object>(
    data: T,
    status: RunStatus,
    store: FileAnalysisArtifactStore,
  ): Promise<T & { completion_report: CompletionReport }> {
    return {
      ...data,
      completion_report: await describeCompletion(status, store),
    };
  }

  async function lifecycleEnvironment(parsed: LifecycleOptionMap) {
    const trustedRoot = resolveCliPath(parsed["--storage-root"] ?? storageRoot, cwd);
    const analysisRoot = resolveCliPath(parsed["--out"] ?? join(trustedRoot, "composition"), cwd);
    const artifactStore = new FileAnalysisArtifactStore(analysisRoot);
    const trustedStorage = await qualifyTrustedGenerationStorageRoot(trustedRoot, artifactStore);
    return { trustedRoot, analysisRoot, artifactStore, trustedStorage };
  }

  function emitLifecycleSuccess(data: unknown, message: string): ComposeCommandResult {
    return isJson
      ? { exitCode: 0, stdout: emitJson("success", data), stderr: "" }
      : { exitCode: 0, stdout: `${message}\n`, stderr: "" };
  }

  if (!subcommand || subcommand === "--help" || subcommand === "-h") {
    const help = `Usage: ariadne metis compose <command> [options]

Run lifecycle:
  start --request <file> --out <analysis-root> [--json]
  status --run <id> [--out <analysis-root>] [--json]
  prepare --run <id> --stage S01|S02|S03|S04|S07|S08|S09 [--out <analysis-root>] [--json]
  show --request <request-id> [--out <analysis-root>] [--json]
  submit --run <id> --submission <file> [--out <analysis-root>] [--json]
  continue --run <id> [--assets-manifest <json>] [--out <analysis-root>] [--json]
  compile --run <id> [--assets-manifest <json>] [--out <analysis-root>] [--json]
  rebase --run <id> --base <generation> --expected-revision <revision> [--request <file>] [--out <analysis-root>] [--json]

Evidence and selection:
  trial-plan --plan <file> [--json]
  submit-receipts --run <id> --plan <file> --executions <file> [--qualitative <file>] [--out <analysis-root>] [--json]
  eval-summary --plan <file> --executions <file> [--qualitative <file>] [--json]
  verify-fidelity --run <id> --realizations <file> --semantic <file> --differential <file> [--json]
  workflow-proposal --proposal <file> [--json]

Approval and activation:
  policy --run <id> --policy <file> --expected-revision <revision> [--out <analysis-root>] [--storage-root <trusted-root>] [--json]
  seal --input <seal-input.json> [--out <analysis-root>] [--storage-root <trusted-root>] [--json]
  activate --generation <generation:id> --generation-root <path> --workspace-root <isolated-root> --expected-active <generation:id|none> [--git-policy <not-required|required>] [--out <analysis-root>] [--storage-root <trusted-root>] [--json]
  recover --activation <64-hex-id> --workspace-root <isolated-root> [--out <analysis-root>] [--storage-root <trusted-root>] [--json]
  rollback --target-generation <generation:id> --workspace-root <isolated-root> --expected-active <generation:id> [--git-policy <not-required|required>] [--out <analysis-root>] [--storage-root <trusted-root>] [--json]

Migration and replay:
  replay --request <file> --receipts <dir> --out <isolated-root> [--json]
  migrate inventory --legacy-root <path> --out <isolated-root> [--sources <pinned-source-list.json>] [--json]
  migrate import --legacy-root <path> --out <isolated-root> [--sources <pinned-source-list.json>] [--json]
  migrate assess --run <shadow-run-id> --out <isolated-root> [--review <json>] [--json]

Storage:
  [--storage-root <trusted-root>] overrides the default .ariadne/metis root for any command.
`;
    return { exitCode: 0, stdout: help, stderr: "" };
  }

  try {
    if (subcommand === "seal") {
      const parsed = parseLifecycleOptions(filteredArgs.slice(1), "seal", ["--input", "--out", "--storage-root"]);
      const inputPath = parsed["--input"];
      if (!inputPath) throw Object.assign(new Error("Missing required argument --input <seal-input.json>"), { code: "INVALID_ARGUMENTS" });
      const absInputPath = resolveCliPath(inputPath, cwd);
      let sealInputValue: unknown;
      try {
        sealInputValue = JSON.parse(await readFile(absInputPath, "utf8")) as unknown;
      } catch (error: unknown) {
        if (isMissingPathError(error)) {
          throw Object.assign(new Error(`Seal input file was not found: ${absInputPath}`), { code: "SEAL_INPUT_NOT_FOUND" });
        }
        throw error;
      }
      const parsedSealInput = SealGenerationInputSchema.parse(sealInputValue);
      const environment = await lifecycleEnvironment(parsed);
      const requestedGenerationRoot = resolveCliPath(parsedSealInput.generation_root, cwd);
      const generationRoot = await canonicalizePathWithMissingSuffix(requestedGenerationRoot);
      if (dirname(generationRoot) !== environment.trustedRoot) {
        throw Object.assign(new Error(`generation_root must be a direct child of trusted storage root '${environment.trustedRoot}' so sealing and activation use the same revocation registry`), { code: "INVALID_GENERATION_ROOT" });
      }
      const generationRootInfo = await lstat(generationRoot).catch((error: unknown) => {
        if (isMissingPathError(error)) return null;
        throw error;
      });
      if (generationRootInfo && (generationRootInfo.isSymbolicLink() || !generationRootInfo.isDirectory())) {
        throw Object.assign(new Error(`generation_root must be a regular directory or a not-yet-created directory: ${generationRoot}`), { code: "INVALID_GENERATION_ROOT" });
      }
      if (generationRootInfo && await realpath(generationRoot) !== generationRoot) {
        throw Object.assign(new Error(`generation_root must use its canonical path: ${generationRoot}`), { code: "INVALID_GENERATION_ROOT" });
      }
      const sealInput: SealGenerationInput = {
        ...parsedSealInput,
        candidate_manifest: resolveCliPath(parsedSealInput.candidate_manifest, cwd),
        snapshot_root: resolveCliPath(parsedSealInput.snapshot_root, cwd),
        generation_root: generationRoot,
      };
      const approvedGeneration = await sealGeneration(sealInput, environment.artifactStore);
      return emitLifecycleSuccess(approvedGeneration,
        `Approved generation sealed: ${approvedGeneration.generation_id}\nDigest: ${approvedGeneration.generation_digest}\n`);
    }

    if (subcommand === "activate") {
      const parsed = parseLifecycleOptions(filteredArgs.slice(1), "activate", [
        "--generation", "--generation-root", "--workspace-root", "--expected-active", "--git-policy", "--out", "--storage-root",
      ]);
      const generationIdValue = parsed["--generation"];
      const generationRootValue = parsed["--generation-root"];
      const workspaceRootValue = parsed["--workspace-root"];
      const expectedActiveValue = parsed["--expected-active"];
      if (!generationIdValue) throw Object.assign(new Error("Missing required argument --generation <generation:id>"), { code: "INVALID_ARGUMENTS" });
      if (!generationRootValue) throw Object.assign(new Error("Missing required argument --generation-root <path>"), { code: "INVALID_ARGUMENTS" });
      if (!workspaceRootValue) throw Object.assign(new Error("Missing required argument --workspace-root <isolated-root>"), { code: "INVALID_ARGUMENTS" });
      if (!expectedActiveValue) throw Object.assign(new Error("Missing required argument --expected-active <generation:id|none>"), { code: "INVALID_ARGUMENTS" });
      const generationId = GenerationIdSchema.parse(generationIdValue);
      const expectedActive = ExpectedActiveSchema.parse(expectedActiveValue);
      const gitPolicy = ActivationGitPolicySchema.parse(parsed["--git-policy"] ?? "not-required");
      const generationRoot = resolveCliPath(generationRootValue, cwd);
      const workspaceRoot = resolveCliPath(workspaceRootValue, cwd);
      const environment = await lifecycleEnvironment(parsed);
      const filesystem = await qualifyActivationFilesystem(workspaceRoot);
      let plan: ActivationPlan;
      try {
        plan = await planActivation({
          generation_id: generationId,
          generation_root: generationRoot,
          workspace_root: workspaceRoot,
          expected_active: expectedActive === "none" ? null : expectedActive,
          filesystem,
          storage: environment.trustedStorage,
          git_policy: gitPolicy,
        });
      } catch (error: unknown) {
        const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
        if (isMissingPathError(error) || code === "MISSING_GENERATION_FILE" || code === "APPROVED_GENERATION_UNAVAILABLE") {
          throw Object.assign(new Error(`Approved generation '${generationId}' was not found or is incomplete under '${generationRoot}'. Seal a complete candidate first; no active view was changed.`), { code: "APPROVED_GENERATION_NOT_FOUND" });
        }
        throw error;
      }
      let receipt: ActivationReceipt;
      try {
        receipt = await activateGeneration(plan, filesystem, environment.trustedStorage);
      } catch (error: unknown) {
        if (error instanceof GenerationActivationError && error.committed && error.activation_id) {
          const recoveryCommand = `ariadne metis compose recover --activation ${error.activation_id} --workspace-root ${JSON.stringify(workspaceRoot)} --out ${JSON.stringify(environment.analysisRoot)} --storage-root ${JSON.stringify(environment.trustedRoot)}`;
          Object.assign(error, { recovery_command: recoveryCommand });
        }
        throw error;
      }
      return emitLifecycleSuccess(receipt,
        `Generation activated: ${receipt.active_generation_id}\nActivation: ${receipt.activation_id}\n`);
    }

    if (subcommand === "recover") {
      const parsed = parseLifecycleOptions(filteredArgs.slice(1), "recover", ["--activation", "--workspace-root", "--out", "--storage-root"]);
      const activationIdValue = parsed["--activation"];
      const workspaceRootValue = parsed["--workspace-root"];
      if (!activationIdValue) throw Object.assign(new Error("Missing required argument --activation <64-hex-id>"), { code: "INVALID_ARGUMENTS" });
      if (!workspaceRootValue) throw Object.assign(new Error("Missing required argument --workspace-root <isolated-root>"), { code: "INVALID_ARGUMENTS" });
      const activationId = LifecycleDigestSchema.parse(activationIdValue);
      const workspaceRoot = resolveCliPath(workspaceRootValue, cwd);
      const environment = await lifecycleEnvironment(parsed);
      const filesystem = await qualifyActivationFilesystem(workspaceRoot);
      let receipt: ActivationReceipt;
      try {
        receipt = await recoverActivation({ workspace_root: workspaceRoot, activation_id: activationId }, filesystem, environment.trustedStorage);
      } catch (error: unknown) {
        if (isMissingPathError(error)) {
          throw Object.assign(new Error(`Activation intent '${activationId}' was not found in '${workspaceRoot}'. Check the activation ID and workspace; the command did not create a new activation.`), { code: "ACTIVATION_INTENT_NOT_FOUND" });
        }
        throw error;
      }
      return emitLifecycleSuccess(receipt,
        `Activation recovered: ${receipt.active_generation_id}\nActivation: ${receipt.activation_id}\n`);
    }

    if (subcommand === "rollback") {
      const parsed = parseLifecycleOptions(filteredArgs.slice(1), "rollback", [
        "--target-generation", "--workspace-root", "--expected-active", "--git-policy", "--out", "--storage-root",
      ]);
      const targetGenerationIdValue = parsed["--target-generation"];
      const workspaceRootValue = parsed["--workspace-root"];
      const expectedActiveValue = parsed["--expected-active"];
      if (!targetGenerationIdValue) throw Object.assign(new Error("Missing required argument --target-generation <generation:id>"), { code: "INVALID_ARGUMENTS" });
      if (!workspaceRootValue) throw Object.assign(new Error("Missing required argument --workspace-root <isolated-root>"), { code: "INVALID_ARGUMENTS" });
      if (!expectedActiveValue) throw Object.assign(new Error("Missing required argument --expected-active <generation:id>"), { code: "INVALID_ARGUMENTS" });
      const targetGenerationId = GenerationIdSchema.parse(targetGenerationIdValue);
      const expectedActive = GenerationIdSchema.parse(expectedActiveValue);
      const gitPolicy = ActivationGitPolicySchema.parse(parsed["--git-policy"] ?? "not-required");
      const workspaceRoot = resolveCliPath(workspaceRootValue, cwd);
      const environment = await lifecycleEnvironment(parsed);
      const filesystem = await qualifyActivationFilesystem(workspaceRoot);
      let receipt: ActivationReceipt;
      try {
        receipt = await rollbackGeneration({
          target_generation_id: targetGenerationId,
          workspace_root: workspaceRoot,
          expected_active: expectedActive,
          filesystem,
          storage: environment.trustedStorage,
          git_policy: gitPolicy,
        });
      } catch (error: unknown) {
        const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
        if (isMissingPathError(error) || code === "MISSING_MATERIALIZED_GENERATION") {
          throw Object.assign(new Error(`Rollback target '${targetGenerationId}' is not a retained approved generation. Activate and retain it before rollback; the active view was not changed.`), { code: "ROLLBACK_TARGET_NOT_RETAINED" });
        }
        throw error;
      }
      return emitLifecycleSuccess(receipt,
        `Generation rolled back to: ${receipt.active_generation_id}\nActivation: ${receipt.activation_id}\n`);
    }

    if (subcommand === "replay") {
      let requestPath: string | undefined;
      let receiptsDir: string | undefined;
      let outDir: string | undefined;

      for (let i = 1; i < filteredArgs.length; i++) {
        if (filteredArgs[i] === "--request" && i + 1 < filteredArgs.length) {
          requestPath = filteredArgs[++i];
        } else if (filteredArgs[i] === "--receipts" && i + 1 < filteredArgs.length) {
          receiptsDir = filteredArgs[++i];
        } else if (filteredArgs[i] === "--out" && i + 1 < filteredArgs.length) {
          outDir = filteredArgs[++i];
        }
      }

      if (!requestPath) throw new Error("Missing required argument --request <file>");
      if (!receiptsDir) throw new Error("Missing required argument --receipts <dir>");
      if (!outDir) throw new Error("Missing required argument --out <isolated-root>");

      const absRequestPath = isAbsolute(requestPath) ? requestPath : resolve(cwd, requestPath);
      const absReceiptsDir = isAbsolute(receiptsDir) ? receiptsDir : resolve(cwd, receiptsDir);
      const absOutDir = isAbsolute(outDir) ? outDir : resolve(cwd, outDir);
      const [canonicalRequestPath, canonicalReceiptsDir, canonicalOutDir] = await Promise.all([
        canonicalizePathWithMissingSuffix(absRequestPath),
        canonicalizePathWithMissingSuffix(absReceiptsDir),
        canonicalizePathWithMissingSuffix(absOutDir),
      ]);
      if (pathsOverlap(canonicalOutDir, canonicalReceiptsDir) || pathsOverlap(canonicalOutDir, canonicalRequestPath)) {
        throw Object.assign(new Error("Replay output must be isolated from the request file and receipts store"), { code: "NON_ISOLATED_REPLAY_OUTPUT" });
      }
      try {
        await lstat(absOutDir);
        throw Object.assign(new Error(`Replay output already exists: ${absOutDir}`), { code: "REPLAY_OUTPUT_EXISTS" });
      } catch (error: unknown) {
        if (!isMissingPathError(error)) throw error;
      }

      const request = ComposeRequestInputSchema.parse(JSON.parse(await readFile(absRequestPath, "utf8")) as unknown);
      const receiptsStore = new FileAnalysisArtifactStore(absReceiptsDir);
      const replayManifest = await replayAcceptedComposition(request, receiptsStore);

      // Do not create the output tree until every request, receipt, and CAS dependency has validated.
      await mkdir(dirname(absOutDir), { recursive: true });
      const canonicalOutParent = await realpath(dirname(absOutDir));
      const finalCanonicalOutDir = resolve(canonicalOutParent, basename(absOutDir));
      if (pathsOverlap(finalCanonicalOutDir, canonicalReceiptsDir) || pathsOverlap(finalCanonicalOutDir, canonicalRequestPath)) {
        throw Object.assign(new Error("Replay output must be isolated from the request file and receipts store"), { code: "NON_ISOLATED_REPLAY_OUTPUT" });
      }
      await mkdir(absOutDir, { recursive: false });
      const manifestPath = resolve(absOutDir, "replay-manifest.json");
      await writeFile(manifestPath, `${JSON.stringify(replayManifest, null, 2)}\n`, { encoding: "utf8", flag: "wx" });

      const result = { ...replayManifest, output: { manifest_path: manifestPath } };
      if (isJson) {
        return { exitCode: 0, stdout: emitJson("success", result), stderr: "" };
      }
      return {
        exitCode: 0,
        stdout: `Accepted closure replayed: ${replayManifest.run.run_id} (${replayManifest.run.run_revision})\nSemantic and host evidence reused; no new model or host run performed.\nManifest: ${manifestPath}\n`,
        stderr: "",
      };
    }

    if (subcommand === "migrate") {
      const operation = filteredArgs[1];
      if (operation !== "inventory" && operation !== "import" && operation !== "assess") {
        throw new Error("Usage: compose migrate inventory|import --legacy-root <path> --out <isolated-root>, or migrate assess --run <id> --out <isolated-root> [--review <json>]");
      }
      let legacyRoot: string | undefined;
      let outDir: string | undefined;
      let shadowRun: string | undefined;
      let reviewPath: string | undefined;
      let sourceScopePath: string | undefined;
      for (let i = 2; i < filteredArgs.length; i += 1) {
        if (filteredArgs[i] === "--legacy-root" && i + 1 < filteredArgs.length) {
          legacyRoot = filteredArgs[++i];
        } else if (filteredArgs[i] === "--out" && i + 1 < filteredArgs.length) {
          outDir = filteredArgs[++i];
        } else if (filteredArgs[i] === "--run" && i + 1 < filteredArgs.length) {
          shadowRun = filteredArgs[++i];
        } else if (filteredArgs[i] === "--review" && i + 1 < filteredArgs.length) {
          reviewPath = filteredArgs[++i];
        } else if (filteredArgs[i] === "--sources" && i + 1 < filteredArgs.length) {
          sourceScopePath = filteredArgs[++i];
        } else {
          throw new Error(`Unknown or incomplete migration argument '${filteredArgs[i]}'`);
        }
      }
      if (!outDir) throw new Error("Missing required argument --out <isolated-root>");
      const absOutDir = isAbsolute(outDir) ? outDir : resolve(cwd, outDir);
      if (operation === "assess") {
        if (!shadowRun) throw new Error("Missing required argument --run <shadow-run-id>");
        if (legacyRoot || sourceScopePath) throw new Error("Migration assessment reads the preserved inventory; --legacy-root and --sources are not accepted");
        const submission: unknown = reviewPath ? JSON.parse(await readFile(resolve(cwd, reviewPath), "utf8")) : undefined;
        const result = await assessLegacyMigration({ out: absOutDir, run_id: shadowRun, ...(submission === undefined ? {} : { submission }) });
        return { exitCode: 0, stdout: isJson ? emitJson("success", result) : `Migration ${result.migration_id}: ${result.state}\nPending review keys: ${result.pending_review_keys.length}\n${result.blocking_reasons.join("\n")}\n`, stderr: "" };
      }
      if (!legacyRoot) throw new Error("Missing required argument --legacy-root <path>");
      if (shadowRun || reviewPath) throw new Error("--run and --review apply only to migrate assess");
      const absLegacyRoot = isAbsolute(legacyRoot) ? legacyRoot : resolve(cwd, legacyRoot);
      const sourceScope: unknown = sourceScopePath ? JSON.parse(await readFile(resolve(cwd, sourceScopePath), "utf8")) : undefined;
      const migrationInput = { legacy_root: absLegacyRoot, out: absOutDir, ...(sourceScope === undefined ? {} : { source_scope: sourceScope }) };
      const result = operation === "inventory"
        ? await inventoryLegacyState(migrationInput)
        : await importLegacyState(migrationInput);
      if (isJson) return { exitCode: 0, stdout: emitJson("success", result), stderr: "" };
      return {
        exitCode: 0,
        stdout: `Legacy state ${operation === "inventory" ? "inventoried" : "imported as a shadow proposal"}: ${result.migration_id}\nState: ${result.state}\nBackup: ${absOutDir}/legacy-backup\nPending repairs/judgments/evidence: ${result.pending_obligations.length}\n`,
        stderr: "",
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
      const request = ComposeRequestInputSchema.parse(JSON.parse(requestContent) as unknown);
      request.out_dir = absOutDir;

      const store = new FileAnalysisArtifactStore(absOutDir);
      const runStatus = await startComposition(request, store, { storageRoot });
      const statusWithCompletion = await withCompletionReport(runStatus, runStatus, store);

      if (isJson) {
        return {
          exitCode: 0,
          stdout: emitJson("success", statusWithCompletion),
          stderr: "",
        };
      }

      return {
        exitCode: 0,
        stdout: `Composition run initialized: ${runStatus.run_id}\nStage: ${runStatus.stage}\nStatus: ${runStatus.status}\nPending obligations: ${runStatus.pending_obligations.length}\n`,
        stderr: "",
      };
    }

    if (subcommand === "policy") {
      const parsed = parseLifecycleOptions(filteredArgs.slice(1), "policy", ["--run", "--policy", "--expected-revision", "--out", "--storage-root"]);
      const runId = parsed["--run"];
      const policyPath = parsed["--policy"];
      const expectedRevision = parsed["--expected-revision"];
      if (!runId) throw Object.assign(new Error("Missing required argument --run <id>"), { code: "INVALID_ARGUMENTS" });
      if (!policyPath) throw Object.assign(new Error("Missing required argument --policy <file>"), { code: "INVALID_ARGUMENTS" });
      if (!expectedRevision) throw Object.assign(new Error("Missing required argument --expected-revision <revision>"), { code: "INVALID_ARGUMENTS" });

      const absPolicyPath = resolveCliPath(policyPath, cwd);
      const policyValue = JSON.parse(await readFile(absPolicyPath, "utf8")) as unknown;
      const analysisRoot = resolveCliPath(parsed["--out"] ?? join(resolveCliPath(parsed["--storage-root"] ?? storageRoot, cwd), "composition"), cwd);
      const store = new FileAnalysisArtifactStore(analysisRoot);
      const updated = await updateCompositionApprovalPolicy(runId, policyValue, store, { expected_run_revision: expectedRevision });
      const statusWithCompletion = await withCompletionReport(updated, updated, store);
      return emitLifecycleSuccess(statusWithCompletion, `Approval policy pinned for run ${updated.run_id} at ${updated.run_revision}`);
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

      const absOutDir = outDir ? (isAbsolute(outDir) ? outDir : resolve(cwd, outDir)) : resolve(cwd, DEFAULT_METIS_STORAGE_DIR, "composition");
      const store = new FileAnalysisArtifactStore(absOutDir);
      const runStatus = await getCompositionStatus(runId, store);
      const statusWithCompletion = await withCompletionReport(runStatus, runStatus, store);

      if (isJson) {
        return {
          exitCode: 0,
          stdout: emitJson("success", statusWithCompletion),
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
      let expectedRevision: string | undefined;
      let requestPath: string | undefined;
      let outDir: string | undefined;

      for (let i = 1; i < filteredArgs.length; i++) {
        if (filteredArgs[i] === "--run" && i + 1 < filteredArgs.length) {
          runId = filteredArgs[++i];
        } else if (filteredArgs[i] === "--base" && i + 1 < filteredArgs.length) {
          baseGeneration = filteredArgs[++i];
        } else if (filteredArgs[i] === "--expected-revision" && i + 1 < filteredArgs.length) {
          expectedRevision = filteredArgs[++i];
        } else if (filteredArgs[i] === "--request" && i + 1 < filteredArgs.length) {
          requestPath = filteredArgs[++i];
        } else if (filteredArgs[i] === "--out" && i + 1 < filteredArgs.length) {
          outDir = filteredArgs[++i];
        }
      }

      if (!runId) throw new Error("Missing required argument --run <id>");
      if (baseGeneration === undefined) throw new Error("Missing required argument --base <generation>");
      if (!expectedRevision) throw new Error("Missing required argument --expected-revision <revision>");

      const absOutDir = outDir ? (isAbsolute(outDir) ? outDir : resolve(cwd, outDir)) : resolve(cwd, DEFAULT_METIS_STORAGE_DIR, "composition");
      const store = new FileAnalysisArtifactStore(absOutDir);
      let request: ComposeRequest | undefined;
      if (requestPath) {
        const absRequest = isAbsolute(requestPath) ? requestPath : resolve(cwd, requestPath);
        request = ComposeRequestInputSchema.parse(JSON.parse(await readFile(absRequest, "utf8")) as unknown);
        request.out_dir = absOutDir;
      }
      const runStatus = await rebaseComposition(runId, {
        expected_run_revision: expectedRevision,
        base_generation: baseGeneration,
        request,
        storageRoot,
      }, store);
      const statusWithCompletion = await withCompletionReport(runStatus, runStatus, store);

      if (isJson) {
        return { exitCode: 0, stdout: emitJson("success", statusWithCompletion), stderr: "" };
      }
      return {
        exitCode: 0,
        stdout: `Rebased run: ${runStatus.run_id}\nFrom: ${runStatus.rebase?.from_run_id ?? runId}\nRevision: ${runStatus.run_revision}\nStage: ${runStatus.stage}\nStatus: ${runStatus.status}\n`,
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

      const absOutDir = outDir ? (isAbsolute(outDir) ? outDir : resolve(cwd, outDir)) : resolve(cwd, DEFAULT_METIS_STORAGE_DIR, "composition");
      const store = new FileAnalysisArtifactStore(absOutDir);
      const workSet = await prepareStage(runId, StageIdInputSchema.parse(stage), store, { storageRoot });
      const status = await getCompositionStatus(runId, store);
      const workSetWithCompletion = await withCompletionReport(workSet, status, store);

      if (isJson) {
        return {
          exitCode: 0,
          stdout: emitJson("success", workSetWithCompletion),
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

      const absOutDir = outDir ? (isAbsolute(outDir) ? outDir : resolve(cwd, outDir)) : resolve(cwd, DEFAULT_METIS_STORAGE_DIR, "composition");
      const store = new FileAnalysisArtifactStore(absOutDir);
      const pageResult = await showWorkRequest(requestId, store, page);
      const status = await getCompositionStatus(pageResult.request.run_id, store);
      const pageResultWithCompletion = await withCompletionReport(pageResult, status, store);

      if (isJson) {
        return {
          exitCode: 0,
          stdout: emitJson("success", pageResultWithCompletion),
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
      const absOutDir = outDir ? (isAbsolute(outDir) ? outDir : resolve(cwd, outDir)) : resolve(cwd, DEFAULT_METIS_STORAGE_DIR, "composition");

      const subContent = await readFile(absSubmission, "utf8");
      const submission = WorkSubmissionSchema.parse(JSON.parse(subContent) as unknown);

      const store = new FileAnalysisArtifactStore(absOutDir);
      const submitResult = await submitStage(runId, submission, store);
      const status = await getCompositionStatus(runId, store);
      const submitResultWithCompletion = await withCompletionReport(submitResult, status, store);

      if (isJson) {
        return {
          exitCode: 0,
          stdout: emitJson("success", submitResultWithCompletion),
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
      let assetsManifestPath: string | undefined;

      for (let i = 1; i < filteredArgs.length; i++) {
        if (filteredArgs[i] === "--run" && i + 1 < filteredArgs.length) {
          runId = filteredArgs[++i];
        } else if (filteredArgs[i] === "--out" && i + 1 < filteredArgs.length) {
          outDir = filteredArgs[++i];
        } else if (filteredArgs[i] === "--assets-manifest" && i + 1 < filteredArgs.length) {
          assetsManifestPath = filteredArgs[++i];
        } else if (filteredArgs[i] === "--assets-manifest") {
          throw new Error("Missing required argument --assets-manifest <json>");
        }
      }

      if (!runId) throw new Error("Missing required argument --run <id>");

      const absOutDir = outDir ? (isAbsolute(outDir) ? outDir : resolve(cwd, outDir)) : resolve(cwd, DEFAULT_METIS_STORAGE_DIR, "composition");
      const store = new FileAnalysisArtifactStore(absOutDir);
      let status = await getCompositionStatus(runId, store);
      const assets = await loadAssetsManifest(assetsManifestPath, cwd);
      if (status.stage_roots.S04 && (!status.stage_roots.S05_bundles || assetsManifestPath)) {
        const bundleRes = await compileSharedBundles(status, store, { assets });
        status = bundleRes.updatedStatus;
      }
      const runStatus = await continueComposition(status, store);
      const statusWithCompletion = await withCompletionReport(runStatus, runStatus, store);

      if (isJson) {
        return {
          exitCode: 0,
          stdout: emitJson("success", statusWithCompletion),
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
      let assetsManifestPath: string | undefined;

      for (let i = 1; i < filteredArgs.length; i++) {
        if (filteredArgs[i] === "--run" && i + 1 < filteredArgs.length) {
          runId = filteredArgs[++i];
        } else if (filteredArgs[i] === "--out" && i + 1 < filteredArgs.length) {
          outDir = filteredArgs[++i];
        } else if (filteredArgs[i] === "--assets-manifest" && i + 1 < filteredArgs.length) {
          assetsManifestPath = filteredArgs[++i];
        } else if (filteredArgs[i] === "--assets-manifest") {
          throw new Error("Missing required argument --assets-manifest <json>");
        }
      }

      if (!runId) throw new Error("Missing required argument --run <id>");

      const absOutDir = outDir ? (isAbsolute(outDir) ? outDir : resolve(cwd, outDir)) : resolve(cwd, DEFAULT_METIS_STORAGE_DIR, "composition");
      const store = new FileAnalysisArtifactStore(absOutDir);
      let runStatus = await getCompositionStatus(runId, store);
      let bundleSet: any;
      const assets = await loadAssetsManifest(assetsManifestPath, cwd);

      if (!runStatus.stage_roots.S05_bundles || assetsManifestPath) {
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
      const resultWithCompletion = await withCompletionReport(result, runStatus, store);

      if (isJson) {
        return {
          exitCode: 0,
          stdout: emitJson("success", resultWithCompletion),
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

      const absOutDir = outDir ? (isAbsolute(outDir) ? outDir : resolve(cwd, outDir)) : resolve(cwd, DEFAULT_METIS_STORAGE_DIR, "composition");
      const store = new FileAnalysisArtifactStore(absOutDir);
      const runStatus = await getCompositionStatus(runId, store);
      const submitRes = await submitTrialReceipts(runId, plan, execs, store, {
        expected_run_revision: runStatus.run_revision,
        qualitative: qual,
      });
      const updatedStatus = await getCompositionStatus(runId, store);
      const submitResWithCompletion = await withCompletionReport(submitRes, updatedStatus, store);

      if (isJson) {
        return {
          exitCode: 0,
          stdout: emitJson("success", submitResWithCompletion),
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
        artifact_role: "workflow_proposal",
        accepted: false,
        run_complete: false,
        proposal_status: "awaiting_coordinator_submission",
        pending_obligations: [
          "Submit this candidate as a current S07 WorkSubmission through the composition coordinator.",
          "Host-execution receipts and comparative evaluation are required before workflow selection or activation.",
        ],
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
    let message = err instanceof Error ? err.message : String(err);
    const errorCode = typeof err === "object" && err !== null && "code" in err ? err.code : undefined;
    const code = typeof errorCode === "string" ? errorCode : err instanceof ZodError ? "INVALID_ARGUMENTS" : err instanceof SyntaxError ? "INVALID_JSON_INPUT" : "COMPOSE_ERROR";
    if (err instanceof ZodError) {
      message = err.issues.map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`).join("; ");
    } else if (err instanceof SyntaxError) {
      message = `Input file contains invalid JSON: ${err.message}`;
    }
    let errorData: unknown = null;
    if (err instanceof GenerationActivationError) {
      errorData = {
        committed: err.committed,
        activation_id: err.activation_id ?? null,
        active_generation_id: err.active_generation_id ?? null,
        intent_path: err.intent_path ?? null,
      };
      if (err.committed && err.activation_id && err.intent_path) {
        const workspaceRoot = dirname(dirname(dirname(err.intent_path)));
        const recoveryCommandValue = "recovery_command" in err ? err.recovery_command : undefined;
        const recoveryCommand = typeof recoveryCommandValue === "string"
          ? recoveryCommandValue
          : `ariadne metis compose recover --activation ${err.activation_id} --workspace-root ${JSON.stringify(workspaceRoot)} [--out <analysis-root>] [--storage-root <trusted-root>]`;
        message += ` Recovery is required for the committed active view; run: ${recoveryCommand}`;
        errorData = { ...(errorData as Record<string, unknown>), recovery_command: recoveryCommand };
      }
    }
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
    } else if (
      code === "UNSUPPORTED_ACTIVATION_PROFILE" ||
      code === "UNSUPPORTED_ACTIVATION_FILESYSTEM" ||
      code === "ACTIVATION_COMMITTED_AUDIT_PENDING"
    ) {
      exitCode = 5;
    } else if (
      code === "ACTIVATION_BASE_CHANGED" ||
      code === "ROLLBACK_TARGET_ALREADY_ACTIVE" ||
      code === "ROLLBACK_TARGET_NOT_RETAINED"
    ) {
      exitCode = 4;
    }

    if (isJson) {
      return {
        exitCode,
        stdout: emitJson("error", errorData, [{ code, message }]),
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
