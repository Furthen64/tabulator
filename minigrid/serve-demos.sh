#!/usr/bin/env bash
# Serve the MiniGrid demo pages with Python's built-in http.server.
#
# Unlike the repo-root serve-demos.sh this needs no build step - the demos
# only use files from this folder. Default port is 8080 so it can run
# alongside the root script (port 8000) at the same time.
#
# Usage:
#   ./minigrid/serve-demos.sh          # serve on port 8080
#   ./minigrid/serve-demos.sh 3000     # serve on a custom port
set -euo pipefail

DEMO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

PORT="${1:-8080}"

if ! command -v python3 >/dev/null 2>&1; then
	echo "python3 not found. Install Python 3 to serve the demos." >&2
	exit 1
fi

URL="http://localhost:${PORT}/index.html"
echo "Serving MiniGrid demos at $URL (Ctrl-C to stop)"

# Try to open a browser; harmless if none is available.
( xdg-open "$URL" >/dev/null 2>&1 || open "$URL" >/dev/null 2>&1 || true ) &

exec python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$DEMO_DIR"