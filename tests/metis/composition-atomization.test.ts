import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runMetisCli } from "../../src/metis/cli/runner.js";
import { FileAnalysisArtifactStore } from "../../src/metis/composition/store.js";
import {
  getCompositionStatus,
  prepareStage,
  showWorkRequest,
  startComposition,
  submitStage,
} from "../../src/metis/composition/coordinator.js";
import type { WorkSubmission } from "../../src/metis/composition/types.js";
import {
  atomizationVerdicts,
  compositionRequest,
  compositionStorageRoot,
  PINNED_MATT_POCOCK,
  PINNED_SUPERPOWERS,
  skillAtomizationVerdict,
} from "./composition-fixtures.js";

describe("S01 Revision-Bound External Atomization", () => {
  it("prepares S01 atomization work request with full source spans and paginates evidence", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-atom-"));
    try {
      const store = new FileAnalysisArtifactStore(tempDir);
      const request = compositionRequest(tempDir, [PINNED_MATT_POCOCK, PINNED_SUPERPOWERS]);

      const storageRoot = compositionStorageRoot();
      const status = await startComposition(request, store, { storageRoot });
      const workSet = await prepareStage(status, "S01", store, { storageRoot });

      // The S01 scope covers every skill and every non-excluded source unit.
      expect(workSet.request.stage).toBe("S01");
      expect(workSet.request.kind).toBe("atomization");
      expect(workSet.request.scope).toHaveLength(97);

      // Verify each evidence chunk has frontmatter, sections, and raw content
      const chunkKeys = Object.keys(workSet.evidence_chunks);
      expect(chunkKeys).toHaveLength(97);

      const firstKey = chunkKeys[0];
      const chunk = workSet.evidence_chunks[firstKey];
      if ("kind" in chunk) throw new Error("Expected a skill evidence chunk");
      expect(chunk.frontmatter_span.byte_range[1]).toBeGreaterThan(0);
      expect(chunk.sections.length).toBeGreaterThan(0);
      expect(chunk.raw_content.length).toBeGreaterThan(0);

      // Test showWorkRequest pagination
      const page1 = await showWorkRequest(workSet.request.request_id, store, 1, 10);
      expect(page1.page).toBe(1);
      expect(page1.total_items).toBe(97);
      expect(page1.total_pages).toBe(10);
      expect(page1.items).toHaveLength(10);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("accumulates partial submissions, enforces idempotency, and rejects duplicate or conflicting keys", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-accum-"));
    try {
      const store = new FileAnalysisArtifactStore(tempDir);
      const request = compositionRequest(tempDir, [PINNED_MATT_POCOCK]);

      const storageRoot = compositionStorageRoot();
      const status = await startComposition(request, store, { storageRoot });
      const workSet = await prepareStage(status, "S01", store, { storageRoot });

      const targetSkillId = workSet.request.scope[0];
      const chunk = workSet.evidence_chunks[targetSkillId];
      if ("kind" in chunk) throw new Error("Expected a skill evidence chunk");

      const validVerdict = skillAtomizationVerdict(targetSkillId, chunk, {
        atomRef: `cmp:${targetSkillId}:Operations:execute`,
        obligationRef: `ob:${targetSkillId}:mandatory_rule`,
        normativeStatement: "Execute the primary skill operation.",
      });

      const submission: WorkSubmission = {
        request_id: workSet.request.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "atomization",
        submitter_id: "agent:external-llm",
        verdicts: {
          [targetSkillId]: validVerdict,
        },
        rationale: "Extracted primary operation and obligation.",
        evidence_refs: [`chunk:${chunk.file_hash}`],
      };

      // First submission succeeds
      const result = await submitStage(status, submission, store);
      expect(result.resolved_keys).toEqual([targetSkillId]);
      expect(result.pending_keys).toHaveLength(workSet.request.scope.length - 1);
      expect(result.stage_status).toBe("S01_pending");

      // Verify status remains awaiting_judgment because S01 is partial
      const updatedStatus = await getCompositionStatus(status.run_id, store);
      expect(updatedStatus.stage).toBe("S00");
      expect(updatedStatus.status).toBe("awaiting_judgment");

      // Idempotency: exact same submission returns prior receipt
      const idempResult = await submitStage(updatedStatus, submission, store);
      expect(idempResult.accepted_submission_ref).toBe(result.accepted_submission_ref);

      // Conflict: submitting the same skill key again without supersedes fails
      const duplicateSubmission: WorkSubmission = {
        ...submission,
        run_revision: updatedStatus.run_revision,
        rationale: "Attempting to overwrite without supersedes",
      };
      await expect(submitStage(updatedStatus, duplicateSubmission, store)).rejects.toThrow(
        /already exists; supersedes must include its exact accepted verdict reference/,
      );

      // Explicit supersession succeeds and invalidates prior ref
      const accumulated = (await store.getJson<{ verdict_refs: Record<string, string> }>(
        updatedStatus.stage_roots.S01_accumulated!,
      ))!;
      const supersedingSubmission: WorkSubmission = {
        ...submission,
        run_revision: updatedStatus.run_revision,
        supersedes: [accumulated.verdict_refs[targetSkillId]],
        rationale: "Refined atomization with updated boundary.",
      };
      const superResult = await submitStage(updatedStatus, supersedingSubmission, store);
      expect(superResult.resolved_keys).toContain(targetSkillId);
      expect(superResult.invalidated_refs).toContain(`verdict:${targetSkillId}`);

      // Foreign reference rejection
      const foreignSubmission: WorkSubmission = {
        request_id: workSet.request.request_id,
        run_id: status.run_id,
        run_revision: updatedStatus.run_revision,
        kind: "atomization",
        submitter_id: "agent:external-llm",
        verdicts: {
          "skill:foreign:nonexistent": validVerdict,
        },
        rationale: "Attempting foreign submission",
        evidence_refs: [],
      };
      await expect(submitStage(updatedStatus, foreignSubmission, store)).rejects.toThrow(
        /Foreign key not in declared scope: skill:foreign:nonexistent/,
      );
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("advances to S01 and prepares S02 basis audit when all skills are resolved", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-complete-"));
    try {
      const store = new FileAnalysisArtifactStore(tempDir);
      // Use a single-source request for fast completeness verification
      const request = compositionRequest(tempDir, [PINNED_MATT_POCOCK]);

      const storageRoot = compositionStorageRoot();
      const status = await startComposition(request, store, { storageRoot });
      const workSet = await prepareStage(status, "S01", store, { storageRoot });

      // Every skill and every non-excluded source unit is atomized.
      const allVerdicts = atomizationVerdicts(workSet);

      const fullSubmission: WorkSubmission = {
        request_id: workSet.request.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "atomization",
        submitter_id: "agent:external-llm",
        verdicts: allVerdicts,
        rationale: "Full atomization of all Matt Pocock skills and source units.",
        evidence_refs: Object.keys(allVerdicts).map((k) => `ref:${k}`),
      };

      const result = await submitStage(status, fullSubmission, store);
      expect(result.resolved_keys).toHaveLength(workSet.request.scope.length);
      expect(result.pending_keys).toHaveLength(0);
      expect(result.stage_status).toBe("S01_complete");

      // Verify status advanced to S01 with S02 basis audit request prepared
      const finalStatus = await getCompositionStatus(status.run_id, store);
      expect(finalStatus.stage).toBe("S01");
      expect(finalStatus.status).toBe("advanced");
      expect(finalStatus.stage_roots.S01).toMatch(/^[a-f0-9]{64}$/);

      expect(finalStatus.next_request).toBeDefined();
      expect(finalStatus.next_request?.stage).toBe("S02");
      expect(finalStatus.next_request?.kind).toBe("basis-audit");
      // The inline S02 stub scopes the atoms; prepareStage expands it to the
      // full atom, obligation, and source-unit scope.
      expect(finalStatus.next_request?.scope).toHaveLength(38);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("exposes compose prepare, show, submit, and continue through the CLI", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-cli-atom-"));
    const reqFile = join(tempDir, "request.json");
    const subFile = join(tempDir, "submission.json");
    const storageRoot = compositionStorageRoot();
    try {
      const requestPayload = compositionRequest(tempDir, [PINNED_MATT_POCOCK]);
      await writeFile(reqFile, JSON.stringify(requestPayload, null, 2), "utf8");

      // 1. compose start
      const startRes = await runMetisCli([
        "compose", "start", "--request", reqFile, "--out", tempDir, "--json",
      ], { storageRoot });
      expect(startRes.exitCode).toBe(0);
      const startJson = JSON.parse(startRes.stdout).data;
      const runId = startJson.run_id;
      const runRevision = startJson.run_revision;

      // 2. compose prepare --run <id> --stage S01
      const prepRes = await runMetisCli([
        "compose", "prepare", "--run", runId, "--stage", "S01", "--out", tempDir, "--json",
      ], { storageRoot });
      expect(prepRes.exitCode).toBe(0);
      const prepJson = JSON.parse(prepRes.stdout).data;
      const requestId = prepJson.request.request_id;
      const targetSkillId = prepJson.request.scope[0];
      const chunk = prepJson.evidence_chunks[targetSkillId];

      // 3. compose show --request <id> --page 1
      const showRes = await runMetisCli([
        "compose", "show", "--request", requestId, "--page", "1", "--out", tempDir, "--json",
      ], { storageRoot });
      expect(showRes.exitCode).toBe(0);
      const showJson = JSON.parse(showRes.stdout).data;
      expect(showJson.items).toHaveLength(10);

      // 4. compose submit --run <id> --submission <file>
      const submission: WorkSubmission = {
        request_id: requestId,
        run_id: runId,
        run_revision: runRevision,
        kind: "atomization",
        submitter_id: "agent:external-llm",
        verdicts: {
          [targetSkillId]: skillAtomizationVerdict(targetSkillId, chunk, {
            atomRef: `cmp:${targetSkillId}:Operations:op`,
            obligationRef: `ob:${targetSkillId}:rule`,
            normativeStatement: `Operation for ${targetSkillId}`,
          }),
        },
        rationale: "CLI submission of first skill",
        evidence_refs: [`chunk:${chunk.file_hash}`],
      };
      await writeFile(subFile, JSON.stringify(submission, null, 2), "utf8");

      const submitRes = await runMetisCli([
        "compose", "submit", "--run", runId, "--submission", subFile, "--out", tempDir, "--json",
      ], { storageRoot });
      expect(submitRes.exitCode).toBe(0);
      const submitJson = JSON.parse(submitRes.stdout).data;
      expect(submitJson.resolved_keys).toContain(targetSkillId);

      // 5. compose continue --run <id>
      const continueRes = await runMetisCli([
        "compose", "continue", "--run", runId, "--out", tempDir, "--json",
      ], { storageRoot });
      expect(continueRes.exitCode).toBe(0);
      const contJson = JSON.parse(continueRes.stdout).data;
      expect(contJson.run_id).toBe(runId);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
