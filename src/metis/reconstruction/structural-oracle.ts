import { createHash } from "node:crypto";
import { z } from "zod";
import { sliceSourceFile } from "../extraction/pipeline.js";
import { CanonicalIRDocumentSchema, type CanonicalIRDocument } from "../metamodel/schema.js";
import {
  ReconstructionPackageSchema,
  type ReconstructionPackage,
  type ReconstructedFile,
} from "./reconstructors.js";

export const StructuralFidelityMetricsSchema = z.object({
  schema_conformance: z.boolean(),
  connection_integrity: z.boolean(),
  total_components: z.number().int().nonnegative(),
  assigned_components: z.number().int().nonnegative(),
  orphan_component_ids: z.array(z.string()),
  invalid_relationship_ids: z.array(z.string()),
  total_remainder_slices: z.number().int().nonnegative(),
  retained_remainder_slices: z.number().int().nonnegative(),
  remainder_retention_score: z.number().min(0).max(1),
});

export const StructuralFidelityReportSchema = z.object({
  framework_id: z.string().min(1),
  target_format: z.enum(["native", "portable-skills"]).optional(),
  verdict: z.enum(["PASS", "FAIL"]),
  metrics: StructuralFidelityMetricsSchema,
  schema_errors: z.array(z.string()),
  missing_remainder_ids: z.array(z.string()),
  corrupted_remainder_ids: z.array(z.string()),
  violations: z.array(z.string()),
  verified_at: z.string().datetime({ offset: true }),
});

export type StructuralFidelityMetrics = z.infer<typeof StructuralFidelityMetricsSchema>;
export type StructuralFidelityReport = z.infer<typeof StructuralFidelityReportSchema>;

/** Tier 1 static oracle: validates the IR, reconstructed files, graph references, and remainder coverage. */
export class StructuralFidelityOracle {
  verify(inputDocument: unknown, inputPackage: unknown): StructuralFidelityReport {
    return verifyStructuralFidelity(inputDocument, inputPackage);
  }
}

export function verifyStructuralFidelity(
  inputDocument: unknown,
  inputPackage: unknown,
): StructuralFidelityReport {
  const documentResult = CanonicalIRDocumentSchema.safeParse(inputDocument);
  const packageResult = ReconstructionPackageSchema.safeParse(inputPackage);
  const schemaErrors: string[] = [];
  if (!documentResult.success) schemaErrors.push(...documentResult.error.issues.map((issue) => `IR: ${issue.message}`));
  if (!packageResult.success) schemaErrors.push(...packageResult.error.issues.map((issue) => `package: ${issue.message}`));

  const document = documentResult.success ? documentResult.data : undefined;
  const reconstructed = packageResult.success ? packageResult.data : undefined;
  if (document && reconstructed) {
    if (reconstructed.framework_id !== document.framework.id) schemaErrors.push("Reconstruction framework_id does not match the Canonical IR document");
    if (reconstructed.commit_sha !== document.framework_version.commit_sha) schemaErrors.push("Reconstruction commit_sha does not match the Canonical IR document");
    if (reconstructed.total_bytes !== reconstructed.files.reduce((sum, file) => sum + file.byte_length, 0)) {
      schemaErrors.push("Reconstruction total_bytes does not match its files");
    }
    validateTargetFiles(reconstructed.files, reconstructed.target_format, schemaErrors);
  }

  const fileEntries = reconstructed?.files ?? [];
  const orphanComponentIds = document
    ? document.component_definitions
      .filter((component) => !componentIsReconstructed(component, fileEntries, reconstructed?.target_format))
      .map((component) => component.id)
    : [];
  const invalidRelationshipIds = document ? findInvalidRelationships(document) : [];
  const missingRemainderIds: string[] = [];
  const corruptedRemainderIds: string[] = [];
  const remainders = document?.remainder.slices ?? [];
  let retainedRemainders = 0;

  for (const slice of remainders) {
    const associatedFiles = fileEntries.filter((file) => file.remainder_slice_ids.includes(slice.id));
    if (associatedFiles.length === 0) {
      missingRemainderIds.push(slice.id);
      continue;
    }
    if (associatedFiles.length !== 1 || !associatedFiles.some((file) => hasExactRemainder(file, slice.raw_content))) {
      corruptedRemainderIds.push(slice.id);
      continue;
    }
    if (reconstructed?.target_format === "native" && associatedFiles[0]?.path !== slice.source_reference.file_path) {
      corruptedRemainderIds.push(slice.id);
      continue;
    }
    retainedRemainders += 1;
  }

  const remainderScore = remainders.length === 0 ? 1 : retainedRemainders / remainders.length;
  const schemaConformance = schemaErrors.length === 0;
  const connectionIntegrity = document !== undefined && invalidRelationshipIds.length === 0;
  const violations = [
    ...schemaErrors,
    ...(orphanComponentIds.length > 0 ? [`${orphanComponentIds.length} component definition(s) have no runnable artifact`] : []),
    ...(invalidRelationshipIds.length > 0 ? [`${invalidRelationshipIds.length} relationship(s) have invalid endpoints`] : []),
    ...(missingRemainderIds.length > 0 ? [`${missingRemainderIds.length} remainder slice(s) are missing`] : []),
    ...(corruptedRemainderIds.length > 0 ? [`${corruptedRemainderIds.length} remainder slice(s) are corrupted, duplicated, or attached to the wrong source file`] : []),
  ];
  const report: StructuralFidelityReport = {
    framework_id: document?.framework.id ?? "unknown",
    ...(reconstructed ? { target_format: reconstructed.target_format } : {}),
    verdict: violations.length === 0 ? "PASS" : "FAIL",
    metrics: {
      schema_conformance: schemaConformance,
      connection_integrity: connectionIntegrity,
      total_components: document?.component_definitions.length ?? 0,
      assigned_components: (document?.component_definitions.length ?? 0) - orphanComponentIds.length,
      orphan_component_ids: orphanComponentIds,
      invalid_relationship_ids: invalidRelationshipIds,
      total_remainder_slices: remainders.length,
      retained_remainder_slices: retainedRemainders,
      remainder_retention_score: remainderScore,
    },
    schema_errors: schemaErrors,
    missing_remainder_ids: missingRemainderIds,
    corrupted_remainder_ids: corruptedRemainderIds,
    violations,
    verified_at: new Date().toISOString(),
  };
  return StructuralFidelityReportSchema.parse(report);
}

function validateTargetFiles(
  files: readonly ReconstructedFile[],
  targetFormat: ReconstructionPackage["target_format"],
  errors: string[],
): void {
  const paths = new Set<string>();
  for (const file of files) {
    if (paths.has(file.path)) errors.push(`Duplicate reconstructed file path '${file.path}'`);
    paths.add(file.path);
    let bytes: Buffer;
    if (file.content_encoding === "base64") {
      bytes = Buffer.from(file.content, "base64");
      if (bytes.toString("base64") !== file.content) errors.push(`File '${file.path}' is not canonical base64`);
    } else {
      bytes = Buffer.from(file.content, "utf8");
    }
    if (bytes.byteLength !== file.byte_length) errors.push(`File '${file.path}' byte_length does not match its content`);
    if (sha256(bytes) !== file.content_hash) errors.push(`File '${file.path}' content_hash does not match its content`);
    if (file.path.endsWith(".json")) {
      if (file.content_encoding !== "utf8") errors.push(`JSON file '${file.path}' must be UTF-8 encoded`);
      else {
        try { JSON.parse(file.content); }
        catch { errors.push(`JSON file '${file.path}' is not valid JSON`); }
      }
    }
    if (targetFormat === "portable-skills") {
      if (file.path.endsWith("/SKILL.md") && !hasPortableFrontmatter(file.content)) {
        errors.push(`Portable skill '${file.path}' is missing required YAML frontmatter fields`);
      }
      if (file.path.endsWith(".sh") && (!file.executable || !file.content.startsWith("#!/bin/sh\n"))) {
        errors.push(`Portable script '${file.path}' must be executable and start with a POSIX shell shebang`);
      }
      if (!file.path.startsWith(".agents/skills/")) errors.push(`Portable artifact '${file.path}' is outside .agents/skills/`);
    }
  }
  if (files.length === 0) errors.push("Reconstruction package must contain at least one file");
  if (targetFormat === "portable-skills" && !files.some((file) => file.path.endsWith("/SKILL.md"))) {
    errors.push("Portable reconstruction must contain at least one SKILL.md file");
  }
}

function hasPortableFrontmatter(content: string): boolean {
  if (!content.startsWith("---\n")) return false;
  const end = content.indexOf("\n---\n", 4);
  if (end < 0) return false;
  const frontmatter = content.slice(4, end);
  const requiredKeys = ["name", "description", "version", "tools", "compatibility", "source_framework", "canonical_basis_dimensions", "portable_schema_version"];
  return requiredKeys.every((key) => new RegExp(`^${key}:`, "m").test(frontmatter)) &&
    /^portable_schema_version:\s*["']?1\.0\.0["']?\s*$/m.test(frontmatter) &&
    /^name:\s*.+$/m.test(frontmatter) && /^description:\s*.+$/m.test(frontmatter);
}

function hasExactRemainder(file: ReconstructedFile, rawContent: string): boolean {
  if (file.content_encoding === "utf8") return file.content.includes(rawContent);
  return file.content === rawContent;
}

function componentIsReconstructed(
  component: CanonicalIRDocument["component_definitions"][number],
  files: readonly ReconstructedFile[],
  targetFormat: ReconstructionPackage["target_format"] | undefined,
): boolean {
  const candidates = files.filter((file) => file.component_ids.includes(component.id));
  if (targetFormat === "native") {
    const sourceFile = candidates.find((file) => file.path === component.provenance.file_path);
    if (!sourceFile) return false;
    try {
      const bytes = sourceFile.content_encoding === "base64"
        ? Buffer.from(sourceFile.content, "base64")
        : Buffer.from(sourceFile.content, "utf8");
      const text = bytes.toString("utf8");
      if (!Buffer.from(text, "utf8").equals(bytes)) return false;
      const range = component.provenance.line_range;
      return sliceSourceFile(text, sourceFile.path, range.start, range.end).content_hash === component.provenance.content_hash;
    } catch {
      return false;
    }
  }
  return candidates.some((file) => file.content_encoding === "utf8" && file.content.includes(component.id));
}

function findInvalidRelationships(document: CanonicalIRDocument): string[] {
  const entityIds = new Set<string>([
    document.framework.id,
    document.framework_version.id,
    ...document.skills.map((entity) => entity.id),
    ...document.skill_versions.map((entity) => entity.id),
    ...document.component_definitions.map((entity) => entity.id),
    ...document.component_instances.map((entity) => entity.id),
    ...document.artifact_definitions.map((entity) => entity.id),
    ...document.workflow_definitions.map((entity) => entity.id),
    ...document.extraction_claims.map((entity) => entity.id),
    ...(document.reconstructions ?? []).map((entity) => entity.id),
    ...(document.evaluations ?? []).map((entity) => entity.id),
    ...(document.lineage_events ?? []).map((entity) => entity.id),
  ]);
  return document.relationships
    .filter((relationship) => !entityIds.has(relationship.source_id) || !entityIds.has(relationship.target_id))
    .map((relationship) => relationship.id);
}

function sha256(content: string | Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}
