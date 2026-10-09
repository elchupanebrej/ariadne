export type EpistemicRelevanceTier = "CRITICAL" | "SIGNIFICANT" | "SUPPORTING" | "NOISE";

export interface CommitRecord {
  sha: string;
  shortSha: string;
  parents: string[];
  author: string;
  date: string;
  subject: string;
  body: string;
  tier: EpistemicRelevanceTier;
  type: string;
  diffstat?: {
    filesChanged: number;
    insertions: number;
    deletions: number;
  };
  changedFiles?: Array<{
    path: string;
    status: "A" | "M" | "D" | "R";
    zone: "ARCH_DOCS" | "DATA_SCHEMA" | "DOMAIN_CORE" | "TESTS" | "OTHER";
  }>;
  epistemicHints?: {
    suggestedNodeTypes: Array<"FRAME" | "DEC" | "CAN" | "CTR" | "HYP" | "CLM" | "EVD" | "TRANS">;
    suggestedEdges: string[];
    supersedesCandidate?: string;
    suggestedProvenance?: string;
  };
}

export interface CommitChainSnapshot {
  schemaVersion: "ariadne-commit-chain-v1";
  repository: {
    root: string;
    defaultBranch: string;
    currentHead: string;
  };
  summary: {
    totalScanned: number;
    retainedCommits: number;
    tierCounts: Record<EpistemicRelevanceTier, number>;
  };
  commits: CommitRecord[];
}

export interface SubsystemCommunity {
  name: string;
  memberCount: number;
  keySymbols: string[];
}

export interface GodNodeInfo {
  id: string;
  label: string;
  sourceFile: string;
  degree: number;
}

export interface EvidentiaryCandidate {
  filePath: string;
  testRunner: "vitest" | "pytest" | "cargo" | "jest" | "custom";
  evidentiaryRung: number;
  category: "FunctionalBehavior" | "ConcurrencyInvariance" | "ThroughputCapacity" | "FaultResilience";
}

export interface ExistingDoc {
  path: string;
  type: "ADR" | "CONTEXT" | "README" | "SPEC";
  title: string;
}

export interface ProjectStateSnapshot {
  schemaVersion: "ariadne-project-state-v1";
  hasGraphify: boolean;
  packageInfo?: {
    name?: string;
    version?: string;
    scripts: string[];
  };
  subsystems: SubsystemCommunity[];
  godNodes: GodNodeInfo[];
  evidenceCandidates: EvidentiaryCandidate[];
  existingDocs: ExistingDoc[];
  extractedAt: string;
}

export interface ExtractManifest {
  last_extracted_revision: string;
  branch: string;
  extracted_at: string;
  revision_chain: string[];
}

export interface ProductContextBundle {
  schemaVersion: "ariadne-product-context-v1";
  workspaceRoot: string;
  currentHead: string;
  fullRebuild?: boolean;
  manifestPath?: string;
  commitChain: CommitChainSnapshot;
  projectState: ProjectStateSnapshot;
}

export interface CollectorCliOptions {
  workspace: string;
  since: string | null;
  until: string;
  output: string;
  limit: number;
  manifest?: string | null;
  fullRebuild?: boolean;
}

export function parseArgs(args?: string[]): CollectorCliOptions;
export function runGit(args: string[], cwd: string): string;
export function getDefaultBranch(workspace: string): string;
export function checkAncestry(workspace: string, since: string, until?: string): boolean;
export function readExtractManifest(workspace: string, manifestPath?: string | null): ExtractManifest | null;
export function writeExtractManifest(workspace: string, manifestData: ExtractManifest, manifestPath?: string | null): string;
export function classifyCommit(
  commit: { subject?: string; body?: string; type?: string },
  files?: Array<string | { path: string; status?: "A" | "M" | "D" | "R" }>
): {
  tier: EpistemicRelevanceTier;
  score: number;
  type: string;
  changedFiles: Array<{
    path: string;
    status: "A" | "M" | "D" | "R";
    zone: "ARCH_DOCS" | "DATA_SCHEMA" | "DOMAIN_CORE" | "TESTS" | "OTHER";
  }>;
  epistemicHints: {
    suggestedNodeTypes: Array<"FRAME" | "DEC" | "CAN" | "CTR" | "HYP" | "CLM" | "EVD" | "TRANS">;
    suggestedEdges: string[];
    supersedesCandidate?: string;
  };
};

export function extractCommitChain(
  workspace: string,
  since?: string | null,
  until?: string,
  limit?: number
): CommitChainSnapshot;

export function extractGraphifyData(
  workspace: string
): { subsystems: SubsystemCommunity[]; godNodes: GodNodeInfo[] } | null;

export function scanDocs(workspace: string): ExistingDoc[];
export function scanEvidenceCandidates(workspace: string): EvidentiaryCandidate[];
export function scanFallbackSubsystems(workspace: string): SubsystemCommunity[];
export function extractPackageInfo(
  workspace: string
): { name?: string; version?: string; scripts: string[] } | undefined;

export function extractProjectState(workspace: string): ProjectStateSnapshot;
export function buildContextBundle(
  workspace: string,
  options?: Partial<CollectorCliOptions>
): ProductContextBundle;

