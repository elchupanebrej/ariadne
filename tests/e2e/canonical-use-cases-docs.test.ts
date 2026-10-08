import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

interface ParsedMermaidBlock {
  raw: string;
  diagramType: string;
  lines: string[];
}

/**
 * Validates Mermaid flowchart/graph syntax:
 * 1. Has non-empty content and declared diagram type (flowchart TD/LR, graph, etc.)
 * 2. Balanced structural delimiters (brackets, parens, braces, double quotes)
 * 3. Valid arrow links connecting identifiers
 * 4. Valid classDef and class directives
 * 5. Balanced subgraph / end pairs
 */
function validateMermaidBlock(block: string): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const lines = block
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("%%"));

  if (lines.length === 0) {
    errors.push("Mermaid block is empty");
    return { valid: false, errors };
  }

  // 1. Diagram type declaration
  const header = lines[0];
  const diagramTypeMatch = header.match(/^(flowchart|graph)\s+(TD|TB|BT|RL|LR)/);
  if (!diagramTypeMatch) {
    errors.push(`Invalid or missing Mermaid diagram header: "${header}"`);
  }

  // 2. Structural delimiter balance
  let openBrackets = 0;
  let openParens = 0;
  let openBraces = 0;
  let insideQuotes = false;
  let escaped = false;

  for (let i = 0; i < block.length; i++) {
    const char = block[i];

    if (escaped) {
      escaped = false;
      continue;
    }
    if (char === "\\") {
      escaped = true;
      continue;
    }

    if (char === '"') {
      insideQuotes = !insideQuotes;
      continue;
    }

    if (!insideQuotes) {
      if (char === "[") openBrackets++;
      else if (char === "]") openBrackets--;
      else if (char === "(") openParens++;
      else if (char === ")") openParens--;
      else if (char === "{") openBraces++;
      else if (char === "}") openBraces--;
    }
  }

  if (insideQuotes) errors.push("Unclosed double quote in Mermaid block");
  if (openBrackets !== 0) errors.push(`Unbalanced square brackets (diff: ${openBrackets})`);
  if (openParens !== 0) errors.push(`Unbalanced parentheses (diff: ${openParens})`);
  if (openBraces !== 0) errors.push(`Unbalanced curly braces (diff: ${openBraces})`);

  // 3. Subgraph matching
  let subgraphCount = 0;
  for (const line of lines) {
    if (/^subgraph\b/.test(line)) subgraphCount++;
    if (/^end\b/.test(line)) subgraphCount--;
  }
  if (subgraphCount !== 0) {
    errors.push(`Unbalanced subgraph declarations (diff: ${subgraphCount})`);
  }

  // 4. Line-by-line syntax check
  for (let idx = 1; idx < lines.length; idx++) {
    const line = lines[idx];

    // Allowed statement types:
    // - Subgraph statements: subgraph ..., end
    // - classDef statements: classDef <name> <styles>;
    // - class statements: class <nodes> <name>;
    // - Connections: NodeA --> NodeB, NodeA -.-> NodeB, NodeA ==> NodeB, etc.
    // - Standalone node definitions: ID["label"]
    const isClassDef = /^classDef\s+[A-Za-z0-9_-]+\s+[^;]+;?$/.test(line);
    const isClassAssign = /^class\s+[A-Za-z0-9_, -]+\s+[A-Za-z0-9_-]+;?$/.test(line);
    const isSubgraph = /^subgraph\b/.test(line) || /^end\b/.test(line);
    const isConnection = /(-->|-\.->|==>|---|--\s*".*?"\s*-->|-\.->\|.*?\||-->\|.*?\|)/.test(line);
    const isNodeDef = /^[A-Za-z0-9_-]+(\[.*\]|\(.*\)|{.*})/.test(line);

    if (!isClassDef && !isClassAssign && !isSubgraph && !isConnection && !isNodeDef) {
      errors.push(`Line ${idx + 1} has unrecognized syntax: "${line}"`);
    }
  }

  return { valid: errors.length === 0, errors };
}

describe("Scenario: Canonical Use-Cases Documentation Guide", () => {
  const rootDir = resolve(import.meta.dirname, "../..");
  const docsPath = resolve(rootDir, "docs/use-cases.md");
  const readmePath = resolve(rootDir, "README.md");

  it("Given the repository documentation, When inspecting docs/use-cases.md, Then all 5 canonical use cases are present with motivation, LLM blind spots, Mermaid diagrams, CLI walk-throughs, and human review checklists", async () => {
    const content = await readFile(docsPath, "utf8");
    expect(content.length).toBeGreaterThan(1000);

    // Verify Executive Summary & Matrix
    expect(content).toContain("Executive Summary & Selection Matrix");
    expect(content).toContain("Profile D (Dual Focus)");

    const useCases = [
      {
        id: "UC-01",
        name: "Root-Cause Diagnosis of Intermittent Concurrency Flakes",
        macroCommand: "ariadne template diagnose",
        nodeTypes: ["FRAME", "OBS", "HYP", "EVD", "CAN", "DEC"],
      },
      {
        id: "UC-02",
        name: "Architectural Contradiction Resolution via Separation Principles",
        macroCommand: "ariadne template contradict",
        nodeTypes: ["FRAME", "CTR", "TRF", "CAN", "VAL-SELECT", "DEC"],
      },
      {
        id: "UC-03",
        name: "Zero-Downtime State Evolution with Decommissioning Contracts",
        macroCommand: "ariadne template transition",
        nodeTypes: ["FRAME", "TRANS", "EVDREQ", "EVD", "DEC"],
      },
      {
        id: "UC-04",
        name: "Source-Bound Evidence Freshness & Invalidation in Branch Work",
        macroCommand: "ariadne template freshness",
        nodeTypes: ["EVD", "DEC"],
      },
      {
        id: "UC-05",
        name: "Pre-Commit Epistemic Quality Gate & False Rigor Defense",
        macroCommand: "ariadne gate strict-green",
        nodeTypes: ["CLM", "EVDREQ", "EVD"],
      },
    ];

    for (const uc of useCases) {
      // 1. Title & ID
      expect(content).toContain(uc.id);
      expect(content).toContain(uc.name);

      // 2. Motivation / Problem Context / Personas
      expect(content).toMatch(
        new RegExp(`${uc.id}[\\s\\S]*?Motivation, Problem Context & Personas`),
      );

      // 3. Raw LLM Blind Spots & Systemic Failure Modes
      expect(content).toMatch(
        new RegExp(`${uc.id}[\\s\\S]*?Raw LLM Blind Spots & Systemic Failure Modes`),
      );

      // 4. Epistemic Graph Model
      expect(content).toMatch(
        new RegExp(`${uc.id}[\\s\\S]*?Epistemic Graph Model`),
      );

      // 5. CLI Command Transcript & Macro/Ergonomic commands
      expect(content).toMatch(
        new RegExp(`${uc.id}[\\s\\S]*?Step-by-Step CLI Command Walkthrough`),
      );
      expect(content).toContain(uc.macroCommand);

      // 6. Human Review Checklist & Audit Surface
      expect(content).toMatch(
        new RegExp(`${uc.id}[\\s\\S]*?Human Review Checklist & Audit Surface`),
      );

      // 7. Target node types referenced
      for (const nodeType of uc.nodeTypes) {
        expect(content).toContain(nodeType);
      }
    }

    // Verify key ergonomic additions are comprehensively documented
    expect(content).toContain("ariadne template diagnose");
    expect(content).toContain("ariadne template contradict");
    expect(content).toContain("ariadne template transition");
    expect(content).toContain("ariadne transition advance");
    expect(content).toContain("ariadne template freshness");
    expect(content).toContain("ariadne freshness --assert-clean");
    expect(content).toContain("ariadne gate strict-green");

    // Verify Evidentiary Ladder reference
    expect(content).toContain("The Evidentiary Ladder");
    expect(content).toContain("Rung 6");
    expect(content).toContain("Rung 7");
  });

  it("Given the canonical use cases documentation, When parsing all Mermaid blocks in docs/use-cases.md, Then each block has valid Mermaid syntax", async () => {
    const content = await readFile(docsPath, "utf8");
    const mermaidRegex = /```mermaid\s*\n([\s\S]*?)\n```/g;
    const blocks: string[] = [];
    let match: RegExpExecArray | null;

    while ((match = mermaidRegex.exec(content)) !== null) {
      blocks.push(match[1]);
    }

    // Expect at least 6 Mermaid blocks (1 overview + 5 canonical use cases)
    expect(blocks.length).toBeGreaterThanOrEqual(6);

    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      const result = validateMermaidBlock(block);
      if (!result.valid) {
        throw new Error(
          `Mermaid block #${i + 1} validation failed:\n${result.errors.join("\n")}\n\nBlock content:\n${block}`,
        );
      }
      expect(result.valid).toBe(true);
    }
  });

  it("Given the project README.md, When inspecting the documentation overview, Then it contains links to docs/use-cases.md", async () => {
    const readmeContent = await readFile(readmePath, "utf8");

    // Link in Table of Contents
    expect(readmeContent).toMatch(/\[Canonical Use Cases\]\(#canonical-use-cases\)/i);

    // Section header
    expect(readmeContent).toContain("## Canonical Use Cases");

    // Direct link to docs/use-cases.md
    expect(readmeContent).toContain("./docs/use-cases.md");

    // All 5 use cases linked or listed
    expect(readmeContent).toContain("UC-01");
    expect(readmeContent).toContain("UC-02");
    expect(readmeContent).toContain("UC-03");
    expect(readmeContent).toContain("UC-04");
    expect(readmeContent).toContain("UC-05");

    // Link in Documentation section
    expect(readmeContent).toContain("## Documentation");
    expect(readmeContent).toMatch(/\[Canonical Use Cases Guide\]\(\.\/docs\/use-cases\.md\)/);
  });
});
