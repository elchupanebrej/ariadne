// Diagnostic probes, not an implementation or a claim of behavioral equivalence.
// Run from the repository root with Node's tsx loader. All fixture writes use /tmp.
import { readFile, writeFile, mkdir, mkdtemp, rm, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { resolve, join, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const load = (path) => import(pathToFileURL(resolve(root, path)).href);
const { partitionCandidateBatch, applyJudgmentSubmission, computeCanonicalAstHash } =
  await load('src/evolution-lab/substrate/diff-engine.ts');
const { runTalosVerificationBarrier } = await load('src/evolution-lab/talos/barrier.ts');
const { createDefaultMasterThreadManifest, MasterThreadManifestSchema } =
  await load('src/evolution-lab/reconstruction/moirai-schema.ts');
const { createDefaultCommandProjectionTable } =
  await load('src/evolution-lab/reconstruction/proteus-schema.ts');
const { renderModalSkillMarkdown } = await load('src/evolution-lab/synthesis/chimera.ts');
const { parseMicroSkillFrontmatter } = await load('src/evolution-lab/substrate/manifest-parser.ts');
const { buildSkillCatalog } = await load('src/evolution-lab/navigation/candidate-catalog.ts');
const { reweaveMasterThread } = await load('src/evolution-lab/reconstruction/moirai-engine.ts');

const timestamp = new Date().toISOString();
const observations = [];
const record = (id, result) => observations.push({ id, ...result });
const now = '2026-10-21T00:00:00.000Z';
const atom = (id, name, statement, extra = {}) => ({
  id, name, dimension: 'Policies', normative_statement: statement,
  attributes: {}, skill_slugs: [name], ...extra,
});
const indexFor = (atoms) => ({
  version: '1.0.0', updated_at: now, skills: {}, equivalence_classes: {}, quarantine: {},
  components: Object.fromEntries(atoms.map((a) => [computeCanonicalAstHash(a), {
    ...a, description: '', content_hash: computeCanonicalAstHash(a),
    source_frameworks: ['fmk:base'], first_seen_at: now, last_seen_at: now,
  }])),
  stats: { total_skills: 0, total_components: atoms.length,
    total_deduplicated_components: 0, total_equivalence_classes: 0 },
});
const submissionFor = (request, judgments, framework = request.framework_slug) => ({
  batch_id: request.batch_id, framework_slug: framework,
  submitted_at: now, judgments,
});

// The semantic relation of these differently worded statements is NOT decided by
// this probe. It measures whether the CLI exposes the pair for external judgment.
const paraphraseBase = atom('base-paraphrase', 'regression',
  'Observe failure prior to applying correction.');
const paraphraseIncoming = atom('incoming-paraphrase', 'scarlet',
  'Demonstrate a defect before repairing it.');
const lexical = partitionCandidateBatch([paraphraseIncoming], [paraphraseBase]);
record('P01', {
  claim: 'Low lexical overlap can become NOVEL without external adjudication.',
  defect_detected: lexical.novelComponents.length === 1 && !lexical.adjudicationRequest,
  novel_ids: lexical.novelComponents.map((a) => a.id),
  exposed_pair_count: lexical.adjudicationRequest?.candidate_pairs.length ?? 0,
  limitation: 'Does not establish the semantic relation of the fixture statements.',
});

const sharedStatement = 'Write a failing test before implementation and verify the failure.';
const incumbents = Array.from({ length: 8 }, (_, i) =>
  atom(`base-${i}`, `incumbent-${i}`, sharedStatement, { evidentiary_rank: 'MEASURED' }));
const incoming = atom('incoming-1', 'incoming-probe', sharedStatement,
  { evidentiary_rank: 'ASSERTED' });
const topK = partitionCandidateBatch([incoming], incumbents, { frameworkSlug: 'incoming' });
record('P02', {
  claim: 'Default topK truncates the declared same-dimension comparison scope.',
  defect_detected: topK.adjudicationRequest.candidate_pairs.length < incumbents.length,
  possible_pair_count: incumbents.length,
  exposed_pair_count: topK.adjudicationRequest.candidate_pairs.length,
});
const request = partitionCandidateBatch([incoming], incumbents,
  { frameworkSlug: 'incoming', topK: 50 }).adjudicationRequest;
const pair = request.candidate_pairs[0];
const novelJudgment = { pair_id: pair.pair_id, relation: 'NOVEL', rationale: 'Diagnostic submission.' };
const partial = applyJudgmentSubmission(submissionFor(request, [novelJudgment]), request, indexFor(incumbents));
record('P03', {
  claim: 'A partial nonempty submission is accepted as an application result.',
  defect_detected: request.candidate_pairs.length > 1 && Boolean(partial.updatedIndex),
  requested_count: request.candidate_pairs.length, submitted_count: 1,
  remaining_count: request.candidate_pairs.length - 1,
  limitation: 'The CLI resumption code, inspected separately, advances immediately after this return.',
});
const contradictory = applyJudgmentSubmission(submissionFor(request, [
  { pair_id: pair.pair_id, relation: 'IDENTICAL', rationale: 'Diagnostic identical verdict.' },
  { pair_id: pair.pair_id, relation: 'CONTRADICTION', rationale: 'Diagnostic contradictory verdict.' },
]), request, indexFor(incumbents));
record('P04', {
  claim: 'Duplicate incompatible verdicts for one pair are accepted together.',
  defect_detected: Object.keys(contradictory.updatedIndex.equivalence_classes).length > 0 &&
    contradictory.quarantinedAtoms.length > 0,
  equivalence_class_count: Object.keys(contradictory.updatedIndex.equivalence_classes).length,
  quarantine_count: contradictory.quarantinedAtoms.length,
});
const foreign = applyJudgmentSubmission(submissionFor(request, [novelJudgment], 'unrelated-source'),
  request, indexFor(incumbents));
record('P05', {
  claim: 'Submission source identity is not checked against the request framework.',
  defect_detected: Object.values(foreign.updatedIndex.components).some((c) =>
    c.id === incoming.id && c.source_frameworks.includes('unrelated-source')),
  request_framework: request.framework_slug, submitted_framework: 'unrelated-source',
});
const identical = applyJudgmentSubmission(submissionFor(request, [{
  pair_id: pair.pair_id, relation: 'IDENTICAL', rationale: 'Diagnostic explicit promotion.',
  promote_exemplar_id: incoming.id,
}]), request, indexFor(incumbents));
const eq = Object.values(identical.updatedIndex.equivalence_classes)[0];
record('P06', {
  claim: 'IDENTICAL can promote a lower declared rank and leave its exemplar unresolved in components.',
  defect_detected: eq.canonical_exemplar_id === incoming.id &&
    !Object.values(identical.updatedIndex.components).some((c) => c.id === incoming.id),
  canonical_exemplar_id: eq.canonical_exemplar_id,
  incoming_rank: incoming.evidentiary_rank, incumbent_rank: pair.substrate_atom.evidentiary_rank,
  unresolved_member_ids: eq.member_component_ids.filter((id) =>
    !Object.values(identical.updatedIndex.components).some((c) => c.id === id)),
});

const manifest = {
  name: 'probe', description: 'Diagnostic fixture.', version: '1.0.0',
  tools: ['shell'], compatibility: ['claude-code'], canonical_basis_dimensions: ['Policies'],
  modes: [{ name: 'standard', description: 'Default mode', default: true }],
};
const modal = renderModalSkillMarkdown(manifest, '# Probe\n\nShared instruction.',
  { standard: 'ORIGINAL_MODE_BODY_SENTINEL' });
const parsed = parseMicroSkillFrontmatter(modal);
const rerendered = renderModalSkillMarkdown({ ...manifest, modes: [
  ...manifest.modes, { name: 'additional', description: 'Additional mode.' },
] }, parsed.body);
record('P07', {
  claim: 'Rerendering a modal body without modeBlocks erases its existing execution mode instructions.',
  defect_detected: modal.includes('ORIGINAL_MODE_BODY_SENTINEL') &&
    !rerendered.includes('ORIGINAL_MODE_BODY_SENTINEL'),
  call_site: 'cli/assimilate.ts applyJudgmentsToStagedSkills',
});

const temp = await mkdtemp(join(tmpdir(), 'ariadne-synthesis-diagnosis-'));
try {
  const skillDir = join(temp, 'skills', 'probe');
  await mkdir(join(skillDir, 'tests'), { recursive: true });
  const probeSkill = renderModalSkillMarkdown({ ...manifest, dependencies: [
    { id: 'missing-required-skill', kind: 'setup', required: true },
  ] }, '# Probe\n\nPerform the diagnostic task.');
  await writeFile(join(skillDir, 'SKILL.md'), probeSkill);
  await writeFile(join(skillDir, 'tests', 'verify.test.ts'),
    'throw new Error("DIAGNOSTIC_ALWAYS_FAILS_IF_EXECUTED");\n');
  const thread = createDefaultMasterThreadManifest();
  const paths = {
    staging_root: temp, skills_dir: join(temp, 'skills'),
    thread_manifest: join(temp, 'master-thread.json'),
    projections_file: join(temp, 'commands.json'),
  };
  await writeFile(paths.thread_manifest, JSON.stringify(thread));
  await writeFile(paths.projections_file, JSON.stringify(createDefaultCommandProjectionTable()));
  const attestation = await runTalosVerificationBarrier(paths, { executeTests: true, runNpmArchTest: true });
  record('P08', {
    claim: 'Talos can pass without runners despite a throwing test, missing dependency, and unresolved phase skill references.',
    defect_detected: attestation.all_gates_passed,
    all_gates_passed: attestation.all_gates_passed,
    gates: attestation.gates.map((g) => ({ gate_name: g.gate_name, passed: g.passed, violations: g.violations })),
    reported_thread_rung: attestation.thread_evidentiary_rung,
    missing_phase_skill_ids: thread.phases.map((p) => p.active_micro_skill_id).filter((id) => id !== 'probe'),
    flags: { executeTests: true, runNpmArchTest: true },
  });
  const catalog = buildSkillCatalog([{ manifest: parseMicroSkillFrontmatter(probeSkill),
    gate_attestation: attestation }]);
  record('P09', {
    claim: 'The catalog trusts the preceding attestation and admits its unexecuted skill.',
    defect_detected: catalog.skills.some((s) => s.skill_id === 'probe'),
    approved_ids: catalog.skills.map((s) => s.skill_id),
    limitation: 'The complete navigation compiler separately rejects missing dependency and phase references.',
  });
  let testRunnerCalls = 0;
  let archRunnerCalls = 0;
  const rejected = await runTalosVerificationBarrier(paths, {
    testRunner: async () => { testRunnerCalls++; return { passed: false, failures: ['Injected failure'] }; },
    archOracleRunner: async () => { archRunnerCalls++; return { passed: false, violations: ['Injected failure'] }; },
  });
  record('P10', {
    claim: 'Counterevidence: supplied failing runners are invoked and block the barrier.',
    defect_detected: rejected.all_gates_passed || testRunnerCalls === 0 || archRunnerCalls === 0,
    all_gates_passed: rejected.all_gates_passed, testRunnerCalls, archRunnerCalls,
  });
  const newPhase = reweaveMasterThread(thread, {
    phase_id: 'new-phase', candidate_skill_id: 'probe', evidentiary_rung: 10, talos_pass_rate: 1,
  });
  record('P11', {
    claim: 'Capability boundary: reweaveMasterThread cannot introduce a phase absent from the incumbent manifest.',
    category: 'capability-boundary', reason: newPhase.reason, reweaved: newPhase.reweaved,
  });
} finally {
  await rm(temp, { recursive: true, force: true });
}

const readJson = async (p) => JSON.parse(await readFile(resolve(root, p), 'utf8'));
const indexPath = '.harness-lab/substrate/index.json';
if (existsSync(resolve(root, indexPath))) {
  const index = await readJson(indexPath);
  const dirs = (await readdir(resolve(root, '.harness-lab/substrate/skills'), { withFileTypes: true }))
    .filter((d) => d.isDirectory()).map((d) => d.name).sort();
  const currentThread = await readJson('.harness-lab/substrate/thread/master-thread.json');
  const validation = MasterThreadManifestSchema.safeParse(currentThread);
  record('P12', {
    category: 'checkout-observation', claim: 'Current canonical index, mirror, and thread disagree.',
    defect_detected: !validation.success || dirs.some((s) => !index.skills[s]),
    stats: index.stats, physical_skill_count: dirs.length,
    unindexed_skill_slugs: dirs.filter((s) => !index.skills[s]),
    shared_skill_slugs: Object.values(index.skills).filter((s) => s.source_frameworks.length > 1).map((s) => s.slug),
    current_thread_schema_valid: validation.success,
    thread_errors: validation.success ? [] : validation.error.issues.map((i) => ({ path: i.path, message: i.message })),
    navigation_outputs_exist: existsSync(resolve(root, '.harness-lab/navigation/master-path.json')),
    navigator_exists: existsSync(resolve(root, '.agents/skills/ariadne-navigator/SKILL.md')),
  });
}

const sourceFiles = [
  'src/evolution-lab/cli/assimilate.ts', 'src/evolution-lab/substrate/engine.ts',
  'src/evolution-lab/substrate/diff-engine.ts', 'src/evolution-lab/substrate/diff-schema.ts',
  'src/evolution-lab/talos/barrier.ts', 'src/evolution-lab/reconstruction/moirai-engine.ts',
  'src/evolution-lab/reconstruction/moirai-schema.ts', 'src/evolution-lab/synthesis/chimera.ts',
  'src/evolution-lab/navigation/candidate-catalog.ts', 'src/evolution-lab/navigation/projection.ts',
  'tests/evolution-lab/end-to-end-assimilation.test.ts',
];
const sourceDigests = Object.fromEntries(await Promise.all(sourceFiles.map(async (p) =>
  [p, createHash('sha256').update(await readFile(resolve(root, p))).digest('hex')])));
const result = {
  captured_at: timestamp, head: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  runtime: { node: process.version, platform: process.platform, cwd: root },
  scope: 'Focused public module probes and current checkout observations; not a full host behavioral evaluation.',
  source_digests: sourceDigests, observations,
  detected_count: observations.filter((o) => o.defect_detected).length,
};
const outIndex = process.argv.indexOf('--out');
if (outIndex !== -1) {
  const outPath = resolve(root, process.argv[outIndex + 1]);
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, JSON.stringify(result, null, 2) + '\n');
}
console.log(JSON.stringify(result, null, 2));
process.exitCode = result.detected_count > 0 ? 1 : 0;
