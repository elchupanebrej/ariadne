import {
  FrameworkRegistryConfigSchema,
  FrameworkSourceConfigSchema,
  REGISTRY_SCHEMA_VERSION,
  type FrameworkRegistryConfig,
  type FrameworkSourceConfig,
} from "./schema.js";
import { REFERENCE_FRAMEWORKS } from "./reference-frameworks.js";

const INITIAL_REGISTRY_TIMESTAMP = "2026-10-12T00:00:00.000Z";

export class FrameworkRegistry {
  private config: FrameworkRegistryConfig;

  constructor(config: FrameworkRegistryConfig) {
    this.config = FrameworkRegistryConfigSchema.parse(config);
  }

  static createDefault(): FrameworkRegistry {
    return new FrameworkRegistry({
      registry_version: REGISTRY_SCHEMA_VERSION,
      updated_at: INITIAL_REGISTRY_TIMESTAMP,
      frameworks: [...REFERENCE_FRAMEWORKS],
    });
  }

  static fromJSON(value: unknown): FrameworkRegistry {
    return new FrameworkRegistry(FrameworkRegistryConfigSchema.parse(value));
  }

  list(): FrameworkSourceConfig[] {
    return this.config.frameworks.map(copyFramework);
  }

  get(idOrSlug: string): FrameworkSourceConfig | undefined {
    const found = this.config.frameworks.find(
      (framework) => framework.framework_id === idOrSlug || framework.slug === idOrSlug,
    );
    return found ? copyFramework(found) : undefined;
  }

  register(input: FrameworkSourceConfig): void {
    const framework = FrameworkSourceConfigSchema.parse(input);
    if (this.config.frameworks.some((candidate) => candidate.framework_id === framework.framework_id)) {
      throw new Error(`Framework ID '${framework.framework_id}' must be unique`);
    }
    if (this.config.frameworks.some((candidate) => candidate.slug === framework.slug)) {
      throw new Error(`Framework slug '${framework.slug}' must be unique`);
    }
    this.config = FrameworkRegistryConfigSchema.parse({
      ...this.config,
      updated_at: new Date().toISOString(),
      frameworks: [...this.config.frameworks, framework],
    });
  }

  toJSON(): FrameworkRegistryConfig {
    return {
      ...this.config,
      frameworks: this.list(),
    };
  }
}

export const createDefaultFrameworkRegistry = (): FrameworkRegistry => FrameworkRegistry.createDefault();

const copyFramework = (framework: FrameworkSourceConfig): FrameworkSourceConfig => ({
  ...framework,
  discovery_patterns: [...framework.discovery_patterns],
  exclude_patterns: [...framework.exclude_patterns],
  tags: [...framework.tags],
});

