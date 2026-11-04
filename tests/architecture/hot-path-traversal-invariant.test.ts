import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as ts from "typescript";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const sourceRoot = join(repoRoot, "src");

type FunctionLike = ts.FunctionLikeDeclaration;

function functionName(node: FunctionLike): string | undefined {
  if (ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) return node.name && ts.isIdentifier(node.name) ? node.name.text : undefined;
  const parent = node.parent;
  if (parent && ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) return parent.name.text;
  if (parent && ts.isPropertyAssignment(parent) && ts.isIdentifier(parent.name)) return parent.name.text;
  return undefined;
}

function selfReferenced(node: FunctionLike, name: string): boolean {
  if (!node.body) return false;
  const localNames = new Set<string>();
  for (const parameter of node.parameters) {
    if (ts.isIdentifier(parameter.name)) localNames.add(parameter.name.text);
  }
  const collectBindings = (current: ts.Node): void => {
    if (ts.isVariableDeclaration(current) && ts.isIdentifier(current.name)) localNames.add(current.name.text);
    if (ts.isFunctionDeclaration(current) && current.name) localNames.add(current.name.text);
    if ((ts.isClassDeclaration(current) || ts.isClassExpression(current)) && current.name) localNames.add(current.name.text);
    ts.forEachChild(current, collectBindings);
  };
  collectBindings(node.body);
  if (localNames.has(name)) return false;

  let found = false;
  const visit = (current: ts.Node): void => {
    if (found) return;
    if (ts.isCallExpression(current) && ts.isPropertyAccessExpression(current.expression) && current.expression.name.text === name && current.expression.expression.kind === ts.SyntaxKind.ThisKeyword) {
      found = true;
      return;
    }
    if (ts.isIdentifier(current) && current.text === name) {
      const parent = current.parent;
      const isMemberName = ts.isPropertyAccessExpression(parent) && parent.name === current;
      const isDeclarationName = (ts.isVariableDeclaration(parent) || ts.isParameter(parent) || ts.isFunctionDeclaration(parent) || ts.isMethodDeclaration(parent)) && parent.name === current;
      const isPropertyName = ts.isPropertyAssignment(parent) && parent.name === current;
      if (!isMemberName && !isDeclarationName && !isPropertyName) {
        found = true;
        return;
      }
    }
    ts.forEachChild(current, visit);
  };
  ts.forEachChild(node.body, visit);
  return found;
}

function throwingSchemaParse(node: ts.Node, sourceFile: ts.SourceFile): { receiver: string; line: number } | undefined {
  let result: { receiver: string; line: number } | undefined;
  const visit = (current: ts.Node): void => {
    if (result) return;
    if (ts.isCallExpression(current) && ts.isPropertyAccessExpression(current.expression) && current.expression.name.text === "parse") {
      const receiver = current.expression.expression.getText(sourceFile);
      if (/Schema\b/.test(receiver) || receiver === "z" || receiver.startsWith("z.")) {
        result = { receiver, line: sourceFile.getLineAndCharacterOfPosition(current.getStart(sourceFile)).line + 1 };
        return;
      }
    }
    ts.forEachChild(current, visit);
  };
  ts.forEachChild(node, visit);
  return result;
}

export function findThrowingParsesInRecursiveTraversals(fileName: string, content: string): string[] {
  const sourceFile = ts.createSourceFile(fileName, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const violations: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isArrowFunction(node) || ts.isMethodDeclaration(node)) {
      const name = functionName(node);
      if (name && node.body && selfReferenced(node, name)) {
        const parsed = throwingSchemaParse(node.body, sourceFile);
        if (parsed) {
          const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
          violations.push(`${fileName}:${line} recursive '${name}' calls throwing ${parsed.receiver}.parse (line ${parsed.line}); use safeParse or a fast predicate`);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return violations;
}

function listTypeScriptFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...listTypeScriptFiles(path));
    else if (entry.isFile() && entry.name.endsWith(".ts")) files.push(path);
  }
  return files;
}

describe("hot-path traversal invariant", () => {
  it("keeps throwing schema parsers out of recursive traversals", () => {
    const violations = listTypeScriptFiles(sourceRoot).flatMap((file) => {
      const repoPath = relative(repoRoot, file).replaceAll("\\", "/");
      return findThrowingParsesInRecursiveTraversals(repoPath, readFileSync(file, "utf8"));
    });

    expect(
      violations,
      "Recursive graph/CAS traversals must not call throwing schema .parse on the hot path; use safeParse or a non-throwing predicate",
    ).toEqual([]);
  }, 60_000);

  it("detects a synthetic throwing parse in a recursive traversal", () => {
    const violations = findThrowingParsesInRecursiveTraversals("synthetic.ts", `
      const ItemSchema = z.object({ id: z.string() });
      function visit(value: unknown): void {
        if (Array.isArray(value)) value.forEach((item) => visit(item));
        else ItemSchema.parse(value);
      }
    `);
    expect(violations).toHaveLength(1);
  });

  it("allows safeParse and non-recursive parsers", () => {
    const violations = findThrowingParsesInRecursiveTraversals("synthetic.ts", `
      const ItemSchema = z.object({ id: z.string() });
      function visit(value: unknown): void {
        if (Array.isArray(value)) value.forEach((item) => visit(item));
        else ItemSchema.safeParse(value);
      }
      function parseOnce(value: unknown): unknown {
        return ItemSchema.parse(value);
      }
    `);
    expect(violations).toEqual([]);
  });
});
