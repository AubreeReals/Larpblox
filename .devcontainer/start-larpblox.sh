#!/usr/bin/env bash
set -euo pipefail

if curl --fail --silent http://127.0.0.1:19867/api/healthz >/dev/null; then
  exit 0
fi

nohup env PORT=19867 corepack pnpm --filter @workspace/api-server run start:built \
  >/tmp/larpblox-codespace.log 2>&1 </dev/null &

for _ in $(seq 1 30); do
  if curl --fail --silent http://127.0.0.1:19867/api/healthz >/dev/null; then
    echo "Larpblox is ready on port 19867."
    exit 0
  fi
  sleep 1
done

echo "Larpblox did not start. Recent server output:"
tail -n 40 /tmp/larpblox-codespace.log
exit 1
