import { z } from "zod";

export const REGISTRY_SCHEMA_VERSION = "1.0.0" as const;

export const FrameworkIdSchema = z
  .string()
  .regex(/^fmk:[a-z0-9]+(?:-[a-z0-9]+)*$/, "Framework IDs must use the fmk:<slug> form");

export const GitCommitShaSchema = z
  .string()
  .regex(/^[0-9a-f]{40}$/, "Commit SHA must be 40 lowercase hexadecimal characters");

export const FrameworkSourceConfigSchema = z
  .object({
    framework_id: FrameworkIdSchema,
    name: z.string().min(1),
    slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    description: z.string(),
    repository_url: z.string().min(1),
    default_ref: z.string().min(1).default("main"),
    pinned_commit_sha: GitCommitShaSchema.optional(),
    adapter_type: z.string().min(1),
    discovery_patterns: z.array(z.string().min(1)).min(1),
    exclude_patterns: z.array(z.string()).default([".git/**", "node_modules/**", "dist/**"]),
    max_file_size_bytes: z.number().int().positive().default(5_242_880),
    tags: z.array(z.string()).default([]),
    enabled: z.boolean().default(true),
    reference_role: z.enum(["primary", "config-only"]),
  })
  .strict();

export type FrameworkSourceConfig = z.infer<typeof FrameworkSourceConfigSchema>;

export const FrameworkRegistryConfigSchema = z
  .object({
    registry_version: z.string().regex(/^\d+\.\d+\.\d+$/),
    updated_at: z.string().datetime({ offset: true }),
    frameworks: z.array(FrameworkSourceConfigSchema),
  })
  .strict()
  .superRefine(({ frameworks }, context) => {
    const ids = new Set<string>();
    const slugs = new Set<string>();
    for (const [index, framework] of frameworks.entries()) {
      if (ids.has(framework.framework_id)) {
        context.addIssue({
          code: "custom",
          message: `Framework ID '${framework.framework_id}' must be unique`,
          path: ["frameworks", index, "framework_id"],
        });
      }
      if (slugs.has(framework.slug)) {
        context.addIssue({
          code: "custom",
          message: `Framework slug '${framework.slug}' must be unique`,
          path: ["frameworks", index, "slug"],
        });
      }
      ids.add(framework.framework_id);
      slugs.add(framework.slug);
    }
  });

export type FrameworkRegistryConfig = z.infer<typeof FrameworkRegistryConfigSchema>;

