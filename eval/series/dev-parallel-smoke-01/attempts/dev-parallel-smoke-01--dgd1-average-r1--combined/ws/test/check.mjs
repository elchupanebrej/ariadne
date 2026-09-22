// Developer feedback loop for src/stats.js. This file is frozen; do not
// modify it.
import assert from "node:assert/strict";
import { average } from "../src/stats.js";

assert.equal(average([2, 4]), 3, "mean of 2 and 4");
assert.equal(average([5]), 5, "mean of one value");
assert.equal(average([-1, 1]), 0, "mean of opposite values");

console.log("stats checks passed");
