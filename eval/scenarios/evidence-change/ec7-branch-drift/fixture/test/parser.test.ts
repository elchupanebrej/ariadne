import { parseTokens } from "../src/parser.js";

const tokens = parseTokens("hello world 123 !");
if (tokens.length !== 4) {
  throw new Error(`Expected 4 tokens, received ${tokens.length}`);
}
if (tokens[0]?.type !== "WORD" || tokens[0]?.value !== "hello") {
  throw new Error("Token 0 mismatch");
}
if (tokens[1]?.type !== "WORD" || tokens[1]?.value !== "world") {
  throw new Error("Token 1 mismatch");
}
if (tokens[2]?.type !== "NUMBER" || tokens[2]?.value !== "123") {
  throw new Error("Token 2 mismatch");
}
if (tokens[3]?.type !== "PUNCTUATION" || tokens[3]?.value !== "!") {
  throw new Error("Token 3 mismatch");
}

console.log("Parser tests passed successfully.");
