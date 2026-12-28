#!/usr/bin/env bash
# Serve the examples/ demo gallery with Python's built-in http.server.
#
# The demo pages load the locally-built library from ../dist/, so the server
# must run from the repo root; open /examples/index.html once it is up.
#
# Usage:
#   ./serve-demos.sh          # serve on port 8000
#   ./serve-demos.sh 3000     # serve on a custom port
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$REPO_ROOT"

PORT="${1:-8000}"

if ! command -v python3 >/dev/null 2>&1; then
	echo "python3 not found. Install Python 3 to serve the demos." >&2
	exit 1
fi

if [ ! -f dist/js/tabulator.js ]; then
	echo "dist/js/tabulator.js not found - the demos need a build first." >&2
	echo "Run ./build.sh (or npm run build) and try again." >&2
	exit 1
fi

URL="http://localhost:${PORT}/examples/index.html"
echo "Serving demos at $URL (Ctrl-C to stop)"

# Try to open a browser; harmless if none is available.
( xdg-open "$URL" >/dev/null 2>&1 || open "$URL" >/dev/null 2>&1 || true ) &

exec python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$REPO_ROOT"