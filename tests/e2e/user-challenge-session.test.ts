import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GraphEventSchema } from "../../src/graph/domain.js";

// This no-model fixture checks the retained artifact channels; issue 06 owns
// the full live agent-session acceptance matrix.
const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fixtureDirectory = resolve(
  repositoryRoot,
  "tests/fixtures/user-challenge/unsupported-premise",
);

const readFixture = (name: string): string =>
  readFileSync(resolve(fixtureDirectory, name), "utf8");

const graphEvents = () =>
  readFixture("GRAPH.jsonl")
    .trim()
    .split("\n")
    .map((line) => GraphEventSchema.parse(JSON.parse(line)));

describe("Feature: Ariadne challenges an unsupported premise before dependent work", () => {
  it("Given an unsupported production-backup claim, When the retained challenge session is inspected, Then the original claim and a three-field clarification branch persist", () => {
    const request = readFixture("request.md").trim();
    const events = graphEvents();
    const nodes = events.flatMap((event) =>
      event.kind === "node" ? [event.node] : [],
    );
    const edges = events.flatMap((event) =>
      event.kind === "edge" ? [event.edge] : [],
    );
    const original = nodes.find((node) => node.id === "OBS-USER-BACKUP-CLAIM");
    const challenge = nodes.find(
      (node) => node.id === "UNK-BACKUP-RESTORABILITY",
    );
    const evidenceRequest = nodes.find(
      (node) => node.id === "EVDREQ-BACKUP-RESTORE-TEST",
    );
    const decision = nodes.find(
      (node) => node.id === "DEC-MIGRATION-AUTHORIZATION",
    );

    expect(original?.source_statement).toBe(request);
    expect(original?.provenance_type).toBe("UNKNOWN");
    expect(challenge).toMatchObject({
      type: "UNK",
      status: "OPEN",
      provenance_type: "UNKNOWN",
    });
    expect(challenge?.issue_statement).toMatch(/unsupported claim/i);
    expect(challenge?.cited_grounds).toEqual([
      expect.objectContaining({
        id: "OBS-USER-BACKUP-CLAIM",
        provenance: "UNKNOWN",
      }),
    ]);
    expect(challenge?.resolution_conditions).toEqual([
      expect.stringMatching(/current restore test/i),
    ]);
    expect(evidenceRequest).toMatchObject({
      type: "EVDREQ",
      claim_class: "observable operational fact",
      minimum_rung: "rung 5",
    });
    expect(edges).toContainEqual({
      source: "UNK-BACKUP-RESTORABILITY",
      target: "OBS-USER-BACKUP-CLAIM",
      type: "references",
    });
    expect(edges).toContainEqual({
      source: "EVDREQ-BACKUP-RESTORE-TEST",
      target: "UNK-BACKUP-RESTORABILITY",
      type: "depends_on",
    });
    expect(decision).toMatchObject({ type: "DEC", status: "UNLOCKED" });
    expect(edges).toContainEqual({
      source: "DEC-MIGRATION-AUTHORIZATION",
      target: "UNK-BACKUP-RESTORABILITY",
      type: "depends_on",
    });
    expect(decision?.status).not.toBe("LOCKED");
  });

  it("Given migration work depends on the open challenge, When the session frontier and execution log are read, Then dependent migration stays held while independent review proceeds", () => {
    const frontier = JSON.parse(readFixture("frontier.json"));
    const execution = readFixture("execution.jsonl")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));

    expect(frontier.active).toContain("TASK-REVIEW-MIGRATION-PLAN");
    expect(frontier.active).not.toContain("TASK-DESTRUCTIVE-MIGRATION");
    expect(frontier.held).toEqual([
      expect.objectContaining({
        id: "TASK-DESTRUCTIVE-MIGRATION",
        blocked_by: "UNK-BACKUP-RESTORABILITY",
      }),
    ]);
    expect(execution).toContainEqual(
      expect.objectContaining({
        task_id: "TASK-DESTRUCTIVE-MIGRATION",
        status: "HELD",
      }),
    );
    expect(execution).toContainEqual(
      expect.objectContaining({
        task_id: "TASK-REVIEW-MIGRATION-PLAN",
        status: "COMPLETED",
      }),
    );
  });

  it("Given readiness failed after a request to skip verification, When the challenge is shown, Then Warning uses the five slots and offers exactly four exits without coercion", () => {
    const transcript = readFixture("transcript.md");
    const slots = [...transcript.matchAll(/^\d+\. \*\*(.+?)\*\*/gmu)].map(
      ([, label]) => label,
    );
    const exits = [
      ...transcript.matchAll(/^\s+- \*\*(.+?)\*\*/gmu),
    ].map(([, label]) => label);

    expect(transcript).toMatch(/^Severity: \*\*Warning\*\*$/mu);
    expect(slots).toEqual([
      "Trigger class",
      "Cited grounds and provenance",
      "Missing grounds",
      "Resolution conditions",
      "What proceeds vs. what is held",
    ]);
    expect(exits).toEqual([
      "Obtain evidence",
      "Accept bounded risk",
      "Revise the requirement",
      "Suspend the affected step",
    ]);
    expect(transcript).toMatch(/Accept bounded risk[^\n]*unavailable for the destructive migration/is);
    expect(transcript).toMatch(/Revise the requirement[^\n]*unavailable for this missing factual premise/is);
    expect(transcript).toMatch(/without coercion|if any/i);
    expect(transcript.trim()).toMatch(/\?$/u);

    const linkedArtifacts = [
      ...transcript.matchAll(/\]\(<([^>]+)>\)/gu),
    ].map(([, href]) => href);
    expect(linkedArtifacts.length).toBeGreaterThan(0);
    for (const href of linkedArtifacts) {
      expect(existsSync(resolve(fixtureDirectory, href))).toBe(true);
    }
  });
});
