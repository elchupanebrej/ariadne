import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { GraphEventSchema, type GraphEvent } from "../../src/graph/domain.js";

export type UserChallengeScenario =
  | "unsupported-premise"
  | "user-challenge-persistence";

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
): GraphEvent[] =>
  readUserChallengeFixture(scenario, "GRAPH.jsonl")
    .trim()
    .split("\n")
    .map((line) => GraphEventSchema.parse(JSON.parse(line)));

export const readUserChallengeJsonLines = <T>(
  scenario: UserChallengeScenario,
  name: string,
): T[] =>
  readUserChallengeFixture(scenario, name)
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as T);
