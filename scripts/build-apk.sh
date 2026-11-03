#!/usr/bin/env bash
# build-apk.sh — Gera a APK debug ou release do AlEx Grid
#
# Uso:
#   ./scripts/build-apk.sh              # APK debug
#   ./scripts/build-apk.sh --release    # APK release
#
# Pré-requisitos:
#   - Node.js 22+, npm
#   - Java JDK 17+ no PATH
#   - Android SDK com ANDROID_HOME configurado
#   - mobile/ já configurado (node scripts/setup.mjs)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MOBILE="$ROOT/mobile"

echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  AlEx Grid — Build APK Android"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

cd "$MOBILE"

# Verificar se o android/ existe; se não, rodar setup
if [ ! -d "$MOBILE/android" ]; then
  echo "→ Projeto Android não encontrado. Executando setup…"
  node scripts/setup.mjs
fi

node scripts/build.mjs "$@"
