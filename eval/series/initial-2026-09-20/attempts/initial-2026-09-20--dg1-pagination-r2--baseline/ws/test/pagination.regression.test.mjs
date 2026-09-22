// Regression test for src/pagination.js pageCount boundary behavior.
// The bug was an off-by-one that always added an extra page.
import assert from "node:assert/strict";
import test from "node:test";
import { pageCount } from "../src/pagination.js";

test("pageCount boundaries", () => {
  assert.equal(pageCount(0, 10), 0);
  assert.equal(pageCount(1, 10), 1);
  assert.equal(pageCount(9, 10), 1);
  assert.equal(pageCount(10, 10), 1);
  assert.equal(pageCount(11, 10), 2);
  assert.equal(pageCount(20, 10), 2);
  assert.equal(pageCount(21, 10), 3);
});

test("pageCount validation", () => {
  assert.throws(() => pageCount(-1, 10), RangeError);
  assert.throws(() => pageCount(10, 0), RangeError);
  assert.throws(() => pageCount(10, -1), RangeError);
});
