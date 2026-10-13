import {
  AriadneError,
  EpistemicGateEngine,
  EpistemicGraph,
  runCli,
  runEvolutionLabCli,
  runEvolutionLabQualityAudit,
} from "ariadne-reasoning";
import type {
  AriadneEpistemicEnvelope,
  AriadneState,
  BenchmarkExecutionTrace,
  BenchmarkRunner,
  BenchmarkRunnerInput,
  BenchmarkTask,
  BenchmarkTrialInput,
  CanonicalIRDocument,
  DiagnosticCode,
  DiagnosticPayload,
  DifferentialBehavioralRunner,
  DifferentialBehavioralRunnerInput,
  DifferentialBehavioralRunnerOutput,
  DownstreamImpactBenchmarkInput,
  DownstreamImpactBenchmarkRunner,
  DownstreamImpactMeasurement,
  EdgeFilter,
  EdgeType,
  EvolutionLabCliOptions,
  EvolutionLabCliResult,
  EvolutionLabQualityAuditCheck,
  EvolutionLabQualityAuditInput,
  EvolutionLabQualityAuditReport,
  EvolutionLabQualityGateReport,
  EpistemicEdge,
  GateCommand,
  GateDiagnostic,
  GateName,
  GateReceipt,
  GateResult,
  GateVerificationOptions,
  FrameworkSourceConfig,
  InvalidationTraceEntry,
  MaterializedGraph,
  MethodContract,
  MethodContractPin,
  MethodContractValidationResult,
  Node,
  NodeFilter,
  NodeId,
  NodeType,
  ProfileCompletionResult,
  ProfileCompletionState,
  ProvenanceType,
  ReportOptions,
  ReportOutput,
  ReportSummary,
  ResolvedProfile,
  RunCliOptions,
  SnapshotManifest,
  Tier2Classification,
  Tier2Classifier,
  Tier2ClassifierInput,
  TransitionLifecycle,
  ValidateMethodContractOptions,
} from "ariadne-reasoning";

type PublicTypeSmoke = {
  envelope: AriadneEpistemicEnvelope;
  state: AriadneState;
  diagnosticCode: DiagnosticCode;
  diagnosticPayload: DiagnosticPayload;
  edgeFilter: EdgeFilter;
  edgeType: EdgeType;
  edge: EpistemicEdge;
  gateCommand: GateCommand;
  gateDiagnostic: GateDiagnostic;
  gateName: GateName;
  gateReceipt: GateReceipt;
  gateResult: GateResult;
  gateOptions: GateVerificationOptions;
  invalidation: InvalidationTraceEntry;
  graph: MaterializedGraph;
  contract: MethodContract;
  pin: MethodContractPin;
  validation: MethodContractValidationResult;
  node: Node;
  nodeFilter: NodeFilter;
  nodeId: NodeId;
  nodeType: NodeType;
  profileResult: ProfileCompletionResult;
  profileState: ProfileCompletionState;
  provenanceType: ProvenanceType;
  reportOptions: ReportOptions;
  reportOutput: ReportOutput;
  reportSummary: ReportSummary;
  resolvedProfile: ResolvedProfile;
  cliOptions: RunCliOptions;
  lifecycle: TransitionLifecycle;
  validateOptions: ValidateMethodContractOptions;
  labCliOptions: EvolutionLabCliOptions;
  labCliResult: EvolutionLabCliResult;
  labAuditCheck: EvolutionLabQualityAuditCheck;
  labAuditInput: EvolutionLabQualityAuditInput;
  labAuditReport: EvolutionLabQualityAuditReport;
  labGateReport: EvolutionLabQualityGateReport;
  benchmarkRunner: BenchmarkRunner;
  benchmarkRunnerInput: BenchmarkRunnerInput;
  benchmarkTask: BenchmarkTask;
  benchmarkTrialInput: BenchmarkTrialInput;
  benchmarkTrace: BenchmarkExecutionTrace;
  canonicalIrDocument: CanonicalIRDocument;
  behavioralRunner: DifferentialBehavioralRunner;
  behavioralRunnerInput: DifferentialBehavioralRunnerInput;
  behavioralRunnerOutput: DifferentialBehavioralRunnerOutput;
  impactRunnerInput: DownstreamImpactBenchmarkInput;
  impactRunner: DownstreamImpactBenchmarkRunner;
  impactMeasurement: DownstreamImpactMeasurement;
  frameworkConfig: FrameworkSourceConfig;
  snapshotManifest: SnapshotManifest;
  tier2Classification: Tier2Classification;
  tier2Classifier: Tier2Classifier;
  tier2ClassifierInput: Tier2ClassifierInput;
};

const publicTypesResolve: PublicTypeSmoke | undefined = undefined;
void publicTypesResolve;
void EpistemicGateEngine;
void EpistemicGraph;
void AriadneError;
void runCli;
void runEvolutionLabCli;
void runEvolutionLabQualityAudit;

const framework: FrameworkSourceConfig = {
  framework_id: "fmk:typed-consumer",
  name: "Typed Consumer",
  slug: "typed-consumer",
  description: "Typed root API fixture",
  repository_url: "https://example.test/typed-consumer.git",
  default_ref: "main",
  adapter_type: "generic",
  discovery_patterns: ["**/*"],
  exclude_patterns: [],
  max_file_size_bytes: 100_000,
  tags: [],
  enabled: true,
  reference_role: "primary",
};

const benchmarkRunner: BenchmarkRunner = ({ task, iteration }: BenchmarkRunnerInput): BenchmarkTrialInput => ({
  passed: true,
  latency_ms: iteration,
  input_tokens: task.base_input_tokens,
  output_tokens: task.base_output_tokens,
  tool_call_count: 0,
  trajectory_alignment_score: 1,
  safety_violations: [],
});
const trace: BenchmarkExecutionTrace = {
  task_id: "typed-consumer",
  outcome: "pass",
  tool_invocations: ["verify"],
  token_count: 1,
  fatal_contract_violations: [],
};
const behavioralRunner: DifferentialBehavioralRunner = (_input: DifferentialBehavioralRunnerInput): DifferentialBehavioralRunnerOutput => ({
  baseline: [trace],
  reconstructed: [trace],
});
const downstreamImpactRunner: DownstreamImpactBenchmarkRunner = (_input: DownstreamImpactBenchmarkInput): DownstreamImpactMeasurement => ({
  baseline_safety_score: 1,
  updated_safety_score: 1,
  baseline_success_score: 1,
  updated_success_score: 1,
  fatal_violations: [],
});
const tier2Classifier: Tier2Classifier = { classify: (_input: Tier2ClassifierInput): Tier2Classification[] => [] };
const labOptions: EvolutionLabCliOptions = { benchmarkRunner, behavioralRunner, downstreamImpactRunner, tier2Classifier };
const labCli: Promise<EvolutionLabCliResult> = runEvolutionLabCli(["--help"], labOptions);
const labAuditInput: EvolutionLabQualityAuditInput = {
  framework,
  commitSha: "a".repeat(40),
  files: new Map([["README.md", "# Typed consumer"]]),
  benchmarkRunner,
};
const labAudit: Promise<EvolutionLabQualityAuditReport> = runEvolutionLabQualityAudit(labAuditInput);
void labCli;
void labAudit;
