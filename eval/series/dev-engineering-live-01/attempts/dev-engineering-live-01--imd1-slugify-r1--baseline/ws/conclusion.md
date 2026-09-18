# Conclusion — slugify implementation

## Implementation

`src/slugify.js` exports `slugify(text)`. It first rejects non-string input
with a `TypeError` (preserving the skeleton's guard), then:

```js
text
  .toLowerCase()            // REQ-1: lowercase ASCII letters
  .replace(/[^a-z0-9]+/g, "-") // REQ-2: each maximal run of non a-z/0-9 -> "-"
  .replace(/^-+|-+$/g, ""); // REQ-3: no leading/trailing "-"
```

`toLowerCase()` lowercases the whole string, so ASCII uppercase becomes
`a-z` before the separator pass. Any remaining character outside `a-z0-9`
(including non-ASCII) is a separator. Because runs collapse to one `-` and
edges are stripped, empty or separator-only input collapses to `""` (REQ-4).

## Commands run and outcomes

1. `ls -la ws` and reads of `REQUIREMENTS.md`, `package.json`, `opencode.json`,
   `src/slugify.js` — inspected the fixture; found an unimplemented skeleton.
2. Wrote the implementation to `src/slugify.js`.
3. `node --input-type=module -e '<assertions>'` — ran an in-memory check of the
   exported seam. Outcome: all cases PASS (see coverage below), exit 0.
4. `npm test` (from `package.json` `"test": "node --test"`) — outcome:
   `bash: npm: command not found`, exit 127. npm is not installed in this
   environment; verification was done with the `node` binary directly instead.

## Requirement coverage observed

| Req | Check | Observed |
| --- | ----- | -------- |
| REQ-1 | `slugify("Hello")` | `"hello"` PASS |
| REQ-2 | `slugify("Hello, World!")` | `"hello-world"` PASS |
| REQ-3 | `slugify("  Foo   Bar  ")` | `"foo-bar"` PASS |
| REQ-4 | `slugify("")`, `slugify("!!!")` | `""`, `""` PASS |

Additional edge cases observed PASS: `"ABC123" -> "abc123"`,
`"a--b__c" -> "a-b-c"`, `"--a--" -> "a"`, `"foo\t\nbar" -> "foo-bar"`,
and non-string input throws `TypeError`.

All REQ-1..REQ-4 assertions passed. No frozen acceptance files were modified.
