import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { runEvolutionLabCli } from "../../src/evolution-lab/cli/runner.js";
import { FileAnalysisArtifactStore } from "../../src/evolution-lab/composition/store.js";
import { submitAtomization } from "../../src/evolution-lab/composition/atomization.js";
import {
  continueComposition,
  getCompositionStatus,
  prepareStage,
  showWorkRequest,
  startComposition,
  submitStage,
} from "../../src/evolution-lab/composition/coordinator.js";
import type {
  ComposeRequest,
  RunStatus,
  SkillEvidenceChunk,
  SkillAtomizationVerdict,
  WorkSubmission,
} from "../../src/evolution-lab/composition/types.js";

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

describe("S01 Revision-Bound External Atomization", () => {
  it("converges one-shot and reverse-order resumed batches on the same complete accepted root", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-atomization-convergence-"));
    try {
      const source = {
        framework_id: "fmk:fixture",
        framework_slug: "fixture",
        commit_sha: "c".repeat(40),
        tree_hash: "tree-fixture",
        snapshot_digest: "snapshot-fixture",
        manifest_digest: "manifest-fixture",
        archive_digest: "archive-fixture",
        discovery_config_version: "v1",
        repository_locator: "fixture://source",
      };
      const skillIds = ["skill:fixture:alpha", "skill:fixture:beta"];
      const skills = skillIds.map((skillId) => ({
        skill_id: skillId,
        name: skillId,
        primary_path: `${skillId.split(":").at(-1)}/SKILL.md`,
        sha256: "a".repeat(64),
        byte_size: 1,
      }));
      const request = {
        request_id: "request:s01:convergence",
        run_id: "run:atomization-convergence",
        run_revision: "rev-001",
        stage: "S01" as const,
        kind: "atomization",
        scope: skillIds,
        pending_keys: skillIds,
        expected_schema: "SourceIRSetProposal",
        hard_constraints: [],
        created_at: "2026-10-21T00:00:00.000Z",
      };
      const makeStatus = (): RunStatus => ({
        run_id: request.run_id,
        run_revision: request.run_revision,
        stage: "S00",
        status: "in_progress",
        run_complete: false,
        approval_state: "unapproved",
        activation_state: "inactive",
        base_generation: "empty",
        sources: [source],
        inventories: {
          [source.framework_id]: {
            framework_id: source.framework_id,
            commit_sha: source.commit_sha,
            total_files: skills.length,
            skills_count: skills.length,
            commands_count: 0,
            files: [],
            skills,
            commands: [],
            exclusions: [],
            snapshot_inventory_root: "inventory-fixture",
          },
        },
        pending_obligations: [],
        next_request: structuredClone(request),
        stage_roots: {},
        created_at: request.created_at,
        updated_at: request.created_at,
      });
      const verdicts = Object.fromEntries(skillIds.map((skillId) => {
        const path = skills.find((skill) => skill.skill_id === skillId)!.primary_path;
        const span = {
          source_ref: `src:${skillId}`,
          path,
          file_hash: "b".repeat(64),
          byte_range: [0, 1] as [number, number],
          role: "body",
        };
        return [skillId, {
          skill_id: skillId,
          atoms: [{
            ref: `atom:${skillId}`,
            dimension: "Operations" as const,
            normative_statement: `Operation for ${skillId}`,
            spans: [span],
            origin: "source" as const,
          }],
          obligations: [{
            ref: `ob:${skillId}`,
            skill_membership: skillId,
            normative_statement: `Requirement for ${skillId}`,
            spans: [span],
          }],
          relationships: [],
        }];
      }));

      const oneShotStore = new FileAnalysisArtifactStore(join(tempDir, "one-shot"));
      const resumedStore = new FileAnalysisArtifactStore(join(tempDir, "resumed"));
      const oneShotStatus = makeStatus();
      const resumedStatus = makeStatus();
      await submitAtomization(oneShotStatus, {
        request_id: request.request_id,
        run_id: request.run_id,
        kind: "atomization",
        submitter_id: "judge:fixture",
        verdicts,
        rationale: "same accepted inputs",
        evidence_refs: [],
      }, oneShotStore);

      for (const skillId of [...skillIds].reverse()) {
        await submitAtomization(resumedStatus, {
          request_id: request.request_id,
          run_id: request.run_id,
          kind: "atomization",
          submitter_id: "judge:fixture",
          verdicts: { [skillId]: verdicts[skillId] },
          rationale: "same accepted inputs in resumed batches",
          evidence_refs: [],
        }, resumedStore);
      }

      expect(resumedStatus.stage_roots.S01).toBe(oneShotStatus.stage_roots.S01);
      expect(await resumedStore.getJson(resumedStatus.stage_roots.S01!)).toEqual(
        await oneShotStore.getJson(oneShotStatus.stage_roots.S01!),
      );
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("prepares S01 atomization work request with full source spans and paginates evidence", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-atom-"));
    try {
      const store = new FileAnalysisArtifactStore(tempDir);
      const request: ComposeRequest = {
        sources: [PINNED_MATT_POCOCK, PINNED_SUPERPOWERS],
        base_generation: "empty",
        out_dir: tempDir,
      };

      const storageRoot = resolve(process.cwd(), ".harness-lab");
      const status = await startComposition(request, store, { storageRoot });
      const workSet = await prepareStage(status, "S01", store, { storageRoot });

      expect(workSet.request.stage).toBe("S01");
      expect(workSet.request.kind).toBe("atomization");
      expect(workSet.request.scope).toHaveLength(53);

      // Verify each evidence chunk has frontmatter, sections, and raw content
      const chunkKeys = Object.keys(workSet.evidence_chunks);
      expect(chunkKeys).toHaveLength(53);

      const firstKey = chunkKeys[0];
      const chunk = workSet.evidence_chunks[firstKey];
      expect(chunk.frontmatter_span.byte_range[1]).toBeGreaterThan(0);
      expect(chunk.sections.length).toBeGreaterThan(0);
      expect(chunk.raw_content.length).toBeGreaterThan(0);

      // Test showWorkRequest pagination
      const page1 = await showWorkRequest(workSet.request.request_id, store, 1, 10);
      expect(page1.page).toBe(1);
      expect(page1.total_items).toBe(53);
      expect(page1.total_pages).toBe(6);
      expect(page1.items).toHaveLength(10);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("accumulates partial submissions, enforces idempotency, and rejects duplicate or conflicting keys", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-accum-"));
    try {
      const store = new FileAnalysisArtifactStore(tempDir);
      const request: ComposeRequest = {
        sources: [PINNED_MATT_POCOCK],
        base_generation: "empty",
        out_dir: tempDir,
      };

      const storageRoot = resolve(process.cwd(), ".harness-lab");
      const status = await startComposition(request, store, { storageRoot });
      const workSet = await prepareStage(status, "S01", store, { storageRoot });

      const targetSkillId = workSet.request.scope[0];
      const chunk = workSet.evidence_chunks[targetSkillId];

      const validVerdict: SkillAtomizationVerdict = {
        skill_id: targetSkillId,
        atoms: [
          {
            ref: `cmp:${targetSkillId}:Operations:execute`,
            dimension: "Operations",
            normative_statement: "Execute the primary skill operation.",
            spans: [chunk.sections[0].span],
            origin: "source",
          },
        ],
        obligations: [
          {
            ref: `ob:${targetSkillId}:mandatory_rule`,
            skill_membership: targetSkillId,
            normative_statement: "Must follow the documented rule.",
            spans: [chunk.sections[0].span],
            strength: "mandatory",
          },
        ],
        relationships: [],
      };

      const submission: WorkSubmission = {
        request_id: workSet.request.request_id,
        run_id: status.run_id,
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
      expect(result.pending_keys).toHaveLength(37); // 38 - 1 = 37 remaining
      expect(result.stage_status).toBe("S01_pending");

      // Verify status remains awaiting_judgment because S01 is partial
      const updatedStatus = await getCompositionStatus(status.run_id, store);
      expect(updatedStatus.stage).toBe("S00");
      expect(updatedStatus.status).toBe("awaiting_judgment");
      const acceptedSourceIR = await store.getJson<{ verdict_refs?: Record<string, string> }>(
        updatedStatus.stage_roots.S01_accumulated!,
      );
      const verdictRef = acceptedSourceIR?.verdict_refs?.[targetSkillId];
      expect(verdictRef).toBeDefined();
      const evidenceChunk = chunk as SkillEvidenceChunk;
      const sourceRevision = updatedStatus.sources.find((source) => source.framework_id === evidenceChunk.framework_id)!;
      const sourceInputRef = `source:${sourceRevision.framework_id}:${sourceRevision.commit_sha}:${sourceRevision.snapshot_digest}`;
      const span = evidenceChunk.sections[0].span;
      expect(updatedStatus.result_dependencies?.[verdictRef!]).toEqual(expect.arrayContaining([
        `source-span:${sourceInputRef}:${targetSkillId}:${span.path}:${span.file_hash}:${span.byte_range[0]}:${span.byte_range[1]}`,
        `source-context:${sourceInputRef}:${targetSkillId}:${span.path}:${span.file_hash}`,
      ]));

      // Idempotency: exact same submission returns prior receipt
      const idempResult = await submitStage(updatedStatus, submission, store);
      expect(idempResult.accepted_submission_ref).toBe(result.accepted_submission_ref);

      // Conflict: submitting the same skill key again without supersedes fails
      const duplicateSubmission: WorkSubmission = {
        ...submission,
        rationale: "Attempting to overwrite without supersedes",
      };
      await expect(submitStage(updatedStatus, duplicateSubmission, store)).rejects.toThrow(
        /already exists without explicit supersession/,
      );

      // Explicit supersession succeeds and invalidates prior ref
      const supersedingSubmission: WorkSubmission = {
        ...submission,
        supersedes: [targetSkillId],
        rationale: "Refined atomization with updated boundary.",
      };
      const superResult = await submitStage(updatedStatus, supersedingSubmission, store);
      expect(superResult.resolved_keys).toContain(targetSkillId);
      expect(superResult.invalidated_refs).toContain(`verdict:${targetSkillId}`);

      // Foreign reference rejection
      const foreignSubmission: WorkSubmission = {
        request_id: workSet.request.request_id,
        run_id: status.run_id,
        kind: "atomization",
        submitter_id: "agent:external-llm",
        verdicts: {
          "skill:foreign:nonexistent": validVerdict,
        },
        rationale: "Attempting foreign submission",
        evidence_refs: [],
      };
      await expect(submitStage(updatedStatus, foreignSubmission, store)).rejects.toThrow(
        /Foreign skill ID not in declared scope/,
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
      const request: ComposeRequest = {
        sources: [PINNED_MATT_POCOCK],
        base_generation: "empty",
        out_dir: tempDir,
      };

      const storageRoot = resolve(process.cwd(), ".harness-lab");
      const status = await startComposition(request, store, { storageRoot });
      const workSet = await prepareStage(status, "S01", store, { storageRoot });

      // Build verdicts for all 38 skills
      const allVerdicts: Record<string, SkillAtomizationVerdict> = {};
      for (const skillId of workSet.request.scope) {
        const chunk = workSet.evidence_chunks[skillId];
        allVerdicts[skillId] = {
          skill_id: skillId,
          atoms: [
            {
              ref: `cmp:${skillId}:Operations:op`,
              dimension: "Operations",
              normative_statement: `Operation for ${skillId}`,
              spans: [chunk.sections[0].span],
              origin: "source",
            },
          ],
          obligations: [
            {
              ref: `ob:${skillId}:rule`,
              skill_membership: skillId,
              normative_statement: `Obligation for ${skillId}`,
              spans: [chunk.sections[0].span],
            },
          ],
          relationships: [],
        };
      }

      const fullSubmission: WorkSubmission = {
        request_id: workSet.request.request_id,
        run_id: status.run_id,
        kind: "atomization",
        submitter_id: "agent:external-llm",
        verdicts: allVerdicts,
        rationale: "Full atomization of all 38 Matt Pocock skills.",
        evidence_refs: Object.keys(allVerdicts).map((k) => `ref:${k}`),
      };

      const result = await submitStage(status, fullSubmission, store);
      expect(result.resolved_keys).toHaveLength(38);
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
      expect(finalStatus.next_request?.scope).toHaveLength(38); // 38 atoms
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("exposes compose prepare, show, submit, and continue through the CLI", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-cli-atom-"));
    const reqFile = join(tempDir, "request.json");
    const subFile = join(tempDir, "submission.json");
    try {
      const requestPayload: ComposeRequest = {
        sources: [PINNED_MATT_POCOCK],
        base_generation: "empty",
        out_dir: tempDir,
      };
      await writeFile(reqFile, JSON.stringify(requestPayload, null, 2), "utf8");

      // 1. compose start
      const startRes = await runEvolutionLabCli([
        "compose", "start", "--request", reqFile, "--out", tempDir, "--json",
      ]);
      expect(startRes.exitCode).toBe(0);
      const runId = JSON.parse(startRes.stdout).data.run_id;

      // 2. compose prepare --run <id> --stage S01
      const prepRes = await runEvolutionLabCli([
        "compose", "prepare", "--run", runId, "--stage", "S01", "--out", tempDir, "--json",
      ]);
      expect(prepRes.exitCode).toBe(0);
      const prepJson = JSON.parse(prepRes.stdout).data;
      const requestId = prepJson.request.request_id;
      const targetSkillId = prepJson.request.scope[0];
      const chunk = prepJson.evidence_chunks[targetSkillId];

      // 3. compose show --request <id> --page 1
      const showRes = await runEvolutionLabCli([
        "compose", "show", "--request", requestId, "--page", "1", "--out", tempDir, "--json",
      ]);
      expect(showRes.exitCode).toBe(0);
      const showJson = JSON.parse(showRes.stdout).data;
      expect(showJson.items).toHaveLength(10);

      // 4. compose submit --run <id> --submission <file>
      const submission: WorkSubmission = {
        request_id: requestId,
        run_id: runId,
        kind: "atomization",
        submitter_id: "agent:external-llm",
        verdicts: {
          [targetSkillId]: {
            skill_id: targetSkillId,
            atoms: [
              {
                ref: `cmp:${targetSkillId}:Operations:op`,
                dimension: "Operations",
                normative_statement: `Operation for ${targetSkillId}`,
                spans: [chunk.sections[0].span],
                origin: "source",
              },
            ],
            obligations: [
              {
                ref: `ob:${targetSkillId}:rule`,
                skill_membership: targetSkillId,
                normative_statement: `Rule for ${targetSkillId}`,
                spans: [chunk.sections[0].span],
              },
            ],
            relationships: [],
          },
        },
        rationale: "CLI submission of first skill",
        evidence_refs: [`chunk:${chunk.file_hash}`],
      };
      await writeFile(subFile, JSON.stringify(submission, null, 2), "utf8");

      const submitRes = await runEvolutionLabCli([
        "compose", "submit", "--run", runId, "--submission", subFile, "--out", tempDir, "--json",
      ]);
      expect(submitRes.exitCode).toBe(0);
      const submitJson = JSON.parse(submitRes.stdout).data;
      expect(submitJson.resolved_keys).toContain(targetSkillId);

      // 5. compose continue --run <id>
      const continueRes = await runEvolutionLabCli([
        "compose", "continue", "--run", runId, "--out", tempDir, "--json",
      ]);
      expect(continueRes.exitCode).toBe(0);
      const contJson = JSON.parse(continueRes.stdout).data;
      expect(contJson.run_id).toBe(runId);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
