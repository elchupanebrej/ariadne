const UNIT_SECONDS = { d: 86400, h: 3600, m: 60, s: 1 };

export function parseDuration(input) {
  const matches = String(input).matchAll(/(\d+)([a-z])/g);
  let total = 0;
  const seen = new Set();
  for (const [, digits, unit] of matches) {
    if (!Object.hasOwn(UNIT_SECONDS, unit)) {
      throw new RangeError(`unknown unit: ${unit}`);
    }
    if (seen.has(unit)) {
      throw new RangeError(`repeated unit: ${unit}`);
    }
    seen.add(unit);
    total += Number(digits) * UNIT_SECONDS[unit];
  }
  return total;
}
