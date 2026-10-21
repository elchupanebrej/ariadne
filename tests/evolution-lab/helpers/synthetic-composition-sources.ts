import { chmod, mkdir, readdir, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { syncFrameworkSnapshot } from "../../../src/evolution-lab/ingestion/snapshot-ingestion.js";
import type { FrameworkSourceConfig } from "../../../src/evolution-lab/registry/schema.js";
import type { SourceRegistration } from "../../../src/evolution-lab/composition/types.js";

/**
 * Creates local, explicitly synthetic source snapshots for composition boundary tests.
 * The generated fixtures are kept under the caller's temporary directory and never
 * depend on the live pinned corpus or the repository's runtime storage.
 */
export async function createSyntheticCompositionSources(storageRoot: string): Promise<SourceRegistration[]> {
  const sources: SourceRegistration[] = [];
  for (const source of [
    { key: "mattpocock", name: "Synthetic Contract Fixture", slug: "test-mattpocock-fixture" },
    { key: "superpowers", name: "Synthetic Workflow Fixture", slug: "test-superpowers-fixture" },
  ]) {
    const frameworkId = `fmk:${source.slug}`;
    const repositoryPath = join(storageRoot, "synthetic-repositories", source.slug);
    await mkdir(repositoryPath, { recursive: true });

    for (let index = 1; index <= 11; index += 1) {
      const skillName = `skill-${String(index).padStart(2, "0")}`;
      const skillDirectory = join(repositoryPath, "skills", skillName);
      await mkdir(skillDirectory, { recursive: true });
      await writeFile(
        join(skillDirectory, "SKILL.md"),
        [
          "---",
          `name: ${skillName}`,
          `description: Synthetic ${source.key} fixture skill ${index}`,
          "---",
          `# ${skillName}`,
          `The agent MUST preserve the ${source.key} fixture contract for ${skillName}.`,
          "",
        ].join("\n"),
      );
    }

    runGit(repositoryPath, ["init", "--initial-branch=main"]);
    runGit(repositoryPath, ["config", "user.email", "synthetic-fixture@example.test"]);
    runGit(repositoryPath, ["config", "user.name", "Synthetic Fixture"]);
    runGit(repositoryPath, ["add", "."]);
    runGit(repositoryPath, ["commit", "-m", "Add generated synthetic composition fixture"]);
    const commitSha = runGit(repositoryPath, ["rev-parse", "HEAD"]).trim();

    const framework: FrameworkSourceConfig = {
      framework_id: frameworkId,
      name: source.name,
      slug: source.slug,
      description: "Generated local synthetic fixture for composition tests.",
      repository_url: repositoryPath,
      default_ref: "main",
      adapter_type: "agent-skills",
      discovery_patterns: ["skills/**/SKILL.md"],
      exclude_patterns: [".git/**"],
      max_file_size_bytes: 100_000,
      tags: ["test", "synthetic"],
      enabled: true,
      reference_role: "primary",
      pinned_commit_sha: commitSha,
    };
    await syncFrameworkSnapshot(framework, { storageRoot, commitSha });
    sources.push({
      framework_id: frameworkId,
      framework_slug: source.slug,
      repository_locator: `local-synthetic-fixture:${source.slug}`,
      commit_sha: commitSha,
      registered_aliases: [source.slug],
    });
  }
  return sources;
}

export async function makeSyntheticCompositionRootWritable(path: string): Promise<void> {
  let entries;
  try {
    entries = await readdir(path, { withFileTypes: true });
  } catch {
    await chmod(path, 0o644).catch(() => undefined);
    return;
  }
  for (const entry of entries) {
    const child = join(path, entry.name);
    if (entry.isDirectory()) await makeSyntheticCompositionRootWritable(child);
    else await chmod(child, 0o644).catch(() => undefined);
  }
  await chmod(path, 0o755).catch(() => undefined);
}

function runGit(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" });
}
