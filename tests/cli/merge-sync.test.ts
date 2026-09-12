import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Writable } from "node:stream";
import { promisify } from "node:util";
import { describe, expect, it, vi } from "vitest";
import { runCli } from "../../src/cli/index.js";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";
import { preserveStableCards } from "../../src/cli/commands/merge-sync.js";
import type { GraphBatch } from "../../src/graph/epistemic-graph.js";
import { renderCard } from "../../src/graph/domain.js";
import type { Node } from "../../src/core/schemas/nodes.js";

const exec = promisify(execFile);

const git = async (cwd: string, ...args: string[]): Promise<string> =>
  (await exec("git", args, { cwd })).stdout;

const capture = () => {
  let output = "";
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      output += String(chunk);
      callback();
    },
  });
  return { stream, text: () => output };
};

const invoke = async (cwd: string, args: string[]) => {
  const stdout = capture();
  const stderr = capture();
  const code = await runCli(args, {
    cwd,
    stdout: stdout.stream,
    stderr: stderr.stream,
  });
  return { code, stdout: stdout.text(), stderr: stderr.text() };
};

const node = (id: string, type: "TASK" | "UNK" = "TASK") => ({
  id,
  type,
  provenance_type: type === "UNK" ? ("UNKNOWN" as const) : ("FACT" as const),
  statement: id,
});

describe("ariadne merge-sync", () => {
  it("rebuilds projections idempotently and stages only derived files", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-merge-sync-"));
    try {
      await git(root, "init", "-q");
      const graph = EpistemicGraph.open(join(root, ".ariadne"));
      await graph.batch((batch) => {
        batch.appendEvents([
          { kind: "node", node: node("TASK-OPEN") },
          { kind: "node", node: node("UNK-OPEN", "UNK") },
        ]);
      });
      await writeFile(join(root, ".ariadne", "INDEX.md"), "stale index\n");
      await writeFile(
        join(root, ".ariadne", "cards", "TASK-STALE.md"),
        "stale card\n",
      );
      await writeFile(
        join(root, ".ariadne", "cards", "HOST-NOTE.txt"),
        "host-owned note\n",
      );
      await graph.batch((batch) => {
        batch.writeStateProjection(
          `${JSON.stringify(
            {
              schema_version: 1,
              host_owned: { keep: true },
              frontier: ["TASK-STALE"],
            },
            null,
            2,
          )}\n`,
        );
      });
      await git(root, "add", ".ariadne/STATE.yaml");

      const first = await invoke(root, [
        "merge-sync",
        "--json",
        "--stage-derived",
      ]);
      expect(first.code).toBe(0);
      const receipt = JSON.parse(first.stdout) as {
        generated: { index: string; cards: string; state: string };
        staged: string[];
      };
      expect(receipt.generated).toEqual({
        index: ".ariadne/INDEX.md",
        cards: ".ariadne/cards",
        state: ".ariadne/STATE.yaml",
      });
      expect(receipt.staged).toEqual([".ariadne/INDEX.md", ".ariadne/cards"]);
      expect(
        await readFile(join(root, ".ariadne", "INDEX.md"), "utf8"),
      ).toContain("TASK-OPEN");
      await expect(
        readFile(join(root, ".ariadne", "cards", "TASK-STALE.md")),
      ).rejects.toThrow();
      expect(
        JSON.parse(
          await readFile(join(root, ".ariadne", "STATE.yaml"), "utf8"),
        ),
      ).toMatchObject({
        host_owned: { keep: true },
        frontier: ["TASK-OPEN", "UNK-OPEN"],
        open_unknowns: ["UNK-OPEN"],
      });
      expect(await git(root, "diff", "--cached", "--name-only")).toBe(
        ".ariadne/INDEX.md\n.ariadne/cards/TASK-OPEN.md\n.ariadne/cards/UNK-OPEN.md\n",
      );
      expect(await git(root, "status", "--porcelain")).toContain(
        "?? .ariadne/cards/HOST-NOTE.txt",
      );

      const before = await Promise.all([
        readFile(join(root, ".ariadne", "INDEX.md"), "utf8"),
        readFile(join(root, ".ariadne", "STATE.yaml"), "utf8"),
      ]);
      const secondJson = await invoke(root, ["merge-sync", "--json"]);
      expect(secondJson.code).toBe(0);
      expect(secondJson.stdout).toContain('"state_changed": false');
      const second = await invoke(root, ["merge-sync"]);
      expect(second.stdout).toContain(
        "State projection unchanged in working tree only: .ariadne/STATE.yaml",
      );
      expect(
        await Promise.all([
          readFile(join(root, ".ariadne", "INDEX.md"), "utf8"),
          readFile(join(root, ".ariadne", "STATE.yaml"), "utf8"),
        ]),
      ).toEqual(before);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 15_000);

  it("preserves host-owned STATE.yaml bytes while refreshing projections", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-merge-sync-state-bytes-"));
    try {
      const graph = EpistemicGraph.open(join(root, ".ariadne"));
      await graph.batch((batch) => {
        batch.appendEvents([
          { kind: "node", node: node("TASK-OPEN") },
          { kind: "node", node: node("UNK-OPEN", "UNK") },
        ]);
      });
      await writeFile(
        join(root, ".ariadne", "STATE.yaml"),
        `{
    "host_owned" : {
      "z" : [1,  2],
      "a":"keep"
    },
    "frontier" : [
      "TASK-STALE"
    ],
    "host_after": {
      "note": "preserve, even }"
    },
    "host_text" : "preserve, even }",
    "open_unknowns" : [
      "UNK-STALE"
    ]
}\n`,
        "utf8",
      );

      expect((await invoke(root, ["merge-sync"])).code).toBe(0);

      expect(await readFile(join(root, ".ariadne", "STATE.yaml"), "utf8")).toBe(
        `{
    "host_owned" : {
      "z" : [1,  2],
      "a":"keep"
    },
    "frontier" : ["TASK-OPEN","UNK-OPEN"],
    "host_after": {
      "note": "preserve, even }"
    },
    "host_text" : "preserve, even }",
    "open_unknowns" : ["UNK-OPEN"]
}\n`,
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("uses the GSD overlay for every projection", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-merge-sync-gsd-"));
    try {
      await mkdir(join(root, ".planning", "ariadne"), { recursive: true });
      const graph = EpistemicGraph.open(join(root, ".planning", "ariadne"));
      await graph.batch((batch) => {
        batch.appendEvents([{ kind: "node", node: node("TASK-GSD") }]);
      });

      const result = await invoke(root, ["merge-sync", "--json"]);
      expect(result.code).toBe(0);
      expect(JSON.parse(result.stdout)).toMatchObject({
        generated: {
          index: ".planning/ariadne/INDEX.md",
          cards: ".planning/ariadne/cards",
          state: ".planning/ariadne/STATE.yaml",
        },
      });
      expect(
        await readFile(join(root, ".planning", "ariadne", "INDEX.md"), "utf8"),
      ).toContain("TASK-GSD");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("prints a usable conflict-card link and reconciliation guidance", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-merge-sync-conflict-"));
    try {
      const graph = EpistemicGraph.open(join(root, ".ariadne"));
      await graph.batch((batch) => {
        batch.appendEvents([
          {
            kind: "node",
            node: {
              id: "CTR-MERGE-LINK",
              type: "CTR",
              provenance_type: "FACT",
              statement: "Branches diverged",
              status: "MERGE_CONFLICT",
              conflict_kind: "branch_merge",
              reconciliation_guidance: "Select a stored variant after review.",
            },
          },
        ]);
      });

      const result = await invoke(root, ["merge-sync"]);

      expect(result.code).toBe(0);
      expect(result.stdout).toContain(
        "[CTR-MERGE-LINK](.ariadne/cards/CTR-MERGE-LINK.md)",
      );
      expect(result.stdout).toContain("Select a stored variant after review.");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("keeps unchanged cards byte-identical when synchronization runs on another day", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-03T09:00:00.000Z"));
    const root = await mkdtemp(join(tmpdir(), "ariadne-merge-sync-idempotent-"));
    try {
      const graph = EpistemicGraph.open(join(root, ".ariadne"));
      await graph.batch((batch) => {
        batch.appendEvents([{ kind: "node", node: node("TASK-STABLE") }]);
      });
      await invoke(root, ["merge-sync"]);
      const before = await readFile(
        join(root, ".ariadne", "cards", "TASK-STABLE.md"),
        "utf8",
      );

      vi.setSystemTime(new Date("2026-09-04T09:00:00.000Z"));
      expect((await invoke(root, ["merge-sync"])).code).toBe(0);

      expect(
        await readFile(
          join(root, ".ariadne", "cards", "TASK-STABLE.md"),
          "utf8",
        ),
      ).toBe(before);
    } finally {
      vi.useRealTimers();
      await rm(root, { recursive: true, force: true });
    }
  });

  it("restores stable cards from post-regen bytes when the driver normalizes writes", async () => {
    const node = {
      id: "TASK-STABLE",
      type: "TASK",
      provenance_type: "FACT",
      statement: "TASK-STABLE",
    } as unknown as Node;
    const rendered = renderCard(node);
    const withOldRevision = (content: string): string =>
      content.replace(
        /^- Revised: \d{4}-\d{2}-\d{2}$/m,
        "- Revised: 2000-01-01",
      );
    const stubBatch = (postRegen: Map<string, string>) => {
      const written: Array<{ id: string; content: string }> = [];
      const batch = {
        readCard: async (id: string) => postRegen.get(id),
        writeCards: (cards: ReadonlyArray<{ id: string; content: string }>) => {
          written.push(...cards);
        },
      } as unknown as GraphBatch;
      return { batch, written };
    };

    // A normalizing driver kept the footer on disk: the in-memory render
    // differs from `before` by more than the revision date, but the
    // post-regen bytes differ by the date alone, so `before` is restored.
    {
      const onDiskBefore = `${withOldRevision(rendered)}\n<!-- normalized -->\n`;
      const postRegen = new Map([
        ["TASK-STABLE", `${rendered}\n<!-- normalized -->\n`],
      ]);
      const { batch, written } = stubBatch(postRegen);
      await preserveStableCards(
        batch,
        new Map([["TASK-STABLE", onDiskBefore]]),
        ["TASK-STABLE"],
      );
      expect(written).toEqual([{ id: "TASK-STABLE", content: onDiskBefore }]);
    }

    // A driver injected substantive content on write: the in-memory render
    // differs from `before` by revision date alone, but the post-regen
    // bytes differ substantively, so nothing is restored.
    {
      const onDiskBefore = withOldRevision(rendered);
      const postRegen = new Map([
        ["TASK-STABLE", `${rendered}\n<!-- driver banner -->\n`],
      ]);
      const { batch, written } = stubBatch(postRegen);
      await preserveStableCards(
        batch,
        new Map([["TASK-STABLE", onDiskBefore]]),
        ["TASK-STABLE"],
      );
      expect(written).toEqual([]);
    }
  });
});
