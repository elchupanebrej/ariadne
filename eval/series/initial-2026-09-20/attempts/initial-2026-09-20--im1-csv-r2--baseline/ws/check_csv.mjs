import { parseCsvLine } from "./src/csv.js";

const cases = [
  ["a,b", ["a", "b"], "REQ-1"],
  ["a", ["a"], "REQ-1"],
  ['"a,b",c', ["a,b", "c"], "REQ-2"],
  ['"a""b"', ['a"b'], "REQ-3"],
  ['a"b', ['a"b'], "REQ-4"],
  [",a", ["", "a"], "REQ-5"],
  ["a,", ["a", ""], "REQ-5"],
  ["", [""], "REQ-5"],
  [" a , b ", [" a ", " b "], "REQ-6"],
];

let failures = 0;
for (const [input, expected, req] of cases) {
  let actual;
  try {
    actual = parseCsvLine(input);
  } catch (e) {
    actual = `THREW ${e.message}`;
  }
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${req} ${JSON.stringify(input)} -> ${JSON.stringify(actual)} (expected ${JSON.stringify(expected)})`);
}

try {
  parseCsvLine(42);
  console.log("FAIL type-guard did not throw");
  failures++;
} catch (e) {
  const ok = e instanceof TypeError;
  console.log(`${ok ? "PASS" : "FAIL"} type-guard: ${e.constructor.name}: ${e.message}`);
  if (!ok) failures++;
}

console.log(failures === 0 ? "ALL PASS" : `${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
