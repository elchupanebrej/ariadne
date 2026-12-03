import { tmpdir } from "node:os";
import { join } from "node:path";

/** Convert a Git-Bash POSIX path from the worktree harness back to a Windows path. */
export function fromHarnessPath(value: string): string {
  if (process.platform !== "win32") return value;
  // Git Bash mounts the Windows temp directory at /tmp.
  const temp = /^\/tmp\/(.*)$/.exec(value);
  if (temp) return join(tmpdir(), temp[1]!);
  const match = /^\/([A-Za-z])\/(.*)$/.exec(value);
  return match ? `${match[1].toUpperCase()}:\\${match[2].replace(/\//g, "\\")}` : value.replace(/\//g, "\\");
}
