import { access, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import {
  mergeBranchModels,
  MERGE_PROTOCOL_VERSION,
  type MergeReceipt,
} from "../../merge/three-way.js";
import { hasHelp, parseOptions, parseOutputFormat, syntaxError, writeDomainDiagnostic } from "../contract.js";
import type { CliIO } from "../workspace.js";

const MERGE_USAGE =
  "Usage: ariadne merge-driver <ancestor> <current> <other> <result>\n";

type ParsedArgs = {
  files: [string, string, string, string];
  json: boolean;
  protocolVersion: number;
  legacy: boolean;
};

const parseArgs = (args: readonly string[]): ParsedArgs => {
  const output = parseOutputFormat(args, ["json"], "human", MERGE_USAGE.trim());
  const parsed = parseOptions(
    output.rest,
    [
      { name: "json" },
      { name: "protocol-version", takesValue: true },
    ],
    MERGE_USAGE.trim(),
  );
  if (output.format === "json" && parsed.flags.has("json")) {
    throw syntaxError("Specify only one JSON output option.");
  }
  const json = output.format === "json" || parsed.flags.has("json");
  const protocolText = parsed.values.get("protocol-version");
  let protocolVersion: number = MERGE_PROTOCOL_VERSION;
  if (protocolText !== undefined) {
    if (!/^\d+$/u.test(protocolText)) throw syntaxError(MERGE_USAGE.trim());
    protocolVersion = Number(protocolText);
  }
  const { positionals } = parsed;
  if (positionals.length !== 3 && positionals.length !== 4) {
    throw syntaxError(MERGE_USAGE.trim());
  }
  const legacy = positionals.length === 3;
  const files = legacy
    ? [positionals[0]!, positionals[1]!, positionals[2]!, positionals[1]!] as ParsedArgs["files"]
    : positionals as ParsedArgs["files"];
  return { files, json, protocolVersion, legacy };
};

const gitDirectory = async (cwd: string): Promise<string | undefined> => {
  let current = resolve(cwd);
  while (true) {
    const dotGit = join(current, ".git");
    try {
      const info = await stat(dotGit);
      if (info.isDirectory()) return dotGit;
      if (info.isFile()) {
        const content = await readFile(dotGit, "utf8");
        const match = content.match(/^gitdir:\s*(.+)\s*$/imu);
        if (!match) return undefined;
        return resolve(current, match[1]);
      }
    } catch {
      // Search the parent when this directory is not a Git worktree.
    }
    const parent = dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
};

const unsupportedOperation = async (cwd: string): Promise<string | undefined> => {
  if (process.env.ARIADNE_MERGE_DRIVER_ACTIVE === "1") return "recursive merge-driver invocation";
  const directory = await gitDirectory(cwd);
  if (!directory) return undefined;
  for (const [name, operation] of [
    ["rebase-merge", "rebase"],
    ["rebase-apply", "rebase"],
    ["CHERRY_PICK_HEAD", "cherry-pick"],
    ["REVERT_HEAD", "revert"],
  ] as const) {
    try {
      await access(join(directory, name));
      return operation;
    } catch {
      // The marker is absent; continue checking the supported operation.
    }
  }
  return undefined;
};

const replaceAtomically = async (path: string, content: string): Promise<void> => {
  const temporaryPath = `${path}.${randomUUID()}.ariadne-merge.tmp`;
  try {
    const mode = await stat(path).then((info) => info.mode).catch(() => undefined);
    await writeFile(temporaryPath, content, mode === undefined ? undefined : { mode });
    await rename(temporaryPath, path);
  } finally {
    await rm(temporaryPath, { force: true });
  }
};

const summary = (receipt: MergeReceipt): string => {
  const diagnostics = receipt.diagnostics.map(({ code }) => code).join(", ") || "none";
  return `Ariadne merge ${receipt.outcome} (protocol v${receipt.merge_protocol_version}); ` +
    `applied=${receipt.applied_subjects.length}; ` +
    `deduplicated=${receipt.deduplicated_subjects.length}; diagnostics=${diagnostics}\n`;
};

export async function runMergeDriver(args: readonly string[], io: CliIO): Promise<number> {
  if (hasHelp(args, ["--protocol-version"])) {
    io.stdout.write(MERGE_USAGE);
    return 0;
  }
  const { files, json, protocolVersion, legacy } = parseArgs(args);
  const [basePath, currentPath, incomingPath, resultPath] = files;
  const [base, current, incoming] = await Promise.all([
    readFile(basePath, "utf8"),
    readFile(currentPath, "utf8"),
    readFile(incomingPath, "utf8"),
  ]);
  const operation = await unsupportedOperation(io.cwd);
  const result = mergeBranchModels(
    { base, current, incoming },
    { protocolVersion, ...(operation ? { operation } : {}) },
  );
  if (result.receipt.outcome !== "FAILED" && result.output !== null) {
    await replaceAtomically(resultPath, result.output);
  }

  if (json || !legacy) io.stdout.write(`${JSON.stringify(result.receipt)}\n`);
  if (!json) io.stderr.write(summary(result.receipt));
  if (result.receipt.outcome === "FAILED") return legacy ? 1 : 2;
  if (result.receipt.outcome === "DIVERGED") {
    if (!legacy) {
      writeDomainDiagnostic(
        io,
        json ? "json" : "human",
        "MERGE_DIVERGED",
        "Ariadne merge completed with unresolved epistemic divergence.",
        {
          conflicts: result.receipt.created_conflict_ids,
          diagnostics: result.receipt.diagnostics,
        },
      );
    }
    return legacy ? 0 : 1;
  }
  return 0;
}

export { MERGE_USAGE };
