export interface MaterializedSkill {
  slug: string;
  bundle_ref: string;
  task_capabilities: string[];
  task_type?: string;
  path: string;
}

export interface GenerationMetadata {
  root: string;
  catalog: unknown;
  manifest: unknown;
  skills: MaterializedSkill[];
}

export function readGenerationMetadata(generationRoot: string, generationId: string): GenerationMetadata;
export function materializedSkillPaths(generationRoot: string, generationId: string): string[];
export function resolveMaterializedSkill(
  generationRoot: string,
  generationId: string,
  selector?: { slug?: string; bundleRef?: string; capabilityId?: string; taskType?: string },
): MaterializedSkill;
export function resolveNavigatorSkill(generationRoot: string, generationId: string): { slug: string; path: string };
