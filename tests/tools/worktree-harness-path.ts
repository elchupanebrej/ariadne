/** Convert a Git-Bash POSIX path from the worktree harness back to a Windows path. */
export function fromHarnessPath(value: string): string {
  if (process.platform !== "win32") return value;
  const match = /^\/([A-Za-z])\/(.*)$/.exec(value);
  return match ? `${match[1].toUpperCase()}:\\${match[2].replace(/\//g, "\\")}` : value.replace(/\//g, "\\");
}
