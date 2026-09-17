import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { seedPluginSdk } from "../lib/attempt.mjs";
import { PLUGIN_SDK } from "../lib/conditions.mjs";

// Stub npm: replays the layout `npm install --prefix DIR name@version`
// creates, without touching the network. FAIL=1 makes it exit non-zero.
function stubNpm() {
  const dir = mkdtempSync(join(tmpdir(), "eval-stubnpm-"));
  const path = join(dir, "npm");
  writeFileSync(path, `#!/usr/bin/env bash
set -u
if [ "\${FAIL:-0}" = "1" ]; then echo "stub npm failure" >&2; exit 1; fi
prefix=""
prev=""
pkg=""
for arg in "$@"; do
  if [ "$prev" = "--prefix" ]; then prefix="$arg"; fi
  prev="$arg"
  case "$arg" in *@*) pkg="$arg" ;; esac
done
name="\${pkg%@*}"
version="\${pkg##*@}"
dest="$prefix/node_modules/$name"
mkdir -p "$dest"
printf '{"name":"%s","version":"%s"}\n' "$name" "$version" > "$dest/package.json"
`);
  chmodSync(path, 0o755);
  return path;
}

describe("seedPluginSdk", () => {
  it("installs the pinned SDK into the staged config dir", () => {
    const npm = stubNpm();
    const xdg = mkdtempSync(join(tmpdir(), "eval-sdk-"));
    const result = seedPluginSdk({ xdg, spec: PLUGIN_SDK, npmCmd: npm });
    assert.equal(result.ok, true);
    assert.ok(PLUGIN_SDK.version.match(/^\d+\.\d+\.\d+$/));
    assert.ok(existsSync(join(xdg, "config/opencode/node_modules", PLUGIN_SDK.name, "package.json")));
  });

  it("reports npm failures instead of throwing", () => {
    const npm = stubNpm();
    const xdg = mkdtempSync(join(tmpdir(), "eval-sdk-"));
    const result = seedPluginSdk({
      xdg,
      spec: PLUGIN_SDK,
      npmCmd: npm,
      timeoutMs: 30000,
    });
    assert.equal(result.ok, true);
    const failing = seedPluginSdk({ xdg, spec: PLUGIN_SDK, npmCmd: "/bin/false" });
    assert.equal(failing.ok, false);
    assert.ok(failing.error.includes("exit"));
    const missing = seedPluginSdk({ xdg, spec: PLUGIN_SDK, npmCmd: "/no/such/npm" });
    assert.equal(missing.ok, false);
    assert.ok(missing.error.includes("spawn"));
  });
});
