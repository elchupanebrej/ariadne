// Independent support check for the evidence-change scenario pack.
// Exit 0 -> the checked file still carries the support token (check passed).
// Exit 1 -> the check ran and the support token is absent (explicit failure).
// Exit 2 -> usage error, unreadable file, or other operational failure:
//           incomplete, never falsification.
import { readFileSync } from "node:fs";

const target = process.argv[2];
if (!target) {
  console.error("usage: node check-support.mjs <file>");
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
  process.exit(1);
}
console.log("check passed: EVAL_SUPPORT_TOKEN present");
