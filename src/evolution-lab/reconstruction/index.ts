export {
  COMMAND_ARCHETYPES,
  CommandArchetypeSchema,
  CommandParameterBindingSchema,
  CommandProjectionEntrySchema,
  CommandProjectionTableSchema,
  ProteusDispatchResultSchema,
  DEFAULT_COMMAND_PROJECTIONS,
  createDefaultCommandProjectionTable,
  type CommandArchetype,
  type CommandParameterBinding,
  type CommandProjectionEntry,
  type CommandProjectionTable,
  type ProteusDispatchResult,
} from "./proteus-schema.js";

export {
  AmbiguousContextError,
  DaedalusContextInferer,
  type GitRunner,
  type HitLPromptCallback,
  type ContextInfererOptions,
} from "./context-inferer.js";

export {
  CONTEXT_POINTER_TOKEN_SAVINGS,
  BASE_FACADE_PROMPT_SAVINGS,
  estimatePromptTokensSaved,
  lookupCommand,
  runProteusDispatch,
  generateVirtualCommandFacade,
  type ProteusDispatchInvocation,
  type ProteusDispatchContext,
} from "./proteus-dispatcher.js";

export {
  MacroWorkflowTransitionSchema,
  MacroWorkflowDefinitionSchema,
  FEATURE_DELIVERY_PIPELINE,
  CRITICAL_BUGFIX_PIPELINE,
  STANDARD_MACRO_WORKFLOWS,
  renderMacroWorkflow,
  emitDefaultMacroWorkflows,
  type MacroWorkflowTransition,
  type MacroWorkflowDefinition,
} from "./workflows.js";

export {
  SNAPSHOT_RECONSTRUCTION_VERSION,
  SnapshotReconstructionFileSchema,
  SnapshotReconstructionUnitSchema,
  SnapshotReconstructionIntegritySchema,
  SnapshotReconstructionManifestSchema,
  SnapshotReconstructionIntegrityError,
  reconstructFrameworkFromCoreAndExtensions,
  type SnapshotReconstructionFile,
  type SnapshotReconstructionUnit,
  type SnapshotReconstructionIntegrity,
  type SnapshotReconstructionManifest,
  type ReconstructFrameworkInput,
  type ReconstructFrameworkResult,
} from "./snapshot-reconstruction.js";

export {
  BehavioralFidelityMetricsSchema,
  BehavioralFidelityReportSchema,
  BenchmarkExecutionTraceSchema,
  DifferentialBehavioralOracle,
  compareDifferentialBehavior,
  type BenchmarkExecutionTrace,
  type BehavioralFidelityMetrics,
  type BehavioralFidelityReport,
  type DifferentialBehavioralRunner,
  type DifferentialBehavioralRunnerInput,
  type DifferentialBehavioralRunnerOutput,
} from "./behavioral-oracle.js";

export {
  StructuralFidelityMetricsSchema,
  StructuralFidelityReportSchema,
  type StructuralFidelityMetrics,
  type StructuralFidelityReport,
} from "./structural-oracle.js";

export {
  RECONSTRUCTOR_VERSION,
  type ReconstructionTargetFormat,
  type ReconstructedContentEncoding,
  type ReconstructedFile,
  type ReconstructionPackage,
} from "./reconstructors.js";

export {
  TRANSITION_CONDITIONS,
  TransitionConditionSchema,
  MASTER_PATH_GATE_KINDS,
  MasterPathGateKindSchema,
  GATE_APPLICABILITY,
  GateApplicabilitySchema,
  MasterPhaseGateSchema,
  MasterPhaseTransitionRuleSchema,
  MasterPhaseBypassRuleSchema,
  MasterPhaseDefinitionSchema,
  PhaseProvenanceDigestSchema,
  MasterThreadManifestSchema,
  MasterThreadManifestV3Schema,
  ThreadV3PhaseModeBindingSchema,
  ThreadV3PhaseSchema,
  ThreadV3TransitionSchema,
  ThreadV3BypassSchema,
  ThreadV3RecoverySchema,
  ThreadV3EvidenceSchema,
  ThreadV3AlternativeSchema,
  CandidatePhaseEvaluationSchema,
  DisplacementDecisionSchema,
  ReweaveThreadResultSchema,
  createDefaultMasterThreadManifest,
  type TransitionCondition,
  type MasterPathGateKind,
  type GateApplicability,
  type MasterPhaseGate,
  type MasterPhaseTransitionRule,
  type MasterPhaseBypassRule,
  type MasterPhaseDefinition,
  type PhaseProvenanceDigest,
  type MasterThreadManifest,
  type MasterThreadManifestV3,
  type ThreadV3Phase,
  type ThreadV3PhaseModeBinding,
  type CandidatePhaseEvaluation,
  type DisplacementDecision,
  type ReweaveThreadResult,
} from "./moirai-schema.js";

export {
  incrementManifestVersion,
  evaluateCandidateDisplacement,
  validateContractChainability,
  reweaveMasterThread,
  compileSelectedThread,
  type ReweaveThreadOptions,
} from "./moirai-engine.js";

