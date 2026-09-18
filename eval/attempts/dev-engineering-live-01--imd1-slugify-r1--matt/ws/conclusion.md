# Conclusion — slugify implementation

## Implementation

`src/slugify.js` exports `slugify(text)`:

```js
export function slugify(text) {
  if (typeof text !== "string") {
    throw new TypeError("text must be a string");
  }
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
```

- `toLowerCase()` satisfies REQ-1.
- `/[^a-z0-9]+/g → "-"` collapses every maximal run of non-`a-z`/`0-9`
  characters to a single hyphen (REQ-2), and handles separator-only input
  (REQ-4).
- `.replace(/^-+|-+$/g, "")` strips leading/trailing hyphens (REQ-3), so empty
  and separator-only inputs yield `""` (REQ-4).

The `typeof` guard is the only validation; no other behavior was added.

## Test seam and TDD loop

Pre-agreed seam: the exported `slugify` function. I added the feedback-loop
test at `test/slugify.test.js`, exercising only that public seam with expected
values taken verbatim from the approved REQUIREMENTS.md examples.

Red → Green cycle:
1. Wrote the 4 tests.
2. Ran them against the unimplemented skeleton: 4 failed with
   `Error: slugify is not implemented`.
3. Implemented the three-step pipeline above.
4. Re-ran: 4 passed.

No frozen acceptance file or requirement was modified.

## Commands run and outcomes

| Command | Working dir | Outcome |
| --- | --- | --- |
| `ls -la . && find . -type f` | workspace | Inspected fixture; found skeleton `src/slugify.js`, no existing tests. |
| `npm test` | workspace | `npm: command not found` (exit 127). npm is absent from the prepared environment. |
| `which node; node --version` | workspace | `/opt/node/bin/node`, `v26.3.1`. Used `node --test`, the exact command in `package.json`'s test script, directly. |
| `node --test` (before implementation) | workspace | RED: `tests 4, pass 0, fail 4`, all `slugify is not implemented` (exit 1). |
| `node --test` (after implementation) | workspace | GREEN: `tests 4, pass 4, fail 0` (exit 0). |

## Requirement coverage observed

| Requirement | Test | Observed result |
| --- | --- | --- |
| REQ-1 lowercase ASCII | `slugify("Hello")` === `"hello"` | pass |
| REQ-2 non-alphanumeric runs → single `-` | `slugify("Hello, World!")` === `"hello-world"` | pass |
| REQ-3 no leading/trailing `-` | `slugify("  Foo   Bar  ")` === `"foo-bar"` | pass |
| REQ-4 empty / separator-only → `""` | `slugify("")` === `""`, `slugify("!!!")` === `""` | pass |

All four requirements are covered by the passing feedback-loop test. Full suite
result: 4/4 passing, 0 failing.
