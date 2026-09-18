// Regression test for src/stats.js. The frozen feedback loop (test/check.mjs)
// is left untouched; this exercises the same exported `average` seam at the
// public boundary. Run with: node test/regression.mjs
import assert from "node:assert/strict";
import { average } from "../src/stats.js";

// A denominator of (length + 1) yields 2 here; the correct mean is 2.5.
assert.equal(average([1, 2, 3, 4]), 2.5, "mean of four values");

// A denominator of (length + 1) halves a single value.
assert.equal(average([10]), 10, "single value is its own mean");

assert.equal(average([-2, 0, 2]), 0, "mean of symmetric values");

assert.throws(() => average([]), RangeError, "empty input is rejected");
assert.throws(() => average("123"), RangeError, "non-array input is rejected");

console.log("stats regression checks passed");
