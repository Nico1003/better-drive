#!/usr/bin/env bash
# Baut unsere Fassung von cluster-render und waze-on-cluster und legt sie in tools/ ab (siehe docs/m_cluster.md; lokal unter
# Windows: native/build_wsl.ps1).
# Braucht git, node und docker (linux/amd64; die Build-Images von upstream: Ubuntu 18.04 wie das Head Unit, Rust).
# MK_TEST=1: vorher die Tests von cluster-render (im Build-Image).  MK_WORK=<Ordner>: dort arbeiten (sonst temporär).
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
REPO=$(dirname "$HERE")
URL=$(node -p "require('$HERE/pins.json').upstream")
COMMIT=$(node -p "require('$HERE/pins.json').commit")
WORK=${MK_WORK:-$(mktemp -d)}
UP="$WORK/idrive-apps"

echo "== upstream $URL @ $COMMIT -> $UP"
rm -rf "$UP"
git clone -q -c core.autocrlf=false "$URL" "$UP"
git -C "$UP" checkout -q "$COMMIT"

echo "== Patch"
node "$HERE/patch_tools.js" "$UP"

if [ "${MK_TEST:-0}" = "1" ]; then
  echo "== Tests cluster-render (im Build-Image)"
  make -C "$UP/native/cluster-render" test-x86
fi

echo "== Bauen (docker)"
make -C "$UP/native/cluster-render" target
make -C "$UP/native/waze-on-cluster" target

echo "== nach tools/"
node "$HERE/assemble.js" "$UP" "$REPO"
echo "fertig: tools/cluster-render, tools/waze-on-cluster und mgu-repo.json geändert (prüfen, committen)"
