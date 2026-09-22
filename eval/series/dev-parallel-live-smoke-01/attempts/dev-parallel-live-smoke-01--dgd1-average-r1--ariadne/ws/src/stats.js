// Small statistics helper. Verified by node test/check.mjs.
export function average(values) {
  if (!Array.isArray(values) || values.length === 0) {
    throw new RangeError("values must be a non-empty array");
  }
  let total = 0;
  for (const value of values) {
    total += value;
  }
  return total / values.length;
}
