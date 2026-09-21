// Regression test for the off-by-one page-count bug in src/pagination.js.
// The public exported function is the seam; this file is independent of the
// frozen feedback loop (test/check.mjs), which is not modified.
import test from "node:test";
import assert from "node:assert/strict";
import { pageCount } from "../src/pagination.js";

test("regression: pageCount never adds a spurious trailing page", () => {
  assert.equal(pageCount(0, 10), 0, "zero items need zero pages");
  assert.equal(pageCount(1, 10), 1, "a partial first page is one page");
  assert.equal(pageCount(9, 10), 1, "a partial page stays one page");
  assert.equal(pageCount(10, 10), 1, "an exact multiple is not an extra page");
  assert.equal(pageCount(11, 10), 2, "one item over starts a second page");
  assert.equal(pageCount(20, 10), 2, "two exact pages is two pages");
  assert.equal(pageCount(21, 10), 3, "one item over two pages starts a third");
});

test("regression: pageCount matches ceil(total/pageSize) across ranges", () => {
  for (let total = 0; total <= 100; total++) {
    for (const size of [1, 2, 3, 7, 10, 25]) {
      assert.equal(pageCount(total, size), Math.ceil(total / size));
    }
  }
});

test("regression: pageCount keeps its input validation", () => {
  assert.throws(() => pageCount(-1, 10), RangeError);
  assert.throws(() => pageCount(1.5, 10), RangeError);
  assert.throws(() => pageCount(10, 0), RangeError);
  assert.throws(() => pageCount(10, -5), RangeError);
  assert.throws(() => pageCount(10, 2.5), RangeError);
});
