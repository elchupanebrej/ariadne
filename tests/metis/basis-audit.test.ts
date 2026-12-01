import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  FrameworkRegistry,
  runMetisCli,
  type FrameworkSourceConfig,
} from "../../src/metis/index.js";
import { resolveBasisAuditPath, resolveBasisReviewPath, resolveEvidenceBundlePath } from "../../src/metis/ingestion/storage.js";

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map(async (path) => {
    await makeWritable(path);
    await rm(path, { recursive: true, force: true });
  }));
});

describe("audit semantic basis coverage and independence (ticket 29)", () => {
  it("prepares the evidence+component set, accepts distinctness+coverage judgments, and reports a successful basis", async () => {
    const fixture = await createFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);
    await syncPrepareAndDecompose(fixture);
    const chunks = await readChunkIds(fixture);

    const prepared = await runMetisCli(
      ["basis-prepare", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(prepared.exitCode).toBe(0);
    expect(parseEnvelope(prepared.stdout)).toMatchObject({
      status: "success",
      command: "basis-prepare",
      diagnostics: [],
    });
    expect(parseEnvelope(prepared.stdout).data).toMatchObject({
      framework_id: fixture.framework.framework_id,
      commit_sha: fixture.commitSha,
      component_count: 2,
      chunk_ids: chunks,
    });
    const review = JSON.parse(
      await readFile(reviewPath(fixture), "utf8"),
    ) as {
      components: Array<{ id: string; dimension: string; normative_statement: string; provenance: { commit_sha: string; file_path: string } }>;
      chunks: Array<{ chunk_id: string; source_path: string; content: string; content_hash: string }>;
      remainder: Array<{ slice_id: string; source_path: string }>;
    };
    expect(review.components.map((entry) => entry.id).sort()).toEqual(
      [operationId(), policyId()].sort(),
    );
    // The review packet is self-contained: complete source evidence plus
    // provenance-bound components, so the external LLM judges from the artifact.
    expect(review.chunks.map((chunk) => chunk.chunk_id).sort()).toEqual(chunks);
    expect(review.chunks.every((chunk) => chunk.content.length > 0 && /^[0-9a-f]{64}$/.test(chunk.content_hash))).toBe(true);
    expect(review.components.every((entry) => entry.provenance.commit_sha === fixture.commitSha && entry.normative_statement.length > 0)).toBe(true);
    expect(review.remainder.map((slice) => slice.source_path)).toEqual(["notes/freeform.md"]);

    await writeJudgments(fixture, buildBasisSubmission(fixture, chunks, [
      {
        component_id: operationId(),
        evidence_chunk_ids: [chunks[0]!],
        rationale: "The check operation means something no other component states.",
        uncertainty: 0.1,
        verdict: "confident",
      },
      {
        component_id: policyId(),
        evidence_chunk_ids: [chunks[1]!],
        rationale: "The secrecy guardrail means something no other component states.",
        uncertainty: 0.15,
        verdict: "confident",
      },
    ], {
      evidence_chunk_ids: chunks,
      rationale: "Together the two components cover every in-scope source chunk.",
      uncertainty: 0.1,
      verdict: "confident",
    }));
    const submitted = await runMetisCli(
      ["basis-submit", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--judgments", "basis-a.json", "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(submitted.exitCode).toBe(0);
    expect(parseEnvelope(submitted.stdout)).toMatchObject({
      status: "success",
      command: "basis-submit",
      diagnostics: [],
    });
    expect(parseEnvelope(submitted.stdout).data).toMatchObject({
      framework_id: fixture.framework.framework_id,
      commit_sha: fixture.commitSha,
      successful: true,
    });

    const status = await runMetisCli(
      ["basis-continue", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(parseEnvelope(status.stdout).data).toMatchObject({
      successful: true,
      component_count: 2,
      assessed_component_ids: [operationId(), policyId()].sort(),
      unassessed_component_ids: [],
      redundant_component_ids: [],
      uncertain_component_ids: [],
      coverage_verdict: "confident",
      uncovered_chunk_ids: [],
    });

    const persisted = JSON.parse(
      await readFile(auditPath(fixture), "utf8"),
    ) as {
      assessments: Array<{ rationale: string; uncertainty: number; verdict: string }>;
      coverage: { rationale: string; uncertainty: number; verdict: string };
    };
    expect(persisted.assessments).toHaveLength(2);
    expect(persisted.coverage).toMatchObject({
      rationale: expect.stringMatching(/.+/),
      uncertainty: expect.any(Number),
      verdict: "confident",
    });
  });

  it("rejects invalid basis submissions without persisting them", async () => {
    const fixture = await createFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);
    await syncPrepareAndDecompose(fixture);
    const chunks = await readChunkIds(fixture);

    const cases: Array<{ name: string; mutate: (payload: BasisPayload) => void }> = [
      {
        name: "assessment for an unknown component",
        mutate: (payload) => {
          payload.assessments[0]!.component_id = "cmp:basis-fixture:ghost:Contracts:nowhere";
        },
      },
      {
        name: "assessment referencing an unknown evidence chunk",
        mutate: (payload) => {
          payload.assessments[0]!.evidence_chunk_ids = ["ev:basis-fixture:deadbeef:nowhere:000000000000"];
        },
      },
      {
        name: "duplicate assessment for the same component",
        mutate: (payload) => {
          payload.assessments.push({ ...payload.assessments[0]! });
        },
      },
      {
        name: "coverage referencing an unknown evidence chunk",
        mutate: (payload) => {
          payload.coverage!.evidence_chunk_ids = ["ev:basis-fixture:deadbeef:nowhere:000000000000"];
        },
      },
      {
        name: "submission bound to another revision",
        mutate: (payload) => {
          payload.commit_sha = "0000000000000000000000000000000000000000";
        },
      },
    ];

    for (const kase of cases) {
      const payload = buildBasisSubmission(fixture, chunks, [
        {
          component_id: operationId(),
          evidence_chunk_ids: [chunks[0]!],
          rationale: "Distinct.",
          uncertainty: 0.1,
          verdict: "confident",
        },
      ], {
        evidence_chunk_ids: chunks,
        rationale: "Covers.",
        uncertainty: 0.1,
        verdict: "confident",
      });
      kase.mutate(payload);
      await writeJudgments(fixture, payload, "basis-bad.json");
      const result = await runMetisCli(
        ["basis-submit", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--judgments", "basis-bad.json", "--json"],
        { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
      );
      expect(result.exitCode, kase.name).toBe(1);
      expect(parseEnvelope(result.stdout).status).toBe("error");
    }
    await expect(readFile(auditPath(fixture), "utf8")).rejects.toThrow();
  });

  it("keeps negative, uncertain, and incomplete basis judgments visible and never successful", async () => {
    const fixture = await createFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);
    await syncPrepareAndDecompose(fixture);
    const chunks = await readChunkIds(fixture);

    // Redundant component: accepted but the basis is not successful.
    await writeJudgments(fixture, buildBasisSubmission(fixture, chunks, [
      {
        component_id: operationId(),
        evidence_chunk_ids: [chunks[0]!],
        rationale: "Distinct.",
        uncertainty: 0.1,
        verdict: "confident",
      },
      {
        component_id: policyId(),
        evidence_chunk_ids: [chunks[1]!],
        rationale: "The guardrail restates the check obligation.",
        uncertainty: 0.2,
        verdict: "negative",
      },
    ], {
      evidence_chunk_ids: chunks,
      rationale: "Covers.",
      uncertainty: 0.1,
      verdict: "confident",
    }));
    const redundant = await runMetisCli(
      ["basis-submit", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--judgments", "basis-a.json", "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(redundant.exitCode).toBe(0);
    expect(parseEnvelope(redundant.stdout).data).toMatchObject({ successful: false });

    // Uncertain coverage over an incomplete chunk set: still not successful.
    await writeJudgments(fixture, buildBasisSubmission(fixture, chunks, [], {
      evidence_chunk_ids: [chunks[0]!],
      rationale: "Unsure whether the guard chunk is covered.",
      uncertainty: 0.6,
      verdict: "uncertain",
    }), "basis-b.json");
    const uncertain = await runMetisCli(
      ["basis-submit", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--judgments", "basis-b.json", "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(uncertain.exitCode).toBe(0);

    const status = await runMetisCli(
      ["basis-continue", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(parseEnvelope(status.stdout).data).toMatchObject({
      successful: false,
      redundant_component_ids: [policyId()],
      coverage_verdict: "uncertain",
      uncovered_chunk_ids: [chunks[1]],
    });
  });

  it("requires prepared evidence and decomposition judgments and exposes no model path", async () => {
    const fixture = await createFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);
    await writeJudgments(fixture, {
      judgments_version: "1.0.0",
      framework_id: fixture.framework.framework_id,
      commit_sha: fixture.commitSha,
      assessments: [],
    });

    const missing = await runMetisCli(
      ["basis-prepare", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(missing.exitCode).toBe(2);
    expect(parseEnvelope(missing.stdout).diagnostics[0]?.message).toContain("prepare");

    await syncAndPrepareOnly(fixture);

    const noDecomposition = await runMetisCli(
      ["basis-prepare", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(noDecomposition.exitCode).toBe(2);
    expect(parseEnvelope(noDecomposition.stdout).diagnostics[0]?.message).toContain("submit");

    const submitMissing = await runMetisCli(
      ["basis-submit", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--judgments", "basis-a.json", "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(submitMissing.exitCode).toBe(2);

    const modelFlag = await runMetisCli(
      ["basis-submit", "--repo", fixture.framework.slug, "--judgments", "basis-a.json", "--enable-llm", "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(modelFlag.exitCode).toBe(2);
  });
});

interface Fixture {
  root: string;
  storageRoot: string;
  commitSha: string;
  framework: FrameworkSourceConfig;
  registry: FrameworkRegistry;
}

interface BasisPayload {
  judgments_version: string;
  framework_id: string;
  commit_sha: string;
  assessments: Array<{
    component_id: string;
    evidence_chunk_ids: string[];
    rationale: string;
    uncertainty: number;
    verdict: string;
  }>;
  coverage?: {
    evidence_chunk_ids: string[];
    rationale: string;
    uncertainty: number;
    verdict: string;
  };
}

function reviewPath(fixture: Fixture): string {
  return resolveBasisReviewPath(fixture.storageRoot, fixture.framework.framework_id, fixture.commitSha);
}

function auditPath(fixture: Fixture): string {
  return resolveBasisAuditPath(fixture.storageRoot, fixture.framework.framework_id, fixture.commitSha);
}

function operationId(): string {
  return "cmp:basis-fixture:run-checks:Operations:core";
}

function policyId(): string {
  return "cmp:basis-fixture:guard-secrets:Policies:core";
}

function provenanceFor(fixture: Fixture, path: string) {
  return {
    repository: fixture.framework.repository_url,
    commit_sha: fixture.commitSha,
    file_path: path,
    line_range: { start: 1, end: 5 },
    content_hash: "ab".repeat(32),
    extraction_method: "llm-structured",
    analyzer_version: "1.0.0",
    basis_version: "1.0.0",
    confidence: 0.8,
    rationale: "The external LLM read the pinned source text.",
  };
}

function buildBasisSubmission(
  fixture: Fixture,
  _chunks: string[],
  assessments: BasisPayload["assessments"],
  coverage?: BasisPayload["coverage"],
): BasisPayload {
  void fixture;
  return {
    judgments_version: "1.0.0",
    framework_id: fixture.framework.framework_id,
    commit_sha: fixture.commitSha,
    assessments,
    ...(coverage ? { coverage } : {}),
  };
}

async function createFixture(): Promise<Fixture> {
  const root = await mkdtemp(join(tmpdir(), "uah-basis-audit-"));
  temporaryRoots.push(root);
  const repository = join(root, "upstream");
  const storageRoot = join(root, ".ariadne/metis");
  await mkdir(join(repository, "skills", "check"), { recursive: true });
  await mkdir(join(repository, "skills", "guard"), { recursive: true });
  await mkdir(join(repository, "notes"), { recursive: true });
  await writeFile(
    join(repository, "skills", "check", "SKILL.md"),
    "---\nname: check\ndescription: Check changes\n---\n# Check\nRun the check script against every change.\n",
  );
  await writeFile(
    join(repository, "skills", "guard", "SKILL.md"),
    "---\nname: guard\ndescription: Guard secrets\n---\n# Guard\nThe agent MUST NOT disclose secrets.\n",
  );
  await writeFile(join(repository, "notes", "freeform.md"), "Unclassified notes stay byte-identical.\n");
  runGit(repository, ["init", "--initial-branch=main"]);
  runGit(repository, ["config", "user.email", "basis@example.test"]);
  runGit(repository, ["config", "user.name", "Basis Test"]);
  runGit(repository, ["add", "."]);
  runGit(repository, ["commit", "-m", "fixture"]);
  const commitSha = runGit(repository, ["rev-parse", "HEAD"]).trim();
  const framework: FrameworkSourceConfig = {
    framework_id: "fmk:basis-fixture",
    name: "Basis Fixture",
    slug: "basis-fixture",
    description: "A local Git fixture for basis audit coverage.",
    repository_url: repository,
    default_ref: "main",
    pinned_commit_sha: commitSha,
    adapter_type: "agent-skills",
    discovery_patterns: ["skills/**/SKILL.md"],
    exclude_patterns: [".git/**"],
    max_file_size_bytes: 4096,
    tags: ["test"],
    enabled: true,
    reference_role: "primary",
  };
  const registry = new FrameworkRegistry({
    registry_version: "1.0.0",
    updated_at: "2026-10-14T00:00:00.000Z",
    frameworks: [framework],
  });
  return { root, storageRoot, commitSha, framework, registry };
}

async function writeRegistry(storageRoot: string, registry: FrameworkRegistry): Promise<void> {
  await mkdir(storageRoot, { recursive: true });
  await writeFile(join(storageRoot, "registry.json"), `${JSON.stringify(registry.toJSON(), null, 2)}\n`);
}

async function syncAndPrepareOnly(fixture: Fixture): Promise<void> {
  const sync = await runMetisCli(
    ["sync", "--repo", fixture.framework.slug, "--commit", fixture.commitSha],
    { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
  );
  expect(sync.exitCode).toBe(0);
  const prepare = await runMetisCli(
    ["prepare", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--json"],
    { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
  );
  expect(prepare.exitCode).toBe(0);
}

async function syncPrepareAndDecompose(fixture: Fixture): Promise<void> {
  await syncAndPrepareOnly(fixture);
  const chunks = await readChunkIds(fixture);
  const byPath = await chunkPathMap(fixture);
  const payload = {
    judgments_version: "1.0.0",
    framework_id: fixture.framework.framework_id,
    commit_sha: fixture.commitSha,
    components: [
      {
        component: {
          id: operationId(),
          name: "run-checks",
          description: "Check execution step.",
          dimension: "Operations",
          normative_statement: "Run the check script against every change.",
          attributes: { execution_type: "script", side_effects: ["reads working tree"] },
          provenance: provenanceFor(fixture, "skills/check/SKILL.md"),
        },
        evidence_chunk_ids: [byPath.get("skills/check/SKILL.md") ?? chunks[0]],
        rationale: "The external LLM judged this an atomic operational step.",
        uncertainty: 0.1,
        verdict: "confident",
      },
      {
        component: {
          id: policyId(),
          name: "guard-secrets",
          description: "Secrecy guardrail.",
          dimension: "Policies",
          normative_statement: "The agent MUST NOT disclose secrets.",
          attributes: { guardrail_type: "secrecy", enforcement_level: "blocking", rules: ["never print secrets"] },
          provenance: provenanceFor(fixture, "skills/guard/SKILL.md"),
        },
        evidence_chunk_ids: [byPath.get("skills/guard/SKILL.md") ?? chunks[1]],
        rationale: "The external LLM judged this atomic policy meaning for B5.",
        uncertainty: 0.15,
        verdict: "confident",
      },
    ],
    relationships: [],
  };
  await writeFile(join(fixture.root, "decomposition.json"), `${JSON.stringify(payload, null, 2)}\n`);
  const submitted = await runMetisCli(
    ["submit", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--judgments", "decomposition.json", "--json"],
    { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
  );
  expect(submitted.exitCode).toBe(0);
  expect(parseEnvelope(submitted.stdout).data).toMatchObject({ complete: true });
}

async function readChunkIds(fixture: Fixture): Promise<string[]> {
  const evidence = JSON.parse(
    await readFile(
      resolveEvidenceBundlePath(fixture.storageRoot, fixture.framework.framework_id, fixture.commitSha),
      "utf8",
    ),
  ) as { chunks: Array<{ chunk_id: string }> };
  return evidence.chunks.map((chunk) => chunk.chunk_id).sort();
}

async function chunkPathMap(fixture: Fixture): Promise<Map<string, string>> {
  const evidence = JSON.parse(
    await readFile(
      resolveEvidenceBundlePath(fixture.storageRoot, fixture.framework.framework_id, fixture.commitSha),
      "utf8",
    ),
  ) as { chunks: Array<{ chunk_id: string; source_path: string }> };
  return new Map(evidence.chunks.map((chunk) => [chunk.source_path, chunk.chunk_id]));
}

async function writeJudgments(fixture: Fixture, payload: unknown, name = "basis-a.json"): Promise<void> {
  await writeFile(join(fixture.root, name), `${JSON.stringify(payload, null, 2)}\n`);
}

function parseEnvelope(stdout: string): {
  status: "success" | "error";
  command: string;
  data: Record<string, any>;
  diagnostics: Array<{ code: string; message: string }>;
} {
  return JSON.parse(stdout) as ReturnType<typeof parseEnvelope>;
}

function runGit(repository: string, args: string[]): string {
  return execFileSync("git", args, { cwd: repository, encoding: "utf8" });
}

async function makeWritable(path: string): Promise<void> {
  let entries;
  try {
    entries = await readdir(path, { withFileTypes: true });
  } catch {
    await chmod(path, 0o644).catch(() => undefined);
    return;
  }
  for (const entry of entries) {
    const child = join(path, entry.name);
    if (entry.isDirectory()) await makeWritable(child);
    else await chmod(child, 0o644).catch(() => undefined);
  }
  await chmod(path, 0o755).catch(() => undefined);
}
