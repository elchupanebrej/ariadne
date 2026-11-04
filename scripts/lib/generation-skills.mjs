import { readFileSync } from "node:fs";
import { join } from "node:path";

const GENERATION_ID = /^generation:([a-f0-9]{64})$/;
const SKILL_PATH = /^\.agents\/skills\/([^/]+)\/SKILL\.md$/;

function readJson(path, label) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`[generation-skills] cannot read ${label} at '${path}': ${error.message}`);
  }
}

function generationDirectory(generationRoot, generationId) {
  const match = GENERATION_ID.exec(generationId);
  if (!match) throw new Error(`[generation-skills] invalid generation id '${generationId}'`);
  return join(generationRoot, match[1]);
}

export function readGenerationMetadata(generationRoot, generationId) {
  const root = generationDirectory(generationRoot, generationId);
  const navigationRoot = join(root, "projection", ".harness-lab", "navigation");
  const catalog = readJson(join(navigationRoot, "skill-catalog.json"), "skill catalog");
  const manifest = readJson(join(navigationRoot, "generation-manifest.json"), "generation manifest");
  const skills = (catalog.skills ?? []).map((skill) => ({
    slug: skill.slug,
    bundle_ref: skill.bundle_ref ?? skill.skill_id,
    task_capabilities: skill.task_capabilities ?? [],
    task_type: skill.capability_metadata?.task_type,
    path: `projection/${skill.projection_path ?? `.agents/skills/${skill.slug}/SKILL.md`}`,
  }));
  return { root, catalog, manifest, skills };
}

export function materializedSkillPaths(generationRoot, generationId) {
  return readGenerationMetadata(generationRoot, generationId).skills.map((skill) => skill.path);
}

export function resolveMaterializedSkill(generationRoot, generationId, selector = {}) {
  const { skills } = readGenerationMetadata(generationRoot, generationId);
  const matches = skills.filter((skill) => {
    if (selector.slug !== undefined && skill.slug !== selector.slug) return false;
    if (selector.bundleRef !== undefined && skill.bundle_ref !== selector.bundleRef) return false;
    if (selector.capabilityId !== undefined && !skill.task_capabilities.includes(selector.capabilityId)) return false;
    if (selector.taskType !== undefined && skill.task_type !== selector.taskType) return false;
    return selector.slug !== undefined || selector.bundleRef !== undefined || selector.capabilityId !== undefined || selector.taskType !== undefined;
  });
  if (matches.length === 0) {
    const available = skills.map((skill) => `${skill.slug} (${skill.bundle_ref})`).join(", ");
    throw new Error(`[generation-skills] no materialized skill matches ${JSON.stringify(selector)}; available: ${available}`);
  }
  if (matches.length > 1) {
    throw new Error(`[generation-skills] selector ${JSON.stringify(selector)} is ambiguous: ${matches.map((skill) => skill.slug).join(", ")}`);
  }
  return matches[0];
}

export function resolveNavigatorSkill(generationRoot, generationId) {
  const { manifest } = readGenerationMetadata(generationRoot, generationId);
  const managed = new Set(manifest.namespace?.managed_skill_slugs ?? []);
  const candidates = (manifest.expected_outputs ?? [])
    .map((path) => SKILL_PATH.exec(path))
    .filter((match) => match && !managed.has(match[1]));
  if (candidates.length !== 1) {
    throw new Error(`[generation-skills] expected exactly one unmanaged navigator skill in the generation manifest, found ${candidates.length}`);
  }
  const slug = candidates[0][1];
  return { slug, path: `projection/.agents/skills/${slug}/SKILL.md` };
}
