#!/usr/bin/env bash
# Check that the prerequisites for building Tabulator are available.
#
# Verifies Node.js (major version pinned in mise.toml) and npm are installed
# and new enough. Exits non-zero when something is missing or too old.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$REPO_ROOT"

# Default minimum Node major; overridden by the pin in mise.toml when present.
REQUIRED_NODE_MAJOR=24

if [ -f mise.toml ]; then
	pinned_node="$(sed -n 's/^[[:space:]]*node[[:space:]]*=[[:space:]]*"\([0-9][0-9]*\)".*/\1/p' mise.toml | head -n1)"
	if [ -n "$pinned_node" ]; then
		REQUIRED_NODE_MAJOR="$pinned_node"
	fi
fi

status=0

echo "Checking build prerequisites..."

if command -v node >/dev/null 2>&1; then
	node_version="$(node --version)"
	node_major="${node_version#v}"
	node_major="${node_major%%.*}"
	if [ "$node_major" -ge "$REQUIRED_NODE_MAJOR" ]; then
		echo "  ok    node $node_version (need >= $REQUIRED_NODE_MAJOR per mise.toml)"
	else
		echo "  FAIL  node $node_version is too old; need >= $REQUIRED_NODE_MAJOR"
		status=1
	fi
else
	echo "  FAIL  node not found. Install Node.js >= $REQUIRED_NODE_MAJOR (e.g. nvm install $REQUIRED_NODE_MAJOR, or apt)."
	status=1
fi

if command -v npm >/dev/null 2>&1; then
	npm_version="$(npm --version)"
	echo "  ok    npm $npm_version"
else
	echo "  FAIL  npm not found. npm ships with Node.js; reinstall Node."
	status=1
fi

if [ "$status" -eq 0 ]; then
	echo "All prerequisites satisfied."
else
	echo "Missing or outdated prerequisites." >&2
fi

exit "$status"
