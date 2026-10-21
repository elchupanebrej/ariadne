import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runComposeCommand } from "../../src/evolution-lab/cli/compose.js";
import { invalidateResultClosure } from "../../src/evolution-lab/composition/invalidation.js";
import { FileAnalysisArtifactStore } from "../../src/evolution-lab/composition/store.js";
import type { AcceptedBasis, RunStatus, SourceIRSet } from "../../src/evolution-lab/composition/types.js";

describe("composition rebase and exact invalidation", () => {
  it("walks exact source-span dependencies through intermediate immutable results", () => {
    const spanRef = "source-span:source-a:skill-a:SKILL.md:hash-a:10:30";
    const unrelatedSpanRef = "source-span:source-b:skill-b:SKILL.md:hash-b:2:12";
    const refs = {
      verdictA: "digest-verdict-a",
      verdictB: "digest-verdict-b",
      accumulated: "digest-accumulated",
      s01: "digest-s01",
      s02: "digest-s02",
      s03: "digest-s03",
      s04: "digest-s04",
      s05: "digest-s05",
      s06: "digest-s06",
      s07: "digest-s07",
      s08: "digest-s08",
      s09: "digest-s09",
      s10: "digest-s10",
      s11: "digest-s11",
      s12: "digest-s12",
    };
    const status: RunStatus = {
      run_id: "run-span-invalidation",
      run_revision: "rev-001",
      stage: "S06",
      status: "advanced",
      run_complete: true,
      approval_state: "approved",
      activation_state: "active",
      base_generation: "generation-a",
      sources: [],
      inventories: {},
      pending_obligations: [],
      stage_roots: {
        S01_accumulated: refs.accumulated,
        S01: refs.s01,
        S02: refs.s02,
        S03: refs.s03,
        S04: refs.s04,
        S05_realizations: refs.s05,
        S06: refs.s06,
        S07: refs.s07,
        S08: refs.s08,
        S09: refs.s09,
        S10: refs.s10,
        S11: refs.s11,
        S12: refs.s12,
      },
      result_dependencies: {
        [refs.verdictA]: [spanRef],
        [refs.verdictB]: [unrelatedSpanRef],
        [refs.accumulated]: [refs.verdictA, refs.verdictB],
        [refs.s01]: [`root:S01_accumulated`],
        [refs.s02]: [`root:S01`, "rubric:basis-audit:v4"],
        [refs.s03]: [`root:S02`, "base:generation-a"],
        [refs.s04]: [`root:S03`],
        [refs.s05]: [`root:S04`, "compiler:source-realizations:v3"],
        [refs.s06]: [`root:S05_realizations`, "task:fidelity-task:v2"],
        [refs.s07]: [`root:S04`, `root:S06`, "rubric:workflow-proposals:v3"],
        [refs.s08]: [`root:S07`, "task:universal-quality:v1", "rubric:universal-quality:v1", "trust:execution:v1"],
        [refs.s09]: [`root:S07`, `root:S08`, "approval-policy:selection:v1"],
        [refs.s10]: [`root:S09`, "renderer:navigation:renderer-v1"],
        [refs.s11]: [`root:S10`, "approval-policy:generation:v1", "trust:approval:v1"],
        [refs.s12]: [`root:S11`, "approval-policy:activation:v1"],
      },
      created_at: "2026-10-21T00:00:00.000Z",
      updated_at: "2026-10-21T00:00:00.000Z",
    };

    const result = invalidateResultClosure(status, [spanRef]);

    expect(result.invalidated_results.map((entry) => entry.result_ref)).toEqual(expect.arrayContaining([
      refs.verdictA,
      refs.accumulated,
      refs.s01,
      refs.s02,
      refs.s03,
      refs.s04,
      refs.s05,
      refs.s06,
      refs.s07,
      refs.s08,
      refs.s09,
      refs.s10,
      refs.s11,
      refs.s12,
    ]));
    expect(result.invalidated_results.map((entry) => entry.result_ref)).not.toContain(refs.verdictB);
    expect(status.stage_roots.S01).toBeUndefined();
    expect(status.stage_roots.S06).toBeUndefined();
  });

  it("preserves source semantics when only the navigation renderer changes", () => {
    const stageKeys = ["S00", "S01", "S02", "S03", "S04", "S05_realizations", "S06", "S07", "S08", "S09", "S10", "S11", "S12"];
    const stageRoots = Object.fromEntries(stageKeys.map((key) => [key, `digest-${key}`]));
    const resultDependencies: Record<string, string[]> = {};
    for (let index = 0; index < stageKeys.length; index++) {
      const key = stageKeys[index];
      resultDependencies[`digest-${key}`] = [
        ...(index > 0 ? [`root:${stageKeys[index - 1]}`] : []),
        ...(key === "S10" ? ["renderer:navigation:renderer-v1"] : []),
      ];
    }
    const status: RunStatus = {
      run_id: "run-renderer-invalidation",
      run_revision: "rev-001",
      stage: "S12",
      status: "active",
      run_complete: true,
      approval_state: "approved",
      activation_state: "active",
      base_generation: "generation-a",
      sources: [],
      inventories: {},
      pending_obligations: [],
      stage_roots: stageRoots,
      result_dependencies: resultDependencies,
      created_at: "2026-10-21T00:00:00.000Z",
      updated_at: "2026-10-21T00:00:00.000Z",
    };

    const result = invalidateResultClosure(status, ["renderer:navigation:renderer-v1"]);

    expect(result.invalidated_root_keys).toEqual(["S10", "S11", "S12"]);
    expect(status.stage_roots.S06).toBe("digest-S06");
    expect(status.stage_roots.S09).toBe("digest-S09");
    expect(status.stage_roots.S10).toBeUndefined();
  });

  it("rebases explicitly, reopens relation set coverage, and rejects stale requests while retaining old results", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-rebase-"));
    try {
      const store = new FileAnalysisArtifactStore(tempDir);
      const atomA = "cmp:framework-a:Operations:first";
      const atomB = "cmp:framework-b:Operations:second";
      const sourceIR: SourceIRSet = {
        skills: {},
        atoms: {
          [atomA]: { ref: atomA, dimension: "Operations", normative_statement: "First operation", spans: [], origin: "source" },
          [atomB]: { ref: atomB, dimension: "Operations", normative_statement: "Second operation", spans: [], origin: "source" },
        },
        obligations: {},
      };
      const acceptedBasis: AcceptedBasis = {
        basis_ref: "basis:fixture",
        atom_set_root: "a".repeat(64),
        atom_audits: {
          [atomA]: {
            atom_ref: atomA,
            atomicity_judgment: "accepted",
            responsibility_rationale: "First operation is one responsibility.",
            removal_witness: "Removing it loses the first operation.",
            within_source_independence: { is_independent: true },
          },
          [atomB]: {
            atom_ref: atomB,
            atomicity_judgment: "accepted",
            responsibility_rationale: "Second operation is one responsibility.",
            removal_witness: "Removing it loses the second operation.",
            within_source_independence: { is_independent: true },
          },
        },
        obligation_coverage: {},
        within_source_independence_verified: true,
        whole_source_coverage_verified: true,
        total_atoms: 2,
        total_obligations: 0,
        created_at: "2026-10-21T00:00:00.000Z",
      };
      const sourceRoot = await store.putJson(sourceIR, "fixture.source-ir");
      const basisRoot = await store.putJson(acceptedBasis, "fixture.accepted-basis");
      const rootKeys = ["S00", "S01", "S02", "S03_scope", "S03_request", "S03_accumulated", "S03", "S04", "S05_bundles", "S05_realizations", "S06"];
      const stageRoots: Record<string, string> = { S01: sourceRoot, S02: basisRoot };
      for (const rootKey of rootKeys) {
        if (stageRoots[rootKey]) continue;
        stageRoots[rootKey] = await store.putJson({ root: rootKey, generation: "generation-old" }, `fixture.${rootKey}`);
      }
      const resultDependencies: Record<string, string[]> = {
        [stageRoots.S00]: ["base:generation-old", "source-vector:fixture"],
        [sourceRoot]: ["source:framework-a:revision-a", "source:framework-b:revision-b"],
        [basisRoot]: [`root:${"S01"}`, "policy:basis-audit:v1"],
        [stageRoots.S03_scope]: ["root:S02", "base:generation-old"],
        [stageRoots.S03_request]: ["root:S03_scope"],
        [stageRoots.S03_accumulated]: ["root:S03_scope"],
        [stageRoots.S03]: ["root:S03_scope", "root:S03_accumulated"],
        [stageRoots.S04]: ["root:S03"],
        [stageRoots.S05_bundles]: ["root:S04", "compiler:compiler-v1"],
        [stageRoots.S05_realizations]: ["root:S05_bundles", "profile:portable-v1"],
        [stageRoots.S06]: ["root:S05_realizations", "task:task-v1", "rubric:rubric-v1", "trust:trust-v1"],
      };
      const oldRequest = {
        request_id: "request:relations:old-generation",
        run_id: "run-rebase-fixture",
        run_revision: "rev-007",
        stage: "S03" as const,
        kind: "relations",
        scope: ["cell:old-a::old-b"],
        pending_keys: ["cell:old-a::old-b"],
        expected_schema: "AcceptedSharedCore",
        hard_constraints: [],
        created_at: "2026-10-21T00:00:00.000Z",
      };
      const status: RunStatus = {
        run_id: "run-rebase-fixture",
        run_revision: "rev-007",
        stage: "S06",
        status: "advanced",
        run_complete: true,
        approval_state: "approved",
        activation_state: "active",
        base_generation: "generation-old",
        sources: [],
        inventories: {},
        pending_obligations: [],
        next_request: oldRequest,
        stage_roots: stageRoots,
        result_dependencies: resultDependencies,
        created_at: "2026-10-21T00:00:00.000Z",
        updated_at: "2026-10-21T00:00:00.000Z",
      };
      await store.saveRunStatus(status);

      const result = await runComposeCommand(
        ["rebase", "--run", status.run_id, "--base", "generation-new", "--out", tempDir, "--json"],
        { cwd: tempDir },
      );

      expect(result.exitCode).toBe(0);
      const response = JSON.parse(result.stdout);
      expect(response.status).toBe("success");
      const rebased = response.data.status;
      expect(rebased.base_generation).toBe("generation-new");
      expect(rebased.run_revision).toBe("rev-008");
      expect(rebased.run_complete).toBe(false);
      expect(rebased.approval_state).toBe("unapproved");
      expect(rebased.activation_state).toBe("inactive");
      expect(rebased.stage_roots.S01).toBe(sourceRoot);
      expect(rebased.stage_roots.S02).toBe(basisRoot);
      expect(rebased.stage_roots.S03_scope).not.toBe(stageRoots.S03_scope);
      expect(rebased.stage_roots.S04).toBeUndefined();
      expect(rebased.stage_roots.S05_bundles).toBeUndefined();
      expect(rebased.stage_roots.S06).toBeUndefined();
      expect(rebased.next_request.request_id).not.toBe(oldRequest.request_id);
      expect(rebased.next_request.kind).toBe("relations");
      expect(rebased.next_request.scope).toEqual([`cell:${atomA}::${atomB}`]);
      expect(rebased.pending_obligations).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: expect.stringContaining("s03:set:"), stage: "S03" }),
      ]));
      expect(response.data.invalidated_results).toEqual(expect.arrayContaining([
        expect.objectContaining({ result_ref: stageRoots.S03_scope }),
        expect.objectContaining({ result_ref: stageRoots.S04 }),
        expect.objectContaining({ result_ref: stageRoots.S06 }),
      ]));
      expect(await store.getJson(stageRoots.S04)).toEqual({ root: "S04", generation: "generation-old" });

      const staleSubmissionPath = join(tempDir, "stale-submission.json");
      await writeFile(staleSubmissionPath, JSON.stringify({
        request_id: oldRequest.request_id,
        run_id: status.run_id,
        kind: "relations",
        submitter_id: "judge:fixture",
        verdicts: {},
        rationale: "Submission prepared against the superseded generation.",
        evidence_refs: [],
      }));
      const stale = await runComposeCommand(
        ["submit", "--run", status.run_id, "--submission", staleSubmissionPath, "--out", tempDir, "--json"],
        { cwd: tempDir },
      );
      expect(stale.exitCode).toBe(4);
      expect(JSON.parse(stale.stdout).diagnostics[0].message).toMatch(/does not match pending request/);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
