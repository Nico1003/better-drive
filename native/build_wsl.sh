#!/usr/bin/env bash
# Baut die Kombi-Werkzeuge lokal in WSL (Ubuntu mit Docker Engine), genau wie die Action "Kombi-Werkzeuge bauen":
# native/build.sh mit den Tests von cluster-render, Ergebnis in tools/ und mgu-repo.json (prüfen, committen).
# Aufruf aus Windows: powershell -File native\build_wsl.ps1   (oder in WSL: bash native/build_wsl.sh)
# MK_TEST=0: ohne die Tests.  MK_WORK: Arbeitsordner (Standard /var/tmp/mk-kombi, bleibt für den nächsten Bau).
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)

# Node: in /usr/local/bin liegt Node 8 für unsere Node-8-Prüfungen; patch_tools.js und assemble.js brauchen ein neueres
# (apt: /usr/bin/node). Das erste Node ab Version 10 auf dem Weg gewinnt.
pick_node() {
  local n v
  for n in /usr/bin/node $(type -ap node); do
    [ -x "$n" ] || continue
    v=$("$n" -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
    if [ "$v" -ge 10 ]; then dirname "$n"; return 0; fi
  done
  return 1
}
NODE_DIR=$(pick_node) || { echo "kein Node ab Version 10 gefunden (apt-get install nodejs)" >&2; exit 1; }
export PATH="$NODE_DIR:$PATH"

command -v make >/dev/null || { echo "make fehlt (apt-get install make)" >&2; exit 1; }
command -v docker >/dev/null || { echo "docker fehlt (apt-get install docker.io docker-buildx)" >&2; exit 1; }
docker info >/dev/null 2>&1 || { echo "Docker läuft nicht (systemctl start docker)" >&2; exit 1; }

export MK_TEST=${MK_TEST:-1}
export MK_WORK=${MK_WORK:-/var/tmp/mk-kombi}
mkdir -p "$MK_WORK"
echo "== Node $(node --version), $(docker --version), Arbeitsordner $MK_WORK, Tests $MK_TEST"
exec bash "$HERE/build.sh"
