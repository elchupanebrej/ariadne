import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkTree, hashFile, hashTree } from "../lib/freeze.mjs";

const scratch = () => mkdtempSync(join(tmpdir(), "eval-freeze-test-"));

describe("hashFile", () => {
  it("matches the well-known sha256 of empty input", () => {
    const dir = scratch();
    const file = join(dir, "empty.txt");
    writeFileSync(file, "");
    assert.equal(
      hashFile(file),
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
  });
});

describe("hashTree", () => {
  it("is deterministic and detects content drift", () => {
    const dir = scratch();
    writeFileSync(join(dir, "a.txt"), "alpha\n");
    mkdirSync(join(dir, "sub"));
    writeFileSync(join(dir, "sub", "b.txt"), "beta\n");
    const first = hashTree(dir);
    const second = hashTree(dir);
    assert.deepEqual(first, second);
    assert.equal(Object.keys(first.files).length, 2);

    writeFileSync(join(dir, "sub", "b.txt"), "beta-changed\n");
    const drifted = hashTree(dir);
    assert.notEqual(drifted.root, first.root);
    const report = checkTree(dir, first);
    assert.equal(report.ok, false);
    assert.deepEqual(report.mismatches, ["sub/b.txt"]);
  });

  it("reports missing and extra files", () => {
    const dir = scratch();
    writeFileSync(join(dir, "keep.txt"), "keep\n");
    const frozen = hashTree(dir);
    writeFileSync(join(dir, "extra.txt"), "extra\n");
    const report = checkTree(dir, frozen);
    assert.equal(report.ok, false);
    assert.ok(report.mismatches.includes("extra.txt (extra)"));
  });
});
