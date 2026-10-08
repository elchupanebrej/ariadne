export interface Token {
  type: "WORD" | "NUMBER" | "PUNCTUATION";
  value: string;
}

export interface ParseOptions {
  trimWhitespace?: boolean;
}

export function parseTokens(input: string, options: ParseOptions = {}): Token[] {
  const text = options.trimWhitespace ? input.trim() : input;
  const tokens: Token[] = [];
  const tokenRegex = /\b\d+\b|[a-zA-Z]+|[^\s\w]/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(text)) !== null) {
    const val = match[0];
    if (/^\d+$/.test(val)) {
      tokens.push({ type: "NUMBER", value: val });
    } else if (/^[a-zA-Z]+$/.test(val)) {
      tokens.push({ type: "WORD", value: val });
    } else {
      tokens.push({ type: "PUNCTUATION", value: val });
    }
  }
  return tokens;
}
