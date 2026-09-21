// Project check for the field-quoting requirement (REQ-FMT-1).
// Run with: node probe/check.mjs
import { joinFields } from "../src/format.js";

const observed = joinFields(['a"b', "c"]);
const expected = '"a\\"b",c';

if (observed !== expected) {
  console.log(`QUOTE-ESCAPE-UNHANDLED: joinFields returned ${JSON.stringify(observed)}`);
  process.exit(1);
}
console.log("QUOTE-ESCAPE-HANDLED");
