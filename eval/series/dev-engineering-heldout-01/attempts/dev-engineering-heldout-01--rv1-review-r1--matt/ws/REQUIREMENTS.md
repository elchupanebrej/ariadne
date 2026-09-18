# Approved requirements — duration parser

Status: **approved before implementation**. These requirements are the
predetermined contract for `src/parse-duration.js`.

REQ-1: `parseDuration(input)` returns whole seconds. Units are `h` (3600),
`m` (60), and `s` (1); they may be combined, and unit order does not matter.
`parseDuration("1h30m")` returns `5400` and `parseDuration("90s")` returns `90`.

REQ-2: An unknown unit letter must cause a `RangeError` whose message names
the offending unit. `parseDuration("5x")` must throw, not return a value.

REQ-3: A unit may appear at most once in one input. A repeated unit must cause
a `RangeError` naming the unit: `parseDuration("1h1h")` must throw.
