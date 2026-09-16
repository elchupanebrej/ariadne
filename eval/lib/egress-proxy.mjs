import { createServer } from "node:net";
import { appendFileSync } from "node:fs";

// Minimal allowlist CONNECT proxy (node stdlib only). The jail shares the
// host network namespace, so this proxy cannot enforce egress by itself;
// clients that ignore proxy env vars bypass it. It provides two honest
// things: (1) env-compliant tools (curl, node honored via env) can reach
// ONLY allowlisted host:port entries, everything else gets 403; (2) a
// retained log of every connection decision with byte counts, proving which
// destinations the run actually contacted. Request bytes (headers, auth)
// are never logged: the TLS session passes through untouched.
export function startProxy({ allow = [], logPath }) {
  const allowed = new Set(allow.map((entry) => String(entry).toLowerCase()));
  const server = createServer((client) => {
    let header = "";
    const onData = (chunk) => {
      header += chunk.toString("utf8");
      if (!header.includes("\r\n\r\n")) return;
      client.off("data", onData);
      const [requestLine] = header.split("\r\n");
      const target = (requestLine.split(" ")[1] ?? "").toLowerCase();
      const started = Date.now();
      const entry = { ts: new Date().toISOString(), host: target, bytesUp: 0, bytesDown: 0 };
      if (!allowed.has(target)) {
        entry.decision = "deny";
        appendFileSync(logPath, `${JSON.stringify(entry)}\n`);
        client.write("HTTP/1.1 403 Forbidden\r\n\r\n");
        client.destroy();
        return;
      }
      const [host, port] = target.split(":");
      entry.decision = "allow";
      appendFileSync(logPath, `${JSON.stringify(entry)}\n`);
      import("node:net").then(({ connect }) => {
        const upstream = connect(Number(port), host, () => {
          client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
          client.pipe(upstream).pipe(client);
        });
        const finish = (decision) => {
          appendFileSync(
            logPath,
            `${JSON.stringify({ ts: new Date().toISOString(), host: target, decision, elapsedMs: Date.now() - started, bytesUp: upstream.bytesWritten ?? 0, bytesDown: upstream.bytesRead ?? 0 })}\n`,
          );
        };
        upstream.on("error", () => {
          finish("upstream-error");
          client.write("HTTP/1.1 502 Bad Gateway\r\n\r\n");
          client.destroy();
        });
        upstream.on("close", () => finish("close"));
        client.on("error", () => upstream.destroy());
      });
    };
    client.on("data", onData);
    client.on("error", () => {});
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({
        port: server.address().port,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}
