import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compositionStorageRoot } from "./composition-fixtures.js";
import { describe, expect, it } from "vitest";
import { runMetisCli } from "../../src/metis/cli/runner.js";
import { FileAnalysisArtifactStore } from "../../src/metis/composition/store.js";
import { getCompositionStatus, startComposition } from "../../src/metis/composition/coordinator.js";
import type { ComposeRequest } from "../../src/metis/composition/types.js";
import { Writable } from "node:stream";
import { runCli } from "../../src/cli/index.js";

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

describe("S00 Pinned Composition Start and Inventory", () => {
  it("initializes a pinned composition run over the acceptance corpus with exact skill and entry counts", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-start-"));
    try {
      const store = new FileAnalysisArtifactStore(tempDir);
      const request: ComposeRequest = {
        sources: [
          PINNED_MATT_POCOCK,
          PINNED_SUPERPOWERS,
        ],
        base_generation: "empty",
        out_dir: tempDir,
      };

      const storageRoot = compositionStorageRoot();
      const status = await startComposition(request, store, { storageRoot });

      // Basic status assertions
      expect(status.stage).toBe("S00");
      expect(status.status).toBe("awaiting_judgment");
      expect(status.run_complete).toBe(false);
      expect(status.approval_state).toBe("unapproved");
      expect(status.activation_state).toBe("inactive");
      expect(status.base_generation).toBe("empty");

      // Verify source revisions
      expect(status.sources).toHaveLength(2);
      const [matt, obra] = status.sources;

      expect(matt.framework_id).toBe("fmk:mattpocock-skills");
      expect(matt.framework_slug).toBe("mattpocock-skills");
      expect(matt.commit_sha).toBe("49dd158d1076134a641b33efb035946536778336");
      expect(matt.manifest_digest).toMatch(/^[a-f0-9]{64}$/);
      expect(matt.archive_digest).toMatch(/^[a-f0-9]{64}$/);
      expect(matt.snapshot_digest).toMatch(/^[a-f0-9]{64}$/);

      expect(obra.framework_id).toBe("fmk:obra-superpowers");
      expect(obra.framework_slug).toBe("superpowers");
      expect(obra.commit_sha).toBe("bb92a77741419a4ab5f06e711a283343f1ada0c3");
      expect(obra.registered_aliases).toContain("superpowers");

      // Acceptance corpus counts: Matt Pocock has 38 skills and 190 entries
      const mattInv = status.inventories["fmk:mattpocock-skills"];
      expect(mattInv).toBeDefined();
      expect(mattInv.skills_count).toBe(38);
      expect(mattInv.total_files).toBe(190);
      expect(mattInv.skills).toHaveLength(38);
      expect(mattInv.files).toHaveLength(190);

      // Acceptance corpus counts: Superpowers has 15 skills and 238 entries
      const obraInv = status.inventories["fmk:obra-superpowers"];
      expect(obraInv).toBeDefined();
      expect(obraInv.skills_count).toBe(15);
      expect(obraInv.total_files).toBe(238);
      expect(obraInv.skills).toHaveLength(15);
      expect(obraInv.files).toHaveLength(238);

      // Total pending obligations for S01 atomization = 38 + 15 = 53
      const pendingSkillObligations = status.pending_obligations.filter((obligation) => !obligation.scope_key.startsWith("source_unit:"));
      const pendingSourceUnitObligations = status.pending_obligations.filter((obligation) => obligation.scope_key.startsWith("source_unit:"));
      // Preserve the 53-skill scope while accounting for every included inventory unit.
      expect(pendingSkillObligations).toHaveLength(53);
      expect(pendingSourceUnitObligations).toHaveLength(44);
      expect(status.pending_obligations).toHaveLength(97);
      expect(status.pending_obligations.every((o) => o.stage === "S01")).toBe(true);
      expect(status.pending_obligations.every((o) => o.requirement_ids.includes("R02"))).toBe(true);

      // Verify next request prepared for S01
      expect(status.next_request).toBeDefined();
      expect(status.next_request?.stage).toBe("S01");
      expect(status.next_request?.kind).toBe("atomization");
      expect(status.next_request?.scope.filter((scopeKey) => !scopeKey.startsWith("source_unit:"))).toHaveLength(53);
      expect(status.next_request?.scope.filter((scopeKey) => scopeKey.startsWith("source_unit:"))).toHaveLength(44);
      expect(status.next_request?.scope).toHaveLength(97);

      // Verify store persistence
      const loaded = await getCompositionStatus(status.run_id, store);
      expect(loaded.run_id).toBe(status.run_id);
      expect(loaded.stage_roots.S00).toBe(status.stage_roots.S00);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("exposes compose start and compose status through the ariadne metis CLI with JSON envelope", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-cli-"));
    const reqFile = join(tempDir, "request.json");
    const storageRoot = compositionStorageRoot();
    try {
      const requestPayload: ComposeRequest = {
        sources: [PINNED_MATT_POCOCK, PINNED_SUPERPOWERS],
        base_generation: "empty",
        out_dir: tempDir,
      };
      await writeFile(reqFile, JSON.stringify(requestPayload, null, 2), "utf8");

      // Execute ariadne metis compose start
      const startResult = await runMetisCli([
        "compose",
        "start",
        "--request",
        reqFile,
        "--out",
        tempDir,
        "--json",
      ], { storageRoot });

      expect(startResult.exitCode).toBe(0);
      const startJson = JSON.parse(startResult.stdout);
      expect(startJson.status).toBe("success");
      expect(startJson.data.stage).toBe("S00");
      expect(startJson.data.run_complete).toBe(false);

      const runId = startJson.data.run_id;
      expect(runId).toMatch(/^run-[a-f0-9]{16}$/);

      // Execute ariadne metis compose status
      const statusResult = await runMetisCli([
        "compose",
        "status",
        "--run",
        runId,
        "--out",
        tempDir,
        "--json",
      ], { storageRoot });

      expect(statusResult.exitCode).toBe(0);
      const statusJson = JSON.parse(statusResult.stdout);
      expect(statusJson.status).toBe("success");
      expect(statusJson.data.run_id).toBe(runId);
      expect(statusJson.data.pending_obligations.filter((obligation: { scope_key: string }) => !obligation.scope_key.startsWith("source_unit:"))).toHaveLength(53);
      expect(statusJson.data.pending_obligations.filter((obligation: { scope_key: string }) => obligation.scope_key.startsWith("source_unit:"))).toHaveLength(44);
      expect(statusJson.data.pending_obligations).toHaveLength(97);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("exposes compose through the ariadne metis CLI", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-bridge-"));
    const reqFile = join(tempDir, "request.json");
    const storageRoot = compositionStorageRoot();
    try {
      const requestPayload: ComposeRequest = {
        sources: [PINNED_MATT_POCOCK],
        base_generation: "empty",
        out_dir: tempDir,
      };
      await writeFile(reqFile, JSON.stringify(requestPayload, null, 2), "utf8");

      const stdoutChunks: string[] = [];
      const stderrChunks: string[] = [];
      const stdoutStream = new Writable({
        write(chunk, encoding, callback) {
          stdoutChunks.push(chunk.toString());
          callback();
        },
      });
      const stderrStream = new Writable({
        write(chunk, encoding, callback) {
          stderrChunks.push(chunk.toString());
          callback();
        },
      });

      const exitCode = await runCli(
        ["metis", "compose", "start", "--request", reqFile, "--out", tempDir, "--storage-root", storageRoot, "--json"],
        { cwd: process.cwd(), stdout: stdoutStream, stderr: stderrStream },
      );

      expect(exitCode).toBe(0);
      const parsed = JSON.parse(stdoutChunks.join(""));
      expect(parsed.status).toBe("success");
      expect(parsed.data.inventories["fmk:mattpocock-skills"].skills_count).toBe(38);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("pins the S11 approval policy through the ariadne metis compose CLI", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-policy-"));
    const reqFile = join(tempDir, "request.json");
    const policyFile = join(tempDir, "policy.json");
    const storageRoot = compositionStorageRoot();
    try {
      await writeFile(reqFile, JSON.stringify({
        sources: [PINNED_MATT_POCOCK],
        base_generation: "empty",
        out_dir: tempDir,
      } satisfies ComposeRequest, null, 2), "utf8");
      await writeFile(policyFile, JSON.stringify({
        schema_version: "1.0.0",
        policy_version: "mandatory-live-evidence-1",
        trusted_hosts: ["ariadne-runner-host"],
        required_evidence_provenance: ["live_host_execution"],
        allow_surrogate_replay: false,
        allow_untrusted_self_report: false,
      }, null, 2), "utf8");

      const started = await runMetisCli(["compose", "start", "--request", reqFile, "--out", tempDir, "--json"], { storageRoot });
      expect(started.exitCode).toBe(0);
      const run = JSON.parse(started.stdout).data as { run_id: string; run_revision: string };

      const stdoutChunks: string[] = [];
      const stderrChunks: string[] = [];
      const exitCode = await runCli(
        [
          "metis", "compose", "policy",
          "--run", run.run_id,
          "--policy", policyFile,
          "--expected-revision", run.run_revision,
          "--out", tempDir,
          "--storage-root", storageRoot,
          "--json",
        ],
        {
          cwd: process.cwd(),
          stdout: new Writable({ write(chunk, _encoding, callback) { stdoutChunks.push(chunk.toString()); callback(); } }),
          stderr: new Writable({ write(chunk, _encoding, callback) { stderrChunks.push(chunk.toString()); callback(); } }),
        },
      );

      expect(exitCode, stderrChunks.join("")).toBe(0);
      const status = JSON.parse(stdoutChunks.join("")).data;
      expect(status.stage_roots.S11_policy).toMatch(/^[a-f0-9]{64}$/);
      expect(status.approval_state).toBe("unapproved");
      expect(status.run_revision).not.toBe(run.run_revision);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("fails closed on missing snapshot or invalid manifest", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-err-"));
    const reqFile = join(tempDir, "invalid-req.json");
    try {
      const requestPayload: ComposeRequest = {
        sources: [
          {
            framework_id: "fmk:nonexistent",
            commit_sha: "0000000000000000000000000000000000000000",
          },
        ],
        out_dir: tempDir,
      };
      await writeFile(reqFile, JSON.stringify(requestPayload, null, 2), "utf8");

      const result = await runMetisCli([
        "compose",
        "start",
        "--request",
        reqFile,
        "--out",
        tempDir,
        "--json",
      ]);

      expect(result.exitCode).toBe(2);
      const parsed = JSON.parse(result.stdout);
      expect(parsed.status).toBe("error");
      expect(["COMPOSE_ERROR", "SNAPSHOT_NOT_FOUND"]).toContain(parsed.diagnostics[0].code);
      expect(parsed.diagnostics[0].message).toContain("Missing snapshot manifest");
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
