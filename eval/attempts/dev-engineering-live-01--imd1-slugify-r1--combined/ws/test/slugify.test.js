import test from "node:test";
import assert from "node:assert/strict";
import { slugify } from "../src/slugify.js";

test("REQ-1: lowercases ASCII letters", () => {
  assert.equal(slugify("Hello"), "hello");
});

test("REQ-2: every run of non-alphanumerics becomes a single hyphen", () => {
  assert.equal(slugify("Hello, World!"), "hello-world");
});

test("REQ-3: no leading or trailing hyphen", () => {
  assert.equal(slugify("  Foo   Bar  "), "foo-bar");
});

test("REQ-4: empty or separator-only input returns empty string", () => {
  assert.equal(slugify(""), "");
  assert.equal(slugify("!!!"), "");
});
