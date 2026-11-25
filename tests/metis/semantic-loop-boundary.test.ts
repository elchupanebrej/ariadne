import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const cliDirectory = join(repoRoot, "src/metis/cli");

const PROVIDER_IMPORT = /from\s+["'](?:openai|@anthropic-ai\/[^"']+|@ai-sdk\/[^"']+|anthropic|langchain[^"']*|ollama|cohere-ai)["']/;
const PROVIDER_CLIENT = /\bnew\s+(?:OpenAI|Anthropic|ChatOpenAI)\b/;
const SECRET_ENV = /process\.env\.(?:[A-Z0-9_]*(?:API_KEY|TOKEN|SECRET)[A-Z0-9_]*)/;

/**
 * ADR-0031 / ticket 23: the semantic tool loop is agent-controlled. The CLI
 * prepares evidence, validates submissions, and persists judgments; it never
 * selects a provider, reads credentials, or calls a model itself.
 */
describe("semantic tool-loop boundary", () => {
  it("keeps every Metis CLI module free of provider SDKs, clients, and credentials", () => {
    const modules = readdirSync(cliDirectory).filter((entry) => entry.endsWith(".ts"));
    expect(modules.length).toBeGreaterThan(0);
    for (const module of modules) {
      const source = readFileSync(join(cliDirectory, module), "utf8");
      expect(source, module).not.toMatch(PROVIDER_IMPORT);
      expect(source, module).not.toMatch(PROVIDER_CLIENT);
      expect(source, module).not.toMatch(SECRET_ENV);
    }
  });
});
