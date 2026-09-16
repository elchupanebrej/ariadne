import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connect, createServer } from "node:net";
import { startProxy } from "../lib/egress-proxy.mjs";

function connectViaProxy(proxyPort, host, port, headers = {}) {
  return new Promise((resolve, reject) => {
    const socket = connect(proxyPort, "127.0.0.1", () => {
      const lines = [`CONNECT ${host}:${port} HTTP/1.1`, `Host: ${host}:${port}`];
      for (const [k, v] of Object.entries(headers)) lines.push(`${k}: ${v}`);
      socket.write(`${lines.join("\r\n")}\r\n\r\n`);
    });
    let buffer = "";
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      if (buffer.includes("\r\n\r\n")) resolve({ socket, head: buffer });
    });
    socket.on("error", reject);
  });
}

describe("egress proxy", () => {
  it("relays allowlisted hosts and refuses everything else without logging secrets", async () => {
    const echo = createServer((peer) => peer.pipe(peer));
    await new Promise((resolve) => echo.listen(0, "127.0.0.1", resolve));
    const echoPort = echo.address().port;
    const dir = mkdtempSync(join(tmpdir(), "eval-proxy-test-"));
    const logPath = join(dir, "egress.jsonl");
    const proxy = await startProxy({ allow: [`127.0.0.1:${echoPort}`], logPath });

    const allowed = await connectViaProxy(proxy.port, "127.0.0.1", echoPort, {
      "Proxy-Authorization": "Bearer proxy-secret-must-not-log",
    });
    assert.match(allowed.head, /200/);
    allowed.socket.write("ping");
    const echoed = await new Promise((resolve) => allowed.socket.once("data", resolve));
    assert.equal(echoed.toString(), "ping");
    allowed.socket.destroy();

    const denied = await connectViaProxy(proxy.port, "denied.example", 443);
    assert.match(denied.head, /403/);
    denied.socket.destroy();

    await proxy.close();
    echo.close();
    const log = readFileSync(logPath, "utf8");
    assert.ok(log.includes(`"decision":"allow"`));
    assert.ok(log.includes(`"decision":"deny"`));
    assert.ok(!log.includes("proxy-secret-must-not-log"));
    assert.ok(!log.includes("denied.example:443") || log.includes('"decision":"deny"'));
  });
});
