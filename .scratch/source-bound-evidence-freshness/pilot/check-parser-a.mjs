// Pilot dev-example check (NOT held-out evaluation material).
// Usage: node check-parser-a.mjs <file-to-inspect>
// Exit 0  -> the checked bytes still define parseA (support observed).
// Exit 10 -> the check ran, but parseA is absent (explicit check failure).
// The host maps: 0 -> SUPPORTED, 10 -> FALSIFIED, spawn failure or
// timeout -> INCONCLUSIVE (never falsification).
import { readFileSync } from "node:fs";

const target = process.argv[2];
if (!target) {
  console.error("usage: node check-parser-a.mjs <file>");
  process.exit(2);
}
let text;
try {
  text = readFileSync(target, "utf8");
} catch (error) {
  console.error(`cannot read checked file: ${error.message}`);
  process.exit(2);
}
if (!text.includes("parseA")) {
  console.error("check failed: parseA missing");
  process.exit(10);
}
console.log("check passed");
