import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

export const MacroWorkflowTransitionSchema = z.object({
  phase: z.string().min(1),
  current_state: z.string().min(1),
  trigger_event: z.string().min(1),
  target_skill: z.string().min(1),
  skill_mode: z.string().optional(),
  next_state: z.string().min(1),
  required_context_pointers: z.array(z.string().min(1)),
});
export type MacroWorkflowTransition = z.infer<typeof MacroWorkflowTransitionSchema>;

export const MacroWorkflowDefinitionSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  initial_state: z.string().min(1),
  terminal_state: z.string().min(1),
  transitions: z.array(MacroWorkflowTransitionSchema).min(1),
});
export type MacroWorkflowDefinition = z.infer<typeof MacroWorkflowDefinitionSchema>;

export const FEATURE_DELIVERY_PIPELINE: MacroWorkflowDefinition = {
  slug: "feature-delivery-pipeline",
  name: "Feature Delivery Pipeline",
  description:
    "End-to-end autonomous software development lifecycle from requirements framing to architectural verification.",
  initial_state: "IDLE",
  terminal_state: "COMPLETED",
  transitions: [
    {
      phase: "Exploration & Ideation",
      current_state: "IDLE",
      trigger_event: "USER_REQUEST_RECEIVED",
      target_skill: "explore",
      skill_mode: "standard",
      next_state: "REQUIREMENTS_FRAMED",
      required_context_pointers: ["file:.scratch/context.md"],
    },
    {
      phase: "Specification & Planning",
      current_state: "REQUIREMENTS_FRAMED",
      trigger_event: "SPEC_APPROVED",
      target_skill: "codebase-design",
      skill_mode: "standard",
      next_state: "PLAN_PREPARED",
      required_context_pointers: ["file:.scratch/spec.md", "file:.scratch/plan.md"],
    },
    {
      phase: "Test-Driven Implementation",
      current_state: "PLAN_PREPARED",
      trigger_event: "START_IMPLEMENTATION",
      target_skill: "tdd",
      skill_mode: "strict-isolated",
      next_state: "TESTS_GREEN",
      required_context_pointers: ["ticket:01", "file:tests/"],
    },
    {
      phase: "Review & Quality Gates",
      current_state: "TESTS_GREEN",
      trigger_event: "CODE_COMPLETE",
      target_skill: "review",
      skill_mode: "standard",
      next_state: "READY_TO_MERGE",
      required_context_pointers: ["git:HEAD", "file:.scratch/review-report.md"],
    },
    {
      phase: "Transition & Delivery",
      current_state: "READY_TO_MERGE",
      trigger_event: "REVIEW_APPROVED",
      target_skill: "transition",
      skill_mode: "standard",
      next_state: "COMPLETED",
      required_context_pointers: ["git:HEAD"],
    },
  ],
};

export const CRITICAL_BUGFIX_PIPELINE: MacroWorkflowDefinition = {
  slug: "critical-bugfix-pipeline",
  name: "Critical Bugfix Pipeline",
  description: "Fast-response causal diagnosis and targeted test-driven defect remediation.",
  initial_state: "BUG_REPORTED",
  terminal_state: "DELIVERED",
  transitions: [
    {
      phase: "Causal Diagnosis",
      current_state: "BUG_REPORTED",
      trigger_event: "REPRODUCER_PROVIDED",
      target_skill: "diagnose",
      skill_mode: "fast-inline",
      next_state: "ROOT_CAUSE_ISOLATED",
      required_context_pointers: ["file:.scratch/diagnosis.md", "file:tests/repro.test.ts"],
    },
    {
      phase: "Targeted Red-Green Fix",
      current_state: "ROOT_CAUSE_ISOLATED",
      trigger_event: "REPRO_FAILING",
      target_skill: "tdd",
      skill_mode: "fast-inline",
      next_state: "FIX_VERIFIED_GREEN",
      required_context_pointers: ["file:tests/repro.test.ts", "file:src/"],
    },
    {
      phase: "Architectural Invariant Verification",
      current_state: "FIX_VERIFIED_GREEN",
      trigger_event: "TESTS_PASS",
      target_skill: "talos",
      skill_mode: "standard",
      next_state: "DELIVERED",
      required_context_pointers: ["command:npm run test:arch", "git:HEAD"],
    },
  ],
};

export const STANDARD_MACRO_WORKFLOWS: readonly MacroWorkflowDefinition[] = [
  FEATURE_DELIVERY_PIPELINE,
  CRITICAL_BUGFIX_PIPELINE,
];

/**
 * Renders a Macro-Workflow as an executable Markdown document with Given-When-Then
 * transition specifications and State Transition Matrix under the Context Pointer Protocol.
 */
export function renderMacroWorkflow(workflow: MacroWorkflowDefinition): string {
  const validated = MacroWorkflowDefinitionSchema.parse(workflow);

  const frontmatter = [
    "---",
    `name: "${escapeYaml(validated.name)}"`,
    `slug: "${escapeYaml(validated.slug)}"`,
    'type: "macro-workflow"',
    'version: "1.0.0"',
    `initial_state: "${validated.initial_state}"`,
    `terminal_state: "${validated.terminal_state}"`,
    'protocol: "context-pointer-v1"',
    "---",
  ].join("\n");

  const tableHeader = [
    "| Phase | Current State | Trigger Event | Target Skill | Mode | Next State | Context Pointers |",
    "|---|---|---|---|---|---|---|",
  ];

  const tableRows = validated.transitions.map(
    (t) =>
      `| ${t.phase} | \`${t.current_state}\` | \`${t.trigger_event}\` | \`${t.target_skill}\` | \`${t.skill_mode ?? "standard"}\` | \`${t.next_state}\` | ${t.required_context_pointers.map((p) => `\`${p}\``).join(", ")} |`,
  );

  const gwtSections = validated.transitions.map(
    (t, idx) =>
      `### Transition ${idx + 1}: ${t.phase}\n` +
      `- **Given**: System is in state \`${t.current_state}\` with context pointers: ${t.required_context_pointers.map((p) => `\`${p}\``).join(", ")}\n` +
      `- **When**: Trigger event \`${t.trigger_event}\` occurs\n` +
      `- **Then**: Dispatch skill \`${t.target_skill}\`${t.skill_mode ? ` in mode \`${t.skill_mode}\`` : ""}, advancing to state \`${t.next_state}\``,
  );

  return [
    frontmatter,
    "",
    `# ${validated.name}`,
    "",
    validated.description,
    "",
    "## State Transition Matrix",
    "",
    ...tableHeader,
    ...tableRows,
    "",
    "## Given-When-Then Transition Specifications",
    "",
    ...gwtSections,
    "",
    "## Context Pointer Protocol",
    "",
    "Inter-skill communication is decoupled from model prompt tokens by passing immutable resource references rather than duplicating state in the prompt:",
    "- `file:<relative-posix-path>`: Pointer to an on-disk artifact (e.g. `file:.scratch/spec.md`).",
    "- `ticket:<ticket-id>`: Pointer to a task ticket descriptor (e.g. `ticket:01`).",
    "- `git:<ref-or-sha>`: Pointer to a git reference or commit SHA (e.g. `git:HEAD`).",
    "- `command:<cli-command>`: Pointer to a verification command (e.g. `command:npm run test:arch`).",
    "",
  ].join("\n");
}

/**
 * Emits the standard macro-workflows into the specified target directory.
 */
export async function emitDefaultMacroWorkflows(targetDir: string): Promise<string[]> {
  await mkdir(targetDir, { recursive: true });
  const emittedPaths: string[] = [];

  for (const workflow of STANDARD_MACRO_WORKFLOWS) {
    const filename = `${workflow.slug}.md`;
    const fullPath = join(targetDir, filename);
    const content = renderMacroWorkflow(workflow);
    await writeFile(fullPath, content, "utf8");
    emittedPaths.push(fullPath);
  }

  return emittedPaths;
}

function escapeYaml(text: string): string {
  return text.replace(/"/g, '\\"');
}
