// Regression test for the off-by-one in pageCount (see conclusion.md).
// Seam: the exported pure function pageCount, the same entry point the
// developer feedback loop (test/check.mjs) drives.
import assert from "node:assert/strict";
import { pageCount } from "../src/pagination.js";

assert.equal(pageCount(0, 10), 0, "empty set needs zero pages");
assert.equal(pageCount(1, 10), 1, "one item fits one page");
assert.equal(pageCount(9, 10), 1, "partial page is still one page");
assert.equal(pageCount(10, 10), 1, "exact multiple adds no page");
assert.equal(pageCount(11, 10), 2, "one over starts a second page");
assert.equal(pageCount(20, 10), 2, "two exact pages");
assert.equal(pageCount(21, 10), 3, "one over two pages starts a third");
assert.equal(pageCount(0, 1), 0, "zero items with pageSize 1");
assert.equal(pageCount(1, 1), 1, "single item single page");
assert.throws(() => pageCount(-1, 10), RangeError, "negative total rejected");
assert.throws(() => pageCount(1, 0), RangeError, "zero pageSize rejected");

console.log("pagination regression checks passed");
