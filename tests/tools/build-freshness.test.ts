import { mkdtempSync, mkdirSync, rmSync, writeFileSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { assertDistFresh } from "../../scripts/lib/build-freshness.mjs";

const roots: string[] = [];

function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), "ariadne-build-freshness-"));
  roots.push(root);
  mkdirSync(join(root, "src"), { recursive: true });
  mkdirSync(join(root, "dist"), { recursive: true });
  writeFileSync(join(root, "src", "index.ts"), "export const value = 1;\n");
  writeFileSync(join(root, "tsconfig.build.json"), "{}\n");
  writeFileSync(join(root, "dist", "index.js"), "export const value = 1;\n");
  return root;
}

function setMtime(path: string, seconds: number): void {
  utimesSync(path, seconds, seconds);
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("build freshness guard", () => {
  it("allows a distribution newer than every source input", () => {
    const root = fixture();
    setMtime(join(root, "src", "index.ts"), 1000);
    setMtime(join(root, "tsconfig.build.json"), 1000);
    setMtime(join(root, "dist", "index.js"), 2000);
    expect(() => assertDistFresh({ repoRoot: root })).not.toThrow();
  });

  it("rejects source newer than the compiled distribution", () => {
    const root = fixture();
    setMtime(join(root, "src", "index.ts"), 3000);
    setMtime(join(root, "dist", "index.js"), 2000);
    expect(() => assertDistFresh({ repoRoot: root })).toThrow(/stale.*npm run build/);
  });

  it("rejects a missing distribution", () => {
    const root = fixture();
    rmSync(join(root, "dist"), { recursive: true, force: true });
    expect(() => assertDistFresh({ repoRoot: root })).toThrow(/missing.*npm run build/);
  });
});
