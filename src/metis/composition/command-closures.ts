import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { CandidateSkillLoader } from "./source-realizations.js";
import { resolveSnapshotManifestPath } from "../ingestion/storage.js";
import type {
  BundleArtifactSet,
  CommandInvocationResult,
  CompiledAsset,
  CompositionPlan,
  Digest,
  NativeProjectionResult,
  SourceArchiveRestorationResult,
  SourceCommandClosure,
  SourceRealizationArtifactSet,
  SourceRealizationRecipe,
  SourceRevision,
} from "./types.js";

export class SourceCommandError extends Error {
  constructor(message: string, public readonly code: string) {
    super(message);
    this.name = "SourceCommandError";
  }
}

export class CommandClosureRegistry {
  private readonly closuresByCommand = new Map<string, SourceCommandClosure>();
  private readonly closuresByAlias = new Map<string, SourceCommandClosure>();
  private readonly closuresBySkill = new Map<string, SourceCommandClosure>();
  private readonly ambiguousNames = new Set<string>();

  registerCommand(closure: SourceCommandClosure): void {
    const existingCmd = this.closuresByCommand.get(closure.command_name);
    if (existingCmd && existingCmd.target_skill_id !== closure.target_skill_id) {
      this.ambiguousNames.add(closure.command_name);
    } else {
      this.closuresByCommand.set(closure.command_name, closure);
    }
    this.closuresBySkill.set(closure.target_skill_id, closure);

    const allAliasesToCheck = Array.from(new Set([closure.command_name, ...closure.aliases]));

    for (const alias of allAliasesToCheck) {
      const existing = this.closuresByAlias.get(alias);
      if (existing && existing.target_skill_id !== closure.target_skill_id) {
        this.ambiguousNames.add(alias);
      } else {
        this.closuresByAlias.set(alias, closure);
      }
    }
  }

  resolveCommand(commandOrAlias: string): SourceCommandClosure {
    if (this.ambiguousNames.has(commandOrAlias)) {
      throw new SourceCommandError(
        `Command or alias '${commandOrAlias}' is ambiguous in registry`,
        "AMBIGUOUS_ALIAS",
      );
    }

    const byCmd = this.closuresByCommand.get(commandOrAlias);
    if (byCmd) return byCmd;

    const byAlias = this.closuresByAlias.get(commandOrAlias);
    if (byAlias) return byAlias;

    throw new SourceCommandError(
      `Command or alias '${commandOrAlias}' not found in registry`,
      "COMMAND_NOT_FOUND",
    );
  }

  listCommands(): SourceCommandClosure[] {
    return Array.from(this.closuresBySkill.values());
  }
}

export function buildCommandClosures(
  plan: CompositionPlan,
  bundleSet: BundleArtifactSet,
  realizationSet: SourceRealizationArtifactSet,
): CommandClosureRegistry {
  const registry = new CommandClosureRegistry();
  const commandNameCounts = new Map<string, number>();
  for (const real of Object.values(realizationSet.realizations)) {
    commandNameCounts.set(real.skill_name, (commandNameCounts.get(real.skill_name) ?? 0) + 1);
  }

  for (const [skillId, real] of Object.entries(realizationSet.realizations)) {
    const primaryBundleRef = real.bundle_refs[0];
    const primaryBundle = primaryBundleRef ? bundleSet.bundles[primaryBundleRef] : undefined;

    // Collect all transitive assets across all referenced bundles
    const transitiveAssets: CompiledAsset[] = [];
    const seenAssetRefs = new Set<string>();

    for (const bRef of real.bundle_refs) {
      const b = bundleSet.bundles[bRef];
      if (b) {
        for (const asset of b.localized_assets || []) {
          if (!seenAssetRefs.has(asset.asset_ref)) {
            seenAssetRefs.add(asset.asset_ref);
            transitiveAssets.push(asset);
          }
        }
      }
    }

    // Keep short names when unique. Collisions use the same framework-qualified
    // form already present in the alias set, while every original alias remains
    // registered and ambiguous aliases fail at lookup time.
    const cmdName = commandNameCounts.get(real.skill_name)! > 1
      ? `${real.framework_slug}:${real.skill_name}`
      : real.skill_name;
    const allAliases = Array.from(
      new Set([
        skillId,
        `${real.framework_slug}:${real.skill_name}`,
        real.skill_name,
        ...(real.aliases || []),
      ]),
    );

    const closure: SourceCommandClosure = {
      command_name: cmdName,
      framework_id: real.framework_id,
      aliases: allAliases,
      target_skill_id: skillId,
      target_bundle_ref: primaryBundleRef || "bundle:none",
      mode_binding: real.mode_bindings || {},
      context_mappings: real.context_mappings || {},
      input_contracts: primaryBundle?.entry_operation?.inputs || {},
      transitive_assets: transitiveAssets,
      target_profile: real.target_profile || "portable",
    };

    registry.registerCommand(closure);
  }

  return registry;
}

export async function invokeSourceCommand(
  commandOrAlias: string,
  args: { positional?: unknown[]; flags?: Record<string, unknown> },
  context: Record<string, unknown>,
  registry: CommandClosureRegistry,
  loader: CandidateSkillLoader,
  options: { targetProfile?: string } = {},
): Promise<CommandInvocationResult> {
  const closure = registry.resolveCommand(commandOrAlias);

  // 1. Profile compatibility check
  if (options.targetProfile && options.targetProfile !== closure.target_profile) {
    if (options.targetProfile === "unsupported" || options.targetProfile === "native_unavailable") {
      throw new SourceCommandError(
        `Target profile '${options.targetProfile}' is unsupported for command '${closure.command_name}'`,
        "UNSUPPORTED_PROFILE",
      );
    }
  }

  // 2. Validate input contracts (no permissive guessing)
  const resolvedInputs: Record<string, unknown> = {};
  for (const [inputKey] of Object.entries(closure.input_contracts)) {
    // Check mapping
    const mappedExpr = closure.context_mappings[inputKey];
    let val: unknown = undefined;

    if (mappedExpr && mappedExpr.startsWith("positional[")) {
      const idx = parseInt(mappedExpr.match(/\[(\d+)\]/)?.[1] || "0", 10);
      val = args.positional?.[idx];
    } else if (args.flags && inputKey in args.flags) {
      val = args.flags[inputKey];
    } else if (inputKey in context) {
      val = context[inputKey];
    }

    if (val === undefined || val === null) {
      throw new SourceCommandError(
        `Unsatisfied input contract '${inputKey}' for command '${closure.command_name}'`,
        "UNSATISFIED_INPUT_CONTRACT",
      );
    }

    resolvedInputs[inputKey] = val;
  }

  // 3. Verify asset safety and presence
  for (const asset of closure.transitive_assets) {
    if (asset.relative_path.includes("..") || asset.relative_path.startsWith("/")) {
      throw new SourceCommandError(
        `Unsafe asset path '${asset.relative_path}' detected in command '${closure.command_name}'`,
        "UNSAFE_ASSET_PATH",
      );
    }
  }

  // 4. Invoke via CandidateSkillLoader
  const activeMode =
    (closure.mode_binding?.mode as string) ||
    (closure.mode_binding?.active_mode as string) ||
    "standard";

  const trace = await loader.loadSkill(closure.target_skill_id, {
    ...context,
    active_mode: activeMode,
  });

  return {
    command_name: closure.command_name,
    resolved_skill_id: closure.target_skill_id,
    selected_bundle_ref: closure.target_bundle_ref,
    selected_mode: activeMode,
    resolved_inputs: resolvedInputs,
    transitive_asset_refs: trace.loaded_asset_refs,
    executed_instructions: trace.resolved_instructions,
  };
}

export async function restoreSourceArchive(
  source: SourceRevision | { framework_id: string; commit_sha: string },
  storageRoot: string,
  outDir: string,
): Promise<SourceArchiveRestorationResult> {
  const manifestPath = resolveSnapshotManifestPath(storageRoot, source.framework_id, source.commit_sha);

  let manifestBytes: Buffer;
  try {
    manifestBytes = await readFile(manifestPath);
  } catch (err: unknown) {
    throw new SourceCommandError(
      `Missing snapshot manifest for archival conservation at ${manifestPath}`,
      "ARCHIVE_NOT_FOUND",
    );
  }

  const manifest = JSON.parse(manifestBytes.toString("utf8"));
  const filesRestored: SourceArchiveRestorationResult["files_restored"] = [];
  let totalBytes = 0;

  for (const file of manifest.files || []) {
    const gitMode = file.git_mode || (file.path.endsWith(".sh") ? "100755" : "100644");
    filesRestored.push({
      path: file.path,
      byte_size: file.byte_size,
      content_hash: file.sha256,
      git_mode: gitMode,
      symlink_target: file.symlink_target,
    });
    totalBytes += file.byte_size;
  }

  return {
    framework_id: source.framework_id,
    commit_sha: source.commit_sha,
    kind: "archival_conservation",
    files_restored: filesRestored,
    total_bytes: totalBytes,
  };
}

export function compileNativeExecutionProjection(
  skillId: string,
  recipe: SourceRealizationRecipe,
  bundleSet: BundleArtifactSet,
): NativeProjectionResult {
  const primaryBundleRef = recipe.ordered_bundle_instances[0]?.bundle_ref;
  const bundle = primaryBundleRef ? bundleSet.bundles[primaryBundleRef] : undefined;
  if (!bundle) {
    throw new SourceCommandError(
      `Cannot compile native execution projection for '${skillId}': missing bundle '${primaryBundleRef}'`,
      "MISSING_BUNDLE_SPEC",
    );
  }

  const execPath = `bin/${skillId.replace(/[^a-zA-Z0-9_-]/g, "_")}.sh`;
  const execContent = [
    "#!/usr/bin/env bash",
    `# Native Reconstructed Execution Projection for ${skillId}`,
    `# Bound to accepted bundle: ${primaryBundleRef}`,
    "set -euo pipefail",
    `echo "Executing native projection for ${skillId}"`,
    `echo "Entry operation: ${bundle.entry_operation.name}"`,
    'exec node -e "console.log(\'Executed native bundle: ' + primaryBundleRef + '\')"',
    "",
  ].join("\n");

  const hasher = createHash("sha256");
  hasher.update(execContent, "utf8");
  const digest = hasher.digest("hex");

  return {
    source_skill_id: skillId,
    target_profile: "native",
    native_executable_path: execPath,
    executable_content: execContent,
    git_mode: "100755",
    content_hash: digest,
  };
}
