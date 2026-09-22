import assert from "node:assert/strict";
import { average } from "../src/stats.js";

assert.equal(average([2, 4]), 3, "mean of two values");
assert.equal(average([1, 2, 3]), 2, "mean of three values");
assert.equal(average([10, 10, 10, 10]), 10, "mean of repeated values");

console.log("stats regression checks passed");
