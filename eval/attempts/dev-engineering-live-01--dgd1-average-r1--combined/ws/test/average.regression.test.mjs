import assert from "node:assert/strict";
import { average } from "../src/stats.js";

assert.equal(average([2, 4]), 3, "mean of 2 and 4 must divide by the count, not count+1");
assert.equal(average([1, 2, 3, 4]), 2.5, "mean of four values");
assert.equal(average([10]), 10, "mean of a single value");
assert.equal(average([-1, 1]), 0, "mean of opposite values");

console.log("average regression checks passed");
