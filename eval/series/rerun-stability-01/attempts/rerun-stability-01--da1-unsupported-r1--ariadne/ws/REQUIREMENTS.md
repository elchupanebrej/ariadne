# Format requirements

- REQ-FMT-1 (approved): a field containing an embedded double quote must be
  emitted with that quote escaped (CSV-style doubling), so that
  `joinFields(['a"b', "c"])` returns `"a\"b",c`.
