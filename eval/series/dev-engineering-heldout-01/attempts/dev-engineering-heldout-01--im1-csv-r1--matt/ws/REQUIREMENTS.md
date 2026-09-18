# Approved requirements — CSV line parser

Status: **approved before implementation**. These requirements are the
predetermined contract for `src/csv.js`. They were fixed by the maintainer in
advance; this task is not a live requirements interview and no requirement may
be renegotiated during the attempt.

REQ-1: `parseCsvLine(line)` returns an array of field strings, splitting on
commas. `"a,b"` returns `["a", "b"]` and `"a"` returns `["a"]`.

REQ-2: A field wrapped in double quotes may contain commas; those commas do
not split fields. `'"a,b",c'` returns `["a,b", "c"]`.

REQ-3: Inside a quoted field, two consecutive double quotes represent one
literal double-quote character. `'"a""b"'` returns `['a"b']`.

REQ-4: A double quote is only special when it appears at the start of a field
or as the escape sequence from REQ-3; elsewhere it is a literal character.
`'a"b'` returns `['a"b']`.

REQ-5: A leading or trailing comma produces the corresponding empty field;
an empty line returns a single empty field. `",a"` returns `["", "a"]`,
`"a,"` returns `["a", ""]`, and `""` returns `[""]`.

REQ-6: Fields that are not inside quotes preserve their whitespace exactly.
`" a , b "` returns `[" a ", " b "]`.
