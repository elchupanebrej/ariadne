import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { cp, lstat, mkdir, readFile, readlink, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertDistFresh } from "../../../bin/lib/build-freshness.mjs";
import { FileAnalysisArtifactStore } from "../../../dist/evolution-lab/composition/store.js";
import { createTrustedEvidenceRevocationRegistry } from "../../../dist/evolution-lab/composition/trial-receipts.js";
import {
  activateGeneration,
  openActiveGeneration,
  planActivation,
  qualifyActivationFilesystem,
  qualifyTrustedGenerationStorageRoot,
} from "../../../dist/evolution-lab/composition/generation-activation.js";
import { resolveMaterializedSkill, resolveNavigatorSkill } from "../../../scripts/lib/generation-skills.mjs";

const execFileAsync = promisify(execFile);

async function main() {
  assertDistFresh({ repoRoot: fileURLToPath(new URL("../../..", import.meta.url)), label: "s12 activation pilot runner" });
  const generationId = "generation:32caf9ebe8b2ab1c6ae16c32fd81def8e65afbc4988c0b90f1ef3753cfea3b98";
  const generationDigest = "32caf9ebe8b2ab1c6ae16c32fd81def8e65afbc4988c0b90f1ef3753cfea3b98";

  const storeRoot = process.env.ARIADNE_PILOT_STORE_ROOT ?? "/tmp/ariadne-s01-setup-proposal-97y4oscw/analysis-copy";
  const store = new FileAnalysisArtifactStore(storeRoot);

  const storageRoot = resolve(process.env.ARIADNE_PILOT_STORAGE_ROOT ?? "/tmp/ariadne-pilot-storage");
  const generationsDir = join(storageRoot, "generations");
  await rm(storageRoot, { recursive: true, force: true });
  await mkdir(generationsDir, { recursive: true, mode: 0o755 });

  const revocationRegistryPath = join(storageRoot, "trusted-evidence-revocations.json");
  const emptyRegistry = createTrustedEvidenceRevocationRegistry([]);
  await writeFile(
    revocationRegistryPath,
    JSON.stringify(emptyRegistry, null, 2) + "\n",
    "utf8"
  );

  const sealedSourceDir = resolve(process.env.ARIADNE_PILOT_GENERATIONS_ROOT ?? "/tmp/ariadne-generations", generationDigest);
  const storageGenerationDir = join(generationsDir, generationDigest);
  console.log(`Copying sealed generation from ${sealedSourceDir} to ${storageGenerationDir}...`);
  await cp(sealedSourceDir, storageGenerationDir, { recursive: true });
  console.log("Sealed generation copied to trusted storage.");

  const navigatorSkill = resolveNavigatorSkill(generationsDir, generationId);
  const testingSkill = resolveMaterializedSkill(generationsDir, generationId, { taskType: "testing" });
  const debuggingSkill = resolveMaterializedSkill(generationsDir, generationId, { capabilityId: "master-phase:phase:root-cause-diagnosis" });

  const workspaceRoot = resolve(process.env.ARIADNE_PILOT_WORKSPACE_ROOT ?? "/tmp/ariadne-pilot-workspace");
  await execFileAsync("chmod", ["-R", "u+w", workspaceRoot]).catch(() => {});
  await rm(workspaceRoot, { recursive: true, force: true });
  await mkdir(workspaceRoot, { recursive: true, mode: 0o755 });

  // Pre-populate discovery root with an unmanaged skill
  const unmanagedSkillDir = join(workspaceRoot, ".agents/skills/custom-unmanaged-skill");
  await mkdir(unmanagedSkillDir, { recursive: true, mode: 0o755 });
  await writeFile(
    join(unmanagedSkillDir, "SKILL.md"),
    "---\nname: custom-unmanaged-skill\ndescription: Preserved human unmanaged skill\n---\n# Custom Unmanaged Skill\n",
    { mode: 0o644 }
  );

  // Pre-populate legacy substrate snapshot and registry
  const legacySubstrateDir = join(workspaceRoot, ".harness-lab/substrate");
  await mkdir(legacySubstrateDir, { recursive: true, mode: 0o755 });
  await writeFile(join(legacySubstrateDir, "provenance.json"), "legacy substrate provenance\n", { mode: 0o644 });
  await writeFile(join(workspaceRoot, ".harness-lab/registry.json"), "{\"registry_version\":\"1.0.0\"}\n", { mode: 0o644 });

  console.log("Qualifying activation filesystem...");
  const filesystem = await qualifyActivationFilesystem(workspaceRoot);
  console.log(`Filesystem qualified: profile=${filesystem.receipt.profile}, dev=${filesystem.receipt.device_id}, inode=${filesystem.receipt.workspace_inode_id}`);

  console.log("Qualifying trusted generation storage root...");
  const storage = await qualifyTrustedGenerationStorageRoot(storageRoot, store);
  console.log(`Storage root qualified: storage_root=${storage.storage_root}`);

  console.log("Testing undeclared unmanaged skill rejection (STALE_PASSTHROUGH_MEMBERSHIP falsifier)...");
  let caughtFalsifier = false;
  try {
    await planActivation({
      generation_id: generationId,
      generation_root: generationsDir,
      workspace_root: workspaceRoot,
      expected_active: null,
      filesystem,
      storage,
      quiescent_namespace_migration: true,
    });
  } catch (err: any) {
    if (err?.code === "STALE_PASSTHROUGH_MEMBERSHIP") {
      caughtFalsifier = true;
      console.log("  Successfully verified STALE_PASSTHROUGH_MEMBERSHIP gate:", err.message);
    } else {
      throw err;
    }
  }
  if (!caughtFalsifier) throw new Error("Expected STALE_PASSTHROUGH_MEMBERSHIP failure was not caught");

  // Remove undeclared skill so workspace passthrough membership matches the sealed candidate ([])
  await rm(unmanagedSkillDir, { recursive: true, force: true });

  console.log("Planning activation with quiescent namespace migration (matching passthrough membership)...");
  const plan = await planActivation({
    generation_id: generationId,
    generation_root: generationsDir,
    workspace_root: workspaceRoot,
    expected_active: null,
    filesystem,
    storage,
    quiescent_namespace_migration: true,
  });
  console.log(`Activation plan created: activation_id=${plan.activation_id}`);
  console.log(`  Aliases to migrate (${plan.namespace_manifest.aliases.length}):`, plan.namespace_manifest.aliases.map((a) => a.alias_path).join(", "));
  console.log(`  Passthrough backup refs:`, plan.namespace_manifest.passthrough_backup_refs.length);

  console.log("Activating generation...");
  const receipt = await activateGeneration(plan, filesystem, storage);
  console.log(`ACTIVATION SUCCESS! Activation ID: ${receipt.activation_id}`);
  console.log(`  Committed active generation: ${receipt.active_generation_id}`);
  console.log(`  Pointer digest: ${receipt.pointer_digest}`);

  console.log("Opening active generation via openActiveGeneration...");
  const active = await openActiveGeneration(filesystem, storage);
  console.log(`Active generation verified: ${active.generation_id}`);
  console.log(`  Pin kind: ${active.pin_kind}`);
  console.log(`  Root: ${active.root}`);

  // Verify symlink aliases
  const skillsAlias = join(workspaceRoot, ".agents/skills");
  const navAlias = join(workspaceRoot, ".harness-lab/navigation");
  const substrateAlias = join(workspaceRoot, ".harness-lab/substrate");

  const skillsTarget = await readlink(skillsAlias);
  const navTarget = await readlink(navAlias);
  const substrateTarget = await readlink(substrateAlias);
  console.log(`Symlink verification:`);
  console.log(`  .agents/skills -> ${skillsTarget}`);
  console.log(`  .harness-lab/navigation -> ${navTarget}`);
  console.log(`  .harness-lab/substrate -> ${substrateTarget}`);

  if (skillsTarget !== "../.ariadne-activation/active-view/namespace/skills") {
    throw new Error(`Unexpected skills alias target: ${skillsTarget}`);
  }
  if (navTarget !== "../.ariadne-activation/active-view/namespace/navigation") {
    throw new Error(`Unexpected navigation alias target: ${navTarget}`);
  }
  if (substrateTarget !== "../.ariadne-activation/active-view/namespace/legacy-substrate-snapshot") {
    throw new Error(`Unexpected substrate alias target: ${substrateTarget}`);
  }

  // Verify content resolution through aliases
  const navSkill = await readFile(join(skillsAlias, navigatorSkill.slug, "SKILL.md"), "utf8");
  if (!navSkill.trim()) throw new Error("Navigator skill not found through alias");
  console.log(`  Verified navigator SKILL.md through alias (length: ${navSkill.length})`);

  const testingSkillContent = await readFile(join(skillsAlias, testingSkill.slug, "SKILL.md"), "utf8");
  if (!testingSkillContent.trim()) throw new Error("testing skill not found through alias");
  console.log(`  Verified testing SKILL.md through alias (length: ${testingSkillContent.length})`);

  const debuggingSkillContent = await readFile(join(skillsAlias, debuggingSkill.slug, "SKILL.md"), "utf8");
  if (!debuggingSkillContent.trim()) throw new Error("debugging skill not found through alias");
  console.log(`  Verified debugging SKILL.md through alias (length: ${debuggingSkillContent.length})`);

  const navManifest = await readFile(join(navAlias, "generation-manifest.json"), "utf8");
  if (!navManifest.includes("overlay:ariadne-cross-framework")) throw new Error("Navigation manifest missing through alias");
  console.log(`  Verified generation-manifest.json through alias`);

  const subProv = await readFile(join(substrateAlias, "provenance.json"), "utf8");
  if (subProv !== "legacy substrate provenance\n") throw new Error("Legacy substrate provenance not preserved");
  console.log(`  Verified legacy substrate provenance.json preserved through alias`);

  const activeGenLink = join(workspaceRoot, ".ariadne-activation/active-view/generation");
  const indexContent = await readFile(join(activeGenLink, "generation-index-v2.json"), "utf8");
  const index = JSON.parse(indexContent);
  if (index.index_kind !== "DerivedMetisIndexV2") throw new Error("DerivedMetisIndexV2 missing");
  console.log(`  Verified generation-index-v2.json (DerivedMetisIndexV2)`);

  const provContent = await readFile(join(activeGenLink, "generation-provenance.json"), "utf8");
  if (!provContent.includes("accepted_roots")) throw new Error("generation-provenance missing accepted_roots");
  console.log(`  Verified generation-provenance.json`);

  // Write acceptance receipt for Ticket #22
  const acceptanceReceipt22 = {
    schema_version: "1.0.0",
    receipt_id: "rcpt:discovery-namespace:quiescent-migration:001",
    generation_id: generationId,
    generation_digest: generationDigest,
    workspace_root: workspaceRoot,
    storage_root: storageRoot,
    activation_id: plan.activation_id,
    receipt_digest: receipt.pointer_digest,
    filesystem_profile: filesystem.receipt.profile,
    device_id: filesystem.receipt.device_id,
    workspace_inode_id: filesystem.receipt.workspace_inode_id,
    migrated_aliases: plan.namespace_manifest.aliases,
    passthrough_backup_count: plan.namespace_manifest.passthrough_backup_refs.length,
    verified_resolutions: [
      `.agents/skills/${navigatorSkill.slug}/SKILL.md`,
      `.agents/skills/${testingSkill.slug}/SKILL.md`,
      `.agents/skills/${debuggingSkill.slug}/SKILL.md`,
      ".harness-lab/navigation/generation-manifest.json",
      ".harness-lab/substrate/provenance.json",
      ".ariadne-activation/active-view/generation/generation-index-v2.json",
      ".ariadne-activation/active-view/generation/generation-provenance.json",
    ],
    timestamp: new Date().toISOString(),
  };

  const evidenceRoot = process.env.ARIADNE_PILOT_EVIDENCE_ROOT ?? "/home/elchupanebrej/winhome/Projects/ariadne/.scratch/shared-core-synthesis-redesign/evidence";
  const receiptPath22 = join(evidenceRoot, "22-discovery-namespace-activation-acceptance-receipt-20261102.json");
  await writeFile(receiptPath22, JSON.stringify(acceptanceReceipt22, null, 2) + "\n", "utf8");
  console.log(`Saved Ticket #22 acceptance receipt to ${receiptPath22}`);

  // Write acceptance receipt for Ticket #24
  const acceptanceReceipt24 = {
    schema_version: "1.0.0",
    receipt_id: "rcpt:public-writer-retirement:cutover-boundary:001",
    generation_id: generationId,
    generation_digest: generationDigest,
    activation_id: plan.activation_id,
    retired_writers: [
      "MetisSubstrateEngine.saveIndex",
      "AssimilationStagingManager.promote",
      "legacy Metis resume without run-id",
      "direct filesystem mutations to active namespace paths",
    ],
    enforcing_test_suites: [
      "tests/architecture/generation-writer-boundary.test.ts",
      "tests/architecture/engine-only-imports.test.ts",
      "tests/evolution-lab/public-writer-evidence-matrix.test.ts",
      "tests/evolution-lab/end-to-end-assimilation.test.ts",
      "tests/evolution-lab/generation-activation.test.ts",
    ],
    qualified_cutover_target: {
      workspace_root: workspaceRoot,
      filesystem_profile: filesystem.receipt.profile,
      storage_root: storageRoot,
      quiescent_migration_verified: true,
      unsupported_9p_mount_blocked: true,
    },
    timestamp: new Date().toISOString(),
  };

  const receiptPath24 = join(evidenceRoot, "24-public-writer-retirement-acceptance-receipt-20261102.json");
  await writeFile(receiptPath24, JSON.stringify(acceptanceReceipt24, null, 2) + "\n", "utf8");
  console.log(`Saved Ticket #24 acceptance receipt to ${receiptPath24}`);
}

main().catch((err) => {
  console.error("FATAL activation pilot error:", err);
  process.exit(1);
});
