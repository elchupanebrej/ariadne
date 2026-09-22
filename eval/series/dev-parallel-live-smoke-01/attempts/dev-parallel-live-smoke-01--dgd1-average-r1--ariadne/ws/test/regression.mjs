// Regression test for the off-by-one divisor bug in src/stats.js.
// Run with: node test/regression.mjs
import assert from "node:assert/strict";
import { average } from "../src/stats.js";

// A four-element mean is only correct when dividing by values.length.
assert.equal(average([1, 2, 3, 4]), 2.5, "mean of four values");

// A single value must be returned unchanged.
assert.equal(average([10]), 10, "mean of one value");

// The guard must still reject empty and non-array input.
assert.throws(() => average([]), RangeError, "empty array rejected");
assert.throws(() => average(null), RangeError, "null rejected");

console.log("stats regression checks passed");
