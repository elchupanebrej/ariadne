#!/usr/bin/env bash
set -euo pipefail

# Ariadne source freshness pre-commit check
# Verifies that registered evidence sources have not drifted from current disk content.

echo "Checking Ariadne epistemic source freshness..."

# Ensure ariadne CLI can be found in PATH, local node_modules, or package root
if [ -d "./node_modules/.bin" ]; then
  export PATH="./node_modules/.bin:$PATH"
fi

if ! command -v ariadne >/dev/null 2>&1 && [ -f "./dist/cli/index.js" ]; then
  ariadne() {
    node "./dist/cli/index.js" "$@"
  }
fi

if ! ariadne freshness --assert-clean; then
  echo "ERROR: Epistemic source drift detected! Source files have changed without revalidation." >&2
  echo "Run 'ariadne freshness' or revalidate evidence before committing." >&2
  exit 1
fi
echo "Ariadne source freshness: clean."
