export { FrameworkRegistry, createDefaultFrameworkRegistry } from "./registry/framework-registry.js";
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
  analyzeSnapshotArchive,
  analyzeSnapshotFiles,
  readSnapshotArchiveFiles,
  type AnalyzeSnapshotArchiveInput,
  type AnalyzeSnapshotFilesInput,
  type SnapshotDecompositionResult,
} from "./extraction/decomposition.js";
export { discoverUnits, DiscoveryManifestSchema, type DiscoveryManifest, type DiscoverUnitsInput } from "./extraction/discovery.js";
export * from "./cli/index.js";
