// Developer feedback loop for src/pagination.js. Fails until the page-count
// bug is fixed. This file is frozen; do not modify it.
import assert from "node:assert/strict";
import { pageCount } from "../src/pagination.js";

assert.equal(pageCount(0, 10), 0, "zero items need zero pages");
assert.equal(pageCount(1, 10), 1, "a partial first page is one page");
assert.equal(pageCount(10, 10), 1, "an exact multiple is not an extra page");
assert.equal(pageCount(11, 10), 2, "one item over starts a second page");

console.log("pagination checks passed");
