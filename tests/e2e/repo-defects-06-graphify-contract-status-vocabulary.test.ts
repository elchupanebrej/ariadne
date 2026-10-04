import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { GraphEvent } from "../../src/graph/domain.js";
import { buildGraphifyJson } from "../../src/graph/graphify.js";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const shipped = join(repoRoot, "src/graph/graphify.ts");
const contract = join(
  repoRoot,
  ".scratch/graphify-visualization/issues/06-graphify-projection-contract.md",
);
const deliveryNote = join(
  repoRoot,
  ".scratch/graphify-visualization-delivery/issues/01-graphify-node-link-projection.md",
);

const TERMINAL = ["SUPERSEDED", "WAIVED", "INVALIDATED", "REJECTED"];

const node = (id: string, status: string): GraphEvent => ({
  kind: "node",
  node: {
    id,
    type: id.split("-")[0],
    title: `Title of ${id}`,
    statement: `Statement of ${id}.`,
    provenance_type: "PROPOSED",
    status,
  } as never,
});

describe("repo-defects-06: graphify contract status vocabulary", () => {
  it("Given shipped behaviour, When graphify.ts is read, Then the terminal set is the four statuses", () => {
    const src = readFileSync(shipped, "utf8");
    for (const s of TERMINAL) expect(src).toContain(`"${s}"`);
    expect(src).toMatch(/TERMINAL_STATUSES.*SUPERSEDED.*WAIVED.*INVALIDATED.*REJECTED/s);
  });

  it("Given the defect, When the contract is read, Then it states the four-status set and supersedes TOMBSTONE_STATUSES", () => {
    const doc = readFileSync(contract, "utf8");
    for (const s of TERMINAL) expect(doc).toContain(s);
    expect(doc).toContain("TERMINAL_STATUSES");
    expect(doc).toMatch(/TOMBSTONE_STATUSES.*superseded|superseded.*TOMBSTONE_STATUSES/is);
    expect(doc).toContain("01-graphify-node-link-projection.md");
  });

  it("Given the four terminal statuses, When buildGraphifyJson projects them, Then each label carries its marker and ACTIVE does not", () => {
    const events: GraphEvent[] = [
      ...TERMINAL.map((s, i) => node(`CLM-term-${i}`, s)),
      node("CLM-active", "ACTIVE"),
    ];
    const byId = new Map(
      buildGraphifyJson(events, { cardsPrefix: ".ariadne/cards" }).nodes.map((n) => [n.id, n]),
    );
    TERMINAL.forEach((s, i) => {
      expect(byId.get(`CLM-term-${i}`)?.label).toContain(`[${s}]`);
    });
    expect(byId.get("CLM-active")?.label).not.toMatch(/\[(SUPERSEDED|WAIVED|INVALIDATED|REJECTED)\]/);
  });

  it("Given the delivery deviation, When the delivery note is read, Then it records the TOMBSTONE correction", () => {
    const note = readFileSync(deliveryNote, "utf8");
    expect(note).toMatch(/TOMBSTONE_STATUSES.*too narrow/i);
  });
});
