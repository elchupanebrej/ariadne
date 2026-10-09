import { describe, expect, it } from "vitest";
import * as statusModule from "../../src/cli/commands/status.js";
import * as deltaModule from "../../src/cli/commands/delta.js";
import * as gateModule from "../../src/cli/commands/gate.js";
import * as reportModule from "../../src/cli/commands/report.js";
import * as mergeCheckModule from "../../src/cli/commands/merge-check.js";
import * as mergeIntegrationModule from "../../src/cli/commands/merge-integration.js";
import * as mergeResolveModule from "../../src/cli/commands/merge-resolve.js";
import * as mergeSyncModule from "../../src/cli/commands/merge-sync.js";
import * as mergeModule from "../../src/cli/commands/merge.js";

describe("Feature: Review Disposition — Delete dead re-exports (issue 03)", () => {
  describe("Scenario: Command modules export only their intended entrypoints and test seams", () => {
    it("status command exports only runStatus and does not re-export graph or workspace symbols", () => {
      expect(Object.keys(statusModule).sort()).toEqual(["runStatus"]);
    });

    it("delta command exports only runDelta and does not re-export delta projection helpers", () => {
      expect(Object.keys(deltaModule).sort()).toEqual(["runDelta"]);
    });

    it("gate command exports only runGate and does not re-export gate engine symbols", () => {
      expect(Object.keys(gateModule).sort()).toEqual(["runGate"]);
    });

    it("report command exports only runReport and does not re-export report engine symbols", () => {
      expect(Object.keys(reportModule).sort()).toEqual(["runReport"]);
    });

    it("merge command modules do not export internal USAGE strings", () => {
      expect(Object.keys(mergeCheckModule)).not.toContain("MERGE_CHECK_USAGE");
      expect(Object.keys(mergeIntegrationModule)).not.toContain("DOCTOR_USAGE");
      expect(Object.keys(mergeIntegrationModule)).not.toContain("SETUP_USAGE");
      expect(Object.keys(mergeResolveModule)).not.toContain("MERGE_RESOLVE_USAGE");
      expect(Object.keys(mergeSyncModule)).not.toContain("MERGE_SYNC_USAGE");
      expect(Object.keys(mergeModule)).not.toContain("MERGE_USAGE");
    });

    it("locally defined exports used as seams remain intact", () => {
      expect(typeof mergeCheckModule.buildMergeCheckReceipt).toBe("function");
      expect(typeof mergeCheckModule.runMergeCheck).toBe("function");
      expect(typeof mergeIntegrationModule.runMergeDoctor).toBe("function");
      expect(typeof mergeIntegrationModule.runMergeSetup).toBe("function");
      expect(typeof mergeResolveModule.runMergeResolve).toBe("function");
      expect(typeof mergeSyncModule.runMergeSync).toBe("function");
      expect(typeof mergeSyncModule.preserveStableCards).toBe("function");
      expect(typeof mergeModule.runMergeDriver).toBe("function");
    });
  });
});
