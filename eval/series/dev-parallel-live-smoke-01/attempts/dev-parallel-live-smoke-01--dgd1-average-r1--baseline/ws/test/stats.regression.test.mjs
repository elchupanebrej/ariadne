// Regression test for the average() divisor bug: the mean must divide by
// the number of values, not values.length + 1.
import assert from "node:assert/strict";
import test from "node:test";
import { average } from "../src/stats.js";

test("average divides by the number of values", () => {
  assert.equal(average([1, 2, 3]), 2);
  assert.equal(average([10, 20]), 15);
  assert.equal(average([7]), 7);
});

test("average rejects non-array and empty input", () => {
  assert.throws(() => average([]), RangeError);
  assert.throws(() => average("nope"), RangeError);
});
