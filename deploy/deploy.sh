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
# на медленном канале загрузка иногда обрывается по таймауту
for n in 1 2 3; do (cd .deploy && railway up --website --no-gitignore --detach "$@") && break; [ $n = 3 ] && exit 1; echo "обрыв, попытка $((n + 1))"; sleep 5; done
node deploy/check.mjs after
