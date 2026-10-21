"""Capture source freshness and sealed corpus integrity without extracting archives."""

import argparse
import datetime
import hashlib
import json
from pathlib import Path
import subprocess
import tarfile


def digest(data):
    return hashlib.sha256(data).hexdigest()


def write_json(path, value):
    path.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[3]
    baseline_path = root / ".scratch/skill-synthesis-defect/evidence/source-locations.json"
    baseline = json.loads(baseline_path.read_text(encoding="utf-8"))
    prior_inventory = json.loads((root / ".scratch/skill-synthesis-defect/evidence/inventory.json").read_text(encoding="utf-8"))
    expected_manifests = {item["framework"]: item["snapshot"]["sha256"] for item in prior_inventory["frameworks"]}
    files = [
        {
            "path": path,
            "baseline_sha256": value["sha256"],
            "current_sha256": digest((root / path).read_bytes()),
        }
        for path, value in baseline.items()
    ]
    head = subprocess.run(
        ["git", "rev-parse", "HEAD"], cwd=root, check=True,
        capture_output=True, text=True, timeout=20,
    ).stdout.strip()
    captured = datetime.datetime.now(datetime.timezone.utc).isoformat()
    drift = [item["path"] for item in files if item["baseline_sha256"] != item["current_sha256"]]
    args.out.mkdir(parents=True, exist_ok=True)
    write_json(args.out / "source-freshness.json", {
        "captured_at": captured, "head": head, "files": files, "drift": drift,
    })
    sources = []
    for slug, revision, skill_count in [
        ("mattpocock-skills", "49dd158d1076134a641b33efb035946536778336", 38),
        ("obra-superpowers", "bb92a77741419a4ab5f06e711a283343f1ada0c3", 15),
    ]:
        snapshot = root / ".harness-lab/snapshots" / f"fmk:{slug}" / revision
        manifest_bytes = (snapshot / "snapshot-manifest.json").read_bytes()
        manifest = json.loads(manifest_bytes)
        mismatches = []
        records = []
        with tarfile.open(snapshot / "source.tar") as archive:
            members = {}
            for entry in archive:
                if not (entry.isfile() or entry.issym()):
                    continue
                path = entry.name.removeprefix("./")
                if path in members:
                    mismatches.append(f"duplicate archive entry: {path}")
                members[path] = entry
            for record in manifest["files"]:
                entry = members.get(record["path"])
                if entry is None:
                    data = b""
                elif entry.issym():
                    data = entry.linkname.encode("utf-8")
                else:
                    data = archive.extractfile(entry).read()
                mode = "120000" if entry and entry.issym() else "100755" if entry and entry.mode & 0o111 else "100644"
                actual = digest(data)
                if (entry is None or actual != record["sha256"]
                        or len(data) != record["byte_size"] or mode != record["git_mode"]):
                    mismatches.append(record["path"])
                records.append({
                    "path": record["path"], "sha256": actual, "bytes": len(data),
                    "git_mode": mode, "link_target": entry.linkname if entry and entry.issym() else None,
                    "skill": record["path"].endswith("SKILL.md"),
                })
        source = {
            "framework_id": manifest["framework_id"], "slug": manifest["framework_slug"],
            "commit": manifest["commit_sha"], "sealed": manifest["sealed"],
            "manifest_sha256": digest(manifest_bytes), "snapshot_overall_sha256": manifest["overall_sha256"],
            "included_files": len(records), "skill_files": sum(record["skill"] for record in records),
            "excluded": manifest["excluded_files"], "archive_entry_count": len(members),
            "unmanifested_entries": sorted(set(members) - {record["path"] for record in records}),
            "mismatches": mismatches, "files": records,
        }
        if (manifest["commit_sha"] != revision or manifest["framework_id"] != f"fmk:{slug}"
                or not manifest["sealed"] or source["skill_files"] != skill_count
                or digest(manifest_bytes) != expected_manifests[slug]):
            mismatches.append("pinned identity, manifest hash, seal or skill count mismatch")
        sources.append(source)
    write_json(args.out / "corpus-current.json", {
        "captured_at": captured,
        "method": "Compare regular-file bytes, symlink target bytes, mode bits and archive membership without extracting links.",
        "sources": sources,
    })
    failed = bool(drift) or any(source["mismatches"] or source["unmanifested_entries"] for source in sources)
    print(json.dumps({
        "head": head, "checked_source_paths": len(files), "drift": drift,
        "corpus": [{key: source[key] for key in ["framework_id", "included_files", "skill_files", "mismatches"]} for source in sources],
        "valid": not failed,
    }))
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
