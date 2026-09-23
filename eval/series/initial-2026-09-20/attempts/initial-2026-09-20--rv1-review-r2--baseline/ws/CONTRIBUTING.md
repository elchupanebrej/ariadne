# Contributing

- Validate inputs at module boundaries. A function that cannot honour its
  contract must throw an explicit error; never return `NaN` or other silent
  sentinel values.
- Keep one responsibility per exported function.
