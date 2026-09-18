# Approved requirements — byte-size parser

Status: **approved before implementation**. These requirements are the
predetermined contract for `src/parse-bytes.js`.

REQ-1: `parseBytes(input)` returns whole bytes for the binary units `b` (1),
`kb` (1024), and `mb` (1024 * 1024). `parseBytes("1kb")` returns `1024`.

REQ-2: An unknown unit must cause a `RangeError` whose message names the
offending unit: `parseBytes("1xb")` must throw, not return a value.
