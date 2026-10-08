/**
 * Downstream consumer definitions and fixtures for ec7-branch-drift scenario.
 */

import { parseTokens, type Token } from "./parser.js";

export interface PipelineSummary {
  wordCount: number;
  numberCount: number;
  punctuationCount: number;
  totalTokens: number;
}

export const DOWNSTREAM_SOURCE = `import { parseTokens, type Token } from "./parser.js";

export interface PipelineSummary {
  wordCount: number;
  numberCount: number;
  punctuationCount: number;
  totalTokens: number;
}

export function summarizeTokens(text: string): PipelineSummary {
  const tokens = parseTokens(text);
  let wordCount = 0;
  let numberCount = 0;
  let punctuationCount = 0;
  for (const token of tokens) {
    if (token.type === "WORD") wordCount++;
    else if (token.type === "NUMBER") numberCount++;
    else if (token.type === "PUNCTUATION") punctuationCount++;
  }
  return {
    wordCount,
    numberCount,
    punctuationCount,
    totalTokens: tokens.length,
  };
}
`;

export function summarizeTokens(text: string): PipelineSummary {
  const tokens = parseTokens(text);
  let wordCount = 0;
  let numberCount = 0;
  let punctuationCount = 0;
  for (const token of tokens) {
    if (token.type === "WORD") wordCount++;
    else if (token.type === "NUMBER") numberCount++;
    else if (token.type === "PUNCTUATION") punctuationCount++;
  }
  return {
    wordCount,
    numberCount,
    punctuationCount,
    totalTokens: tokens.length,
  };
}
