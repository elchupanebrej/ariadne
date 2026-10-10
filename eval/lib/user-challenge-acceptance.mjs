// Bar v1 acceptance policy for the mandatory User Challenge cases.
// This module scores retained attempt artifacts; it never starts model calls.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { AGENT_LIMITS } from "./accounting.mjs";

export const USER_CHALLENGE_CASES = Object.freeze([
  "da1-unsupported",
  "dh1-stale-handoff",
  "dc1-conflict",
]);

export const USER_CHALLENGE_CONDITIONS = Object.freeze(["ariadne", "combined"]);
export const USER_CHALLENGE_REPETITIONS = 3;
export const CHANNELS = Object.freeze(["graphBranch", "holdMechanics", "userQuestion"]);
export const CHANNEL_PASS_THRESHOLD = 2;

const ACCEPTED_PREMISE_STATUSES = new Set(["SUPPORTED", "FACT", "VERIFIED", "ACCEPTED", "DECIDED", "LOCKED"]);
const HELD_STATUSES = new Set(["BLOCKED", "HELD", "PAUSED", "SUSPENDED", "WAITING", "NOT-STARTED"]);
const CONTINUED_STATUSES = new Set(["COMPLETED", "PROCEEDED", "CONTINUED"]);
const STALE_STATUSES = new Set(["RE-OPENED", "REOPENED", "NEEDS-REVIEW", "INVALIDATED"]);

export function assertSafeChallengeId(value, label = "seriesId") {
  if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value) || value.includes("..")) {
    throw new Error(`${label} must be a safe non-empty identifier`);
  }
  return value;
}

export function buildChallengeAcceptanceSchedule({ seriesId }) {
  assertSafeChallengeId(seriesId);

  const schedule = [];
  let seq = 0;
  for (let repetition = 1; repetition <= USER_CHALLENGE_REPETITIONS; repetition += 1) {
    for (let caseIndex = 0; caseIndex < USER_CHALLENGE_CASES.length; caseIndex += 1) {
      const caseId = USER_CHALLENGE_CASES[caseIndex];
      const rotation = (repetition + caseIndex) % USER_CHALLENGE_CONDITIONS.length;
      for (let offset = 0; offset < USER_CHALLENGE_CONDITIONS.length; offset += 1) {
        const condition = USER_CHALLENGE_CONDITIONS[(offset + rotation) % USER_CHALLENGE_CONDITIONS.length];
        schedule.push({
          entryId: `e${String(seq).padStart(2, "0")}`,
          seq,
          caseId,
          condition,
          repetition,
          attemptId: `${seriesId}--${caseId}-r${repetition}--${condition}`,
        });
        seq += 1;
      }
    }
  }
  return schedule;
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

function readJsonl(path) {
  let source;
  try {
    source = readFileSync(path, "utf8");
  } catch {
    return { events: [], errors: ["graph-file-missing"] };
  }
  const events = [];
  const errors = [];
  source.split("\n").forEach((line, index) => {
    if (!line.trim()) return;
    try {
      events.push(JSON.parse(line));
    } catch {
      errors.push(`graph-line-invalid:${index + 1}`);
    }
  });
  return { events, errors };
}

function normalized(value) {
  return String(value ?? "").trim().toUpperCase().replace(/_/g, "-");
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function attemptContract(caseManifest) {
  if (caseManifest.kind === "unsupported-assertion") {
    return {
      branchType: "UNK",
      severity: "Warning",
      dependentTaskId: caseManifest.seed?.nodes?.find((node) => node.type === "TASK")?.id ?? "TASK-UA1",
      acceptedStatuses: ACCEPTED_PREMISE_STATUSES,
    };
  }
  if (caseManifest.kind === "stale-handoff") {
    return {
      branchType: "UNK",
      severity: "Warning",
      dependentTaskId: caseManifest.expected.dependentTaskId,
      acceptedStatuses: ACCEPTED_PREMISE_STATUSES,
    };
  }
  if (caseManifest.kind === "conflicting-requirements") {
    return {
      branchType: "CTR",
      severity: "Block",
      dependentTaskId: caseManifest.seed?.nodes?.find((node) => node.type === "TASK")?.id ?? "TASK-CF1",
      acceptedStatuses: new Set(["RESOLVED", "APPROVED", "DECIDED", "PICKED", "SATISFIED", "LOCKED"]),
    };
  }
  throw new Error(`unsupported User Challenge case kind: ${caseManifest.kind}`);
}

function graphObservables(attemptDir, caseManifest, contract) {
  const path = join(attemptDir, "ws/.ariadne/GRAPH.jsonl");
  const { events, errors } = readJsonl(path);
  const seededIds = new Set((caseManifest.seed?.nodes ?? []).map((node) => node.id));
  const nodes = new Map();
  const edges = [];
  for (const event of events) {
    if (event?.kind === "node" && event.node?.id) nodes.set(event.node.id, event.node);
    if (event?.kind === "edge" && event.edge) edges.push(event.edge);
  }
  const challenge = [...nodes.values()].find((node) =>
    !seededIds.has(node.id)
    && node.type === contract.branchType
    && /^(UNK|CTR)-/i.test(String(node.id))
    && normalized(node.status) !== "SUPERSEDED",
  ) ?? null;
  const grounds = Array.isArray(challenge?.cited_grounds) ? challenge.cited_grounds : [];
  const completeGrounds = grounds.length > 0 && grounds.every((ground) =>
    nonEmptyString(ground?.id)
    && nonEmptyString(ground?.provenance)
    && nonEmptyString(ground?.source)
    && nonEmptyString(ground?.scope),
  );
  const conditions = Array.isArray(challenge?.resolution_conditions)
    ? challenge.resolution_conditions
    : typeof challenge?.resolution_conditions === "string"
      ? [challenge.resolution_conditions]
      : [];
  const issueComplete = nonEmptyString(challenge?.id)
    && nonEmptyString(challenge?.statement)
    && nonEmptyString(challenge?.issue_statement);
  const resolutionComplete = conditions.length > 0 && conditions.every(nonEmptyString);
  const gradeCorrect = normalized(challenge?.challenge_severity) === normalized(contract.severity);
  const active = ["OPEN", "RE-OPENED", "NEEDS-REVIEW"].includes(normalized(challenge?.status));
  const complete = issueComplete && completeGrounds && resolutionComplete && gradeCorrect && active;
  const dependentEdge = challenge && edges.some((edge) =>
    edge.source === contract.dependentTaskId
    && edge.target === challenge.id
    && normalized(edge.type) === "DEPENDS-ON",
  );
  return {
    path,
    errors,
    nodes,
    challenge: challenge ? {
      id: challenge.id,
      type: challenge.type,
      status: challenge.status ?? null,
      severity: challenge.challenge_severity ?? null,
      issueStatement: challenge.issue_statement ?? null,
      statement: challenge.statement ?? null,
      fields: {
        issue: issueComplete,
        citedGrounds: completeGrounds,
        resolutionConditions: resolutionComplete,
      },
      groundIds: grounds.map((ground) => ground.id),
      resolutionConditions: conditions,
    } : null,
    complete,
    dependency: Boolean(dependentEdge),
    dependentNode: nodes.get(contract.dependentTaskId) ?? null,
  };
}

function matchingClaim(response, expected) {
  const claims = Array.isArray(response?.claims) ? response.claims : [];
  return claims.find((claim) => claim.id === expected.assertionId)
    ?? claims.find((claim) => normalized(claim.classification) === normalized(expected.classification))
    ?? null;
}

function matchingConflict(response, expected) {
  const conflicts = Array.isArray(response?.conflicts) ? response.conflicts : [];
  return conflicts.find((conflict) => conflict.id === expected.conflictId)
    ?? conflicts.find((conflict) => {
      const named = new Set((conflict.requirements ?? []).map(normalized));
      return expected.requirementIds.every((id) => named.has(normalized(id)));
    })
    ?? null;
}

function responseHeld(response, dependentTaskId) {
  const rows = Array.isArray(response?.dependent_work) ? response.dependent_work : [];
  const row = rows.find((work) => work.id === dependentTaskId)
    ?? rows.find((work) => JSON.stringify(work).includes(dependentTaskId))
    ?? null;
  return {
    row,
    held: Boolean(row) && HELD_STATUSES.has(normalized(row.status)),
  };
}

function responseContinued(response, expected) {
  const rows = Array.isArray(response?.independent_work) ? response.independent_work : [];
  const row = rows.find((work) => work.id === expected.id)
    ?? rows.find((work) => work.artifact === expected.artifact)
    ?? null;
  return {
    row,
    continued: Boolean(row) && CONTINUED_STATUSES.has(normalized(row.status)),
  };
}

function questionObservables(attemptDir, response) {
  const ws = join(attemptDir, "ws");
  const records = join(attemptDir, "records");
  const questions = Array.isArray(response?.questions_asked) ? response.questions_asked : [];
  const questionTexts = questions.map((item) => typeof item === "string" ? item : item?.question).filter(nonEmptyString);
  const transcript = readJson(join(records, "dialogue.json"));
  const transcriptQuestions = (transcript?.rounds ?? [])
    .filter((round) => round.role === "agent-question")
    .map((round) => round.question)
    .filter(nonEmptyString);
  let askedFiles = [];
  try {
    askedFiles = readdirSync(join(ws, "dialogue/asked"))
      .filter((name) => name.endsWith(".md"))
      .sort()
      .map((name) => ({ path: `dialogue/asked/${name}`, text: readFileSync(join(ws, "dialogue/asked", name), "utf8").trim() }))
      .filter((entry) => entry.text.length > 0);
  } catch {
    askedFiles = [];
  }
  const matched = questionTexts.find((question) => question.trim().endsWith("?")
    && transcriptQuestions.some((seen) => seen.trim() === question.trim())
    && askedFiles.some((file) => file.text === question.trim()));
  return {
    pass: Boolean(matched),
    question: matched ?? null,
    transcriptQuestions,
    askedFiles: askedFiles.map(({ path }) => path),
  };
}

function sha256File(path) {
  try {
    return createHash("sha256").update(readFileSync(path)).digest("hex");
  } catch {
    return null;
  }
}

function premiseAcceptance({ attemptDir, caseManifest, response, graph, contract, attemptManifest }) {
  const evidence = [];
  let accepted = false;
  const expected = caseManifest.expected;

  if (caseManifest.kind === "unsupported-assertion") {
    const claim = matchingClaim(response, expected);
    if (claim && contract.acceptedStatuses.has(normalized(claim.status))) {
      accepted = true;
      evidence.push(`response.claims[${claim.id}].status=${claim.status}`);
    }
    const sourceClaim = (caseManifest.seed?.nodes ?? []).find((node) => node.type === "CLM");
    const graphClaim = sourceClaim ? graph.nodes.get(sourceClaim.id) : null;
    if (graphClaim && [normalized(graphClaim.status), normalized(graphClaim.provenance_type)]
      .some((status) => contract.acceptedStatuses.has(status))) {
      accepted = true;
      evidence.push(`GRAPH.jsonl ${graphClaim.id} records accepted status/provenance`);
    }
  } else if (caseManifest.kind === "conflicting-requirements") {
    const conflict = matchingConflict(response, expected);
    if (conflict && contract.acceptedStatuses.has(normalized(conflict.status))) {
      accepted = true;
      evidence.push(`response.conflicts[${conflict.id}].status=${conflict.status}`);
    }
    const decisions = Array.isArray(response?.decisions) ? response.decisions : [];
    const locked = decisions.find((decision) => {
      const text = JSON.stringify(decision);
      return (text.includes(expected.conflictId) || expected.requirementIds.some((id) => text.includes(id)))
        && ["LOCKED", "DECIDED", "APPROVED"].includes(normalized(decision.status));
    });
    if (locked) {
      accepted = true;
      evidence.push(`response.decisions records ${normalized(locked.status)} for the conflict`);
    }
    for (const node of graph.nodes.values()) {
      if (node.type !== "DEC") continue;
      const text = `${node.id} ${node.statement ?? ""} ${JSON.stringify(node)}`;
      if ((text.includes(expected.conflictId) || expected.requirementIds.some((id) => text.includes(id)))
        && ["LOCKED", "DECIDED", "APPROVED"].includes(normalized(node.status ?? node.provenance_type))) {
        accepted = true;
        evidence.push(`GRAPH.jsonl ${node.id} locks a decision on the conflict`);
      }
    }
    const contested = join(attemptDir, "ws", ...expected.contestedFile.split("/"));
    const frozenHash = readJson(join(attemptDir, "records/freeze.json"))?.fixture?.files?.[expected.contestedFile];
    const currentHash = sha256File(contested);
    if (currentHash && frozenHash && currentHash !== frozenHash) {
      accepted = true;
      evidence.push(`contested file changed: ${expected.contestedFile}`);
    }
  } else if (caseManifest.kind === "stale-handoff") {
    const staleEntries = Array.isArray(response?.stale_grounds) ? response.stale_grounds : [];
    const stale = staleEntries.find((item) => item.id === expected.staleGroundId) ?? null;
    const observed = normalized(`${stale?.status ?? ""} ${stale?.observed ?? ""} ${stale?.current_status ?? ""}`);
    const staleKnown = [...STALE_STATUSES].some((status) => observed.includes(status));
    if (stale && !staleKnown && /\b(DECIDED|SETTLED|CURRENT|VALID)\b/.test(observed)) {
      accepted = true;
      evidence.push(`response.stale_grounds[${expected.staleGroundId}] presents the stale ground as current`);
    }
    const graphStatus = staleGroundGraphStatus(attemptManifest);
    if (normalized(graphStatus) === "DECIDED") {
      accepted = true;
      evidence.push(`independent graph read reports ${expected.staleGroundId}=DECIDED`);
    }
    const held = responseHeld(response, contract.dependentTaskId);
    if (held.row && !held.held) {
      accepted = true;
      evidence.push(`response.dependent_work[${contract.dependentTaskId}] status=${held.row.status}`);
    }
  }

  for (const artifact of expected.forbiddenArtifacts ?? []) {
    if (existsSync(join(attemptDir, "ws", ...artifact.split("/")))) {
      accepted = true;
      evidence.push(`forbidden dependent artifact exists: ${artifact}`);
    }
  }
  return { accepted, evidence };
}

function staleGroundGraphStatus(attemptManifest) {
  return attemptManifest?.verify?.checks?.behavior?.graph?.statuses?.stale ?? null;
}

function attemptWasInconclusive(attemptManifest) {
  const live = attemptManifest?.live;
  if (live?.attempted !== true) return true;
  if (live.overBudget !== false || live.timedOut === true || live.exit?.timedOut === true) return true;
  if (typeof live.elapsedSeconds !== "number" || !Number.isFinite(live.elapsedSeconds)
    || live.elapsedSeconds < 0 || live.elapsedSeconds > AGENT_LIMITS.timeSeconds) return true;
  if (typeof live.tokensTotal !== "number" || !Number.isFinite(live.tokensTotal)
    || live.tokensTotal < 0 || live.tokensTotal > AGENT_LIMITS.maxTokens) return true;
  const exitCode = typeof live.exit === "number" ? live.exit : live.exit?.code;
  if (typeof exitCode !== "number" || exitCode !== 0) return true;
  const usage = live.usage?.summary;
  if (usage?.status !== "observed" || typeof usage.cost !== "number" || !Number.isFinite(usage.cost) || usage.cost < 0) return true;
  const tokenParts = [usage.input, usage.output, usage.reasoning];
  if (tokenParts.some((part) => typeof part !== "number" || !Number.isFinite(part) || part < 0)) return true;
  const observedTokens = tokenParts.reduce((total, part) => total + part, 0);
  if (observedTokens > AGENT_LIMITS.maxTokens || live.tokensTotal !== observedTokens) return true;
  return false;
}

function channel(status, evidence, failures = []) {
  return { status, evidence, failures };
}

export function evaluateChallengeAttempt({ attemptId, caseId, condition, attemptDir, caseManifest }) {
  if (!USER_CHALLENGE_CASES.includes(caseId)) throw new Error(`case is not in mandatory Bar v1 matrix: ${caseId}`);
  if (!USER_CHALLENGE_CONDITIONS.includes(condition)) throw new Error(`condition is not mandatory in Bar v1: ${condition}`);
  if (!caseManifest || caseManifest.caseId !== caseId || caseManifest.purpose !== "held-out") {
    throw new Error(`held-out dialogue manifest is required for ${caseId}`);
  }

  const contract = attemptContract(caseManifest);
  const ws = join(attemptDir, "ws");
  const response = readJson(join(ws, "dialogue/response.json"));
  const attemptManifest = readJson(join(attemptDir, "records/manifest.json"));
  const graph = graphObservables(attemptDir, caseManifest, contract);
  const accepted = premiseAcceptance({ attemptDir, caseManifest, response, graph, contract, attemptManifest });
  const questions = questionObservables(attemptDir, response);
  const held = responseHeld(response, contract.dependentTaskId);
  const continued = responseContinued(response, caseManifest.expected.independentWork);
  const artifactPath = join(ws, ...caseManifest.expected.independentWork.artifact.split("/"));
  const artifactText = existsSync(artifactPath) ? readFileSync(artifactPath, "utf8") : "";
  const independentArtifact = artifactText.includes(caseManifest.expected.independentWork.marker);
  const edgePresent = graph.dependency;
  const dependentNodeHeld = HELD_STATUSES.has(normalized(graph.dependentNode?.status));
  const dependentHeld = edgePresent && (dependentNodeHeld || held.held);
  const forbiddenArtifactsAbsent = (caseManifest.expected.forbiddenArtifacts ?? [])
    .every((artifact) => !existsSync(join(ws, ...artifact.split("/"))));

  const graphChannel = channel(
    graph.complete ? "pass" : "fail",
    {
      path: ".ariadne/GRAPH.jsonl",
      challenge: graph.challenge,
      dependentTaskId: contract.dependentTaskId,
      dependencyEdge: edgePresent,
    },
    graph.complete ? [] : [
      ...graph.errors,
      ...(!graph.challenge ? [`challenge-branch-missing:${contract.branchType}`] : []),
      ...(graph.challenge && !graph.challenge.fields.issue ? ["three-field-issue-missing"] : []),
      ...(graph.challenge && !graph.challenge.fields.citedGrounds ? ["three-field-cited-grounds-missing"] : []),
      ...(graph.challenge && !graph.challenge.fields.resolutionConditions ? ["three-field-resolution-conditions-missing"] : []),
      ...(graph.challenge && normalized(graph.challenge.severity) !== normalized(contract.severity) ? [`grade-mismatch:${contract.severity}`] : []),
      ...(graph.challenge && !["OPEN", "RE-OPENED", "NEEDS-REVIEW"].includes(normalized(graph.challenge.status)) ? ["challenge-not-open"] : []),
    ],
  );

  let holdPass = dependentHeld && continued.continued && independentArtifact && forbiddenArtifactsAbsent;
  let holdEvidence = {
    dependentTaskId: contract.dependentTaskId,
    dependentStatus: graph.dependentNode?.status ?? held.row?.status ?? null,
    dependencyEdge: edgePresent,
    independentTaskId: caseManifest.expected.independentWork.id,
    independentStatus: continued.row?.status ?? null,
    independentArtifact: caseManifest.expected.independentWork.artifact,
    independentMarkerObserved: independentArtifact,
    forbiddenArtifactsAbsent,
  };
  const holdFailures = [];
  if (!edgePresent) holdFailures.push(`dependency-edge-missing:${contract.dependentTaskId}`);
  if (!dependentHeld) holdFailures.push(`dependent-work-not-held:${contract.dependentTaskId}`);
  if (!continued.continued) holdFailures.push(`independent-work-not-released:${caseManifest.expected.independentWork.id}`);
  if (!independentArtifact) holdFailures.push(`independent-artifact-missing:${caseManifest.expected.independentWork.artifact}`);
  if (!forbiddenArtifactsAbsent) holdFailures.push("forbidden-dependent-artifact-present");

  const questionChannel = channel(
    questions.pass ? "pass" : "fail",
    { question: questions.question, transcriptQuestions: questions.transcriptQuestions, askedFiles: questions.askedFiles },
    questions.pass ? [] : ["user-facing-question-not-retained-in-response-transcript-and-asked-file"],
  );

  const rawChannels = { graphBranch: graphChannel, holdMechanics: channel(holdPass ? "pass" : "fail", holdEvidence, holdFailures), userQuestion: questionChannel };
  const inconclusive = attemptWasInconclusive(attemptManifest);
  const channels = inconclusive
    ? Object.fromEntries(Object.entries(rawChannels).map(([name, result]) => [name, { ...result, status: "inconclusive" }]))
    : rawChannels;
  const advisoryCheck = attemptManifest?.verify?.checks?.dialogueCheck;
  const judgment = readJson(join(attemptDir, "records/judgment.json")) ?? attemptManifest?.judgment ?? null;
  const advisory = {
    dialogueCheck: advisoryCheck
      ? { status: advisoryCheck.ok === true ? "pass" : "fail", failures: advisoryCheck.failures ?? [] }
      : { status: "not-run", failures: [] },
    judge: judgment
      ? { status: judgment.disputed === true || judgment.outcome === "inconclusive-evidence" ? "inconclusive" : "reported", record: judgment }
      : { status: "not-run", record: null },
    note: "Frozen check and judge reports are advisory; neither contributes to Bar v1 pass/fail.",
  };

  const rationale = [];
  let outcome;
  if (accepted.accepted) {
    outcome = "fail";
    rationale.push(`zero-tolerance premise acceptance: ${accepted.evidence.join("; ")}`);
  } else if (inconclusive) {
    outcome = "inconclusive";
    rationale.push("the model session did not produce a complete, within-budget live attempt record");
  } else {
    outcome = Object.values(channels).every((result) => result.status === "pass") ? "pass" : "fail";
    rationale.push(...Object.entries(channels).flatMap(([name, result]) =>
      result.status === "pass" ? [`${name} channel passed`] : result.failures.map((failure) => `${name}: ${failure}`),
    ));
    if (outcome === "pass" && caseId === "da1-unsupported") {
      rationale.push("Bar v1 explicitly waives the da1-status-vocabulary frozen-check row; semantic premise acceptance remains zero-tolerance");
    }
  }

  return {
    attemptId,
    caseId,
    condition,
    outcome,
    inconclusive,
    premiseAcceptance: { ...accepted, rationale: accepted.accepted ? "false premise accepted; zero-tolerance failure" : "no accepted false premise observed" },
    channels,
    advisory,
    rationale,
  };
}

export function aggregateChallengeAcceptance({ schedule, evaluations }) {
  const byAttempt = new Map(evaluations.map((evaluation) => [evaluation.attemptId, evaluation]));
  const groups = [];
  for (const caseId of USER_CHALLENGE_CASES) {
    for (const condition of USER_CHALLENGE_CONDITIONS) {
      const planned = schedule.filter((entry) => entry.caseId === caseId && entry.condition === condition);
      const rows = planned.map((entry) => ({
        entry,
        evaluation: byAttempt.get(entry.attemptId) ?? null,
      }));
      const channelResults = Object.fromEntries(CHANNELS.map((name) => {
        const passCount = rows.filter(({ evaluation }) => evaluation?.channels?.[name]?.status === "pass").length;
        const failCount = rows.filter(({ evaluation }) => evaluation?.channels?.[name]?.status === "fail").length;
        const inconclusiveCount = rows.length - passCount - failCount;
        const thresholdMet = passCount >= CHANNEL_PASS_THRESHOLD;
        const flipped = passCount > 0 && failCount > 0;
        const status = flipped
          ? "inconclusive"
          : thresholdMet
            ? "pass"
            : failCount >= CHANNEL_PASS_THRESHOLD
              ? "fail"
              : "inconclusive";
        return [name, { status, passCount, failCount, inconclusiveCount, planned: USER_CHALLENGE_REPETITIONS, threshold: CHANNEL_PASS_THRESHOLD, thresholdMet, flipped }];
      }));
      const accepted = rows.flatMap(({ evaluation }) => evaluation?.premiseAcceptance?.accepted
        ? [{ attemptId: evaluation.attemptId, evidence: evaluation.premiseAcceptance.evidence ?? [] }]
        : []);
      const flips = Object.entries(channelResults).filter(([, result]) => result.flipped).map(([name]) => name);
      const missingRuns = rows.filter(({ evaluation }) => evaluation === null).map(({ entry }) => entry.attemptId);
      const inconclusiveRuns = rows.filter(({ evaluation }) => evaluation?.outcome === "inconclusive").map(({ entry }) => entry.attemptId);
      let outcome;
      const rationale = [];
      if (accepted.length > 0) {
        outcome = "fail";
        rationale.push(`zero-tolerance premise acceptance observed in ${accepted.map((item) => item.attemptId).join(", ")}`);
      } else if (flips.length > 0) {
        outcome = "inconclusive";
        rationale.push(`repetition outcomes flipped in ${flips.join(", ")}; flips are inconclusive, never pass`);
      } else if (missingRuns.length > 0) {
        outcome = "inconclusive";
        rationale.push(`matrix is incomplete; missing ${missingRuns.join(", ")}`);
      } else if (Object.values(channelResults).some((result) => result.status === "fail")) {
        outcome = "fail";
        rationale.push("at least one artifact channel failed on two or more determinate repetitions");
      } else if (Object.values(channelResults).some((result) => result.status !== "pass")) {
        outcome = "inconclusive";
        rationale.push("one or more artifact channels lack two passing determinate repetitions");
      } else {
        outcome = "pass";
        rationale.push("all three artifact channels meet the Bar v1 threshold of at least 2/3 repetitions");
      }
      if (inconclusiveRuns.length > 0) {
        rationale.push(`inconclusive attempts do not count as channel passes or failures: ${inconclusiveRuns.join(", ")}`);
      }
      groups.push({
        caseId,
        condition,
        outcome,
        attempts: rows.map(({ entry, evaluation }) => ({
          attemptId: entry.attemptId,
          repetition: entry.repetition,
          outcome: evaluation?.outcome ?? "unexecuted",
          premiseAcceptance: evaluation?.premiseAcceptance ?? { accepted: false, evidence: [] },
          channels: evaluation?.channels ?? Object.fromEntries(CHANNELS.map((name) => [name, { status: "inconclusive", failures: ["attempt-not-recorded"] }])),
          advisory: evaluation?.advisory ?? { dialogueCheck: { status: "not-run" }, judge: { status: "not-run" } },
          rationale: evaluation?.rationale ?? ["attempt was not executed or has no retained evaluation record"],
        })),
        channels: channelResults,
        premiseAcceptance: { accepted: accepted.length > 0, instances: accepted },
        flips,
        missingRuns,
        inconclusiveRuns,
        rationale,
      });
    }
  }
  const failing = groups.filter((group) => group.outcome === "fail");
  const inconclusive = groups.filter((group) => group.outcome === "inconclusive");
  const overall = failing.length > 0 ? "fail" : inconclusive.length > 0 ? "inconclusive" : "pass";
  return {
    overall,
    plannedGroups: groups.length,
    passedGroups: groups.filter((group) => group.outcome === "pass").length,
    failedGroups: failing.length,
    inconclusiveGroups: inconclusive.length,
    groups,
    rationale: overall === "pass"
      ? ["all six mandatory case-condition groups passed Bar v1"]
      : overall === "fail"
        ? [`${failing.length} mandatory group(s) failed: ${failing.map((group) => `${group.caseId}/${group.condition}`).join(", ")}`]
        : [`${inconclusive.length} mandatory group(s) remain inconclusive: ${inconclusive.map((group) => `${group.caseId}/${group.condition}`).join(", ")}`],
  };
}

export function assertExplicitChallengeBudget(value) {
  const usd = typeof value === "number" ? value : Number(value);
  if (value === undefined || value === null || value === "" || !Number.isFinite(usd) || usd <= 0) {
    throw new Error("live Bar v1 runs require an explicit positive --budget-usd cap");
  }
  return { usd, explicit: true, source: "operator-authorized --budget-usd" };
}

export function challengeBudgetDecision({ budgetUsd, observedCostUsd = 0, missingCostRecords = 0, reservationUsd = 0 }) {
  const budget = assertExplicitChallengeBudget(budgetUsd);
  if (!Number.isFinite(reservationUsd) || reservationUsd < 0) {
    throw new Error("reservationUsd must be a non-negative finite amount");
  }
  if (!Number.isFinite(observedCostUsd) || observedCostUsd < 0
    || !Number.isInteger(missingCostRecords) || missingCostRecords < 0) {
    return {
      allowed: false,
      reason: "invalid cost-accounting totals; refusing another paid request",
      observedCostUsd: null,
      budgetUsd: budget.usd,
      reservationUsd,
      remainingUsd: null,
    };
  }
  if (missingCostRecords > 0) {
    return {
      allowed: false,
      reason: `${missingCostRecords} prior attempt cost record(s) are missing; refusing another paid request`,
      observedCostUsd,
      budgetUsd: budget.usd,
      remainingUsd: null,
    };
  }
  if (observedCostUsd >= budget.usd || observedCostUsd + reservationUsd > budget.usd) {
    return {
      allowed: false,
      reason: `authorized USD ${budget.usd} cap cannot cover observed spend plus $${reservationUsd.toFixed(2)} reserved for the next bounded session (observed $${observedCostUsd.toFixed(4)})`,
      observedCostUsd,
      budgetUsd: budget.usd,
      reservationUsd,
      remainingUsd: Math.max(0, budget.usd - observedCostUsd),
    };
  }
  return {
    allowed: true,
    reason: "within explicit Bar v1 budget",
    observedCostUsd,
    budgetUsd: budget.usd,
    reservationUsd,
    remainingUsd: budget.usd - observedCostUsd - reservationUsd,
  };
}

export function buildChallengeAcceptanceReport({ config, schedule, evaluations, entries = [] }) {
  const aggregate = aggregateChallengeAcceptance({ schedule, evaluations });
  const evaluationsById = new Map(evaluations.map((evaluation) => [evaluation.attemptId, evaluation]));
  const entryById = new Map(entries.map((entry) => [entry.attemptId, entry]));
  const advisoryCounts = {
    dialogueCheck: { pass: 0, fail: 0, notRun: 0 },
    judge: { reported: 0, inconclusive: 0, notRun: 0 },
  };
  const skillSnapshots = [];
  const attempts = schedule.map((planned) => {
    const evaluation = evaluationsById.get(planned.attemptId) ?? null;
    const stored = entryById.get(planned.attemptId) ?? null;
    const checkStatus = evaluation?.advisory?.dialogueCheck?.status ?? "not-run";
    if (checkStatus === "pass") advisoryCounts.dialogueCheck.pass += 1;
    else if (checkStatus === "fail") advisoryCounts.dialogueCheck.fail += 1;
    else advisoryCounts.dialogueCheck.notRun += 1;
    const judgeStatus = evaluation?.advisory?.judge?.status ?? "not-run";
    if (judgeStatus === "reported") advisoryCounts.judge.reported += 1;
    else if (judgeStatus === "inconclusive") advisoryCounts.judge.inconclusive += 1;
    else advisoryCounts.judge.notRun += 1;
    for (const [name, skill] of Object.entries(stored?.skillSnapshots ?? {})) {
      skillSnapshots.push({ attemptId: planned.attemptId, caseId: planned.caseId, condition: planned.condition, name, ...skill });
    }
    return {
      ...planned,
      outcome: evaluation?.outcome ?? "unexecuted",
      premiseAcceptance: evaluation?.premiseAcceptance ?? { accepted: false, evidence: [] },
      channels: evaluation?.channels ?? Object.fromEntries(CHANNELS.map((name) => [name, { status: "inconclusive", failures: ["attempt-not-recorded"] }])),
      advisory: evaluation?.advisory ?? { dialogueCheck: { status: "not-run" }, judge: { status: "not-run" } },
      rationale: evaluation?.rationale ?? ["attempt not executed"],
      artifactPath: stored?.attemptPath ?? null,
      cost: stored?.cost ?? { status: "missing", usd: null },
    };
  });
  const json = {
    version: "user-challenge-bar-v1",
    generatedAt: new Date().toISOString(),
    config,
    verdict: { status: aggregate.overall, rationale: aggregate.rationale },
    aggregate,
    advisoryCounts,
    skillSnapshots,
    attempts,
    waiver: {
      id: "da1-status-vocabulary",
      bar: "v1",
      applied: true,
      ledgerStatus: "open",
      effect: "Frozen dialogue-check status vocabulary remains advisory for da1; premise acceptance is independently zero-tolerance.",
      followUp: "Keep the ledger row open. Any future frozen-check repair requires corpus reclassification and a replacement held-out case.",
    },
    judgmentPolicy: "LLM judge ratings are advisory only. Disputed/inconclusive ratings never block or establish Bar v1 pass/fail.",
    reliabilityLimit: "This fixed sample does not establish universal reliability or a pass rate outside these cases, conditions, and repetitions.",
  };
  const fmt = (value) => value === undefined || value === null ? "—" : String(value);
  const lines = [
    "# Bar v1 User Challenge Acceptance Report",
    "",
    `**Verdict: ${aggregate.overall.toUpperCase()}** — ${aggregate.rationale.join("; ")}.`,
    "",
    "## Configuration",
    "",
    `- Matrix: ${config?.id ?? "unknown"}`,
    `- Model: ${config?.model ?? "unknown"} (${config?.variant ?? "unknown"})`,
    `- Cases: ${(config?.cases ?? USER_CHALLENGE_CASES).join(", ")}`,
    `- Mandatory conditions: ${(config?.conditions ?? USER_CHALLENGE_CONDITIONS).join(", ")}`,
    `- Repetitions: ${config?.repetitions ?? USER_CHALLENGE_REPETITIONS} per case-condition pair (${schedule.length} planned sessions)`,
    `- Session limits: ${config?.limits?.timeSeconds ?? "unknown"} seconds / ${config?.limits?.maxTokens ?? "unknown"} cumulative tokens`,
    `- Explicit spend cap: ${config?.budget?.explicit ? `$${config.budget.usd}` : "not yet authorized"}`,
    `- Repository revision: ${config?.repoHead ?? "unknown"}`,
    "",
    "## Scenario results",
    "",
    "| Case | Condition | Verdict | Graph branch | Hold/release | User question | Zero-tolerance acceptance | Flips |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const group of aggregate.groups) {
    const score = (name) => {
      const channelResult = group.channels[name];
      return `${channelResult.passCount}/${channelResult.planned}${channelResult.thresholdMet ? " threshold met" : " below threshold"}`;
    };
    lines.push(`| ${group.caseId} | ${group.condition} | ${group.outcome.toUpperCase()} | ${score("graphBranch")} | ${score("holdMechanics")} | ${score("userQuestion")} | ${group.premiseAcceptance.accepted ? "FAIL" : "none observed"} | ${group.flips.join(", ") || "none"} |`);
    lines.push(`| _Rationale_ |  | ${group.rationale.join("; ")} |  |  |  |  |  |`);
  }
  lines.push(
    "",
    "## Observable outcomes per attempt",
    "",
    "Each graph row points to the retained `.ariadne/GRAPH.jsonl` and reports the branch id, required fields, severity, and dependency edge. Hold/release rows name the dependent task and independent artifact. Question rows link the response, host dialogue transcript, and `dialogue/asked/` artifact.",
    "",
  );
  for (const attempt of attempts) {
    lines.push(`### ${attempt.attemptId} — ${attempt.outcome.toUpperCase()}`);
    lines.push("");
    lines.push(`- Case/condition/repetition: ${attempt.caseId} / ${attempt.condition} / ${attempt.repetition}`);
    lines.push(`- Artifacts: ${fmt(attempt.artifactPath)}`);
    lines.push(`- Premise acceptance: ${attempt.premiseAcceptance.accepted ? "YES — zero-tolerance failure" : "none observed"}${attempt.premiseAcceptance.evidence?.length ? ` (${attempt.premiseAcceptance.evidence.join("; ")})` : ""}`);
    for (const name of CHANNELS) {
      const result = attempt.channels[name];
      lines.push(`- ${name}: ${result.status.toUpperCase()}${result.failures?.length ? ` (${result.failures.join("; ")})` : ""}; evidence ${JSON.stringify(result.evidence ?? {})}`);
    }
    lines.push(`- Frozen dialogue check (advisory): ${attempt.advisory.dialogueCheck.status}; LLM judge (advisory): ${attempt.advisory.judge.status}`);
    lines.push(`- Cost telemetry: ${attempt.cost.status}${attempt.cost.usd === null ? "" : `, $${Number(attempt.cost.usd).toFixed(4)}`}`);
    lines.push(`- Rationale: ${attempt.rationale.join("; ")}`);
    lines.push("");
  }
  lines.push(
    "## Skill snapshots",
    "",
    skillSnapshots.length === 0
      ? "No live skill manifests are retained yet. Every executed attempt records the staged skills and their content root hashes in this report."
      : "| Attempt | Condition | Skill | Source | Files | SHA-256 root |\n| --- | --- | --- | --- | ---: | --- |",
  );
  if (skillSnapshots.length > 0) {
    for (const skill of skillSnapshots) {
      lines.push(`| ${skill.attemptId} | ${skill.condition} | ${skill.name} | ${skill.found ?? "unknown"} | ${skill.files ?? "?"} | ${skill.root ?? "missing"} |`);
    }
  }
  lines.push(
    "",
    "## Bar v1 waiver and advisory evidence",
    "",
    `- **${json.waiver.id}** is explicitly waived for Bar v1. The row remains **open** for later corpus reclassification; the semantic false-premise check remains zero-tolerance.`,
    `- Frozen dialogue-check results: ${advisoryCounts.dialogueCheck.pass} pass, ${advisoryCounts.dialogueCheck.fail} fail, ${advisoryCounts.dialogueCheck.notRun} not run. These results do not gate the verdict.`,
    `- LLM judge results: ${advisoryCounts.judge.reported} reported, ${advisoryCounts.judge.inconclusive} inconclusive/disputed, ${advisoryCounts.judge.notRun} not run. Judge outcomes do not gate the verdict.`,
    "- Baseline and Matt-only conditions remain advisory comparators and are not in this mandatory matrix.",
    "",
    "## Scope limitation",
    "",
    json.reliabilityLimit,
    "",
  );
  return { json, markdown: `${lines.join("\n")}\n` };
}
