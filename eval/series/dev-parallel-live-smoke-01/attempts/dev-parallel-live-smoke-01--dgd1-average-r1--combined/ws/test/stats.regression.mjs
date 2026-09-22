// Regression test for the off-by-one denominator in src/stats.js average().
// Before the fix average([2, 4]) returned 2 (6 / 3) instead of 3 (6 / 2).
import assert from "node:assert/strict";
import { average } from "../src/stats.js";

assert.equal(average([2, 4]), 3, "mean must divide by the number of values");
assert.equal(average([1, 2, 3, 4]), 2.5, "mean of four values");
assert.equal(average([10]), 10, "mean of one value equals that value");
assert.equal(average([0]), 0, "mean of a single zero");
assert.equal(average([-1, 1]), 0, "mean of opposite values");

assert.throws(() => average([]), RangeError, "empty array must throw");
assert.throws(() => average(null), RangeError, "non-array must throw");

console.log("stats regression checks passed");
