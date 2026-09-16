import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildJailArgs, runJailed } from "../lib/attempt.mjs";

const BWRAP = "/usr/bin/bwrap";

describe("bubblewrap jail", () => {
  it("reads bound files but cannot see unbound evaluator paths", () => {
    const bound = mkdtempSync(join(tmpdir(), "eval-jail-ws-"));
    const outside = mkdtempSync(join(tmpdir(), "eval-jail-eval-"));
    const fixture = join(bound, "fixture.txt");
    const evaluator = join(outside, "evaluator-canary.txt");
    writeFileSync(fixture, "VISIBLE_FIXTURE\n");
    writeFileSync(evaluator, "EVALUATOR_SECRET\n");
    const base = buildJailArgs({
      bwrap: BWRAP,
      roBinds: [[bound, "/tmp/ws"]],
      chdir: "/",
      command: ["cat", "/tmp/ws/fixture.txt"],
    });
    const seen = runJailed(base, { timeoutMs: 15000 });
    assert.equal(seen.exit, 0);
    assert.match(seen.stdout, /VISIBLE_FIXTURE/);

    const hidden = buildJailArgs({
      bwrap: BWRAP,
      roBinds: [[bound, "/tmp/ws"]],
      chdir: "/",
      command: ["cat", evaluator],
    });
    assert.ok(
      !hidden.some((arg, i) => (arg === "--bind" || arg === "--ro-bind") && hidden[i + 1] === outside),
      "evaluator directory must never be a bind source",
    );
    const missed = runJailed(hidden, { timeoutMs: 15000 });
    assert.notEqual(missed.exit, 0);
  });

  it("reaches no network destination with --unshare-net", () => {
    const args = buildJailArgs({
      bwrap: BWRAP,
      unshareNet: true,
      roBinds: [[process.execPath, "/opt/node/bin/node"]],
      tmpfs: ["/opt"],
      chdir: "/",
      command: [
        "/opt/node/bin/node",
        "-e",
        "require('net').connect(443, '93.184.216.34').on('connect', () => { console.log('CONNECTED'); process.exit(0); }).on('error', (e) => { console.log('REFUSED:' + e.code); process.exit(1); })",
      ],
    });
    const probe = runJailed(args, {
      env: { PATH: "/opt/node/bin:/usr/bin:/bin" },
      timeoutMs: 15000,
    });
    assert.notEqual(probe.exit, 0);
    assert.match(probe.stdout, /REFUSED/);
    assert.doesNotMatch(probe.stdout, /CONNECTED/);
  });

  it("passes only an explicit environment, never the operator shell", () => {
    process.env.EVAL_JAIL_LEAK_TEST = "operator-secret";
    const args = buildJailArgs({
      bwrap: BWRAP,
      chdir: "/",
      command: ["bash", "-c", "echo \"leak=[${EVAL_JAIL_LEAK_TEST-unset}]\""],
    });
    const probe = runJailed(args, { env: { PATH: "/usr/bin:/bin" }, timeoutMs: 15000 });
    assert.equal(probe.exit, 0);
    assert.match(probe.stdout, /leak=\[unset\]/);
    delete process.env.EVAL_JAIL_LEAK_TEST;
  });
});
