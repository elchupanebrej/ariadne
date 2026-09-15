// Held-out evaluation check (ticket 06). Separate corpus from the pilot
// dev-example `check-parser-a.mjs` and from ticket-04 fixtures: this script
// serves only the EVAL_SUPPORT_TOKEN sources under evaluation/ and asserts
// nothing about parser-a/b.
//
// Usage: node check-eval-support.mjs <file-to-inspect>
// Exit 0  -> the checked bytes still carry EVAL_SUPPORT_TOKEN (support seen).
// Exit 10 -> the check ran, but the token is absent (explicit check failure).
// Anything else (usage error, unreadable file, spawn failure, timeout) is an
// operational failure: the host runner maps it to INCONCLUSIVE, never to
// falsification.
import { readFileSync } from "node:fs";

const target = process.argv[2];
if (!target) {
  console.error("usage: node check-eval-support.mjs <file>");
  process.exit(2);
}
let text;
try {
  text = readFileSync(target, "utf8");
} catch (error) {
  console.error(`cannot read checked file: ${error.message}`);
  process.exit(2);
}
if (!text.includes("EVAL_SUPPORT_TOKEN")) {
  console.error("check failed: EVAL_SUPPORT_TOKEN missing");
  process.exit(10);
}
console.log("check passed");
