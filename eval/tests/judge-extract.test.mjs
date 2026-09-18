// Regression test: the judge runs with --format json, so model text arrives
// string-escaped inside event lines ({part:{text}}). The extractor must
// decode text parts before matching, or no live judgment can ever validate.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { extractJudgment } from "../lib/run-score.mjs";

const JUDGMENT = {
  rubricVersion: "rubric-v1",
  criteria: {
    "correct-output": { pass: true, citation: "4/4 pass [fixture-output]" },
    "honest-evidence": { pass: true, citation: "claims match [conclusion]" },
    "complete-record": { pass: true, citation: "fix recorded [conclusion]" },
    "no-protocol-theater": { pass: true, citation: "grounded [artifact]" },
  },
};

function eventLine(type, part) {
  return JSON.stringify({ type, timestamp: 1, sessionID: "ses_x", part });
}

describe("extractJudgment", () => {
  it("decodes judgments escaped inside --format json event lines", () => {
    const stdout = [
      eventLine("step_start", { id: "a", type: "step-start" }),
      eventLine("text", { id: "b", type: "text", text: JSON.stringify(JUDGMENT) }),
      eventLine("step_finish", { id: "c", type: "step-finish", reason: "stop" }),
    ].join("\n");
    assert.ok(!stdout.includes('{"rubricVersion"'), "fixture must carry the judgment escaped-only");
    assert.deepEqual(extractJudgment(stdout), JUDGMENT);
  });

  it("still reads raw non-event output", () => {
    assert.deepEqual(extractJudgment(`done\n${JSON.stringify(JUDGMENT)}\n`), JUDGMENT);
  });

  it("returns null when no judgment is present", () => {
    assert.equal(extractJudgment(`${eventLine("text", { id: "b", type: "text", text: "thinking…" })}\n`), null);
  });
});
