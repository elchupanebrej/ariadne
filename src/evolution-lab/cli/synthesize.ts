import { randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, readdir, rename, rm, symlink, writeFile, chmod } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { ZodError } from "zod";
import { redactSecrets } from "../../core/exec.js";
import { createDefaultFrameworkRegistry, FrameworkRegistry } from "../registry/framework-registry.js";
import { NormalizedRelativePathSchema } from "../ingestion/manifest.js";
import { DEFAULT_HARNESS_LAB_DIR } from "../ingestion/storage.js";
import { ANALYZER_VERSION, BASIS_VERSION, BasisDimensionSchema, CanonicalIRDocumentSchema, METAMODEL_VERSION } from "../metamodel/schema.js";
import { ReconstructionPackageSchema, type ReconstructionPackage } from "../reconstruction/reconstructors.js";
import { assertProposalOutputDirectory } from "./proposal-output.js";
import { synthesizeHybridHarness, UnresolvedSynthesisConflictError } from "../synthesis/engine.js";
import {
  HybridCanonicalIRDocumentSchema,
  HybridizationRecipeSchema,
  PublicHybridRecipeSchema,
  type HybridCanonicalIRDocument,
  type HybridizationRecipe,
} from "../synthesis/schemas.js";

export interface SynthesizeCommandOptions {
  cwd?: string;
  storageRoot?: string;
  registry?: FrameworkRegistry;
}

export interface SynthesizeCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

interface SynthesizeArguments {
  recipePath: string;
  outputPath: string;
}

interface JsonEnvelope {
  status: "success" | "error";
  command: "synthesize";
  metamodel_version: typeof METAMODEL_VERSION;
  basis_version: typeof BASIS_VERSION;
  analyzer_version: typeof ANALYZER_VERSION;
  execution_time_ms: number;
  data: unknown;
  diagnostics: Array<{ code: string; message: string }>;
}

class SynthesizeCommandError extends Error {
  constructor(message: string, readonly exitCode: 1 | 2 | 3 = 3) { super(message); }
}

/** Executes the public `synthesize` command grammar without terminating the host process. */
export async function runSynthesizeCommand(
  argv: readonly string[],
  options: SynthesizeCommandOptions = {},
): Promise<SynthesizeCommandResult> {
  const startedAt = Date.now();
  try {
    const parsed = parseArguments(argv);
    const cwd = options.cwd ?? process.cwd();
    const storageRoot = options.storageRoot
      ? isAbsolute(options.storageRoot) ? options.storageRoot : resolve(cwd, options.storageRoot)
      : resolve(cwd, DEFAULT_HARNESS_LAB_DIR);
    const recipePath = isAbsolute(parsed.recipePath) ? parsed.recipePath : resolve(cwd, parsed.recipePath);
    const requestedOutputPath = isAbsolute(parsed.outputPath) ? parsed.outputPath : resolve(cwd, parsed.outputPath);
    let outputPath: string;
    try {
      outputPath = assertProposalOutputDirectory({ outputPath: requestedOutputPath, cwd, storageRoot });
    } catch (error) {
      throw new SynthesizeCommandError(error instanceof Error ? error.message : String(error), 2);
    }
    const recipeInput = parseRecipeDocument(await readFile(recipePath, "utf8"));
    const { recipe, sourceDocuments } = await loadRecipeAndSources(recipeInput, storageRoot, options.registry);

    const result = synthesizeHybridHarness(sourceDocuments, recipe);
    const canonicalDocument = result.document;
    const reconstruction = ReconstructionPackageSchema.parse(result.reconstruction);
    await writeSynthesisPackage(outputPath, canonicalDocument, reconstruction, recipe);
    return envelopeResult(0, {
      artifact_role: "synthesis-proposal",
      proposal_only: true,
      selection_authority: "legacy-recipe-heuristic",
      accepted_result_root: null,
      pending_acceptance_stages: ["S04", "S06", "S07", "S08", "S09", "S10", "S11", "S12"],
      framework_id: canonicalDocument.framework.id,
      commit_sha: canonicalDocument.framework_version.commit_sha,
      target_format: reconstruction.target_format,
      output_directory: outputPath,
      canonical_ir_path: join(outputPath, "canonical-ir.json"),
      manifest_path: join(outputPath, "reconstruction-manifest.json"),
      file_count: reconstruction.files.length,
      total_bytes: reconstruction.total_bytes,
    }, [], startedAt);
  } catch (error) {
    if (error instanceof SynthesizeCommandError) {
      const code = error.exitCode === 2 ? "INVALID_ARGUMENTS" : error.exitCode === 1 ? "VALIDATION_FAILURE" : "INTERNAL_ERROR";
      return envelopeResult(error.exitCode, null, [{ code, message: redactSecrets(error.message) }], startedAt);
    }
    if (error instanceof UnresolvedSynthesisConflictError) {
      return envelopeResult(1, null, [{ code: "VALIDATION_FAILURE", message: redactSecrets(error.message) }], startedAt);
    }
    if (error instanceof ZodError || error instanceof SyntaxError) {
      const message = error instanceof ZodError
        ? error.issues.map((issue) => issue.message).join("; ")
        : "Recipe or Canonical IR input is not valid JSON or supported YAML";
      return envelopeResult(1, null, [{ code: "VALIDATION_FAILURE", message: redactSecrets(message) }], startedAt);
    }
    if (isMissingFile(error)) {
      const message = error.path ? `Required synthesis input is missing: ${String(error.path)}` : "Required synthesis input is missing";
      return envelopeResult(2, null, [{ code: "MISSING_INPUT", message: redactSecrets(message) }], startedAt);
    }
    const message = error instanceof Error ? error.message : String(error);
    return envelopeResult(3, null, [{ code: "INTERNAL_ERROR", message: redactSecrets(message) }], startedAt);
  }
}

/** Parses JSON recipes and the documented, dependency-free YAML recipe subset. */
function parseRecipeDocument(source: string): unknown {
  const trimmed = source.trimStart();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) return JSON.parse(source) as unknown;

  const recipe: Record<string, unknown> = {};
  let section: "sources" | "overrides" | undefined;
  let currentSource: Record<string, unknown> | undefined;
  let includeListOpen = false;
  let dimensionDefaults: Record<string, unknown> | undefined;

  for (const [index, rawLine] of source.replace(/^\uFEFF/, "").split(/\r?\n/).entries()) {
    if (/^\s*\t/.test(rawLine)) throw recipeYamlError(index + 1, "tabs are not supported for indentation");
    const withoutComment = stripRecipeYamlComment(rawLine);
    if (!withoutComment.trim() || withoutComment.trim() === "---" || withoutComment.trim() === "...") continue;
    const indentation = withoutComment.length - withoutComment.trimStart().length;
    const text = withoutComment.trim();

    if (indentation === 0) {
      section = undefined;
      currentSource = undefined;
      includeListOpen = false;
      dimensionDefaults = undefined;
      const [key, value] = parseRecipeYamlEntry(text, index + 1);
      if (!["name", "version", "sources", "overrides", "target_export"].includes(key)) {
        throw recipeYamlError(index + 1, `unsupported recipe field '${key}'`);
      }
      if (Object.hasOwn(recipe, key)) throw recipeYamlError(index + 1, `duplicate field '${key}'`);
      if (key === "sources" && value === "") {
        recipe.sources = [];
        section = "sources";
      } else if (key === "overrides" && value === "") {
        recipe.overrides = {};
        section = "overrides";
      } else {
        recipe[key] = parseRecipeYamlValue(value, index + 1);
      }
      continue;
    }

    if (section === "sources") {
      if (indentation === 2 && (text === "-" || text.startsWith("- "))) {
        const sources = recipe.sources as Array<Record<string, unknown>>;
        currentSource = {};
        sources.push(currentSource);
        includeListOpen = false;
        const firstEntry = text.slice(1).trim();
        if (firstEntry) {
          const [key, value] = parseRecipeYamlEntry(firstEntry, index + 1);
          assignRecipeSourceField(currentSource, key, value, index + 1);
        }
        continue;
      }
      if (indentation === 4 && currentSource) {
        const [key, value] = parseRecipeYamlEntry(text, index + 1);
        includeListOpen = key === "include" && value === "";
        assignRecipeSourceField(currentSource, key, value, index + 1);
        continue;
      }
      if (indentation === 6 && currentSource && includeListOpen && text.startsWith("-")) {
        const include = currentSource.include as unknown[];
        include.push(parseRecipeYamlValue(text.slice(1).trim(), index + 1));
        continue;
      }
      throw recipeYamlError(index + 1, "expected a source entry or source field at the documented indentation");
    }

    if (section === "overrides") {
      if (indentation === 2) {
        const [key, value] = parseRecipeYamlEntry(text, index + 1);
        if (key !== "dimension_defaults" || value !== "") {
          throw recipeYamlError(index + 1, "only overrides.dimension_defaults is supported");
        }
        const overrides = recipe.overrides as Record<string, unknown>;
        if (Object.hasOwn(overrides, key)) throw recipeYamlError(index + 1, `duplicate field '${key}'`);
        dimensionDefaults = {};
        overrides[key] = dimensionDefaults;
        continue;
      }
      if (indentation === 4 && dimensionDefaults) {
        const [key, value] = parseRecipeYamlEntry(text, index + 1);
        if (Object.hasOwn(dimensionDefaults, key)) throw recipeYamlError(index + 1, `duplicate dimension default '${key}'`);
        dimensionDefaults[key] = parseRecipeYamlValue(value, index + 1);
        continue;
      }
      throw recipeYamlError(index + 1, "expected overrides.dimension_defaults at the documented indentation");
    }

    throw recipeYamlError(index + 1, "unexpected indented value");
  }
  return recipe;
}

function assignRecipeSourceField(source: Record<string, unknown>, key: string, value: string, line: number): void {
  if (!["framework", "commit", "include"].includes(key)) throw recipeYamlError(line, `unsupported source field '${key}'`);
  if (Object.hasOwn(source, key)) throw recipeYamlError(line, `duplicate source field '${key}'`);
  source[key] = key === "include" && value === "" ? [] : parseRecipeYamlValue(value, line);
}

function parseRecipeYamlEntry(text: string, line: number): [string, string] {
  const match = /^([A-Za-z0-9_-]+):(?:\s*(.*))?$/.exec(text);
  if (!match) throw recipeYamlError(line, "expected a key/value entry");
  return [match[1]!, match[2] ?? ""];
}

function parseRecipeYamlValue(value: string, line: number): unknown {
  const trimmed = value.trim();
  if (trimmed.startsWith("[") || trimmed.endsWith("]")) {
    if (!trimmed.startsWith("[") || !trimmed.endsWith("]")) throw recipeYamlError(line, "unterminated inline list");
    const contents = trimmed.slice(1, -1).trim();
    return contents ? splitRecipeYamlList(contents, line).map((item) => parseRecipeYamlString(item, line)) : [];
  }
  return parseRecipeYamlString(trimmed, line);
}

function splitRecipeYamlList(value: string, line: number): string[] {
  const items: string[] = [];
  let quote: "'" | '"' | undefined;
  let escaped = false;
  let start = 0;
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index]!;
    if (quote === '"') {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') quote = undefined;
    } else if (quote === "'") {
      if (character === "'" && value[index + 1] === "'") index += 1;
      else if (character === "'") quote = undefined;
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === ",") {
      items.push(value.slice(start, index).trim());
      start = index + 1;
    }
  }
  if (quote) throw recipeYamlError(line, "unterminated quoted list value");
  items.push(value.slice(start).trim());
  if (items.some((item) => !item)) throw recipeYamlError(line, "inline lists cannot contain empty values");
  return items;
}

function parseRecipeYamlString(value: string, line: number): string {
  if (value.startsWith('"')) {
    try {
      const parsed: unknown = JSON.parse(value);
      if (typeof parsed !== "string") throw recipeYamlError(line, "recipe values must be strings");
      return parsed;
    } catch (error) {
      if (error instanceof SynthesizeCommandError) throw error;
      throw recipeYamlError(line, "invalid double-quoted string");
    }
  }
  if (value.startsWith("'")) {
    if (!value.endsWith("'") || value.length < 2) throw recipeYamlError(line, "unterminated single-quoted string");
    return value.slice(1, -1).replace(/''/g, "'");
  }
  if (/^[&*!>|]/.test(value)) throw recipeYamlError(line, "YAML tags, aliases, and block scalars are not supported");
  return value;
}

function stripRecipeYamlComment(line: string): string {
  let quote: "'" | '"' | undefined;
  let escaped = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index]!;
    if (quote === '"') {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') quote = undefined;
    } else if (quote === "'") {
      if (character === "'" && line[index + 1] === "'") index += 1;
      else if (character === "'") quote = undefined;
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === "#" && (index === 0 || /\s/.test(line[index - 1]!))) {
      return line.slice(0, index);
    }
  }
  return line;
}

function recipeYamlError(line: number, message: string): SynthesizeCommandError {
  return new SynthesizeCommandError(`Recipe YAML line ${line}: ${message}`, 1);
}

function parseArguments(args: readonly string[]): SynthesizeArguments {
  let recipePath: string | undefined;
  let outputPath: string | undefined;
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]!;
    if (argument === "--json") continue;
    if (argument === "--recipe" || argument === "--out") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new SynthesizeCommandError(`${argument} requires a value`, 2);
      index += 1;
      if (argument === "--recipe") {
        if (recipePath !== undefined) throw new SynthesizeCommandError("--recipe may only be supplied once", 2);
        recipePath = value;
      } else {
        if (outputPath !== undefined) throw new SynthesizeCommandError("--out may only be supplied once", 2);
        outputPath = value;
      }
      continue;
    }
    throw new SynthesizeCommandError(`Unknown synthesize argument '${argument}'`, 2);
  }
  if (!recipePath) throw new SynthesizeCommandError("synthesize requires --recipe <path>", 2);
  if (!outputPath) throw new SynthesizeCommandError("synthesize requires --out <dir>", 2);
  return { recipePath, outputPath };
}

type SynthesisSourceIR = ReturnType<typeof CanonicalIRDocumentSchema.parse>;

async function loadRecipeAndSources(
  input: unknown,
  storageRoot: string,
  registryOverride?: FrameworkRegistry,
): Promise<{ recipe: HybridizationRecipe; sourceDocuments: Map<string, SynthesisSourceIR> }> {
  const internalRecipe = HybridizationRecipeSchema.safeParse(input);
  if (internalRecipe.success) {
    const sourceDocuments = new Map<string, SynthesisSourceIR>();
    for (const source of internalRecipe.data.sources) {
      sourceDocuments.set(source.framework_id, await readSourceIR(storageRoot, source.framework_id, source.commit_sha));
    }
    return { recipe: internalRecipe.data, sourceDocuments };
  }

  const publicRecipe = PublicHybridRecipeSchema.parse(input);
  const registry = registryOverride ?? await loadRegistry(storageRoot);
  const sourceDocuments = new Map<string, SynthesisSourceIR>();
  const sources: HybridizationRecipe["sources"] = [];
  for (const [index, source] of publicRecipe.sources.entries()) {
    const framework = resolvePublicFramework(registry, source.framework);
    if (!framework) throw new SynthesizeCommandError(`Unknown source framework '${source.framework}'`, 2);
    const commitSha = await resolveAnalyzedCommit(storageRoot, framework.framework_id, source.commit);
    const document = await readSourceIR(storageRoot, framework.framework_id, commitSha);
    sourceDocuments.set(framework.framework_id, document);
    const includeComponentIds = resolveIncludeSelectors(source.include, document);
    sources.push({
      framework_id: framework.framework_id,
      commit_sha: commitSha,
      namespace_prefix: framework.slug,
      priority_rank: index + 1,
      exclude_component_ids: [],
      ...(includeComponentIds ? { include_component_ids: includeComponentIds } : {}),
    });
  }

  const dimensionArbitrationDefaults: Record<string, HybridizationRecipe["arbitration_strategy"]> = {};
  for (const [rawDimension, rawStrategy] of Object.entries(publicRecipe.overrides.dimension_defaults)) {
    const dimensionName = rawDimension.replace(/^B\d+_/, "");
    const dimension = BasisDimensionSchema.safeParse(dimensionName);
    if (!dimension.success) throw new SynthesizeCommandError(`Unknown basis dimension '${rawDimension}'`, 1);
    dimensionArbitrationDefaults[dimension.data] = normalizePublicArbitrationStrategy(rawStrategy);
  }

  const recipeId = `synth:recipe:${slugify(publicRecipe.name)}-${slugify(publicRecipe.version)}`;
  const recipe = HybridizationRecipeSchema.parse({
    recipe_id: recipeId,
    name: publicRecipe.name,
    description: `Public hybridization recipe version ${publicRecipe.version}`,
    target_format: publicRecipe.target_export,
    sources,
    objective: "balanced-governance",
    arbitration_strategy: "conservative-most-restrictive",
    dimension_arbitration_defaults: dimensionArbitrationDefaults,
    dimension_overrides: [],
    explicit_rules: [],
    rewiring_rules: [],
  });
  return { recipe, sourceDocuments };
}

function resolvePublicFramework(registry: FrameworkRegistry, reference: string) {
  const directMatch = registry.get(reference);
  if (directMatch) return directMatch;
  const normalizedReference = normalizeRepositoryReference(reference);
  return registry.list().find((framework) => normalizeRepositoryReference(framework.repository_url) === normalizedReference);
}

function normalizeRepositoryReference(reference: string): string {
  const trimmed = reference.trim().replace(/^git@[^:]+:/, "").replace(/\.git$/i, "").replace(/\/+$/, "");
  try {
    return new URL(trimmed).pathname.replace(/^\/+|\/+$/g, "").replace(/\.git$/i, "").toLowerCase();
  } catch {
    return trimmed.replace(/^\/+|\/+$/g, "").toLowerCase();
  }
}

function resolveIncludeSelectors(selectors: readonly string[], document: SynthesisSourceIR): string[] | undefined {
  if (selectors.length === 0) return undefined;
  const selected = new Set<string>();
  for (const selector of selectors) {
    if (document.component_definitions.some((component) => component.id === selector)) {
      selected.add(selector);
      continue;
    }
    const separator = selector.indexOf(":");
    if (separator < 1 || separator === selector.length - 1) {
      throw new SynthesizeCommandError(`Invalid recipe include selector '${selector}'`, 1);
    }
    const kind = selector.slice(0, separator).toLowerCase();
    const slug = slugify(selector.slice(separator + 1));
    if (kind === "skill") {
      let skill = document.skills.find((candidate) => candidate.slug === slug || slugify(candidate.name) === slug);
      if (!skill && slug === "root" && document.skills.length > 0) {
        skill = document.skills[0];
      }
      if (!skill) throw new SynthesizeCommandError(`Recipe selector '${selector}' does not match a skill (available: ${document.skills.map((candidate) => candidate.slug).join(", ") || "none"})`, 1);
      for (const version of document.skill_versions.filter((candidate) => candidate.skill_id === skill.id)) {
        for (const componentId of version.component_ids) selected.add(componentId);
      }
      continue;
    }

    const dimensionName = selectorDimension(kind);
    if (!dimensionName) throw new SynthesizeCommandError(`Unsupported recipe include kind '${kind}'`, 1);
    const matchingComponents = document.component_definitions.filter((component) => {
      if (component.dimension !== dimensionName) return false;
      const searchable = `${component.name} ${component.id} ${component.provenance.file_path}`;
      return slugify(searchable).includes(slug);
    });
    if (matchingComponents.length === 0) {
      throw new SynthesizeCommandError(`Recipe selector '${selector}' does not match a source component`, 1);
    }
    for (const component of matchingComponents) selected.add(component.id);
  }
  return [...selected].sort();
}

function selectorDimension(kind: string): string | undefined {
  const aliases: Record<string, string> = {
    contract: "Contracts",
    operation: "Operations",
    tool: "Operations",
    workflow: "Workflows",
    trait: "Traits",
    policy: "Policies",
    artifact: "Artifacts",
    state: "State",
    adapter: "Adapters",
    evaluator: "Verification",
    verification: "Verification",
  };
  return aliases[kind];
}

function normalizePublicArbitrationStrategy(value: string): HybridizationRecipe["arbitration_strategy"] {
  const strategies: Record<string, HybridizationRecipe["arbitration_strategy"]> = {
    STRICTEST_WINS: "conservative-most-restrictive",
    STRICT_PRECEDENCE: "strict-precedence",
    EXPLICIT_OVERRIDE: "explicit-override",
    UNION_MERGE: "synthesis-union",
    FAIL_CLOSED: "fail-closed",
  };
  const strategy = strategies[value.toUpperCase()];
  if (!strategy) throw new SynthesizeCommandError(`Unsupported dimension default strategy '${value}'`, 1);
  return strategy;
}

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

async function resolveAnalyzedCommit(storageRoot: string, frameworkId: string, commitReference: string): Promise<string> {
  const proposalRoot = join(storageRoot, "proposals", "analysis", frameworkId);
  const legacyIrRoot = join(storageRoot, "ir", frameworkId);
  const roots = [proposalRoot, legacyIrRoot];
  const candidates = new Set<string>();
  for (const root of roots) {
    try {
      const entries = await readdir(root, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory() || !/^[a-f0-9]{40}$/.test(entry.name)) continue;
        const proposalFile = join(proposalRoot, entry.name, "structural-ir.json");
        const legacyFile = join(legacyIrRoot, entry.name, "canonical.json");
        if (await fileExists(root === proposalRoot ? proposalFile : legacyFile)) candidates.add(entry.name);
      }
    } catch (error) {
      if (!isMissingFile(error)) throw error;
    }
  }
  const matches = [...candidates].filter((commit) => commit.startsWith(commitReference));
  if (matches.length !== 1) {
    const reason = matches.length === 0 ? "does not match an analyzed commit" : "is ambiguous across analyzed commits";
    throw new SynthesizeCommandError(matches.length === 0 && candidates.size === 0
      ? `No analysis proposals exist for '${frameworkId}'`
      : `Commit '${commitReference}' ${reason} for '${frameworkId}'`, 2);
  }
  return matches[0]!;
}

async function readSourceIR(storageRoot: string, frameworkId: string, commitSha: string): Promise<SynthesisSourceIR> {
  const proposalPath = join(storageRoot, "proposals", "analysis", frameworkId, commitSha, "structural-ir.json");
  const legacyPath = join(storageRoot, "ir", frameworkId, commitSha, "canonical.json");
  const sourcePath = await fileExists(proposalPath) ? proposalPath : legacyPath;
  return CanonicalIRDocumentSchema.parse(JSON.parse(await readFile(sourcePath, "utf8")) as unknown);
}

async function loadRegistry(storageRoot: string): Promise<FrameworkRegistry> {
  const registryPath = join(storageRoot, "registry.json");
  try {
    return FrameworkRegistry.fromJSON(JSON.parse(await readFile(registryPath, "utf8")) as unknown);
  } catch (error) {
    if (!isMissingFile(error)) throw error;
    return createDefaultFrameworkRegistry();
  }
}

async function writeSynthesisPackage(
  outputRoot: string,
  document: HybridCanonicalIRDocument,
  reconstruction: ReconstructionPackage,
  recipe: HybridizationRecipe,
): Promise<void> {
  const validatedDocument = HybridCanonicalIRDocumentSchema.parse(document);
  const reservedPaths = new Set(["canonical-ir.json", "reconstruction-manifest.json", "synthesis-manifest.json"]);
  for (const file of reconstruction.files) {
    const safePath = NormalizedRelativePathSchema.parse(file.path);
    if (reservedPaths.has(safePath)) throw new SynthesizeCommandError(`Reconstructed package uses reserved path '${safePath}'`, 1);
  }
  await mkdir(outputRoot, { recursive: true });
  for (const file of reconstruction.files) {
    const outputPath = await resolveSafeOutputPath(outputRoot, file.path);
    const bytes = file.content_encoding === "base64" ? Buffer.from(file.content, "base64") : Buffer.from(file.content, "utf8");
    if (file.git_mode === "120000") {
      const temporary = `${outputPath}.pending-${randomUUID()}`;
      await rm(outputPath, { force: true }).catch((error: unknown) => { if (!isMissingFile(error)) throw error; });
      await symlink(bytes.toString("utf8"), temporary);
      await rename(temporary, outputPath);
      continue;
    }
    const temporary = `${outputPath}.pending-${randomUUID()}`;
    await writeFile(temporary, bytes, { flag: "wx", mode: file.executable || file.git_mode === "100755" ? 0o755 : 0o644 });
    await rename(temporary, outputPath);
    if (file.executable || file.git_mode === "100755") await chmod(outputPath, 0o755);
  }
  await writeJsonArtifact(outputRoot, "canonical-ir.json", validatedDocument);
  await writeJsonArtifact(outputRoot, "reconstruction-manifest.json", {
    framework_id: reconstruction.framework_id,
    commit_sha: reconstruction.commit_sha,
    target_format: reconstruction.target_format,
    generator_version: reconstruction.generator_version,
    generated_at: reconstruction.generated_at,
    total_bytes: reconstruction.total_bytes,
    files: reconstruction.files.map(({ path, content_hash, byte_length, component_ids, remainder_slice_ids, executable, git_mode }) => ({
      path, content_hash, byte_length, component_ids, remainder_slice_ids,
      ...(executable ? { executable } : {}),
      ...(git_mode ? { git_mode } : {}),
    })),
  });
  await writeJsonArtifact(outputRoot, "synthesis-manifest.json", {
    artifact_role: "synthesis-proposal",
    proposal_only: true,
    selection_authority: "legacy-recipe-heuristic",
    accepted_result_root: null,
    pending_acceptance_stages: ["S04", "S06", "S07", "S08", "S09", "S10", "S11", "S12"],
    recipe_id: recipe.recipe_id,
    target_format: reconstruction.target_format,
    framework_id: reconstruction.framework_id,
    commit_sha: reconstruction.commit_sha,
    component_count: validatedDocument.component_definitions.length,
    relationship_count: validatedDocument.relationships.length,
    remainder_slice_count: validatedDocument.remainder.slices.length,
  });
}

async function resolveSafeOutputPath(outputRoot: string, relativePath: string): Promise<string> {
  const normalizedPath = NormalizedRelativePathSchema.parse(relativePath);
  const target = resolve(outputRoot, ...normalizedPath.split("/"));
  const pathFromRoot = relative(outputRoot, target);
  if (pathFromRoot === ".." || pathFromRoot.startsWith(`..${sep}`) || isAbsolute(pathFromRoot)) {
    throw new SynthesizeCommandError(`Reconstructed path '${relativePath}' escapes the output directory`, 1);
  }
  let current = outputRoot;
  for (const segment of normalizedPath.split("/").slice(0, -1)) {
    current = join(current, segment);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink() || !info.isDirectory()) throw new SynthesizeCommandError(`Output parent '${current}' is not a safe directory`, 1);
    } catch (error) {
      if (!isMissingFile(error)) throw error;
      await mkdir(current);
    }
  }
  return target;
}

async function writeJsonArtifact(outputRoot: string, path: string, value: unknown): Promise<void> {
  const outputPath = await resolveSafeOutputPath(outputRoot, path);
  const temporary = `${outputPath}.pending-${randomUUID()}`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx", mode: 0o644 });
  await rename(temporary, outputPath);
}

function isMissingFile(error: unknown): error is NodeJS.ErrnoException {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await readFile(path);
    return true;
  } catch (error) {
    if (isMissingFile(error)) return false;
    throw error;
  }
}

function envelopeResult(exitCode: number, data: unknown, diagnostics: JsonEnvelope["diagnostics"], startedAt: number): SynthesizeCommandResult {
  const envelope: JsonEnvelope = {
    status: exitCode === 0 ? "success" : "error",
    command: "synthesize",
    metamodel_version: METAMODEL_VERSION,
    basis_version: BASIS_VERSION,
    analyzer_version: ANALYZER_VERSION,
    execution_time_ms: Math.max(0, Date.now() - startedAt),
    data,
    diagnostics,
  };
  return { exitCode, stdout: `${JSON.stringify(envelope)}\n`, stderr: "" };
}
