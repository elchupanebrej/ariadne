import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { NODE_TYPES, NodeSchemas, NodeSchema } from "../../../src/core/schemas/nodes.js";

const repoRoot = resolve(fileURLToPath(new URL("../../..", import.meta.url)));

const listSourceFiles = (directory: string): string[] => {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "graphify-out") continue;
      files.push(...listSourceFiles(path));
    } else if (entry.isFile() && path.endsWith(".ts")) {
      files.push(path);
    }
  }
  return files;
};

describe("node types single source of truth (ticket 03)", () => {
  it("has no hand-written node-types module", () => {
    expect(existsSync(join(repoRoot, "src/core/types/nodes.ts"))).toBe(false);
  });

  it("has no importers of the hand-written layer", () => {
    const violations: string[] = [];
    for (const root of ["src", "tests", "scripts"].map((dir) => join(repoRoot, dir))) {
      if (!existsSync(root)) continue;
      for (const file of listSourceFiles(root)) {
        if (file.endsWith("node-types-source-of-truth.test.ts")) continue;
        const content = readFileSync(file, "utf8");
        if (content.includes("core/types/nodes")) {
          violations.push(relative(repoRoot, file));
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("covers every node type with a canonical schema", () => {
    expect(new Set(Object.keys(NodeSchemas))).toEqual(new Set(NODE_TYPES));
    for (const type of NODE_TYPES) {
      const parsed = NodeSchemas[type].safeParse({
        id: `${type}-001`,
        type,
        provenance_type: "PROPOSED",
        statement: "single source check",
        ...(type === "TRANS"
          ? {
              target_mechanism_ref: "CAN-001",
              retirement_predicate: "legacy path is unused",
              expiration_deadline: "2099-01-01",
              cleanup_verification_test: "npm test -- cleanup",
              owner: "platform",
              lifecycle_state: "PROPOSED",
            }
          : {}),
      });
      expect(parsed.success).toBe(true);
    }
  });

  it("exposes the discriminated union over the same types", () => {
    const options = NodeSchema.options.map((option) => option.shape.type.value);
    expect(new Set(options)).toEqual(new Set(NODE_TYPES));
  });
});
