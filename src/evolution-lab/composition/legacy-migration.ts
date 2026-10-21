import {
  chmod,
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  readlink,
  realpath,
  rename,
  rm,
  symlink,
  utimes,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { computeCanonicalDigest, computeRawDigest } from "./canonical-serialization.js";
import { computeSnapshotMerkleRoot, SnapshotFileRecordSchema } from "../ingestion/manifest.js";
import { readVerifiedSnapshotFiles, verifySnapshotManifest } from "../ingestion/verified-read.js";

type JsonObject = Record<string, unknown>;
type FileKind = "directory" | "file" | "symlink";

export interface LegacyMigrationOptions {
  legacyRoot: string;
  outDir: string;
  cwd?: string;
  onProgress?: (event: LegacyMigrationProgressEvent) => void | Promise<void>;
}

export interface LegacyMigrationProgressEvent {
  stage: "backup-preserved";
  backup_path: "backup/legacy";
  inventory_sha256: string;
  entry_count: number;
}

export interface LegacyMigrationResult {
  migration_id: string;
  progress: {
    current: "shadow-built";
    inventoried: true;
    shadow_built: true;
    shadow_validated: false;
    cutover_ready: false;
    active: false;
    legacy_retired: false;
    meaning: string;
  };
  approval_state: "unapproved";
  activation_state: "unchanged";
  cutover_ready: false;
  actual_input: {
    file_count: number;
    physical_skill_count: number | null;
    indexed_skill_count: number | null;
    legacy_semantics: "proposal-only";
    live_source_archives_verified: boolean;
  };
  historical_reconciliation: {
    source_inventory_skill_count: number | null;
    historical_reported_physical_skill_count: number | null;
    historical_reported_indexed_skill_count: number | null;
    historical_provenance_link_mismatch_count: number | null;
    lineage_inferred: false;
    live_reconciliation: "pending" | "reconciled" | "inconsistent";
  };
  pending_repair_count: number;
  external_request_count: number;
  report_path: string;
  candidate_path: string;
}

export class LegacyMigrationError extends Error {
  readonly code: string;

  constructor(code: string, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "LegacyMigrationError";
    this.code = code;
  }
}

interface InventoryEntry {
  path: string;
  kind: FileKind;
  mode: number;
  size: number;
  sha256: string | null;
  symlink_target?: string;
}

interface PendingRepair {
  code: string;
  path: string;
  message: string;
  value?: unknown;
}

interface HistoricalEvidence {
  status: "verified" | "incomplete";
  sources: Array<{
    path: string;
    sha256: string;
    output_path: string;
  }>;
  source_inventories: Array<{
    framework_id: string;
    commit_sha: string;
    sealed: boolean;
    included_files: number;
    skill_count: number;
    skill_slugs: string[];
    manifest_sha256: string;
    snapshot_root_sha256: string;
    source_refs: string[];
  }>;
  source_inventory_skill_count: number | null;
  reported_physical_skill_count: number | null;
  reported_indexed_skill_count: number | null;
  unindexed_skill_slugs: string[];
  provenance_mismatch_findings: Array<JsonObject & { disposition: "legacy-finding-only" }>;
  lineage_created: false;
  notes: string[];
}

interface LegacySnapshotInventory {
  framework_id: string;
  commit_sha: string;
  archive_path: string;
  manifest_path: string;
  manifest_sha256: string;
  archive_sha256?: string;
  skill_slugs: string[];
  verification: "manifest-and-archive" | "manifest-only";
}

interface ImportedMembershipReconciliation {
  status: "pending" | "reconciled" | "inconsistent";
  source_skill_count: number | null;
  physical_skill_count: number | null;
  indexed_skill_count: number | null;
  source_skill_slugs: string[];
  physical_without_source: string[];
  source_without_physical: string[];
  duplicate_source_memberships: Array<{ skill_slug: string; framework_ids: string[] }>;
  physical_without_index: string[];
  index_without_physical: string[];
  index_source_membership_mismatches: Array<{
    skill_slug: string;
    expected_framework_ids: string[];
    reported_framework_ids: string[];
  }>;
  source_inventories_verified: boolean;
}

const HISTORICAL_EVIDENCE_PATHS = [
  ".scratch/shared-core-synthesis-redesign/evidence/corpus-current.json",
  ".scratch/shared-core-synthesis-redesign/evidence/probes-current.json",
  ".scratch/skill-synthesis-defect/evidence/inventory.json",
] as const;

const PINNED_FRAMEWORKS = [
  { framework_id: "fmk:mattpocock-skills", slug: "mattpocock-skills", commit_sha: "49dd158d1076134a641b33efb035946536778336" },
  { framework_id: "fmk:obra-superpowers", slug: "obra-superpowers", commit_sha: "bb92a77741419a4ab5f06e711a283343f1ada0c3" },
] as const;

const KNOWN_BASIS_DIMENSIONS = new Set([
  "Contracts", "Operations", "Workflows", "Traits", "Policies", "Artifacts", "State", "Adapters", "Verification",
]);
const SUPPORTED_PROFILES = new Set(["portable", "native"]);
const LEGACY_SEMANTIC_PATH = /(?:^|\/)(?:ir|judgments?|evidence|basis-audit|core-classification|roundtrip-judgments?)(?:\/|$)/i;
const THREAD_PATH = /(?:^|\/)(?:master-thread|ariadne-thread|thread)(?:-(?:v)?\d+)?\.json$/i;

function asObject(value: unknown): JsonObject | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as JsonObject
    : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function safeRelativePath(path: string): string {
  return path.split(sep).join("/");
}

function isWithin(parent: string, candidate: string): boolean {
  const rel = relative(parent, candidate);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

function modeOf(mode: number): number {
  return mode & 0o7777;
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function errCode(error: unknown): string | undefined {
  return asObject(error)?.code as string | undefined;
}

async function scanTree(root: string): Promise<InventoryEntry[]> {
  const entries: InventoryEntry[] = [];

  async function visit(absolutePath: string, relativePath: string): Promise<void> {
    const stat = await lstat(absolutePath);
    if (stat.isDirectory()) {
      entries.push({ path: relativePath || ".", kind: "directory", mode: modeOf(stat.mode), size: 0, sha256: null });
      const children = (await readdir(absolutePath)).sort();
      for (const child of children) {
        const childPath = relativePath ? `${relativePath}/${child}` : child;
        await visit(join(absolutePath, child), childPath);
      }
      return;
    }
    if (stat.isFile()) {
      const bytes = await readFile(absolutePath);
      entries.push({
        path: safeRelativePath(relativePath),
        kind: "file",
        mode: modeOf(stat.mode),
        size: bytes.byteLength,
        sha256: computeRawDigest(bytes),
      });
      return;
    }
    if (stat.isSymbolicLink()) {
      const target = await readlink(absolutePath);
      const bytes = Buffer.from(target, "utf8");
      entries.push({
        path: safeRelativePath(relativePath),
        kind: "symlink",
        mode: modeOf(stat.mode),
        size: bytes.byteLength,
        sha256: computeRawDigest(bytes),
        symlink_target: target,
      });
      return;
    }
    throw new LegacyMigrationError(
      "UNSUPPORTED_LEGACY_FILE_TYPE",
      `Legacy path '${relativePath}' is not a regular file, directory, or symlink`,
    );
  }

  await visit(root, "");
  return entries.sort((left, right) => compareText(left.path, right.path));
}

function inspectSymlinkTargets(root: string, entries: InventoryEntry[], repairs: PendingRepair[]): void {
  for (const entry of entries) {
    if (entry.kind !== "symlink" || entry.symlink_target === undefined) continue;
    const linkPath = resolve(root, ...entry.path.split("/"));
    const targetPath = resolve(dirname(linkPath), entry.symlink_target);
    if (targetPath === linkPath || targetPath === root) {
      repairs.push({
        code: "legacy-symlink-self-reference",
        path: entry.path,
        message: `Legacy symlink '${entry.path}' points to itself or the legacy root; preserve it without following and resolve it before cutover`,
        value: entry.symlink_target,
      });
      continue;
    }
    if (!isWithin(root, targetPath)) {
      repairs.push({
        code: "legacy-symlink-out-of-root",
        path: entry.path,
        message: `Legacy symlink '${entry.path}' points outside the legacy root; preserve it without following and resolve it before cutover`,
        value: entry.symlink_target,
      });
      continue;
    }
    if (isWithin(targetPath, linkPath)) {
      repairs.push({
        code: "legacy-symlink-cycle-risk",
        path: entry.path,
        message: `Legacy symlink '${entry.path}' points to an ancestor directory and could create a traversal cycle; preserve it without following and resolve it before cutover`,
        value: entry.symlink_target,
      });
    }
  }
}

async function copyTreePreserving(root: string, destination: string): Promise<void> {
  async function copyEntry(sourcePath: string, targetPath: string): Promise<void> {
    const stat = await lstat(sourcePath);
    if (stat.isDirectory()) {
      await mkdir(targetPath, { recursive: true, mode: 0o700 });
      const children = (await readdir(sourcePath)).sort();
      for (const child of children) await copyEntry(join(sourcePath, child), join(targetPath, child));
      await chmod(targetPath, modeOf(stat.mode));
      await utimes(targetPath, stat.atime, stat.mtime);
      return;
    }
    if (stat.isFile()) {
      await mkdir(dirname(targetPath), { recursive: true });
      await copyFile(sourcePath, targetPath);
      await chmod(targetPath, modeOf(stat.mode));
      await utimes(targetPath, stat.atime, stat.mtime);
      return;
    }
    if (stat.isSymbolicLink()) {
      const target = await readlink(sourcePath);
      await mkdir(dirname(targetPath), { recursive: true });
      await symlink(target, targetPath);
      return;
    }
    throw new LegacyMigrationError("UNSUPPORTED_LEGACY_FILE_TYPE", `Cannot preserve '${sourcePath}'`);
  }

  await mkdir(destination, { recursive: true, mode: 0o700 });
  const rootStat = await lstat(root);
  for (const child of (await readdir(root)).sort()) await copyEntry(join(root, child), join(destination, child));
  await chmod(destination, modeOf(rootStat.mode));
  await utimes(destination, rootStat.atime, rootStat.mtime);
}

function sameInventory(left: InventoryEntry[], right: InventoryEntry[]): boolean {
  const normalize = (entries: InventoryEntry[]) => entries.map(({ path, kind, mode, size, sha256, symlink_target }) => ({
    path, kind, mode, size, sha256, symlink_target,
  }));
  return JSON.stringify(normalize(left)) === JSON.stringify(normalize(right));
}

async function readJson(path: string): Promise<unknown> {
  const raw = await readFile(path, "utf8");
  return JSON.parse(raw) as unknown;
}

function locateThreadFiles(entries: InventoryEntry[]): InventoryEntry[] {
  return entries.filter((entry) => entry.kind === "file" && THREAD_PATH.test(entry.path));
}

function skillSlugFromPath(path: string): string | undefined {
  const match = /(?:^|\/)(?:\.agents\/)?skills\/(?:[^/]+\/)*([^/]+)\/SKILL\.md$/i.exec(path);
  return match?.[1];
}

function phaseId(phase: unknown): string | undefined {
  const record = asObject(phase);
  return asString(record?.id) ?? asString(record?.phase_id);
}

function threadGaps(thread: JsonObject, ids: string[]): string[] {
  const gaps = new Set<string>();
  // A legacy claim is kept in the proposal, but still needs external rebinding.
  gaps.add("entry-phase-binding");
  gaps.add("gate-applicability");
  gaps.add("bypass-review");
  gaps.add("mode-bindings");
  gaps.add("context-bindings");
  gaps.add("provenance-rebinding");
  gaps.add("terminal-obligations");
  gaps.add("rebuilt-bundle-references");
  gaps.add("fresh-workflow-and-fidelity-evidence");
  return [...gaps];
}

function makeThreadProposal(path: string, bytes: Buffer): { proposal?: JsonObject; repairs: PendingRepair[] } {
  const repairs: PendingRepair[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(bytes.toString("utf8")) as unknown;
  } catch (error) {
    return {
      repairs: [{ code: "malformed-thread-json", path, message: `Thread JSON cannot be parsed: ${error instanceof Error ? error.message : String(error)}` }],
    };
  }
  const thread = asObject(parsed);
  const phases = Array.isArray(thread?.phases) ? thread.phases : undefined;
  const schemaRevision = asString(thread?.schema_revision);
  const fileVersion = /(?:^|\/)(?:master-thread|ariadne-thread|thread)-(?:v)?(\d+)\.json$/i.exec(path)?.[1];
  if (fileVersion && !["1", "2"].includes(fileVersion)) {
    return {
      repairs: [{ code: "thread-dialect-unsupported", path, message: `Thread filename version '${fileVersion}' is unsupported; original bytes remain in the backup`, value: fileVersion }],
    };
  }
  const dialect = schemaRevision === "1.0.0"
    ? "thread-v1"
    : schemaRevision === "2.0.0"
    ? "thread-v2"
    : undefined;
  if (!thread || !phases || !dialect || (fileVersion && schemaRevision !== `${fileVersion}.0.0`)) {
    repairs.push({
      code: "thread-dialect-unsupported",
      path,
      message: "Only matching Thread v1 and v2 manifest dialects are recognized; the original bytes were preserved as-is",
      value: { schema_revision: schemaRevision ?? "missing schema_revision", filename_version: fileVersion ?? null },
    });
    return { repairs };
  }

  const ids = phases.map(phaseId);
  const validIds = ids.filter((id): id is string => Boolean(id));
  if (validIds.length !== phases.length) {
    repairs.push({ code: "malformed-thread-membership", path, message: "One or more Thread phases have no stable phase id" });
  }
  if (new Set(validIds).size !== validIds.length) {
    repairs.push({ code: "duplicate-thread-phase-id", path, message: "Thread phase ids are not unique" });
  }

  const transitions: Array<{ from: string; to: string }> = [];
  for (const phase of phases) {
    const sourceId = phaseId(phase);
    const record = asObject(phase);
    const declared = Array.isArray(record?.transitions) ? record.transitions : [];
    for (const transition of declared) {
      const target = asObject(transition)?.target_phase;
      if (sourceId && typeof target === "string" && target.length > 0) transitions.push({ from: sourceId, to: target });
    }
  }
  const outgoing = new Set(transitions.map((edge) => edge.from));
  const exitCandidates = validIds.filter((id) => !outgoing.has(id));
  const entryClaim = asString(thread.entry_phase_id);
  const gaps = threadGaps(thread, validIds);
  return {
    repairs,
    proposal: {
      schema: "legacy-workflow-migration-proposal/v1",
      status: "pending-external-review",
      source_path: path,
      source_sha256: computeRawDigest(bytes),
      legacy_dialect: dialect,
      legacy_version: asString(thread.version) ?? null,
      legacy_entry_claim: entryClaim ?? null,
      inferred_entry: null,
      source_phase_order: validIds,
      phase_order_use: "preserved-for-reference-only; never used to infer entry, edges, or terminal approval",
      declared_transitions: transitions,
      observed_terminal_candidates: exitCandidates,
      terminal_candidates_are_claims_only: true,
      missing_obligations: gaps,
      old_rungs_and_provenance_are_authoritative: false,
      new_thread_ref: null,
      new_bundle_refs: [],
      new_workflow_evidence_refs: [],
      source_fidelity_evidence_refs: [],
    },
  };
}

function walkJson(value: unknown, visit: (key: string, nested: unknown) => void): void {
  if (Array.isArray(value)) {
    for (const child of value) walkJson(child, visit);
    return;
  }
  const record = asObject(value);
  if (!record) return;
  for (const [key, nested] of Object.entries(record)) {
    visit(key, nested);
    walkJson(nested, visit);
  }
}

function inspectLegacyPayload(path: string, payload: unknown, repairs: PendingRepair[]): void {
  walkJson(payload, (key, value) => {
    if (["dimension", "basis_dimension"].includes(key) && typeof value === "string" && !KNOWN_BASIS_DIMENSIONS.has(value)) {
      repairs.push({
        code: "unknown-basis-dialect",
        path,
        message: `Legacy basis value '${value}' has no declared mapping to the named v2 basis`,
        value,
      });
    }
    if (["canonical_basis_dimensions", "basis_dimensions"].includes(key) && Array.isArray(value)) {
      for (const item of value) {
        if (typeof item !== "string" || !KNOWN_BASIS_DIMENSIONS.has(item)) {
          repairs.push({
            code: "unknown-basis-dialect",
            path,
            message: "Legacy basis dimensions are unversioned or outside the named v2 basis; no ordinal remapping was attempted",
            value: item,
          });
        }
      }
    }
    if (["target_profile", "profile"].includes(key) && typeof value === "string" && !SUPPORTED_PROFILES.has(value)) {
      repairs.push({
        code: "unsupported-profile",
        path,
        message: `Legacy target profile '${value}' is not a supported portable or native profile`,
        value,
      });
    }
  });
}

function canonicalSourceName(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const candidate = value.trim();
  const known = PINNED_FRAMEWORKS.find((framework) => candidate === framework.framework_id || candidate === framework.slug);
  return known?.framework_id;
}

function inspectIndex(path: string | undefined, parsed: unknown, physicalSlugs: string[] | null, repairs: PendingRepair[]): {
  indexedSkillCount: number | null;
  indexedSlugs: string[];
  indexedMemberships: Record<string, string[]>;
} {
  if (!path || !parsed) return { indexedSkillCount: null, indexedSlugs: [], indexedMemberships: {} };
  const index = asObject(parsed);
  if (!index || !asObject(index.skills)) {
    repairs.push({ code: "malformed-index", path, message: "Legacy index has no skills membership object" });
    return { indexedSkillCount: null, indexedSlugs: [], indexedMemberships: {} };
  }
  if (index.version !== "1.0.0") {
    repairs.push({ code: "unsupported-index-dialect", path, message: "Legacy index version is not the recognized 1.0.0 dialect", value: index.version });
  }
  const skills = index.skills as JsonObject;
  const indexedSlugs = Object.keys(skills).sort();
  const indexedMemberships: Record<string, string[]> = {};
  const validateMemberships = (recordId: string, record: JsonObject, label: string): string[] | undefined => {
    const memberships = record.source_frameworks;
    if (!Array.isArray(memberships) || memberships.length === 0) {
      repairs.push({ code: "malformed-source-membership", path, message: `${label} has no explicit source_frameworks list`, value: recordId });
      return undefined;
    }
    const canonicalMemberships: string[] = [];
    for (const member of memberships) {
      const canonical = canonicalSourceName(member);
      if (!canonical) {
        repairs.push({ code: "malformed-source-membership", path, message: `${label} names an unknown source membership`, value: { record: recordId, member } });
      } else {
        canonicalMemberships.push(canonical);
      }
    }
    return [...new Set(canonicalMemberships)].sort();
  };
  for (const [key, value] of Object.entries(skills)) {
    const record = asObject(value);
    if (!record || !asString(record.slug) || record.slug !== key) {
      repairs.push({ code: "malformed-source-membership", path, message: `Index skill '${key}' does not carry a matching stable slug`, value: key });
      continue;
    }
    const memberships = validateMemberships(key, record, `Index skill '${key}'`);
    if (memberships) indexedMemberships[key] = memberships;
    if (physicalSlugs && !physicalSlugs.includes(key)) {
      repairs.push({ code: "index-without-physical-output", path, message: `Indexed skill '${key}' has no matching direct physical output` });
    }
  }
  for (const [id, value] of Object.entries(asObject(index.components) ?? {})) {
    const record = asObject(value);
    if (!record || !asString(record.id) || record.id !== id) {
      repairs.push({ code: "malformed-source-membership", path, message: `Index component '${id}' does not carry a matching stable id`, value: id });
      continue;
    }
    validateMemberships(id, record, `Index component '${id}'`);
  }
  for (const [id, value] of Object.entries(asObject(index.equivalence_classes) ?? {})) {
    const record = asObject(value);
    if (!record || !asString(record.class_id) || record.class_id !== id) {
      repairs.push({ code: "malformed-source-membership", path, message: `Index equivalence class '${id}' does not carry a matching stable id`, value: id });
      continue;
    }
    validateMemberships(id, record, `Index equivalence class '${id}'`);
  }
  if (physicalSlugs) {
    for (const slug of physicalSlugs) {
      if (!indexedSlugs.includes(slug)) {
        repairs.push({ code: "physical-output-without-index", path, message: `Physical skill '${slug}' has no matching index key` });
      }
    }
  }
  return { indexedSkillCount: indexedSlugs.length, indexedSlugs, indexedMemberships };
}

function reconcileImportedMemberships(
  inventories: LegacySnapshotInventory[],
  physicalSlugs: string[] | null,
  indexedSlugs: string[],
  indexedMemberships: Record<string, string[]>,
  indexAvailable: boolean,
  repairs: PendingRepair[],
): ImportedMembershipReconciliation {
  const pinned = PINNED_FRAMEWORKS.map((source) => inventories.find((inventory) =>
    inventory.framework_id === source.framework_id &&
    inventory.commit_sha === source.commit_sha &&
    inventory.verification === "manifest-and-archive",
  ));
  const inventoriesVerified = pinned.every((inventory) => inventory !== undefined);
  const sourceOwners = new Map<string, string[]>();
  for (const inventory of pinned) {
    if (!inventory) continue;
    for (const slug of inventory.skill_slugs) {
      const owners = sourceOwners.get(slug) ?? [];
      owners.push(inventory.framework_id);
      sourceOwners.set(slug, owners);
    }
  }
  const sourceSlugs = inventoriesVerified ? [...sourceOwners.keys()].sort() : [];
  const duplicateSourceMemberships = (inventoriesVerified ? [...sourceOwners.entries()] : [])
    .filter(([, owners]) => owners.length > 1)
    .map(([skill_slug, owners]) => ({ skill_slug, framework_ids: [...owners].sort() }))
    .sort((left, right) => compareText(left.skill_slug, right.skill_slug));
  const physicalSet = new Set(physicalSlugs ?? []);
  const indexedSet = new Set(indexedSlugs);
  const sourceSet = new Set(sourceSlugs);
  const physicalWithoutSource = inventoriesVerified && physicalSlugs ? physicalSlugs.filter((slug) => !sourceSet.has(slug)).sort() : [];
  const sourceWithoutPhysical = inventoriesVerified && physicalSlugs ? sourceSlugs.filter((slug) => !physicalSet.has(slug)).sort() : [];
  const physicalWithoutIndex = physicalSlugs ? physicalSlugs.filter((slug) => !indexedSet.has(slug)).sort() : [];
  const indexWithoutPhysical = physicalSlugs ? indexedSlugs.filter((slug) => !physicalSet.has(slug)).sort() : [];
  const expectedOwnersBySlug = new Map(sourceOwners);
  const indexSourceMembershipMismatches = inventoriesVerified && indexAvailable ? indexedSlugs.flatMap((slug) => {
    const expected = expectedOwnersBySlug.get(slug);
    const reported = indexedMemberships[slug];
    if (!expected || !reported || expected.length !== reported.length || expected.some((owner, index) => owner !== reported[index])) {
      return [{
        skill_slug: slug,
        expected_framework_ids: expected ? [...expected].sort() : [],
        reported_framework_ids: reported ? [...reported].sort() : [],
      }];
    }
    return [];
  }).sort((left, right) => compareText(left.skill_slug, right.skill_slug)) : [];

  if (inventoriesVerified && physicalSlugs) {
    for (const slug of physicalWithoutSource) {
      repairs.push({ code: "physical-skill-without-source-inventory", path: slug, message: `Physical skill '${slug}' has no matching membership in either pinned source archive` });
    }
    for (const slug of sourceWithoutPhysical) {
      repairs.push({ code: "source-skill-without-physical-output", path: slug, message: `Pinned source skill '${slug}' has no matching direct physical output` });
    }
    for (const duplicate of duplicateSourceMemberships) {
      repairs.push({ code: "ambiguous-source-membership", path: duplicate.skill_slug, message: `Skill '${duplicate.skill_slug}' is present in multiple pinned source inventories; membership requires explicit resolution`, value: duplicate.framework_ids });
    }
  }
  if (inventoriesVerified && indexAvailable) {
    for (const mismatch of indexSourceMembershipMismatches) {
      repairs.push({ code: "index-source-membership-mismatch", path: mismatch.skill_slug, message: `Index attribution for '${mismatch.skill_slug}' does not match both sealed source inventories; no lineage was inferred`, value: mismatch });
    }
  }

  const requiredInputsAvailable = inventoriesVerified && physicalSlugs !== null && indexAvailable;
  const inconsistent = physicalWithoutSource.length > 0 || sourceWithoutPhysical.length > 0 ||
    duplicateSourceMemberships.length > 0 || indexWithoutPhysical.length > 0 ||
    indexSourceMembershipMismatches.length > 0;
  return {
    status: !requiredInputsAvailable ? "pending" : inconsistent ? "inconsistent" : "reconciled",
    source_skill_count: inventoriesVerified ? pinned.reduce((total, inventory) => total + (inventory?.skill_slugs.length ?? 0), 0) : null,
    physical_skill_count: physicalSlugs?.length ?? null,
    indexed_skill_count: indexAvailable ? indexedSlugs.length : null,
    source_skill_slugs: sourceSlugs,
    physical_without_source: physicalWithoutSource,
    source_without_physical: sourceWithoutPhysical,
    duplicate_source_memberships: duplicateSourceMemberships,
    physical_without_index: physicalWithoutIndex,
    index_without_physical: indexWithoutPhysical,
    index_source_membership_mismatches: indexSourceMembershipMismatches,
    source_inventories_verified: inventoriesVerified,
  };
}

async function directDirectories(path: string): Promise<string[] | null> {
  try {
    const entries = await readdir(path, { withFileTypes: true });
    return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  } catch (error) {
    if (errCode(error) === "ENOENT") return null;
    throw error;
  }
}

async function readHistoricalEvidence(repositoryRoot: string): Promise<HistoricalEvidence> {
  const sources: HistoricalEvidence["sources"] = [];
  const parsedByPath = new Map<string, JsonObject>();
  const missing: string[] = [];
  for (const path of HISTORICAL_EVIDENCE_PATHS) {
    const absolute = join(repositoryRoot, path);
    try {
      const bytes = await readFile(absolute);
      const parsed = asObject(JSON.parse(bytes.toString("utf8")) as unknown);
      if (!parsed) throw new Error("Expected a JSON object");
      parsedByPath.set(path, parsed);
      sources.push({ path, sha256: computeRawDigest(bytes), output_path: `shadow/evidence/tracked/${path}` });
    } catch (error) {
      if (errCode(error) === "ENOENT") missing.push(path);
      else return incompleteHistoricalEvidence(sources, `Could not parse tracked evidence '${path}': ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (missing.length > 0) return incompleteHistoricalEvidence(sources, `Tracked historical evidence is missing: ${missing.join(", ")}`);

  const corpusPath = HISTORICAL_EVIDENCE_PATHS[0];
  const probesPath = HISTORICAL_EVIDENCE_PATHS[1];
  const inventoryPath = HISTORICAL_EVIDENCE_PATHS[2];
  const corpus = parsedByPath.get(corpusPath)!;
  const probes = parsedByPath.get(probesPath)!;
  const inventory = parsedByPath.get(inventoryPath)!;
  const corpusSources = Array.isArray(corpus.sources) ? corpus.sources.map(asObject).filter((source): source is JsonObject => Boolean(source)) : [];
  const inventoryFrameworks = Array.isArray(inventory.frameworks) ? inventory.frameworks.map(asObject).filter((source): source is JsonObject => Boolean(source)) : [];
  const p12 = Array.isArray(probes.observations)
    ? probes.observations.map(asObject).find((observation) => observation?.id === "P12")
    : undefined;
  const p12Stats = asObject(p12?.stats);
  const mismatches = Array.isArray(inventory.central_physical_provenance_mismatches)
    ? inventory.central_physical_provenance_mismatches.map(asObject).filter((record): record is JsonObject => Boolean(record))
    : [];

  const sourceInventories: HistoricalEvidence["source_inventories"] = [];
  let valid = corpusSources.length === PINNED_FRAMEWORKS.length && inventoryFrameworks.length === PINNED_FRAMEWORKS.length;
  for (const pinned of PINNED_FRAMEWORKS) {
    const corpusSource = corpusSources.find((source) => source.framework_id === pinned.framework_id && source.commit === pinned.commit_sha);
    const diagnosisSource = inventoryFrameworks.find((source) => source.framework === pinned.slug && source.revision === pinned.commit_sha);
    if (!corpusSource || !diagnosisSource) {
      valid = false;
      continue;
    }
    const corpusFiles = Array.isArray(corpusSource.files) ? corpusSource.files.map(asObject).filter((file): file is JsonObject => Boolean(file)) : [];
    const skillFiles = corpusFiles.filter((file) => file.skill === true);
    const snapshotFileResults = corpusFiles.map((file) => SnapshotFileRecordSchema.safeParse({
      path: file.path,
      byte_size: file.bytes,
      sha256: file.sha256,
      git_mode: file.git_mode,
    }));
    const snapshotFilesValid = snapshotFileResults.every((result) => result.success);
    const snapshotFiles = snapshotFilesValid
      ? snapshotFileResults.map((result) => result.success ? result.data : undefined).filter((file): file is NonNullable<typeof file> => Boolean(file))
      : [];
    const filePathsSorted = snapshotFiles.every((file, index) => index === 0 || snapshotFiles[index - 1]!.path < file.path);
    const calculatedSnapshotRoot = snapshotFilesValid && filePathsSorted ? computeSnapshotMerkleRoot(snapshotFiles) : undefined;
    const skillSlugs = skillFiles.map((file) => skillSlugFromPath(String(file.path ?? ""))).filter((slug): slug is string => Boolean(slug)).sort();
    const allSkillFilePaths = corpusFiles.filter((file) => skillSlugFromPath(String(file.path ?? "")) !== undefined);
    const diagnosisSnapshot = asObject(diagnosisSource.snapshot);
    const skillCount = typeof corpusSource.skill_files === "number" ? corpusSource.skill_files : null;
    const includedFiles = typeof corpusSource.included_files === "number" ? corpusSource.included_files : null;
    const sealed = corpusSource.sealed === true && diagnosisSnapshot?.sealed === true;
    const manifestSha = asString(corpusSource.manifest_sha256);
    const snapshotRoot = asString(corpusSource.snapshot_overall_sha256);
    const diagnosisManifestSha = asString(diagnosisSnapshot?.sha256);
    if (
      !sealed || skillCount === null || includedFiles === null || !manifestSha || !snapshotRoot ||
      skillFiles.length !== skillCount || diagnosisSnapshot?.skill_file_count !== skillCount ||
      diagnosisSnapshot?.file_count !== includedFiles || diagnosisManifestSha !== manifestSha ||
      !snapshotFilesValid || !filePathsSorted || calculatedSnapshotRoot !== snapshotRoot ||
      allSkillFilePaths.length !== skillFiles.length || skillSlugs.length !== skillFiles.length || new Set(skillSlugs).size !== skillSlugs.length ||
      (Array.isArray(corpusSource.mismatches) && corpusSource.mismatches.length > 0) ||
      (Array.isArray(corpusSource.unmanifested_entries) && corpusSource.unmanifested_entries.length > 0)
    ) {
      valid = false;
      continue;
    }
    sourceInventories.push({
      framework_id: pinned.framework_id,
      commit_sha: pinned.commit_sha,
      sealed,
      included_files: includedFiles,
      skill_count: skillCount,
      skill_slugs: skillSlugs,
      manifest_sha256: manifestSha,
      snapshot_root_sha256: snapshotRoot,
      source_refs: [corpusPath, inventoryPath],
    });
  }
  const sourceInventorySkillCount = valid && sourceInventories.length === 2
    ? sourceInventories.reduce((count, source) => count + source.skill_count, 0)
    : null;
  const physicalCount = typeof p12?.physical_skill_count === "number" ? p12.physical_skill_count : null;
  const indexedCount = typeof p12Stats?.total_skills === "number" ? p12Stats.total_skills : null;
  const unindexedSlugs = Array.isArray(p12?.unindexed_skill_slugs)
    ? p12.unindexed_skill_slugs.filter((slug): slug is string => typeof slug === "string").sort()
    : [];
  const sourceSkillSlugs = new Set(sourceInventories.flatMap((source) => source.skill_slugs));
  valid = valid && sourceInventorySkillCount === 53 && physicalCount === 53 && indexedCount === 38 &&
    sourceSkillSlugs.size === 53 && unindexedSlugs.length === physicalCount - indexedCount &&
    new Set(unindexedSlugs).size === unindexedSlugs.length && unindexedSlugs.every((slug) => sourceSkillSlugs.has(slug)) &&
    mismatches.length === 39;
  const findings = valid
    ? mismatches.map((record) => ({
      ...record,
      evidence_ref: inventoryPath,
      evidence_sha256: sources.find((source) => source.path === inventoryPath)?.sha256 ?? null,
      disposition: "legacy-finding-only" as const,
    }))
    : [];
  return {
    status: valid ? "verified" : "incomplete",
    sources,
    source_inventories: sourceInventories,
    source_inventory_skill_count: sourceInventorySkillCount,
    reported_physical_skill_count: physicalCount,
    reported_indexed_skill_count: indexedCount,
    unindexed_skill_slugs: unindexedSlugs,
    provenance_mismatch_findings: findings,
    lineage_created: false,
    notes: valid
      ? ["Counts are historical receipt findings, verified by the checksummed tracked evidence below; they are not a live scan of the imported legacy root.", "The 39 historical links are preserved as findings only; no replacement lineage was generated.", "These tracked receipts do not establish whether the imported legacy root contains the matching archive bytes; consult actual_input.live_reconciliation for this migration run."]
      : ["Historical counts are incomplete or inconsistent; no count or lineage was inferred from the available receipts."],
  };
}

function incompleteHistoricalEvidence(sources: HistoricalEvidence["sources"], note: string): HistoricalEvidence {
  return {
    status: "incomplete",
    sources,
    source_inventories: [],
    source_inventory_skill_count: null,
    reported_physical_skill_count: null,
    reported_indexed_skill_count: null,
    unindexed_skill_slugs: [],
    provenance_mismatch_findings: [],
    lineage_created: false,
    notes: [note, "No count or lineage was inferred."],
  };
}

async function inspectImportedSnapshots(root: string, entries: InventoryEntry[], repairs: PendingRepair[]): Promise<LegacySnapshotInventory[]> {
  const result: LegacySnapshotInventory[] = [];
  for (const entry of entries.filter((candidate) => candidate.kind === "file" && basename(candidate.path) === "snapshot-manifest.json")) {
    const manifestPath = join(root, ...entry.path.split("/"));
    let input: unknown;
    try {
      input = await readJson(manifestPath);
      const manifestRecord = asObject(input);
      if (!manifestRecord) throw new Error("Manifest is not a JSON object");
      const manifest = verifySnapshotManifest(input, {
        frameworkId: String(manifestRecord.framework_id ?? ""),
        commitSha: String(manifestRecord.commit_sha ?? ""),
      });
      const directory = dirname(manifestPath);
      const archivePath = join(directory, "source.tar");
      const archiveEntry = entries.find((candidate) => candidate.path === safeRelativePath(relative(root, archivePath)) && candidate.kind === "file");
      const archiveBytes = archiveEntry ? await readFile(archivePath) : undefined;
      const skills = manifest.files.flatMap((file) => {
        const slug = skillSlugFromPath(file.path);
        return slug ? [slug] : [];
      }).sort(compareText);
      let verification: LegacySnapshotInventory["verification"] = "manifest-only";
      if (archiveEntry) {
        await readVerifiedSnapshotFiles({
          manifestPath,
          sourceTarPath: archivePath,
          expectedFrameworkId: manifest.framework_id,
          expectedCommitSha: manifest.commit_sha,
        });
        verification = "manifest-and-archive";
      }
      result.push({
        framework_id: manifest.framework_id,
        commit_sha: manifest.commit_sha,
        archive_path: safeRelativePath(relative(root, archivePath)),
        manifest_path: entry.path,
        manifest_sha256: computeRawDigest(await readFile(manifestPath)),
        ...(archiveBytes ? { archive_sha256: computeRawDigest(archiveBytes) } : {}),
        skill_slugs: skills,
        verification,
      });
    } catch (error) {
      repairs.push({
        code: "invalid-source-inventory",
        path: entry.path,
        message: `Snapshot inventory could not be verified: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
  }
  return result.sort((left, right) => compareText(left.framework_id, right.framework_id));
}

function inspectSemanticArtifacts(parsedArtifacts: Array<{ path: string; digest: string; value: unknown }>): Array<JsonObject> {
  return parsedArtifacts
    .filter(({ path }) => LEGACY_SEMANTIC_PATH.test(path))
    .map(({ path, digest, value }) => {
      const record = asObject(value);
      const legacyLabels: JsonObject = {};
      for (const key of ["approved", "approval", "approval_state", "decision", "rank", "evidentiary_rung", "priority_rank"]) {
        if (record && key in record) legacyLabels[key] = record[key];
      }
      const completeBindings = Boolean(
        record && typeof record.request_id === "string" && typeof record.rubric_version === "string" &&
        Array.isArray(record.source_revision_vector) && record.source_revision_vector.length > 0 &&
        Array.isArray(record.evidence_refs) && record.evidence_refs.length > 0 &&
        typeof record.input_root === "string" && /^[a-f0-9]{64}$/.test(record.input_root),
      );
      return {
        path,
        sha256: digest,
        import_disposition: "proposal-only",
        immutable_bindings_present: completeBindings,
        binding_validation: completeBindings ? "requires-resolution-and-contract-validation" : "incomplete",
        legacy_labels: legacyLabels,
        approval_granted: false,
      };
    });
}

function makeExternalRequest(kind: "workflow-migration" | "workflow-revalidation", scope: string[], inputRoot: string, sourceVector: Array<{ framework_id: string; revision: string }>): JsonObject {
  const expectedSchema = kind === "workflow-migration" ? "WorkflowMigrationProposal" : "FreshWorkflowAndFidelityEvidence";
  const hardConstraints = kind === "workflow-migration"
    ? [
      "Do not infer an entry phase from array order or insert a default entry",
      "Preserve only topology supported by explicit external judgment",
      "Bind every phase to rebuilt bundle references and source obligations",
      "Old provenance digests and rank labels are proposals, not accepted evidence",
    ]
    : [
      "Require rebuilt S04/S05 bundle references before workflow validation",
      "Require fresh whole-workflow trials against the exact compiled candidate",
      "Require fresh source-fidelity evidence for each applicable sealed source inventory",
      "Do not authorize cutover or activation from this request alone",
    ];
  const identity = { kind, schema: "1.0.0", scope, input_root: inputRoot, source_revision_vector: sourceVector, hard_constraints: hardConstraints };
  return {
    request_id: computeCanonicalDigest(identity, "ariadne.legacy.migration-request", "1.0.0"),
    kind,
    schema: "legacy-migration-request/v1",
    expected_schema: expectedSchema,
    status: "prepared-pending-host-submission",
    scope,
    input_root: inputRoot,
    source_revision_vector: sourceVector,
    hard_constraints: hardConstraints,
    pending_keys: scope,
    accepted_result_ref: null,
  };
}

function findPhysicalSkillRoot(entries: InventoryEntry[]): string | undefined {
  for (const candidate of [".harness-lab/substrate/skills", "substrate/skills", ".agents/skills"]) {
    if (entries.some((entry) => entry.path === candidate && entry.kind === "directory")) return candidate;
  }
  return undefined;
}

function findIndexPath(entries: InventoryEntry[]): string | undefined {
  for (const candidate of [
    ".harness-lab/substrate/index.json",
    "substrate/index.json",
    ".harness-lab/substrate/substrate-index.json",
  ]) {
    if (entries.some((entry) => entry.path === candidate && entry.kind === "file")) return candidate;
  }
  return undefined;
}

function relativePathIsHistoricalSemanticArtifact(path: string): boolean {
  return path.endsWith(".json") && LEGACY_SEMANTIC_PATH.test(path);
}

async function copyTrackedEvidence(repositoryRoot: string, staging: string, evidence: HistoricalEvidence): Promise<void> {
  for (const source of evidence.sources) {
    const absoluteSource = join(repositoryRoot, source.path);
    const target = join(staging, ...source.output_path.split("/"));
    await mkdir(dirname(target), { recursive: true });
    const stat = await lstat(absoluteSource);
    await copyFile(absoluteSource, target);
    await chmod(target, modeOf(stat.mode));
    const bytes = await readFile(target);
    if (computeRawDigest(bytes) !== source.sha256) {
      throw new LegacyMigrationError("HISTORICAL_EVIDENCE_COPY_MISMATCH", `Historical evidence '${source.path}' changed during copy`);
    }
  }
}

export async function migrateLegacyState(options: LegacyMigrationOptions): Promise<LegacyMigrationResult> {
  const cwd = resolve(options.cwd ?? process.cwd());
  const legacyPath = isAbsolute(options.legacyRoot) ? resolve(options.legacyRoot) : resolve(cwd, options.legacyRoot);
  const outPath = isAbsolute(options.outDir) ? resolve(options.outDir) : resolve(cwd, options.outDir);
  let legacyRoot: string;
  try {
    const rootStat = await lstat(legacyPath);
    if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
      throw new LegacyMigrationError("INVALID_LEGACY_ROOT", "--legacy-root must be a real directory, not a symlink or file");
    }
    legacyRoot = await realpath(legacyPath);
  } catch (error) {
    if (error instanceof LegacyMigrationError) throw error;
    throw new LegacyMigrationError("INVALID_LEGACY_ROOT", `Cannot read legacy root '${legacyPath}': ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
  if (isWithin(legacyRoot, outPath) || isWithin(outPath, legacyRoot)) {
    throw new LegacyMigrationError("OVERLAPPING_MIGRATION_PATHS", "--out must be isolated from --legacy-root in both directions");
  }
  try {
    await lstat(outPath);
    throw new LegacyMigrationError("OUTPUT_ALREADY_EXISTS", `Migration output already exists: '${outPath}'`);
  } catch (error) {
    if (error instanceof LegacyMigrationError) throw error;
    if (errCode(error) !== "ENOENT") throw error;
  }

  await mkdir(dirname(outPath), { recursive: true });
  const outputParent = await realpath(dirname(outPath));
  const resolvedOutPath = join(outputParent, basename(outPath));
  if (isWithin(legacyRoot, resolvedOutPath) || isWithin(resolvedOutPath, legacyRoot)) {
    throw new LegacyMigrationError("OVERLAPPING_MIGRATION_PATHS", "--out resolves inside or contains --legacy-root");
  }

  const inputInventory = await scanTree(legacyRoot);
  const rootDigest = computeCanonicalDigest(inputInventory, "ariadne.legacy.input-root", "1.0.0");
  const migrationId = `migration-${rootDigest.slice(0, 20)}`;
  let backupStaging: string | undefined;
  let candidateStaging: string | undefined;
  let outputCreated = false;
  let backupDurable = false;
  const repairs: PendingRepair[] = [];

  try {
    backupStaging = await mkdtemp(join(dirname(resolvedOutPath), `.${basename(resolvedOutPath)}.backup-`));
    const pendingBackupRoot = join(backupStaging, "legacy");
    await copyTreePreserving(legacyRoot, pendingBackupRoot);
    const backupInventory = await scanTree(pendingBackupRoot);
    if (!sameInventory(inputInventory, backupInventory)) {
      throw new LegacyMigrationError("LEGACY_BACKUP_MISMATCH", "Preserved backup does not match the source tree bytes, modes, or symlink targets");
    }

    try {
      await mkdir(resolvedOutPath);
      outputCreated = true;
    } catch (error) {
      if (errCode(error) === "EEXIST") {
        throw new LegacyMigrationError("OUTPUT_ALREADY_EXISTS", `Migration output already exists: '${resolvedOutPath}'`);
      }
      throw error;
    }
    const backupRoot = join(resolvedOutPath, "backup", "legacy");
    await mkdir(dirname(backupRoot), { recursive: true });
    await rename(pendingBackupRoot, backupRoot);
    backupDurable = true;
    const backupInventoryDigest = computeCanonicalDigest(inputInventory, "ariadne.legacy.backup-inventory", "1.0.0");
    await rm(backupStaging, { recursive: true, force: true }).catch(() => undefined);
    backupStaging = undefined;
    await options.onProgress?.({
      stage: "backup-preserved",
      backup_path: "backup/legacy",
      inventory_sha256: backupInventoryDigest,
      entry_count: inputInventory.length,
    });
    inspectSymlinkTargets(legacyRoot, inputInventory, repairs);

    candidateStaging = await mkdtemp(join(resolvedOutPath, ".candidate-"));

    const historicalEvidence = await readHistoricalEvidence(resolve(dirname(fileURLToPath(import.meta.url)), "../../.."));
    await copyTrackedEvidence(resolve(dirname(fileURLToPath(import.meta.url)), "../../.."), candidateStaging, historicalEvidence);

    const physicalRoot = findPhysicalSkillRoot(inputInventory);
    const physicalSlugs = physicalRoot ? await directDirectories(join(backupRoot, ...physicalRoot.split("/"))) : null;
    const indexPath = findIndexPath(inputInventory);
    let parsedIndex: unknown;
    if (indexPath) {
      try {
        parsedIndex = await readJson(join(backupRoot, ...indexPath.split("/")));
        inspectLegacyPayload(indexPath, parsedIndex, repairs);
      } catch (error) {
        repairs.push({ code: "malformed-index-json", path: indexPath, message: `Index cannot be parsed: ${error instanceof Error ? error.message : String(error)}` });
      }
    } else {
      repairs.push({ code: "missing-legacy-index", path: ".harness-lab/substrate/index.json", message: "No recognized legacy index path was found" });
    }
    const { indexedSkillCount, indexedSlugs, indexedMemberships } = inspectIndex(indexPath, parsedIndex, physicalSlugs, repairs);
    const physicalSkillCount = physicalSlugs?.length ?? null;

    if (!physicalRoot) repairs.push({ code: "missing-physical-outputs", path: ".harness-lab/substrate/skills", message: "No recognized physical skill output root was found" });
    const sourceInventories = await inspectImportedSnapshots(backupRoot, inputInventory, repairs);
    const membershipReconciliation = reconcileImportedMemberships(
      sourceInventories,
      physicalSlugs,
      indexedSlugs,
      indexedMemberships,
      indexedSkillCount !== null,
      repairs,
    );
    const allPinnedArchivesVerified = membershipReconciliation.source_inventories_verified;
    const liveReconciliation = membershipReconciliation.status;
    if (!allPinnedArchivesVerified) {
      repairs.push({
        code: "source-inventory-reconciliation-pending",
        path: ".harness-lab/snapshots",
        message: "Both pinned sealed snapshot manifests and their source archives must be present and verified before live membership reconciliation or cutover readiness",
      });
    }

    const parsedArtifacts: Array<{ path: string; digest: string; value: unknown }> = [];
    for (const entry of inputInventory) {
      if (entry.kind !== "file" || !relativePathIsHistoricalSemanticArtifact(entry.path)) continue;
      try {
        const bytes = await readFile(join(backupRoot, ...entry.path.split("/")));
        const value = JSON.parse(bytes.toString("utf8")) as unknown;
        parsedArtifacts.push({ path: entry.path, digest: computeRawDigest(bytes), value });
        inspectLegacyPayload(entry.path, value, repairs);
      } catch (error) {
        if (errCode(error) !== "ENOENT") {
          repairs.push({ code: "malformed-semantic-artifact", path: entry.path, message: `Legacy semantic artifact cannot be parsed: ${error instanceof Error ? error.message : String(error)}` });
        }
      }
    }
    const threadProposals: JsonObject[] = [];
    for (const entry of locateThreadFiles(inputInventory)) {
      const bytes = await readFile(join(backupRoot, ...entry.path.split("/")));
      const result = makeThreadProposal(entry.path, bytes);
      threadProposals.push(...(result.proposal ? [result.proposal] : []));
      repairs.push(...result.repairs);
      if (result.proposal) inspectLegacyPayload(entry.path, JSON.parse(bytes.toString("utf8")) as unknown, repairs);
    }
    if (threadProposals.length === 0) {
      repairs.push({ code: "missing-legacy-thread", path: ".harness-lab/substrate/thread/master-thread.json", message: "No supported Thread manifest was found; an explicit migration request is still required" });
    }

    const uniqueRepairs = [...new Map(repairs.map((repair) => [
      `${repair.code}\0${repair.path}\0${repair.message}\0${JSON.stringify(repair.value ?? null)}`,
      repair,
    ])).values()].sort((left, right) => compareText(left.code, right.code) || compareText(left.path, right.path) || compareText(left.message, right.message));
    const semanticArtifacts = inspectSemanticArtifacts(parsedArtifacts);
    const sourceVector = historicalEvidence.source_inventories.map((source) => ({ framework_id: source.framework_id, revision: source.commit_sha }));
    const requestScopes = threadProposals.map((proposal) => String(proposal.source_sha256));
    if (requestScopes.length === 0) requestScopes.push(rootDigest);
    const externalRequests = [
      makeExternalRequest("workflow-migration", requestScopes, rootDigest, sourceVector),
      makeExternalRequest("workflow-revalidation", requestScopes, rootDigest, sourceVector),
    ];
    const report: JsonObject = {
      schema: "legacy-migration-report/v1",
      migration_id: migrationId,
      input_root_sha256: rootDigest,
      backup: {
        relative_path: "backup/legacy",
        entries: inputInventory,
        inventory_sha256: computeCanonicalDigest(inputInventory, "ariadne.legacy.backup-inventory", "1.0.0"),
        verified_identical: true,
      },
      historical_evidence: historicalEvidence,
      imported_snapshot_inventories: sourceInventories,
      actual_input: {
        physical_skill_root: physicalRoot ?? null,
        physical_skill_slugs: physicalSlugs,
        physical_skill_count: physicalSkillCount,
        index_path: indexPath ?? null,
        indexed_skill_slugs: indexedSlugs,
        indexed_skill_count: indexedSkillCount,
        live_source_archives_verified: allPinnedArchivesVerified,
        live_reconciliation: liveReconciliation,
        source_membership_reconciliation: membershipReconciliation,
      },
      legacy_semantic_artifacts: semanticArtifacts,
      thread_proposals: threadProposals,
      pending_repairs: uniqueRepairs,
      external_requests: externalRequests,
      authority: {
        old_semantic_judgments: "proposal-only-unless-new-immutable-bindings-are-validated",
        old_approval_and_rank_labels: "untrusted-claims-only",
        inferred_source_lineage: false,
        inferred_thread_entry: false,
        default_thread_inserted: false,
        auto_activation: false,
      },
      readiness: {
        inventoried: true,
        shadow_built: true,
        shadow_validated: false,
        cutover_ready: false,
        blocking_requirements: [
          "verified imported pinned source archives and exact membership reconciliation",
          "resolved legacy basis, profile, and source-membership repairs",
          ...(uniqueRepairs.some((repair) => repair.code.startsWith("legacy-symlink-"))
            ? ["resolved self-referential, cyclic, and out-of-root legacy symlink repairs"]
            : []),
          "accepted external workflow migration proposal",
          "rebuilt S04/S05 bundle references",
          "fresh whole-workflow trial and applicable source-fidelity evidence",
        ],
      },
      progress_note: "shadow-built means the byte-preserving backup and migration proposal scaffold exist; no new accepted generation has been compiled or validated",
    };

    const candidate: JsonObject = {
      schema: "legacy-shadow-candidate/v1",
      candidate_id: migrationId,
      source_input_root_sha256: rootDigest,
      status: "pending-revalidation",
      approval_state: "unapproved",
      activation_state: "unchanged",
      cutover_ready: false,
      backup_path: "backup/legacy",
      migration_report_path: "shadow/migration-report.json",
      workflow_proposal_paths: threadProposals.map((proposal) => `shadow/proposals/thread-${String(proposal.source_sha256).slice(0, 16)}.json`),
      external_request_paths: externalRequests.map((request) => `shadow/requests/${request.request_id}.json`),
      rebuilt_bundle_refs: [],
      fresh_workflow_evidence_refs: [],
      source_fidelity_evidence_refs: [],
      active_pointer_written: false,
    };

    await mkdir(join(candidateStaging, "shadow", "proposals"), { recursive: true });
    await mkdir(join(candidateStaging, "shadow", "requests"), { recursive: true });
    for (const proposal of threadProposals) {
      await writeFile(
        join(candidateStaging, "shadow", "proposals", `thread-${String(proposal.source_sha256).slice(0, 16)}.json`),
        `${JSON.stringify(proposal, null, 2)}\n`,
        "utf8",
      );
    }
    for (const request of externalRequests) {
      await writeFile(join(candidateStaging, "shadow", "requests", `${request.request_id}.json`), `${JSON.stringify(request, null, 2)}\n`, "utf8");
    }
    await writeFile(join(candidateStaging, "shadow", "migration-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
    await writeFile(join(candidateStaging, "shadow", "candidate.json"), `${JSON.stringify(candidate, null, 2)}\n`, "utf8");
    const outputInventory = await scanTree(join(candidateStaging, "shadow"));
    await writeFile(join(candidateStaging, "migration-manifest.json"), `${JSON.stringify({
      schema: "legacy-migration-manifest/v1",
      migration_id: migrationId,
      source_input_root_sha256: rootDigest,
      backup_inventory_sha256: backupInventoryDigest,
      approval_state: "unapproved",
      activation_state: "unchanged",
      cutover_ready: false,
      output_inventory_sha256: computeCanonicalDigest(outputInventory, "ariadne.legacy.migration-output", "1.0.0"),
    }, null, 2)}\n`, "utf8");

    await rename(join(candidateStaging, "shadow"), join(resolvedOutPath, "shadow"));
    await rename(join(candidateStaging, "migration-manifest.json"), join(resolvedOutPath, "migration-manifest.json"));
    await rm(candidateStaging, { recursive: true, force: true }).catch(() => undefined);
    candidateStaging = undefined;
    return {
      migration_id: migrationId,
      progress: {
        current: "shadow-built",
        inventoried: true,
        shadow_built: true,
        shadow_validated: false,
        cutover_ready: false,
        active: false,
        legacy_retired: false,
        meaning: "The isolated backup and migration proposal scaffold exist; no new accepted generation has been compiled or validated.",
      },
      approval_state: "unapproved",
      activation_state: "unchanged",
      cutover_ready: false,
      actual_input: {
        file_count: inputInventory.filter((entry) => entry.kind !== "directory").length,
        physical_skill_count: physicalSkillCount,
        indexed_skill_count: indexedSkillCount,
        legacy_semantics: "proposal-only",
        live_source_archives_verified: allPinnedArchivesVerified,
      },
      historical_reconciliation: {
        source_inventory_skill_count: historicalEvidence.source_inventory_skill_count,
        historical_reported_physical_skill_count: historicalEvidence.reported_physical_skill_count,
        historical_reported_indexed_skill_count: historicalEvidence.reported_indexed_skill_count,
        historical_provenance_link_mismatch_count: historicalEvidence.provenance_mismatch_findings.length || null,
        lineage_inferred: false,
        live_reconciliation: liveReconciliation,
      },
      pending_repair_count: uniqueRepairs.length,
      external_request_count: externalRequests.length,
      report_path: "shadow/migration-report.json",
      candidate_path: "shadow/candidate.json",
    };
  } catch (error) {
    if (candidateStaging) await rm(candidateStaging, { recursive: true, force: true }).catch(() => undefined);
    if (backupStaging) await rm(backupStaging, { recursive: true, force: true }).catch(() => undefined);
    if (outputCreated && !backupDurable) await rm(resolvedOutPath, { recursive: true, force: true }).catch(() => undefined);
    if (error instanceof LegacyMigrationError) throw error;
    throw new LegacyMigrationError(
      "MIGRATION_FAILED",
      `Legacy import failed before its shadow output was committed: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}
