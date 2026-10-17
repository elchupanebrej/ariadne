export { FrameworkRegistry, createDefaultFrameworkRegistry } from "./registry/framework-registry.js";
export {
  EVOLUTION_LAB_QUALITY_GATES,
  runEvolutionLabQualityAudit,
  type EvolutionLabQualityAuditCheck,
  type EvolutionLabQualityAuditInput,
  type EvolutionLabQualityAuditReport,
  type EvolutionLabQualityGateReport,
} from "./audit.js";
export { REFERENCE_FRAMEWORKS } from "./registry/reference-frameworks.js";
export {
  FrameworkIdSchema,
  FrameworkRegistryConfigSchema,
  FrameworkSourceConfigSchema,
  GitCommitShaSchema,
  REGISTRY_SCHEMA_VERSION,
  type FrameworkRegistryConfig,
  type FrameworkSourceConfig,
} from "./registry/schema.js";
export {
  NormalizedRelativePathSchema,
  SnapshotFileRecordSchema,
  SnapshotManifestSchema,
  SNAPSHOT_MANIFEST_SCHEMA_VERSION,
  computeSnapshotMerkleRoot,
  type SnapshotFileRecord,
  type SnapshotManifest,
} from "./ingestion/manifest.js";
export {
  DEFAULT_HARNESS_LAB_DIR,
  resolveBareMirrorPath,
  resolveBasisAuditPath,
  resolveBasisReviewPath,
  resolveCoreDirectory,
  resolveCoreEvidencePath,
  resolveCoreJudgmentsPath,
  resolveEvidenceBundlePath,
  resolveEvidenceDirectory,
  resolveEvidenceManifestPath,
  resolveJudgmentsPath,
  resolveSnapshotDirectory,
  resolveSnapshotManifestPath,
  resolveSnapshotSourceTarPath,
} from "./ingestion/storage.js";
export {
  SnapshotSyncError,
  syncFrameworkSnapshot,
  type SnapshotSyncOptions,
  type SnapshotSyncResult,
} from "./ingestion/snapshot-ingestion.js";
export {
  SnapshotReadError,
  readVerifiedSnapshotFiles,
  readVerifiedSnapshotManifest,
  verifySnapshotManifest,
  type ExpectedSnapshotIdentity,
  type SnapshotReadFailureKind,
  type VerifiedSnapshotReadOptions,
  type VerifiedSnapshotReadResult,
} from "./ingestion/verified-read.js";
export {
  analyzeSnapshotArchive,
  analyzeSnapshotFiles,
  enrichCanonicalIRWithTier2,
  readSnapshotArchiveFiles,
  type AnalyzeSnapshotArchiveInput,
  type AnalyzeSnapshotFilesInput,
  type SnapshotDecompositionResult,
  type Tier2Classification,
  type Tier2Classifier,
  type Tier2ClassifierInput,
} from "./extraction/decomposition.js";
export {
  parseMarkdownAST,
  parseBashSyntaxAST,
  tokenizeBashSyntax,
  type MarkdownAstNode,
  type MarkdownPosition,
  type BashSyntaxAST,
  type BashSyntaxNode,
  type BashSyntaxRedirect,
  type BashSyntaxSimpleCommand,
  type BashSyntaxToken,
  type ParsedASTNode,
  type ParsedDocumentAST,
} from "./extraction/pipeline.js";
export { discoverUnits, DiscoveryManifestSchema, type DiscoveryManifest, type DiscoverUnitsInput } from "./extraction/discovery.js";
export {
  EVIDENCE_MANIFEST_VERSION,
  EvidenceBundleSchema,
  EvidenceChunkSchema,
  EvidenceManifestFileSchema,
  EvidenceManifestSchema,
  EvidenceManifestUnitSchema,
  EvidencePreparationError,
  PreservedRemainderSliceSchema,
  prepareEvidence,
  type EvidenceBundle,
  type EvidenceChunk,
  type EvidenceManifest,
  type EvidenceManifestFile,
  type PrepareEvidenceInput,
  type PrepareEvidenceResult,
  type PreservedRemainderSlice,
} from "./evidence/prepare.js";
export {
  JUDGMENTS_VERSION,
  JudgmentSubmissionError,
  JudgmentSubmissionFileSchema,
  PersistedJudgmentsSchema,
  SubmittedComponentJudgmentSchema,
  SubmittedRelationshipJudgmentSchema,
  describeDecompositionStatus,
  mergeSubmission,
  validateSubmission,
  type DecompositionStatus,
  type JudgmentSubmissionFile,
  type JudgmentVerdict,
  type PersistedJudgments,
  type SubmittedComponentJudgment,
  type SubmittedRelationshipJudgment,
} from "./evidence/submit.js";
export {
  runAllBenchmarkSuites,
  runBenchmarkSuite,
  verifyEvaluationExecutionTrace,
  type BenchmarkRunner,
  type BenchmarkRunnerInput,
  type RunBenchmarkSuiteOptions,
} from "./evaluation/engine.js";
export {
  EvaluationExecutionTracePayloadSchema,
  EvaluationExecutionTraceSchema,
  type EvaluationExecutionTrace,
  type EvaluationExecutionTracePayload,
} from "./evaluation/schemas.js";
export { getBenchmarkTasks, STANDARD_BENCHMARK_TASK_SUITES } from "./evaluation/catalog.js";
export {
  evaluateDownstreamImpact,
  evaluateDriftAndDownstreamImpact,
  type DownstreamImpactBenchmarkInput,
  type DownstreamImpactBenchmarkRunner,
  type RunDaemonOptions,
} from "./daemon/engine.js";
export {
  DownstreamImpactMeasurementSchema,
  DownstreamHybridEvaluationSchema,
  type DownstreamImpactMeasurement,
  type DownstreamHybridEvaluation,
} from "./daemon/schemas.js";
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
} from "./reconstruction/behavioral-oracle.js";
export { createSyntheticDriftFixtureCatalog, type SyntheticDriftFixture } from "./comparison/synthetic-fixtures.js";
export * from "./cli/index.js";
export {
  BASIS_AUDIT_VERSION,
  BasisAuditSubmissionError,
  BasisAuditSubmissionFileSchema,
  BasisComponentAssessmentSchema,
  BasisCoverageJudgmentSchema,
  describeBasisAuditStatus,
  mergeBasisAudit,
  PersistedBasisAuditSchema,
  validateBasisAudit,
  type BasisAuditStatus,
  type BasisAuditSubmissionFile,
  type BasisComponentAssessment,
  type BasisCoverageJudgment,
  type PersistedBasisAudit,
} from "./evidence/basis-audit.js";
export {
  CORE_CLASSIFICATION_VERSION,
  CoreClassificationSubmissionError,
  CoreClassificationSubmissionFileSchema,
  CoreEquivalenceJudgmentSchema,
  PersistedCoreClassificationSchema,
  SourceExtensionJudgmentSchema,
  describeCoreClassificationStatus,
  mergeCoreClassification,
  validateCoreClassification,
  type CoreClassificationStatus,
  type CoreClassificationSubmissionFile,
  type CoreComponentEntry,
  type CoreEquivalenceJudgment,
  type PersistedCoreClassification,
  type SourceExtensionEntry,
  type SourceExtensionJudgment,
} from "./evidence/core-classification.js";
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
} from "./reconstruction/snapshot-reconstruction.js";

