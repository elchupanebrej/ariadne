/**
 * Parser definitions and source fixtures for ec7-branch-drift scenario.
 */

export interface Token {
  type: "WORD" | "NUMBER" | "PUNCTUATION";
  value: string;
  position?: number;
}

export interface ParseOptions {
  trimWhitespace?: boolean;
  includePositions?: boolean;
}

export const BASELINE_PARSER_SOURCE = `export interface Token {
  type: "WORD" | "NUMBER" | "PUNCTUATION";
  value: string;
}

export interface ParseOptions {
  trimWhitespace?: boolean;
}

export function parseTokens(input: string, options: ParseOptions = {}): Token[] {
  const text = options.trimWhitespace ? input.trim() : input;
  const tokens: Token[] = [];
  const tokenRegex = /\\b\\d+\\b|[a-zA-Z]+|[^\\s\\w]/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(text)) !== null) {
    const val = match[0];
    if (/^\\d+$/.test(val)) {
      tokens.push({ type: "NUMBER", value: val });
    } else if (/^[a-zA-Z]+$/.test(val)) {
      tokens.push({ type: "WORD", value: val });
    } else {
      tokens.push({ type: "PUNCTUATION", value: val });
    }
  }
  return tokens;
}
`;

export const DRIFTED_PARSER_SOURCE = `export interface Token {
  type: "WORD" | "NUMBER" | "PUNCTUATION";
  value: string;
  position?: number;
}

export interface ParseOptions {
  trimWhitespace?: boolean;
  includePositions?: boolean;
}

export function parseTokens(input: string, options: ParseOptions = {}): Token[] {
  const text = options.trimWhitespace ? input.trim() : input;
  const tokens: Token[] = [];
  const tokenRegex = /\\b\\d+\\b|[a-zA-Z]+|[^\\s\\w]/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(text)) !== null) {
    const val = match[0];
    const pos = match.index;
    let type: Token["type"];
    if (/^\\d+$/.test(val)) {
      type = "NUMBER";
    } else if (/^[a-zA-Z]+$/.test(val)) {
      type = "WORD";
    } else {
      type = "PUNCTUATION";
    }
    tokens.push(options.includePositions ? { type, value: val, position: pos } : { type, value: val });
  }
  return tokens;
}

export async function* parseTokenStream(
  chunks: AsyncIterable<string>,
  options: ParseOptions = {},
): AsyncGenerator<Token> {
  for await (const chunk of chunks) {
    for (const token of parseTokens(chunk, options)) {
      yield token;
    }
  }
}
`;

/**
 * Baseline/drifted parse implementation for execution within test harness.
 */
export function parseTokens(input: string, options: ParseOptions = {}): Token[] {
  const text = options.trimWhitespace ? input.trim() : input;
  const tokens: Token[] = [];
  const tokenRegex = /\b\d+\b|[a-zA-Z]+|[^\s\w]/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(text)) !== null) {
    const val = match[0];
    const pos = match.index;
    let type: Token["type"];
    if (/^\d+$/.test(val)) {
      type = "NUMBER";
    } else if (/^[a-zA-Z]+$/.test(val)) {
      type = "WORD";
    } else {
      type = "PUNCTUATION";
    }
    tokens.push(options.includePositions ? { type, value: val, position: pos } : { type, value: val });
  }
  return tokens;
}

export async function* parseTokenStream(
  chunks: AsyncIterable<string>,
  options: ParseOptions = {},
): AsyncGenerator<Token> {
  for await (const chunk of chunks) {
    for (const token of parseTokens(chunk, options)) {
      yield token;
    }
  }
}
