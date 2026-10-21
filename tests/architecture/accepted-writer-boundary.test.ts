import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const sourceRoot = join(repoRoot, "src");

function sourceFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...sourceFiles(path));
    else if (entry.isFile() && entry.name.endsWith(".ts")) files.push(path);
  }
  return files;
}

const relativePath = (path: string): string => relative(repoRoot, path).replaceAll("\\", "/");

describe("accepted generation writer boundary", () => {
  const sources = sourceFiles(sourceRoot).map((path) => ({ path, text: readFileSync(path, "utf8") }));

  it("removes independent legacy substrate and multi-file promotion writers", () => {
    const forbiddenWriters = [
      "saveIndex(",
      "resumeAssimilation(",
      "promoteManagedGeneration(",
      "applyFileSetAtomically(",
    ];
    const violations = sources.flatMap(({ path, text }) =>
      forbiddenWriters
        .filter((writer) => text.includes(writer))
        .map((writer) => `${relativePath(path)} contains ${writer}`),
    );

    expect(violations).toEqual([]);
  });

  it("keeps active-pointer replacement inside the generation activation authority", () => {
    const violations = sources
      .filter(({ path, text }) =>
        text.includes("replacePointerAtomically(")
        && relativePath(path) !== "src/evolution-lab/composition/activation-authority.ts",
      )
      .map(({ path }) => relativePath(path));

    expect(violations).toEqual([]);
  });

  it("requires generation authority for substrate promotion", () => {
    const lifecycle = sources.find(({ path }) => relativePath(path) === "src/evolution-lab/substrate/lifecycle-engine.ts")?.text;
    expect(lifecycle).toContain("activateGeneration");
    expect(lifecycle).toContain("ApprovedGenerationSchema");
    expect(lifecycle).toContain("ActivationPlanSchema");
    expect(lifecycle).toContain("APPROVED_GENERATION_REQUIRED");
  });

  it("keeps polling limited to observation and host-supplied analysis", () => {
    const daemon = sources.find(({ path }) => relativePath(path) === "src/evolution-lab/daemon/engine.ts")?.text ?? "";
    const pollStart = daemon.indexOf("export async function executePollCycle");
    const runStart = daemon.indexOf("export async function runDaemon");
    const indexReaderStart = daemon.indexOf("async function readSnapshotIndex", runStart);
    const pollCycle = daemon.slice(pollStart, runStart);
    const runLoop = daemon.slice(runStart, indexReaderStart);

    expect(pollCycle).not.toMatch(/dispatchDriftAlert|options\.webhooks|options\.fetch/);
    expect(runLoop).not.toMatch(/processTargetChange|dispatchDriftAlert|syncFrameworkSnapshot|persistJsonAtomically|downstreamImpactRunner/);
  });
});
