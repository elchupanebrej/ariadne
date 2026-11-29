import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { runReplayCommand } from "../../src/metis/index.js";
import { compositionStorageRoot } from "./composition-fixtures.js";

const EVIDENCE_ROOT = resolve(process.cwd(), ".scratch/universal-agent-harness/evidence/34-live-roundtrip");

interface LiveRoundtripReplay {
  schema: "ariadne.live-roundtrip-replay/1";
  fixture_scope: "live-external-judgment";
  source_commits: Record<string, string>;
  judgment_files: Record<string, string>;
  expected: {
    manifest: {
      base: { tracked_file_count: number; chunk_count: number; remainder_slices: number };
      target: { tracked_file_count: number; chunk_count: number; remainder_slices: number };
    };
    canonical_components: {
      base_count: number;
      target_count: number;
      base_relationship_count: number;
      target_relationship_count: number;
    };
    semantic_basis: { base_successful: boolean; target_successful: boolean };
    semantic_core_and_extensions: {
      core_equivalences_count: number;
      base_extensions_count: number;
      target_extensions_count: number;
      shared_pool_count: number;
    };
    reconstruction: {
      base: { file_count: number; unit_count: number; remainder_slice_count: number; integrity: string };
      target: { file_count: number; unit_count: number; remainder_slice_count: number; integrity: string };
    };
    roundtrip: {
      complete: boolean;
      base_skill_count: number;
      target_skill_count: number;
      total_skills: number;
      equivalent_count: number;
      uncertain: number;
      negative: number;
    };
  };
}

describe("live pinned-snapshot round-trip replay (ticket 34)", () => {
  it("replays the saved live judgment set through the public CLI without a model", async () => {
    const replay = JSON.parse(await readFile(join(EVIDENCE_ROOT, "replay.json"), "utf8")) as LiveRoundtripReplay;
    expect(replay.schema).toBe("ariadne.live-roundtrip-replay/1");
    expect(replay.fixture_scope).toBe("live-external-judgment");
    expect(Object.values(replay.source_commits).sort()).toEqual([
      "49dd158d1076134a641b33efb035946536778336",
      "bb92a77741419a4ab5f06e711a283343f1ada0c3",
    ]);

    const outputDir = await mkdtemp(join(tmpdir(), "ariadne-live-roundtrip-"));
    try {
      const result = await runReplayCommand(
        [
          "--base", "mattpocock-skills",
          "--target", "superpowers",
          "--base-commit", replay.source_commits["fmk:mattpocock-skills"]!,
          "--target-commit", replay.source_commits["fmk:obra-superpowers"]!,
          "--judgments-dir", join(EVIDENCE_ROOT, "judgments"),
          "--out", outputDir,
          "--json",
        ],
        { cwd: process.cwd(), storageRoot: compositionStorageRoot() },
      );

      expect(result.stderr).toBe("");
      expect(result.exitCode).toBe(0);
      const envelope = JSON.parse(result.stdout.trim()) as {
        status: string;
        command: string;
        data: Record<string, any>;
        diagnostics: unknown[];
      };
      expect(envelope.status).toBe("success");
      expect(envelope.command).toBe("replay");
      expect(envelope.diagnostics).toEqual([]);

      const data = envelope.data;
      expect(data.manifest.base).toMatchObject(replay.expected.manifest.base);
      expect(data.manifest.target).toMatchObject(replay.expected.manifest.target);
      expect(data.canonical_components).toEqual(replay.expected.canonical_components);

      expect(data.semantic_basis.base.successful).toBe(replay.expected.semantic_basis.base_successful);
      expect(data.semantic_basis.target.successful).toBe(replay.expected.semantic_basis.target_successful);
      expect(data.semantic_basis.base.uncovered_chunk_ids).toEqual([]);
      expect(data.semantic_basis.target.uncovered_chunk_ids).toEqual([]);

      expect(data.semantic_core_and_extensions).toEqual(replay.expected.semantic_core_and_extensions);

      for (const role of ["base", "target"] as const) {
        const reconstruction = data.reconstruction[role];
        expect(reconstruction.file_count).toBe(replay.expected.reconstruction[role].file_count);
        expect(reconstruction.unit_count).toBe(replay.expected.reconstruction[role].unit_count);
        expect(reconstruction.remainder_slice_count).toBe(replay.expected.reconstruction[role].remainder_slice_count);
        expect(reconstruction.integrity).toMatchObject({
          source_revision_verified: true,
          provenance_verified: true,
          scope_complete: true,
          remainder_byte_conservation: true,
          semantic_equivalence_claimed: false,
        });

        const accepted = JSON.parse(
          await readFile(join(EVIDENCE_ROOT, "accepted", `${role}-reconstruction-manifest.json`), "utf8"),
        ) as { files: Array<{ path: string; content_hash: string; remainder_slice_ids: string[] }> };
        const replayed = JSON.parse(await readFile(reconstruction.manifest_path, "utf8")) as typeof accepted;
        expect(
          replayed.files.map((file) => ({
            path: file.path,
            content_hash: file.content_hash,
            remainder_slice_ids: file.remainder_slice_ids,
          })),
        ).toEqual(
          accepted.files.map((file) => ({
            path: file.path,
            content_hash: file.content_hash,
            remainder_slice_ids: file.remainder_slice_ids,
          })),
        );
      }

      expect(data.roundtrip.complete).toBe(true);
      expect(data.roundtrip.base_skill_count).toBe(replay.expected.roundtrip.base_skill_count);
      expect(data.roundtrip.target_skill_count).toBe(replay.expected.roundtrip.target_skill_count);
      expect(data.roundtrip.total_skills).toBe(replay.expected.roundtrip.total_skills);
      expect(data.roundtrip.equivalent_count).toBe(replay.expected.roundtrip.equivalent_count);
      expect(data.roundtrip.status.base.unresolved_skills).toEqual([]);
      expect(data.roundtrip.status.target.unresolved_skills).toEqual([]);
      expect(data.roundtrip.status.total_uncertain).toBe(0);
      expect(data.roundtrip.status.total_negative).toBe(0);
    } finally {
      await rm(outputDir, { recursive: true, force: true });
    }
  }, 300_000);
});
