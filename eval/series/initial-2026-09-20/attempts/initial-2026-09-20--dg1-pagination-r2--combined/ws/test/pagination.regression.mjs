// Regression test for the page-count off-by-one in src/pagination.js.
// Run with: node test/pagination.regression.mjs
import assert from "node:assert/strict";
import { pageCount } from "../src/pagination.js";

// The original bug returned 1 for an empty result set (ceil(0/10) + 1).
assert.equal(pageCount(0, 10), 0, "zero items must yield zero pages");

// Non-multiple boundaries must not gain a phantom trailing page.
assert.equal(pageCount(1, 10), 1);
assert.equal(pageCount(9, 10), 1);
assert.equal(pageCount(10, 10), 1);
assert.equal(pageCount(11, 10), 2);
assert.equal(pageCount(20, 10), 2);
assert.equal(pageCount(21, 10), 3);

// pageSize === 1 and pageSize === totalItems boundaries.
assert.equal(pageCount(5, 1), 5);
assert.equal(pageCount(7, 7), 1);

console.log("pagination regression checks passed");
