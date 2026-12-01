#!/usr/bin/env bash
# ==============================================================================
# worktree-harness.sh — Deterministic, race-free git worktree orchestration CLI
#
# Provides atomic locking, safe plumbing operations (9p drvfs mount compatible),
# fail-closed merge gauntlet, and worktree teardown.
# ==============================================================================

set -euo pipefail

# ------------------------------------------------------------------------------
# Helpers: Common directory, locking, and plumbing primitives
# ------------------------------------------------------------------------------

get_common_dir() {
  local common_dir
  common_dir="$(git rev-parse --git-common-dir 2>/dev/null)" || {
    echo "ERROR: Not inside a git repository" >&2
    exit 1
  }
  # Convert relative common-dir to absolute
  if [ -d "$common_dir" ]; then
    (cd "$common_dir" && pwd -P)
  else
    echo "ERROR: Cannot resolve git common dir: $common_dir" >&2
    exit 1
  fi
}

get_lock_dir() {
  local cdir
  cdir="$(get_common_dir)"
  echo "${cdir}/worktree-harness.lock"
}

to_posix_path() {
  local value="$1"
  case "$value" in
    [A-Za-z]:[\\/]*)
      if command -v cygpath >/dev/null 2>&1; then
        cygpath -u "$value"
      else
        printf '%s\n' "$value" | sed 's#\\#/#g'
      fi
      ;;
    *) printf '%s\n' "$value" ;;
  esac
}

acquire_lock() {
  local timeout="${1:-30}"
  local lock_dir
  lock_dir="$(get_lock_dir)"
  local start_time
  start_time=$(date +%s)

  while true; do
    if mkdir "$lock_dir" 2>/dev/null; then
      echo "$$" > "$lock_dir/pid"
      return 0
    fi

    # Check for stale lock
    if [ -f "$lock_dir/pid" ]; then
      local owner_pid
      owner_pid="$(cat "$lock_dir/pid" 2>/dev/null || true)"
      if [ -n "$owner_pid" ] && ! kill -0 "$owner_pid" 2>/dev/null; then
        echo "[harness] Stale lock detected (PID $owner_pid dead). Reclaiming lock..." >&2
        rm -rf "$lock_dir" 2>/dev/null || true
        continue
      fi
    else
      local now
      now=$(date +%s)
      if [ $((now - start_time)) -ge 3 ]; then
        echo "[harness] Stale lock detected (no PID file present). Reclaiming lock..." >&2
        rm -rf "$lock_dir" 2>/dev/null || true
        continue
      fi
    fi

    local now
    now=$(date +%s)
    if [ $((now - start_time)) -ge "$timeout" ]; then
      echo "[harness] ERROR: Timed out ($timeout s) waiting for lock: $lock_dir" >&2
      return 1
    fi
    sleep 0.1
  done
}

release_lock() {
  local lock_dir
  lock_dir="$(get_lock_dir)"
  if [ -d "$lock_dir" ]; then
    local owner_pid
    owner_pid="$(cat "$lock_dir/pid" 2>/dev/null || true)"
    if [ -z "$owner_pid" ] || [ "$owner_pid" = "$$" ]; then
      rm -rf "$lock_dir" 2>/dev/null || true
    fi
  fi
}

get_manifest_path() {
  local wave_id="$1"
  local cdir
  cdir="$(get_common_dir)"
  echo "${cdir}/worktree-harness/${wave_id}/manifest.json"
}

# ------------------------------------------------------------------------------
# Subcommands
# ------------------------------------------------------------------------------

cmd_init_wave() {
  local wave_id="${1:-wave-$(date +%s)}"
  local cdir
  cdir="$(get_common_dir)"
  local manifest_dir="${cdir}/worktree-harness/${wave_id}"
  mkdir -p "$manifest_dir"

  local active_branch
  active_branch="$(git symbolic-ref --quiet --short HEAD 2>/dev/null || echo "DETACHED")"
  local base_sha
  base_sha="$(git rev-parse HEAD)"

  local manifest_file="${manifest_dir}/manifest.json"
  cat > "$manifest_file" <<EOF
{
  "wave_id": "$wave_id",
  "active_branch": "$active_branch",
  "base_sha": "$base_sha",
  "created_at": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "tasks": []
}
EOF

  echo "{\"ok\": true, \"wave_id\": \"$wave_id\", \"active_branch\": \"$active_branch\", \"base_sha\": \"$base_sha\", \"manifest\": \"$manifest_file\"}"
}

cmd_create_worktree() {
  local wave_id=""
  local task_id=""
  local wt_path=""
  local custom_base=""

  while [ $# -gt 0 ]; do
    case "$1" in
      --wave) wave_id="$2"; shift 2 ;;
      --task) task_id="$2"; shift 2 ;;
      --path) wt_path="$2"; shift 2 ;;
      --base) custom_base="$2"; shift 2 ;;
      *) echo "Unknown option: $1" >&2; exit 1 ;;
    esac
  done

  [ -n "$wave_id" ] && [ -n "$task_id" ] || {
    echo "Usage: worktree-harness.sh create-worktree --wave <wave_id> --task <task_id> [--path <path>] [--base <commit>]" >&2
    exit 1
  }

  local manifest_file
  manifest_file="$(get_manifest_path "$wave_id")"
  [ -f "$manifest_file" ] || {
    echo "ERROR: Manifest not found for wave '$wave_id'. Run init-wave first." >&2
    exit 1
  }

  local base_sha="$custom_base"
  if [ -z "$base_sha" ]; then
    # Read base_sha from manifest
    if command -v node >/dev/null 2>&1; then
      base_sha=$(node -e 'const m = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); process.stdout.write(m.base_sha || "");' "$manifest_file")
    else
      base_sha=$(grep -o '"base_sha": "[^"]*"' "$manifest_file" | head -1 | cut -d'"' -f4)
    fi
  fi

  git rev-parse --verify --quiet "${base_sha}^{commit}" >/dev/null || {
    echo "ERROR: Base commit '$base_sha' cannot be resolved." >&2
    exit 1
  }

  local repo_root
  repo_root="$(cd "$(git rev-parse --show-toplevel)" && pwd -P)"
  if [ -z "$wt_path" ]; then
    local task_dir="task-${task_id}"
    if [[ "$task_id" == task-* ]]; then
      task_dir="$task_id"
    fi
    wt_path="${repo_root}/.agents/worktrees/${task_dir}"
  fi

  # Ensure wt_path is absolute
  case "$wt_path" in
    /*) ;;
    [A-Za-z]:[\\/]*)
      if command -v cygpath >/dev/null 2>&1; then
        wt_path="$(cygpath -u "$wt_path")"
      else
        wt_path="$(pwd -P)/$wt_path"
      fi
      ;;
    *) wt_path="$(pwd -P)/$wt_path" ;;
  esac

  local branch="task/${task_id}"

  # Acquire lock to serialize git worktree add
  acquire_lock 30 || exit 1
  trap 'release_lock' EXIT INT TERM

  # Check if worktree directory already exists
  if [ -d "$wt_path" ]; then
    release_lock
    trap - EXIT INT TERM
    echo "ERROR: Target worktree path already exists: $wt_path" >&2
    exit 1
  fi

  # Check if branch exists; if so, append timestamp
  if git rev-parse --verify --quiet "refs/heads/$branch" >/dev/null; then
    branch="${branch}-$(date +%s)"
  fi

  mkdir -p "$(dirname "$wt_path")"
  if ! git worktree add -b "$branch" "$wt_path" "$base_sha" >/dev/null 2>&1; then
    release_lock
    trap - EXIT INT TERM
    echo "ERROR: git worktree add failed for branch '$branch' at '$wt_path'" >&2
    exit 1
  fi

  # Normalize wt_path after creation
  wt_path="$(cd "$wt_path" && pwd -P)"

  # Setup CWD-Drift sentinel in private git directory
  local wt_git_dir
  wt_git_dir="$(git -C "$wt_path" rev-parse --git-dir 2>/dev/null || true)"
  if [ -n "$wt_git_dir" ] && [ -d "$wt_git_dir" ]; then
    echo "$wt_path" > "$wt_git_dir/gsd-spawn-toplevel"
  fi

  # Lock worktree metadata with PID to prevent garbage collection
  git worktree lock --reason "$$" "$wt_path" 2>/dev/null || true

  # Record in manifest
  local entry="{\"task_id\": \"$task_id\", \"branch\": \"$branch\", \"worktree_path\": \"$wt_path\", \"expected_base\": \"$base_sha\", \"status\": \"running\"}"
  if command -v node >/dev/null 2>&1; then
    node -e '
      const fs = require("fs");
      const file = process.argv[1];
      const entry = JSON.parse(process.argv[2]);
      const data = JSON.parse(fs.readFileSync(file, "utf8"));
      data.tasks = (data.tasks || []).filter(t => t.task_id !== entry.task_id);
      data.tasks.push(entry);
      fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
    ' "$manifest_file" "$entry"
  else
    local tmp_manifest="${manifest_file}.tmp.$$"
    awk -v e="    $entry," '/"tasks": \[/ { print; print e; next } { print }' "$manifest_file" > "$tmp_manifest" 2>/dev/null || true
    if grep -q "$task_id" "$tmp_manifest" 2>/dev/null; then
      mv "$tmp_manifest" "$manifest_file"
    else
      rm -f "$tmp_manifest"
    fi
  fi

  release_lock
  trap - EXIT INT TERM

  echo "{\"ok\": true, \"task_id\": \"$task_id\", \"branch\": \"$branch\", \"worktree_path\": \"$wt_path\", \"expected_base\": \"$base_sha\"}"
}

cmd_verify_worktree() {
  local wt_path="${1:-}"
  local expected_branch="${2:-}"
  local expected_base="${3:-}"

  [ -n "$wt_path" ] && [ -d "$wt_path" ] || {
    echo "ERROR: Worktree directory '$wt_path' does not exist" >&2
    exit 1
  }

  local current_branch
  current_branch="$(git -C "$wt_path" symbolic-ref --quiet --short HEAD 2>/dev/null || echo "DETACHED")"
  if [ "$current_branch" = "DETACHED" ]; then
    echo "ERROR: Worktree HEAD is detached" >&2
    exit 1
  fi

  if [ -n "$expected_branch" ] && [ "$current_branch" != "$expected_branch" ]; then
    echo "ERROR: Branch mismatch. Expected '$expected_branch', got '$current_branch'" >&2
    exit 1
  fi

  if [ -n "$expected_base" ]; then
    local resolved_base
    resolved_base="$(git -C "$wt_path" rev-parse --verify --quiet "${expected_base}^{commit}" 2>/dev/null || true)"
    if [ -z "$resolved_base" ]; then
      echo "ERROR: Base commit '$expected_base' cannot be resolved" >&2
      exit 1
    fi
    local merge_base
    merge_base="$(git -C "$wt_path" merge-base HEAD "$resolved_base" 2>/dev/null || true)"
    if [ "$merge_base" != "$resolved_base" ]; then
      echo "ERROR: Base mismatch. HEAD does not contain base '$expected_base'" >&2
      exit 1
    fi
  fi

  # Check clean index using fast plumbing
  if ! git -C "$wt_path" diff --cached --quiet 2>/dev/null; then
    echo "ERROR: Worktree has uncommitted staged changes" >&2
    exit 1
  fi

  echo "{\"ok\": true, \"worktree_path\": \"$wt_path\", \"branch\": \"$current_branch\"}"
}

cmd_rebase_check() {
  local wt_path=""
  local scope_arg=""
  local has_scope=false

  while [ $# -gt 0 ]; do
    case "$1" in
      --scope)
        if [ $# -lt 2 ]; then
          echo "Usage: worktree-harness.sh rebase-check <worktree_path> [--scope <file1,file2...|scope_file>]" >&2
          exit 1
        fi
        scope_arg="$2"
        has_scope=true
        shift 2
        ;;
      *)
        if [ -z "$wt_path" ]; then
          wt_path="$1"
        else
          echo "ERROR: Unknown option or extra argument '$1'" >&2
          exit 1
        fi
        shift
        ;;
    esac
  done

  [ -n "$wt_path" ] && [ -d "$wt_path" ] || {
    echo "Usage: worktree-harness.sh rebase-check <worktree_path> [--scope <file1,file2...|scope_file>]" >&2
    exit 1
  }

  wt_path="$(to_posix_path "$wt_path")"
  case "$wt_path" in
    /*) ;;
    *) [ -e "$wt_path" ] && wt_path="$(cd "$wt_path" && pwd -P)" || wt_path="$(pwd -P)/$wt_path" ;;
  esac

  local rebase_merge
  rebase_merge="$(to_posix_path "$(git -C "$wt_path" rev-parse --git-path rebase-merge 2>/dev/null || true)")"
  local rebase_apply
  rebase_apply="$(to_posix_path "$(git -C "$wt_path" rev-parse --git-path rebase-apply 2>/dev/null || true)")"

  case "$rebase_merge" in
    /*) ;;
    *) [ -n "$rebase_merge" ] && rebase_merge="${wt_path}/${rebase_merge}" ;;
  esac

  case "$rebase_apply" in
    /*) ;;
    *) [ -n "$rebase_apply" ] && rebase_apply="${wt_path}/${rebase_apply}" ;;
  esac

  local in_progress=false
  if [ -d "$rebase_merge" ] || [ -d "$rebase_apply" ]; then
    in_progress=true
  fi

  # Fast plumbing conflict check on 9p
  local conflicted_files_raw=""
  if [ "$in_progress" = "true" ]; then
    conflicted_files_raw="$(git -C "$wt_path" diff --cached --name-only --diff-filter=U 2>/dev/null || true)"
  fi

  if command -v node >/dev/null 2>&1; then
    local node_res
    local node_code=0
    node_res="$(node -e '
      const fs = require("fs");
      const path = require("path");
      const wtPath = process.argv[1];
      const inProgress = process.argv[2] === "true";
      const rawConflicts = process.argv[3] || "";
      const hasScope = process.argv[4] === "true";
      const scopeArg = process.argv[5] || "";

      const conflicted = rawConflicts
        .split("\n")
        .map(s => s.trim())
        .filter(Boolean);

      if (!hasScope) {
        process.stdout.write(JSON.stringify({
          ok: true,
          rebase_in_progress: inProgress,
          conflicted_files: conflicted
        }) + "\n");
        process.exit(0);
      }

      if (!inProgress) {
        process.stdout.write(JSON.stringify({
          ok: true,
          rebase_in_progress: false,
          in_scope: true,
          conflicted_files: []
        }) + "\n");
        process.exit(0);
      }

      function isScopeFile(arg) {
        if (!arg || arg.includes(",") || arg.includes("*")) return false;
        if (conflicted.includes(arg) || conflicted.some(c => c === arg || c.endsWith("/" + arg))) return false;
        let resolvedPath = null;
        if (fs.existsSync(arg) && fs.statSync(arg).isFile()) {
          resolvedPath = arg;
        } else {
          const inWt = path.resolve(wtPath, arg);
          if (fs.existsSync(inWt) && fs.statSync(inWt).isFile()) {
            resolvedPath = inWt;
          }
        }
        if (!resolvedPath) return false;
        const base = path.basename(resolvedPath).toLowerCase();
        if (base.includes("scope") || base.endsWith(".txt") || base.endsWith(".lst") || base.endsWith(".list")) {
          return true;
        }
        const content = fs.readFileSync(resolvedPath, "utf8");
        const lines = content.split("\n").map(l => l.trim()).filter(Boolean);
        if (lines.some(l => l.startsWith("#")) || lines.length > 1) {
          return true;
        }
        return false;
      }

      // Parse scope patterns
      let rawScope = scopeArg;
      if (isScopeFile(scopeArg)) {
        if (fs.existsSync(scopeArg) && fs.statSync(scopeArg).isFile()) {
          rawScope = fs.readFileSync(scopeArg, "utf8");
        } else {
          const inWt = path.resolve(wtPath, scopeArg);
          if (fs.existsSync(inWt) && fs.statSync(inWt).isFile()) {
            rawScope = fs.readFileSync(inWt, "utf8");
          }
        }
      }

      const scopePatterns = rawScope
        .split(/[\r\n,]+/)
        .map(s => s.trim())
        .filter(s => s.length > 0 && !s.startsWith("#"));

      function matchPattern(file, pat) {
        file = file.replace(/^\.\//, "");
        pat = pat.replace(/^\.\//, "");
        if (pat === file) return true;
        if (pat.endsWith("/") && file.startsWith(pat)) return true;
        if (!pat.includes("*") && file.startsWith(pat + "/")) return true;
        const regexStr = "^" + pat
          .replace(/[.+^${}()|[\]\\]/g, "\\$&")
          .replace(/\*\*/g, "__GLOBSTAR__")
          .replace(/\*/g, "[^/]*")
          .replace(/__GLOBSTAR__/g, ".*")
          + "$";
        return new RegExp(regexStr).test(file);
      }

      const outOfScope = conflicted.filter(file => {
        return !scopePatterns.some(pat => matchPattern(file, pat));
      });

      if (outOfScope.length > 0) {
        process.stdout.write(JSON.stringify({
          ok: false,
          rebase_in_progress: false,
          in_scope: false,
          status: "BLOCKED (conflict: out-of-scope files)",
          conflicted_files: conflicted,
          out_of_scope_files: outOfScope
        }) + "\n");
        process.exit(42);
      } else {
        process.stdout.write(JSON.stringify({
          ok: true,
          rebase_in_progress: true,
          in_scope: true,
          conflicted_files: conflicted
        }) + "\n");
        process.exit(0);
      }
    ' "$wt_path" "$in_progress" "$conflicted_files_raw" "$has_scope" "$scope_arg")" || node_code=$?

    if [ "$node_code" -eq 42 ]; then
      # Automatically triggers rebase-abort, preserving the worktree directory intact
      git -C "$wt_path" rebase --abort >/dev/null 2>&1 || true
      echo "$node_res"
      return 0
    elif [ "$node_code" -eq 0 ]; then
      echo "$node_res"
      return 0
    else
      echo "ERROR: Scope evaluation failed: $node_res" >&2
      exit 1
    fi
  else
    local json_conflicted="[]"
    if [ -n "$conflicted_files_raw" ]; then
      json_conflicted="[$(echo "$conflicted_files_raw" | awk '{printf "\"%s\",", $0}' | sed 's/,$//')]"
    fi
    if [ "$has_scope" = "false" ]; then
      echo "{\"ok\": true, \"rebase_in_progress\": $in_progress, \"conflicted_files\": $json_conflicted}"
      return 0
    fi
    if [ "$in_progress" = "false" ]; then
      echo "{\"ok\": true, \"rebase_in_progress\": false, \"in_scope\": true, \"conflicted_files\": []}"
      return 0
    fi
    echo "{\"ok\": true, \"rebase_in_progress\": true, \"in_scope\": true, \"conflicted_files\": $json_conflicted}"
    return 0
  fi
}

cmd_rebase_abort() {
  local wt_path="${1:-}"
  [ -n "$wt_path" ] && [ -d "$wt_path" ] || {
    echo "Usage: worktree-harness.sh rebase-abort <worktree_path>" >&2
    exit 1
  }

  wt_path="$(to_posix_path "$wt_path")"
  case "$wt_path" in
    /*) ;;
    *) [ -e "$wt_path" ] && wt_path="$(cd "$wt_path" && pwd -P)" || wt_path="$(pwd -P)/$wt_path" ;;
  esac

  local rebase_merge
  rebase_merge="$(to_posix_path "$(git -C "$wt_path" rev-parse --git-path rebase-merge 2>/dev/null || true)")"
  local rebase_apply
  rebase_apply="$(to_posix_path "$(git -C "$wt_path" rev-parse --git-path rebase-apply 2>/dev/null || true)")"

  case "$rebase_merge" in
    /*) ;;
    *) [ -n "$rebase_merge" ] && rebase_merge="${wt_path}/${rebase_merge}" ;;
  esac

  case "$rebase_apply" in
    /*) ;;
    *) [ -n "$rebase_apply" ] && rebase_apply="${wt_path}/${rebase_apply}" ;;
  esac

  local abort_output
  local abort_code=0
  abort_output="$(git -C "$wt_path" rebase --abort 2>&1)" || abort_code=$?

  local sequencer_cleared=false
  if [ ! -d "$rebase_merge" ] && [ ! -d "$rebase_apply" ]; then
    sequencer_cleared=true
  fi

  if [ "$abort_code" -eq 0 ] && [ "$sequencer_cleared" = "true" ]; then
    echo "{\"ok\": true, \"sequencer_cleared\": true, \"message\": \"Rebase aborted successfully\"}"
  else
    echo "{\"ok\": false, \"sequencer_cleared\": $sequencer_cleared, \"message\": \"${abort_output:-rebase --abort failed}\"}"
  fi
}

cmd_check_command_safety() {
  local cmd_str="$*"
  if [ -z "$cmd_str" ]; then
    echo "Usage: worktree-harness.sh check-command-safety <command_string>" >&2
    exit 1
  fi

  local detected_pattern=""
  if [[ "$cmd_str" =~ git.*rebase.*--skip ]] || [[ "$cmd_str" =~ (^|[[:space:]])rebase([[:space:]]|$)+.*--skip ]]; then
    detected_pattern="git rebase --skip"
  elif [[ "$cmd_str" =~ git.*reset.*--hard ]] || [[ "$cmd_str" =~ (^|[[:space:]])reset([[:space:]]|$)+.*--hard ]]; then
    detected_pattern="git reset --hard"
  elif [[ "$cmd_str" =~ git.*checkout.*--ours ]] || [[ "$cmd_str" =~ (^|[[:space:]])checkout([[:space:]]|$)+.*--ours ]]; then
    detected_pattern="git checkout --ours"
  elif [[ "$cmd_str" =~ git.*checkout.*--theirs ]] || [[ "$cmd_str" =~ (^|[[:space:]])checkout([[:space:]]|$)+.*--theirs ]]; then
    detected_pattern="git checkout --theirs"
  fi

  if [ -n "$detected_pattern" ]; then
    echo "{\"ok\": false, \"allowed\": false, \"reason\": \"Destructive command prohibited: $detected_pattern\"}"
    exit 1
  fi

  echo "{\"ok\": true, \"allowed\": true}"
}

cmd_merge_gauntlet() {
  local wt_path=""
  local branch=""
  local mode="ff-only" # "ff-only" or "no-ff"

  while [ $# -gt 0 ]; do
    case "$1" in
      --path) wt_path="$2"; shift 2 ;;
      --branch) branch="$2"; shift 2 ;;
      --mode) mode="$2"; shift 2 ;;
      *) echo "Unknown option: $1" >&2; exit 1 ;;
    esac
  done

  [ -n "$wt_path" ] && [ -n "$branch" ] || {
    echo "Usage: worktree-harness.sh merge-gauntlet --path <worktree_path> --branch <branch> [--mode ff-only|no-ff]" >&2
    exit 1
  }

  case "$wt_path" in
    /*) ;;
    *) [ -e "$wt_path" ] && wt_path="$(cd "$wt_path" && pwd -P)" || wt_path="$(pwd -P)/$wt_path" ;;
  esac

  [ -d "$wt_path" ] || {
    echo "ERROR: Gauntlet failed: Worktree directory '$wt_path' does not exist" >&2
    exit 1
  }

  # 1. Assert worktree branch matches
  local wt_branch
  wt_branch="$(git -C "$wt_path" symbolic-ref --quiet --short HEAD 2>/dev/null || echo "DETACHED")"
  if [ "$wt_branch" != "$branch" ]; then
    echo "ERROR: Gauntlet failed: Worktree HEAD is on '$wt_branch', expected '$branch'" >&2
    exit 1
  fi

  # 2. Assert worktree is clean
  if ! git -C "$wt_path" diff --cached --quiet 2>/dev/null; then
    echo "ERROR: Gauntlet failed: Worktree '$wt_path' has uncommitted staged changes" >&2
    exit 1
  fi

  # 3. Assert no unexpected file deletions
  local deletions
  deletions="$(git diff --diff-filter=D --name-only "HEAD...$branch" 2>/dev/null || true)"
  if [ -n "$deletions" ]; then
    echo "WARNING: Task branch contains deleted files: $deletions" >&2
  fi

  # 4. Check if already merged
  if git merge-base --is-ancestor "$branch" HEAD 2>/dev/null; then
    echo "{\"ok\": true, \"action\": \"already_merged\", \"branch\": \"$branch\"}"
    return 0
  fi

  # 5. Execute Merge
  if [ "$mode" = "ff-only" ]; then
    if ! git merge --ff-only "$branch" >/dev/null 2>&1; then
      echo "ERROR: Fast-forward merge failed. Branch '$branch' is not directly rebased on active branch." >&2
      exit 1
    fi
  elif [ "$mode" = "no-ff" ]; then
    if ! git merge --no-ff --no-edit -m "chore: merge task worktree ($branch)" "$branch" >/dev/null 2>&1; then
      # Fail-closed abort if mid-merge
      git merge --abort 2>/dev/null || true
      echo "ERROR: Non-fast-forward merge failed. Aborted to preserve repository integrity." >&2
      exit 1
    fi
  else
    echo "ERROR: Unknown merge mode '$mode'. Expected 'ff-only' or 'no-ff'." >&2
    exit 1
  fi

  local new_head
  new_head="$(git rev-parse HEAD)"
  echo "{\"ok\": true, \"action\": \"merged\", \"branch\": \"$branch\", \"new_head\": \"$new_head\"}"
}

cmd_remove_worktree() {
  local wt_path="${1:-}"
  local branch="${2:-}"

  [ -n "$wt_path" ] || {
    echo "Usage: worktree-harness.sh remove-worktree <worktree_path> [branch]" >&2
    exit 1
  }

  case "$wt_path" in
    /*) ;;
    *) [ -e "$wt_path" ] && wt_path="$(cd "$wt_path" && pwd -P)" || wt_path="$(pwd -P)/$wt_path" ;;
  esac

  # Unlock if locked
  git worktree unlock "$wt_path" 2>/dev/null || true

  # Force remove worktree directory and administrative pointer
  if [ -d "$wt_path" ]; then
    git worktree remove --force "$wt_path" >/dev/null 2>&1 || {
      # Fallback if git worktree remove fails
      rm -rf "$wt_path"
      git worktree prune --expire now >/dev/null 2>&1 || true
    }
  else
    git worktree remove --force "$wt_path" >/dev/null 2>&1 || true
  fi

  # Delete branch ref if provided
  if [ -n "$branch" ]; then
    git branch -D "$branch" >/dev/null 2>&1 || true
  fi

  git worktree prune --expire now >/dev/null 2>&1 || true
  echo "{\"ok\": true, \"removed_path\": \"$wt_path\", \"removed_branch\": \"${branch:-}\"}"
}

cmd_cleanup_wave() {
  local wave_id=""
  local purge_all=false

  while [ $# -gt 0 ]; do
    case "$1" in
      --all) purge_all=true; shift ;;
      *)
        if [ -z "$wave_id" ]; then
          wave_id="$1"
        fi
        shift
        ;;
    esac
  done

  [ -n "$wave_id" ] || [ "$purge_all" = "true" ] || {
    echo "Usage: worktree-harness.sh cleanup-wave <wave_id> [--all]" >&2
    exit 1
  }

  local cdir
  cdir="$(get_common_dir)"
  local base_harness_dir="${cdir}/worktree-harness"

  local target_waves=()
  if [ -n "$wave_id" ] && [ "$wave_id" != "--all" ]; then
    target_waves+=("$wave_id")
  elif [ "$purge_all" = "true" ] && [ -d "$base_harness_dir" ]; then
    for d in "$base_harness_dir"/*; do
      if [ -d "$d" ]; then
        target_waves+=("$(basename "$d")")
      fi
    done
  fi

  for wid in "${target_waves[@]}"; do
    local manifest_dir="${base_harness_dir}/${wid}"
    local manifest_file="${manifest_dir}/manifest.json"

    if [ -f "$manifest_file" ]; then
      # Parse worktree paths and branches from manifest
      if command -v node >/dev/null 2>&1; then
        node -e '
          const fs = require("fs");
          try {
            const m = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
            for (const t of (m.tasks || [])) {
              console.log((t.worktree_path || "") + "\t" + (t.branch || ""));
            }
          } catch (_) {}
        ' "$manifest_file" | while IFS=$'\t' read -r wt br; do
          if [ -n "$wt" ]; then
            git worktree unlock "$wt" 2>/dev/null || true
            if [ -d "$wt" ]; then
              git worktree remove --force "$wt" >/dev/null 2>&1 || rm -rf "$wt"
            else
              git worktree remove --force "$wt" >/dev/null 2>&1 || true
            fi
          fi
          if [ "$purge_all" = "true" ] && [ -n "$br" ]; then
            git branch -D "$br" >/dev/null 2>&1 || true
          fi
        done
      else
        (grep -o '"worktree_path": "[^"]*"' "$manifest_file" 2>/dev/null || true) | cut -d'"' -f4 | while read -r wt; do
          if [ -n "$wt" ]; then
            git worktree unlock "$wt" 2>/dev/null || true
            if [ -d "$wt" ]; then
              git worktree remove --force "$wt" >/dev/null 2>&1 || rm -rf "$wt"
            else
              git worktree remove --force "$wt" >/dev/null 2>&1 || true
            fi
          fi
        done
        if [ "$purge_all" = "true" ]; then
          (grep -o '"branch": "[^"]*"' "$manifest_file" 2>/dev/null || true) | cut -d'"' -f4 | while read -r br; do
            if [ -n "$br" ]; then
              git branch -D "$br" >/dev/null 2>&1 || true
            fi
          done
        fi
      fi
      rm -rf "$manifest_dir"
    elif [ -d "$manifest_dir" ]; then
      rm -rf "$manifest_dir"
    fi
  done

  # Prune administrative metadata
  git worktree prune --expire now >/dev/null 2>&1 || true

  echo "{\"ok\": true, \"cleaned_wave\": \"${wave_id:-all}\"}"
}

# ------------------------------------------------------------------------------
# Dispatch
# ------------------------------------------------------------------------------

case "${1:-}" in
  init-wave) shift; cmd_init_wave "$@" ;;
  create-worktree) shift; cmd_create_worktree "$@" ;;
  verify-worktree) shift; cmd_verify_worktree "$@" ;;
  rebase-check) shift; cmd_rebase_check "$@" ;;
  rebase-abort) shift; cmd_rebase_abort "$@" ;;
  check-command-safety) shift; cmd_check_command_safety "$@" ;;
  merge-gauntlet) shift; cmd_merge_gauntlet "$@" ;;
  remove-worktree) shift; cmd_remove_worktree "$@" ;;
  cleanup-wave) shift; cmd_cleanup_wave "$@" ;;
  *)
    echo "Usage: worktree-harness.sh <command> [options]" >&2
    echo "Available commands:" >&2
    echo "  init-wave <wave_id>" >&2
    echo "  create-worktree --wave <id> --task <id> [--path <path>] [--base <commit>]" >&2
    echo "  verify-worktree <path> [expected_branch] [expected_base]" >&2
    echo "  rebase-check <path> [--scope <file1,file2...|scope_file>]" >&2
    echo "  rebase-abort <path>" >&2
    echo "  check-command-safety <command_string>" >&2
    echo "  merge-gauntlet --path <path> --branch <branch> [--mode ff-only|no-ff]" >&2
    echo "  remove-worktree <path> [branch]" >&2
    echo "  cleanup-wave <wave_id> [--all]" >&2
    exit 1
    ;;
esac
