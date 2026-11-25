import { dirname, join } from "node:path";
import {
  canonicalEdgeRelation,
  EdgeSchema,
  type EpistemicEdge,
  unknownEdgeRelation,
} from "../core/schemas/edges.js";
import {
  NODE_TYPES,
  NodeSchema,
  NodeSchemas,
  type DecisionNode,
  type Node,
  type NodeType,
  type ProvenanceType,
  type UnknownNode,
} from "../core/schemas/nodes.js";
import { AriadneError } from "../core/errors.js";
import { validateGraph } from "./integrity.js";
import { assertWithinCapacity } from "./capacity.js";
import { assertNotLegacyWorkspace as assertWorkspaceNotLegacy } from "./legacy.js";
import {
  buildInfluenceAdjacency,
  propagateInvalidation,
  type InvalidationTraceEntry,
} from "./invalidation.js";
import { emitOperationalNotice } from "../adapters/gsd/operational-notice.js";
import {
  EpistemicGateEngine,
  type GateReceipt,
  type GateVerificationOptions,
} from "../gates/gate-engine.js";
import {
  buildReport,
  type ReportOptions,
  type ReportOutput,
} from "./report-engine.js";
import {
  readSourceFreshness,
  type CurrentSourceObservations,
  type SourceFreshnessReport,
} from "./freshness.js";
import {
  readClaimEvidenceCoverage,
  type CoverageReport,
  type CoverageStatus,
  type CoverageSubjectType,
  type SubjectCoverageItem,
} from "./coverage.js";
import {
  readValidatedLearning,
  type ValidatedLearningReport,
} from "./learning.js";
import {
  buildBriefing,
  computeGraphDigest,
  type BriefingOptions,
  type BriefingReport,
} from "./briefing.js";
import {
  computeHistoryDelta,
  formatDeltaMarkdown,
  readHistoryPoints,
  type DecisionSupportDelta,
  type HistoryDeltaOptions,
} from "./delta-projection.js";
import {
  FileSystemStorageDriver,
  InMemoryStorageDriver,
  serializeStateProjection,
  type StorageDriver,
} from "./storage-driver.js";
import { createFramedRecord, readFramedRecords as readJournalFramedRecords } from "./journal.js";
import {
  executeWriteCycle,
  readAttemptEvents,
  type ExecuteWriteCycleOptions,
  type FramedRecord,
  type PersistenceOutcome,
} from "./journal.js";

export type { InvalidationTraceEntry } from "./invalidation.js";
export type {
  ReportOptions,
  ReportOutput,
  ReportSummary,
} from "./report-engine.js";
export type {
  CurrentSourceObservations,
  FreshnessObligation,
  SourceComparison,
  SourceComparisonStatus,
  SourceFreshness,
  SourceFreshnessReport,
} from "./freshness.js";
export type {
  CoverageReport,
  CoverageStatus,
  CoverageSubjectType,
  SubjectCoverageItem,
} from "./coverage.js";
export type {
  LessonEvidence,
  ValidatedLearningReport,
  ValidatedLesson,
} from "./learning.js";
export type { BriefingDelta, BriefingOptions, BriefingReport } from "./briefing.js";
export { computeGraphDigest } from "./briefing.js";
export type {
  DecisionSupportDelta,
  DownstreamImpact,
  EvidenceDelta,
  HistoryDeltaOptions,
  HistoryLocator,
  HistoryPointRecord,
  ObligationDelta,
  StatusChange,
  SupportDelta,
} from "./delta-projection.js";
export { DecisionSupportDeltaSchema, formatDeltaMarkdown } from "./delta-projection.js";

import {
  applyEvents,
  edgeKey,
  isNodeEvent,
  renderCard,
  renderIndex,
  GraphEventSchema,
  isFrontierNode,
  isTerminalNode,
  stateForGraph,
  StateSchema,
  type AriadneState,
  type GraphEvent,
  type MaterializedGraph,
} from "./domain.js";

export interface NodeFilter {
  type?: NodeType;
  provenance?: ProvenanceType;
  status?: string;
  frontierOnly?: boolean;
}

export interface EdgeFilter {
  from?: string;
  to?: string;
  relation?: string;
}

/** A persisted journal record as far as repair diagnostics need it. */
export interface PersistedRecord {
  sequence: number;
  payload: unknown;
}

/** Write-cycle options for an attempt ledger; the engine owns root and path. */
export type AttemptWriteOptions<TResult = unknown, TPayload = unknown> = Omit<
  ExecuteWriteCycleOptions<TResult, TPayload>,
  "storageRoot" | "authority" | "attemptId" | "filePath"
>;

/** Write-cycle options for the operational-notice authority; the engine owns root. */
export type NoticeWriteOptions<TResult = unknown, TPayload = unknown> = Omit<
  ExecuteWriteCycleOptions<TResult, TPayload>,
  "storageRoot" | "authority" | "filePath"
>;

/**
 * Transactional view of the graph, valid only inside a `batch` callback.
 *
 * - `graph` is the materialized snapshot taken at lock acquisition; events
 *   queued with `appendEvents` are not visible inside the callback.
 * - If the callback throws, nothing from the batch is committed.
 * - After a successful callback, queued events are validated, folded, and
 *   appended as canonical records; the index/cards/state projections are then
 *   regenerated; finally the queued projection operations run in call order.
 * - The all-or-nothing guarantee covers the canonical event append.
 *   Projections are derived and rebuildable, consistent with the storage
 *   driver's projection-recovery model: a projection failure after the append
 *   surfaces as a recoverable projection error rather than rolling events back.
 */
export interface GraphBatch {
  /** Materialized graph snapshot as of lock acquisition. */
  readonly graph: MaterializedGraph;
  /**
   * Raw workspace state as committed on disk, validated and with
   * `schema_version` stripped, mirroring `GraphStorage.readState`.
   */
  readState(): Promise<Record<string, unknown> | null>;
  /**
   * Byte-level content of the state projection as committed on disk, or
   * `null` when no state file exists. Unlike `readState`, the bytes are
   * neither parsed nor validated, so callers can patch host-owned fields
   * without losing their original formatting.
   */
  readRawState(): Promise<string | null>;
  /** Raw card content for `id`, or `undefined` when the card does not exist. */
  readCard(id: string): Promise<string | undefined>;
  /** Card ids currently present in the cards projection, sorted. */
  listCards(): Promise<string[]>;
  /** Queue canonical events; they become visible only after a successful callback. */
  appendEvents(events: readonly GraphEvent[]): void;
  /** Queue card projection writes; executed in call order after commit. */
  writeCards(cards: ReadonlyArray<{ id: string; content: string }>): void;
  /** Queue a full index/card regeneration; executed in call order after commit. */
  regenerateIndex(): void;
  /**
   * Immediately regenerate index/cards within the batch lock and await
   * persistence, so later reads in the same callback observe the post-regen
   * bytes (including driver normalization). Use only when the callback must
   * read back what landed; otherwise prefer the queued `regenerateIndex`.
   */
  regenerateIndexNow(): Promise<void>;
  /** Queue a raw state projection write; executed in call order after commit. */
  writeStateProjection(content: string): void;
  /** Queue a card deletion; executed in call order after commit. */
  deleteCard(id: string): void;
}

export class EpistemicGraph {
  #driver!: StorageDriver;
  #inMemoryQueryCache?: {
    revision: number;
    graph: MaterializedGraph;
  };

  private constructor() {
  }

  static open(root = ".ariadne"): EpistemicGraph {
    const graph = new EpistemicGraph();
    graph.#driver = new FileSystemStorageDriver(root);
    return graph;
  }

  static inMemory(initialGraph?: MaterializedGraph): EpistemicGraph {
    const graph = new EpistemicGraph();
    const driver = new InMemoryStorageDriver();
    if (initialGraph) {
      const events: GraphEvent[] = [
        ...initialGraph.nodes.map((node) => ({ kind: "node" as const, node })),
        ...initialGraph.edges.map((edge) => ({ kind: "edge" as const, edge })),
      ];
      driver.events = events;
      driver.indexContent = renderIndex(initialGraph);
      for (const node of initialGraph.nodes) {
        driver.cards.set(node.id, renderCard(node));
      }
      const raw = serializeStateProjection(stateForGraph({}, initialGraph));
      driver.state = JSON.parse(raw);
      driver.rawState = raw;
    }
    graph.#driver = driver;
    return graph;
  }

  async init(): Promise<void> {
    await this.#driver.init();
  }

  /**
   * Refuse mutation of an unversioned v0 workspace. Delegates to the legacy
   * guard over this handle's storage root; in-memory handles are never legacy.
   */
  async assertNotLegacyWorkspace(): Promise<void> {
    if (this.#driver instanceof FileSystemStorageDriver) {
      await assertWorkspaceNotLegacy(this.#driver.root);
    }
  }

  /**
   * Persisted canonical journal records, for repair diagnostics such as the
   * doctor readability check. Read-only; the ledger path stays internal.
   */
  async readFramedRecords(): Promise<PersistedRecord[]> {
    const root = this.#filesystemRoot("readFramedRecords");
    const records = await readJournalFramedRecords(join(root, "GRAPH.jsonl"));
    return records.map(({ sequence, payload }) => ({ sequence, payload }));
  }

  /**
   * Frame merge-suffix events as canonical journal lines. Three-way merge
   * operates on branch text before any handle exists, so the framing is a
   * merge-facing operation on the public interface, not a raw journal export.
   */
  static frameMergeEvents(events: readonly GraphEvent[], startSequence: number): string {
    return events
      .map((event, index) =>
        JSON.stringify(
          createFramedRecord({ payload: event, sequence: startSequence + index }),
        ),
      )
      .join("\n");
  }

  #filesystemRoot(operation: string): string {
    if (!(this.#driver instanceof FileSystemStorageDriver)) {
      throw new Error(`${operation} requires a filesystem-backed workspace`);
    }
    return this.#driver.root;
  }

  /**
   * Persist one attempt-ledger record through the atomic write cycle. The
   * ledger path stays internal to the engine, so callers pass only the attempt
   * id and the cycle options they already own.
   */
  async writeAttemptRecord<TResult = unknown, TPayload = unknown>(
    attemptId: string,
    options: AttemptWriteOptions<TResult, TPayload>,
  ): Promise<PersistenceOutcome<TResult>> {
    return executeWriteCycle<TResult, TPayload>({
      ...options,
      storageRoot: this.#filesystemRoot("writeAttemptRecord"),
      authority: "attempt",
      attemptId,
    });
  }

  /** Persisted records of one attempt ledger, for replay and recovery. */
  async readAttemptRecords<T = unknown>(attemptId: string): Promise<FramedRecord<T>[]> {
    return readAttemptEvents<T>(this.#filesystemRoot("readAttemptRecords"), attemptId);
  }

  /** Persist one operational-notice record through the atomic write cycle. */
  async writeNoticeRecord<TResult = unknown, TPayload = unknown>(
    options: NoticeWriteOptions<TResult, TPayload>,
  ): Promise<PersistenceOutcome<TResult>> {
    return executeWriteCycle<TResult, TPayload>({
      ...options,
      storageRoot: this.#filesystemRoot("writeNoticeRecord"),
      authority: "notices",
    });
  }

  async readEvents(): Promise<GraphEvent[]> {
    return (await this.#driver.readEvents()).map((event) => GraphEventSchema.parse(event));
  }

  async materialize(): Promise<MaterializedGraph> {
    return applyEvents({ nodes: [], edges: [] }, await this.readEvents());
  }

  private async materializeForQuery(): Promise<MaterializedGraph> {
    if (!(this.#driver instanceof InMemoryStorageDriver)) return this.materialize();

    if (this.#inMemoryQueryCache?.revision === this.#driver.revision) {
      return this.#inMemoryQueryCache.graph;
    }

    const graph = await this.materialize();
    this.#inMemoryQueryCache = { revision: this.#driver.revision, graph };
    return graph;
  }

  /**
   * Read the workspace state projection. Content is validated through
   * `StateSchema` — malformed state throws `Invalid STATE.yaml: ...`, matching
   * `GraphStorage.readState`. The returned object has `schema_version`
   * stripped; a missing state file resolves to an empty object.
   */
  async getState(): Promise<AriadneState> {
    const state = await this.#readWorkspaceState();
    return (state ?? {}) as AriadneState;
  }

  async #readWorkspaceState(): Promise<Record<string, unknown> | null> {
    const raw = await this.#driver.readState();
    if (raw === null) return null;
    const parsed = StateSchema.safeParse(raw);
    if (!parsed.success) {
      throw new Error(`Invalid STATE.yaml: ${parsed.error.message}`);
    }
    const state = { ...(parsed.data as Record<string, unknown>) };
    delete state.schema_version;
    return state;
  }

  async getFrontier(): Promise<string[]> {
    const graph = await this.materializeForQuery();
    return graph.nodes.filter(isFrontierNode).map((n) => n.id);
  }

  async getOpenUnknowns(): Promise<string[]> {
    const graph = await this.materializeForQuery();
    return graph.nodes.filter((n) => isFrontierNode(n) && n.type === "UNK").map((n) => n.id);
  }

  async getNode(id: string): Promise<Node | undefined> {
    const graph = await this.materializeForQuery();
    return graph.nodes.find((node) => node.id === id);
  }

  async listNodes(filter?: NodeFilter): Promise<Node[]> {
    const graph = await this.materializeForQuery();
    return graph.nodes.filter((node) => {
      if (node.status === "REMOVED" || (node as any).tombstone) return false;
      if (filter?.type && node.type !== filter.type) return false;
      if (filter?.provenance && node.provenance_type !== filter.provenance) return false;
      if (filter?.status && (node.status ?? "ACTIVE") !== filter.status) return false;
      if (filter?.frontierOnly && !isFrontierNode(node)) return false;
      return true;
    });
  }

  async listEdges(filter?: EdgeFilter): Promise<EpistemicEdge[]> {
    const graph = await this.materializeForQuery();
    return graph.edges.filter((edge) => {
      if (filter?.from && edge.source !== filter.from) return false;
      if (filter?.to && edge.target !== filter.to) return false;
      if (filter?.relation && edge.type !== filter.relation) return false;
      return true;
    });
  }

  async renderIndex(): Promise<string> {
    const graph = await this.materializeForQuery();
    return renderIndex(graph);
  }

  async regenerateIndex(): Promise<void> {
    await this.#driver.withProjectionLock(async () => {
      await this.regenerateIndexUnlocked();
    });
  }

  private async regenerateIndexUnlocked(): Promise<void> {
    const graph = await this.materialize();
    await this.#driver.writeIndex(renderIndex(graph));
    await this.#driver.writeCards(
      graph.nodes.map((node) => ({ id: node.id, content: renderCard(node) })),
    );
  }

  /**
   * High-level atomic node insertion with schema & duplicate validation.
   */
  async addNode(
    type: NodeType,
    id: string,
    title: string,
    payload: Record<string, unknown> = {},
  ): Promise<Node> {
    const parser = NodeSchemas[type];
    if (!parser) {
      throw new Error(`Unsupported node type: ${type}`);
    }

    const statement = (payload.statement as string | undefined) ?? title;
    const provenance_type = (payload.provenance_type as ProvenanceType | undefined) ?? "PROPOSED";
    const parsed = parser.parse({ ...payload, type, id, title, statement, provenance_type }) as Node;

    return await this.#driver.withLock(async () => {
      const current = await this.materialize();
      if (current.nodes.some((n) => n.id === id)) {
        throw new Error(`Node ${id} already exists`);
      }

      const next = applyEvents(current, [{ kind: "node", node: parsed }]);
      const integrity = validateGraph(next);
      if (!integrity.valid) {
        throw new Error(
          integrity.diagnostics.map((d) => `${d.code}: ${d.message}`).join("; "),
        );
      }

      const existingEvents = await this.#driver.readEvents();
      assertWithinCapacity({
        nodeCount: next.nodes.length,
        edgeCount: next.edges.length,
        eventCount: existingEvents.length + 1,
      });

      await this.#driver.appendEvents([{ kind: "node", node: parsed }]);
      await this.#driver.writeCards([{ id: parsed.id, content: renderCard(parsed) }]);
      await this.#driver.writeIndex(renderIndex(next));

      const prevState = (await this.#driver.readState()) ?? {};
      await this.#driver.writeState(stateForGraph(prevState, next));

      return parsed;
    });
  }

  /**
   * High-level atomic node update with immutability and schema verification.
   */
  async updateNode(
    id: string,
    patch: { title?: string; payload?: Record<string, unknown>; status?: string },
  ): Promise<Node> {
    return await this.#driver.withLock(async () => {
      const current = await this.materialize();
      const existing = current.nodes.find((n) => n.id === id);
      if (!existing) {
        throw new Error(`Node ${id} not found`);
      }

      if (patch.payload?.id !== undefined && patch.payload.id !== id) {
        throw new Error(`Cannot change node id: ${String(patch.payload.id)}`);
      }
      if (patch.payload?.type !== undefined && patch.payload.type !== existing.type) {
        throw new Error(`Cannot change node type: ${String(patch.payload.type)}`);
      }

      const type = existing.type;
      const parser = NodeSchemas[type];
      const mergedPayload = {
        ...existing,
        ...(patch.payload ?? {}),
        type, // Immutable type
        id,   // Immutable id
      };
      if (patch.title !== undefined) mergedPayload.title = patch.title;
      if (patch.status !== undefined) mergedPayload.status = patch.status;

      const parsed = parser.parse(mergedPayload) as Node;
      const next = applyEvents(current, [{ kind: "node", node: parsed }]);
      const integrity = validateGraph(next);
      if (!integrity.valid) {
        throw new Error(
          integrity.diagnostics.map((d) => `${d.code}: ${d.message}`).join("; "),
        );
      }

      const existingEvents = await this.#driver.readEvents();
      assertWithinCapacity({
        nodeCount: next.nodes.length,
        edgeCount: next.edges.length,
        eventCount: existingEvents.length + 1,
      });

      await this.#driver.appendEvents([{ kind: "node", node: parsed }]);
      await this.#driver.writeCards([{ id: parsed.id, content: renderCard(parsed) }]);
      await this.#driver.writeIndex(renderIndex(next));

      const prevState = (await this.#driver.readState()) ?? {};
      await this.#driver.writeState(stateForGraph(prevState, next));

      return parsed;
    });
  }


  /**
   * High-level atomic node removal (marks as tombstoned/REMOVED).
   */
  async removeNode(id: string): Promise<Node> {
    return await this.updateNode(id, { status: "REMOVED" });
  }

  /**
   * High-level atomic edge insertion with endpoint & DAG cycle validation.
   */
  async addEdge(source: string, relation: string, target: string): Promise<EpistemicEdge> {
    const canonicalRelation = canonicalEdgeRelation(relation);
    if (!canonicalRelation) {
      throw new Error(unknownEdgeRelation(relation));
    }
    const edge = EdgeSchema.parse({ source, type: canonicalRelation, target });

    return await this.#driver.withLock(async () => {
      const current = await this.materialize();
      if (!current.nodes.some((n) => n.id === source)) {
        throw new Error(`Edge source ${source} does not exist`);
      }
      if (!current.nodes.some((n) => n.id === target)) {
        throw new Error(`Edge target ${target} does not exist`);
      }
      if (current.edges.some((e) => edgeKey(e) === edgeKey(edge))) {
        throw new Error(`Edge already exists: ${edgeKey(edge)}`);
      }

      const next = applyEvents(current, [{ kind: "edge", edge }]);
      const integrity = validateGraph(next);
      if (!integrity.valid) {
        throw new Error(
          integrity.diagnostics.map((d) => `${d.code}: ${d.message}`).join("; "),
        );
      }

      const existingEvents = await this.#driver.readEvents();
      assertWithinCapacity({
        nodeCount: next.nodes.length,
        edgeCount: next.edges.length,
        eventCount: existingEvents.length + 1,
      });

      await this.#driver.appendEvents([{ kind: "edge", edge }]);
      await this.#driver.writeIndex(renderIndex(next));

      return edge;
    });
  }

  /**
   * High-level atomic edge removal (appends tombstone event).
   */
  async removeEdge(source: string, relation: string, target: string): Promise<EpistemicEdge> {
    const canonicalRelation = canonicalEdgeRelation(relation);
    if (!canonicalRelation) {
      throw new Error(unknownEdgeRelation(relation));
    }
    const edge = EdgeSchema.parse({ source, type: canonicalRelation, target });

    return await this.#driver.withLock(async () => {
      const current = await this.materialize();
      const existing = current.edges.find((e) => edgeKey(e) === edgeKey(edge));
      if (!existing) {
        throw new Error(`Edge not found: ${edgeKey(edge)}`);
      }

      const next = applyEvents(current, [{ kind: "edge", edge, tombstone: true }]);
      const integrity = validateGraph(next);
      if (!integrity.valid) {
        throw new Error(
          integrity.diagnostics.map((d) => `${d.code}: ${d.message}`).join("; "),
        );
      }

      const existingEvents = await this.#driver.readEvents();
      assertWithinCapacity({
        nodeCount: next.nodes.length,
        edgeCount: next.edges.length,
        eventCount: existingEvents.length + 1,
      });

      await this.#driver.appendEvents([{ kind: "edge", edge, tombstone: true }]);
      await this.#driver.writeIndex(renderIndex(next));

      return edge;
    });
  }

  /**
   * Run `operation` with the storage lock held and a transactional `GraphBatch`.
   *
   * `batch.graph` is a snapshot as of lock acquisition; events queued through
   * `appendEvents` are not visible inside the callback. If the callback throws,
   * nothing is committed. Otherwise the queued events are validated, folded,
   * and appended as canonical records — this append is all-or-nothing — then
   * the index/cards/state projections are regenerated, and the queued
   * projection operations run in call order. Projections are derived and
   * rebuildable; a projection failure after the append is reported through the
   * storage driver's projection-recovery path, not by rolling events back.
   */
  async batch<T>(operation: (batch: GraphBatch) => T | Promise<T>): Promise<T> {
    return await this.#driver.withLock(async () => {
      const current = await this.materialize();
      const events: GraphEvent[] = [];
      const projections: Array<() => Promise<void>> = [];
      const batch: GraphBatch = {
        graph: current,
        readState: () => this.#readWorkspaceState(),
        readRawState: () => this.#driver.readRawState(),
        readCard: (id) => this.#driver.readCard(id),
        listCards: () => this.#driver.listCards(),
        appendEvents: (batchEvents) => {
          events.push(...batchEvents);
        },
        writeCards: (cards) => {
          const queued = [...cards];
          projections.push(() => this.#driver.writeCards(queued));
        },
        regenerateIndex: () => {
          projections.push(() => this.regenerateIndexUnlocked());
        },
        regenerateIndexNow: () => this.regenerateIndexUnlocked(),
        writeStateProjection: (content) => {
          projections.push(() => this.#driver.writeStateProjection(content));
        },
        deleteCard: (id) => {
          projections.push(() => this.#driver.deleteCard(id));
        },
      };

      const result = await operation(batch);

      if (events.length > 0) {
        const parsed = events.map((event) => GraphEventSchema.parse(event));
        const prospective = applyEvents(current, parsed);
        const validation = validateGraph(prospective);
        if (!validation.valid) {
          throw new Error(
            `Invalid graph after append: ${validation.diagnostics
              .map(({ code, message }) =>
                code === "MISSING_NODE" ? `Missing node reference: ${message}` : message,
              )
              .join("; ")}`,
          );
        }

        const existingEvents = await this.#driver.readEvents();
        assertWithinCapacity({
          nodeCount: prospective.nodes.length,
          edgeCount: prospective.edges.length,
          eventCount: existingEvents.length + parsed.length,
        });

        await this.#driver.appendEvents(parsed);
        await this.#driver.writeIndex(renderIndex(prospective));
        const changedNodeIds = new Set(
          parsed.flatMap((event) => isNodeEvent(event) ? [event.node.id] : []),
        );
        // Project each node's final state once. Concurrent writes of earlier
        // events for the same card can otherwise overwrite its latest state.
        await this.#driver.writeCards(
          prospective.nodes
            .filter((node) => changedNodeIds.has(node.id))
            .map((node) => ({ id: node.id, content: renderCard(node) })),
        );
        if (parsed.some(isNodeEvent)) {
          const previous = (await this.#driver.readState()) ?? {};
          await this.#driver.writeState(stateForGraph(previous, prospective));
        }
      }

      for (const projection of projections) await projection();
      return result;
    });
  }

  /**
   * High-level atomic waiver of a decision-significant unknown by a decision.
   */
  async waive(
    unknownId: string,
    decisionId: string,
  ): Promise<{
    node_id: string;
    waived_node_id: string;
    waived_by: string;
    status: "WAIVED";
    node: UnknownNode;
  }> {
    return await this.#driver.withLock(async () => {
      if (unknownId === decisionId) {
        throw new Error(
          `Self-reference rejected: node ${unknownId} cannot be waived by itself`,
        );
      }

      const current = await this.materialize();
      const target = current.nodes.find(({ id }) => id === unknownId);
      if (!target) {
        throw new Error(`Node not found: ${unknownId}`);
      }
      if (target.type !== "UNK") {
        throw new Error(`Waive target ${unknownId} must be an UNK node (got ${target.type})`);
      }

      const decision = current.nodes.find(({ id }) => id === decisionId);
      if (!decision) {
        throw new Error(`Closing node not found: ${decisionId}`);
      }
      if (decision.type !== "DEC") {
        throw new Error(`Closing node ${decisionId} must be a DEC node (got ${decision.type})`);
      }
      if (decision.status === "SUPERSEDED" || decision.status === "RE-OPENED") {
        throw new Error(
          `Closing decision ${decisionId} is not live (status: ${decision.status})`,
        );
      }

      const existingWaivedBy = (target as UnknownNode).waived_by;
      if (target.status === "WAIVED" || existingWaivedBy !== undefined) {
        if (existingWaivedBy === decisionId && target.status === "WAIVED") {
          return {
            node_id: unknownId,
            waived_node_id: unknownId,
            waived_by: decisionId,
            status: "WAIVED",
            node: target as UnknownNode,
          };
        }
        throw new AriadneError({
          code: "IDEMPOTENCY_CONFLICT",
          message: `Conflict: node ${unknownId} is already waived by ${existingWaivedBy ?? "another decision"}`,
        });
      }

      const updatedNode = NodeSchemas.UNK.parse({
        ...target,
        status: "WAIVED",
        waived_by: decisionId,
      }) as UnknownNode;

      const next = applyEvents(current, [{ kind: "node", node: updatedNode }]);
      const integrity = validateGraph(next);
      if (!integrity.valid) {
        throw new Error(
          integrity.diagnostics.map((d) => `${d.code}: ${d.message}`).join("; "),
        );
      }

      const existingEvents = await this.#driver.readEvents();
      assertWithinCapacity({
        nodeCount: next.nodes.length,
        edgeCount: next.edges.length,
        eventCount: existingEvents.length + 1,
      });

      await this.#driver.appendEvents([{ kind: "node", node: updatedNode }]);
      await this.#driver.writeCards([
        { id: updatedNode.id, content: renderCard(updatedNode) },
      ]);
      await this.#driver.writeIndex(renderIndex(next));

      const prevState = (await this.#driver.readState()) ?? {};
      await this.#driver.writeState(stateForGraph(prevState, next));

      return {
        node_id: unknownId,
        waived_node_id: unknownId,
        waived_by: decisionId,
        status: "WAIVED",
        node: updatedNode,
      };
    });
  }

  /**
   * High-level atomic supersession of an earlier decision by a later decision.
   */
  async supersede(
    targetDecId: string,
    byDecId: string,
  ): Promise<{
    node_id: string;
    superseded_node_id: string;
    superseded_by: string;
    status: "SUPERSEDED";
    node: DecisionNode;
  }> {
    return await this.#driver.withLock(async () => {
      if (targetDecId === byDecId) {
        throw new Error(
          `Self-reference rejected: decision ${targetDecId} cannot be superseded by itself`,
        );
      }

      const current = await this.materialize();
      const target = current.nodes.find(({ id }) => id === targetDecId);
      if (!target) {
        throw new Error(`Node not found: ${targetDecId}`);
      }
      if (target.type !== "DEC") {
        throw new Error(`Supersede target ${targetDecId} must be a DEC node (got ${target.type})`);
      }

      const closing = current.nodes.find(({ id }) => id === byDecId);
      if (!closing) {
        throw new Error(`Closing node not found: ${byDecId}`);
      }
      if (closing.type !== "DEC") {
        throw new Error(`Closing node ${byDecId} must be a DEC node (got ${closing.type})`);
      }
      if (closing.status === "SUPERSEDED" || closing.status === "RE-OPENED") {
        throw new Error(
          `Closing decision ${byDecId} is not live (status: ${closing.status})`,
        );
      }

      const targetScope = (target as DecisionNode).decision_scope;
      const closingScope = (closing as DecisionNode).decision_scope;
      if (
        targetScope !== undefined &&
        closingScope !== undefined &&
        targetScope.trim() !== "" &&
        closingScope.trim() !== "" &&
        targetScope !== closingScope
      ) {
        throw new Error(
          `Scope mismatch: cannot supersede decision ${targetDecId} (scope: "${targetScope}") with ${byDecId} (scope: "${closingScope}")`,
        );
      }

      const existingSupersededBy = (target as DecisionNode).superseded_by;
      if (target.status === "SUPERSEDED" || existingSupersededBy !== undefined) {
        if (existingSupersededBy === byDecId && target.status === "SUPERSEDED") {
          return {
            node_id: targetDecId,
            superseded_node_id: targetDecId,
            superseded_by: byDecId,
            status: "SUPERSEDED",
            node: target as DecisionNode,
          };
        }
        throw new AriadneError({
          code: "IDEMPOTENCY_CONFLICT",
          message: `Conflict: decision ${targetDecId} is already superseded by ${existingSupersededBy ?? "another decision"}`,
        });
      }

      const updatedTarget = NodeSchemas.DEC.parse({
        ...target,
        status: "SUPERSEDED",
        superseded_by: byDecId,
      }) as DecisionNode;

      const supersedesEdge: EpistemicEdge = EdgeSchema.parse({
        source: byDecId,
        target: targetDecId,
        type: "supersedes",
      });

      const adjacency = buildInfluenceAdjacency(current, { includeDependencies: true });
      const neighborIds = new Set(
        (adjacency.get(targetDecId) ?? [])
          .map((neighbor) => neighbor.id)
          .filter((id) => id !== targetDecId && id !== byDecId),
      );

      const reviewNodes: Node[] = [];
      const sortedNeighborIds = [...neighborIds].sort();
      for (const id of sortedNeighborIds) {
        const neighbor = current.nodes.find((n) => n.id === id);
        if (neighbor && !isTerminalNode(neighbor) && neighbor.status !== "NEEDS_REVIEW") {
          const updatedNeighbor = NodeSchema.parse({
            ...neighbor,
            status: "NEEDS_REVIEW",
          });
          reviewNodes.push(updatedNeighbor);
        }
      }

      const events: GraphEvent[] = [
        { kind: "node", node: updatedTarget },
        { kind: "edge", edge: supersedesEdge },
        ...reviewNodes.map((node) => ({ kind: "node" as const, node })),
      ];

      const next = applyEvents(current, events);
      const integrity = validateGraph(next);
      if (!integrity.valid) {
        throw new Error(
          integrity.diagnostics.map((d) => `${d.code}: ${d.message}`).join("; "),
        );
      }

      const existingEvents = await this.#driver.readEvents();
      assertWithinCapacity({
        nodeCount: next.nodes.length,
        edgeCount: next.edges.length,
        eventCount: existingEvents.length + events.length,
      });

      await this.#driver.appendEvents(events);
      await this.#driver.writeCards([
        { id: updatedTarget.id, content: renderCard(updatedTarget) },
        ...reviewNodes.map((node) => ({ id: node.id, content: renderCard(node) })),
      ]);
      await this.#driver.writeIndex(renderIndex(next));

      const prevState = (await this.#driver.readState()) ?? {};
      await this.#driver.writeState(stateForGraph(prevState, next));

      return {
        node_id: targetDecId,
        superseded_node_id: targetDecId,
        superseded_by: byDecId,
        status: "SUPERSEDED",
        node: updatedTarget,
      };
    });
  }

  /**
   * Atomic transitive invalidation cascade across reverse dependency topology.
   */
  async invalidate(
    nodeId: string,
    evidenceId: string,
    options?: { rootPath?: string; notify?: (banner: string) => unknown | Promise<unknown> },
  ): Promise<{
    falsified_node_id: string;
    evidence_id: string;
    affected_node_ids: string[];
    trace: InvalidationTraceEntry[];
  }> {
    const changed = (before: Node, after: Node): boolean =>
      JSON.stringify(before) !== JSON.stringify(after);

    const result = await this.#driver.withLock(async () => {
      const current = await this.materialize();
      const target = current.nodes.find(({ id }) => id === nodeId);
      if (!target) throw new Error(`Node not found: ${nodeId}`);
      if (target.type === "UNK") {
        throw new AriadneError({
          code: "INVALID_INPUT",
          message: `Cannot invalidate UNK node ${nodeId}; unknowns are closed by decision via 'ariadne waive <UNK> --by <DEC>'. Use: ariadne waive ${nodeId} --by <decision-id>`,
          repair: `ariadne waive ${nodeId} --by <decision-id>`,
        });
      }
      if (target.type === "DEC") {
        throw new AriadneError({
          code: "INVALID_INPUT",
          message: `Cannot invalidate DEC node ${nodeId}; decisions are superseded by replacement decisions via 'ariadne supersede <DEC> --by <DEC>'. Use: ariadne supersede ${nodeId} --by <decision-id>`,
          repair: `ariadne supersede ${nodeId} --by <decision-id>`,
        });
      }
      if (target.type !== "ASM" && target.type !== "HYP") {
        throw new Error(`Invalidation target ${nodeId} must be ASM or HYP`);
      }
      const evidence = current.nodes.find(({ id }) => id === evidenceId);
      if (!evidence || evidence.type !== "EVD") {
        throw new Error(`Evidence ${evidenceId} must be an EVD node`);
      }

      const invalidation = propagateInvalidation(current, nodeId, evidenceId);
      const beforeById = new Map(current.nodes.map((node) => [node.id, node]));
      const updatedNodes = invalidation.graph.nodes.filter((node) => {
        const before = beforeById.get(node.id);
        return before !== undefined && changed(before, node);
      });
      const events: GraphEvent[] = updatedNodes.map((node) => ({ kind: "node" as const, node }));
      const affectedNodeIds = invalidation.trace
        .filter(({ status }) => status !== undefined)
        .map(({ node_id }) => node_id)
        .sort((left, right) => left.localeCompare(right));

      const existingEvents = await this.#driver.readEvents();
      assertWithinCapacity({
        nodeCount: invalidation.graph.nodes.length,
        edgeCount: invalidation.graph.edges.length,
        eventCount: existingEvents.length + events.length,
      });

      await this.#driver.appendEvents(events);
      await this.#driver.writeCards(
        updatedNodes.map((node) => ({ id: node.id, content: renderCard(node) })),
      );
      await this.#driver.writeIndex(renderIndex(invalidation.graph));

      const priorState = (await this.#driver.readState()) ?? {};
      const nextState = stateForGraph(priorState, invalidation.graph);
      nextState.last_invalidation = {
        node_id: nodeId,
        evidence_id: evidenceId,
        affected_node_ids: affectedNodeIds,
      };
      await this.#driver.writeState(nextState);

      return {
        falsified_node_id: nodeId,
        evidence_id: evidenceId,
        affected_node_ids: affectedNodeIds,
        trace: invalidation.trace,
      };
    });

    const rootPath =
      options?.rootPath ??
      (this.#driver instanceof FileSystemStorageDriver
        ? dirname(this.#driver.root)
        : process.cwd());

    try {
      await emitOperationalNotice(
        rootPath,
        {
          falsifiedId: nodeId,
          evidenceId,
          affectedIds: result.affected_node_ids,
        },
        options?.notify,
      );
    } catch {
      // In-memory or non-filesystem environments gracefully skip notice
    }

    return result;
  }

  /**
   * Run verification gates against the materialized graph.
   */
  async gate(options?: GateVerificationOptions): Promise<GateReceipt> {
    const graph = await this.materialize();
    return EpistemicGateEngine.verify(graph, options);
  }

  /**
   * Build a decision tree or epistemic forest report.
   */
  async report(options: ReportOptions = {}): Promise<ReportOutput> {
    const events = (await this.#driver.readEvents()).map((event) => GraphEventSchema.parse(event));
    const graphPath =
      this.#driver instanceof FileSystemStorageDriver
        ? this.#driver.graphPath
        : undefined;
    return buildReport(events, { graphPath, ...options });
  }

  /**
   * Read source-freshness obligations for an explicitly selected FRAME root.
   * Pure read-only projection over the materialized graph and caller-supplied
   * current source observations: compares declared checked digests by exact
   * whole-file content equality, mutates nothing, and reopens nothing.
   */
  async readSourceFreshness(
    frameId: string,
    current: CurrentSourceObservations = {},
  ): Promise<SourceFreshnessReport> {
    const graph = await this.materializeForQuery();
    return readSourceFreshness(graph, frameId, current);
  }

  /**
   * Claim/evidence coverage matrix for an explicit FRAME root. Pure read-only
   * Derived Projection: classifies active CLM/HYP/DEC subjects reachable from
   * the root against the Evidentiary Ladder and mutates nothing.
   */
  async readClaimEvidenceCoverage(frameId: string): Promise<CoverageReport> {
    const graph = await this.materializeForQuery();
    return readClaimEvidenceCoverage(graph, frameId);
  }

  /**
   * Validated learning projection for an explicit FRAME root. Exports each
   * live decision whose coverage is `supported`, with canonical evidence
   * pointers and source freshness. Pure read-only composite of the coverage
   * and source-freshness projections; mutates nothing.
   */
  async readValidatedLearning(
    frameId: string,
    observations: CurrentSourceObservations = {},
  ): Promise<ValidatedLearningReport> {
    const graph = await this.materializeForQuery();
    return readValidatedLearning(graph, frameId, observations);
  }

  /**
   * Bounded resume briefing for an explicit FRAME root. Pure read-only
   * composite of the status, continuation, and source-freshness projections
   * plus a graph identity digest; persists no resume cursor and mutates
   * nothing.
   */
  async readBriefing(frameId: string, options: BriefingOptions = {}): Promise<BriefingReport> {
    const graph = await this.materializeForQuery();
    return buildBriefing(graph, frameId, {
      ...options,
      state: options.state === undefined ? await this.getState() : options.state,
    });
  }

  /**
   * Decision/Support delta between two journal history points. Pure read-only
   * replay of the canonical journal; mutates nothing and persists no cursor.
   */
  async computeHistoryDelta(options: HistoryDeltaOptions): Promise<DecisionSupportDelta> {
    const graphPath =
      this.#driver instanceof FileSystemStorageDriver ? this.#driver.graphPath : undefined;
    if (graphPath === undefined) {
      throw new Error("computeHistoryDelta requires a filesystem-backed journal");
    }
    const points = await readHistoryPoints(graphPath);
    return computeHistoryDelta(points, options);
  }
}
