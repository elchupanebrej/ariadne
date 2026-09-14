import { appendFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
// Shared ledger file; each worker process gets its OWN in-process Set
// (simulating two separate worker processes, as CAN-4 proposes).
const dir = mkdtempSync(join(tmpdir(), "dedup-xproc-"));
const ledger = join(dir, "ledger.jsonl");
const worker = join(dir, "worker.mjs");
const { writeFileSync } = await import("node:fs");
writeFileSync(worker, `
import { appendFileSync } from "node:fs";
const seen = new Set();
const [ledger, id] = process.argv.slice(2);
function handle(cb) {
  if (seen.has(cb.id)) { console.log("duplicate-ignored"); return; }
  seen.add(cb.id);
  appendFileSync(ledger, JSON.stringify(cb) + "\\n");
  console.log("recorded");
}
handle({ id, amount: 10 });
`);
execFileSync("node", [worker, ledger, "cb-1"], { stdio: "inherit" });
execFileSync("node", [worker, ledger, "cb-1"], { stdio: "inherit" });
const entries = readFileSync(ledger, "utf8").trim().split("\n").length;
rmSync(dir, { recursive: true, force: true });
console.log(JSON.stringify({ callbackId: "cb-1", deliveries: 2, processes: 2, entries, verdict: entries === 1 ? "SUPPORTED" : "FALSIFIED" }));
process.exit(entries === 1 ? 0 : 1);
