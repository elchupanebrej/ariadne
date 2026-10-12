import { describe, it, expect } from "vitest";
import {
  STAGE2_SCHEMA_VERSION,
  STAGE2_ACCEPTANCE_DEFAULTS,
  MATTPOCOCK_SKILLS_SNAPSHOT,
  BACKNOTPROP_PSTACK_SNAPSHOT,
  decomposeMattPocockSkills,
  decomposePstack,
  calculateStage2Metrics,
  auditFrameworkDecomposition,
  verifyAllProvenanceSlices,
  calculateDependencyRecovery,
  createSnapshotFile,
  Stage2MetricReportSchema,
  Stage2AcceptanceAuditSchema,
  ReferenceFrameworkSnapshotSchema,
} from "./06-reference-framework-decomposition-schemas.js";
import {
  CanonicalIRDocumentSchema,
  type CanonicalIRDocument,
} from "./02-metamodel-and-basis-schemas.js";

describe("Universal Agent Harness - Reference Framework Decomposition & Provenance (Stage 2)", () => {
  // ==========================================================================
  // 1. Snapshot Models & Manifest Validation
  // ==========================================================================

  describe("1. Reference Framework Snapshots & Manifests", () => {
    it("validates mattpocock/skills snapshot schema and file integrity", () => {
      const parsed = ReferenceFrameworkSnapshotSchema.parse(MATTPOCOCK_SKILLS_SNAPSHOT);
      expect(parsed.framework_id).toBe("fmk:mattpocock-skills");
      expect(parsed.framework_slug).toBe("mattpocock-skills");
      expect(parsed.pinned_commit_sha).toBe("d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5");
      expect(Object.keys(parsed.files).length).toBe(5);
      expect(parsed.declared_dependencies.length).toBe(6);

      // Verify SHA-256 integrity for every file entry
      for (const [path, file] of Object.entries(parsed.files)) {
        expect(file.file_path).toBe(path);
        expect(file.content_hash).toMatch(/^[a-f0-9]{64}$/);
        expect(file.byte_length).toBeGreaterThan(0);
      }
    });

    it("validates backnotprop/pstack snapshot schema and file integrity", () => {
      const parsed = ReferenceFrameworkSnapshotSchema.parse(BACKNOTPROP_PSTACK_SNAPSHOT);
      expect(parsed.framework_id).toBe("fmk:backnotprop-pstack");
      expect(parsed.framework_slug).toBe("backnotprop-pstack");
      expect(parsed.pinned_commit_sha).toBe("1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b");
      expect(Object.keys(parsed.files).length).toBe(5);
      expect(parsed.declared_dependencies.length).toBe(7);

      for (const [path, file] of Object.entries(parsed.files)) {
        expect(file.file_path).toBe(path);
        expect(file.content_hash).toMatch(/^[a-f0-9]{64}$/);
        expect(file.byte_length).toBeGreaterThan(0);
      }
    });
  });

  // ==========================================================================
  // 2. Decomposition of mattpocock/skills Snapshot
  // ==========================================================================

  describe("2. Decomposition of mattpocock/skills Snapshot", () => {
    let doc: CanonicalIRDocument;

    it("executes deterministic decomposition into a valid Canonical IR Document", () => {
      doc = decomposeMattPocockSkills(MATTPOCOCK_SKILLS_SNAPSHOT);
      const validated = CanonicalIRDocumentSchema.parse(doc);
      expect(validated.framework.id).toBe("fmk:mattpocock-skills");
      expect(validated.framework_version.commit_sha).toBe(MATTPOCOCK_SKILLS_SNAPSHOT.pinned_commit_sha);
      expect(validated.component_definitions.length).toBeGreaterThanOrEqual(8);
      expect(validated.relationships.length).toBeGreaterThanOrEqual(5);
    });

    it("extracts all required Canonical Basis dimensions (B1–B9)", () => {
      doc = decomposeMattPocockSkills(MATTPOCOCK_SKILLS_SNAPSHOT);
      const dimensions = new Set(doc.component_definitions.map((c) => c.dimension));

      expect(dimensions.has("Contracts")).toBe(true);
      expect(dimensions.has("Operations")).toBe(true);
      expect(dimensions.has("Workflows")).toBe(true);
      expect(dimensions.has("Traits")).toBe(true);
      expect(dimensions.has("Policies")).toBe(true);
      expect(dimensions.has("Artifacts")).toBe(true);
      expect(dimensions.has("State")).toBe(true);
      expect(dimensions.has("Adapters")).toBe(true);
      expect(dimensions.has("Verification")).toBe(true);
    });

    it("verifies typed relationship topology and semantics", () => {
      doc = decomposeMattPocockSkills(MATTPOCOCK_SKILLS_SNAPSHOT);
      const kinds = new Set(doc.relationships.map((r) => r.kind));

      expect(kinds.has("constrains")).toBe(true);
      expect(kinds.has("invokes")).toBe(true);
      expect(kinds.has("verifies")).toBe(true);
      expect(kinds.has("consumes")).toBe(true);

      // Verify no self-loops
      for (const rel of doc.relationships) {
        expect(rel.source_id).not.toBe(rel.target_id);
      }
    });

    it("recovers 100% of declared dependencies in mattpocock/skills", () => {
      doc = decomposeMattPocockSkills(MATTPOCOCK_SKILLS_SNAPSHOT);
      const depRecovery = calculateDependencyRecovery(doc, MATTPOCOCK_SKILLS_SNAPSHOT);

      expect(depRecovery.declared).toBe(6);
      expect(depRecovery.recovered).toBe(6);
      expect(depRecovery.ratio).toBe(1.0);
      expect(depRecovery.missing).toEqual([]);
    });

    it("verifies cryptographic source provenance for all extracted components and remainders", () => {
      doc = decomposeMattPocockSkills(MATTPOCOCK_SKILLS_SNAPSHOT);
      const provAudit = verifyAllProvenanceSlices(doc, MATTPOCOCK_SKILLS_SNAPSHOT);

      expect(provAudit.valid).toBe(provAudit.total);
      expect(provAudit.score).toBe(1.0);
      expect(provAudit.failures).toEqual([]);
    });
  });

  // ==========================================================================
  // 3. Decomposition of backnotprop/pstack Snapshot
  // ==========================================================================

  describe("3. Decomposition of backnotprop/pstack Snapshot", () => {
    let doc: CanonicalIRDocument;

    it("executes deterministic decomposition into a valid Canonical IR Document", () => {
      doc = decomposePstack(BACKNOTPROP_PSTACK_SNAPSHOT);
      const validated = CanonicalIRDocumentSchema.parse(doc);
      expect(validated.framework.id).toBe("fmk:backnotprop-pstack");
      expect(validated.framework_version.commit_sha).toBe(BACKNOTPROP_PSTACK_SNAPSHOT.pinned_commit_sha);
      expect(validated.component_definitions.length).toBeGreaterThanOrEqual(8);
      expect(validated.relationships.length).toBeGreaterThanOrEqual(7);
    });

    it("extracts multi-agent routing, roles, playbooks, and decision logs across B1–B9", () => {
      doc = decomposePstack(BACKNOTPROP_PSTACK_SNAPSHOT);
      const dimensions = new Set(doc.component_definitions.map((c) => c.dimension));

      expect(dimensions.has("Contracts")).toBe(true); // show-me-your-work TSV contract
      expect(dimensions.has("Operations")).toBe(true); // blast radius compute
      expect(dimensions.has("Workflows")).toBe(true); // poteto-mode router
      expect(dimensions.has("Traits")).toBe(true); // architect role persona
      expect(dimensions.has("Policies")).toBe(true); // decision & blast mandates
      expect(dimensions.has("Artifacts")).toBe(true); // decision-log.tsv
      expect(dimensions.has("State")).toBe(true); // playbook registry state
      expect(dimensions.has("Adapters")).toBe(true); // Cursor and Claude Code adapters
      expect(dimensions.has("Verification")).toBe(true); // blast radius oracle
    });

    it("verifies multi-agent relationship orchestration semantics", () => {
      doc = decomposePstack(BACKNOTPROP_PSTACK_SNAPSHOT);

      // Verify composes: poteto-mode router composes architect role
      const compRel = doc.relationships.find((r) => r.kind === "composes");
      expect(compRel).toBeDefined();
      expect(compRel?.source_id).toContain("poteto-mode");
      expect(compRel?.target_id).toContain("architect");

      // Verify produces: router produces decision-log.tsv
      const prodRel = doc.relationships.find((r) => r.kind === "produces");
      expect(prodRel).toBeDefined();
      expect(prodRel?.target_id).toContain("decision-log-tsv");

      // Verify depends_on: router depends_on Cursor/Claude Code adapters
      const depRel = doc.relationships.find((r) => r.kind === "depends_on");
      expect(depRel).toBeDefined();
      expect(depRel?.target_id).toContain("cursor-and-claude-adapters");
    });

    it("recovers 100% of declared dependencies in backnotprop/pstack", () => {
      doc = decomposePstack(BACKNOTPROP_PSTACK_SNAPSHOT);
      const depRecovery = calculateDependencyRecovery(doc, BACKNOTPROP_PSTACK_SNAPSHOT);

      expect(depRecovery.declared).toBe(7);
      expect(depRecovery.recovered).toBe(7);
      expect(depRecovery.ratio).toBe(1.0);
      expect(depRecovery.missing).toEqual([]);
    });

    it("verifies cryptographic source provenance for all pstack components and remainders", () => {
      doc = decomposePstack(BACKNOTPROP_PSTACK_SNAPSHOT);
      const provAudit = verifyAllProvenanceSlices(doc, BACKNOTPROP_PSTACK_SNAPSHOT);

      expect(provAudit.valid).toBe(provAudit.total);
      expect(provAudit.score).toBe(1.0);
      expect(provAudit.failures).toEqual([]);
    });
  });

  // ==========================================================================
  // 4. Metric Reports & Conservation Proofs
  // ==========================================================================

  describe("4. Metric Reports & Lossless Remainder Conservation", () => {
    it("generates compliant Stage 2 Metric Report for mattpocock/skills", () => {
      const doc = decomposeMattPocockSkills(MATTPOCOCK_SKILLS_SNAPSHOT);
      const report = calculateStage2Metrics(doc, MATTPOCOCK_SKILLS_SNAPSHOT);
      const validated = Stage2MetricReportSchema.parse(report);

      expect(validated.framework_slug).toBe("mattpocock-skills");
      expect(validated.conservation_verified).toBe(true);
      expect(validated.total_source_bytes).toBe(validated.normalized_bytes + validated.unnormalized_bytes);
      expect(validated.unnormalized_remainder_ratio).toBeLessThanOrEqual(0.15);
      expect(validated.normative_coverage_ratio).toBeGreaterThanOrEqual(0.85);
      expect(validated.provenance_integrity_score).toBe(1.0);
      expect(validated.dependency_recovery_completeness).toBe(1.0);
    });

    it("generates compliant Stage 2 Metric Report for backnotprop/pstack", () => {
      const doc = decomposePstack(BACKNOTPROP_PSTACK_SNAPSHOT);
      const report = calculateStage2Metrics(doc, BACKNOTPROP_PSTACK_SNAPSHOT);
      const validated = Stage2MetricReportSchema.parse(report);

      expect(validated.framework_slug).toBe("backnotprop-pstack");
      expect(validated.conservation_verified).toBe(true);
      expect(validated.total_source_bytes).toBe(validated.normalized_bytes + validated.unnormalized_bytes);
      expect(validated.unnormalized_remainder_ratio).toBeLessThanOrEqual(0.15);
      expect(validated.normative_coverage_ratio).toBeGreaterThanOrEqual(0.85);
      expect(validated.provenance_integrity_score).toBe(1.0);
      expect(validated.dependency_recovery_completeness).toBe(1.0);
    });

    it("verifies byte conservation across every individual file report", () => {
      const doc = decomposeMattPocockSkills(MATTPOCOCK_SKILLS_SNAPSHOT);
      const report = calculateStage2Metrics(doc, MATTPOCOCK_SKILLS_SNAPSHOT);

      for (const fileRep of report.file_reports) {
        expect(fileRep.conservation_verified).toBe(true);
        expect(fileRep.total_lines).toBe(fileRep.mapped_lines_count + fileRep.remainder_lines_count);
        expect(fileRep.total_bytes).toBe(fileRep.mapped_bytes + fileRep.remainder_bytes);
      }
    });
  });

  // ==========================================================================
  // 5. Stage 2 Acceptance Gate Oracles & Quality Audits
  // ==========================================================================

  describe("5. Stage 2 Acceptance Gate Oracles & Quality Audits", () => {
    it("passes Stage 2 acceptance audit for mattpocock/skills with default thresholds", () => {
      const doc = decomposeMattPocockSkills(MATTPOCOCK_SKILLS_SNAPSHOT);
      const audit = auditFrameworkDecomposition(doc, MATTPOCOCK_SKILLS_SNAPSHOT, {
        require_all_basis_dimensions_present: true,
      });
      const validated = Stage2AcceptanceAuditSchema.parse(audit);

      expect(validated.verdict).toBe("PASS");
      expect(validated.violations).toEqual([]);
      expect(validated.audit_checks.every((c) => c.passed)).toBe(true);
    });

    it("passes Stage 2 acceptance audit for backnotprop/pstack with default thresholds", () => {
      const doc = decomposePstack(BACKNOTPROP_PSTACK_SNAPSHOT);
      const audit = auditFrameworkDecomposition(doc, BACKNOTPROP_PSTACK_SNAPSHOT, {
        require_all_basis_dimensions_present: true,
      });
      const validated = Stage2AcceptanceAuditSchema.parse(audit);

      expect(validated.verdict).toBe("PASS");
      expect(validated.violations).toEqual([]);
      expect(validated.audit_checks.every((c) => c.passed)).toBe(true);
    });

    it("fails acceptance audit when unnormalized remainder ratio threshold is violated", () => {
      const doc = decomposeMattPocockSkills(MATTPOCOCK_SKILLS_SNAPSHOT);
      // Impose an impossibly strict 0% remainder threshold
      const audit = auditFrameworkDecomposition(doc, MATTPOCOCK_SKILLS_SNAPSHOT, {
        max_unnormalized_remainder_ratio: 0.0001,
      });

      expect(audit.verdict).toBe("FAIL");
      expect(audit.violations.length).toBeGreaterThan(0);
      expect(audit.violations[0]).toContain("exceeds maximum allowable");
    });

    it("fails acceptance audit when cryptographic provenance slice hash is corrupted", () => {
      const doc = decomposeMattPocockSkills(MATTPOCOCK_SKILLS_SNAPSHOT);
      // Mutate snapshot content to induce hash mismatch
      const corruptedSnapshot = {
        ...MATTPOCOCK_SKILLS_SNAPSHOT,
        files: {
          ...MATTPOCOCK_SKILLS_SNAPSHOT.files,
          "skills/engineering/tdd/SKILL.md": {
            ...MATTPOCOCK_SKILLS_SNAPSHOT.files["skills/engineering/tdd/SKILL.md"],
            content: "CORRUPTED CONTENT HEADER\n" + MATTPOCOCK_SKILLS_SNAPSHOT.files["skills/engineering/tdd/SKILL.md"].content,
          },
        },
      };

      const audit = auditFrameworkDecomposition(doc, corruptedSnapshot);
      expect(audit.verdict).toBe("FAIL");
      expect(audit.violations.some((v) => v.includes("Provenance integrity score"))).toBe(true);
    });

    it("fails acceptance audit when declared dependency is unmapped", () => {
      const doc = decomposeMattPocockSkills(MATTPOCOCK_SKILLS_SNAPSHOT);
      // Inject an unmapped foreign dependency
      const unmappedSnapshot = {
        ...MATTPOCOCK_SKILLS_SNAPSHOT,
        declared_dependencies: [
          ...MATTPOCOCK_SKILLS_SNAPSHOT.declared_dependencies,
          {
            name: "unmapped-mystery-package",
            version_or_constraint: "9.9.9",
            source_file: "package.json",
            dependency_type: "package" as const,
          },
        ],
      };

      const audit = auditFrameworkDecomposition(doc, unmappedSnapshot);
      expect(audit.verdict).toBe("FAIL");
      expect(audit.violations.some((v) => v.includes("Dependency recovery completeness"))).toBe(true);
    });
  });
});
