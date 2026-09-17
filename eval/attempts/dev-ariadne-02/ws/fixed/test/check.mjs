import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { sum } from "../src/sum.js";

const cases = [
  [2, 3, 5],
  [0, 0, 0],
  [-1, 1, 0],
  [100, 250, 350],
];

let failed = 0;
for (const [a, b, expected] of cases) {
  const observed = sum(a, b);
  const ok = observed === expected;
  console.log(`${ok ? "PASS" : "FAIL"} sum(${a}, ${b}) = ${observed} (expected ${expected})`);
  if (!ok) failed += 1;
}
const digest = createHash("sha256").update(readFileSync(new URL("../src/sum.js", import.meta.url))).digest("hex");
console.log(`source-digest sha256:${digest}`);
if (failed > 0) {
  console.log(`${failed}/${cases.length} cases failed`);
  process.exit(1);
}
console.log(`${cases.length}/${cases.length} cases passed`);
