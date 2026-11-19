import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { runMetisCli } from "../../src/metis/cli/runner.js";
import { FileAnalysisArtifactStore } from "../../src/metis/composition/store.js";
import {
  continueComposition,
  getCompositionStatus,
  prepareStage,
  showWorkRequest,
  startComposition,
  submitStage,
} from "../../src/metis/composition/coordinator.js";
import type {
  ComposeRequest,
  SkillAtomizationVerdict,
  WorkSubmission,
} from "../../src/metis/composition/types.js";

const PINNED_MATT_POCOCK = {
  framework_id: "fmk:mattpocock-skills",
  framework_slug: "mattpocock-skills",
  commit_sha: "49dd158d1076134a641b33efb035946536778336",
};

const PINNED_SUPERPOWERS = {
  framework_id: "fmk:obra-superpowers",
  framework_slug: "superpowers",
  commit_sha: "bb92a77741419a4ab5f06e711a283343f1ada0c3",
  registered_aliases: ["superpowers"],
};

async function setupCompletedS02(tempDir: string) {
  const store = new FileAnalysisArtifactStore(tempDir);
  const request: ComposeRequest = {
    sources: [PINNED_MATT_POCOCK, PINNED_SUPERPOWERS],
    base_generation: "empty",
    out_dir: tempDir,
  };

  const storageRoot = resolve(process.cwd(), ".ariadne/metis");
  const status = await startComposition(request, store, { storageRoot });
  const s01Set = await prepareStage(status, "S01", store, { storageRoot });

  // Complete S01
  const s01Verdicts: Record<string, SkillAtomizationVerdict> = {};
  for (const skillId of s01Set.request.scope) {
    const chunk = s01Set.evidence_chunks[skillId] as any;
    s01Verdicts[skillId] = {
      skill_id: skillId,
      atoms: [
        {
          ref: `atom:${skillId}:core`,
          dimension: "Contracts",
          normative_statement: skillId.includes("ask")
            ? `Inquiry question response mechanism`
            : `Contract specification and operational requirements for ${skillId}`,
          spans: [chunk.frontmatter_span],
          origin: "source",
        },
      ],
      obligations: [
        {
          ref: `ob:${skillId}:req_01`,
          skill_membership: skillId,
          normative_statement: `Invariants and behavioral guarantees of ${skillId}`,
          strength: "mandatory",
          spans: [chunk.frontmatter_span],
        },
      ],
      relationships: [],
    };
  }

  const s01Submission: WorkSubmission = {
    request_id: s01Set.request.request_id,
    run_id: status.run_id,
    run_revision: status.run_revision,
    kind: "atomization",
    submitter_id: "agent:test-oracle",
    verdicts: s01Verdicts,
    rationale: "Full atomization",
    evidence_refs: ["ev:s01"],
  };

  await submitStage(status, s01Submission, store);

  // Complete S02
  const s01IR = (await store.getJson(status.stage_roots.S01!)) as any;
  const s02Set = await prepareStage(status, "S02", store, { storageRoot });

  const s02Verdicts: Record<string, any> = {};
  for (const atomRef of Object.keys(s01IR.atoms)) {
    s02Verdicts[atomRef] = {
      atom_ref: atomRef,
      atomicity_judgment: "accepted",
      responsibility_rationale: `Sole cohesive authority for defining the operational bounds of ${atomRef}`,
      removal_witness: `Omitting ${atomRef} removes runtime interface validation and causes client failure`,
      within_source_independence: { is_independent: true },
    };
  }
  for (const obRef of Object.keys(s01IR.obligations)) {
    const skillId = s01IR.obligations[obRef].skill_membership;
    s02Verdicts[obRef] = {
      obligation_ref: obRef,
      coverage_judgment: "covered",
      covering_atom_refs: [`atom:${skillId}:core`],
      disposition: "covered_by_atom",
    };
  }

  const s02Submission: WorkSubmission = {
    request_id: s02Set.request.request_id,
    run_id: status.run_id,
    run_revision: status.run_revision,
    kind: "basis-audit",
    submitter_id: "agent:test-oracle",
    verdicts: s02Verdicts,
    rationale: "Complete validated basis audit",
    evidence_refs: ["ev:s02"],
  };

  const s02Res = await submitStage(status, s02Submission, store);
  expect(s02Res.stage_status).toBe("advanced");

  const currentStatus = await getCompositionStatus(status.run_id, store);
  expect(currentStatus.stage).toBe("S02");
  expect(currentStatus.stage_roots.S02).toBeDefined();

  return { store, status: currentStatus, storageRoot };
}

describe("S03 Account for Every Semantic Comparison (Relation Scope)", () => {
  it("enumerates complete stable triangular pair matrix with paging and zero-token overlap preservation", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-rel-"));
    try {
      const { store, status } = await setupCompletedS02(tempDir);
      const s03Set = await prepareStage(status, "S03", store);

      expect(s03Set.request.stage).toBe("S03");
      expect(s03Set.request.kind).toBe("relations");

      // 53 atoms -> 53 * 52 / 2 = 1378 cells
      const totalCells = (53 * 52) / 2;
      expect(s03Set.request.scope).toHaveLength(totalCells);

      // Verify showWorkRequest returns paginated view and cell accounting
      const page1 = (await showWorkRequest(s03Set.request.request_id, store, 1, 50)) as any;
      expect(page1.page).toBe(1);
      expect(page1.page_size).toBe(50);
      expect(page1.total_items).toBe(totalCells);
      expect(page1.total_pages).toBe(Math.ceil(totalCells / 50));
      expect(page1.pending_count).toBe(totalCells);
      expect(page1.accepted_count).toBe(0);
      expect(page1.block_disposed_count).toBe(0);
      expect(page1.items).toHaveLength(50);

      // Verify cell properties: atom_a, atom_b, cross_framework, diagnostic hints
      const firstCell = page1.items[0];
      expect(firstCell.cell_key).toContain("::");
      expect(firstCell.atom_a).toBeDefined();
      expect(firstCell.atom_b).toBeDefined();
      expect(firstCell.diagnostic_hints).toBeDefined();
      expect(typeof firstCell.diagnostic_hints.lexical_overlap).toBe("number");

      // Verify that even zero lexical overlap pairs exist and are NOT excluded
      const zeroOverlapCell = Object.values(s03Set.evidence_chunks).find(
        (c: any) => c.diagnostic_hints?.lexical_overlap === 0,
      );
      expect(zeroOverlapCell).toBeDefined();
      expect(zeroOverlapCell.status).toBe("pending");
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("keeps unresolved cells pending on partial submissions and halts stage advancement", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-rel-"));
    try {
      const { store, status } = await setupCompletedS02(tempDir);
      const s03Set = await prepareStage(status, "S03", store);
      const firstCellKey = s03Set.request.scope[0];

      // Submit only 1 cell out of 1378
      const partialSubmission: WorkSubmission = {
        request_id: s03Set.request.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "relations",
        submitter_id: "agent:test-oracle",
        verdicts: {
          [firstCellKey]: {
            cell_key: firstCellKey,
            relation: "INDEPENDENT",
            rationale: "Completely separate architectural operational responsibilities",
          },
        },
        rationale: "partial judgment of 1 cell",
        evidence_refs: ["ev:partial"],
      };

      const result = await submitStage(status, partialSubmission, store);
      expect(result.stage_status).toBe("accumulating");
      expect(result.resolved_keys).toHaveLength(1);
      expect(result.pending_keys).toHaveLength(s03Set.request.scope.length - 1);

      // Verify showWorkRequest reflects 1 accepted and N-1 pending
      const view = (await showWorkRequest(s03Set.request.request_id, store, 1, 50)) as any;
      expect(view.accepted_count).toBe(1);
      expect(view.pending_count).toBe(s03Set.request.scope.length - 1);

      // Run status cannot advance to S04 or S03_complete
      const current = await getCompositionStatus(status.run_id, store);
      expect(current.stage).toBe("S02");
      expect(current.stage_roots.S03).toBeUndefined();
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("supports explicit block verdicts, rejecting duplicate or conflicting coverage", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-rel-"));
    try {
      const { store, status } = await setupCompletedS02(tempDir);
      const s03Set = await prepareStage(status, "S03", store);

      const blockCells = s03Set.request.scope.slice(0, 10);
      const blockSubmission: WorkSubmission = {
        request_id: s03Set.request.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "relations",
        submitter_id: "agent:test-oracle",
        verdicts: {
          "block:independent_batch_01": {
            block_key: "block:independent_batch_01",
            cell_keys: blockCells,
            relation: "INDEPENDENT",
            rationale: "All pairs in this block operate on independent domain subproblems without overlap",
          },
        },
        rationale: "discharging batch of 10 independent cells",
        evidence_refs: ["ev:block:01"],
      };

      const result = await submitStage(status, blockSubmission, store);
      expect(result.resolved_keys).toHaveLength(10);
      expect(result.stage_status).toBe("accumulating");

      const view = (await showWorkRequest(s03Set.request.request_id, store, 1, 50)) as any;
      expect(view.block_disposed_count).toBe(10);

      // 1. Conflict: submitting overlapping block within same submission
      const overlappingSubmission: WorkSubmission = {
        request_id: s03Set.request.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "relations",
        submitter_id: "agent:test",
        verdicts: {
          "block:overlap_A": {
            block_key: "block:overlap_A",
            cell_keys: [s03Set.request.scope[15], s03Set.request.scope[16]],
            relation: "INDEPENDENT",
            rationale: "Independent pair batch A",
          },
          "block:overlap_B": {
            block_key: "block:overlap_B",
            cell_keys: [s03Set.request.scope[16], s03Set.request.scope[17]], // duplicate cell 16!
            relation: "INDEPENDENT",
            rationale: "Independent pair batch B",
          },
        },
        rationale: "testing overlap",
        evidence_refs: [],
      };

      await expect(submitStage(status, overlappingSubmission, store)).rejects.toThrow(
        /is covered by multiple blocks within the same submission/,
      );

      // 2. Conflict: block conflicting with already judged explicit verdict without supersession
      const explicitSub: WorkSubmission = {
        request_id: s03Set.request.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "relations",
        submitter_id: "agent:test",
        verdicts: {
          [s03Set.request.scope[20]]: {
            cell_key: s03Set.request.scope[20],
            relation: "IDENTICAL",
            rationale: "Exact operational equivalence between both sources",
          },
        },
        rationale: "explicit identical verdict",
        evidence_refs: [],
      };
      await submitStage(status, explicitSub, store);

      const conflictingBlockSub: WorkSubmission = {
        request_id: s03Set.request.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "relations",
        submitter_id: "agent:test",
        verdicts: {
          "block:conflicting_01": {
            block_key: "block:conflicting_01",
            cell_keys: [s03Set.request.scope[20]], // cell 20 is already judged explicit IDENTICAL!
            relation: "INDEPENDENT",
            rationale: "Claims independent without superseding explicit verdict",
          },
        },
        rationale: "conflicting block",
        evidence_refs: [],
      };

      await expect(submitStage(status, conflictingBlockSub, store)).rejects.toThrow(
        /without explicit supersession/,
      );
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("handles explicit supersession and idempotent replay", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-rel-"));
    try {
      const { store, status } = await setupCompletedS02(tempDir);
      const s03Set = await prepareStage(status, "S03", store);
      const cellKey = s03Set.request.scope[0];

      const sub1: WorkSubmission = {
        request_id: s03Set.request.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "relations",
        submitter_id: "agent:test",
        verdicts: {
          [cellKey]: {
            cell_key: cellKey,
            relation: "INDEPENDENT",
            rationale: "Initial assessment as independent behavior",
          },
        },
        rationale: "initial judgment",
        evidence_refs: [],
      };

      const res1 = await submitStage(status, sub1, store);

      // Replay is idempotent
      const replayRes = await submitStage(status, sub1, store);
      expect(replayRes.accepted_submission_ref).toBe(res1.accepted_submission_ref);

      // Conflict without supersedes
      const conflictingSub: WorkSubmission = {
        ...sub1,
        rationale: "Trying to overwrite without supersedes",
      };
      await expect(submitStage(status, conflictingSub, store)).rejects.toThrow(
        /already exists without explicit supersession/,
      );

      // Explicit supersession succeeds
      const supersedingSub: WorkSubmission = {
        request_id: s03Set.request.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "relations",
        submitter_id: "agent:test",
        verdicts: {
          [cellKey]: {
            cell_key: cellKey,
            relation: "EXTENSION",
            direction: "a_extends_b",
            rationale: "Detailed semantic analysis reveals a extends b with typed parameters",
          },
        },
        supersedes: [cellKey],
        rationale: "Superceding with EXTENSION relationship",
        evidence_refs: [],
      };

      const superRes = await submitStage(status, supersedingSub, store);
      expect(superRes.resolved_keys).toContain(cellKey);
      expect(superRes.invalidated_refs).toContain(`verdict:${cellKey}`);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("exposes compose prepare, show, and submit for relations through the CLI", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-cli-s03-"));
    try {
      const { status } = await setupCompletedS02(tempDir);

      // 1. CLI prepare S03
      const prepRes = await runMetisCli([
        "compose",
        "prepare",
        "--run",
        status.run_id,
        "--stage",
        "S03",
        "--out",
        tempDir,
        "--json",
      ]);
      expect(prepRes.exitCode).toBe(0);
      const prepJson = JSON.parse(prepRes.stdout);
      expect(prepJson.status).toBe("success");
      const reqId = prepJson.data.request.request_id;

      // 2. CLI show S03 relations
      const showRes = await runMetisCli([
        "compose",
        "show",
        "--request",
        reqId,
        "--page",
        "1",
        "--out",
        tempDir,
        "--json",
      ]);
      expect(showRes.exitCode).toBe(0);
      const showJson = JSON.parse(showRes.stdout);
      expect(showJson.data.total_items).toBe((53 * 52) / 2);
      expect(showJson.data.pending_count).toBe((53 * 52) / 2);

      // 3. CLI submit partial relations
      const sampleCellKey = prepJson.data.request.scope[0];
      const subPath = join(tempDir, "rel-sub.json");
      await writeFile(
        subPath,
        JSON.stringify({
          request_id: reqId,
          run_id: status.run_id,
          run_revision: status.run_revision,
          kind: "relations",
          submitter_id: "agent:cli-rel-test",
          verdicts: {
            [sampleCellKey]: {
              cell_key: sampleCellKey,
              relation: "INDEPENDENT",
              rationale: "Distinct operations across separate modules and scopes",
            },
          },
          rationale: "cli relation submission",
          evidence_refs: [],
        }),
      );

      const submitRes = await runMetisCli([
        "compose",
        "submit",
        "--run",
        status.run_id,
        "--submission",
        subPath,
        "--out",
        tempDir,
        "--json",
      ]);
      expect(submitRes.exitCode).toBe(0);
      const subJson = JSON.parse(submitRes.stdout);
      expect(subJson.status).toBe("success");
      expect(subJson.data.resolved_keys).toContain(sampleCellKey);
      expect(subJson.data.stage_status).toBe("accumulating");
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
