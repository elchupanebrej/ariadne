// Single inventory of the installable Skill Bundle (issue 10).
//
// This module is the one place that declares Skill Bundle membership: our own
// skills and nothing else. The install surface (ticket 11), the packaging
// smoke check (scripts/pack-smoke.mjs), and the canonical-skills assertions
// all derive their expected sets from these constants instead of restating
// the list, so the shipped set and the installed set cannot drift apart.
//
// External Skills are named here as explicitly not members: they belong to
// another author and must only ever be detected, never shipped or modified.

export const SKILL_BUNDLE = [
  "ariadne",
  "ariadne-prime",
  "ariadne-uncertainty",
  "ariadne-frame",
  "ariadne-diagnose",
  "ariadne-transform",
  "ariadne-explore",
  "ariadne-knowledge",
  "ariadne-dependencies",
  "ariadne-dynamics",
  "ariadne-value",
  "ariadne-validate",
  "ariadne-user-challenge",
  "ariadne-narrative",
  "ariadne-thread",
] as const;
export type SkillBundleName = (typeof SKILL_BUNDLE)[number];

export const EXTERNAL_SKILLS = ["codebase-design", "domain-modeling", "grilling"] as const;
export type ExternalSkillName = (typeof EXTERNAL_SKILLS)[number];

export const isBundleSkill = (name: string): name is SkillBundleName =>
  (SKILL_BUNDLE as readonly string[]).includes(name);

export const isExternalSkill = (name: string): name is ExternalSkillName =>
  (EXTERNAL_SKILLS as readonly string[]).includes(name);

// package.json `files` entries contributed by the bundle.
export const bundlePackageFiles = (bundle: readonly string[] = SKILL_BUNDLE): string[] =>
  bundle.map((skill) => `.agents/skills/${skill}`);

// Tarball entries that must exist for the bundle to be shippable.
export const bundleTarballRequiredFiles = (bundle: readonly string[] = SKILL_BUNDLE): string[] =>
  bundle.flatMap((skill) => [
    `package/.agents/skills/${skill}/SKILL.md`,
    ...(skill === "ariadne" || skill === "ariadne-prime"
      ? [`package/.agents/skills/${skill}/example/check.mjs`]
      : []),
  ]);

// Strict-allowlist patterns for bundle skills inside the tarball.
export const bundleTarballAllowedPatterns = (bundle: readonly string[] = SKILL_BUNDLE): RegExp[] =>
  bundle.map((skill) => new RegExp(`^package/\\.agents/skills/${skill}/`));

// Zero-leakage patterns for external skills: detected, never shipped.
export const externalTarballDisallowedEntries = (
  external: readonly string[] = EXTERNAL_SKILLS,
): { pattern: RegExp; label: string }[] =>
  external.map((skill) => ({
    pattern: new RegExp(`^package/\\.agents/skills/${skill}(/|$)`),
    label: `package/.agents/skills/${skill}/**`,
  }));
