import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { runMetisCli } from "../../src/metis/cli/runner.js";
import { FileAnalysisArtifactStore } from "../../src/metis/composition/store.js";
import {
  getCompositionStatus,
  prepareStage,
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

async function setupCompletedScope(tempDir: string) {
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
          normative_statement: `Contract specification for ${skillId}`,
          spans: [chunk.frontmatter_span],
          origin: "source",
        },
      ],
      obligations: [
        {
          ref: `ob:${skillId}:req_01`,
          skill_membership: skillId,
          normative_statement: `Behavioral guarantees of ${skillId}`,
          strength: "mandatory",
          spans: [chunk.frontmatter_span],
        },
      ],
      relationships: [],
    };
  }

  await submitStage(status, {
    request_id: s01Set.request.request_id,
    run_id: status.run_id,
    run_revision: status.run_revision,
    kind: "atomization",
    submitter_id: "agent:test-oracle",
    verdicts: s01Verdicts,
    rationale: "Full atomization",
    evidence_refs: ["ev:s01"],
  }, store);

  // Complete S02
  const s01IR = (await store.getJson(status.stage_roots.S01!)) as any;
  const s02Set = await prepareStage(status, "S02", store, { storageRoot });
  const s02Verdicts: Record<string, any> = {};
  for (const atomRef of Object.keys(s01IR.atoms)) {
    s02Verdicts[atomRef] = {
      atom_ref: atomRef,
      atomicity_judgment: "accepted",
      responsibility_rationale: `Sole cohesive authority for defining operational bounds of ${atomRef}`,
      removal_witness: `Omitting ${atomRef} removes runtime interface validation`,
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

  await submitStage(status, {
    request_id: s02Set.request.request_id,
    run_id: status.run_id,
    run_revision: status.run_revision,
    kind: "basis-audit",
    submitter_id: "agent:test-oracle",
    verdicts: s02Verdicts,
    rationale: "Complete validated basis audit",
    evidence_refs: ["ev:s02"],
  }, store);

  // Prepare S03 relations scope
  const currentStatus = await getCompositionStatus(status.run_id, store);
  const s03Set = await prepareStage(currentStatus, "S03", store);

  return { store, status: currentStatus, s03Set, s01IR };
}

describe("S03 Accept Consistent Shared Core and Residuals", () => {
  it("rejects shared core submission when comparison scope has pending unjudged cells", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-core-"));
    try {
      const { store, status } = await setupCompletedScope(tempDir);

      const coreSubmission: WorkSubmission = {
        request_id: "req:shared-core:premature",
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "shared-core",
        submitter_id: "agent:test",
        verdicts: {
          classes: {},
        },
        rationale: "premature attempt before cells are judged",
        evidence_refs: [],
      };

      await expect(submitStage(status, coreSubmission, store)).rejects.toThrow(
        /Cannot accept shared core: .* cells remain unjudged/,
      );
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("detects and rejects contradiction triangles unless explicit domain separation is provided", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-core-"));
    try {
      const { store, status, s03Set, s01IR } = await setupCompletedScope(tempDir);

      const atomList = Object.keys(s01IR.atoms);
      const [atomA, atomB, atomC] = atomList.slice(0, 3);

      // Create a block for all cells except the triangle
      const triangleCells = new Set([
        `cell:${atomA}::${atomB}`,
        `cell:${atomB}::${atomA}`,
        `cell:${atomB}::${atomC}`,
        `cell:${atomC}::${atomB}`,
        `cell:${atomA}::${atomC}`,
        `cell:${atomC}::${atomA}`,
      ]);

      const remainingCells = s03Set.request.scope.filter((k) => !triangleCells.has(k));

      // 1. Submit relations with contradiction triangle: IDENTICAL(A,B), IDENTICAL(B,C), CONFLICT(A,C)
      const relSubmission: WorkSubmission = {
        request_id: s03Set.request.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "relations",
        submitter_id: "agent:test-oracle",
        verdicts: {
          [`cell:${atomA}::${atomB}`]: {
            cell_key: `cell:${atomA}::${atomB}`,
            relation: "IDENTICAL",
            rationale: "A is identical to B",
          },
          [`cell:${atomB}::${atomC}`]: {
            cell_key: `cell:${atomB}::${atomC}`,
            relation: "IDENTICAL",
            rationale: "B is identical to C",
          },
          [`cell:${atomA}::${atomC}`]: {
            cell_key: `cell:${atomA}::${atomC}`,
            relation: "CONFLICT",
            rationale: "A directly conflicts with C in semantics",
          },
          "block:all_remaining": {
            block_key: "block:all_remaining",
            cell_keys: remainingCells,
            relation: "INDEPENDENT",
            rationale: "All other cell pairs are independent",
          },
        },
        rationale: "complete cell accounting with contradiction triangle",
        evidence_refs: ["ev:rel:complete"],
      };

      const relRes = await submitStage(status, relSubmission, store);
      expect(relRes.stage_status).toBe("scope_complete");

      // 2. Submit shared core without domain separation -> fails with CONTRADICTION_TRIANGLE
      const coreSub1: WorkSubmission = {
        request_id: "req:core:test",
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "shared-core",
        submitter_id: "agent:test",
        verdicts: {
          classes: {},
        },
        rationale: "testing contradiction triangle rejection",
        evidence_refs: [],
      };

      await expect(submitStage(status, coreSub1, store)).rejects.toThrow(
        /Contradiction triangle rejected/,
      );

      // 3. Submit shared core WITH explicit domain separation -> passes!
      const coreSub2: WorkSubmission = {
        request_id: "req:core:test",
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "shared-core",
        submitter_id: "agent:test",
        verdicts: {
          classes: {},
          domain_separations: [
            {
              atoms: [atomA, atomC],
              justification: "Atom A applies only in dev mode while Atom C applies only in prod mode",
            },
          ],
        },
        rationale: "resolved with domain separation",
        evidence_refs: [],
      };

      const coreRes2 = await submitStage(status, coreSub2, store);
      expect(coreRes2.stage_status).toBe("advanced");
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("validates shared classes, exemplar resolution, and independent residual coverage", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-core-"));
    try {
      const { store, status, s03Set, s01IR } = await setupCompletedScope(tempDir);
      const atomList = Object.keys(s01IR.atoms);
      const [atomA, atomB] = atomList.slice(0, 2);

      // Resolve all cells
      const remainingCells = s03Set.request.scope.filter(
        (k) => k !== `cell:${atomA}::${atomB}` && k !== `cell:${atomB}::${atomA}`,
      );

      await submitStage(status, {
        request_id: s03Set.request.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "relations",
        submitter_id: "agent:test-oracle",
        verdicts: {
          [`cell:${atomA}::${atomB}`]: {
            cell_key: `cell:${atomA}::${atomB}`,
            relation: "EXTENSION",
            direction: "b_extends_a",
            rationale: "B extends A with extra parameter bindings",
          },
          "block:all_remaining": {
            block_key: "block:all_remaining",
            cell_keys: remainingCells,
            relation: "INDEPENDENT",
            rationale: "All other cell pairs are independent",
          },
        },
        rationale: "complete cell accounting",
        evidence_refs: [],
      }, store);

      // 1. Invalid class: missing member
      await expect(
        submitStage(status, {
          request_id: "req:core",
          run_id: status.run_id,
          run_revision: status.run_revision,
          kind: "shared-core",
          submitter_id: "agent:test",
          verdicts: {
            classes: {
              test_class: {
                domain: "testing",
                members: [atomA, "atom:foreign:nonexistent"],
                exemplar_ref: atomA,
                exemplar_rationale: "Valid exemplar rationale for atomA",
              },
            },
          },
          rationale: "test",
          evidence_refs: [],
        }, store),
      ).rejects.toThrow(/Member atom .* does not resolve/);

      // 2. Invalid class: unresolved exemplar (not in members)
      await expect(
        submitStage(status, {
          request_id: "req:core",
          run_id: status.run_id,
          run_revision: status.run_revision,
          kind: "shared-core",
          submitter_id: "agent:test",
          verdicts: {
            classes: {
              test_class: {
                domain: "testing",
                members: [atomA, atomB],
                exemplar_ref: atomList[5], // not in members!
                exemplar_rationale: "Valid exemplar rationale",
              },
            },
          },
          rationale: "test",
          evidence_refs: [],
        }, store),
      ).rejects.toThrow(/must be an explicit member of the class/);

      // 3. Invalid class: extension without residual delta statement
      await expect(
        submitStage(status, {
          request_id: "req:core",
          run_id: status.run_id,
          run_revision: status.run_revision,
          kind: "shared-core",
          submitter_id: "agent:test",
          verdicts: {
            classes: {
              test_class: {
                domain: "testing",
                members: [atomA, atomB],
                exemplar_ref: atomA,
                exemplar_rationale: "Atom A provides the canonical base",
                disposition_map: {
                  [atomA]: "IDENTICAL",
                  [atomB]: "EXTENSION",
                },
                residuals: {}, // missing delta_statement for atomB!
              },
            },
          },
          rationale: "test",
          evidence_refs: [],
        }, store),
      ).rejects.toThrow(/requires explicit residual delta statement/);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("accepts consistent shared core, preserving both source memberships without hybrid collapse and advancing to S04", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-core-"));
    try {
      const { store, status, s03Set, s01IR } = await setupCompletedScope(tempDir);
      const atomList = Object.keys(s01IR.atoms);

      // Pick one atom from Matt Pocock and one from Superpowers
      const mpAtom = atomList.find((a) => a.includes("mattpocock"))!;
      const spAtom = atomList.find((a) => a.includes("superpowers"))!;

      const sharedCellKey = s03Set.request.scope.find(
        (k) => (k.includes(mpAtom) && k.includes(spAtom)),
      )!;

      const remainingCells = s03Set.request.scope.filter((k) => k !== sharedCellKey);

      // Complete all cells: mpAtom and spAtom are IDENTICAL, all other pairs are INDEPENDENT
      await submitStage(status, {
        request_id: s03Set.request.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "relations",
        submitter_id: "agent:test-oracle",
        verdicts: {
          [sharedCellKey]: {
            cell_key: sharedCellKey,
            relation: "IDENTICAL",
            rationale: "Exact behavioral and contract equivalence between Matt Pocock and Superpowers",
          },
          "block:all_remaining": {
            block_key: "block:all_remaining",
            cell_keys: remainingCells,
            relation: "INDEPENDENT",
            rationale: "All other cell pairs are independent across functional domains",
          },
        },
        rationale: "complete cell accounting",
        evidence_refs: [],
      }, store);

      // Submit shared core
      const coreSubmission: WorkSubmission = {
        request_id: "req:shared-core:valid",
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "shared-core",
        submitter_id: "agent:test-oracle",
        verdicts: {
          classes: {
            shared_tdd_core: {
              domain: "tdd",
              members: [mpAtom, spAtom],
              exemplar_ref: mpAtom,
              exemplar_rationale: "Matt Pocock definition chosen as canonical exemplar for explicit invariant typing",
              disposition_map: {
                [mpAtom]: "IDENTICAL",
                [spAtom]: "IDENTICAL",
              },
            },
          },
        },
        rationale: "Valid shared core factoring",
        evidence_refs: ["ev:core:01"],
      };

      const result = await submitStage(status, coreSubmission, store);
      expect(result.stage_status).toBe("advanced");

      const finalStatus = await getCompositionStatus(status.run_id, store);
      expect(finalStatus.stage).toBe("S03");
      expect(finalStatus.status).toBe("advanced");
      expect(finalStatus.stage_roots.S03).toBeDefined();

      // Verify AcceptedSharedCore contents in CAS
      const acceptedCore = (await store.getJson(finalStatus.stage_roots.S03!)) as any;
      expect(acceptedCore.classes.shared_tdd_core).toBeDefined();

      // Check both source member references survive!
      expect(acceptedCore.classes.shared_tdd_core.members).toContain(mpAtom);
      expect(acceptedCore.classes.shared_tdd_core.members).toContain(spAtom);
      expect(acceptedCore.atom_dispositions[mpAtom]).toBe("shared");
      expect(acceptedCore.atom_dispositions[spAtom]).toBe("shared");

      // Check remaining atoms are source_only
      const otherAtom = atomList.find((a) => a !== mpAtom && a !== spAtom)!;
      expect(acceptedCore.atom_dispositions[otherAtom]).toBe("source_only");
      expect(acceptedCore.source_only_atoms).toContain(otherAtom);

      // Verify next request prepared for S04 Composition
      expect(finalStatus.next_request?.stage).toBe("S04");
      expect(finalStatus.next_request?.kind).toBe("composition");
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("exposes shared core submission through the CLI", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-cli-core-"));
    try {
      const { store, status, s03Set } = await setupCompletedScope(tempDir);

      // Discharge all cells via block
      await submitStage(status, {
        request_id: s03Set.request.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "relations",
        submitter_id: "agent:test-oracle",
        verdicts: {
          "block:all": {
            block_key: "block:all",
            cell_keys: s03Set.request.scope,
            relation: "INDEPENDENT",
            rationale: "All cell pairs are independent for CLI test",
          },
        },
        rationale: "complete cell accounting",
        evidence_refs: [],
      }, store);

      // Submit shared-core via CLI
      const subPath = join(tempDir, "core-sub.json");
      await writeFile(
        subPath,
        JSON.stringify({
          request_id: "req:core:cli",
          run_id: status.run_id,
          run_revision: status.run_revision,
          kind: "shared-core",
          submitter_id: "agent:cli-core-test",
          verdicts: {
            classes: {},
          },
          rationale: "all independent source_only core",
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
      expect(subJson.data.stage_status).toBe("advanced");
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
