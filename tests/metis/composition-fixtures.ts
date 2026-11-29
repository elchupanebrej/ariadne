import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  getCompositionStatus,
  prepareStage,
  submitStage,
} from "../../src/metis/composition/coordinator.js";
import type {
  AnalysisArtifactStore,
  AtomizationEvidenceChunk,
  BasisAuditEvidenceChunk,
  ComposeRequest,
  RunStatus,
  SkillAtomizationVerdict,
  SkillEvidenceChunk,
  SourceIRSet,
  SourceRegistration,
  SourceUnitAtomizationVerdict,
  SourceUnitEvidenceChunk,
  SubmitResult,
  WorkRequestSet,
  WorkSubmission,
} from "../../src/metis/composition/types.js";

export const PINNED_MATT_POCOCK: SourceRegistration = {
  framework_id: "fmk:mattpocock-skills",
  framework_slug: "mattpocock-skills",
  commit_sha: "49dd158d1076134a641b33efb035946536778336",
};

export const PINNED_SUPERPOWERS: SourceRegistration = {
  framework_id: "fmk:obra-superpowers",
  framework_slug: "superpowers",
  commit_sha: "bb92a77741419a4ab5f06e711a283343f1ada0c3",
  registered_aliases: ["superpowers"],
};

const PINNED_STORAGE_FIXTURES = resolve(process.cwd(), "tests/metis/fixtures/pinned-storage");
let pinnedStorageRoot: string | undefined;

// Pinned fixtures use Windows-safe directory names; materialize the framework-id layout the engine expects.
// The superpowers registry entry keeps the capture-time locator expected by the saved replay judgments.
export function compositionStorageRoot(): string {
  if (pinnedStorageRoot) return pinnedStorageRoot;
  if (process.platform === "win32") {
    throw new Error("Pinned composition fixtures need the Windows-safe storage key planned in ticket 28.");
  }
  const root = mkdtempSync(join(tmpdir(), "ariadne-pinned-storage-"));
  mkdirSync(join(root, "snapshots"), { recursive: true });
  symlinkSync(join(PINNED_STORAGE_FIXTURES, "snapshots", "fmk_mattpocock-skills"), join(root, "snapshots", "fmk:mattpocock-skills"));
  symlinkSync(join(PINNED_STORAGE_FIXTURES, "snapshots", "fmk_obra-superpowers"), join(root, "snapshots", "fmk:obra-superpowers"));
  copyFileSync(join(PINNED_STORAGE_FIXTURES, "registry.json"), join(root, "registry.json"));
  process.once("exit", () => rmSync(root, { recursive: true, force: true }));
  pinnedStorageRoot = root;
  return root;
}

export function compositionRequest(
  outDir: string,
  sources: SourceRegistration[] = [PINNED_MATT_POCOCK, PINNED_SUPERPOWERS],
): ComposeRequest {
  return { sources, base_generation: "empty", out_dir: outDir };
}

export function isSourceUnitEvidence(
  chunk: AtomizationEvidenceChunk | BasisAuditEvidenceChunk,
): chunk is SourceUnitEvidenceChunk {
  return "kind" in chunk && chunk.kind === "source_unit";
}

export interface SkillVerdictOptions {
  atomRef?: string;
  obligationRef?: string;
  normativeStatement?: string;
  canonicalBody?: string;
}

export function skillAtomizationVerdict(
  skillId: string,
  chunk: SkillEvidenceChunk,
  options: SkillVerdictOptions = {},
): SkillAtomizationVerdict {
  return {
    skill_id: skillId,
    atoms: [
      {
        ref: options.atomRef ?? `atom:${skillId}:core`,
        dimension: "Contracts",
        normative_statement: options.normativeStatement ?? `Contract specification for ${skillId}`,
        canonical_body: options.canonicalBody
          ?? `Operational instruction body for component 'atom:${skillId}:core'. Canonical operational instruction body for '${skillId}'.`,
        spans: [chunk.frontmatter_span],
        origin: "source",
      },
    ],
    obligations: [
      {
        ref: options.obligationRef ?? `ob:${skillId}:req_01`,
        skill_membership: skillId,
        normative_statement: `Behavioral guarantees of ${skillId}`,
        strength: "mandatory",
        spans: [chunk.frontmatter_span],
      },
    ],
    relationships: [],
  };
}

/**
 * Non-skill units are conserved byte-for-byte in their pinned snapshot. Their
 * explicit semantic disposition is recorded at S02, so S01 does not fabricate
 * normative atoms that would pollute the cross-skill comparison matrix.
 */
export function sourceUnitAtomizationVerdict(
  chunk: SourceUnitEvidenceChunk,
): SourceUnitAtomizationVerdict {
  return {
    source_unit_ref: chunk.scope_key,
    source_unit_sha256: chunk.data.sha256,
    atoms: [],
    obligations: [],
    relationships: [],
    rationale: `Pinned ${chunk.data.kind} payload is conserved byte-for-byte and owns no normative component independent of its source skill.`,
  };
}

export function atomizationVerdicts(
  workSet: WorkRequestSet<AtomizationEvidenceChunk>,
  options: { skillVerdict?: (skillId: string, chunk: SkillEvidenceChunk) => SkillAtomizationVerdict } = {},
): Record<string, SkillAtomizationVerdict | SourceUnitAtomizationVerdict> {
  const verdicts: Record<string, SkillAtomizationVerdict | SourceUnitAtomizationVerdict> = {};
  for (const scopeKey of workSet.request.scope) {
    const chunk = workSet.evidence_chunks[scopeKey];
    if (!chunk) throw new Error(`Missing S01 evidence chunk for '${scopeKey}'`);
    verdicts[scopeKey] = isSourceUnitEvidence(chunk)
      ? sourceUnitAtomizationVerdict(chunk)
      : (options.skillVerdict?.(scopeKey, chunk) ?? skillAtomizationVerdict(scopeKey, chunk));
  }
  return verdicts;
}

export type SkillVerdictBuilder = (skillId: string, chunk: SkillEvidenceChunk) => SkillAtomizationVerdict;

export function atomizationSubmission(
  status: RunStatus,
  workSet: WorkRequestSet<AtomizationEvidenceChunk>,
  overrides: Partial<WorkSubmission> = {},
  options: { skillVerdict?: SkillVerdictBuilder } = {},
): WorkSubmission {
  return {
    request_id: workSet.request.request_id,
    run_id: status.run_id,
    run_revision: status.run_revision,
    kind: "atomization",
    submitter_id: "agent:test-oracle",
    verdicts: atomizationVerdicts(workSet, options),
    rationale: "Complete atomization of every scoped skill and non-skill source unit",
    evidence_refs: ["ev:s01:all"],
    ...overrides,
  };
}

export async function completeS01(
  status: RunStatus,
  store: AnalysisArtifactStore,
  options: { storageRoot?: string; skillVerdict?: SkillVerdictBuilder } = {},
): Promise<{ status: RunStatus; workSet: WorkRequestSet<AtomizationEvidenceChunk>; ir: SourceIRSet; result: SubmitResult }> {
  const storageRoot = options.storageRoot ?? compositionStorageRoot();
  const workSet = await prepareStage(status, "S01", store, { storageRoot }) as WorkRequestSet<AtomizationEvidenceChunk>;
  const result = await submitStage(status, atomizationSubmission(status, workSet, {}, { skillVerdict: options.skillVerdict }), store);
  const current = await getCompositionStatus(status.run_id, store);
  // Pin the canonical S02 request set up front so every caller submits against
  // the same source-unit-aware request instead of the S01 inline stub.
  await prepareStage(current, "S02", store, { storageRoot });
  const ir = await loadSourceIR(current, store);
  return { status: current, workSet, ir, result };
}

async function loadSourceIR(status: RunStatus, store: AnalysisArtifactStore): Promise<SourceIRSet> {
  const root = status.stage_roots.S01;
  const ir = root ? await store.getJson<SourceIRSet>(root) : null;
  if (!ir) throw new Error(`S01 source IR is unavailable for run '${status.run_id}'`);
  return ir;
}

export function basisAuditVerdicts(
  ir: SourceIRSet,
  workSet: WorkRequestSet<BasisAuditEvidenceChunk>,
): Record<string, unknown> {
  const verdicts: Record<string, unknown> = {};
  for (const atomRef of Object.keys(ir.atoms)) {
    verdicts[atomRef] = {
      atom_ref: atomRef,
      atomicity_judgment: "accepted",
      responsibility_rationale: `Sole cohesive authority for defining the operational bounds of ${atomRef}`,
      removal_witness: `Omitting ${atomRef} removes runtime interface validation and causes client failure`,
      within_source_independence: { is_independent: true },
    };
  }
  for (const [obRef, obligation] of Object.entries(ir.obligations)) {
    const owningSkill = ir.skills[obligation.skill_membership];
    const coveringAtomRef = owningSkill?.atoms[0]?.ref;
    if (!coveringAtomRef) {
      throw new Error(`Obligation '${obRef}' has no owning skill atom to cover it`);
    }
    verdicts[obRef] = {
      obligation_ref: obRef,
      coverage_judgment: "covered",
      covering_atom_refs: [coveringAtomRef],
      disposition: "covered_by_atom",
    };
  }
  for (const [scopeKey, chunk] of Object.entries(workSet.evidence_chunks)) {
    if (!isSourceUnitEvidence(chunk)) continue;
    verdicts[scopeKey] = {
      source_unit_ref: scopeKey,
      source_unit_sha256: chunk.data.sha256,
      disposition: "non_normative",
      atom_refs: [],
      obligation_refs: [],
      rationale: `Pinned ${chunk.data.kind} payload is conserved byte-for-byte and carries no independent normative semantics.`,
    };
  }
  return verdicts;
}

export function basisAuditSubmission(
  status: RunStatus,
  workSet: WorkRequestSet<BasisAuditEvidenceChunk>,
  ir: SourceIRSet,
  overrides: Partial<WorkSubmission> = {},
): WorkSubmission {
  return {
    request_id: workSet.request.request_id,
    run_id: status.run_id,
    run_revision: status.run_revision,
    kind: "basis-audit",
    submitter_id: "agent:test-oracle",
    verdicts: basisAuditVerdicts(ir, workSet),
    rationale: "Complete validated basis audit with independent atoms and full obligation coverage",
    evidence_refs: ["ev:s02:complete"],
    ...overrides,
  };
}

export async function completeS02(
  status: RunStatus,
  store: AnalysisArtifactStore,
  options: { storageRoot?: string } = {},
): Promise<{ status: RunStatus; workSet: WorkRequestSet<BasisAuditEvidenceChunk>; ir: SourceIRSet; result: SubmitResult }> {
  const storageRoot = options.storageRoot ?? compositionStorageRoot();
  const ir = await loadSourceIR(status, store);
  const workSet = await prepareStage(status, "S02", store, { storageRoot }) as WorkRequestSet<BasisAuditEvidenceChunk>;
  const result = await submitStage(status, basisAuditSubmission(status, workSet, ir), store);
  const current = await getCompositionStatus(status.run_id, store);
  return { status: current, workSet, ir, result };
}

export async function completeS03WithIndependentCore(
  status: RunStatus,
  store: AnalysisArtifactStore,
  options: { storageRoot?: string } = {},
): Promise<{ status: RunStatus; workSet: WorkRequestSet; ir: SourceIRSet }> {
  const storageRoot = options.storageRoot ?? compositionStorageRoot();
  const ir = await loadSourceIR(status, store);
  const workSet = await prepareStage(status, "S03", store, { storageRoot });
  await submitStage(status, {
    request_id: workSet.request.request_id,
    run_id: status.run_id,
    run_revision: status.run_revision,
    kind: "relations",
    submitter_id: "agent:test-oracle",
    verdicts: {
      "block:all": {
        block_key: "block:all",
        cell_keys: workSet.request.scope,
        relation: "INDEPENDENT",
        rationale: "All cell pairs independent across distinct functional roles",
      },
    },
    rationale: "Discharging all relation cells as independent",
    evidence_refs: ["ev:s03:all"],
  }, store);
  const afterRelations = await getCompositionStatus(status.run_id, store);
  await submitStage(afterRelations, {
    request_id: afterRelations.next_request!.request_id,
    run_id: afterRelations.run_id,
    run_revision: afterRelations.run_revision,
    kind: "shared-core",
    submitter_id: "agent:test-oracle",
    verdicts: { classes: {} },
    rationale: "Complete source-only shared core over independent atoms",
    evidence_refs: ["ev:s03:core"],
  }, store);
  const current = await getCompositionStatus(status.run_id, store);
  return { status: current, workSet, ir };
}
