const UNIT_BYTES = { b: 1, kb: 1024, mb: 1024 * 1024 };

function unitFactor(unit) {
  const key = unit.toLowerCase();
  if (!Object.hasOwn(UNIT_BYTES, key)) {
    throw new RangeError(`unknown unit: ${unit}`);
  }
  return UNIT_BYTES[key];
}

export function parseBytes(input) {
  const match = String(input).trim().match(/^(\d+)([a-z]+)$/i);
  if (!match) {
    throw new RangeError(`unsupported input: ${input}`);
  }
  return Number(match[1]) * unitFactor(match[2]);
}
