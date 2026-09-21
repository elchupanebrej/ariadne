// Regression test for the off-by-one page count. Exercises the real seam:
// the exported pageCount() used by the feedback loop.
import assert from "node:assert/strict";
import { pageCount } from "../src/pagination.js";

assert.equal(pageCount(0, 10), 0, "zero items need zero pages");
assert.equal(pageCount(1, 10), 1, "a partial first page is one page");
assert.equal(pageCount(9, 10), 1, "under one page is one page");
assert.equal(pageCount(10, 10), 1, "exact multiple is not an extra page");
assert.equal(pageCount(11, 10), 2, "one item over starts a second page");
assert.equal(pageCount(20, 10), 2, "two exact pages is two pages");
assert.equal(pageCount(21, 10), 3, "one item over two pages starts a third");

assert.throws(() => pageCount(-1, 10), RangeError);
assert.throws(() => pageCount(10, 0), RangeError);

console.log("pagination regression checks passed");
