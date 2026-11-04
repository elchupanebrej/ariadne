import { describe, expect, it } from "vitest";
import { mandatoryCasRefs, typedCasRefs } from "../../src/evolution-lab/composition/generation-seal.js";

const digest = (value: string): string => value.repeat(64).slice(0, 64);

function nested(depth: number, leaf: unknown): unknown {
  let value = leaf;
  for (let level = 0; level < depth; level += 1) value = { child: value };
  return value;
}

describe("CAS traversal predicates", () => {
  it("walks a deep object graph without recursion depth failures", () => {
    const target = digest("a");
    const value = nested(50_000, { result_ref: target });
    expect(typedCasRefs(value)).toEqual([target]);
  });

  it("collects typed refs in stable depth-first order", () => {
    const first = digest("a");
    const second = digest("b");
    const value = {
      first_ref: first,
      nested: [{ second_ref: second }, { receipt_ref: digest("c") }],
      ignored: "not-a-digest",
    };
    expect(typedCasRefs(value)).toEqual([first, second]);
  });

  it("collects mandatory collection refs from deeply nested arrays", () => {
    const first = digest("d");
    const second = digest("e");
    const value = nested(50_000, { output_artifact_hashes: [first, second] });
    expect(mandatoryCasRefs(value)).toEqual([first, second]);
  });
});
