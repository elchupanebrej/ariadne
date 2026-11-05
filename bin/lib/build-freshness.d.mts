export function newestBuildInputMtime(repoRoot: string): number | null;
export function newestDistMtime(repoRoot: string): number | null;
export function assertDistFresh(options?: { repoRoot: string; label?: string }): void;
