import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/index.js";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";
import type { GraphEvent } from "../../src/graph/domain.js";
import { SKILL_BUNDLE } from "../../src/skills/skill-bundle.js";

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

const node = (id: string, fields: Record<string, unknown> = {}): GraphEvent => ({
  kind: "node",
  node: {
    provenance_type: "PROPOSED",
    statement: `Statement of ${id}.`,
    ...fields,
    id,
    type: id.split("-")[0],
  } as never,
});

const edge = (source: string, type: string, target: string): GraphEvent => ({
  kind: "edge",
  edge: { source, target, type } as never,
});

function restorePermissionsRecursively(targetPath: string): void {
  try {
    chmodSync(targetPath, 0o777);
  } catch {}
  try {
    const entries = readdirSync(targetPath, { withFileTypes: true });
    for (const entry of entries) {
      const full = join(targetPath, entry.name);
      if (entry.isDirectory()) {
        restorePermissionsRecursively(full);
      } else {
        try {
          chmodSync(full, 0o777);
        } catch {}
      }
    }
  } catch {}
}

describe("Scenario: ariadne status reports Skill Bundle presence", () => {
  let projectDir: string;
  let externalDir: string;
  let savedEnv: Record<string, string | undefined> = { ...process.env };

  const createWorkspace = async () => {
    const cwd = mkdtempSync(join(tmpdir(), "ariadne-status-bundle-proj-"));
    const graph = EpistemicGraph.open(join(cwd, ".ariadne"));
    await graph.batch((batch) => {
      batch.writeStateProjection(
        JSON.stringify({
          schema_version: 1,
          depth_mode: "Deep",
          frontier: ["CAN-1"],
          open_unknowns: ["UNK-1"],
        }),
      );
    });
    await graph.batch((batch) => {
      batch.appendEvents([
        node("FRAME-1", { provenance_type: "FACT", title: "Ready frame" }),
        node("CAN-1", { title: "Candidate mechanism" }),
        node("EVD-1", {
          provenance_type: "MEASURED",
          verdict: "SUPPORTED",
          status: "OBSERVED",
          rung: 3,
        }),
        node("UNK-1", { provenance_type: "UNKNOWN" }),
        edge("CAN-1", "derived_from", "FRAME-1"),
        edge("EVD-1", "supports", "CAN-1"),
      ]);
    });
    return cwd;
  };

  const invoke = async (args: string[], cwd = projectDir) => {
    const stdout = capture();
    const stderr = capture();
    const code = await runCli(args, {
      cwd,
      stdout: stdout.stream,
      stderr: stderr.stream,
    });
    return {
      code,
      stdout: stdout.text(),
      stderr: stderr.text(),
    };
  };

  beforeEach(async () => {
    savedEnv = { ...process.env };
    projectDir = await createWorkspace();
    externalDir = mkdtempSync(join(tmpdir(), "ariadne-status-bundle-ext-"));
  });

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, savedEnv);

    if (projectDir) {
      restorePermissionsRecursively(projectDir);
      rmSync(projectDir, { recursive: true, force: true });
    }
    if (externalDir) {
      restorePermissionsRecursively(externalDir);
      rmSync(externalDir, { recursive: true, force: true });
    }
  });

  it("Scenario: Status in workspace with missing Skill Bundle reports Skill bundle: missing and names fix", async () => {
    // Given an initialized workspace without the Skill Bundle installed
    // When the user runs `ariadne status`
    const result = await invoke(["status"]);

    // Then exit code is 0
    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");

    // And stdout includes the missing Skill bundle line and the fix command
    expect(result.stdout).toContain("Skill bundle: missing");
    expect(result.stdout).toContain(
      "Fix: run `ariadne install` to install the Skill Bundle into .agents/skills",
    );

    // And standard graph status lines remain intact
    expect(result.stdout).toContain("Ariadne status");
    expect(result.stdout).toContain("Depth mode: Deep");
    expect(result.stdout).toContain("CAN-1");
    expect(result.stdout).toContain("UNK-1");
    expect(result.stdout).toContain("Graph health: healthy");

    // And status with a FRAME id includes continuation before the skill-bundle block
    const frameResult = await invoke(["status", "FRAME-1"]);
    expect(frameResult.code).toBe(0);
    expect(frameResult.stderr).toBe("");
    expect(frameResult.stdout).toContain("Next action (ready): Record the decision for CAN-1");
    expect(frameResult.stdout).toContain("Skill bundle: missing");
    expect(frameResult.stdout).toContain(
      "Fix: run `ariadne install` to install the Skill Bundle into .agents/skills",
    );
  });

  it("Scenario: Status in workspace with installed Skill Bundle reports Skill bundle: installed", async () => {
    // Given the Skill Bundle is installed into the workspace
    const installResult = await invoke(["install"]);
    expect(installResult.code).toBe(0);

    // When the user runs `ariadne status`
    const result = await invoke(["status"]);

    // Then exit code is 0
    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");

    // And stdout reports installed
    expect(result.stdout).toContain("Skill bundle: installed");

    // And does NOT report missing or name any fix
    expect(result.stdout).not.toContain("Skill bundle: missing");
    expect(result.stdout).not.toContain("Fix: run `ariadne install`");

    // And standard graph status lines remain intact
    expect(result.stdout).toContain("Ariadne status");
    expect(result.stdout).toContain("Depth mode: Deep");
    expect(result.stdout).toContain("CAN-1");
    expect(result.stdout).toContain("UNK-1");
    expect(result.stdout).toContain("Graph health: healthy");

    // And status with a FRAME id includes continuation followed by installed block
    const frameResult = await invoke(["status", "FRAME-1"]);
    expect(frameResult.code).toBe(0);
    expect(frameResult.stdout).toContain("Next action (ready): Record the decision for CAN-1");
    expect(frameResult.stdout).toContain("Skill bundle: installed");
    expect(frameResult.stdout).not.toContain("Skill bundle: missing");
  });

  it("Scenario: JSON output includes skill_bundle block with status and fix", async () => {
    // Case A: Missing Skill Bundle
    const jsonMissingResult = await invoke(["status", "--json"]);
    expect(jsonMissingResult.code).toBe(0);
    expect(jsonMissingResult.stderr).toBe("");

    const parsedMissing = JSON.parse(jsonMissingResult.stdout);
    expect(parsedMissing.depth_mode).toBe("Deep");
    expect(parsedMissing.frontier).toContain("CAN-1");
    expect(parsedMissing.open_unknowns).toEqual(["UNK-1"]);
    expect(parsedMissing.graph_health.healthy).toBe(true);
    expect(parsedMissing.skill_bundle).toEqual({
      status: "missing",
      fix: "ariadne install",
    });

    // Test with --format json
    const formatJsonResult = await invoke(["status", "--format", "json"]);
    expect(formatJsonResult.code).toBe(0);
    const parsedFormat = JSON.parse(formatJsonResult.stdout);
    expect(parsedFormat.skill_bundle).toEqual({
      status: "missing",
      fix: "ariadne install",
    });

    // Case B: Installed Skill Bundle
    const installResult = await invoke(["install"]);
    expect(installResult.code).toBe(0);

    const jsonInstalledResult = await invoke(["status", "--json"]);
    expect(jsonInstalledResult.code).toBe(0);
    expect(jsonInstalledResult.stderr).toBe("");

    const parsedInstalled = JSON.parse(jsonInstalledResult.stdout);
    expect(parsedInstalled.depth_mode).toBe("Deep");
    expect(parsedInstalled.frontier).toContain("CAN-1");
    expect(parsedInstalled.open_unknowns).toEqual(["UNK-1"]);
    expect(parsedInstalled.graph_health.healthy).toBe(true);
    expect(parsedInstalled.skill_bundle).toEqual({
      status: "installed",
    });
    expect(parsedInstalled.skill_bundle.fix).toBeUndefined();
  });

  it("Scenario: Commands other than status do not emit skill-bundle block", async () => {
    // Verify report command (human and json)
    const reportResult = await invoke(["report"]);
    expect(reportResult.code).toBe(0);
    expect(reportResult.stdout).not.toContain("Skill bundle:");
    expect(reportResult.stdout).not.toContain("Fix: run `ariadne install`");

    const reportJsonResult = await invoke(["report", "--format", "json"]);
    expect(reportJsonResult.code).toBe(0);
    const parsedReport = JSON.parse(reportJsonResult.stdout);
    expect(parsedReport.skill_bundle).toBeUndefined();

    // Verify gate command (human and json)
    const gateResult = await invoke(["gate", "all"]);
    expect(gateResult.code).toBe(0);
    expect(gateResult.stdout).not.toContain("Skill bundle:");
    expect(gateResult.stdout).not.toContain("Fix: run `ariadne install`");

    const gateJsonResult = await invoke(["gate", "all", "--format", "json"]);
    expect(gateJsonResult.code).toBe(0);
    const parsedGate = JSON.parse(gateJsonResult.stdout);
    expect(parsedGate.skill_bundle).toBeUndefined();

    // Verify node list command
    const nodeResult = await invoke(["node", "list"]);
    expect(nodeResult.code).toBe(0);
    expect(nodeResult.stdout).not.toContain("Skill bundle:");
    expect(nodeResult.stdout).not.toContain("Fix: run `ariadne install`");

    // Verify briefing command
    const briefingResult = await invoke(["briefing", "FRAME-1"]);
    expect(briefingResult.code).toBe(0);
    expect(briefingResult.stdout).not.toContain("Skill bundle:");
    expect(briefingResult.stdout).not.toContain("Fix: run `ariadne install`");

    // Verify node get command
    const nodeGetResult = await invoke(["node", "get", "CAN-1"]);
    expect(nodeGetResult.code).toBe(0);
    expect(nodeGetResult.stdout).not.toContain("Skill bundle:");
    expect(nodeGetResult.stdout).not.toContain("Fix: run `ariadne install`");
  });

  it("Scenario: Status agrees with install --check on identical target", async () => {
    const projectSkillsDir = join(projectDir, ".agents", "skills");

    // 1. Initial clean workspace: both report missing
    const checkClean = await invoke(["install", "--check"]);
    expect(checkClean.code).toBe(1);
    for (const skill of SKILL_BUNDLE) {
      expect(checkClean.stdout).toContain(`  ${skill}: missing`);
    }

    const statusClean = await invoke(["status"]);
    expect(statusClean.code).toBe(0);
    expect(statusClean.stdout).toContain("Skill bundle: missing");
    expect(statusClean.stdout).toContain("Fix: run `ariadne install`");

    const statusCleanJson = await invoke(["status", "--json"]);
    expect(JSON.parse(statusCleanJson.stdout).skill_bundle).toEqual({
      status: "missing",
      fix: "ariadne install",
    });

    // 2. Fully installed workspace: both agree on match / installed
    const installRun = await invoke(["install"]);
    expect(installRun.code).toBe(0);

    const checkInstalled = await invoke(["install", "--check"]);
    expect(checkInstalled.code).toBe(0);
    for (const skill of SKILL_BUNDLE) {
      expect(checkInstalled.stdout).toContain(`  ${skill}: match`);
    }

    const statusInstalled = await invoke(["status"]);
    expect(statusInstalled.code).toBe(0);
    expect(statusInstalled.stdout).toContain("Skill bundle: installed");
    expect(statusInstalled.stdout).not.toContain("Skill bundle: missing");

    const statusInstalledJson = await invoke(["status", "--json"]);
    expect(JSON.parse(statusInstalledJson.stdout).skill_bundle).toEqual({
      status: "installed",
    });

    // 3. Content drift: modify a skill, both agree on non-match / missing
    const primeSkillMd = join(projectSkillsDir, "ariadne-prime", "SKILL.md");
    writeFileSync(primeSkillMd, "drifted content modified after install");

    const checkDrifted = await invoke(["install", "--check"]);
    expect(checkDrifted.code).toBe(1);
    expect(checkDrifted.stdout).toContain("  ariadne-prime: mismatch");

    const statusDrifted = await invoke(["status"]);
    expect(statusDrifted.code).toBe(0);
    expect(statusDrifted.stdout).toContain("Skill bundle: missing");
    expect(statusDrifted.stdout).toContain("Fix: run `ariadne install`");

    const statusDriftedJson = await invoke(["status", "--json"]);
    expect(JSON.parse(statusDriftedJson.stdout).skill_bundle).toEqual({
      status: "missing",
      fix: "ariadne install",
    });

    // 4. Partial removal: remove one skill, both agree on missing
    rmSync(join(projectSkillsDir, "ariadne-prime"), { recursive: true, force: true });

    const checkPartial = await invoke(["install", "--check"]);
    expect(checkPartial.code).toBe(1);
    expect(checkPartial.stdout).toContain("  ariadne: match");
    expect(checkPartial.stdout).toContain("  ariadne-prime: missing");

    const statusPartial = await invoke(["status"]);
    expect(statusPartial.code).toBe(0);
    expect(statusPartial.stdout).toContain("Skill bundle: missing");
    expect(statusPartial.stdout).toContain("Fix: run `ariadne install`");

    const statusPartialJson = await invoke(["status", "--json"]);
    expect(JSON.parse(statusPartialJson.stdout).skill_bundle).toEqual({
      status: "missing",
      fix: "ariadne install",
    });

    // 5. Foreign entry: replace skill with symlink, both agree on non-match / missing
    rmSync(join(projectSkillsDir, "ariadne"), { recursive: true, force: true });
    const foreignDir = join(externalDir, "foreign-ariadne");
    mkdirSync(foreignDir, { recursive: true });
    writeFileSync(join(foreignDir, "SKILL.md"), "foreign skill content");
    symlinkSync(foreignDir, join(projectSkillsDir, "ariadne"));

    const checkForeign = await invoke(["install", "--check"]);
    expect(checkForeign.code).toBe(1);
    expect(checkForeign.stdout).toContain("  ariadne: foreign");

    const statusForeign = await invoke(["status"]);
    expect(statusForeign.code).toBe(0);
    expect(statusForeign.stdout).toContain("Skill bundle: missing");
    expect(statusForeign.stdout).toContain("Fix: run `ariadne install`");

    const statusForeignJson = await invoke(["status", "--json"]);
    expect(JSON.parse(statusForeignJson.stdout).skill_bundle).toEqual({
      status: "missing",
      fix: "ariadne install",
    });
  });
});
