import { createHash } from "node:crypto";
import type { Dirent } from "node:fs";
import { chmod, lstat, mkdir, mkdtemp, open as openFile, readFile, readlink, readdir, realpath, rename, rm, stat, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { FileAnalysisArtifactStore } from "../composition/store.js";
import { compileAcceptedNavigationCandidate, publishAcceptedNavigationCandidate } from "../composition/coordinator.js";
import { resolveApprovedGeneration } from "../composition/generation-seal.js";
import { TRUSTED_EVIDENCE_REVOCATION_REGISTRY_FILE } from "../composition/types.js";
import { DEFAULT_METIS_STORAGE_DIR } from "../ingestion/storage.js";
import {
  AcceptedNavigationProjectionFileSchema,
  computePassthroughSkillSlugsDigest,
  NAVIGATION_PROJECTION_PATHS,
} from "../navigation/accepted-thread-projection.js";
import { sha256 } from "../navigation/digest.js";
import {
  candidateCatalogResponse,
  candidateLoadResponse,
  candidateNextResponse,
  candidateRecommendationResponse,
  candidateRouteResponse,
  candidateShowResponse,
  NavigationHostError,
  openCandidateManifest,
  openCandidateResponse,
} from "../navigation/host-runtime.js";
import {
  NAVIGATION_CLI_FEATURES,
  NAVIGATION_PROTOCOL_VERSION,
  NAVIGATION_SCHEMA_VERSION,
  BundleLoadBindingsSchema,
  NavigationLoadResponseSchema,
  NavigationOpenResponseSchema,
  NavigationCatalogResponseSchema,
  NavigationShowResponseSchema,
  NavigationRecommendationResponseSchema,
  NavigationVersionResponseSchema,
  NavigationInventoryResponseSchema,
  NavigationCandidateCompileResponseSchema,
  NavigationExampleResponseSchema,
  NavigationNextDecisionSchema,
  NavigationRouteDecisionSchema,
  NavigationTaskSchema,
  NavigationRoutePlanSchema,
  NextStepRequestSchema,
  StepResultSchema,
} from "../navigation/host-protocol.js";

export interface NavCommandOptions {
  cwd: string;
  storageRoot?: string;
}

export interface NavCommandResult {
  data: unknown;
  text?: string;
}

type ParsedFlags = {
  values: Map<string, string>;
  switches: Set<string>;
};

const NAV_HELP = `Usage:
  evolution-lab nav version [--json]
  evolution-lab nav open (--generation <id> | --candidate-manifest <path>) --json
  evolution-lab nav catalog (--generation <id> | --candidate-manifest <path>) --json
  evolution-lab nav show (--generation <id> | --candidate-manifest <path>) --skill <id> --json
  evolution-lab nav recommend (--generation <id> | --candidate-manifest <path>) --task <json-file> [--authorize-automatic] --json
  evolution-lab nav route (--generation <id> | --candidate-manifest <path>) --task <json-file> [--authorize-automatic] --json
  evolution-lab nav load (--generation <id> | --candidate-manifest <path>) --bundle <ref> --bindings <json-file> --json
  evolution-lab nav next (--generation <id> | --candidate-manifest <path>) --request <json-file> [--authorize-automatic] --json
  evolution-lab nav example --candidate-manifest <path> --out <host-owned-dir> --json
  evolution-lab nav inventory --workspace-root <dir> --json
  evolution-lab nav candidate compile --run <id> --analysis-root <dir> --workspace-root <dir> --overlay-id <id> --out <isolated-dir> [--namespace <name>] --json

Candidate mode pins an explicit isolated manifest root and returns identity candidate:<artifact-set-root>.
Approved mode resolves and revalidates the immutable generation closure before pinning it; approval does not imply activation.
Schema: ${NAVIGATION_SCHEMA_VERSION}; protocol: ${NAVIGATION_PROTOCOL_VERSION}.
Features: ${NAVIGATION_CLI_FEATURES.join(", ")}.
`;

const COMMAND_HELP: Readonly<Record<string, string>> = {
  version: `Navigation protocol ${NAVIGATION_PROTOCOL_VERSION}; schema ${NAVIGATION_SCHEMA_VERSION}; features ${NAVIGATION_CLI_FEATURES.join(", ")}`,
  open: "Usage: evolution-lab nav open (--generation <id> | --candidate-manifest <path>) --json",
  catalog: "Usage: evolution-lab nav catalog (--generation <id> | --candidate-manifest <path>) --json",
  show: "Usage: evolution-lab nav show (--generation <id> | --candidate-manifest <path>) --skill <id> --json",
  recommend: "Usage: evolution-lab nav recommend (--generation <id> | --candidate-manifest <path>) --task <json-file> [--authorize-automatic] --json",
  route: "Usage: evolution-lab nav route (--generation <id> | --candidate-manifest <path>) --task <json-file> [--authorize-automatic] --json",
  load: "Usage: evolution-lab nav load (--generation <id> | --candidate-manifest <path>) --bundle <ref> --bindings <json-file> --json",
  next: "Usage: evolution-lab nav next (--generation <id> | --candidate-manifest <path>) --request <json-file> [--authorize-automatic] --json",
  example: "Usage: evolution-lab nav example --candidate-manifest <path> --out <host-owned-dir> --json",
  inventory: "Usage: evolution-lab nav inventory --workspace-root <dir> --json",
  candidate: "Usage: evolution-lab nav candidate compile --run <id> --analysis-root <dir> --workspace-root <dir> --overlay-id <id> --out <isolated-dir> [--namespace <name>] --json",
};

function parseFlags(args: readonly string[], valueFlags: readonly string[], switchFlags: readonly string[]): ParsedFlags {
  const values = new Map<string, string>();
  const switches = new Set<string>();
  const valueSet = new Set(valueFlags);
  const switchSet = new Set(switchFlags);
  for (let index = 0; index < args.length; index += 1) {
    const flag = args[index]!;
    if (flag === "--json") continue;
    if (valueSet.has(flag)) {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new NavigationHostError("INVALID_ARGUMENTS", `${flag} requires a value`, 2);
      if (values.has(flag)) throw new NavigationHostError("INVALID_ARGUMENTS", `${flag} may only be supplied once`, 2);
      values.set(flag, value);
      index += 1;
      continue;
    }
    if (switchSet.has(flag)) {
      if (switches.has(flag)) throw new NavigationHostError("INVALID_ARGUMENTS", `${flag} may only be supplied once`, 2);
      switches.add(flag);
      continue;
    }
    throw new NavigationHostError("INVALID_ARGUMENTS", `Unknown nav argument '${flag}'`, 2);
  }
  return { values, switches };
}

function requiredFlag(flags: ParsedFlags, name: string): string {
  const value = flags.values.get(name);
  if (!value) throw new NavigationHostError("INVALID_ARGUMENTS", `Missing required argument ${name}`, 2);
  return value;
}

function resolvePath(cwd: string, value: string): string {
  return isAbsolute(value) ? resolve(value) : resolve(cwd, value);
}

async function readJsonFile(path: string): Promise<unknown> {
  let content: string;
  try {
    content = await readFile(path, "utf8");
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
    if (code === "ENOENT") throw new NavigationHostError("INPUT_FILE_UNAVAILABLE", `Input file '${path}' does not exist`);
    throw error;
  }
  try {
    return JSON.parse(content) as unknown;
  } catch {
    throw new NavigationHostError("INVALID_JSON", `Input file '${path}' is not valid JSON`);
  }
}

async function workspaceSkillSlugs(workspaceRootValue: string, cwd: string): Promise<{ workspaceRoot: string; slugs: string[]; digest: string }> {
  const workspacePath = resolvePath(cwd, workspaceRootValue);
  let workspaceRoot: string;
  try {
    workspaceRoot = await realpath(workspacePath);
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
    if (code === "ENOENT") throw new NavigationHostError("WORKSPACE_ROOT_UNAVAILABLE", `Workspace root '${workspacePath}' does not exist`);
    throw error;
  }
  const agentsPath = join(workspaceRoot, ".agents");
  const skillsPath = join(agentsPath, "skills");
  let activeNamespace: { viewRoot: string; passthroughRoot: string; managedNames: Set<string>; unmanagedNames: Set<string> } | null = null;
  let entries: Dirent[] = [];
  try {
    const agentsInfo = await lstat(agentsPath);
    if (agentsInfo.isSymbolicLink() || !agentsInfo.isDirectory()) {
      throw new NavigationHostError("UNSAFE_SKILL_NAMESPACE", `Agent directory '${agentsPath}' must be a real directory`);
    }
    const info = await lstat(skillsPath);
    if (info.isSymbolicLink()) {
      activeNamespace = await verifyActiveNamespaceSkills(workspaceRoot, skillsPath);
    } else if (!info.isDirectory()) {
      throw new NavigationHostError("UNSAFE_SKILL_NAMESPACE", `Skill namespace '${skillsPath}' must be a directory or the qualified active-view alias`);
    }
    entries = await readdir(skillsPath, { withFileTypes: true });
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
    if (code === "ENOENT") entries = [];
    else throw error;
  }
  const slugs = (await Promise.all(entries.map(async (entry): Promise<string[]> => {
    if (entry.isSymbolicLink()) {
      if (!activeNamespace) throw new NavigationHostError("UNSAFE_SKILL_NAMESPACE", `Skill namespace entry '${entry.name}' is a symbolic link`);
      const managed = activeNamespace.managedNames.has(entry.name);
      const unmanaged = activeNamespace.unmanagedNames.has(entry.name);
      if (managed === unmanaged) throw new NavigationHostError("UNSAFE_SKILL_NAMESPACE", `Active skill entry '${entry.name}' is not declared exactly once`);
      const expectedRoot = managed
        ? join(activeNamespace.viewRoot, "generation", "projection", ".agents", "skills")
        : join(activeNamespace.passthroughRoot, ".agents", "skills");
      const expectedPath = join(expectedRoot, entry.name);
      let resolvedEntry: string;
      let resolvedExpected: string;
      let info: Awaited<ReturnType<typeof stat>>;
      try {
        resolvedEntry = await realpath(join(skillsPath, entry.name));
        resolvedExpected = await realpath(expectedPath);
        info = await stat(join(skillsPath, entry.name));
      } catch {
        throw new NavigationHostError("UNSAFE_SKILL_NAMESPACE", `Active skill entry '${entry.name}' is broken or stale`);
      }
      if (resolvedEntry !== resolvedExpected) throw new NavigationHostError("UNSAFE_SKILL_NAMESPACE", `Active skill entry '${entry.name}' resolves outside its declared source`);
      return !managed && info.isDirectory() ? [entry.name] : [];
    }
    return entry.isDirectory() ? [entry.name] : [];
  }))).flat().sort((left, right) => left.localeCompare(right));
  return { workspaceRoot, slugs, digest: computePassthroughSkillSlugsDigest(slugs) };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function verifyActiveNamespaceSkills(
  workspaceRoot: string,
  skillsPath: string,
): Promise<{ viewRoot: string; passthroughRoot: string; managedNames: Set<string>; unmanagedNames: Set<string> }> {
  const metadataRoot = join(workspaceRoot, ".ariadne-activation");
  const activeViewPath = join(metadataRoot, "active-view");
  const expectedSkillsTarget = relative(dirname(skillsPath), join(activeViewPath, "namespace", "skills"));
  let skillsTarget: string;
  try {
    skillsTarget = await readlink(skillsPath);
  } catch {
    throw new NavigationHostError("UNSAFE_SKILL_NAMESPACE", `Skill namespace '${skillsPath}' has no readable active-view link target`);
  }
  if (skillsTarget !== expectedSkillsTarget) {
    throw new NavigationHostError("UNSAFE_SKILL_NAMESPACE", `Skill namespace '${skillsPath}' does not use the canonical active-view alias`);
  }
  let pointerInfo: Awaited<ReturnType<typeof lstat>>;
  let pointerTarget: string;
  try {
    pointerInfo = await lstat(activeViewPath);
    pointerTarget = await readlink(activeViewPath);
  } catch {
    throw new NavigationHostError("UNSAFE_SKILL_NAMESPACE", "Active namespace pointer is missing or unreadable");
  }
  if (!pointerInfo.isSymbolicLink() || !/^views\/[a-f0-9]{64}$/.test(pointerTarget)) {
    throw new NavigationHostError("UNSAFE_SKILL_NAMESPACE", "Active namespace pointer is not a canonical immutable-view link");
  }
  const activationId = pointerTarget.slice("views/".length);
  const viewRoot = await realpath(activeViewPath).catch(() => "");
  const expectedViewRoot = join(metadataRoot, "views", activationId);
  if (!viewRoot || viewRoot !== expectedViewRoot || await realpath(skillsPath).catch(() => "") !== join(viewRoot, "namespace", "skills")) {
    throw new NavigationHostError("UNSAFE_SKILL_NAMESPACE", "Active skill namespace does not resolve through its pinned activation view");
  }

  const manifest = await readJsonFile(join(viewRoot, "namespace-manifest.json"));
  if (!isRecord(manifest) || manifest.schema_version !== "1.0.0" || manifest.namespace_payload_root !== "namespace" ||
    typeof manifest.passthrough_manifest_ref !== "string" || !/^[a-f0-9]{64}$/.test(manifest.passthrough_manifest_ref) ||
    !Array.isArray(manifest.aliases) || !Array.isArray(manifest.managed_paths)) {
    throw new NavigationHostError("UNSAFE_SKILL_NAMESPACE", "Active namespace manifest is missing or invalid");
  }
  const discoveryAlias = manifest.aliases.some((alias) => isRecord(alias) && alias.alias_path === ".agents/skills" &&
    alias.target_path === "namespace/skills" && alias.target_kind === "directory-symlink");
  const passthroughRef = manifest.passthrough_manifest_ref;
  if (!discoveryAlias || !Array.isArray(manifest.passthrough_backup_refs) || !manifest.passthrough_backup_refs.includes(passthroughRef)) {
    throw new NavigationHostError("UNSAFE_SKILL_NAMESPACE", "Active namespace manifest does not bind discovery and passthrough aliases");
  }
  const generationRoot = join(viewRoot, "generation");
  let generationInfo: Awaited<ReturnType<typeof lstat>>;
  try {
    generationInfo = await lstat(generationRoot);
  } catch {
    throw new NavigationHostError("UNSAFE_SKILL_NAMESPACE", "Active view has no immutable generation link");
  }
  if (!generationInfo.isSymbolicLink()) throw new NavigationHostError("UNSAFE_SKILL_NAMESPACE", "Active view has no immutable generation link");

  const managedNames = new Set<string>();
  for (const path of manifest.managed_paths) {
    if (typeof path !== "string" || !path.startsWith(".agents/skills/")) continue;
    const name = path.slice(".agents/skills/".length).split("/")[0]!;
    if (!name || name === "." || name === ".." || name.includes("\\")) {
      throw new NavigationHostError("UNSAFE_SKILL_NAMESPACE", "Active namespace manifest contains an unsafe managed skill path");
    }
    if (name) managedNames.add(name);
  }
  const passthroughRoot = join(metadataRoot, "passthrough", passthroughRef);
  const passthroughManifest = await readJsonFile(join(passthroughRoot, "manifest.json"));
  if (!isRecord(passthroughManifest) || passthroughManifest.snapshot_digest !== passthroughRef || !Array.isArray(passthroughManifest.entries)) {
    throw new NavigationHostError("UNSAFE_SKILL_NAMESPACE", "Active passthrough inventory is missing or stale");
  }
  const unmanagedNames = new Set<string>();
  for (const entry of passthroughManifest.entries) {
    if (!isRecord(entry) || entry.alias_path !== ".agents/skills" || typeof entry.relative_path !== "string" || entry.relative_path.includes("/")) continue;
    if (!entry.relative_path || entry.relative_path === "." || entry.relative_path === ".." || entry.relative_path.includes("\\")) {
      throw new NavigationHostError("UNSAFE_SKILL_NAMESPACE", "Active passthrough inventory contains an unsafe discovery path");
    }
    unmanagedNames.add(entry.relative_path);
  }
  if ([...managedNames].some((name) => unmanagedNames.has(name))) {
    throw new NavigationHostError("UNSAFE_SKILL_NAMESPACE", "Active namespace manifest contains a managed and passthrough skill collision");
  }
  const expectedNames = [...managedNames, ...unmanagedNames].sort((left, right) => left.localeCompare(right));
  const actualNames = (await readdir(skillsPath)).sort((left, right) => left.localeCompare(right));
  if (JSON.stringify(actualNames) !== JSON.stringify(expectedNames)) {
    throw new NavigationHostError("UNSAFE_SKILL_NAMESPACE", "Active skill namespace membership differs from its pinned manifest");
  }
  return { viewRoot, passthroughRoot: join(passthroughRoot, "tree"), managedNames, unmanagedNames };
}

async function openSelectedManifest(flags: ParsedFlags, options: NavCommandOptions): Promise<Awaited<ReturnType<typeof openCandidateManifest>>> {
  const candidate = flags.values.get("--candidate-manifest");
  const generation = flags.values.get("--generation");
  if (candidate && generation) throw new NavigationHostError("INVALID_ARGUMENTS", "Choose exactly one of --generation or --candidate-manifest", 2);
  if (generation) {
    if (!/^generation:[a-f0-9]{64}$/.test(generation)) {
      throw new NavigationHostError("INVALID_GENERATION_ID", `Approved generation ID '${generation}' is malformed`);
    }
    const storageRoot = resolvePath(options.cwd, options.storageRoot ?? DEFAULT_METIS_STORAGE_DIR);
    let resolved: Awaited<ReturnType<typeof resolveApprovedGeneration>>;
    try {
      resolved = await resolveApprovedGeneration(generation, join(storageRoot, "generations"));
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
      if (code === "ENOENT") {
        throw new NavigationHostError("APPROVED_GENERATION_UNAVAILABLE", `Approved generation '${generation}' is not present under '${join(storageRoot, "generations")}'`);
      }
      throw error;
    }
    const opened = await openCandidateManifest(resolved.candidate_manifest, options.cwd);
    if (opened.manifest.artifact_set_root !== resolved.approval.candidate_artifact_root) {
      throw new NavigationHostError("APPROVED_GENERATION_UNAVAILABLE", `Approved generation '${generation}' does not resolve to its pinned navigation projection`);
    }
    return {
      ...opened,
      candidate: false,
      approval_state: resolved.approval.approval_state,
      activation_state: resolved.approval.activation_state,
      generation_id: resolved.approval.generation_id,
      approved_evidence_revocation_check: {
        generation_id: resolved.approval.generation_id,
        retained_cas: resolved.approval.retained_cas,
        registry_path: join(storageRoot, TRUSTED_EVIDENCE_REVOCATION_REGISTRY_FILE),
      },
    };
  }
  if (!candidate) throw new NavigationHostError("INVALID_ARGUMENTS", "Provide --generation <id> or --candidate-manifest <path>", 2);
  const opened = await openCandidateManifest(candidate, options.cwd);
  const generationDirectory = dirname(opened.root);
  if (basename(opened.root) === "projection" && /^[a-f0-9]{64}$/.test(basename(generationDirectory))) {
    try {
      await lstat(join(generationDirectory, "approval.json"));
      throw new NavigationHostError(
        "SEALED_GENERATION_CANDIDATE_NOT_ALLOWED",
        "A manifest owned by a sealed generation cannot be loaded through --candidate-manifest",
      );
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
      if (code !== "ENOENT") throw error;
    }
  }
  const storageRoot = resolvePath(options.cwd, options.storageRoot ?? DEFAULT_METIS_STORAGE_DIR);
  try {
    const generationRoot = await realpath(join(storageRoot, "generations"));
    const isWithinGenerationRoot = (path: string): boolean => {
      const rel = relative(generationRoot, path);
      return rel === "" || (!rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel));
    };
    if (isWithinGenerationRoot(opened.root) || isWithinGenerationRoot(opened.manifest_path)) {
      throw new NavigationHostError(
        "SEALED_GENERATION_CANDIDATE_NOT_ALLOWED",
        "A manifest owned by a sealed generation cannot be loaded through --candidate-manifest",
      );
    }
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
    if (code !== "ENOENT") throw error;
  }
  return { ...opened, approval_state: "unapproved", activation_state: "inactive" };
}

function requireAutomaticAuthorization(taskValue: unknown, flags: ParsedFlags): void {
  const parsed = NavigationTaskSchema.safeParse(taskValue);
  if (!parsed.success) throw new NavigationHostError("INVALID_TASK", parsed.error.issues.map((issue) => issue.message).join("; "));
  if (parsed.data.operation === "automatic" && !flags.switches.has("--authorize-automatic")) {
    throw new NavigationHostError("AUTOMATIC_MODE_NOT_AUTHORIZED", "Task requests automatic mode; the host must pass --authorize-automatic after explicit user authorization");
  }
  if (parsed.data.operation !== "automatic" && flags.switches.has("--authorize-automatic")) {
    throw new NavigationHostError("AUTHORIZATION_MODE_MISMATCH", "--authorize-automatic requires a task with operation='automatic'");
  }
}

async function writeCandidate(outputs: readonly unknown[], outputRoot: string): Promise<void> {
  const parent = dirname(outputRoot);
  await mkdir(parent, { recursive: true });
  let lockHandle;
  const lockPath = `${outputRoot}.candidate.lock`;
  try {
    lockHandle = await openFile(lockPath, "wx");
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
    if (code === "EEXIST") throw new NavigationHostError("CANDIDATE_WRITE_CONFLICT", `Candidate output '${outputRoot}' is being written by another process`);
    throw error;
  }
  let stagingRoot: string | undefined;
  try {
    stagingRoot = await mkdtemp(join(parent, ".ariadne-nav-candidate-"));
    try {
      await lstat(outputRoot);
      throw new NavigationHostError("CANDIDATE_OUTPUT_EXISTS", `Refusing to overwrite candidate output '${outputRoot}'`);
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
      if (code !== "ENOENT") throw error;
    }
    for (const rawFile of outputs) {
      const file = AcceptedNavigationProjectionFileSchema.parse(rawFile);
      const target = resolve(stagingRoot, file.path);
      const relativeTarget = relative(stagingRoot, target);
      if (relativeTarget === ".." || relativeTarget.startsWith(`..${sep}`) || isAbsolute(relativeTarget)) {
        throw new NavigationHostError("INVALID_CANDIDATE_OUTPUT", `Generated path '${file.path}' escapes the isolated candidate root`);
      }
      await mkdir(dirname(target), { recursive: true });
      const bytes = file.content_base64 !== undefined
        ? Buffer.from(file.content_base64, "base64")
        : Buffer.from(file.content!, "utf8");
      if (bytes.byteLength !== file.byte_length || createSha256(bytes) !== file.content_hash) {
        throw new NavigationHostError("INVALID_CANDIDATE_OUTPUT", `Generated output '${file.path}' failed its byte digest check`);
      }
      await writeFile(target, bytes, { flag: "wx", mode: file.executable ? 0o755 : 0o644 });
      if (file.executable) await chmod(target, 0o755);
    }
    await rename(stagingRoot, outputRoot);
    stagingRoot = undefined;
  } catch (error) {
    if (stagingRoot) await rm(stagingRoot, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  } finally {
    await lockHandle.close();
    await unlink(lockPath).catch((error: unknown) => {
      const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
      if (code !== "ENOENT") throw error;
    });
  }
}

function createSha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

async function compileCandidate(args: readonly string[], options: NavCommandOptions): Promise<NavCommandResult> {
  const flags = parseFlags(args, ["--run", "--analysis-root", "--workspace-root", "--overlay-id", "--namespace", "--out"], []);
  const runId = requiredFlag(flags, "--run");
  const analysisRoot = resolvePath(options.cwd, flags.values.get("--analysis-root") ?? resolve(options.cwd, DEFAULT_METIS_STORAGE_DIR, "composition"));
  const workspace = await workspaceSkillSlugs(requiredFlag(flags, "--workspace-root"), options.cwd);
  const outputRoot = resolvePath(options.cwd, requiredFlag(flags, "--out"));
  await mkdir(dirname(outputRoot), { recursive: true });
  const [namespaceRoot, outputParent] = await Promise.all([
    realpath(join(workspace.workspaceRoot, ".agents", "skills")).catch(async (error: unknown) => {
      const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
      if (code !== "ENOENT") throw error;
      return resolve(workspace.workspaceRoot, ".agents", "skills");
    }),
    realpath(dirname(outputRoot)),
  ]);
  const canonicalOutputRoot = join(outputParent, outputRoot.slice(dirname(outputRoot).length + 1));
  const relativeToNamespace = relative(namespaceRoot, canonicalOutputRoot);
  if (canonicalOutputRoot === workspace.workspaceRoot || relativeToNamespace === "" ||
    (!relativeToNamespace.startsWith(`..${sep}`) && relativeToNamespace !== ".." && !isAbsolute(relativeToNamespace))) {
    throw new NavigationHostError("CANDIDATE_ROOT_NOT_ISOLATED", "Candidate output must be a separate root outside the live .agents/skills namespace");
  }
  const overlay = {
    overlay_id: requiredFlag(flags, "--overlay-id"),
    namespace: flags.values.get("--namespace") ?? ".agents/skills",
    passthrough_membership_digest: workspace.digest,
  };
  const store = new FileAnalysisArtifactStore(analysisRoot);
  const candidate = await compileAcceptedNavigationCandidate(runId, store, {
    overlay,
    existing_skill_slugs: workspace.slugs,
  });
  if (candidate.catalog.skills.some((skill) => skill.assets.length > 0) && candidate.asset_manifest_dependencies.length === 0) {
    throw new NavigationHostError("ASSET_PROVENANCE_UNAVAILABLE", "Candidate bundles contain assets but their exact S05 asset-manifest dependency is unavailable; refusing candidate persistence");
  }
  await writeCandidate(candidate.outputs, canonicalOutputRoot);
  const manifestPath = join(canonicalOutputRoot, NAVIGATION_PROJECTION_PATHS.generationManifest);
  const opened = await openCandidateManifest(manifestPath, options.cwd);
  const published = await publishAcceptedNavigationCandidate(runId, candidate.provenance.run_revision, opened.manifest, store, { existing_skill_slugs: workspace.slugs });
  return {
    data: NavigationCandidateCompileResponseSchema.parse({
      ...openCandidateResponse(opened),
      candidate_root: canonicalOutputRoot,
      manifest_path: manifestPath,
      run_id: candidate.provenance.run_id,
      run_revision: published.status.run_revision,
      accepted_roots: candidate.provenance.accepted_roots,
      dependency_roots: candidate.provenance.dependency_roots,
    }),
  };
}

async function writeCandidateExamples(manifestPath: string, outputDirValue: string, options: NavCommandOptions): Promise<NavCommandResult> {
  const opened = await openCandidateManifest(manifestPath, options.cwd);
  const requestedOutputDir = resolvePath(options.cwd, outputDirValue);
  await mkdir(dirname(requestedOutputDir), { recursive: true });
  const outputParent = await realpath(dirname(requestedOutputDir));
  const outputDir = join(outputParent, basename(requestedOutputDir));
  if (!basename(requestedOutputDir) || outputDir === opened.root || outputDir.startsWith(`${opened.root}${sep}`)) {
    throw new NavigationHostError("EXAMPLE_OUTPUT_NOT_HOST_OWNED", "Example output must be outside the immutable candidate root");
  }
  const declaredPointers = new Set<string>((opened.master_path.workflow_graph as { phases: Array<{ input_pointers?: string[] }> }).phases.flatMap((phase) => phase.input_pointers ?? []));
  const contextTypes = ["TASK_PROMPT", "DIFF_RANGE", "PLAN_POINTER", "TARGET_PATHS", "WORKTREE_ROOT", "DOMAIN_CONTEXT"]
    .filter((pointer) => declaredPointers.has(pointer));
  const allCapabilities = [...new Set(opened.catalog.skills.flatMap((skill) => skill.task_capabilities))].sort((left, right) => left.localeCompare(right));
  if (allCapabilities.length === 0) throw new NavigationHostError("EXAMPLE_CATALOG_EMPTY", "Candidate catalog has no available capability ID for an example task");
  const contextBindings = contextTypes.map((pointer) => {
    const content = `Host-owned sample context for ${pointer}.\n`;
    const path = resolve(outputDir, "context", `${pointer.toLowerCase()}.txt`);
    return { pointer_type: pointer, ref: path, digest: sha256(content), content };
  });
  let taskValue: unknown;
  let routeValue: Record<string, unknown> | undefined;
  for (const capability of allCapabilities) {
    taskValue = {
      schema_version: NAVIGATION_SCHEMA_VERSION,
      task_id: "host-owned-example-task",
      requirements: [{ capability_id: capability, mandatory: true, applicability_facts: {} }],
      hard_constraints: {
        required_context_inputs: [],
        required_context_outputs: [],
        required_dependencies: [],
        required_modes: [],
        excluded_bundle_refs: [],
      },
      host_capabilities: {
        runtime_id: "example-host",
        capabilities: [...new Set(opened.catalog.skills.flatMap((skill) => skill.capability_metadata.supported_tools ?? []))].sort(),
        available_bins: [...new Set(opened.catalog.skills.flatMap((skill) => skill.runtime_requirements?.required_bins ?? []))].sort(),
        target_profiles: [...new Set(opened.catalog.skills.flatMap((skill) => skill.runtime_requirements?.target_profiles ?? []))].sort(),
      },
      context: contextBindings.map(({ pointer_type, ref, digest }) => ({ pointer_type, ref, digest })),
      preferred_modes: [],
      operation: "recommend",
    };
    const route = candidateRouteResponse(opened, taskValue);
    if (route.status === "routed" || route.status === "shortlist") {
      routeValue = route;
      break;
    }
  }
  if (!routeValue || !taskValue) {
    throw new NavigationHostError("EXAMPLE_ROUTE_UNAVAILABLE", "No sample task can be routed without additional guard/context facts; provide a host task and context through nav route");
  }
  const task = NavigationTaskSchema.parse(taskValue);
  const routePlan = NavigationRoutePlanSchema.parse((routeValue.route_plans as unknown[])[0]);
  const cursor = (routeValue.cursor_templates as unknown[])[0];
  const nextRequest = NextStepRequestSchema.parse({ task, route_ref_or_plan: routePlan, cursor });
  const firstDecision = NavigationNextDecisionSchema.parse(candidateNextResponse(opened, nextRequest));
  if (firstDecision.status !== "step") {
    throw new NavigationHostError("EXAMPLE_STEP_UNAVAILABLE", `Example route did not produce an executable step: ${JSON.stringify(firstDecision)}`);
  }
  const firstStep = firstDecision;
  const routeBody = routePlan.route as { steps?: Array<{ step_id: string; mode_binding?: { mode_id: string; mode_name: string; rendered_body: string } }> };
  const selectedRouteStep = routeBody.steps?.find((step) => step.step_id === firstStep.occurrence_id);
  const modeBindings = selectedRouteStep?.mode_binding
    ? { [selectedRouteStep.mode_binding.mode_id]: selectedRouteStep.mode_binding }
    : {};
  const loadBindings = BundleLoadBindingsSchema.parse({ context: firstStep.input_bindings, mode_bindings: modeBindings });
  const load = await candidateLoadResponse(opened, firstStep.bundle_ref, loadBindings);
  const resultValue = {
    request_digest: firstStep.request_digest,
    occurrence_id: firstStep.occurrence_id,
    bundle_instance_ref: firstStep.bundle_instance_ref,
    loaded_definition_refs: load.loaded_definition_refs,
    outcome: "unavailable",
    output_bindings: [],
    evidence_refs: [],
    host_inspection: {
      satisfies_step: false,
      trust_boundary: "untrusted_self_report",
      summary: "Example only: no host execution or inspection has occurred.",
    },
  };
  const result = StepResultSchema.parse(resultValue);
  const continuationRequest = NextStepRequestSchema.parse({ ...nextRequest, last_result: result });
  const continuationDecision = NavigationNextDecisionSchema.parse(candidateNextResponse(opened, continuationRequest));
const versionPreflight = [
  "#!/bin/sh",
  "set -eu",
  "if ! command -v evolution-lab >/dev/null 2>&1; then",
  "  printf '%s\\n' 'evolution-lab is unavailable; install or update Ariadne, run npx ariadne install, and retry.' >&2",
  "  exit 5",
  "fi",
  "version_json=$(evolution-lab nav version --json) || { printf '%s\\n' 'evolution-lab nav version failed; install or update Ariadne, run npx ariadne install, and retry.' >&2; exit 5; }",
  `node -e ${shellQuote([
    "const envelope = JSON.parse(process.argv[1]);",
    "const version = envelope && typeof envelope === 'object' && 'data' in envelope ? envelope.data : envelope;",
    `const required = ${JSON.stringify(NAVIGATION_CLI_FEATURES)};`,
    "const missing = required.filter((feature) => !version || !Array.isArray(version.features) || !version.features.includes(feature));",
    `if (!version || version.protocol_version !== ${JSON.stringify(NAVIGATION_PROTOCOL_VERSION)} || version.navigation_schema !== ${JSON.stringify(NAVIGATION_SCHEMA_VERSION)} || missing.length > 0) { console.error('Unsupported evolution-lab CLI; missing or incompatible protocol features: ' + missing.join(', ')); process.exit(1); }`,
  ].join(" "))} "$version_json" || { printf '%s\\n' 'Stop before navigation; install or update Ariadne, run npx ariadne install, and retry.' >&2; exit 5; }`,
];
const commands = [
  ...versionPreflight,
    `evolution-lab nav open --candidate-manifest ${shellQuote(opened.manifest_path)} --json`,
    `evolution-lab nav catalog --candidate-manifest ${shellQuote(opened.manifest_path)} --json`,
    `evolution-lab nav route --candidate-manifest ${shellQuote(opened.manifest_path)} --task ${shellQuote(join(outputDir, "task.json"))} --json`,
    `evolution-lab nav load --candidate-manifest ${shellQuote(opened.manifest_path)} --bundle ${shellQuote(firstStep.bundle_ref)} --bindings ${shellQuote(join(outputDir, "load-bindings.json"))} --json`,
    `evolution-lab nav next --candidate-manifest ${shellQuote(opened.manifest_path)} --request ${shellQuote(join(outputDir, "next-request.json"))} --json`,
    `evolution-lab nav next --candidate-manifest ${shellQuote(opened.manifest_path)} --request ${shellQuote(join(outputDir, "continuation-request.json"))} --json`,
  ].join("\n") + "\n";
  const exampleFiles: Record<string, string> = {
    "task.json": `${JSON.stringify(task, null, 2)}\n`,
    "route.json": `${JSON.stringify(routeValue, null, 2)}\n`,
    "cursor.json": `${JSON.stringify(cursor, null, 2)}\n`,
    "next-request.json": `${JSON.stringify(nextRequest, null, 2)}\n`,
    "load-bindings.json": `${JSON.stringify(loadBindings, null, 2)}\n`,
    "load-response.json": `${JSON.stringify(load, null, 2)}\n`,
    "unavailable-result.json": `${JSON.stringify(result, null, 2)}\n`,
    "continuation-request.json": `${JSON.stringify(continuationRequest, null, 2)}\n`,
    "continuation-decision.json": `${JSON.stringify(continuationDecision, null, 2)}\n`,
    "commands.sh": commands,
  };
  for (const binding of contextBindings) {
    exampleFiles[`context/${binding.pointer_type.toLowerCase()}.txt`] = binding.content;
  }
  const lockPath = `${outputDir}.example.lock`;
  let lockHandle;
  try {
    lockHandle = await openFile(lockPath, "wx");
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
    if (code === "EEXIST") throw new NavigationHostError("EXAMPLE_WRITE_CONFLICT", `Example output '${outputDir}' is being written by another process`);
    throw error;
  }
  let stagingRoot: string | undefined;
  try {
    try {
      await lstat(outputDir);
      throw new NavigationHostError("EXAMPLE_OUTPUT_EXISTS", `Refusing to overwrite host example directory '${outputDir}'`);
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
      if (code !== "ENOENT") throw error;
    }
    stagingRoot = await mkdtemp(join(outputParent, ".ariadne-nav-example-"));
    for (const [name, content] of Object.entries(exampleFiles)) {
      const target = resolve(stagingRoot, name);
      const rel = relative(stagingRoot, target);
      if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new NavigationHostError("INVALID_EXAMPLE_OUTPUT", `Example output '${name}' escapes its host-owned root`);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, content, { flag: "wx", mode: 0o600 });
    }
    await rename(stagingRoot, outputDir);
    stagingRoot = undefined;
  } catch (error) {
    if (stagingRoot) await rm(stagingRoot, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  } finally {
    await lockHandle.close();
    await unlink(lockPath).catch((error: unknown) => {
      const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
      if (code !== "ENOENT") throw error;
    });
  }
  return {
    data: NavigationExampleResponseSchema.parse({
      generation_id: opened.generation_id,
      candidate: true,
      task_id: task.task_id,
      capability_id: task.requirements[0]!.capability_id,
      bundle_ref: firstStep.bundle_ref,
      output_dir: outputDir,
      files: Object.keys(exampleFiles),
      example_result_outcome: "unavailable",
      host_execution_claimed: false,
    }),
  };
}

/** Executes the public host-facing `evolution-lab nav` protocol. */
export async function runNavCommand(argv: readonly string[], options: NavCommandOptions): Promise<NavCommandResult> {
  const command = argv[0];
  if (!command || command === "--help" || command === "-h") return { data: null, text: NAV_HELP };
  if (COMMAND_HELP[command] && argv.slice(1).some((argument) => argument === "--help" || argument === "-h")) {
    return { data: null, text: `${COMMAND_HELP[command]}\n` };
  }
  if (command === "version") {
    parseFlags(argv.slice(1), [], []);
    return { data: NavigationVersionResponseSchema.parse({ protocol_version: NAVIGATION_PROTOCOL_VERSION, navigation_schema: NAVIGATION_SCHEMA_VERSION, features: NAVIGATION_CLI_FEATURES }) };
  }
  if (command === "candidate") {
    const subcommand = argv[1];
    if (subcommand !== "compile") throw new NavigationHostError("INVALID_ARGUMENTS", "nav candidate supports only the compile subcommand", 2);
    return compileCandidate(argv.slice(2), options);
  }
  if (command === "inventory") {
    const flags = parseFlags(argv.slice(1), ["--workspace-root"], []);
    const inventory = await workspaceSkillSlugs(requiredFlag(flags, "--workspace-root"), options.cwd);
    return { data: NavigationInventoryResponseSchema.parse({ workspace_root: inventory.workspaceRoot, skill_slugs: inventory.slugs, passthrough_membership_digest: inventory.digest }) };
  }
  if (command === "example") {
    const flags = parseFlags(argv.slice(1), ["--candidate-manifest", "--out"], []);
    const manifest = requiredFlag(flags, "--candidate-manifest");
    return writeCandidateExamples(manifest, requiredFlag(flags, "--out"), options);
  }
  if (!COMMAND_HELP[command]) throw new NavigationHostError("INVALID_ARGUMENTS", `Unknown nav command '${command}'`, 2);

  const commonFlags = ["--generation", "--candidate-manifest"];
  const valueFlags = command === "show" ? [...commonFlags, "--skill"]
    : command === "recommend" || command === "route" ? [...commonFlags, "--task"]
      : command === "load" ? [...commonFlags, "--bundle", "--bindings"]
        : command === "next" ? [...commonFlags, "--request"]
          : commonFlags;
  const switchFlags = command === "recommend" || command === "route" || command === "next"
    ? ["--authorize-automatic"]
    : [];
  const flags = parseFlags(argv.slice(1), valueFlags, switchFlags);
  const opened = await openSelectedManifest(flags, options);
  if (command === "open") return { data: NavigationOpenResponseSchema.parse(openCandidateResponse(opened)) };
  if (command === "catalog") return { data: NavigationCatalogResponseSchema.parse(candidateCatalogResponse(opened)) };
  if (command === "show") return { data: NavigationShowResponseSchema.parse(candidateShowResponse(opened, requiredFlag(flags, "--skill"))) };
  if (command === "recommend" || command === "route") {
    const taskValue = await readJsonFile(resolvePath(options.cwd, requiredFlag(flags, "--task")));
    requireAutomaticAuthorization(taskValue, flags);
    return { data: command === "recommend"
      ? NavigationRecommendationResponseSchema.parse(candidateRecommendationResponse(opened, taskValue))
      : NavigationRouteDecisionSchema.parse(candidateRouteResponse(opened, taskValue)) };
  }
  if (command === "load") {
    const bindings = await readJsonFile(resolvePath(options.cwd, requiredFlag(flags, "--bindings")));
    const parsedBindings = BundleLoadBindingsSchema.safeParse(bindings);
    if (!parsedBindings.success) throw new NavigationHostError("INVALID_LOAD_BINDINGS", parsedBindings.error.issues.map((issue) => issue.message).join("; "));
    return { data: NavigationLoadResponseSchema.parse(await candidateLoadResponse(opened, requiredFlag(flags, "--bundle"), parsedBindings.data)) };
  }
  if (command === "next") {
    const requestValue = await readJsonFile(resolvePath(options.cwd, requiredFlag(flags, "--request")));
    const parsedRequest = NextStepRequestSchema.safeParse(requestValue);
    if (!parsedRequest.success) throw new NavigationHostError("INVALID_NEXT_REQUEST", parsedRequest.error.issues.map((issue) => issue.message).join("; "));
    requireAutomaticAuthorization(parsedRequest.data.task, flags);
    return { data: NavigationNextDecisionSchema.parse(candidateNextResponse(opened, parsedRequest.data)) };
  }
  throw new NavigationHostError("INVALID_ARGUMENTS", `Unknown nav command '${command}'`, 2);
}

export function formatNavError(error: unknown): NavigationHostError | undefined {
  return error instanceof NavigationHostError ? error : undefined;
}
