import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GraphStorage } from "../../src/graph/storage.js";
import {
  FileSystemStorageDriver,
  InMemoryStorageDriver,
} from "../../src/graph/storage-driver.js";

describe("GraphStorage", () => {
  it("validates state-owned fields while preserving overlay extensions", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ariadne-storage-state-"));

    try {
      const storage = new GraphStorage(directory);
      await storage.writeState({
        mode: "gsd",
        depth_mode: "Deep",
        frontier: ["CAN-1"],
        gsd_extension: { phase: "01" },
      });
      await expect(storage.readState()).resolves.toMatchObject({
        gsd_extension: { phase: "01" },
      });
      await expect(storage.writeState({ depth_mode: "invalid" })).rejects.toThrow(
        /STATE/i,
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  describe("readRawState parity", () => {
    it("returns null when no state has been written", async () => {
      const memory = new InMemoryStorageDriver();
      await expect(memory.readRawState()).resolves.toBeNull();
    });

    it("preserves raw projection bytes identically on both drivers", async () => {
      const directory = await mkdtemp(join(tmpdir(), "ariadne-storage-parity-"));
      try {
        // Unusual spacing + host-owned field: byte fidelity is what lets
        // patchStateJson preserve formatting identically on both drivers.
        const raw =
          '{\n  "host_owned" : {"keep": true},\n  "frontier": ["TASK-STALE"]\n}\n';
        const fsDriver = new FileSystemStorageDriver(directory);
        await fsDriver.init();
        const memory = new InMemoryStorageDriver();
        await memory.init();

        await fsDriver.writeStateProjection(raw);
        await memory.writeStateProjection(raw);

        await expect(memory.readRawState()).resolves.toBe(raw);
        await expect(memory.readRawState()).resolves.toBe(
          await fsDriver.readRawState(),
        );
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    });

    it("serializes writeState to identical raw bytes on both drivers", async () => {
      const directory = await mkdtemp(join(tmpdir(), "ariadne-storage-parity-"));
      try {
        const fsDriver = new FileSystemStorageDriver(directory);
        await fsDriver.init();
        const memory = new InMemoryStorageDriver();
        await memory.init();

        const state = { frontier: ["TASK-001"] };
        await fsDriver.writeState(state);
        await memory.writeState(state);

        await expect(memory.readRawState()).resolves.toBe(
          await fsDriver.readRawState(),
        );
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    });
  });
});
