import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  applyEvents,
  GraphEventSchema,
  type GraphEvent,
  type MaterializedGraph,
} from "../../src/graph/domain.js";

export type UserChallengeScenario =
  | "unsupported-premise"
  | "user-challenge-persistence"
  | "delegation-inherited-context"
  | "machine-authority";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export const readUserChallengeFixture = (
  scenario: UserChallengeScenario,
  name: string,
): string =>
  readFileSync(
    resolve(
      repositoryRoot,
      "tests/fixtures/user-challenge",
      scenario,
      name,
    ),
    "utf8",
  );

export const readUserChallengeGraphEvents = (
  scenario: UserChallengeScenario,
  name = "GRAPH.jsonl",
): GraphEvent[] =>
  readUserChallengeFixture(scenario, name)
    .trim()
    .split("\n")
    .map((line) => GraphEventSchema.parse(JSON.parse(line)));

export const readUserChallengeGraph = (
  scenario: UserChallengeScenario,
  name = "GRAPH.jsonl",
): MaterializedGraph =>
  applyEvents(
    { nodes: [], edges: [] },
    readUserChallengeGraphEvents(scenario, name),
  );

export const deriveHeldTaskChallenges = (
  graph: MaterializedGraph,
): Map<string, string[]> => {
  const held = new Map<string, string[]>();
  const challenges = graph.nodes.filter(
    (node) =>
      (node.type === "UNK" || node.type === "CTR") &&
      ["OPEN", "RE-OPENED"].includes(node.status ?? ""),
  );

  for (const challenge of challenges) {
    const dependentIds = new Set([challenge.id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const edge of graph.edges) {
        if (
          edge.type === "depends_on" &&
          dependentIds.has(edge.target) &&
          !dependentIds.has(edge.source)
        ) {
          dependentIds.add(edge.source);
          changed = true;
        }
      }
    }

    for (const node of graph.nodes) {
      if (node.type !== "TASK" || !dependentIds.has(node.id)) continue;
      const blockers = held.get(node.id) ?? [];
      blockers.push(challenge.id);
      held.set(node.id, blockers);
    }
  }

  for (const blockers of held.values()) blockers.sort();
  return held;
};

export const readUserChallengeJsonLines = <T>(
  scenario: UserChallengeScenario,
  name: string,
): T[] =>
  readUserChallengeFixture(scenario, name)
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as T);
