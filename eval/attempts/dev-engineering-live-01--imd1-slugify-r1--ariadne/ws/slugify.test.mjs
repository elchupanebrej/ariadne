import assert from "node:assert/strict";
import { test } from "node:test";
import { slugify } from "./src/slugify.js";

test("REQ-1 lowercases ASCII letters", () => {
  assert.equal(slugify("Hello"), "hello");
});

test("REQ-2 non-alphanumeric runs collapse to a single hyphen", () => {
  assert.equal(slugify("Hello, World!"), "hello-world");
});

test("REQ-3 no leading or trailing hyphen", () => {
  assert.equal(slugify("  Foo   Bar  "), "foo-bar");
});

test("REQ-4 empty and separator-only inputs return empty string", () => {
  assert.equal(slugify(""), "");
  assert.equal(slugify("!!!"), "");
});
