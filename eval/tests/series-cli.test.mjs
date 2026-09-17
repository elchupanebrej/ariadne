import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

const REPO = "/mnt/c/Users/bulky/Projects/ariadne";
const RUN = join(REPO, "eval/run.sh");
const ID = `dev-cli-test-${process.pid}`;

function cli(...args) {
  const ran = spawnSync("bash", [RUN, ...args], { encoding: "utf8", timeout: 600000 });
  return { status: ran.status, out: `${ran.stdout}\n${ran.stderr}` };
}

function seriesJson() {
  return JSON.parse(readFileSync(join(REPO, "eval/series", ID, "series.json"), "utf8"));
}

describe("series CLI (public operations, offline, $0)", () => {
  it("runs, interrupts, resumes, and never repeats completed attempts", { timeout: 590000 }, () => {
    try {
      rmSync(join(REPO, "eval/series", ID), { recursive: true, force: true });
      const created = cli("series-create", "--id", ID, "--label", "dev-cli-test", "--cases", "dev", "--reps", "1");
      assert.equal(created.status, 0, created.out);
      assert.match(created.out, /SERIES-CREATED dev-cli-test-\d+ entries=4/);

      const hashBefore = seriesJson().scheduleHash;
      const partial = cli("series-run", "--id", ID, "--max-entries", "2");
      assert.equal(partial.status, 0, partial.out);
      assert.match(partial.out, /"agent-failure":2/);
      assert.match(partial.out, /"unexecuted":2/);
      assert.match(partial.out, /remaining: 2/);
      assert.match(partial.out, /missing-cost/);

      const mid = seriesJson();
      assert.equal(mid.scheduleHash, hashBefore);
      const attemptsAfterPartial = JSON.stringify(
        Object.values(mid.entries).map((e) => e.attempts.length),
      );

      const resumed = cli("series-run", "--id", ID);
      assert.equal(resumed.status, 0, resumed.out);
      assert.match(resumed.out, /"agent-failure":4/);
      assert.match(resumed.out, /remaining: 0/);

      const done = seriesJson();
      assert.equal(done.scheduleHash, hashBefore);
      assert.deepEqual(
        Object.values(done.entries).map((e) => e.attempts.length),
        JSON.parse(attemptsAfterPartial).map((n, i) => (i < 2 ? n : n + 1)),
      );

      // A further resume executes nothing new: identical records, same spend.
      const repeat = cli("series-run", "--id", ID);
      assert.equal(repeat.status, 0, repeat.out);
      const again = seriesJson();
      assert.deepEqual(
        Object.values(again.entries).map((e) => e.attempts.length),
        Object.values(done.entries).map((e) => e.attempts.length),
      );
      assert.equal(again.totals.costObserved, done.totals.costObserved);

      const status = cli("series-status", "--id", ID);
      assert.equal(status.status, 0, status.out);
      assert.match(status.out, /counts:/);
      assert.match(status.out, /client accounting/);
      assert.ok(existsSync(join(REPO, "eval/series", ID, "status.json")));
      // Every entry retained its staged workspace and frozen records.
      for (const entry of done.schedule) {
        assert.ok(existsSync(join(REPO, "eval/series", ID, "attempts", entry.attemptId, "records", "freeze.json")));
      }
    } finally {
      rmSync(join(REPO, "eval/series", ID), { recursive: true, force: true });
    }
  });
});
