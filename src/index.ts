// Runtime values (Exactly 26)
export {
  NODE_TYPES,
  PROVENANCE_TYPES,
  TRANSITION_LIFECYCLE,
  NodeIdSchema,
  NodeTypeSchema,
  ProvenanceTypeSchema,
  TransitionLifecycleSchema,
  NodeSchemas,
  NodeSchema,
} from "./core/schemas/nodes.js";

export {
  EDGE_TYPES,
  EdgeTypeSchema,
  EdgeSchema,
} from "./core/schemas/edges.js";

export {
  AriadneEpistemicEnvelopeSchema,
} from "./core/schemas/envelope.js";

export {
  exportEnvelopeJsonSchema,
} from "./core/schemas/json-schema-export.js";

export {
  StateSchema,
} from "./graph/domain.js";

export {
  EpistemicGraph,
} from "./graph/epistemic-graph.js";

export {
  EpistemicGateEngine,
} from "./gates/gate-engine.js";

export {
  MethodContractSchema,
  validateMethodContract,
  resolveMethodContract,
  resolveProfile,
  checkProfileCompletion,
} from "./method-contract/index.js";

export {
  runCli,
} from "./cli/index.js";

// Evolution Lab host entry points
export { runEvolutionLabCli } from "./evolution-lab/cli/runner.js";
export { runEvolutionLabQualityAudit } from "./evolution-lab/audit.js";

export {
  AriadneError,
} from "./core/errors.js";

// Types (Exactly 55)
export type {
  Node,
  NodeId,
  NodeType,
  ProvenanceType,
  TransitionLifecycle,
} from "./core/schemas/nodes.js";

export type {
  EdgeType,
  EpistemicEdge,
} from "./core/schemas/edges.js";

export type {
  AriadneEpistemicEnvelope,
} from "./core/schemas/envelope.js";

export type {
  AriadneState,
  MaterializedGraph,
} from "./graph/domain.js";

export type {
  NodeFilter,
  EdgeFilter,
  InvalidationTraceEntry,
  ReportOptions,
  ReportOutput,
  ReportSummary,
} from "./graph/epistemic-graph.js";

export type {
  GateName,
  GateCommand,
  GateDiagnostic,
  GateResult,
  GateReceipt,
  GateVerificationOptions,
} from "./gates/gate-engine.js";

export type {
  MethodContract,
  MethodContractPin,
  ValidateMethodContractOptions,
  MethodContractValidationResult,
  ResolvedProfile,
  ProfileCompletionState,
  ProfileCompletionResult,
} from "./method-contract/index.js";

export type {
  DiagnosticCode,
  DiagnosticPayload,
} from "./core/errors.js";

export type { RunCliOptions } from "./cli/index.js";

export type { EvolutionLabCliOptions, EvolutionLabCliResult } from "./evolution-lab/cli/runner.js";
export type {
  EvolutionLabQualityAuditCheck,
  EvolutionLabQualityAuditInput,
  EvolutionLabQualityAuditReport,
  EvolutionLabQualityGateReport,
} from "./evolution-lab/audit.js";
export type { FrameworkSourceConfig } from "./evolution-lab/registry/schema.js";
export type { SnapshotManifest } from "./evolution-lab/ingestion/manifest.js";
export type { CanonicalIRDocument } from "./evolution-lab/metamodel/schema.js";
export type {
  Tier2Classification,
  Tier2Classifier,
  Tier2ClassifierInput,
} from "./evolution-lab/extraction/decomposition.js";
export type {
  BenchmarkRunner,
  BenchmarkRunnerInput,
} from "./evolution-lab/evaluation/engine.js";
export type {
  BenchmarkTask,
  BenchmarkTrialInput,
} from "./evolution-lab/evaluation/schemas.js";
export type {
  BenchmarkExecutionTrace,
  DifferentialBehavioralRunner,
  DifferentialBehavioralRunnerInput,
  DifferentialBehavioralRunnerOutput,
} from "./evolution-lab/reconstruction/behavioral-oracle.js";
export type {
  DownstreamImpactBenchmarkInput,
  DownstreamImpactBenchmarkRunner,
} from "./evolution-lab/daemon/engine.js";
export type { DownstreamImpactMeasurement } from "./evolution-lab/daemon/schemas.js";
