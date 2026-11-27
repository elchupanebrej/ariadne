import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Writable } from "node:stream";
import { afterAll, describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/index.js";
import { describeCompletion } from "../../src/metis/composition/coordinator.js";
import { createTrustedEvidenceRevocationRegistry } from "../../src/metis/composition/trial-receipts.js";
import { canonicalSerialize } from "../../src/metis/composition/canonical-serialization.js";
import { TRUSTED_EVIDENCE_REVOCATION_REGISTRY_FILE } from "../../src/metis/composition/types.js";
import {
  prepareSealableGeneration,
  removeFixtureRoot,
  sealPreparedGeneration,
} from "./fixtures/approved-generation.js";

const repositoryRoot = resolve(process.cwd());
const roots: string[] = [];

afterAll(async () => {
  for (const root of roots.splice(0)) await removeFixtureRoot(root);
});

interface TestRef {
  file: string;
  title: string;
}

interface AcCoverage {
  /** What the oracle asks the run to demonstrate. */
  oracle: string;
  /** Evidence class this suite actually supplies for the AC. */
  claim: "structural" | "deterministic-protocol" | "recorded-live-judgment" | "synthetic-host";
  positive: TestRef[];
  falsifying: TestRef[];
  limit?: string;
}

const REF = (file: string, title: string): TestRef => ({ file: `tests/metis/${file}`, title });

/**
 * Consolidated AC01-AC25 map for ticket 25. Each entry names the test that
 * supplies the positive case and the falsifying case; the matrix test fails if
 * a referenced file or test title disappears. Evidence labels keep recorded
 * replay and the synthetic host pilot distinct from live semantic or host runs.
 */
const AC_MATRIX: Record<string, AcCoverage> = {
  AC01: {
    oracle: "Empty pinned start withholds completion until the required core judgment; no publication path may approve or activate a partial run.",
    claim: "deterministic-protocol",
    positive: [
      REF("empty-state-end-to-end.test.ts", "starts from empty candidate state through the installed compose CLI"),
      REF("empty-state-end-to-end.test.ts", "continues the recorded empty-state corpus through S06-S10 and seals an approved inactive generation"),
    ],
    falsifying: [
      REF("empty-state-end-to-end.test.ts", "keeps missing evidence and sealed-but-unapproved states from producing a partial route or activation"),
      REF("generation-seal.test.ts", "blocks sealing on pending obligations, incomplete completion evidence, untrusted pilots and foreign gate claims"),
    ],
  },
  AC02: {
    oracle: "Every obligation ref resolves through atom, class, bundle, facade and Thread; independent index tampering is rejected and shared membership never replaces the other source.",
    claim: "structural",
    positive: [
      REF("composition-source-realizations.test.ts", "demonstrates two source facades loading exactly the same common body reference while preserving their different identities and obligations"),
      REF("generation-seal.test.ts", "seals one immutable closure containing every accepted source, artifact, index and projection member"),
    ],
    falsifying: [
      REF("generation-seal.test.ts", "rejects candidate membership drift and never trusts index-only artifacts"),
      REF("composition-shared-core.test.ts", "accepts consistent shared core, preserving both source memberships without hybrid collapse and advancing to S04"),
    ],
  },
  AC03: {
    oracle: "Identical metadata cannot stand in for body behavior; a whole multi-phase skill needs an atomicity/independence judgment before acceptance.",
    claim: "deterministic-protocol",
    positive: [
      REF("composition-atomization.test.ts", "prepares S01 atomization work request with full source spans and paginates evidence"),
      REF("composition-basis-audit.test.ts", "accepts valid basis audit across all atoms, obligations, and source units, advancing to AcceptedBasis and preparing S03"),
    ],
    falsifying: [
      REF("composition-basis-audit.test.ts", "enforces strict responsibility rationales and removal witnesses, rejecting trivial excuses"),
      REF("composition-basis-audit.test.ts", "handles negative/uncertain findings by creating repair obligations and halting advancement"),
    ],
  },
  AC04: {
    oracle: "Structural extraction may describe facts and uncertainty but cannot add an accepted edge or invoke a semantic classifier.",
    claim: "deterministic-protocol",
    positive: [
      REF("analysis-entrypoints.test.ts", "labels analyze as a structural proposal and rejects embedded semantic callbacks"),
      REF("composition-relation-scope.test.ts", "supports explicit block verdicts, rejecting duplicate or conflicting coverage"),
    ],
    falsifying: [
      REF("composition-relation-scope.test.ts", "keeps unresolved cells pending on partial submissions and halts stage advancement"),
      REF("submit-decomposition.test.ts", "requires prepared evidence and exposes no model path on the submit seam"),
    ],
  },
  AC05: {
    oracle: "Complete pair accounting for eight candidates plus a zero-token paraphrase and cross-category overlap; threshold changes cannot drop a cell.",
    claim: "deterministic-protocol",
    positive: [
      REF("composition-relation-scope.test.ts", "enumerates complete stable triangular pair matrix with paging and zero-token overlap preservation"),
      REF("composition-relation-scope.test.ts", "supports explicit block verdicts, rejecting duplicate or conflicting coverage"),
    ],
    falsifying: [
      REF("composition-relation-scope.test.ts", "keeps unresolved cells pending on partial submissions and halts stage advancement"),
      REF("held-out-framework.test.ts", "reports no shared classes for a non-overlapping control corpus"),
    ],
  },
  AC06: {
    oracle: "A 1/8 submission leaves seven cells pending; duplicate, foreign, wrong-commit, wrong-scope, unbound and stale verdicts reject without state mutation; exact replay is idempotent.",
    claim: "deterministic-protocol",
    positive: [
      REF("empty-state-protocol-acceptance.test.ts", "accumulates a recorded 1/8 submission without accepting the stage, and rejects foreign or stale replays"),
      REF("composition-atomization.test.ts", "accumulates partial submissions, enforces idempotency, and rejects duplicate or conflicting keys"),
    ],
    falsifying: [
      REF("empty-state-protocol-acceptance.test.ts", "accumulates a recorded 1/8 submission without accepting the stage, and rejects foreign or stale replays"),
      REF("composition-relation-scope.test.ts", "handles explicit supersession and idempotent replay"),
    ],
  },
  AC07: {
    oracle: "IDENTICAL keeps both source members and one canonical executable; EXTENSION adds only its delta; quarantined practices stay out of the canonical path.",
    claim: "structural",
    positive: [
      REF("composition-shared-core.test.ts", "accepts consistent shared core, preserving both source memberships without hybrid collapse and advancing to S04"),
      REF("composition-source-realizations.test.ts", "demonstrates two source facades loading exactly the same common body reference while preserving their different identities and obligations"),
    ],
    falsifying: [
      REF("composition-conflict-resolutions.test.ts", "rejects a resolution that contradicts the S03 disposition"),
      REF("composition-workflow-proposals.test.ts", "keeps quarantined practices out of the canonical path"),
    ],
  },
  AC08: {
    oracle: "All mode bodies survive accepted revisions; missing body/default/guard rejects; a pending_agent_review proposal never enters approval.",
    claim: "deterministic-protocol",
    positive: [
      REF("composition-bundle-compilation.test.ts", "renders every accepted mode body and binding without editing old markdown sections in place; adding a 3rd mode preserves first two behaviors and sentinels"),
    ],
    falsifying: [
      REF("composition-modal-plans.test.ts", "enforces acyclic bundle dependencies, complete mode bodies, and mandatory obligation coverage"),
      REF("chimera-modal-synthesis.test.ts", "synthesizes competing policies (inline-fast vs isolated-worktree) into a single modal skill with shared core"),
    ],
  },
  AC09: {
    oracle: "Archive restoration stays independent of live source behavior; removing a shared body breaks both dependent invocations and invalidates fidelity.",
    claim: "structural",
    positive: [
      REF("composition-command-closures.test.ts", "restores original source archives independently with exact bytes and git modes, accurately labeled archival conservation"),
      REF("composition-source-realizations.test.ts", "removing the common body breaks both dependent realizations even while source archive restoration remains possible"),
    ],
    falsifying: [
      REF("composition-source-fidelity.test.ts", "maps common body modifications to both affected dependent source skills (D09, AC09)"),
      REF("composition-command-closures.test.ts", "compiles native execution projections through the same accepted recipes without substituting raw archives"),
    ],
  },
  AC10: {
    oracle: "Two sources keep distinct skill versions and modular bundles; source priority cannot change accepted policy; an unrelated obligation does not leak into every skill.",
    claim: "structural",
    positive: [
      REF("empty-state-protocol-acceptance.test.ts", "replays recorded judgments from empty S00 through compiled S05 with shared memberships and source deltas"),
      REF("composition-source-realizations.test.ts", "keeps source identity distinct from bundle slug and canonical identity"),
    ],
    falsifying: [
      REF("composition-shared-core.test.ts", "validates shared classes, exemplar resolution, and independent residual coverage"),
      REF("empty-state-protocol-acceptance.test.ts", "replays recorded judgments from empty S00 through compiled S05 with shared memberships and source deltas"),
    ],
  },
  AC11: {
    oracle: "A relocated source command resolves its mode, bundle and assets; missing refs, unknown compatibility, alias collisions, link escapes and unsatisfied inputs block.",
    claim: "structural",
    positive: [
      REF("composition-command-closures.test.ts", "invokes relocated source command under declared profile and verifies mode, context and asset closure"),
      REF("composition-bundle-compilation.test.ts", "localizes scripts, templates, references and binary assets by exact digests/modes and rejects parent traversal (..) or link escapes"),
    ],
    falsifying: [
      REF("composition-command-closures.test.ts", "rejects ambiguous aliases, unsatisfied input contracts, unknown compatibility and unsafe paths"),
      REF("navigation-host-handoff.test.ts", "fails closed for stale generations, missing or changed core/asset bytes and unavailable capability"),
    ],
  },
  AC12: {
    oracle: "No Thread is accepted without whole-workflow proposals, practice accounting and comparison receipts; a copied default Thread cannot pass.",
    claim: "deterministic-protocol",
    positive: [
      REF("composition-workflow-proposals.test.ts", "accepts a complete whole-graph candidate without a preseeded Thread"),
      REF("empty-state-end-to-end.test.ts", "continues the recorded empty-state corpus through S06-S10 and seals an approved inactive generation"),
    ],
    falsifying: [
      REF("composition-workflow-proposals.test.ts", "rejects candidates with missing practice accounting, stale inputs and immutable S07 replacement"),
      REF("composition-workflow-selection.test.ts", "rejects unsupported superiority claims and caller-supplied scores, ranks or rungs"),
    ],
  },
  AC13: {
    oracle: "Whole-graph proposals can add, split, merge, remove and reorder phases; invalid context, bypass or terminal topology rejects.",
    claim: "deterministic-protocol",
    positive: [
      REF("composition-workflow-proposals.test.ts", "supports whole topology changes including added, split, merged, removed and reordered phases"),
      REF("composition-workflow-proposals.test.ts", "requires bounded recovery with a checkpoint and a matching guarded transition"),
    ],
    falsifying: [
      REF("composition-workflow-proposals.test.ts", "rejects branch-local context that an unrelated branch cannot supply"),
      REF("composition-workflow-proposals.test.ts", "protects mandatory gates while allowing the exact declared non-applicability bypass"),
    ],
  },
  AC14: {
    oracle: "Unsupported rungs and invented scores reject; A/reconstructed-A, B/reconstructed-B and U/A/B comparisons use exact subjects; a hard-gate regression fails; incomparable alternatives stay visible.",
    claim: "deterministic-protocol",
    positive: [
      REF("composition-source-fidelity.test.ts", "evaluates differential A vs reconstructed A and B vs reconstructed B with strict fidelity thresholds"),
      REF("composition-workflow-selection.test.ts", "selects an evaluated default against both original baselines and compiles the exact Thread v3"),
    ],
    falsifying: [
      REF("composition-workflow-selection.test.ts", "rejects unsupported superiority claims and caller-supplied scores, ranks or rungs"),
      REF("composition-trial-receipts.test.ts", "rejects falsifying cases: wrong subject, wrong track, stale config, non-finite metrics, missing logs (D14, D15, D17)"),
    ],
    limit: "Deterministic receipts and exact subjects only; no live empirical superiority claim.",
  },
  AC15: {
    oracle: "A green tautological test cannot satisfy a behavioral obligation, and removing a required instruction or gate must fail the behavioral oracle.",
    claim: "deterministic-protocol",
    positive: [
      REF("composition-source-fidelity.test.ts", "detects lost source constraints through behavioral checker instruction mutation probe (AC15)"),
    ],
    falsifying: [
      REF("talos-evidence-gates.test.ts", "detects tautological verification suites and refuses to satisfy behavioral claims (D15, AC15)"),
    ],
  },
  AC16: {
    oracle: "Absent or failing runners are unavailable or blocking, never a blanket pass; justified prose-only N/A stays distinct; unknown applicability is applicable.",
    claim: "deterministic-protocol",
    positive: [
      REF("talos-evidence-gates.test.ts", "supports justified not_applicable for prose architecture without bypassing gates"),
      REF("talos-evidence-gates.test.ts", "evaluates unknown applicability as applicable (unknown applicability remains applicable)"),
    ],
    falsifying: [
      REF("talos-evidence-gates.test.ts", "treats absent test and architecture runners as unavailable and blocks gate (D16, AC16)"),
      REF("talos-evidence-gates.test.ts", "invokes injected failing runners and blocks gate (preserve P10)"),
    ],
  },
  AC17: {
    oracle: "Resume keeps source A's coordinates; fake ranks, foreign receipts, stale config, placeholder digests and missing exemplars reject; physical and index lineage agree.",
    claim: "deterministic-protocol",
    positive: [
      REF("composition-atomization.test.ts", "prepares S01 atomization work request with full source spans and paginates evidence"),
      REF("composition-trial-receipts.test.ts", "validates execution receipt with inspectable traces, loaded definitions and finite metrics"),
    ],
    falsifying: [
      REF("talos-evidence-gates.test.ts", "derives evidence rungs only from compatible executed methods and rejects invented maximums (D17, AC17)"),
      REF("composition-invalidation.test.ts", "does not relabel old pair receipts when the source revision vector changes"),
    ],
  },
  AC18: {
    oracle: "Replay recorded judgments on the small corpus, then drive the pinned 38+15 pair from empty state without preseeded atoms/classes/Thread; held-out updates repeat without corpus-specific rules.",
    claim: "recorded-live-judgment",
    positive: [
      REF("live-synthesis-replay.test.ts", "replays the saved live judgment set through the same compose contract without a model"),
      REF("pinned-snapshot-synthesis-e2e.test.ts", "applies only the saved external judgment over the two real pinned snapshots"),
    ],
    falsifying: [
      REF("held-out-framework.test.ts", "factors overlap across a new synthetic pair without pair-specific rules and retains independent extensions"),
      REF("empty-state-protocol-acceptance.test.ts", "starts through the public CLI with only pinned inventory, from empty candidate state"),
    ],
    limit: "Saved live judgments are replayed offline; no model call is made by this suite.",
  },
  AC19: {
    oracle: "One-shot and resumed accepted inputs converge byte-for-byte; source deletion removes only its memberships; 53 physical / 38 indexed state cannot be sealed.",
    claim: "deterministic-protocol",
    positive: [
      REF("composition-source-realizations.test.ts", "produces deterministic identical output sets on one-shot and resumed compilations"),
      REF("composition-invalidation.test.ts", "produces identical complete realization memberships on repeated compilation"),
    ],
    falsifying: [
      REF("composition-invalidation.test.ts", "removes only deleted source memberships, preserves other members, and adds pending obligations"),
      REF("composition-legacy-migration.test.ts", "reconciles 53 physical skills against 38 indexed skills and 39 provenance-link mismatches"),
    ],
  },
  AC20: {
    oracle: "A saved v1/v2 manifest imports as a proposal with explicit gaps and no activation; v3 rebuild requires evidence; a failed import preserves backup and active state.",
    claim: "deterministic-protocol",
    positive: [
      REF("composition-legacy-migration.test.ts", "imports into an isolated S00-only shadow run with explicit pinned source scope"),
      REF("composition-legacy-migration.test.ts", "parses Thread v2 only from explicit fields and repairs malformed explicit entries"),
    ],
    falsifying: [
      REF("composition-legacy-migration.test.ts", "reports accurate progress and cannot become cutover-ready without rebuilt S05 and fresh evidence"),
      REF("composition-legacy-migration.test.ts", "preserves the verified backup and existing output when a staging import fails"),
    ],
  },
  AC21: {
    oracle: "An approved off-route bundle with real capability/evidence can be recommended; empty metadata cannot invent capability; conflicts or missing phases fail compilation even with an external approval.",
    claim: "deterministic-protocol",
    positive: [
      REF("accepted-navigation-projection.test.ts", "preserves capabilities, contracts, runtime requirements, dependency kinds and scoped evidence for eligible standalone bundles"),
      REF("accepted-navigation-projection.test.ts", "shows a failed off-route gate as visible rejection instead of a hard whole-catalog incompatibility"),
    ],
    falsifying: [
      REF("accepted-navigation-projection.test.ts", "refuses partial or undeclared routes when context, guards or coverage are unavailable"),
      REF("accepted-navigation-projection.test.ts", "rejects broken provenance, quarantine leakage, missing references and conflicting generated slugs"),
    ],
  },
  AC22: {
    oracle: "Installed commands and generated examples discover, route, load, report and continue; wrong occurrence/context/generation yields a concrete error; Ariadne stores no host task state; automatic mode needs authorization.",
    claim: "synthetic-host",
    positive: [
      REF("navigation-host-handoff.test.ts", "publishes nav open/catalog/show/recommend/route/load/next with help and version/feature detection"),
      REF("navigation-host-handoff.test.ts", "runs a synthetic clean-host pilot from generated examples and receives continuation and a terminal"),
    ],
    falsifying: [
      REF("navigation-host-handoff.test.ts", "validates occurrence-specific results, loaded definitions, output pointers and gate evidence"),
      REF("navigation-host-handoff.test.ts", "fails closed for stale generations, missing or changed core/asset bytes and unavailable capability"),
    ],
    limit: "Synthetic host workspace using the installed CLI code path; no real package-install or fresh-container execution is claimed.",
  },
  AC23: {
    oracle: "Prepare-only returns success with run_complete=false; unexecuted suites stay generated/structural; mixed evidence is reported per claim; no constant architecture PASS; unresolved mandatory evidence blocks approval.",
    claim: "deterministic-protocol",
    positive: [
      REF("analysis-entrypoints.test.ts", "labels legacy prepare and continue status as non-accepted proposals without touching active state"),
      REF("talos-evidence-gates.test.ts", "supports justified not_applicable for prose architecture without bypassing gates"),
    ],
    falsifying: [
      REF("talos-evidence-gates.test.ts", "refuses to trust unbound blanket attestations in candidate catalog (AC16, AC23)"),
      REF("talos-evidence-gates.test.ts", "detects tautological verification suites and refuses to satisfy behavioral claims (D15, AC15)"),
    ],
  },
  AC24: {
    oracle: "Failed materialization/flush preserves the old pointer; failed post-swap exposes the new generation and audit truth; guarded rollback; races allow one expected-base winner; pinned readers see one closure; source/judgment/rubric changes invalidate exact descendants.",
    claim: "deterministic-protocol",
    positive: [
      REF("generation-activation.test.ts", "distinguishes pre-swap rollback from post-swap audit repair and recovers idempotently"),
      REF("generation-activation.test.ts", "keeps pinned readers on one immutable closure across activation changes"),
    ],
    falsifying: [
      REF("generation-activation.test.ts", "rejects competing activators from a stale base and live writer locks"),
      REF("composition-invalidation.test.ts", "invalidates the exact dependent closure of source, judgment and rubric inputs"),
    ],
  },
  AC25: {
    oracle: "Every R01-R10 reaches a production caller and accepted result with appropriate evidence; legacy B7 numeric/category/rank/atomicity equivalences reject; docs, examples and installed schema agree; navigation green cannot close missing synthesis.",
    claim: "deterministic-protocol",
    positive: [
      REF("composition-submission-examples.test.ts", "extracts every marked example and validates the submission envelope"),
      REF("semantic-loop-boundary.test.ts", "keeps every Metis CLI module free of provider SDKs, clients, and credentials"),
    ],
    falsifying: [
      REF("talos-evidence-gates.test.ts", "derives evidence rungs only from compatible executed methods and rejects invented maximums (D17, AC17)"),
      REF("composition-submission-examples.test.ts", "rejects a marked { stage, payload } fixture through the same check"),
    ],
  },
};

describe("empty-state AC01-AC25 acceptance matrix (Ticket 25)", () => {
  it("maps every AC to an existing positive and falsifying test, including the named probes", async () => {
    const oracleFile = await readFile(
      join(repositoryRoot, ".scratch/shared-core-synthesis-redesign/defect-coverage.md"),
      "utf8",
    );
    const oracleIds = new Set(
      Array.from(oracleFile.matchAll(/\*\*(AC\d{2})\*\*/g), ([, id]) => id),
    );
    const matrixIds = Object.keys(AC_MATRIX).sort();
    expect(matrixIds).toEqual(Array.from(oracleIds).sort());
    expect(matrixIds).toEqual(Array.from({ length: 25 }, (_, index) => `AC${String(index + 1).padStart(2, "0")}`));

    for (const [id, coverage] of Object.entries(AC_MATRIX)) {
      expect(coverage.positive.length, `${id} positive case`).toBeGreaterThan(0);
      expect(coverage.falsifying.length, `${id} falsifying case`).toBeGreaterThan(0);
      for (const ref of [...coverage.positive, ...coverage.falsifying]) {
        const source = await readFile(join(repositoryRoot, ref.file), "utf8");
        expect(source, `${id} points at ${ref.file}`).toContain(`it("${ref.title}"`);
      }
    }

    const namedProbes: Array<[string, string, string]> = [
      ["AC05", "composition-relation-scope.test.ts", "zero-token overlap"],
      ["AC06", "empty-state-protocol-acceptance.test.ts", "1/8"],
      ["AC06", "empty-state-protocol-acceptance.test.ts", "foreign or stale"],
      ["AC07", "composition-shared-core.test.ts", "Contradiction triangle"],
      ["AC08", "composition-bundle-compilation.test.ts", "adding a 3rd mode"],
      ["AC11", "composition-bundle-compilation.test.ts", "link escapes"],
      ["AC16", "talos-evidence-gates.test.ts", "absent test and architecture runners"],
      ["AC22", "navigation-host-handoff.test.ts", "missing or changed core/asset bytes"],
    ];
    for (const [id, file, phrase] of namedProbes) {
      expect(AC_MATRIX[id], `${id} exists`).toBeDefined();
      const source = await readFile(join(repositoryRoot, "tests/metis", file), "utf8");
      expect(source.toLowerCase(), `${id} probe '${phrase}' in ${file}`).toContain(phrase.toLowerCase());
    }
  });

  it("walks R01-R10 through an accepted empty-state run and keeps activation separate from approval", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-ac-matrix-"));
    roots.push(root);
    const prepared = await prepareSealableGeneration(root);

    const beforeSeal = await describeCompletion(prepared.preSealStatus.run_id, prepared.store);
    expect(Object.keys(beforeSeal.requirements).sort()).toEqual(
      Array.from({ length: 10 }, (_, index) => `R${String(index + 1).padStart(2, "0")}`),
    );
    for (const id of ["R01", "R02", "R03", "R04", "R05", "R06", "R07", "R08"]) {
      expect(beforeSeal.requirements[id]?.satisfied, `${id} satisfied before seal`).toBe(true);
      expect(beforeSeal.requirements[id]?.missing_obligations, `${id} obligations`).toEqual([]);
    }
    expect(beforeSeal.requirements.R09?.satisfied).toBe(false);
    expect(beforeSeal.requirements.R10?.satisfied).toBe(false);
    expect(beforeSeal.run_complete).toBe(false);

    const approval = await sealPreparedGeneration(prepared);
    expect(approval.requirements.map((requirement) => requirement.id)).toEqual([
      "R01", "R02", "R03", "R04", "R05", "R06", "R07", "R08", "R09",
    ]);
    expect(approval.requirements.slice(0, 8).every((requirement) => requirement.state === "satisfied")).toBe(true);
    expect(approval.requirements[8]?.state).toBe("ready_to_activate");
    expect(approval.approval_state).toBe("approved");
    expect(approval.activation_state).toBe("inactive");

    await writeFile(join(root, TRUSTED_EVIDENCE_REVOCATION_REGISTRY_FILE), canonicalSerialize(createTrustedEvidenceRevocationRegistry([])));
    const workspaceRoot = join(root, "workspace");
    await mkdir(workspaceRoot, { recursive: true });
    const activated = await runPublicCli(root, [
      "metis", "compose", "activate",
      "--generation", approval.generation_id,
      "--generation-root", prepared.generationRoot,
      "--workspace-root", workspaceRoot,
      "--expected-active", "none",
      "--out", prepared.store.rootDir,
      "--storage-root", root,
      "--json",
    ]);
    expect(activated.exitCode, activated.stdout + activated.stderr).toBe(0);

    const activation = JSON.parse(activated.stdout) as {
      status: string;
      data: { active_generation_id: string; operation: string; commit_point: string };
    };
    expect(activation.status).toBe("success");
    expect(activation.data.active_generation_id).toBe(approval.generation_id);
    expect(activation.data.operation).toBe("activate");
    expect(activation.data.commit_point).toBe("active-view-symlink-rename");

    // Activation is a separate host fact, so the analysis completion report
    // must not claim it. R09 lives in the approval/activation receipt and R10
    // stays false; a sealed inactive run never reports synthesis completion.
    const afterActivation = await describeCompletion(prepared.preSealStatus.run_id, prepared.store);
    expect(afterActivation.requirements.R09?.satisfied).toBe(false);
    expect(afterActivation.requirements.R10?.satisfied).toBe(false);
    expect(afterActivation.run_complete).toBe(false);
    expect(afterActivation.approval_state).toBe("approved");
    expect(afterActivation.activation_state).toBe("inactive");
  }, 600_000);
});

async function runPublicCli(cwd: string, args: string[]) {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const exitCode = await runCli(args, {
    cwd,
    stdout: new Writable({ write(chunk, _encoding, callback) { stdout.push(chunk.toString()); callback(); } }),
    stderr: new Writable({ write(chunk, _encoding, callback) { stderr.push(chunk.toString()); callback(); } }),
  });
  return { exitCode, stdout: stdout.join(""), stderr: stderr.join("") };
}
