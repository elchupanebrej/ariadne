import {
  hasHelp,
  parseOptions,
  syntaxError,
} from "../contract.js";
import { AriadneError } from "../../core/errors.js";
import { TRANSITION_STATES } from "../../gates/epistemic-gate.js";
import type { Node } from "../../core/schemas/nodes.js";
import { resolveCliWorkspace, type CliIO } from "../workspace.js";

const TRANSITION_USAGE =
  "Usage: ariadne transition advance <TRANS-id> --to <STATE> --receipt <json>\n";

const STATE_LIST = TRANSITION_STATES.join(", ");

const parseState = (raw: string): string => {
  const normalized = raw.trim().toUpperCase().replaceAll("-", "_");
  if (!(TRANSITION_STATES as readonly string[]).includes(normalized)) {
    throw syntaxError(`Unknown transition state: ${raw}. Expected one of ${STATE_LIST}.`);
  }
  return normalized;
};

/** Only single-step forward progression is legal: no skipping, no backtracking. */
const canAdvance = (from: string, to: string): boolean => {
  const fromIndex = TRANSITION_STATES.indexOf(from as (typeof TRANSITION_STATES)[number]);
  const toIndex = TRANSITION_STATES.indexOf(to as (typeof TRANSITION_STATES)[number]);
  return fromIndex >= 0 && toIndex === fromIndex + 1;
};

const transitionStateOf = (node: Node): string => {
  const fields = node as unknown as Record<string, unknown>;
  for (const key of ["lifecycle_state", "transition_lifecycle", "lifecycle", "status"]) {
    const value = fields[key];
    if (typeof value === "string" && value.trim() !== "") {
      const normalized = value.trim().toUpperCase().replaceAll("-", "_");
      if ((TRANSITION_STATES as readonly string[]).includes(normalized)) return normalized;
    }
  }
  return "PROPOSED";
};

export async function runTransition(args: readonly string[], io: CliIO): Promise<number> {
  if (hasHelp(args) || args.length === 0) {
    io.stdout.write(TRANSITION_USAGE);
    return args.length === 0 ? 2 : 0;
  }
  const [subcommand, ...rest] = args;
  if (subcommand !== "advance") throw syntaxError(TRANSITION_USAGE.trim());

  const parsed = parseOptions(
    rest,
    [
      { name: "to", takesValue: true },
      { name: "receipt", takesValue: true },
    ],
    TRANSITION_USAGE.trim(),
  );
  if (parsed.positionals.length !== 1) throw syntaxError(TRANSITION_USAGE.trim());
  const [transitionId] = parsed.positionals as [string];
  const toRaw = parsed.values.get("to");
  const receiptRaw = parsed.values.get("receipt");
  if (toRaw === undefined) throw syntaxError("Option --to is required.");
  if (receiptRaw === undefined) throw syntaxError("Option --receipt is required.");

  let receipt: unknown;
  try {
    receipt = JSON.parse(receiptRaw);
  } catch {
    throw syntaxError("Option --receipt must be valid JSON.");
  }

  const target = parseState(toRaw);
  const { graph } = await resolveCliWorkspace(io);

  const node = await graph.getNode(transitionId);
  if (!node || node.type !== "TRANS") {
    throw new AriadneError({
      code: "MISSING_DATA",
      message: `Not a TRANS node: ${transitionId}`,
      repair: "Select an existing TRANS node id.",
    });
  }

  const from = transitionStateOf(node);
  if (!canAdvance(from, target)) {
    throw new AriadneError({
      code: "INVALID_INPUT",
      message: `Invalid transition progression ${from} -> ${target}. Only single-step forward moves are allowed (${STATE_LIST}).`,
      repair: `Advance one state at a time from ${from}.`,
      detail: { from, to: target },
    });
  }

  const fields = node as unknown as Record<string, unknown>;
  if (target === "RETIRED") {
    const cleanupTest = fields.cleanup_verification_test;
    const verification = fields.cleanup_verification_receipt ?? fields.verification_receipt;
    const verified = fields.verified === true;
    const hasMatchingReceipt =
      typeof verification === "string"
        ? verification.trim() !== ""
        : verification !== undefined && verification !== null && typeof verification === "object";
    if (typeof cleanupTest !== "string" || cleanupTest.trim() === "") {
      throw new AriadneError({
        code: "MISSING_DATA",
        message: `TRANS ${transitionId} declares no cleanup_verification_test; cannot retire.`,
        repair: "Record the cleanup verification test on the TRANS node first.",
      });
    }
    if (!hasMatchingReceipt && !verified) {
      throw new AriadneError({
        code: "MISSING_DATA",
        message: `Retiring ${transitionId} requires a verified empirical receipt matching cleanup_verification_test.`,
        repair: `Record cleanup_verification_receipt for "${cleanupTest}" before retiring.`,
        detail: { cleanup_verification_test: cleanupTest },
      });
    }
  }

  const receipts = Array.isArray(fields.transition_receipts) ? [...fields.transition_receipts] : [];
  receipts.push({ to: target, receipt });

  await graph.updateNode(transitionId, {
    payload: {
      lifecycle_state: target,
      transition_lifecycle: target,
      lifecycle: target,
      transition_receipt: receipt,
      transition_receipts: receipts,
    },
    status: target,
  });

  io.stdout.write(
    `${JSON.stringify({ id: transitionId, from, to: target, receipts: receipts.length })}\n`,
  );
  return 0;
}
