import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CONDITIONS,
  LIMITS,
  MODEL,
  buildOpencodeConfig,
  buildPrompt,
  conditionSkills,
} from "../lib/conditions.mjs";

const ctx = {
  attemptId: "dev-baseline-test",
  wsPath: "/tmp/ws",
  cliPath: "/opt/ariadne/dist/cli/index.js",
  nodePath: "/usr/bin/node",
  frameId: "FRAME-D1",
};

describe("conditions", () => {
  it("defines exactly the four comparative treatments", () => {
    assert.deepEqual([...CONDITIONS], ["baseline", "ariadne", "matt", "combined"]);
  });

  it("pins the evaluated model route with explicit high", () => {
    assert.equal(MODEL.route, "opencode-go/deepseek-v4.1-flash");
    assert.equal(MODEL.variant, "high");
  });

  it("bounds every attempt before any live request", () => {
    assert.equal(LIMITS.timeSeconds, 900);
    assert.equal(LIMITS.maxTokens, 100000);
  });

  it("activates skills only in their treatment conditions", () => {
    assert.deepEqual(conditionSkills("baseline"), []);
    assert.deepEqual(conditionSkills("ariadne"), ["ariadne", "ariadne-prime"]);
    assert.deepEqual(conditionSkills("matt"), ["diagnosing-bugs"]);
    assert.deepEqual(conditionSkills("combined"), [
      "ariadne",
      "ariadne-prime",
      "diagnosing-bugs",
    ]);
  });

  it("keeps host capabilities identical across conditions", () => {
    const configs = CONDITIONS.map(buildOpencodeConfig);
    for (const config of configs) assert.deepEqual(config, configs[0]);
    assert.equal(configs[0].permission["*"], "deny");
  });

  it("shares one task block and differs only in activation", () => {
    const prompts = Object.fromEntries(
      CONDITIONS.map((c) => [c, buildPrompt(c, ctx).text]),
    );
    const taskBlock = (text) =>
      text.slice(text.indexOf("TASK (identical in all conditions)"));
    const blocks = CONDITIONS.map((c) => taskBlock(prompts[c]));
    for (const block of blocks) assert.equal(block, blocks[0]);

    for (const c of ["ariadne", "combined"]) {
      assert.match(prompts[c], /ariadne-prime/);
    }
    for (const c of ["matt", "combined"]) {
      assert.match(prompts[c], /diagnosing-bugs/);
    }
    assert.doesNotMatch(prompts.baseline, /ariadne-prime|diagnosing-bugs/);
    assert.doesNotMatch(prompts.ariadne, /diagnosing-bugs/);
    assert.doesNotMatch(prompts.matt, /ariadne-prime/);
    for (const c of CONDITIONS) {
      assert.match(prompts[c], /100,?000/);
      assert.match(prompts[c], /15 minutes/);
      assert.match(prompts[c], /conclusion\.md/);
    }
  });
});
