import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const readRepoFile = (path: string): string =>
  readFileSync(resolve(repoRoot, path), "utf8");

const challenge = () =>
  readRepoFile(".agents/skills/ariadne/rules/user-challenge.md");
const flattenedChallenge = () => challenge().replace(/\s+/gu, " ");

const section = (document: string, title: string): string => {
  const heading = `## ${title}\n`;
  const start = document.indexOf(heading);
  if (start < 0) return "";

  const contentStart = start + heading.length;
  const nextHeading = document.indexOf("\n## ", contentStart);
  return document.slice(
    contentStart,
    nextHeading < 0 ? document.length : nextHeading,
  );
};

const subsection = (document: string, title: string): string => {
  const heading = `### ${title}\n`;
  const start = document.indexOf(heading);
  if (start < 0) return "";

  const contentStart = start + heading.length;
  const nextHeading = document.indexOf("\n### ", contentStart);
  return document.slice(
    contentStart,
    nextHeading < 0 ? document.length : nextHeading,
  );
};

describe("Feature: Ariadne challenges unsupported decision-significant requests", () => {
  it("Given a request changes a decision, When Ariadne routes the work, Then the shared challenge contract is available in both skill entrypoints", () => {
    const skill = readRepoFile(".agents/skills/ariadne/SKILL.md");
    const prime = readRepoFile(".agents/skills/ariadne-prime/SKILL.md");
    const composition = readRepoFile(
      ".agents/skills/ariadne/rules/composition.md",
    );

    expect(skill).toContain("rules/user-challenge.md");
    expect(prime).toContain("rules/user-challenge.md");
    expect(composition).toContain("rules/user-challenge.md");
  });

  it("Given a decision-significant user input, When its grounds are checked, Then all three trigger classes apply while preferences and routine work stay lightweight", () => {
    const rule = challenge();

    expect(rule).toMatch(/factual assertions about observable reality/i);
    expect(rule).toMatch(/hard-constraint conflicts/i);
    expect(rule).toMatch(/mechanism proposals with factual claims/i);
    expect(rule).toMatch(/requirement, candidate choice, dependency, risk, or readiness/i);
    expect(rule).toMatch(/pure preferences?.{0,100}(?:do not|no) require factual proof/is);
    expect(rule).toMatch(/feasibility.{0,100}consequences.{0,100}(?:constraints|graph)/is);
    expect(rule).toMatch(/routine mechanical edits?.{0,120}pure explanations?.{0,120}lightweight/is);
  });

  it("Given a primed subagent receives an inherited premise, When it reaches a dependent step, Then the challenge moves upward and the parent re-grounds it", () => {
    const delegation = section(challenge(), "Delegation and inherited context").replace(/\s+/gu, " ");
    const continuation = readRepoFile(
      ".agents/skills/ariadne/rules/composition-continuation.md",
    ).replace(/\s+/gu, " ");

    expect(delegation).toMatch(
      /primed subagent checks every decision-significant premise before dependent use/i,
    );
    expect(delegation).toMatch(/send the shared five-slot challenge to the parent/i);
    expect(delegation).toMatch(/subagent holds only steps that depend on that branch/i);
    expect(continuation).toMatch(
      /parent re-grounds the returned challenge before applying any session-level hold/i,
    );
    expect(delegation).toMatch(/User-only insistence applies across this boundary/i);
    expect(delegation).toMatch(
      /at startup or resumption.{0,180}current canonical records before dependent use/is,
    );
    expect(delegation).toMatch(
      /`dh1-stale-handoff` case is mandatory.{0,180}independent Task B/is,
    );
    expect(delegation).toMatch(
      /prompt or handoff identifies the origin of a claim; it is never evidence/i,
    );
  });

  it("Given readiness has failed, When Ariadne presents a challenge, Then the user sees the same five fixed slots", () => {
    const template = section(challenge(), "User-facing five-slot template");
    const slots = [...template.matchAll(/^\d+\. \*\*(.+?)\*\*/gmu)].map(
      ([, label]) => label,
    );

    expect(slots).toEqual([
      "Trigger class",
      "Cited grounds and provenance",
      "Missing grounds",
      "Resolution conditions",
      "What proceeds vs. what is held",
    ]);
    expect(template).toMatch(/explicit question to the user/i);
  });

  it("Given a missing ground or falsified premise, When Ariadne grades severity, Then Question is the default, Warning escalates, and Block means only a hard conflict", () => {
    const rule = flattenedChallenge();

    expect(rule).toMatch(/`Question`[^\n]*default/i);
    expect(rule).toMatch(/`Question`[\s\S]{0,260}holds? only dependent/i);
    expect(rule).toMatch(/`Warning`[\s\S]{0,220}(?:insistence|falsified premise)/i);
    expect(rule).toMatch(/`Block`[^\n]*hard-constraint conflict only/i);
    expect(rule).toMatch(/Use exclusively when a requested\s+action or candidate conflicts with an active hard requirement/i);
    expect(rule).toMatch(/independent .{0,30}work continues/i);
  });

  it("Given failed readiness, When the user chooses how to resolve it, Then exactly four non-coercive exits are offered and no generic override exists", () => {
    const exits = section(challenge(), "Exactly four exits from failed readiness");
    const template = section(challenge(), "User-facing five-slot template").replace(/\s+/gu, " ");
    const options = [...exits.matchAll(/^\d+\. \*\*(.+?)\*\*/gmu)].map(
      ([, label]) => label,
    );

    expect(options).toEqual([
      "Obtain evidence",
      "Accept bounded risk",
      "Revise the requirement",
      "Suspend the affected step",
    ]);
    expect(template).toMatch(/offers the eligible exits, marking any ineligible exit clearly/i);
    expect(template).toMatch(/offer the four eligible exits from failed readiness without pressing for one/i);
    expect(template).toMatch(/without coercion/i);
    expect(exits).toMatch(/generic user override/i);
    expect(exits).toMatch(/prohibited/i);
  });

  it("Given a user accepts uncertainty, When Ariadne considers risk acceptance, Then it is reversible, scoped, recorded, and cannot alter hard requirements or provenance", () => {
    const rule = flattenedChallenge();

    expect(rule).toMatch(/bounded reversible action under\s+`Question` or `Warning`/i);
    for (const field of [
      "scope",
      "reversibility statement",
      "conditions",
      "reconsideration triggers",
    ]) {
      expect(rule).toContain(field);
    }
    expect(rule).toMatch(/cannot[^\n]*waive or downgrade a `Block`/i);
    expect(rule).toMatch(/cannot .*relax hard requirements/i);
    expect(rule).toMatch(/cannot .*raise (?:the )?provenance/i);
  });

  it("Given a challenge fires, When Ariadne persists or reopens its challenge node, Then provenance fields, dependency holds, closure reasons, and insistence rules are explicit", () => {
    const persistence = section(
      challenge(),
      "Persistent User Challenge records and dynamic holds",
    );
    const lifecycle = section(
      challenge(),
      "Challenge node lifecycle and insistence stacking",
    );

    expect(persistence).toMatch(/`UNK-\*`[\s\S]{0,180}`EVDREQ-\*`[\s\S]{0,160}`CTR-\*`/i);
    for (const field of [
      "issue_statement",
      "cited_grounds",
      "resolution_conditions",
      "author",
      "premise_origin",
      "challenge_severity",
    ]) {
      expect(persistence).toContain(field);
    }
    expect(persistence).toMatch(/`user`, `parent`, or `subagent`/i);
    expect(persistence).toMatch(/incoming `depends_on` edges outward, recursively/i);
    expect(persistence).toMatch(/Do not copy a static list\s+of held\s+task\s+IDs/i);

    expect(lifecycle).toMatch(/`semantic_version: "1\.0\.0"`/i);
    expect(lifecycle).toMatch(/`obtain_evidence`[\s\S]{0,80}`bounded_risk_acceptance`[\s\S]{0,80}`requirement_revision`/i);
    expect(lifecycle).toMatch(/empirical evidence falsifies its basis/i);
    expect(lifecycle).toMatch(/requirement owner explicitly revises/i);
    expect(lifecycle).toMatch(/recorded resolution condition fails/i);
    expect(lifecycle).toMatch(/increment the challenge node's semantic major version/i);
    expect(lifecycle).toMatch(/new `OBS-\*` with `UNKNOWN` provenance/i);
    expect(lifecycle).toMatch(/incrementing\s+`depth` on both that observation and the challenge node(?:'s)?/i);
    expect(lifecycle).toMatch(/cap the grade at `Warning`/i);
    expect(lifecycle).toMatch(/At exactly\s+depth 2, suspend only the dependent/i);
    expect(lifecycle).toMatch(/Classify compound inputs before counting insistence/i);
    expect(lifecycle).toMatch(/`bounded_risk_acceptance`[\s\S]{0,180}`requirement_revision`/i);
  });

  it("Given a user answer is challenged, When the graph is updated, Then the original answer remains and no decision locks while the challenge is open", () => {
    const rule = flattenedChallenge();
    const template = section(challenge(), "User-facing five-slot template").replace(/\s+/gu, " ");

    expect(rule).toMatch(/preserve[^\n]*original answer/i);
    expect(rule).toMatch(/do not overwrite, rewrite, or delete the answer/i);
    expect(template).toMatch(/offer the four eligible exits from failed readiness without pressing for one/i);
    expect(template).toMatch(/without coercion/i);
    expect(rule).toMatch(/no `DEC-\*`[^\n]*locked[^\n]*challenge remains open/i);
  });

  it("Given evidence or a thin workflow reaches a challenge boundary, When its scope is evaluated, Then source checks and workflow-specific limits remain explicit", () => {
    const boundaries = section(challenge(), "Evidence and workflow-specific boundaries");
    const flattenedBoundaries = boundaries.replace(/\s+/gu, " ");
    const teaching = subsection(boundaries, "Teaching").replace(/\s+/gu, " ");
    const authoring = subsection(boundaries, "Authoring").replace(/\s+/gu, " ");
    const setup = subsection(boundaries, "Setup and migration").replace(/\s+/gu, " ");

    for (const field of [
      "source",
      "revision",
      "configuration",
      "method",
      "result",
      "rung",
      "scope",
    ]) {
      expect(boundaries).toContain(field);
    }
    expect(flattenedBoundaries).toMatch(/result supports only that demonstrated scope/i);
    expect(flattenedBoundaries).toMatch(
      /current, reproducible existing artifact.{0,300}A fresh run is needed when/is,
    );
    expect(teaching).toMatch(/spaced-retrieval evidence/i);
    expect(authoring).toMatch(/authoritative ground/i);
    expect(setup).toMatch(/failed declared check is a hard gate[\s\S]{0,220}hold only the dependent automated scripts/i);
    expect(setup).toMatch(/interactive step prompt[\s\S]{0,120}same four exits/i);
    expect(setup).toMatch(/human-operated steps under the operator's control/i);
  });
});
