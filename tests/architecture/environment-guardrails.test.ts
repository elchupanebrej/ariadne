import { readFileSync } from "node:fs";
import { join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

const RELATIVE_IMPORT =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']/g;

const SOURCE_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".mjs", ".cjs", ".json"];
const INDEX_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".mjs", ".cjs"];

const SOURCE_TO_DIST: Readonly<Record<string, string>> = {
  ".ts": ".js",
  ".tsx": ".js",
  ".mts": ".mjs",
  ".cts": ".cjs",
};

const DIST_TO_SOURCE: Readonly<Record<string, string>> = {
  ".js": ".ts",
  ".jsx": ".tsx",
  ".mjs": ".mts",
  ".cjs": ".cts",
};

export type PackageManifest = {
  files: readonly string[];
  bin?: Readonly<Record<string, string>>;
};

export type PackagingBoundaryInput = {
  manifest: PackageManifest;
  readFile: (repoPath: string) => string | undefined;
  buildExclude?: readonly string[];
};

const toPosix = (path: string): string => path.replaceAll("\\", "/");

const normalizeRepoPath = (path: string): string => {
  const normalized = posix.normalize(toPosix(path));
  return normalized.startsWith("./") ? normalized.slice(2) : normalized;
};

const withoutExtension = (path: string): string => {
  const extension = posix.extname(path);
  return extension === "" ? path : path.slice(0, -extension.length);
};

const isPublished = (target: string, files: readonly string[]): boolean => {
  const normalized = normalizeRepoPath(target);
  return files.some((entry) => {
    const published = normalizeRepoPath(entry).replace(/\/+$/, "");
    return posix.extname(published) === ""
      ? normalized === published || normalized.startsWith(`${published}/`)
      : normalized === published;
  });
};

const isBuildExcluded = (path: string, excludes: readonly string[]): boolean => {
  const normalized = normalizeRepoPath(path);
  return excludes.some((entry) => {
    const prefix = normalizeRepoPath(entry).replace(/\/+$/, "");
    return normalized === prefix || normalized.startsWith(`${prefix}/`);
  });
};

const sourceToDist = (sourcePath: string): string => {
  if (!sourcePath.startsWith("src/")) return sourcePath;
  const rest = sourcePath.slice("src/".length);
  const extension = posix.extname(rest);
  return `dist/${withoutExtension(rest)}${SOURCE_TO_DIST[extension] ?? extension}`;
};

const distToSource = (target: string): string => {
  if (!target.startsWith("dist/")) return target;
  const rest = target.slice("dist/".length);
  const extension = posix.extname(rest);
  return `src/${withoutExtension(rest)}${DIST_TO_SOURCE[extension] ?? extension}`;
};

const candidateFiles = (target: string): string[] => {
  const extension = posix.extname(target);
  if (extension === "") {
    return [
      target,
      ...SOURCE_EXTENSIONS.map((candidate) => `${target}${candidate}`),
      ...INDEX_EXTENSIONS.map((candidate) => `${target}/index${candidate}`),
    ];
  }
  const base = withoutExtension(target);
  const alternatives: Readonly<Record<string, readonly string[]>> = {
    ".js": [".ts", ".tsx", ".mts", ".mjs"],
    ".jsx": [".tsx", ".jsx"],
    ".mjs": [".mts", ".mjs"],
    ".cjs": [".cts", ".cjs"],
  };
  return [target, ...(alternatives[extension] ?? []).map((candidate) => `${base}${candidate}`)];
};

const resolveReadable = (
  target: string,
  readFile: (repoPath: string) => string | undefined,
): { path: string; content: string } | undefined => {
  const candidates = [...candidateFiles(distToSource(target)), ...candidateFiles(target)];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const repoPath = normalizeRepoPath(candidate);
    if (seen.has(repoPath)) continue;
    seen.add(repoPath);
    const content = readFile(repoPath);
    if (content !== undefined) return { path: repoPath, content };
  }
  return undefined;
};

const relativeSpecifiers = (content: string): string[] =>
  [...content.matchAll(RELATIVE_IMPORT)]
    .map((match) => match[1])
    .filter((specifier) => specifier.startsWith("."));

export function findUnpublishedEntryPointImports(input: PackagingBoundaryInput): string[] {
  const { files } = input.manifest;
  const violations = new Set<string>();

  for (const [name, entry] of Object.entries(input.manifest.bin ?? {})) {
    const entryTarget = normalizeRepoPath(entry);
    const entryModule = resolveReadable(entryTarget, input.readFile);
    if (!entryModule) continue;

    const visited = new Set<string>([entryModule.path]);
    const pending = [entryModule];

    while (pending.length > 0) {
      const importer = pending.pop();
      if (!importer) continue;
      const importerIsSource = importer.path.startsWith("src/");

      for (const specifier of relativeSpecifiers(importer.content)) {
        const direct = normalizeRepoPath(posix.join(posix.dirname(importer.path), specifier));
        const resolved = resolveReadable(direct, input.readFile);
        const resolvedPath = resolved?.path ?? direct;
        const published = importerIsSource
          ? isBuildExcluded(resolvedPath, input.buildExclude ?? [])
            ? resolvedPath
            : sourceToDist(resolvedPath)
          : direct;

        if (!isPublished(published, files)) {
          violations.add(
            `${name} (${entryTarget}) -> ${importer.path} imports "${specifier}" resolving to unpublished "${published}"`,
          );
        }

        if (resolved && !visited.has(resolved.path)) {
          visited.add(resolved.path);
          pending.push(resolved);
        }
      }
    }
  }

  return [...violations];
}

const readRepoFile = (repoPath: string): string | undefined => {
  try {
    return readFileSync(join(repoRoot, repoPath), "utf8");
  } catch {
    return undefined;
  }
};

export type BashPermissionAction = "allow" | "ask" | "deny";

export type PermissionConfig = {
  permission?: {
    bash?: Readonly<Record<string, BashPermissionAction | undefined>>;
  };
};

export type RequiredBashPermission = readonly [pattern: string, action: BashPermissionAction];

export const REQUIRED_BASH_PERMISSIONS: readonly RequiredBashPermission[] = [
  ["git status*", "deny"],
  ["git stash*", "deny"],
  ["git clean -n*", "deny"],
  ["git clean --dry-run*", "deny"],
  ["git clean -*n*", "deny"],
  ["git commit", "deny"],
  ["git commit *", "deny"],
  ["git update-index --refresh*", "deny"],
  ["git ls-files --modified*", "deny"],
  ["git ls-files -m*", "deny"],
  ["git ls-files --deleted*", "deny"],
  ["git ls-files -d*", "deny"],
  ["git add -A*", "deny"],
  ["git add --all*", "deny"],
  ["git add -u*", "deny"],
  ["git add .", "deny"],
  ["git diff", "ask"],
  ["git diff *", "ask"],
];

export function findMissingBashPermissions(
  config: PermissionConfig,
  required: readonly RequiredBashPermission[] = REQUIRED_BASH_PERMISSIONS,
): string[] {
  const bash = config.permission?.bash ?? {};
  const violations: string[] = [];

  for (const [pattern, action] of required) {
    const actual = bash[pattern];
    if (actual === undefined) {
      violations.push(`missing bash permission "${pattern}" (expected "${action}")`);
    } else if (actual !== action) {
      violations.push(`bash permission "${pattern}" is "${actual}" but must be "${action}"`);
    }
  }

  return violations;
}

const matchesBashPattern = (pattern: string, command: string): boolean => {
  const source = [...pattern]
    .map((char) =>
      char === "*"
        ? ".*"
        : char === "?"
          ? "."
          : char.replace(/[.+^${}()|[\]\\]/g, "\\$&"),
    )
    .join("");
  return new RegExp(`^${source}$`).test(command);
};

export function resolveBashAction(
  config: PermissionConfig,
  command: string,
): BashPermissionAction | undefined {
  let action: BashPermissionAction | undefined;
  for (const [pattern, candidate] of Object.entries(config.permission?.bash ?? {})) {
    if (candidate !== undefined && matchesBashPattern(pattern, command)) {
      action = candidate;
    }
  }
  return action;
}

describe("packaging boundary invariant", () => {
  it("keeps every import reachable from a shipped bin entry inside the published file list", () => {
    const manifest = JSON.parse(
      readFileSync(join(repoRoot, "package.json"), "utf8"),
    ) as PackageManifest;
    const buildConfig = JSON.parse(
      readFileSync(join(repoRoot, "tsconfig.build.json"), "utf8"),
    ) as { exclude?: readonly string[] };

    const violations = findUnpublishedEntryPointImports({
      manifest,
      readFile: readRepoFile,
      buildExclude: buildConfig.exclude,
    });

    expect(
      violations,
      "Shipped bin entry points must not import files the package manifest does not publish",
    ).toEqual([]);
  });

  it("detects a bin entry importing an unpublished target", () => {
    const files = new Map<string, string>([
      ["bin/app.mjs", 'import { helper } from "../scripts/helper.mjs";'],
      ["scripts/helper.mjs", "export const helper = 1;"],
    ]);

    const violations = findUnpublishedEntryPointImports({
      manifest: { files: ["bin"], bin: { app: "bin/app.mjs" } },
      readFile: (repoPath) => files.get(repoPath),
    });

    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("bin/app.mjs");
    expect(violations[0]).toContain("../scripts/helper.mjs");
    expect(violations[0]).toContain("scripts/helper.mjs");
  });

  it("detects an unpublished target behind an extensionless bin entry", () => {
    const files = new Map<string, string>([
      ["bin/app", 'import { helper } from "../scripts/helper.mjs";'],
      ["scripts/helper.mjs", "export const helper = 1;"],
    ]);

    const violations = findUnpublishedEntryPointImports({
      manifest: { files: ["bin"], bin: { app: "bin/app" } },
      readFile: (repoPath) => files.get(repoPath),
    });

    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("bin/app");
    expect(violations[0]).toContain("scripts/helper.mjs");
  });

  it("allows a bin entry importing a published target", () => {
    const files = new Map<string, string>([
      ["bin/app.mjs", 'import { helper } from "./lib/helper.mjs";'],
      ["bin/lib/helper.mjs", "export const helper = 1;"],
    ]);

    const violations = findUnpublishedEntryPointImports({
      manifest: { files: ["bin"], bin: { app: "bin/app.mjs" } },
      readFile: (repoPath) => files.get(repoPath),
    });

    expect(violations).toEqual([]);
  });

  it("maps a compiled dist entry to its source and its imports to dist", () => {
    const files = new Map<string, string>([
      ["src/index.ts", 'import { helper } from "./helper.js";'],
      ["src/helper.ts", "export const helper = 1;"],
    ]);

    const violations = findUnpublishedEntryPointImports({
      manifest: { files: ["dist"], bin: { app: "dist/index.js" } },
      readFile: (repoPath) => files.get(repoPath),
    });

    expect(violations).toEqual([]);
  });

  it("reports an import into a build-excluded source tree as unpublished", () => {
    const files = new Map<string, string>([
      [
        "src/index.ts",
        'import { helper } from "./helper.js";\nimport { hidden } from "./teach-ariadne/hidden.js";',
      ],
      ["src/helper.ts", "export const helper = 1;"],
      ["src/teach-ariadne/hidden.ts", "export const hidden = 1;"],
    ]);

    const violations = findUnpublishedEntryPointImports({
      manifest: { files: ["dist"], bin: { app: "dist/index.js" } },
      readFile: (repoPath) => files.get(repoPath),
      buildExclude: ["src/teach-ariadne"],
    });

    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("./teach-ariadne/hidden.js");
    expect(violations[0]).toContain("src/teach-ariadne/hidden.ts");
  });
});

describe("git safety boundary invariant", () => {
  it("requires the harness to deny working-tree git operations and confirm git diff", () => {
    const config = JSON.parse(
      readFileSync(join(repoRoot, ".opencode/opencode.json"), "utf8"),
    ) as PermissionConfig;

    const violations = findMissingBashPermissions(config);

    expect(
      violations,
      "The agent harness must keep the git safety permissions that prevent 9p hangs",
    ).toEqual([]);
  });

  it("detects a missing or downgraded required permission", () => {
    const violations = findMissingBashPermissions({
      permission: {
        bash: {
          "git status*": "deny",
          "git diff": "allow",
        },
      },
    });

    expect(violations).toEqual(
      expect.arrayContaining([
        expect.stringContaining('missing bash permission "git commit" (expected "deny")'),
        expect.stringContaining('bash permission "git diff" is "allow" but must be "ask"'),
      ]),
    );
    expect(violations).toHaveLength(REQUIRED_BASH_PERMISSIONS.length - 1);
  });

  it("does not gate git plumbing commands with the working-tree rules", () => {
    const config = JSON.parse(
      readFileSync(join(repoRoot, ".opencode/opencode.json"), "utf8"),
    ) as PermissionConfig;

    for (const command of [
      "git commit-tree -p HEAD -m test",
      "git diff-tree --no-commit-id --name-status -r HEAD",
    ]) {
      const action = resolveBashAction(config, command);
      expect(action === "deny" || action === "ask", `${command} -> ${action}`).toBe(false);
    }
  });
});
