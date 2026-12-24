#!/bin/bash
# Сборка и отправка на Railway (статический Website, без контейнера).
# Проект должен быть привязан к папке .deploy: cd .deploy && railway link
set -euo pipefail
cd "$(dirname "$0")/.."
node scripts/pack.mjs
npx vite build
mkdir -p .deploy
node deploy/check.mjs before
rsync -a --delete --checksum dist/ .deploy/
[ -n "${ONLY_BUILD:-}" ] && exit 0
(cd .deploy && railway up --website --no-gitignore --detach "$@")
node deploy/check.mjs after
