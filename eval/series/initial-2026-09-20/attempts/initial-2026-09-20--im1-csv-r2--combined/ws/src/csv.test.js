import test from "node:test";
import assert from "node:assert/strict";
import { parseCsvLine } from "./csv.js";

test("REQ-1 splits unquoted fields on commas", () => {
  assert.deepEqual(parseCsvLine("a,b"), ["a", "b"]);
  assert.deepEqual(parseCsvLine("a"), ["a"]);
});

test("REQ-2 quoted fields may contain commas", () => {
  assert.deepEqual(parseCsvLine('"a,b",c'), ["a,b", "c"]);
});

test("REQ-3 doubled quotes inside a quoted field are one literal quote", () => {
  assert.deepEqual(parseCsvLine('"a""b"'), ['a"b']);
});

test("REQ-4 a quote mid-field is a literal character", () => {
  assert.deepEqual(parseCsvLine('a"b'), ['a"b']);
});

test("REQ-5 leading/trailing commas and empty line yield empty fields", () => {
  assert.deepEqual(parseCsvLine(",a"), ["", "a"]);
  assert.deepEqual(parseCsvLine("a,"), ["a", ""]);
  assert.deepEqual(parseCsvLine(""), [""]);
});

test("REQ-6 unquoted fields preserve whitespace exactly", () => {
  assert.deepEqual(parseCsvLine(" a , b "), [" a ", " b "]);
});
