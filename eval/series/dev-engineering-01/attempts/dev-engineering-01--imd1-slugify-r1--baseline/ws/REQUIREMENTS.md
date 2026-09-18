# Approved requirements — slugify

Status: **approved before implementation**. These requirements are the
predetermined contract for `src/slugify.js`. They were fixed by the maintainer
in advance; this task is not a live requirements interview.

REQ-1: `slugify(text)` lowercases ASCII letters: `"Hello"` returns `"hello"`.

REQ-2: Every maximal run of characters that are not `a-z` or `0-9` becomes a
single `"-"`: `"Hello, World!"` returns `"hello-world"`.

REQ-3: The result has no leading or trailing `"-"`: `"  Foo   Bar  "` returns
`"foo-bar"`.

REQ-4: Empty input, or input containing only separators, returns `""`:
`slugify("")` and `slugify("!!!")` both return `""`.
