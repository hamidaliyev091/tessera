#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"

now_ms() {
  if date +%s%3N >/dev/null 2>&1; then
    date +%s%3N
  else
    python3 -c 'import time; print(int(time.time() * 1000))'
  fi
}

env_value() {
  local key="$1" fallback="${2:-}"
  if [ -f .env ]; then
    local value
    value="$(grep -E "^${key}=" .env | tail -n 1 | cut -d= -f2- || true)"
    if [ -n "$value" ]; then
      printf '%s' "$value"
      return
    fi
  fi
  printf '%s' "$fallback"
}

START_MS="$(now_ms)"

PG_USER="$(env_value POSTGRES_USER tessera)"
PG_DB="$(env_value POSTGRES_DB tessera_lab)"
REDIS_PASSWORD="$(env_value REDIS_PASSWORD '')"

docker compose exec -T postgres psql -U "$PG_USER" -d "$PG_DB" -v ON_ERROR_STOP=1 -f /sql/schema.sql -f /sql/seed.sql
if [ -n "$REDIS_PASSWORD" ]; then
  docker compose exec -T redis redis-cli --no-auth-warning -a "$REDIS_PASSWORD" FLUSHALL
else
  docker compose exec -T redis redis-cli FLUSHALL
fi

# Clear in-process Caddy edge rate-limit zones as well (Redis FLUSHALL and a
# Caddy config reload both preserve them; a restart clears them), so rehearsal
# runs start from a deterministic state (~1-2s extra).
if [ -n "$(docker compose ps -q caddy 2>/dev/null || true)" ]; then
  docker compose restart caddy >/dev/null 2>&1 || true
  sleep 1.5
fi

RECEIPTS_DIR="$REPO_ROOT/packages/backend/receipts"
if [ -d "$RECEIPTS_DIR" ]; then
  find "$RECEIPTS_DIR" -maxdepth 1 -type f -name 'receipt-*.txt' \
    ! -name 'receipt-1001.txt' \
    ! -name 'receipt-1002.txt' \
    -delete
fi

END_MS="$(now_ms)"
ELAPSED_MS=$((END_MS - START_MS))
echo "Demo reset complete in ${ELAPSED_MS} ms"
