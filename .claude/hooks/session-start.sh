#!/bin/bash
# Cloud sessions (the newsdesk routine) ship an older Node than the repo needs.
# Install the Node major in .nvmrc (same as CI and Vercel) and put it first on PATH,
# so `npm ci` passes engine-strict.
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-.}"

want=$(tr -dc '0-9' < .nvmrc)
dir="$HOME/.local/node-v$want"

if [ ! -x "$dir/bin/node" ]; then
  version=$(curl -fsSL https://nodejs.org/dist/index.json |
    python3 -I -c "import json,sys; print(next(x['version'] for x in json.load(sys.stdin) if x['version'].startswith('v$want.')))")
  case "$(uname -m)" in x86_64) arch=x64 ;; aarch64|arm64) arch=arm64 ;; *) echo "unsupported arch" >&2; exit 1 ;; esac
  tmp=$(mktemp -d)
  curl -fsSL "https://nodejs.org/dist/$version/node-$version-linux-$arch.tar.xz" | tar -xJ -C "$tmp" --strip-components=1
  rm -rf "$dir"
  mkdir -p "$(dirname "$dir")"
  mv "$tmp" "$dir"
fi

export PATH="$dir/bin:$PATH"
if [ -n "${CLAUDE_ENV_FILE:-}" ]; then
  echo "export PATH=\"$dir/bin:\$PATH\"" >> "$CLAUDE_ENV_FILE"
fi

# Install packages only when the manifests (or this script) changed since the last good install.
hashes=node_modules/.session-start.sha256
if ! sha256sum --check --status "$hashes" 2>/dev/null; then
  rm -f "$hashes"
  npm install --no-audit --no-fund
  sha256sum .claude/hooks/session-start.sh .nvmrc package.json package-lock.json > "$hashes"
fi
