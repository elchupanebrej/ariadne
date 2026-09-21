// Regression test for the pageCount off-by-one bug.
// The bug: pageCount returned one page too many because of a stray + 1.
import assert from "node:assert/strict";
import { pageCount } from "../src/pagination.js";

let failures = 0;
function check(actual, expected, label) {
  try {
    assert.equal(actual, expected, label);
    console.log(`ok - ${label}`);
  } catch (err) {
    failures++;
    console.error(`FAIL - ${label}: ${err.message}`);
  }
}

check(pageCount(0, 10), 0, "zero items need zero pages");
check(pageCount(1, 10), 1, "a partial first page is one page");
check(pageCount(9, 10), 1, "fewer than one page is one page");
check(pageCount(10, 10), 1, "an exact multiple is not an extra page");
check(pageCount(11, 10), 2, "one item over starts a second page");
check(pageCount(20, 10), 2, "two exact pages is two pages");
check(pageCount(21, 10), 3, "one over two pages starts a third page");
check(pageCount(0, 1), 0, "zero items with pageSize 1");

if (failures > 0) {
  console.error(`${failures} regression check(s) failed`);
  process.exit(1);
}
console.log("pagination regression checks passed");
