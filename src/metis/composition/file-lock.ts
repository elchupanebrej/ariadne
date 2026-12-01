import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { link, lstat, mkdir, open, readFile, readlink, unlink } from "node:fs/promises";
import { hostname } from "node:os";
import { dirname } from "node:path";
import { z } from "zod";
import { canonicalSerialize } from "./canonical-serialization.js";

const LockOwnerSchema = z.strictObject({
  pid: z.number().int().positive().max(2_147_483_647),
  host_id: z.string().min(1),
  boot_id: z.string().min(1),
  pid_namespace: z.string().min(1),
  token: z.string().min(1),
});

export type RecoverableLockIdentity = Pick<z.infer<typeof LockOwnerSchema>, "host_id" | "boot_id" | "pid_namespace">;

export async function currentRecoverableLockIdentity(): Promise<RecoverableLockIdentity> {
  if (process.platform !== "linux") {
    // macOS and Windows have no machine-id or PID namespace. Hostname plus a
    // fixed boot marker keeps normal acquisition portable; stale reaping still
    // verifies the PID before unlinking.
    return { host_id: hostname().trim() || "unknown-host", boot_id: "host", pid_namespace: "host" };
  }
  let hostId: string | undefined;
  for (const path of ["/etc/machine-id", "/var/lib/dbus/machine-id"]) {
    try {
      const value = (await readFile(path, "utf8")).trim();
      if (value) {
        hostId = value;
        break;
      }
    } catch (error) {
      if (!error || typeof error !== "object" || !("code" in error) || error.code !== "ENOENT") throw error;
    }
  }
  if (!hostId) throw new Error("Cannot identify the current host machine");

  let bootId: string;
  let pidNamespace: string;
  try {
    bootId = (await readFile("/proc/sys/kernel/random/boot_id", "utf8")).trim();
    pidNamespace = await readlink("/proc/self/ns/pid");
  } catch (error) {
    throw new Error(`Cannot identify the current host boot or PID namespace: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!bootId || !pidNamespace) throw new Error("Cannot identify the current host boot or PID namespace");
  return { host_id: hostId, boot_id: bootId, pid_namespace: pidNamespace };
}

const ReapOwnerScript = String.raw`
const fs = require("node:fs");
const lockPath = process.argv[1];
let before;
try {
  before = fs.lstatSync(lockPath);
} catch (error) {
  if (error && error.code === "ENOENT") process.exit(0);
  process.exit(12);
}
if (before.isSymbolicLink() || !before.isFile()) process.exit(11);
let owner;
try {
  owner = JSON.parse(fs.readFileSync(lockPath, "utf8"));
} catch {
  process.exit(11);
}
if (!owner || typeof owner !== "object" || Array.isArray(owner) ||
Object.keys(owner).sort().join(",") !== "boot_id,host_id,pid,pid_namespace,token" ||
    !Number.isSafeInteger(owner.pid) || owner.pid <= 0 || owner.pid > 2147483647 ||
typeof owner.host_id !== "string" || owner.host_id.length === 0 ||
typeof owner.boot_id !== "string" || owner.boot_id.length === 0 ||
typeof owner.pid_namespace !== "string" || owner.pid_namespace.length === 0 ||
    typeof owner.token !== "string" || owner.token.length === 0) {
  process.exit(11);
}
let currentPidNamespace;
let currentHostId;
let currentBootId;
try {
currentPidNamespace = fs.readlinkSync("/proc/self/ns/pid");
currentHostId = ["/etc/machine-id", "/var/lib/dbus/machine-id"].map((path) => {
  try { return fs.readFileSync(path, "utf8").trim(); } catch (error) { if (error && error.code === "ENOENT") return ""; throw error; }
}).find((value) => value.length > 0);
currentBootId = fs.readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim();
} catch {
process.exit(12);
}
if (!currentHostId || !currentBootId || currentHostId !== owner.host_id ||
    currentBootId !== owner.boot_id || currentPidNamespace !== owner.pid_namespace) process.exit(12);
try {
  process.kill(owner.pid, 0);
  process.exit(10);
} catch (error) {
  if (!error || (error.code !== "ESRCH" && error.code !== "EINVAL")) process.exit(10);
}
try {
  const current = fs.lstatSync(lockPath);
  if (current.isSymbolicLink() || !current.isFile()) process.exit(11);
  if (current.dev !== before.dev || current.ino !== before.ino) process.exit(0);
  fs.unlinkSync(lockPath);
  process.exit(0);
} catch (error) {
  if (error && error.code === "ENOENT") process.exit(0);
  process.exit(12);
}
`;

export interface RecoverableFileLockErrors {
  conflict_code: string;
  conflict_message: string;
  invalid_owner_code: string;
  recovery_unavailable_code: string;
}

type LockIdentity = { dev: number; ino: number };

function codedError(code: string, message: string): Error {
  return Object.assign(new Error(message), { code });
}

async function publishOwner(lockPath: string, owner: z.infer<typeof LockOwnerSchema>): Promise<LockIdentity | null> {
  const temporaryPath = `${lockPath}.${owner.token}.tmp`;
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  try {
    handle = await open(temporaryPath, "wx", 0o600);
    await handle.writeFile(canonicalSerialize(owner));
    await handle.sync();
    const info = await handle.stat();
    await handle.close();
    handle = undefined;
    try {
      await link(temporaryPath, lockPath);
      return { dev: Number(info.dev), ino: Number(info.ino) };
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "EEXIST") return null;
      throw error;
    }
  } finally {
    if (handle) await handle.close();
    await unlink(temporaryPath).catch((error: unknown) => {
      if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) throw error;
    });
  }
}

async function releaseOwner(lockPath: string, identity: LockIdentity): Promise<void> {
  try {
    const current = await lstat(lockPath);
    if (Number(current.dev) === identity.dev && Number(current.ino) === identity.ino) await unlink(lockPath);
  } catch (error) {
    if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) throw error;
  }
}

async function reapDeadOwnerPortable(lockPath: string, errors: RecoverableFileLockErrors): Promise<"removed" | "live"> {
  const reaperPath = `${lockPath}.reap`;
  let handle: Awaited<ReturnType<typeof open>>;
  try {
    handle = await open(reaperPath, "wx", 0o600);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "EEXIST") {
      throw codedError(errors.recovery_unavailable_code, `Cannot safely recover stale lock '${lockPath}': another recovery is active`);
    }
    throw error;
  }
  try {
    const before = await lstat(lockPath).catch((error: unknown) => {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return null;
      throw error;
    });
    if (!before) return "removed";
    if (before.isSymbolicLink() || !before.isFile()) {
      throw codedError(errors.invalid_owner_code, `Lock '${lockPath}' has an invalid owner record`);
    }
    let owner: z.infer<typeof LockOwnerSchema>;
    try {
      owner = LockOwnerSchema.parse(JSON.parse(await readFile(lockPath, "utf8")));
    } catch {
      throw codedError(errors.invalid_owner_code, `Lock '${lockPath}' has an invalid owner record`);
    }
    const current = await currentRecoverableLockIdentity();
    if (owner.host_id !== current.host_id || owner.boot_id !== current.boot_id || owner.pid_namespace !== current.pid_namespace) {
      throw codedError(errors.recovery_unavailable_code, `Cannot safely recover stale lock '${lockPath}': owner belongs to another host or namespace`);
    }
    try {
      process.kill(owner.pid, 0);
      return "live";
    } catch (error) {
      if (!error || typeof error !== "object" || !("code" in error) || (error.code !== "ESRCH" && error.code !== "EINVAL")) return "live";
    }
    const after = await lstat(lockPath).catch((error: unknown) => {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return null;
      throw error;
    });
    if (!after) return "removed";
    if (after.isSymbolicLink() || !after.isFile()) {
      throw codedError(errors.invalid_owner_code, `Lock '${lockPath}' has an invalid owner record`);
    }
    if (Number(after.dev) !== Number(before.dev) || Number(after.ino) !== Number(before.ino)) return "removed";
    await unlink(lockPath);
    return "removed";
  } finally {
    await handle.close();
    await unlink(reaperPath).catch((error: unknown) => {
      if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) throw error;
    });
  }
}

async function reapDeadOwner(lockPath: string, errors: RecoverableFileLockErrors): Promise<"removed" | "live"> {
  if (process.platform !== "linux") return reapDeadOwnerPortable(lockPath, errors);
  const reaperLockPath = `${lockPath}.reap`;
  const result = spawnSync("flock", ["--exclusive", reaperLockPath, process.execPath, "-e", ReapOwnerScript, lockPath], {
    encoding: "utf8",
    timeout: 5_000,
    windowsHide: true,
  });
  if (result.error || result.status === null) {
    const detail = result.error instanceof Error ? result.error.message : `flock exited by ${result.signal ?? "unknown signal"}`;
    throw codedError(errors.recovery_unavailable_code, `Cannot safely recover stale lock '${lockPath}': ${detail}`);
  }
  if (result.status === 0) return "removed";
  if (result.status === 10) return "live";
  if (result.status === 11) throw codedError(errors.invalid_owner_code, `Lock '${lockPath}' has an invalid owner record`);
  throw codedError(errors.recovery_unavailable_code, `Cannot safely recover stale lock '${lockPath}' (reaper exit ${result.status})`);
}

/**
 * Uses an atomically published PID owner for normal acquisition. A kernel flock
 * serializes only stale-owner reclamation, so a second reaper must re-read the
 * current owner before it can unlink anything.
 */
export async function withRecoverableFileLock<T>(
  lockPath: string,
  operation: () => Promise<T>,
  errors: RecoverableFileLockErrors,
): Promise<T> {
  await mkdir(dirname(lockPath), { recursive: true });
  let lockIdentity: RecoverableLockIdentity;
  try {
    lockIdentity = await currentRecoverableLockIdentity();
  } catch (error) {
    throw codedError(errors.recovery_unavailable_code, `Cannot identify current host, boot, and PID namespace for a recoverable lock: ${error instanceof Error ? error.message : String(error)}`);
  }
  const owner = LockOwnerSchema.parse({ pid: process.pid, ...lockIdentity, token: randomUUID() });
  let identity: LockIdentity | null = null;
  while (!identity) {
    identity = await publishOwner(lockPath, owner);
    if (identity) break;
    const status = await reapDeadOwner(lockPath, errors);
    if (status === "live") throw codedError(errors.conflict_code, errors.conflict_message);
  }
  try {
    return await operation();
  } finally {
    await releaseOwner(lockPath, identity);
  }
}
