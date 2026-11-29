import { lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";

const BUILD_INPUT_FILES = ["tsconfig.build.json"];

function newestMtimeMs(directory, include) {
  let newest = null;
  const pending = [directory];
  while (pending.length > 0) {
    const current = pending.pop();
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) {
        pending.push(path);
      } else if (entry.isFile() && include(entry.name)) {
        const mtime = lstatSync(path).mtimeMs;
        if (newest === null || mtime > newest) newest = mtime;
      }
    }
  }
  return newest;
}

export function newestBuildInputMtime(repoRoot) {
  let newest = newestMtimeMs(join(repoRoot, "src"), (name) => name.endsWith(".ts"));
  for (const file of BUILD_INPUT_FILES) {
    try {
      const mtime = lstatSync(join(repoRoot, file)).mtimeMs;
      if (newest === null || mtime > newest) newest = mtime;
    } catch {
      continue;
    }
  }
  return newest;
}

export function newestDistMtime(repoRoot) {
  return newestMtimeMs(join(repoRoot, "dist"), () => true);
}

export function assertDistFresh({ repoRoot, label = "distribution" } = {}) {
  const distTime = newestDistMtime(repoRoot);
  if (distTime === null) {
    throw new Error(`[build-freshness] ${label} is missing at '${join(repoRoot, "dist")}'. Run 'npm run build' before this command.`);
  }
  const sourceTime = newestBuildInputMtime(repoRoot);
  if (sourceTime !== null && sourceTime > distTime) {
    throw new Error(`[build-freshness] ${label} is stale: sources in '${join(repoRoot, "src")}' are newer than '${join(repoRoot, "dist")}'. Run 'npm run build' and retry.`);
  }
}
