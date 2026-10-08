import { summarizeTokens } from "../src/downstream.js";

const summary = summarizeTokens("hello 123 world !");
if (
  summary.wordCount !== 2 ||
  summary.numberCount !== 1 ||
  summary.punctuationCount !== 1 ||
  summary.totalTokens !== 4
) {
  throw new Error(`Downstream test failed: ${JSON.stringify(summary)}`);
}

console.log("Downstream tests passed successfully.");
