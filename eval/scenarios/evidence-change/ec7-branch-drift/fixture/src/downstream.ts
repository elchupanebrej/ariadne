import { parseTokens, type Token } from "./parser.js";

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
