import { join } from "node:path";

export const DEFAULT_METIS_STORAGE_DIR = ".ariadne/metis" as const;

/** Characters Windows rejects in a path component, plus control characters. */
const STORAGE_KEY_UNSAFE = /[<>:"/\\|?*\u0000-\u001F\u007F]/g;

export function storageKey(value: string): string {
  return value.replace(STORAGE_KEY_UNSAFE, "_");
}

export function resolveSnapshotDirectory(storageRoot: string, frameworkId: string, commitSha: string): string {
  return join(storageRoot, "snapshots", storageKey(frameworkId), commitSha);
}

export function resolveSnapshotManifestPath(storageRoot: string, frameworkId: string, commitSha: string): string {
  return join(resolveSnapshotDirectory(storageRoot, frameworkId, commitSha), "snapshot-manifest.json");
}

export function resolveSnapshotSourceTarPath(storageRoot: string, frameworkId: string, commitSha: string): string {
  return join(resolveSnapshotDirectory(storageRoot, frameworkId, commitSha), "source.tar");
}

export function resolveBareMirrorPath(storageRoot: string, frameworkId: string): string {
  return join(storageRoot, "snapshots", storageKey(frameworkId), "git-bare");
}

export function resolveEvidenceDirectory(storageRoot: string, frameworkId: string, commitSha: string): string {
  return join(storageRoot, "evidence", storageKey(frameworkId), commitSha);
}

export function resolveEvidenceManifestPath(storageRoot: string, frameworkId: string, commitSha: string): string {
  return join(resolveEvidenceDirectory(storageRoot, frameworkId, commitSha), "evidence-manifest.json");
}

export function resolveEvidenceBundlePath(storageRoot: string, frameworkId: string, commitSha: string): string {
  return join(resolveEvidenceDirectory(storageRoot, frameworkId, commitSha), "evidence.json");
}

export function resolveJudgmentsPath(storageRoot: string, frameworkId: string, commitSha: string): string {
  return join(resolveEvidenceDirectory(storageRoot, frameworkId, commitSha), "judgments.json");
}

export function resolveBasisReviewPath(storageRoot: string, frameworkId: string, commitSha: string): string {
  return join(resolveEvidenceDirectory(storageRoot, frameworkId, commitSha), "basis-review.json");
}

export function resolveBasisAuditPath(storageRoot: string, frameworkId: string, commitSha: string): string {
  return join(resolveEvidenceDirectory(storageRoot, frameworkId, commitSha), "basis-audit.json");
}

export function resolveCoreDirectory(
  storageRoot: string,
  baseFrameworkId: string,
  baseCommitSha: string,
  targetFrameworkId: string,
  targetCommitSha: string,
): string {
  const pairKey = `${storageKey(baseFrameworkId.replace(/^fmk:/, ""))}_${baseCommitSha.slice(0, 8)}--${storageKey(targetFrameworkId.replace(/^fmk:/, ""))}_${targetCommitSha.slice(0, 8)}`;
  return join(storageRoot, "core-classification", pairKey);
}

export function resolveCoreEvidencePath(
  storageRoot: string,
  baseFrameworkId: string,
  baseCommitSha: string,
  targetFrameworkId: string,
  targetCommitSha: string,
): string {
  return join(resolveCoreDirectory(storageRoot, baseFrameworkId, baseCommitSha, targetFrameworkId, targetCommitSha), "comparison-evidence.json");
}

export function resolveCoreJudgmentsPath(
  storageRoot: string,
  baseFrameworkId: string,
  baseCommitSha: string,
  targetFrameworkId: string,
  targetCommitSha: string,
): string {
  return join(resolveCoreDirectory(storageRoot, baseFrameworkId, baseCommitSha, targetFrameworkId, targetCommitSha), "core-judgments.json");
}

export function resolveRoundtripReconstructionDirectory(
  storageRoot: string,
  baseFrameworkId: string,
  baseCommitSha: string,
  targetFrameworkId: string,
  targetCommitSha: string,
): string {
  const pairKey = `${storageKey(baseFrameworkId.replace(/^fmk:/, ""))}_${baseCommitSha.slice(0, 8)}--${storageKey(targetFrameworkId.replace(/^fmk:/, ""))}_${targetCommitSha.slice(0, 8)}`;
  return join(storageRoot, "reconstructions", "roundtrip", pairKey);
}

export function resolveRoundtripJudgmentsDirectory(
  storageRoot: string,
  baseFrameworkId: string,
  baseCommitSha: string,
  targetFrameworkId: string,
  targetCommitSha: string,
): string {
  const pairKey = `${storageKey(baseFrameworkId.replace(/^fmk:/, ""))}_${baseCommitSha.slice(0, 8)}--${storageKey(targetFrameworkId.replace(/^fmk:/, ""))}_${targetCommitSha.slice(0, 8)}`;
  return join(storageRoot, "roundtrip-judgments", pairKey);
}

export function resolveRoundtripEvidencePath(
  storageRoot: string,
  baseFrameworkId: string,
  baseCommitSha: string,
  targetFrameworkId: string,
  targetCommitSha: string,
): string {
  return join(
    resolveRoundtripJudgmentsDirectory(storageRoot, baseFrameworkId, baseCommitSha, targetFrameworkId, targetCommitSha),
    "roundtrip-evidence.json",
  );
}

export function resolveRoundtripJudgmentsPath(
  storageRoot: string,
  baseFrameworkId: string,
  baseCommitSha: string,
  targetFrameworkId: string,
  targetCommitSha: string,
): string {
  return join(
    resolveRoundtripJudgmentsDirectory(storageRoot, baseFrameworkId, baseCommitSha, targetFrameworkId, targetCommitSha),
    "roundtrip-judgments.json",
  );
}

export function resolveSubstrateDirectory(storageRoot: string): string {
  return join(storageRoot, "substrate");
}

export function resolveSubstrateIndexPath(storageRoot: string): string {
  return join(resolveSubstrateDirectory(storageRoot), "index.json");
}

export function resolveSubstrateSkillsDirectory(storageRoot: string): string {
  return join(resolveSubstrateDirectory(storageRoot), "skills");
}

export function resolveSubstrateSkillDirectory(storageRoot: string, slug: string): string {
  return join(resolveSubstrateSkillsDirectory(storageRoot), slug);
}
