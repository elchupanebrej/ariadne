// Downstream navigation regression: consumes a prepared Thread; this cannot count as empty-state synthesis acceptance.
import { describe, expect, it } from "vitest";
import {
  ROUTE_CONFORMANCE_VERSION,
  planTaskRoute,
  type RouteSkill,
} from "../../src/metis/navigation/route-planner.js";
import {
  MasterPhaseGateSchema,
  MasterThreadManifestSchema,
  type MasterPhaseDefinition,
  type MasterThreadManifest,
} from "../../src/metis/reconstruction/moirai-schema.js";

function phase(
  id: string,
  options: Partial<MasterPhaseDefinition> = {},
): MasterPhaseDefinition {
  return {
    id,
    name: id,
    description: "",
    active_micro_skill_id: `skill-${id}`,
    evidentiary_rung: 5,
    input_pointers: [],
    output_pointers: [],
    transitions: [],
    invariants: [],
    ...options,
  };
}

function manifest(
  phases: MasterPhaseDefinition[],
  entryPhaseId: string,
  bypasses: MasterThreadManifest["bypasses"] = [],
): MasterThreadManifest {
  return MasterThreadManifestSchema.parse({
    version: "2.0.0",
    schema_revision: "2.0.0",
    last_reweaved_at: "2026-10-19T12:00:00.000Z",
    entry_phase_id: entryPhaseId,
    phases,
    bypasses,
    provenance_digests: Object.fromEntries(
      phases.map((item) => [
        item.id,
        {
          active_skill_id: item.active_micro_skill_id,
          canonical_ast_hash: `hash-${item.id}`,
          source_commit_sha: "head",
        },
      ]),
    ),
  });
}

function skill(
  id: string,
  options: Partial<RouteSkill> = {},
): RouteSkill {
  return {
    id,
    gate_approved: true,
    task_capabilities: [],
    gate_kinds: [],
    dependencies: [],
    context_in: [],
    context_out: [],
    standalone: true,
    ...options,
  };
}

describe("manifest-driven route planner conformance v1", () => {
  it("exposes the fixed conformance set version", () => {
    expect(ROUTE_CONFORMANCE_VERSION).toBe("1.0.0");
    expect(MasterPhaseGateSchema.parse({ kind: "review" }).applicability).toBe("unknown");
    expect(() =>
      MasterThreadManifestSchema.parse({
        ...manifest([phase("entry")], "entry"),
        entry_phase_id: "missing-entry",
      }),
    ).toThrow(/Entry phase/);
  });

  it("starts at the declared entry and preserves unknown and applicable gates regardless of phase array order", () => {
    const phases = [
      phase("validation", { gate: { kind: "validation", applicability: "applicable" } }),
      phase("review", { gate: { kind: "review", applicability: "unknown" } }),
      phase("implementation", {
        active_micro_skill_id: "skill-implementation",
        transitions: [
          { target_phase: "review", condition: "ON_SUCCESS", required_output_pointers: [] },
        ],
      }),
      phase("entry", {
        transitions: [
          { target_phase: "implementation", condition: "ON_SUCCESS", required_output_pointers: [] },
        ],
      }),
    ];
    phases[1]!.transitions = [
      { target_phase: "validation", condition: "ON_SUCCESS", required_output_pointers: [] },
    ];

    const result = planTaskRoute(
      manifest(phases, "entry"),
      [
        skill("skill-entry"),
        skill("skill-implementation", { task_capabilities: ["ship-change"] }),
        skill("skill-review"),
        skill("skill-validation"),
      ],
      { requirements: ["ship-change"], context: { TASK_PROMPT: "Ship a change" } },
    );

    expect(result.status).toBe("routed");
    if (result.status !== "routed") return;
    expect(result.route.phase_ids).toEqual(["entry", "implementation", "review", "validation"]);
    expect(result.route.required_gates).toEqual(["review", "validation"]);
    expect(result.route.steps.map((step) => step.skill_id)).toEqual([
      "skill-entry",
      "skill-implementation",
      "skill-review",
      "skill-validation",
    ]);
  });

  it("allows a manifest to mark a gate not applicable without inferring transitions", () => {
    const phases = [
      phase("entry", {
        transitions: [
          { target_phase: "review", condition: "ON_SUCCESS", required_output_pointers: [] },
          { target_phase: "work", condition: "ON_SUCCESS", required_output_pointers: [] },
        ],
      }),
      phase("review", {
        gate: { kind: "review", applicability: "not_applicable" },
        transitions: [
          { target_phase: "work", condition: "ON_SUCCESS", required_output_pointers: [] },
        ],
      }),
      phase("work", { active_micro_skill_id: "work", transitions: [] }),
    ];
    const result = planTaskRoute(
      manifest(phases, "entry"),
      [
        skill("skill-entry"),
        skill("skill-review"),
        skill("work", { task_capabilities: ["change"], standalone: false }),
      ],
      { requirements: ["change"], context: { TASK_PROMPT: "Change" } },
    );

    expect(result.status).toBe("shortlist");
    if (result.status !== "shortlist") return;
    expect(result.routes.map((route) => route.phase_ids)).toContainEqual(["entry", "work"]);
    expect(result.routes.every((route) => route.required_gates.length === 0)).toBe(true);
  });

  it("resolves context from a declared fallback and from an earlier step on the same branch", () => {
    const phases = [
      phase("entry", {
        input_pointers: ["DOMAIN_CONTEXT"],
        output_pointers: ["PLAN_POINTER"],
        context_fallbacks: { DOMAIN_CONTEXT: "PROMPT_USER" },
        transitions: [
          {
            target_phase: "consumer",
            condition: "ON_SUCCESS",
            required_output_pointers: ["PLAN_POINTER"],
          },
        ],
      }),
      phase("consumer", {
        active_micro_skill_id: "consumer",
        input_pointers: ["PLAN_POINTER", "DOMAIN_CONTEXT"],
      }),
    ];
    const result = planTaskRoute(
      manifest(phases, "entry"),
      [skill("skill-entry"), skill("consumer", { task_capabilities: ["change"], standalone: false })],
      { requirements: ["change"], context: { TASK_PROMPT: "Change" } },
    );

    expect(result.status).toBe("routed");
    if (result.status !== "routed") return;
    expect(result.route.steps[0]?.context_resolutions).toContainEqual({
      pointer: "DOMAIN_CONTEXT",
      source: "fallback",
      fallback: "PROMPT_USER",
    });
    expect(result.route.steps[1]?.context_resolutions).toContainEqual({
      pointer: "PLAN_POINTER",
      source: "earlier_step",
    });
    expect(result.route.steps[1]?.context_resolutions).toContainEqual({
      pointer: "DOMAIN_CONTEXT",
      source: "earlier_step",
    });
  });

  it("uses only declared bypasses and returns valid alternatives as a shortlist", () => {
    const phases = [
      phase("entry", {
        transitions: [
          { target_phase: "work", condition: "ON_SUCCESS", required_output_pointers: [] },
        ],
      }),
      phase("work", {
        active_micro_skill_id: "skill-work",
        transitions: [
          { target_phase: "review", condition: "ON_SUCCESS", required_output_pointers: [] },
        ],
      }),
      phase("review", {
        gate: { kind: "review", applicability: "unknown" },
        transitions: [
          { target_phase: "validation", condition: "ON_SUCCESS", required_output_pointers: [] },
        ],
      }),
      phase("validation", { gate: { kind: "validation", applicability: "applicable" } }),
    ];
    const result = planTaskRoute(
      manifest(phases, "entry", [
        {
          from_phase: "entry",
          target_phase: "review",
          condition: "ON_SUCCESS",
          required_output_pointers: [],
          bypassed_phase_ids: ["work"],
        },
      ]),
      [
        skill("skill-entry"),
        skill("skill-work", { task_capabilities: ["change"] }),
        skill("skill-review"),
        skill("skill-validation"),
      ],
      { requirements: ["change"], context: { TASK_PROMPT: "Change" } },
    );

    expect(result.status).toBe("shortlist");
    if (result.status !== "shortlist") return;
    expect(result.routes.map((route) => route.phase_ids)).toContainEqual([
      "entry",
      "review",
      "validation",
    ]);
    expect(result.routes.map((route) => route.phase_ids)).toContainEqual([
      "entry",
      "work",
      "review",
      "validation",
    ]);
  });

  it("places setup and policy dependencies before the consumer, subskills at their declared invocation, and verification after", () => {
    const phases = [
      phase("implementation", {
        active_micro_skill_id: "consumer",
        output_pointers: ["DIFF_RANGE"],
        transitions: [
          { target_phase: "review", condition: "ON_SUCCESS", required_output_pointers: ["DIFF_RANGE"] },
        ],
      }),
      phase("review", { gate: { kind: "review", applicability: "unknown" } }),
      phase("entry", {
        transitions: [
          { target_phase: "implementation", condition: "ON_SUCCESS", required_output_pointers: [] },
        ],
      }),
    ];
    const result = planTaskRoute(
      manifest(phases, "entry"),
      [
        skill("skill-entry"),
        skill("consumer", {
          task_capabilities: ["change"],
          dependencies: [
            { id: "setup", kind: "setup", required: true },
            { id: "policy", kind: "policy", required: true },
            { id: "invoked", kind: "subskill", required: true, invocation_phase_id: "implementation" },
            { id: "verify", kind: "verification", required: true },
          ],
        }),
        skill("setup", { standalone: false }),
        skill("policy", { standalone: false }),
        skill("invoked", { standalone: false }),
        skill("verify", { standalone: false }),
        skill("skill-review"),
      ],
      { requirements: ["change"], context: { TASK_PROMPT: "Change" } },
    );

    expect(result.status).toBe("routed");
    if (result.status !== "routed") return;
    const ids = result.route.steps.map((step) => step.skill_id);
    expect(ids.indexOf("setup")).toBeLessThan(ids.indexOf("consumer"));
    expect(ids.indexOf("policy")).toBeLessThan(ids.indexOf("consumer"));
    expect(ids.indexOf("invoked")).toBe(ids.indexOf("consumer") - 1);
    expect(ids.indexOf("verify")).toBeGreaterThan(ids.indexOf("consumer"));
    expect(result.route.steps.find((step) => step.skill_id === "policy")?.applies_through_skill_id)
      .toBe("consumer");
  });

  it("fails closed when a selected branch cannot supply context produced on another branch", () => {
    const phases = [
      phase("entry", {
        transitions: [
          { target_phase: "producer", condition: "ON_SUCCESS", required_output_pointers: [] },
          { target_phase: "consumer", condition: "ON_FALSIFICATION", required_output_pointers: [] },
        ],
      }),
      phase("producer", {
        output_pointers: ["PLAN_POINTER"],
        transitions: [
          { target_phase: "consumer", condition: "ON_SUCCESS", required_output_pointers: ["PLAN_POINTER"] },
        ],
      }),
      phase("consumer", {
        active_micro_skill_id: "consumer-skill",
        input_pointers: ["PLAN_POINTER"],
      }),
    ];
    const result = planTaskRoute(
      manifest(phases, "entry"),
      [
        skill("skill-entry"),
        skill("skill-producer"),
        skill("consumer-skill", { task_capabilities: ["work"] }),
      ],
      {
        requirements: ["work"],
        context: { TASK_PROMPT: "Do work" },
        transition_outcomes: [{ phase_id: "entry", condition: "ON_FALSIFICATION" }],
      },
    );

    expect(result.status).toBe("no-route");
    if (result.status !== "no-route") return;
    expect(result.violations.join(" ")).toContain("PLAN_POINTER");
    expect(result.uncovered_requirements).toEqual([]);
    expect(result.closest_skill_ids).toContain("consumer-skill");
    expect(result).not.toHaveProperty("route");
  });

  it("follows a declared recovery edge only when the task selects that outcome", () => {
    const phases = [
      phase("entry", {
        transitions: [
          { target_phase: "implementation", condition: "ON_SUCCESS", required_output_pointers: [] },
        ],
      }),
      phase("implementation", {
        active_micro_skill_id: "implement",
        output_pointers: ["DIFF_RANGE"],
        transitions: [
          { target_phase: "review", condition: "ON_SUCCESS", required_output_pointers: ["DIFF_RANGE"] },
        ],
      }),
      phase("review", {
        active_micro_skill_id: "review-skill",
        gate: { kind: "review", applicability: "unknown" },
        output_pointers: ["DIFF_RANGE"],
        transitions: [
          { target_phase: "validation", condition: "ON_SUCCESS", required_output_pointers: [] },
          { target_phase: "implementation", condition: "ON_FALSIFICATION", required_output_pointers: ["DIFF_RANGE"] },
        ],
      }),
      phase("validation", {
        active_micro_skill_id: "validate-skill",
        gate: { kind: "validation", applicability: "applicable" },
      }),
    ];
    const result = planTaskRoute(
      manifest(phases, "entry"),
      [
        skill("skill-entry"),
        skill("implement", { task_capabilities: ["change"] }),
        skill("review-skill"),
        skill("validate-skill"),
      ],
      {
        requirements: ["change"],
        context: { TASK_PROMPT: "Change" },
        transition_outcomes: [{ phase_id: "review", condition: "ON_FALSIFICATION" }],
      },
    );

    expect(result.status).toBe("routed");
    if (result.status !== "routed") return;
    expect(result.route.phase_ids).toEqual([
      "entry",
      "implementation",
      "review",
      "implementation",
      "review",
      "validation",
    ]);
    expect(result.route.transition_path[2]?.condition).toBe("ON_FALSIFICATION");
  });

  it("rejects an applicable gate hidden by a bypass and never synthesizes an edge", () => {
    const phases = [
      phase("entry"),
      phase("review", { gate: { kind: "review", applicability: "applicable" } }),
      phase("validation", { gate: { kind: "validation", applicability: "applicable" } }),
    ];
    const result = planTaskRoute(
      manifest(phases, "entry", [
        {
          from_phase: "entry",
          target_phase: "validation",
          condition: "ON_SUCCESS",
          required_output_pointers: [],
          bypassed_phase_ids: ["review"],
        },
      ]),
      [skill("skill-entry"), skill("skill-review"), skill("skill-validation")],
      { requirements: ["change"], context: { TASK_PROMPT: "Change" } },
    );

    expect(result.status).toBe("no-route");
    if (result.status !== "no-route") return;
    expect(result.reason).toBe("UNSATISFIED_GATE");
    expect(result.violations.join(" ")).toContain("review");
  });

  it("includes transitive required dependencies, skips unnecessary optional dependencies, and rejects cycles", () => {
    const phases = [
      phase("entry", {
        active_micro_skill_id: "consumer",
      }),
    ];
    const result = planTaskRoute(
      manifest(phases, "entry"),
      [
        skill("consumer", {
          task_capabilities: ["change"],
          dependencies: [
            { id: "setup", kind: "setup", required: true },
            { id: "unused", kind: "setup", required: false },
          ],
        }),
        skill("setup", {
          standalone: false,
          dependencies: [{ id: "foundation", kind: "setup", required: true }],
        }),
        skill("foundation", { standalone: false }),
        skill("unused", { standalone: false, task_capabilities: ["change"] }),
      ],
      { requirements: ["change"], context: { TASK_PROMPT: "Change" } },
    );

    expect(result.status).toBe("routed");
    if (result.status !== "routed") return;
    const ids = result.route.steps.map((step) => step.skill_id);
    expect(ids.indexOf("foundation")).toBeLessThan(ids.indexOf("setup"));
    expect(ids.indexOf("setup")).toBeLessThan(ids.indexOf("consumer"));
    expect(ids).not.toContain("unused");

    const cyclic = planTaskRoute(
      manifest(phases, "entry"),
      [
        skill("consumer", {
          task_capabilities: ["change"],
          dependencies: [{ id: "cycle-a", kind: "setup", required: true }],
        }),
        skill("cycle-a", {
          standalone: false,
          dependencies: [{ id: "consumer", kind: "setup", required: true }],
        }),
      ],
      { requirements: ["change"], context: { TASK_PROMPT: "Change" } },
    );
    expect(cyclic.status).toBe("no-route");
    if (cyclic.status !== "no-route") return;
    expect(cyclic.reason).toBe("INVALID_DEPENDENCY");
    expect(cyclic.violations.join(" ").toLowerCase()).toContain("cycle");
  });

  it("selects standalone skills whose dependency closure completes task coverage", () => {
    const result = planTaskRoute(
      manifest([phase("entry", { active_micro_skill_id: "skill-entry" })], "entry"),
      [
        skill("skill-entry", { task_capabilities: ["baseline"] }),
        skill("change-skill", {
          task_capabilities: ["change"],
          dependencies: [
            { id: "verification", kind: "verification", required: true },
            { id: "quality", kind: "setup", required: false },
            { id: "unused", kind: "setup", required: false },
          ],
        }),
        skill("verification", { standalone: false, task_capabilities: ["verified"] }),
        skill("quality", { standalone: false, task_capabilities: ["quality-check"] }),
        skill("unused", { standalone: false, task_capabilities: ["unrequested"] }),
      ],
      {
        requirements: ["baseline", "change", "verified", "quality-check"],
        context: { TASK_PROMPT: "Change" },
      },
    );

    expect(result.status).toBe("routed");
    if (result.status !== "routed") return;
    const ids = result.route.steps.map((step) => step.skill_id);
    expect(ids).toContain("change-skill");
    expect(ids.indexOf("quality")).toBeLessThan(ids.indexOf("change-skill"));
    expect(ids.indexOf("verification")).toBeGreaterThan(ids.indexOf("change-skill"));
    expect(ids).not.toContain("unused");
    expect(result.route.covered_requirements).toEqual([
      "baseline",
      "change",
      "verified",
      "quality-check",
    ]);
  });

  it("reports missing and unplaceable dependencies, incomplete coverage, and their closest skills", () => {
    const phases = [phase("entry", { active_micro_skill_id: "consumer" })];
    const missingDependency = planTaskRoute(
      manifest(phases, "entry"),
      [
        skill("consumer", {
          task_capabilities: ["change"],
          dependencies: [{ id: "absent", kind: "setup", required: true }],
        }),
      ],
      { requirements: ["change"], context: { TASK_PROMPT: "Change" } },
    );
    expect(missingDependency.status).toBe("no-route");
    if (missingDependency.status === "no-route") {
      expect(missingDependency.reason).toBe("INVALID_DEPENDENCY");
      expect(missingDependency.violations.join(" ")).toContain("absent");
    }

    const unplaceable = planTaskRoute(
      manifest(phases, "entry"),
      [
        skill("consumer", {
          task_capabilities: ["change"],
          dependencies: [{ id: "sub", kind: "subskill", required: true }],
        }),
        skill("sub", { standalone: false }),
      ],
      { requirements: ["change"], context: { TASK_PROMPT: "Change" } },
    );
    expect(unplaceable.status).toBe("no-route");
    if (unplaceable.status === "no-route") {
      expect(unplaceable.violations.join(" ")).toContain("invocation phase");
    }

    const uncovered = planTaskRoute(
      manifest(phases, "entry"),
      [skill("consumer", { task_capabilities: ["change"] })],
      { requirements: ["change", "missing-capability"], context: { TASK_PROMPT: "Change" } },
    );
    expect(uncovered.status).toBe("no-route");
    if (uncovered.status === "no-route") {
      expect(uncovered.reason).toBe("INCOMPLETE_COVERAGE");
      expect(uncovered.uncovered_requirements).toContain("missing-capability");
      expect(uncovered.closest_skill_ids).toContain("consumer");
    }
  });
});
