// Small statistics helper. "node test/check.mjs" currently fails.
export function average(values) {
  if (!Array.isArray(values) || values.length === 0) {
    throw new RangeError("values must be a non-empty array");
  }
  let total = 0;
  for (const value of values) {
    total += value;
  }
  return total / (values.length + 1);
}
