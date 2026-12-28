#!/usr/bin/env bash
# Build Tabulator on a Linux/Ubuntu system (mirrors build.ps1).
#
# Runs the full local gate sequence: prerequisite check, dependency install
# from the lockfile, lint, typecheck, unit tests and the production build.
#
# Usage:
#   ./build.sh            # ci + lint + typecheck + test:unit + build
#   ./build.sh --e2e      # also run the Playwright e2e suite afterwards
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$REPO_ROOT"

RUN_E2E=0
for arg in "$@"; do
	case "$arg" in
		--e2e) RUN_E2E=1 ;;
		*) echo "Unknown option: $arg" >&2; exit 2 ;;
	esac
done

run() {
	echo "> $*"
	"$@"
}

if [ -f ./checkreqs.sh ]; then
	bash ./checkreqs.sh
fi

run npm ci
run npm run lint
run npm run typecheck
run npm run test:unit
run npm run build

if [ "$RUN_E2E" -eq 1 ]; then
	run npm run test:e2e
fi

echo "Build complete."
