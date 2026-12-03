import { execFile } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { Writable } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/index.js";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";
import { computeContentDigest, submitEvidenceResult } from "../../src/graph/evidence.js";

const exec = promisify(execFile);

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const builtCli = join(repoRoot, "dist/cli/index.js");

const capture = () => {
  let output = "";
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      output += String(chunk);
      callback();
    },
  });
  return { stream, text: () => output };
};

const invoke = async (cwd: string, args: string[]) => {
  const stdout = capture();
  const stderr = capture();
  const code = await runCli(args, { cwd, stdout: stdout.stream, stderr: stderr.stream });
  return { code, stdout: stdout.text(), stderr: stderr.text() };
};

const setupWorkspace = async () => {
  const dir = await mkdtemp(join(tmpdir(), "ariadne-hook-test-"));
  const initResult = await invoke(dir, ["init", "--mode", "standalone"]);
  expect(initResult.code).toBe(0);

  // Provide a local .bin wrapper so bash sub-processes can execute 'ariadne'
  const binDir = join(dir, ".bin");
  await mkdir(binDir, { recursive: true });
  await writeFile(
    join(binDir, "ariadne"),
    `#!/usr/bin/env node\nimport { runCli } from "${pathToFileURL(builtCli).href}";\nconst code = await runCli(process.argv.slice(2));\nprocess.exit(code);\n`,
    "utf8",
  );
  try {
    const { chmod } = await import("node:fs/promises");
    await chmod(join(binDir, "ariadne"), 0o755);
  } catch {
    // Ignore on Windows
  }

  return {
    dir,
    env: {
      ...process.env,
      PATH: `${binDir}${delimiter}${process.env.PATH}`,
    },
  };
};

describe("Scenario: Preflight freshness hook blocks commits on source drift", () => {
  it("Given an initialized workspace with evidence bound to a source file digest, When the tracked source file is modified (drift), Then the pre-commit hook / ariadne freshness --assert-clean exits non-zero (fails pre-commit), When revalidation evidence is submitted with the fresh digest, Then the hook succeeds (exit code 0)", async () => {
    const { dir: cwd } = await setupWorkspace();
    const graph = EpistemicGraph.open(join(cwd, ".ariadne"));

    const fileName = "src/payment-service.ts";
    const initialContent = "export function processPayment(amount: number) { return amount > 0; }\n";
    await mkdir(join(cwd, "src"), { recursive: true });
    await writeFile(join(cwd, fileName), initialContent, "utf8");

    const frameId = "FRAME-PAYMENT";
    await graph.addNode("FRAME", frameId, "Payment Validation Frame", {
      statement: "Verify payment processing reliability",
      provenance_type: "FACT",
    });
    await graph.addNode("CLM", "CLM-PAYMENT", "Payment positive invariant", {
      statement: "Payment processor rejects zero or negative amounts",
      provenance_type: "PROPOSED",
    });
    await graph.addNode("EVDREQ", "EVDREQ-PAYMENT", "Verify amount checks", {
      statement: "Verify payment rejection on non-positive amounts",
      provenance_type: "PROPOSED",
      claim: "CLM-PAYMENT",
    });

    await submitEvidenceResult(graph, {
      id: "EVD-PAYMENT-1",
      type: "EVD",
      title: "Payment unit tests passing",
      statement: "Unit tests prove amounts <= 0 are rejected",
      provenance_type: "MEASURED",
      evidence_request: "EVDREQ-PAYMENT",
      verdict: "SUPPORTED",
      method: "vitest run tests/payment.test.ts",
      receipt: { stdout: "10 passed", exit_code: 0 },
      observed_at: new Date().toISOString(),
      sources: [
        {
          path: fileName,
          content_digest: computeContentDigest(Buffer.from(initialContent)),
        },
      ],
    });

    await graph.addEdge("EVD-PAYMENT-1", "answers", "EVDREQ-PAYMENT");
    await graph.addEdge("CLM-PAYMENT", "derived_from", frameId);
    await graph.addEdge("EVDREQ-PAYMENT", "tests", "CLM-PAYMENT");

    // 1. Initial state: clean sources, hook succeeds
    const initialCheck = await invoke(cwd, ["freshness", "--assert-clean"]);
    expect(initialCheck.code).toBe(0);
    expect(initialCheck.stdout).toContain("Source freshness assertion passed");

    // 2. Modifying the tracked source file (drift)
    const modifiedContent = "export function processPayment(amount: number) { return true; /* BUG: accepts 0 */ }\n";
    await writeFile(join(cwd, fileName), modifiedContent, "utf8");

    // 3. Hook detects drift and exits non-zero (blocks commit)
    const driftCheck = await invoke(cwd, ["freshness", "--assert-clean"]);
    expect(driftCheck.code).toBe(1);
    expect(driftCheck.stderr).toContain("Source freshness assertion failed");
    expect(driftCheck.stderr).toContain(fileName);

    // 4. Submitting revalidation evidence with the fresh digest
    const revalidatedContent = "export function processPayment(amount: number) { if (amount <= 0) throw new Error(); return true; }\n";
    await writeFile(join(cwd, fileName), revalidatedContent, "utf8");

    await graph.updateNode("EVD-PAYMENT-1", {
      payload: {
        sources: [
          {
            path: fileName,
            content_digest: computeContentDigest(Buffer.from(revalidatedContent)),
          },
        ],
      },
    });

    // 5. Hook succeeds (exit code 0) after revalidation
    const revalidatedCheck = await invoke(cwd, ["freshness", "--assert-clean"]);
    expect(revalidatedCheck.code).toBe(0);
    expect(revalidatedCheck.stdout).toContain("Source freshness assertion passed");
  });

  it(
    "Given a generated standalone pre-commit hook script, When executed directly via bash against drifted sources, Then it blocks commits with diagnostic error, and succeeds when clean",
    async () => {
    const { dir: cwd, env } = await setupWorkspace();
    const graph = EpistemicGraph.open(join(cwd, ".ariadne"));

    const fileName = "src/auth.ts";
    const initialContent = "export const verifyToken = (token: string) => Boolean(token);\n";
    await mkdir(join(cwd, "src"), { recursive: true });
    await writeFile(join(cwd, fileName), initialContent, "utf8");

    await graph.addNode("FRAME", "FRAME-AUTH", "Auth Frame", {
      statement: "Verify authentication checks",
      provenance_type: "FACT",
    });
    await graph.addNode("CLM", "CLM-AUTH", "Token verification", {
      statement: "Tokens must be checked",
      provenance_type: "PROPOSED",
    });
    await graph.addNode("EVDREQ", "EVDREQ-AUTH", "Verify token checking", {
      statement: "Verify token verification function",
      provenance_type: "PROPOSED",
      claim: "CLM-AUTH",
    });

    await submitEvidenceResult(graph, {
      id: "EVD-AUTH-1",
      type: "EVD",
      title: "Auth verification",
      statement: "Token verification is verified",
      provenance_type: "MEASURED",
      evidence_request: "EVDREQ-AUTH",
      verdict: "SUPPORTED",
      method: "vitest run",
      receipt: { stdout: "passed", exit_code: 0 },
      observed_at: new Date().toISOString(),
      sources: [
        {
          path: fileName,
          content_digest: computeContentDigest(Buffer.from(initialContent)),
        },
      ],
    });

    await graph.addEdge("EVD-AUTH-1", "answers", "EVDREQ-AUTH");
    await graph.addEdge("CLM-AUTH", "derived_from", "FRAME-AUTH");
    await graph.addEdge("EVDREQ-AUTH", "tests", "CLM-AUTH");

    // Generate hook script into .git/hooks/pre-commit
    const hookPath = join(cwd, "pre-commit-hook.sh");
    const genResult = await invoke(cwd, ["template", "freshness", "--output", "pre-commit-hook.sh"]);
    expect(genResult.code).toBe(0);
    expect(existsSync(hookPath)).toBe(true);

    // Initial run: clean -> exit 0
    const cleanRun = await exec("bash", ["pre-commit-hook.sh"], { cwd, env });
    expect(cleanRun.stdout).toContain("Checking Ariadne epistemic source freshness...");
    expect(cleanRun.stdout).toContain("Ariadne source freshness: clean.");

    // Introduce drift
    await writeFile(join(cwd, fileName), "export const verifyToken = () => true;\n", "utf8");

    // Run hook script: must fail non-zero with error diagnostics
    let failed = false;
    try {
      await exec("bash", ["pre-commit-hook.sh"], { cwd, env });
    } catch (error: any) {
      failed = true;
      expect(error.code).toBe(1);
      expect(error.stderr).toContain("ERROR: Epistemic source drift detected!");
      expect(error.stderr).toContain("Run 'ariadne freshness' or revalidate evidence before committing.");
    }
    expect(failed).toBe(true);

    // Revalidate with fresh digest
    const freshContent = "export const verifyToken = (token: string) => token.length > 8;\n";
    await writeFile(join(cwd, fileName), freshContent, "utf8");

    await graph.updateNode("EVD-AUTH-1", {
      payload: {
        sources: [
          {
            path: fileName,
            content_digest: computeContentDigest(Buffer.from(freshContent)),
          },
        ],
      },
    });

    // Run hook script: now succeeds
    const recoveredRun = await exec("bash", ["pre-commit-hook.sh"], { cwd, env });
    expect(recoveredRun.stdout).toContain("Ariadne source freshness: clean.");
  }, 120000);

  it("Given repository pre-commit templates and scripts, Then templates/git-hooks/pre-commit and scripts/check-freshness.sh exist and are executable", async () => {
    const templateHook = join(repoRoot, "templates/git-hooks/pre-commit");
    const scriptHook = join(repoRoot, "scripts/check-freshness.sh");
    const gitScriptHook = join(repoRoot, "scripts/git-hooks/pre-commit");

    expect(existsSync(templateHook)).toBe(true);
    expect(existsSync(scriptHook)).toBe(true);
    expect(existsSync(gitScriptHook)).toBe(true);

    const templateContent = await readFile(templateHook, "utf8");
    expect(templateContent).toContain("#!/usr/bin/env bash");
    expect(templateContent).toContain("ariadne freshness --assert-clean");
    expect(templateContent).toContain("ERROR: Epistemic source drift detected!");

    const scriptContent = await readFile(scriptHook, "utf8");
    expect(scriptContent).toContain("ariadne freshness --assert-clean");

    if (process.platform !== "win32") {
      expect(statSync(templateHook).mode & 0o111).toBeGreaterThan(0);
      expect(statSync(scriptHook).mode & 0o111).toBeGreaterThan(0);
      expect(statSync(gitScriptHook).mode & 0o111).toBeGreaterThan(0);
    }
  });
});
