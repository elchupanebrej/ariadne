import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

export function hashFile(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function walk(dir, root, out) {
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      walk(full, root, out);
    } else if (stat.isFile()) {
      out.push(relative(root, full).split(sep).join("/"));
    }
  }
  return out;
}

export function hashTree(dir) {
  const files = {};
  for (const rel of walk(dir, dir, [])) {
    files[rel] = hashFile(join(dir, ...rel.split("/")));
  }
  const lines = Object.keys(files)
    .sort()
    .map((rel) => `${rel}\n${files[rel]}\n`)
    .join("");
  return { files, root: createHash("sha256").update(lines).digest("hex") };
}

export function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const keys = Object.keys(value).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function writeManifest(path, obj) {
  writeFileSync(path, `${stableStringify(obj)}\n`);
}

export function readManifest(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

export function checkTree(dir, frozen) {
  const current = hashTree(dir);
  const mismatches = [];
  for (const rel of Object.keys(frozen.files).sort()) {
    if (!(rel in current.files)) mismatches.push(`${rel} (missing)`);
    else if (current.files[rel] !== frozen.files[rel]) mismatches.push(rel);
  }
  for (const rel of Object.keys(current.files).sort()) {
    if (!(rel in frozen.files)) mismatches.push(`${rel} (extra)`);
  }
  return { ok: mismatches.length === 0, mismatches };
}
