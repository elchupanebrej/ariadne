import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  FrameworkRegistry,
  type FrameworkSourceConfig,
} from "../../src/evolution-lab/index.js";
import { runLegacyEvidenceAdapter } from "./helpers/legacy-evidence-cli.js";

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map(async (path) => {
    await makeWritable(path);
    await rm(path, { recursive: true, force: true });
  }));
});

describe("submit LLM-judged canonical decomposition (ticket 28)", () => {
  it("accepts structured judgments across resumable chunks and reports completion via continue", async () => {
    const fixture = await createFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);
    await syncAndPrepare(fixture);
    const chunks = await readChunkIds(fixture);
    expect(chunks).toHaveLength(2);

    // First chunk only: accepted but the decomposition is not complete.
    await writeJudgments(fixture, buildSubmission(fixture, [operationComponentFor(chunks[0]!, "skills/check/SKILL.md", fixture)], []));
    const first = await runLegacyEvidenceAdapter(
      ["submit", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--judgments", "judgments-a.json", "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(first.exitCode).toBe(0);
    expect(parseEnvelope(first.stdout)).toMatchObject({
      status: "success",
      command: "submit",
      diagnostics: [],
    });
    expect(parseEnvelope(first.stdout).data).toMatchObject({
      framework_id: fixture.framework.framework_id,
      commit_sha: fixture.commitSha,
      accepted_components: 1,
      complete: false,
      missing_chunk_ids: [chunks[1]],
    });

    const midStatus = await runLegacyEvidenceAdapter(
      ["continue", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(midStatus.exitCode).toBe(0);
    expect(parseEnvelope(midStatus.stdout).data).toMatchObject({
      complete: false,
      judged_chunk_ids: [chunks[0]],
      missing_chunk_ids: [chunks[1]],
    });

    // Second chunk (B5 policy meaning + a typed relationship): completes the decomposition.
    const operation = operationComponentFor(chunks[0]!, "skills/check/SKILL.md", fixture);
    const policy = policyComponentFor(chunks[1]!, "skills/guard/SKILL.md", fixture);
    const relationship = {
      relationship: {
        id: "rel:submit-fixture:constrains:guard-limits-checks",
        kind: "constrains",
        source_id: policy.component.id,
        target_id: operation.component.id,
        provenance: provenanceFor(fixture, "skills/guard/SKILL.md"),
      },
      evidence_chunk_ids: [chunks[1]],
      rationale: "The secrecy policy constrains the check operation.",
      uncertainty: 0.2,
      verdict: "confident",
    };
    await writeJudgments(fixture, buildSubmission(fixture, [policy], [relationship]), "judgments-b.json");
    const second = await runLegacyEvidenceAdapter(
      ["submit", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--judgments", "judgments-b.json", "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(second.exitCode).toBe(0);
    expect(parseEnvelope(second.stdout).data).toMatchObject({
      accepted_components: 1,
      accepted_relationships: 1,
      complete: true,
      missing_chunk_ids: [],
    });

    const done = await runLegacyEvidenceAdapter(
      ["continue", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(parseEnvelope(done.stdout).data).toMatchObject({
      complete: true,
      component_count: 2,
      relationship_count: 1,
      missing_chunk_ids: [],
      uncertain_component_ids: [],
      negative_component_ids: [],
    });

    // Judgments persist with their rationale and uncertainty.
    const persisted = JSON.parse(
      await readFile(judgmentsPath(fixture), "utf8"),
    ) as {
      components: Array<{ rationale: string; uncertainty: number; verdict: string }>;
      relationships: Array<{ rationale: string; uncertainty: number }>;
    };
    expect(persisted.components).toHaveLength(2);
    expect(persisted.components.map((entry) => entry.verdict)).toEqual(["confident", "confident"]);
    expect(persisted.components[0]).toMatchObject({ rationale: expect.stringMatching(/.+/), uncertainty: expect.any(Number) });
    expect(persisted.relationships).toHaveLength(1);
  });

  it("rejects invalid submissions without persisting them", async () => {
    const fixture = await createFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);
    await syncAndPrepare(fixture);
    const chunks = await readChunkIds(fixture);

    const cases: Array<{ name: string; mutate: (payload: ReturnType<typeof buildSubmission>) => void }> = [
      {
        name: "unknown evidence chunk",
        mutate: (payload) => {
          payload.components[0]!.evidence_chunk_ids = ["ev:submit-fixture:deadbeef:nowhere:000000000000"];
        },
      },
      {
        name: "malformed component id",
        mutate: (payload) => {
          (payload.components[0]!.component as { id: string }).id = "not-a-component-id";
        },
      },
      {
        name: "dimension contradicting the component id",
        mutate: (payload) => {
          (payload.components[0]!.component as { dimension: string }).dimension = "Policies";
        },
      },
      {
        name: "provenance bound to another revision",
        mutate: (payload) => {
          (payload.components[0]!.component as { provenance: { commit_sha: string } }).provenance.commit_sha =
            "0000000000000000000000000000000000000000";
        },
      },
      {
        name: "relationship endpoint outside the submitted components",
        mutate: (payload) => {
          payload.relationships = [
            {
              relationship: {
                id: "rel:submit-fixture:constrains:ghost-link",
                kind: "constrains",
                source_id: "cmp:submit-fixture:ghost:Contracts:x",
                target_id: "cmp:submit-fixture:phantom:Policies:y",
                provenance: provenanceFor(fixture, "skills/check/SKILL.md"),
              },
              evidence_chunk_ids: [chunks[0]!],
              rationale: "Ghost endpoints.",
              uncertainty: 0.5,
              verdict: "confident",
            },
          ];
        },
      },
      {
        name: "relationship violating the typed endpoint contract",
        mutate: (payload) => {
          const target = "cmp:submit-fixture:second-atom:Contracts:extra";
          payload.relationships = [
            {
              relationship: {
                id: "rel:submit-fixture:invokes:bad-link",
                kind: "invokes",
                source_id: payload.components[0]!.component.id,
                target_id: target,
                provenance: provenanceFor(fixture, "skills/check/SKILL.md"),
              },
              evidence_chunk_ids: [chunks[0]!],
              rationale: "Contracts cannot invoke.",
              uncertainty: 0.1,
              verdict: "confident",
            },
          ];
          payload.components.push({
            component: {
              id: target,
              name: "second-atom",
              description: "Second atom.",
              dimension: "Contracts",
              normative_statement: "The agent MUST verify every change.",
              attributes: { preconditions: [], postconditions: [], invariants: [], required_capabilities: [] },
              provenance: provenanceFor(fixture, "skills/check/SKILL.md"),
            },
            evidence_chunk_ids: [chunks[0]!],
            rationale: "Second atom.",
            uncertainty: 0.1,
            verdict: "confident",
          });
        },
      },
    ];

    for (const kase of cases) {
      const payload = buildSubmission(fixture, [componentFor(chunks[0]!, "skills/check/SKILL.md")], []);
      kase.mutate(payload);
      await writeJudgments(fixture, payload, "bad.json");
      const result = await runLegacyEvidenceAdapter(
        ["submit", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--judgments", "bad.json", "--json"],
        { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
      );
      expect(result.exitCode, kase.name).toBe(1);
      expect(parseEnvelope(result.stdout).status).toBe("error");
    }
    await expect(readFile(judgmentsPath(fixture), "utf8")).rejects.toThrow();
  });

  it("keeps uncertain and negative judgments visible and never reports them complete", async () => {
    const fixture = await createFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);
    await syncAndPrepare(fixture);
    const chunks = await readChunkIds(fixture);

    const uncertain = componentFor(chunks[0]!, "skills/check/SKILL.md");
    uncertain.verdict = "uncertain";
    uncertain.uncertainty = 0.7;
    await writeJudgments(fixture, buildSubmission(fixture, [uncertain], []));
      const submitted = await runLegacyEvidenceAdapter(
      ["submit", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--judgments", "judgments-a.json", "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(submitted.exitCode).toBe(0);
    expect(parseEnvelope(submitted.stdout).data).toMatchObject({ complete: false });

    const negative = policyComponentFor(chunks[1]!, "skills/guard/SKILL.md", fixture);
    negative.verdict = "negative";
    await writeJudgments(fixture, buildSubmission(fixture, [negative], []), "judgments-b.json");
      const second = await runLegacyEvidenceAdapter(
      ["submit", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--judgments", "judgments-b.json", "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(second.exitCode).toBe(0);

      const status = await runLegacyEvidenceAdapter(
      ["continue", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(parseEnvelope(status.stdout).data).toMatchObject({
      complete: false,
      missing_chunk_ids: [],
      uncertain_component_ids: [uncertain.component.id],
      negative_component_ids: [negative.component.id],
    });
  });

  it("records lexical heuristics as evidence only and never lets them decide the judgment", async () => {
    const fixture = await createFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);
    await syncAndPrepare(fixture);
    const chunks = await readChunkIds(fixture);

    const judged = componentFor(chunks[0]!, "skills/check/SKILL.md");
    (judged as { heuristic_signals?: unknown }).heuristic_signals = [
      { signal: "lexical-overlap", suggested_dimension: "Operations", score: 0.91 },
    ];
    await writeJudgments(fixture, buildSubmission(fixture, [judged], []));
      const result = await runLegacyEvidenceAdapter(
      ["submit", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--judgments", "judgments-a.json", "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(result.exitCode).toBe(0);
    const persisted = JSON.parse(await readFile(judgmentsPath(fixture), "utf8")) as {
      components: Array<{ component: { dimension: string }; heuristic_signals: unknown[] }>;
    };
    expect(persisted.components[0]!.component.dimension).toBe("Contracts");
    expect(persisted.components[0]!.heuristic_signals).toHaveLength(1);
  });

  it("requires prepared evidence and exposes no model path on the submit seam", async () => {
    const fixture = await createFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);
    await writeJudgments(fixture, buildSubmission(fixture, [], []));

      const missing = await runLegacyEvidenceAdapter(
      ["submit", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--judgments", "judgments-a.json", "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(missing.exitCode).toBe(2);
    expect(parseEnvelope(missing.stdout).diagnostics[0]?.message).toContain("prepare");

      const modelFlag = await runLegacyEvidenceAdapter(
      ["submit", "--repo", fixture.framework.slug, "--judgments", "judgments-a.json", "--enable-llm", "--json"],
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

function judgmentsPath(fixture: Fixture): string {
  return join(fixture.storageRoot, "evidence", fixture.framework.framework_id, fixture.commitSha, "judgments.json");
}

function provenanceFor(fixture: Fixture, path: string): {
  repository: string;
  commit_sha: string;
  file_path: string;
  line_range: { start: number; end: number };
  content_hash: string;
  extraction_method: "llm-structured";
  analyzer_version: "1.0.0";
  basis_version: "1.0.0";
  confidence: number;
  rationale: string;
} {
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

function componentFor(chunkId: string, path: string) {
  return {
    component: {
      id: "cmp:submit-fixture:verify-changes:Contracts:core",
      name: "verify-changes",
      description: "Verification obligation.",
      dimension: "Contracts",
      normative_statement: "The agent MUST verify every change.",
      attributes: {
        preconditions: ["a change exists"],
        postconditions: ["the change is verified"],
        invariants: [],
        required_capabilities: [],
      },
      provenance: ProvenancePlaceholder,
    },
    evidence_chunk_ids: [chunkId],
    rationale: "The external LLM judged this an atomic contractual obligation.",
    uncertainty: 0.1,
    verdict: "confident",
    _path: path,
  };
}

const ProvenancePlaceholder = {
  repository: "",
  commit_sha: "0".repeat(40),
  file_path: "skills/check/SKILL.md",
  line_range: { start: 1, end: 5 },
  content_hash: "ab".repeat(32),
  extraction_method: "llm-structured",
  analyzer_version: "1.0.0",
  basis_version: "1.0.0",
  confidence: 0.8,
  rationale: "The external LLM read the pinned source text.",
} as const;

function operationComponentFor(chunkId: string, path: string, fixture: Fixture) {
  return {
    component: {
      id: "cmp:submit-fixture:run-checks:Operations:core",
      name: "run-checks",
      description: "Check execution step.",
      dimension: "Operations",
      normative_statement: "Run the check script against every change.",
      attributes: {
        execution_type: "script",
        side_effects: ["reads working tree"],
      },
      provenance: provenanceFor(fixture, path),
    },
    evidence_chunk_ids: [chunkId],
    rationale: "The external LLM judged this an atomic operational step.",
    uncertainty: 0.1,
    verdict: "confident",
  };
}

function policyComponentFor(chunkId: string, path: string, fixture: Fixture) {
  return {
    component: {
      id: "cmp:submit-fixture:guard-secrets:Policies:core",
      name: "guard-secrets",
      description: "Secrecy guardrail.",
      dimension: "Policies",
      normative_statement: "The agent MUST NOT disclose secrets.",
      attributes: {
        guardrail_type: "secrecy",
        enforcement_level: "blocking",
        rules: ["never print secrets"],
      },
      provenance: provenanceFor(fixture, path),
    },
    evidence_chunk_ids: [chunkId],
    rationale: "The external LLM judged this atomic policy meaning for B5.",
    uncertainty: 0.15,
    verdict: "confident",
  };
}

function buildSubmission(
  fixture: Fixture,
  components: Array<
    | ReturnType<typeof componentFor>
    | ReturnType<typeof operationComponentFor>
    | ReturnType<typeof policyComponentFor>
  >,
  relationships: unknown[],
) {
  const normalized = components.map((entry) => {
    if ("_path" in entry) {
      const { _path, ...rest } = entry;
      return {
        ...rest,
        component: { ...rest.component, provenance: provenanceFor(fixture, _path) },
      };
    }
    return entry;
  });
  return {
    judgments_version: "1.0.0",
    framework_id: fixture.framework.framework_id,
    commit_sha: fixture.commitSha,
    components: normalized,
    relationships,
  };
}

async function createFixture(): Promise<Fixture> {
  const root = await mkdtemp(join(tmpdir(), "uah-submit-decomp-"));
  temporaryRoots.push(root);
  const repository = join(root, "upstream");
  const storageRoot = join(root, ".harness-lab");
  await mkdir(join(repository, "skills", "check"), { recursive: true });
  await mkdir(join(repository, "skills", "guard"), { recursive: true });
  await mkdir(join(repository, "notes"), { recursive: true });
  await writeFile(
    join(repository, "skills", "check", "SKILL.md"),
    "---\nname: check\ndescription: Check changes\n---\n# Check\nThe agent MUST verify every change.\n",
  );
  await writeFile(
    join(repository, "skills", "guard", "SKILL.md"),
    "---\nname: guard\ndescription: Guard secrets\n---\n# Guard\nThe agent MUST NOT disclose secrets.\n",
  );
  await writeFile(join(repository, "notes", "freeform.md"), "Unclassified notes stay byte-identical.\n");
  runGit(repository, ["init", "--initial-branch=main"]);
  runGit(repository, ["config", "user.email", "submit@example.test"]);
  runGit(repository, ["config", "user.name", "Submit Test"]);
  runGit(repository, ["add", "."]);
  runGit(repository, ["commit", "-m", "fixture"]);
  const commitSha = runGit(repository, ["rev-parse", "HEAD"]).trim();
  const framework: FrameworkSourceConfig = {
    framework_id: "fmk:submit-fixture",
    name: "Submit Fixture",
    slug: "submit-fixture",
    description: "A local Git fixture for judgment submission coverage.",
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

async function syncAndPrepare(fixture: Fixture): Promise<void> {
  const sync = await runLegacyEvidenceAdapter(
    ["sync", "--repo", fixture.framework.slug, "--commit", fixture.commitSha],
    { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
  );
  expect(sync.exitCode).toBe(0);
  const prepare = await runLegacyEvidenceAdapter(
    ["prepare", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--json"],
    { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
  );
  expect(prepare.exitCode).toBe(0);
}

async function readChunkIds(fixture: Fixture): Promise<string[]> {
  const evidence = JSON.parse(
    await readFile(
      join(fixture.storageRoot, "evidence", fixture.framework.framework_id, fixture.commitSha, "evidence.json"),
      "utf8",
    ),
  ) as { chunks: Array<{ chunk_id: string }> };
  return evidence.chunks.map((chunk) => chunk.chunk_id).sort();
}

async function writeJudgments(fixture: Fixture, payload: unknown, name = "judgments-a.json"): Promise<void> {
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
