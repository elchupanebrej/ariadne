import { describe, expect, it } from "vitest";
import {
  createDefaultFrameworkRegistry,
  type FrameworkSourceConfig,
} from "../../src/evolution-lab/index.js";

describe("FrameworkRegistry", () => {
  it("ships the ten canonical targets and accepts a new configuration without code changes", () => {
    const registry = createDefaultFrameworkRegistry();

    expect(registry.list().map((framework) => framework.framework_id)).toEqual([
      "fmk:mattpocock-skills",
      "fmk:backnotprop-pstack",
      "fmk:autogpt",
      "fmk:anthropic-computer-use",
      "fmk:openai-operator",
      "fmk:crewai",
      "fmk:langgraph",
      "fmk:semantic-kernel",
      "fmk:aider",
      "fmk:opencode",
    ]);
    expect(registry.list().slice(0, 2).every((entry) => entry.reference_role === "primary")).toBe(true);
    expect(registry.list().slice(2).every((entry) => entry.reference_role === "config-only")).toBe(true);

    const added: FrameworkSourceConfig = {
      framework_id: "fmk:custom-agent",
      name: "Custom Agent",
      slug: "custom-agent",
      description: "A caller-provided harness configuration.",
      repository_url: "https://example.test/custom-agent.git",
      default_ref: "main",
      adapter_type: "generic-declarative",
      discovery_patterns: ["agent/**/*.md"],
      exclude_patterns: [],
      max_file_size_bytes: 1024,
      tags: [],
      enabled: true,
      reference_role: "config-only",
    };

    registry.register(added);

    expect(registry.get("fmk:custom-agent")).toEqual(added);
    expect(registry.get("custom-agent")).toEqual(added);
    expect(registry.list()).toHaveLength(11);
    expect(() => registry.register(added)).toThrow(/unique|duplicate/i);
  });
});
