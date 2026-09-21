// Regression: a retried entry's usable evidence lives in its --retryN dir,
// which can be the only retained dir after a crash. Packets, judgments, and
// report links must resolve the executed attempt, not only the frozen base id.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { retainedAttemptDir } from "../lib/run-score.mjs";

function attempt(root, id, { manifest = true } = {}) {
  const records = join(root, id, "records");
  mkdirSync(records, { recursive: true });
  if (manifest) writeFileSync(join(records, "manifest.json"), "{}");
  return id;
}

describe("retainedAttemptDir", () => {
  it("prefers the latest retry dir that carries a manifest", () => {
    const root = mkdtempSync(join(tmpdir(), "eval-links-"));
    const base = attempt(root, "s--case-r1--ariadne");
    const retry = attempt(root, `${base}--retry1`);
    const est = { attempts: [{ attemptId: base }, { attemptId: retry }] };
    assert.equal(retainedAttemptDir(root, { attemptId: base }, est), join(root, retry));
  });

  it("skips retry dirs with no retained manifest and falls back to the base", () => {
    const root = mkdtempSync(join(tmpdir(), "eval-links-"));
    const base = attempt(root, "s--case-r1--ariadne");
    attempt(root, `${base}--retry1`, { manifest: false });
    const est = { attempts: [{ attemptId: base }, { attemptId: `${base}--retry1` }] };
    assert.equal(retainedAttemptDir(root, { attemptId: base }, est), join(root, base));
  });

  it("returns null when nothing was retained", () => {
    const root = mkdtempSync(join(tmpdir(), "eval-links-"));
    assert.equal(retainedAttemptDir(root, { attemptId: "s--case-r1--baseline" }, { attempts: [] }), null);
  });
});
