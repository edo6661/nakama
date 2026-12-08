#!/usr/bin/env bash
# portfolio demo only: wipe business data then re-seed. keeps migrations + pph21_ter_rates.
set -euo pipefail

APP_DIR="${APP_DIR:-/home/fendi/my-apps/nakama}"
LOG_DIR="${LOG_DIR:-$APP_DIR/logs}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
ENV_FILE="${ENV_FILE:-.env.prod}"

cd "$APP_DIR"
mkdir -p "$LOG_DIR"

# read only DB identity from env file (strip optional quotes)
env_get() {
  local key="$1" raw
  raw="$(grep -E "^${key}=" "$ENV_FILE" | tail -n1 | cut -d= -f2- || true)"
  raw="${raw%\"}"
  raw="${raw#\"}"
  raw="${raw%\'}"
  raw="${raw#\'}"
  printf '%s' "$raw"
}

DB_USER="$(env_get DB_USER)"
DB_NAME="$(env_get DB_NAME)"
DB_USER="${DB_USER:-nakama}"
DB_NAME="${DB_NAME:-nakama_hris}"
STAMP="$(TZ=Asia/Jakarta date '+%Y-%m-%d %H:%M:%S %Z')"
LOG_FILE="$LOG_DIR/demo-daily-reset.$(TZ=Asia/Jakarta date '+%Y%m%d').log"

exec >>"$LOG_FILE" 2>&1
echo "===== demo daily reset start: $STAMP ====="

compose() {
  docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" "$@"
}

echo "[1/2] truncating public tables (keep schema_migrations, pph21_ter_rates)"
compose exec -T postgres psql -v ON_ERROR_STOP=1 -U "$DB_USER" -d "$DB_NAME" <<'SQL'
DO $$
DECLARE
  stmt text;
BEGIN
  SELECT 'TRUNCATE TABLE ' || string_agg(format('%I.%I', schemaname, tablename), ', ')
         || ' RESTART IDENTITY CASCADE'
    INTO stmt
  FROM pg_tables
  WHERE schemaname = 'public'
    AND tablename NOT IN ('schema_migrations', 'pph21_ter_rates');
  IF stmt IS NULL THEN
    RAISE NOTICE 'no tables to truncate';
  ELSE
    EXECUTE stmt;
  END IF;
END $$;
SQL

echo "[2/2] running /app/seed"
compose exec -T backend /app/seed

echo "===== demo daily reset done: $(TZ=Asia/Jakarta date '+%Y-%m-%d %H:%M:%S %Z') ====="
