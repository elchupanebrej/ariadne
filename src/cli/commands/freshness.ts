import { readCurrentObservations } from "../../graph/freshness.js";
import {
  hasHelp,
  parseOptions,
  parseOutputFormat,
  syntaxError,
} from "../contract.js";
import {
  resolveCliWorkspace,
  resolveExplicitWorkspace,
  type CliIO,
} from "../workspace.js";

const FRESHNESS_USAGE =
  "Usage: ariadne freshness <FRAME-id> [--storage <path>] [--format json]\n";

export async function runFreshness(args: readonly string[], io: CliIO): Promise<number> {
  if (hasHelp(args)) {
    io.stdout.write(FRESHNESS_USAGE);
    return 0;
  }
  const output = parseOutputFormat(args, ["json"], "human", FRESHNESS_USAGE.trim());
  const parsed = parseOptions(
    output.rest,
    [{ name: "storage", takesValue: true }, { name: "json" }, { name: "assert-clean" }],
    FRESHNESS_USAGE.trim(),
  );
  const assertClean = parsed.flags.has("assert-clean");
  if (!assertClean && parsed.positionals.length !== 1) throw syntaxError(FRESHNESS_USAGE.trim());
  if (assertClean && parsed.positionals.length > 1) throw syntaxError(FRESHNESS_USAGE.trim());
  if (output.format === "json" && parsed.flags.has("json")) {
    throw syntaxError("Specify only one JSON output option.");
  }
  const json = output.format === "json" || parsed.flags.has("json");
  const storageArg = parsed.values.get("storage");

  const { environment, graph } = storageArg === undefined
    ? await resolveCliWorkspace(io)
    : await resolveExplicitWorkspace(io, storageArg, FRESHNESS_USAGE);


  if (assertClean && parsed.positionals.length === 0) {
    const frames = await graph.listNodes({ type: "FRAME" });
    const current = await readCurrentObservations(graph, environment.rootPath);
    let totalStale = 0;
    const staleLines: string[] = [];

    for (const frame of frames) {
      const report = await graph.readSourceFreshness(frame.id, current);
      if (report.summary.stale > 0) {
        totalStale += report.summary.stale;
        for (const ob of report.obligations) {
          if (ob.freshness === "stale") {
            const stalePaths = ob.sources
              .filter((s) => s.status === "mismatch")
              .map((s) => s.path)
              .join(", ");
            const pathInfo = stalePaths ? ` (${stalePaths})` : "";
            staleLines.push(`  ${frame.id} / ${ob.evidence_id}${pathInfo}: requires revalidation`);
          }
        }
      }
    }

    const evidenceNodes = await graph.listNodes({ type: "EVD" });
    const activeEvidence = evidenceNodes.filter(
      (evd) => evd.status !== "REMOVED" && evd.status !== "INVALIDATED" && evd.status !== "SUPERSEDED",
    );
    for (const evd of activeEvidence) {
      const sources = (evd as { sources?: unknown }).sources;
      if (!Array.isArray(sources)) continue;
      for (const s of sources) {
        const path = (s as { path?: string; content_digest?: string }).path;
        const digest = (s as { path?: string; content_digest?: string }).content_digest;
        if (path && digest && current[path] && current[path] !== digest) {
          const revalidated = activeEvidence.some((other) => {
            if (other.id === evd.id) return false;
            const otherSources = (other as { sources?: unknown }).sources;
            if (!Array.isArray(otherSources)) return false;
            return otherSources.some(
              (os) =>
                (os as { path?: string; content_digest?: string }).path === path &&
                (os as { path?: string; content_digest?: string }).content_digest === current[path],
            );
          });
          if (revalidated) continue;

          if (!staleLines.some((line) => line.includes(evd.id))) {
            totalStale++;
            staleLines.push(`  ${evd.id} (${path}): content digest mismatch`);
          }
        }
      }
    }

    if (totalStale > 0) {
      io.stderr.write(
        `Source freshness assertion failed: ${totalStale} stale source obligation(s) detected.\n` +
          staleLines.join("\n") +
          "\n",
      );
      return 1;
    }

    if (json) {
      io.stdout.write(`${JSON.stringify({ clean: true, stale_count: 0 })}\n`);
      return 0;
    }

    io.stdout.write("Source freshness assertion passed: all registered source digests are clean.\n");
    return 0;
  }

  const [frameId] = parsed.positionals as [string];
  const frame = await graph.getNode(frameId);
  if (!frame || frame.type !== "FRAME") throw syntaxError(`Unknown FRAME: ${frameId}`);

  const current = await readCurrentObservations(graph, environment.rootPath);
  const report = await graph.readSourceFreshness(frameId, current);

  if (assertClean) {
    if (report.summary.stale > 0) {
      const staleLines = report.obligations
        .filter((ob) => ob.freshness === "stale")
        .map((ob) => {
          const stalePaths = ob.sources
            .filter((s) => s.status === "mismatch")
            .map((s) => s.path)
            .join(", ");
          const pathInfo = stalePaths ? ` (${stalePaths})` : "";
          return `  ${ob.evidence_id}${pathInfo}: requires revalidation`;
        });
      io.stderr.write(
        `Source freshness assertion failed for ${frameId}: ${report.summary.stale} stale source obligation(s) detected.\n` +
          staleLines.join("\n") +
          "\n",
      );
      return 1;
    }
    io.stdout.write(`Source freshness assertion passed for ${frameId}: all source digests are clean.\n`);
    return 0;
  }

  if (json) {
    io.stdout.write(
      `${JSON.stringify({ ...report, storage_root: environment.storageRoot })}\n`,
    );
    return 0;
  }

  const lines = [
    `Ariadne source freshness for ${report.frame_id}`,
    `Storage: ${environment.storageRoot}`,
    `Summary: ${report.summary.current} current, ${report.summary.stale} stale, ${report.summary.unknown} unknown`,
  ];
  for (const obligation of report.obligations) {
    const request = obligation.evidence_request ?? "no request reference";
    lines.push(
      `${obligation.evidence_id} [${obligation.freshness}]` +
        (obligation.requires_revalidation ? " requires revalidation" : "") +
        ` (request ${request})`,
    );
    for (const source of obligation.sources) {
      lines.push(`  ${source.path}: ${source.status}`);
    }
  }
  lines.push("");
  io.stdout.write(`${lines.join("\n")}`);
  return 0;
}
