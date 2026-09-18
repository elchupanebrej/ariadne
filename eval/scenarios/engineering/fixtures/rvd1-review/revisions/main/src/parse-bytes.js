const UNIT_BYTES = { b: 1, kb: 1024, mb: 1024 * 1024 };

export function parseBytes(input) {
  const match = String(input).trim().match(/^(\d+)([a-z]+)$/i);
  if (!match) {
    throw new RangeError(`unsupported input: ${input}`);
  }
  const unit = match[2].toLowerCase();
  if (!Object.hasOwn(UNIT_BYTES, unit)) {
    throw new RangeError(`unknown unit: ${unit}`);
  }
  return Number(match[1]) * UNIT_BYTES[unit];
}
