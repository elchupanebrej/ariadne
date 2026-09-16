import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { parseUsageEvents, readUsageDb, summarizeUsage } from "../lib/attempt.mjs";

const EVENTS = [
  JSON.stringify({
    type: "message.updated",
    properties: {
      info: {
        role: "assistant",
        modelID: "deepseek-v4.1-flash",
        providerID: "opencode-go",
        variant: "high",
        tokens: { input: 100, output: 10, reasoning: 5, cache: { read: 0, write: 0 } },
        cost: 0.0001,
        finish: "stop",
      },
    },
  }),
  JSON.stringify({
    type: "message.updated",
    properties: {
      info: {
        role: "assistant",
        modelID: "deepseek-v4.1-flash",
        providerID: "opencode-go",
        variant: "high",
        tokens: { input: 50, output: 5, reasoning: 2, cache: { read: 120, write: 0 } },
        cost: 0.00005,
        finish: "stop",
      },
    },
  }),
].join("\n");

describe("parseUsageEvents", () => {
  it("sums assistant tokens and cost without double-counting messages", () => {
    const messages = parseUsageEvents(`${EVENTS}\nnot json\n`);
    assert.equal(messages.length, 2);
    const total = summarizeUsage(messages);
    assert.equal(total.input, 150);
    assert.equal(total.output, 15);
    assert.equal(total.reasoning, 7);
    assert.equal(total.cacheRead, 120);
    assert.ok(Math.abs(total.cost - 0.00015) < 1e-12);
    assert.equal(total.modelID, "deepseek-v4.1-flash");
    assert.equal(total.variant, "high");
  });

  it("marks absent telemetry as missing, never zero", () => {
    const total = summarizeUsage([]);
    assert.equal(total.status, "missing");
  });
});

describe("readUsageDb", () => {
  it("reads only whitelisted message columns from a real database", () => {
    const dir = mkdtempSync(join(tmpdir(), "eval-usage-test-"));
    const dbPath = join(dir, "opencode.db");
    const db = new DatabaseSync(dbPath);
    db.exec("CREATE TABLE message (id TEXT PRIMARY KEY, data TEXT)");
    db.exec("CREATE TABLE account (id TEXT PRIMARY KEY, token TEXT)");
    const secret = "sk-live-should-never-appear";
    db.prepare("INSERT INTO account VALUES (?, ?)").run("a1", secret);
    db.prepare("INSERT INTO message VALUES (?, ?)").run(
      "m1",
      JSON.stringify({
        role: "assistant",
        agent: "build",
        modelID: "glm-5.3",
        providerID: "opencode-go",
        password: "hunter2",
        tokens: { input: 7, output: 3, reasoning: 1, cache: { read: 0, write: 0 } },
        cost: 0.001,
        time: { created: 1 },
        finish: "stop",
      }),
    );
    db.close();
    const messages = readUsageDb(dbPath);
    assert.equal(messages.length, 1);
    const text = JSON.stringify(messages);
    assert.ok(!text.includes(secret));
    assert.ok(!text.includes("hunter2"));
    assert.equal(messages[0].modelID, "glm-5.3");
    assert.equal(summarizeUsage(messages).input, 7);
  });

  it("returns missing when the database is absent", () => {
    assert.deepEqual(readUsageDb(join(tmpdir(), "eval-no-such-db.sqlite")), []);
  });
});
