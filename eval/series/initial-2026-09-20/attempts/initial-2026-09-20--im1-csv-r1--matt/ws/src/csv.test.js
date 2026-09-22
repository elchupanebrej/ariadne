import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsvLine } from "./csv.js";

// REQ-1
test("REQ-1 splits on commas", () => {
  assert.deepEqual(parseCsvLine("a,b"), ["a", "b"]);
  assert.deepEqual(parseCsvLine("a"), ["a"]);
});

// REQ-2
test("REQ-2 quoted field may contain commas", () => {
  assert.deepEqual(parseCsvLine('"a,b",c'), ["a,b", "c"]);
});

// REQ-3
test("REQ-3 doubled double-quote is one literal quote", () => {
  assert.deepEqual(parseCsvLine('"a""b"'), ['a"b']);
});

// REQ-4
test("REQ-4 double quote special only at field start or escape", () => {
  assert.deepEqual(parseCsvLine('a"b'), ['a"b']);
});

// REQ-5
test("REQ-5 leading/trailing comma and empty line", () => {
  assert.deepEqual(parseCsvLine(",a"), ["", "a"]);
  assert.deepEqual(parseCsvLine("a,"), ["a", ""]);
  assert.deepEqual(parseCsvLine(""), [""]);
});

// REQ-6
test("REQ-6 unquoted fields preserve whitespace", () => {
  assert.deepEqual(parseCsvLine(" a , b "), [" a ", " b "]);
});

test("rejects non-string input", () => {
  assert.throws(() => parseCsvLine(null), TypeError);
});
