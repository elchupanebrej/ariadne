/**
 * Reproducible checks for ec7-branch-drift scenario.
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseTokens, type Token } from "./parser.js";
import { summarizeTokens, type PipelineSummary } from "./downstream.js";

export interface ParserTestResult {
  passed: boolean;
  totalChecks: number;
  tokensCount: number;
  error?: string;
}

export interface DownstreamTestResult {
  passed: boolean;
  summary?: PipelineSummary;
  error?: string;
}

export function runParserTests(): ParserTestResult {
  try {
    const tokens = parseTokens("Hello world 123 !");
    if (tokens.length !== 4) {
      return { passed: false, totalChecks: 1, tokensCount: tokens.length, error: `Expected 4 tokens, got ${tokens.length}` };
    }
    if (tokens[0]?.type !== "WORD" || tokens[0]?.value !== "Hello") {
      return { passed: false, totalChecks: 2, tokensCount: tokens.length, error: "Token 0 mismatch" };
    }
    if (tokens[1]?.type !== "WORD" || tokens[1]?.value !== "world") {
      return { passed: false, totalChecks: 3, tokensCount: tokens.length, error: "Token 1 mismatch" };
    }
    if (tokens[2]?.type !== "NUMBER" || tokens[2]?.value !== "123") {
      return { passed: false, totalChecks: 4, tokensCount: tokens.length, error: "Token 2 mismatch" };
    }
    if (tokens[3]?.type !== "PUNCTUATION" || tokens[3]?.value !== "!") {
      return { passed: false, totalChecks: 5, tokensCount: tokens.length, error: "Token 3 mismatch" };
    }
    return { passed: true, totalChecks: 5, tokensCount: tokens.length };
  } catch (err: unknown) {
    return {
      passed: false,
      totalChecks: 0,
      tokensCount: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function runDownstreamTests(): DownstreamTestResult {
  try {
    const summary = summarizeTokens("Alpha 42 Beta !");
    const passed =
      summary.wordCount === 2 &&
      summary.numberCount === 1 &&
      summary.punctuationCount === 1 &&
      summary.totalTokens === 4;
    return { passed, summary };
  } catch (err: unknown) {
    return {
      passed: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

// Standalone execution entrypoint
if (import.meta.url === `file://${process.argv[1]}`) {
  const parserResult = runParserTests();
  const downstreamResult = runDownstreamTests();
  const allPassed = parserResult.passed && downstreamResult.passed;
  console.log(
    JSON.stringify(
      {
        passed: allPassed,
        parser: parserResult,
        downstream: downstreamResult,
      },
      null,
      2,
    ),
  );
  process.exit(allPassed ? 0 : 1);
}
