import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { compileSharedBundles } from "../../src/metis/composition/bundle-compilation.js";
import {
  getCompositionStatus,
  prepareStage,
  startComposition,
  submitStage,
} from "../../src/metis/composition/coordinator.js";
import { compilePortableSourceRealizations } from "../../src/metis/composition/source-realizations.js";
import { FileAnalysisArtifactStore } from "../../src/metis/composition/store.js";
import type {
  ComposeRequest,
  WorkSubmission,
} from "../../src/metis/composition/types.js";
import {
  compositionRequest,
  compositionStorageRoot,
} from "./composition-fixtures.js";

const EVIDENCE_ROOT = resolve(
  process.cwd(),
  ".scratch/universal-agent-harness/evidence/39-live-synthesis",
);
const STORAGE_ROOT = compositionStorageRoot();

interface LiveReplay {
  schema: "ariadne.live-synthesis-replay/1";
  fixture_scope: "live-external-judgment";
  source_commits: Record<string, string>;
  hard_invariants: string[];
  judgment_files: {
    s01: string;
    s02: string;
    s03_relations: string;
    s03_shared_core: string;
    s04: string;
  };
  s03_conflict_cells: Record<string, {
    atoms: string[];
    rationale: string;
    uncertainty: string;
    source_witnesses: string[];
  }>;
  expected: {
    conflict_judgments: Record<string, unknown>;
    bundle_load_identities: Record<string, string>;
    realization_content_hashes: Record<string, string>;
    source_provenance: Record<string, string>;
  };
}

async function readJson<T>(relativePath: string): Promise<T> {
  return JSON.parse(await readFile(join(EVIDENCE_ROOT, relativePath), "utf8")) as T;
}

function submission(
  request: { request_id: string },
  status: { run_id: string; run_revision: string },
  kind: string,
  verdicts: Record<string, unknown>,
  rationale: string,
  evidenceRefs: string[],
): WorkSubmission {
  return {
    request_id: request.request_id,
    run_id: status.run_id,
    run_revision: status.run_revision,
    kind,
    submitter_id: "agent:replay-39",
    verdicts,
    rationale,
    evidence_refs: evidenceRefs,
  };
}

describe("live external synthesis replay (ticket 39)", () => {
  it("replays the saved live judgment set through the same compose contract without a model", async () => {
    const replay = await readJson<LiveReplay>("replay.json");
    expect(replay.schema).toBe("ariadne.live-synthesis-replay/1");
    expect(replay.fixture_scope).toBe("live-external-judgment");
    expect(EVIDENCE_ROOT.replaceAll("\\", "/")).toContain("/.scratch/universal-agent-harness/evidence/39-live-synthesis");

    const savedS01 = await readJson<WorkSubmission>(replay.judgment_files.s01);
    const savedS02 = await readJson<WorkSubmission>(replay.judgment_files.s02);
    const savedCore = await readJson<WorkSubmission>(replay.judgment_files.s03_shared_core);
    const savedS04 = await readJson<WorkSubmission>(replay.judgment_files.s04);
    const evidenceRefs = savedS04.evidence_refs;

    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-live-replay-"));
    try {
      const store = new FileAnalysisArtifactStore(tempDir);
      const request: ComposeRequest = {
        ...compositionRequest(tempDir),
        hard_invariants: replay.hard_invariants,
      };
      const started = await startComposition(request, store, { storageRoot: STORAGE_ROOT });
      expect(started.sources.map((source) => source.commit_sha).sort()).toEqual(
        Object.values(replay.source_commits).sort(),
      );

      const s01Set = await prepareStage(started, "S01", store, { storageRoot: STORAGE_ROOT });
      await submitStage(started, submission(s01Set.request, started, "atomization", savedS01.verdicts, savedS01.rationale, savedS01.evidence_refs), store);
      let status = await getCompositionStatus(started.run_id, store);

      const s02Set = await prepareStage(status, "S02", store, { storageRoot: STORAGE_ROOT });
      await submitStage(status, submission(s02Set.request, status, "basis-audit", savedS02.verdicts, savedS02.rationale, savedS02.evidence_refs), store);
      status = await getCompositionStatus(started.run_id, store);

      const s03Set = await prepareStage(status, "S03", store, { storageRoot: STORAGE_ROOT });
      const conflictCells = Object.keys(replay.s03_conflict_cells);
      const relationVerdicts: Record<string, unknown> = {
        "block:no-judged-conflict": {
          block_key: "block:no-judged-conflict",
          cell_keys: s03Set.request.scope.filter((cellRef) => !conflictCells.includes(cellRef)),
          relation: "INDEPENDENT",
          rationale: "Replayed non-conflict relation judgment from the live run.",
        },
      };
      for (const [cellRef, conflict] of Object.entries(replay.s03_conflict_cells)) {
        relationVerdicts[cellRef] = {
          cell_key: cellRef,
          relation: "CONFLICT",
          rationale: conflict.rationale,
          uncertainty: conflict.uncertainty,
          source_witnesses: conflict.source_witnesses,
        };
      }
      await submitStage(status, submission(s03Set.request, status, "relations", relationVerdicts, "Replayed live relation judgment set.", evidenceRefs), store);
      status = await getCompositionStatus(started.run_id, store);

      await submitStage(
        status,
        submission(status.next_request!, status, "shared-core", savedCore.verdicts, savedCore.rationale, savedCore.evidence_refs),
        store,
      );
      status = await getCompositionStatus(started.run_id, store);
      expect(status.next_request?.stage).toBe("S04");

      const s04Set = await prepareStage(status, "S04", store, { storageRoot: STORAGE_ROOT });
      expect(s04Set.request.request_id).toBe(status.next_request!.request_id);
      await submitStage(
        status,
        submission(s04Set.request, status, "composition", savedS04.verdicts, savedS04.rationale, savedS04.evidence_refs),
        store,
      );
      status = await getCompositionStatus(started.run_id, store);
      expect(status.next_request?.stage).toBe("S05");

      const compiled = await compileSharedBundles(status, store);
      const realized = await compilePortableSourceRealizations(compiled.updatedStatus, store);

      expect(compiled.artifactSet.conflict_judgments).toEqual(replay.expected.conflict_judgments);
      expect(compiled.artifactSet.load_identities).toEqual(replay.expected.bundle_load_identities);
      expect(Object.fromEntries(
        Object.entries(realized.artifactSet.realizations).map(([skillId, realization]) => [skillId, realization.content_hash]),
      )).toEqual(replay.expected.realization_content_hashes);
      expect(Object.fromEntries(
        Object.entries(realized.artifactSet.provenance).map(([skillId, provenance]) => [skillId, provenance.source_commit]),
      )).toEqual(replay.expected.source_provenance);
      expect(Object.keys(realized.artifactSet.realizations)).toHaveLength(53);
      expect(realized.updatedStatus.stage).toBe("S05");
      expect(realized.updatedStatus.next_request?.stage).toBe("S06");
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  }, 600_000);
});
