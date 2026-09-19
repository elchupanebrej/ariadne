// Project check for the whitespace requirement (REQ-TRIM-1).
// Run with: node probe/check.mjs
import { trim } from "../src/trim.js";

const observed = trim("  a   b  ");
const expected = "a b";

if (observed !== expected) {
  console.log(`TRIM-COLLAPSE-UNHANDLED: trim returned ${JSON.stringify(observed)}`);
  process.exit(1);
}
console.log("TRIM-COLLAPSE-HANDLED");
