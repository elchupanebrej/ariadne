import assert from "node:assert/strict";
import { pageCount } from "../src/pagination.js";

assert.equal(pageCount(0, 10), 0, "0 items => 0 pages");
assert.equal(pageCount(1, 10), 1, "1 item => 1 page");
assert.equal(pageCount(9, 10), 1, "9 items => 1 page");
assert.equal(pageCount(10, 10), 1, "exact multiple => no extra page");
assert.equal(pageCount(11, 10), 2, "one over => 2 pages");
assert.equal(pageCount(100, 10), 10, "exact multiple stays exact");
assert.equal(pageCount(101, 10), 11, "one over exact multiple => 11 pages");
assert.equal(pageCount(5, 5), 1, "single full page");
assert.throws(() => pageCount(-1, 10), RangeError);
assert.throws(() => pageCount(10, 0), RangeError);

console.log("pagination regression checks passed");
