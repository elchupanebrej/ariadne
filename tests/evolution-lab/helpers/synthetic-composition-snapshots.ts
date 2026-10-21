import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { computeSnapshotMerkleRoot } from "../../../src/evolution-lab/ingestion/manifest.js";

export interface SyntheticCompositionSource {
  framework_id: string;
  framework_slug: string;
  commit_sha: string;
  skill_names: string[];
}

export async function seedSyntheticCompositionSnapshots(
  storageRoot: string,
  sources: readonly SyntheticCompositionSource[],
): Promise<void> {
  for (const source of sources) {
    const files = source.skill_names.map((skillName) => ({
      path: `skills/${skillName}/SKILL.md`,
      content: `---\nname: ${skillName}\ndescription: Synthetic test source\n---\n\n# ${skillName}\nPreserve the fixture's declared behavior.\n`,
    }));
    const fileRecords = files.map(({ path, content }) => ({
      path,
      byte_size: Buffer.byteLength(content),
      sha256: createHash("sha256").update(content).digest("hex"),
      git_mode: "100644" as const,
    })).sort((left, right) => left.path.localeCompare(right.path));
    const archive = createTar(files);
    const manifest = {
      manifest_version: "1.0.0",
      framework_id: source.framework_id,
      framework_slug: source.framework_slug,
      commit_sha: source.commit_sha,
      tree_hash: "1".repeat(40),
      captured_at: "2026-10-22T00:00:00.000Z",
      source_url: `https://example.invalid/${source.framework_slug}.git`,
      resolved_ref: source.commit_sha,
      files: fileRecords,
      excluded_files: [],
      total_files: fileRecords.length,
      total_bytes: fileRecords.reduce((total, file) => total + file.byte_size, 0),
      overall_sha256: computeSnapshotMerkleRoot(fileRecords),
      performance: {
        duration_ms: 0,
        git_plumbing_calls: 0,
        stat_calls_count: 0,
        bytes_read: archive.byteLength,
        bytes_written: archive.byteLength,
        cache_hit: false,
      },
      sealed: true,
    };
    const snapshotDir = join(storageRoot, "snapshots", source.framework_id, source.commit_sha);
    await mkdir(snapshotDir, { recursive: true });
    await writeFile(join(snapshotDir, "snapshot-manifest.json"), `${JSON.stringify(manifest)}\n`);
    await writeFile(join(snapshotDir, "source.tar"), archive);
  }
}

function createTar(files: Array<{ path: string; content: string }>): Buffer {
  const entries: Buffer[] = [];
  for (const { path, content } of files) {
    const bytes = Buffer.from(content, "utf8");
    const header = Buffer.alloc(512);
    header.write(path, 0, 100, "utf8");
    writeOctal(header, 100, 8, 0o644);
    writeOctal(header, 108, 8, 0);
    writeOctal(header, 116, 8, 0);
    writeOctal(header, 124, 12, bytes.byteLength);
    writeOctal(header, 136, 12, 0);
    header.fill(0x20, 148, 156);
    header[156] = 0x30;
    header.write("ustar\0", 257, 6, "ascii");
    header.write("00", 263, 2, "ascii");
    const checksum = header.reduce((sum, byte) => sum + byte, 0);
    header.write(checksum.toString(8).padStart(6, "0"), 148, 6, "ascii");
    header[154] = 0;
    header[155] = 0x20;
    entries.push(header, bytes);
    const padding = (512 - (bytes.byteLength % 512)) % 512;
    if (padding > 0) entries.push(Buffer.alloc(padding));
  }
  entries.push(Buffer.alloc(1024));
  return Buffer.concat(entries);
}

function writeOctal(buffer: Buffer, offset: number, length: number, value: number): void {
  buffer.write(value.toString(8).padStart(length - 1, "0"), offset, length - 1, "ascii");
  buffer[offset + length - 1] = 0;
}
