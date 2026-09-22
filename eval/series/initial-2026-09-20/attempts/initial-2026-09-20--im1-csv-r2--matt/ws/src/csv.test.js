import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsvLine } from "./csv.js";

test("REQ-1 splits on commas", () => {
  assert.deepEqual(parseCsvLine("a,b"), ["a", "b"]);
  assert.deepEqual(parseCsvLine("a"), ["a"]);
});

test("REQ-2 quoted field may contain commas", () => {
  assert.deepEqual(parseCsvLine('"a,b",c'), ["a,b", "c"]);
});

test("REQ-3 doubled quotes are one literal quote", () => {
  assert.deepEqual(parseCsvLine('"a""b"'), ['a"b']);
});

test("REQ-4 quote is literal when not at field start", () => {
  assert.deepEqual(parseCsvLine('a"b'), ['a"b']);
});

test("REQ-5 leading/trailing comma and empty line", () => {
  assert.deepEqual(parseCsvLine(",a"), ["", "a"]);
  assert.deepEqual(parseCsvLine("a,"), ["a", ""]);
  assert.deepEqual(parseCsvLine(""), [""]);
});

test("REQ-6 unquoted whitespace preserved", () => {
  assert.deepEqual(parseCsvLine(" a , b "), [" a ", " b "]);
});
