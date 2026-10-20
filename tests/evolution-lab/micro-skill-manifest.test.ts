import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ContextPointerTypeSchema,
  DependencyKindSchema,
  DependencyModeSchema,
  MicroSkillDependencySchema,
  ContextInContractSchema,
  ContextOutContractSchema,
  HermeticScriptDescriptorSchema,
  HermeticReferenceDescriptorSchema,
  MicroSkillProvenanceSchema,
  MicroSkillFrontmatterSchema,
  parseMicroSkillFrontmatter,
  validateHermeticSkillBundle,
  rewriteAstNamespace,
} from "../../src/evolution-lab/substrate/index.js";

describe("Micro-Skill Manifest Schema", () => {
  it("validates all canonical ContextPointerType enumeration values", () => {
    const validPointers = [
      "TASK_PROMPT",
      "DIFF_RANGE",
      "PLAN_POINTER",
      "TARGET_PATHS",
      "WORKTREE_ROOT",
      "DOMAIN_CONTEXT",
    ];

    for (const pointer of validPointers) {
      expect(ContextPointerTypeSchema.parse(pointer)).toBe(pointer);
    }

    expect(() => ContextPointerTypeSchema.parse("INVALID_POINTER")).toThrow();
  });

  it("validates DependencyKind and DependencyMode enumerations", () => {
    const validKinds = ["setup", "policy", "subskill", "verification"];
    for (const kind of validKinds) {
      expect(DependencyKindSchema.parse(kind)).toBe(kind);
    }
    expect(() => DependencyKindSchema.parse("runtime_service")).toThrow();

    const validModes = ["fast-inline", "standard", "strict-isolated"];
    for (const mode of validModes) {
      expect(DependencyModeSchema.parse(mode)).toBe(mode);
    }
    expect(() => DependencyModeSchema.parse("parallel-cluster")).toThrow();
  });

  it("validates MicroSkillDependencySchema defaults and options", () => {
    const dep = MicroSkillDependencySchema.parse({
      id: "tdd",
      kind: "policy",
    });
    expect(dep.id).toBe("tdd");
    expect(dep.kind).toBe("policy");
    expect(dep.required).toBe(true);
    expect(dep.mode).toBeUndefined();

    const fullDep = MicroSkillDependencySchema.parse({
      id: "using-git-worktrees",
      kind: "setup",
      mode: "strict-isolated",
      required: false,
      invocation_phase_id: "preparation",
      description: "Worktree prerequisite",
    });
    expect(fullDep.mode).toBe("strict-isolated");
    expect(fullDep.required).toBe(false);
    expect(fullDep.invocation_phase_id).toBe("preparation");
  });

  it("validates ContextInContractSchema and ContextOutContractSchema", () => {
    const contextIn = ContextInContractSchema.parse({
      type: "PLAN_POINTER",
      fallback: "INFER_FROM_WORKSPACE",
      description: "Path to active plan file",
    });
    expect(contextIn.type).toBe("PLAN_POINTER");
    expect(contextIn.required).toBe(true);
    expect(contextIn.fallback).toBe("INFER_FROM_WORKSPACE");

    expect(() =>
      ContextInContractSchema.parse({
        type: "PLAN_POINTER",
        fallback: "UNKNOWN_FALLBACK",
      }),
    ).toThrow();

    const contextOut = ContextOutContractSchema.parse({
      type: "DIFF_RANGE",
      description: "Git revision range",
    });
    expect(contextOut.type).toBe("DIFF_RANGE");
    expect(contextOut.required).toBe(true);
  });

  it("enforces hermetic isolation in script and reference descriptors", () => {
    const validScript = HermeticScriptDescriptorSchema.parse({
      name: "task-done",
      operation_id: "op:task-done",
      path: "scripts/task-done.sh",
      executable: true,
    });
    expect(validScript.path).toBe("scripts/task-done.sh");

    expect(() =>
      HermeticScriptDescriptorSchema.parse({
        name: "escape-script",
        operation_id: "op:escape",
        path: "../external/script.sh",
      }),
    ).toThrow(/parent directory traversal/);

    const validRef = HermeticReferenceDescriptorSchema.parse({
      name: "rules",
      artifact_id: "art:rules",
      path: "references/rules.md",
    });
    expect(validRef.path).toBe("references/rules.md");

    expect(() =>
      HermeticReferenceDescriptorSchema.parse({
        name: "escape-ref",
        artifact_id: "art:escape",
        path: "../../shared/template.md",
      }),
    ).toThrow(/parent directory traversal/);
  });

  it("validates MicroSkillProvenanceSchema", () => {
    const prov = MicroSkillProvenanceSchema.parse({
      canonical_ast_hash: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      primary_source: "superpowers:executing-plans",
    });
    expect(prov.canonical_ast_hash).toBeDefined();
    expect(prov.lineage_sources).toEqual([]);
  });

  it("validates a complete MicroSkillFrontmatterSchema", () => {
    const frontmatter = MicroSkillFrontmatterSchema.parse({
      name: "executing-plans",
      description: "Executes plan tasks continuously with TDD verification",
      version: "1.0.0",
      aliases: ["superpowers:executing-plans", "obra:executing-plans"],
      tools: ["shell"],
      compatibility: ["claude-code", "gemini-cli"],
      canonical_basis_dimensions: ["Contracts", "Policies", "Verification", "Workflows"],
      context_in: [
        {
          type: "PLAN_POINTER",
          required: true,
          fallback: "INFER_FROM_WORKSPACE",
        },
      ],
      context_out: [
        {
          type: "DIFF_RANGE",
          required: true,
        },
      ],
      dependencies: [
        {
          id: "tdd",
          kind: "policy",
          mode: "fast-inline",
        },
      ],
      scripts: [
        {
          name: "task-done",
          operation_id: "op:task-done",
          path: "scripts/task-done.sh",
        },
      ],
      references: [
        {
          name: "execution-rules",
          artifact_id: "art:execution-rules",
          path: "references/execution-rules.md",
        },
      ],
      provenance: {
        canonical_ast_hash: "abcdef123456",
        primary_source: "superpowers:executing-plans",
      },
    });

    expect(frontmatter.name).toBe("executing-plans");
    expect(frontmatter.dependencies[0]?.id).toBe("tdd");
    expect(frontmatter.dependencies[0]?.required).toBe(true);
    expect(frontmatter.scripts[0]?.executable).toBe(true);
  });
});

describe("Micro-Skill Frontmatter Parser", () => {
  it("parses valid SKILL.md content and separates frontmatter from body", () => {
    const rawContent = `---
name: "executing-plans"
description: "Executes engineering plan tasks continuously without pause."
version: "1.0.0"
aliases:
  - "superpowers:executing-plans"
tools:
  - "shell"
compatibility:
  - "claude-code"
  - "gemini-cli"
canonical_basis_dimensions:
  - "Contracts"
  - "Policies"
context_in:
  - type: "PLAN_POINTER"
    required: true
    fallback: "INFER_FROM_WORKSPACE"
    description: "Active plan file"
context_out:
  - type: "DIFF_RANGE"
    required: true
    description: "Git revision range"
dependencies:
  - id: "tdd"
    kind: "policy"
    mode: "fast-inline"
    required: true
scripts:
  - name: "task-done"
    operation_id: "op:task-done"
    path: "scripts/task-done.sh"
    executable: true
references:
  - name: "execution-rules"
    artifact_id: "art:execution-rules"
    path: "references/execution-rules.md"
provenance:
  canonical_ast_hash: "hash1234"
  primary_source: "superpowers:executing-plans"
  lineage_sources:
    - "obra:executing-plans"
---

# Executing Plans

This micro-skill executes tasks in succession.
`;

    const parsed = parseMicroSkillFrontmatter(rawContent);
    expect(parsed.name).toBe("executing-plans");
    expect(parsed.frontmatter.name).toBe("executing-plans");
    expect(parsed.frontmatter.description).toBe("Executes engineering plan tasks continuously without pause.");
    expect(parsed.frontmatter.aliases).toEqual(["superpowers:executing-plans"]);
    expect(parsed.frontmatter.context_in).toHaveLength(1);
    expect(parsed.frontmatter.context_in[0]?.type).toBe("PLAN_POINTER");
    expect(parsed.frontmatter.context_in[0]?.fallback).toBe("INFER_FROM_WORKSPACE");
    expect(parsed.frontmatter.context_out[0]?.type).toBe("DIFF_RANGE");
    expect(parsed.frontmatter.dependencies).toHaveLength(1);
    expect(parsed.frontmatter.dependencies[0]?.id).toBe("tdd");
    expect(parsed.frontmatter.dependencies[0]?.kind).toBe("policy");
    expect(parsed.frontmatter.dependencies[0]?.mode).toBe("fast-inline");
    expect(parsed.frontmatter.scripts).toHaveLength(1);
    expect(parsed.frontmatter.scripts[0]?.path).toBe("scripts/task-done.sh");
    expect(parsed.frontmatter.references).toHaveLength(1);
    expect(parsed.frontmatter.references[0]?.path).toBe("references/execution-rules.md");
    expect(parsed.frontmatter.provenance?.primary_source).toBe("superpowers:executing-plans");
    expect(parsed.frontmatter.provenance?.lineage_sources).toEqual(["obra:executing-plans"]);
    expect(parsed.body).toContain("# Executing Plans");
  });

  it("fails closed on malformed frontmatter with invalid context pointer", () => {
    const rawContent = `---
name: "broken-skill"
description: "Invalid context pointer"
context_in:
  - type: "NON_EXISTENT_POINTER"
    required: true
---
Body text
`;
    expect(() => parseMicroSkillFrontmatter(rawContent)).toThrow();
  });

  it("fails closed on malformed frontmatter with invalid dependency kind", () => {
    const rawContent = `---
name: "broken-skill"
description: "Invalid dependency kind"
dependencies:
  - id: "some-dep"
    kind: "unsupported-kind"
---
Body text
`;
    expect(() => parseMicroSkillFrontmatter(rawContent)).toThrow();
  });

  it("fails closed on non-hermetic script or reference path in frontmatter", () => {
    const rawContent = `---
name: "escape-skill"
description: "Attempts parent traversal"
scripts:
  - name: "leak"
    operation_id: "op:leak"
    path: "../leak.sh"
---
Body text
`;
    expect(() => parseMicroSkillFrontmatter(rawContent)).toThrow(/parent directory traversal/);
  });
});

describe("AST Namespace Rewriter", () => {
  it("rewrites known third-party prefixes to canonical substrate:* slugs and tracks aliases", () => {
    const inputProse = `
# Executing Plans
Before starting, ensure superpowers:using-git-worktrees is active.
Then follow superpowers:tdd in fast-inline mode.
Execute with /gsd:fast or mattpocock:code-review.
Already canonical substrate:verify remains unchanged.
`;

    const result = rewriteAstNamespace(inputProse);

    expect(result.rewrittenContent).toContain("substrate:using-git-worktrees");
    expect(result.rewrittenContent).toContain("substrate:tdd");
    expect(result.rewrittenContent).toContain("/substrate:fast");
    expect(result.rewrittenContent).toContain("substrate:code-review");
    expect(result.rewrittenContent).toContain("substrate:verify");

    expect(result.aliases).toEqual({
      "superpowers:using-git-worktrees": "substrate:using-git-worktrees",
      "superpowers:tdd": "substrate:tdd",
      "gsd:fast": "substrate:fast",
      "mattpocock:code-review": "substrate:code-review",
    });
  });

  it("supports custom prefix maps", () => {
    const input = "Invoke custom-vendor:audit and internal:check.";
    const result = rewriteAstNamespace(input, {
      "custom-vendor": "substrate",
      internal: "substrate",
    });

    expect(result.rewrittenContent).toBe("Invoke substrate:audit and substrate:check.");
    expect(result.aliases).toEqual({
      "custom-vendor:audit": "substrate:audit",
      "internal:check": "substrate:check",
    });
  });
});

describe("Hermetic Skill Bundle Validator", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = join(tmpdir(), `test-hermetic-skill-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(tempDir, { recursive: true });
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("validates a compliant, fully hermetic micro-skill bundle", async () => {
    await mkdir(join(tempDir, "scripts"), { recursive: true });
    await mkdir(join(tempDir, "references"), { recursive: true });
    await mkdir(join(tempDir, "tests"), { recursive: true });

    await writeFile(join(tempDir, "scripts", "task-done.sh"), "#!/bin/bash\nexit 0\n");
    await writeFile(join(tempDir, "references", "rules.md"), "# Execution Rules\n");
    await writeFile(join(tempDir, "tests", "verify.test.ts"), "import { test } from 'vitest';\n");

    const skillContent = `---
name: "hermetic-skill"
description: "Compliant hermetic bundle"
version: "1.0.0"
scripts:
  - name: "task-done"
    operation_id: "op:task-done"
    path: "scripts/task-done.sh"
references:
  - name: "rules"
    artifact_id: "art:rules"
    path: "references/rules.md"
---

# Hermetic Skill
Self-contained instructions.
`;

    await writeFile(join(tempDir, "SKILL.md"), skillContent);

    const result = validateHermeticSkillBundle(tempDir);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.has_verification_suite).toBe(true);
    expect(result.frontmatter?.name).toBe("hermetic-skill");
  });

  it("rejects bundle missing SKILL.md", () => {
    const result = validateHermeticSkillBundle(tempDir);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("SKILL.md not found"))).toBe(true);
  });

  it("rejects bundle where referenced script does not exist on disk", async () => {
    await mkdir(join(tempDir, "tests"), { recursive: true });
    await writeFile(join(tempDir, "tests", "verify.test.ts"), "// test\n");

    const skillContent = `---
name: "missing-asset"
description: "References missing script"
scripts:
  - name: "missing"
    operation_id: "op:missing"
    path: "scripts/non-existent.sh"
---
`;
    await writeFile(join(tempDir, "SKILL.md"), skillContent);

    const result = validateHermeticSkillBundle(tempDir);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("Hermetic script not found on disk"))).toBe(true);
  });

  it("rejects bundle when markdown body contains parent directory traversal", async () => {
    await mkdir(join(tempDir, "tests"), { recursive: true });
    await writeFile(join(tempDir, "tests", "verify.test.ts"), "// test\n");

    const skillContent = `---
name: "leaky-prose"
description: "Has parent traversal in prose"
---

# Leaky Prose
Read template at [shared](../shared-templates/guide.md).
`;
    await writeFile(join(tempDir, "SKILL.md"), skillContent);

    const result = validateHermeticSkillBundle(tempDir);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("parent directory traversal"))).toBe(true);
  });

  it("rejects bundle missing autonomous B7 tests directory or test files", async () => {
    const skillContent = `---
name: "untested-skill"
description: "No B7 test suite"
---

# Untested
`;
    await writeFile(join(tempDir, "SKILL.md"), skillContent);

    const result = validateHermeticSkillBundle(tempDir);
    expect(result.valid).toBe(false);
    expect(result.has_verification_suite).toBe(false);
    expect(result.errors.some((e) => e.includes("B7 verification suite"))).toBe(true);
  });
});
