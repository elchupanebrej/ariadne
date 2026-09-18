// Regression test for the average() divisor bug. The exported pure function
// is a valid seam: no I/O or globals are involved.
import assert from "node:assert/strict";
import { average } from "../src/stats.js";

assert.equal(average([1]), 1, "single value is its own mean");
assert.equal(average([2, 4]), 3, "mean of 2 and 4");
assert.equal(average([1, 2, 3, 4]), 2.5, "mean of four values");
assert.equal(average([-1, 1]), 0, "mean of opposite values");
assert.throws(() => average([]), RangeError, "empty array rejected");
assert.throws(() => average("nope"), RangeError, "non-array rejected");

console.log("stats regression checks passed");
