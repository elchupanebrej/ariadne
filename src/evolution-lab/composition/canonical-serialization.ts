import { createHash } from "node:crypto";
import type { Digest } from "./types.js";

function sortValue(value: unknown): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(sortValue);
  }
  const obj = value as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  const keys = Object.keys(obj).sort();
  for (const key of keys) {
    const v = obj[key];
    if (v !== undefined) {
      sorted[key] = sortValue(v);
    }
  }
  return sorted;
}

export function canonicalSerialize(payload: unknown, excludeDigestProperty = true): string {
  let toSerialize = payload;
  if (
    excludeDigestProperty &&
    payload !== null &&
    typeof payload === "object" &&
    !Array.isArray(payload) &&
    "digest" in (payload as Record<string, unknown>)
  ) {
    const clone = { ...(payload as Record<string, unknown>) };
    delete clone.digest;
    toSerialize = clone;
  }
  const sorted = sortValue(toSerialize);
  return JSON.stringify(sorted) + "\n";
}

export function computeCanonicalDigest(
  payload: unknown,
  domainSeparator = "ariadne.composition.object",
  schemaVersion = "1.0.0",
): Digest {
  const json = canonicalSerialize(payload);
  const hasher = createHash("sha256");
  hasher.update(`${domainSeparator}:v${schemaVersion}:\n`);
  hasher.update(json, "utf8");
  return hasher.digest("hex");
}

export function computeRawDigest(bytes: Buffer | Uint8Array | string): Digest {
  const hasher = createHash("sha256");
  hasher.update(bytes);
  return hasher.digest("hex");
}
