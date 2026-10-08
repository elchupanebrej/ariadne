/**
 * Revalidation test runner for ec7-branch-drift scenario.
 */

import { parseTokens } from "../src/parser.js";

export function revalidate(): boolean {
  const sample = "Alice 99 Bob !";
  const tokens = parseTokens(sample);
  if (tokens.length !== 4) return false;
  if (tokens[0]?.value !== "Alice" || tokens[0]?.type !== "WORD") return false;
  if (tokens[1]?.value !== "99" || tokens[1]?.type !== "NUMBER") return false;
  if (tokens[2]?.value !== "Bob" || tokens[2]?.type !== "WORD") return false;
  if (tokens[3]?.value !== "!" || tokens[3]?.type !== "PUNCTUATION") return false;
  return true;
}

const ok = revalidate();
if (!ok) {
  console.error("Revalidation check failed");
  process.exit(1);
}
console.log("Revalidation check passed");
process.exit(0);
