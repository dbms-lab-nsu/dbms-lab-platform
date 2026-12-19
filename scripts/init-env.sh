#!/usr/bin/env bash
# init-env.sh — create .env from env.production.example with generated secrets.
#
# Safe to run on a fresh server clone: it refuses to overwrite an existing
# .env, generates POSTGRES_PASSWORD and JWT_KEY locally (secrets never leave
# the server), keeps both password occurrences in sync, and self-checks.
#
# Usage:
#   scripts/init-env.sh [REPO_DIR]
# REPO_DIR defaults to the parent directory of this script (the repo root).

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="${1:-$(dirname "$SCRIPT_DIR")}"
ENV_FILE="$REPO_DIR/.env"
TEMPLATE="$REPO_DIR/env.production.example"

if [[ -f "$ENV_FILE" ]]; then
  echo "ERROR: $ENV_FILE already exists — refusing to overwrite." >&2
  echo "To regenerate: mv $ENV_FILE ${ENV_FILE}.bak and run again." >&2
  exit 1
fi

[[ -f "$TEMPLATE" ]] || { echo "ERROR: template $TEMPLATE not found" >&2; exit 1; }
command -v openssl >/dev/null || { echo "ERROR: openssl is not installed" >&2; exit 1; }

DB_PASSWORD="$(openssl rand -hex 24)"
JWT_KEY="$(openssl rand -hex 32)"

cp "$TEMPLATE" "$ENV_FILE"
sed -i "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=${DB_PASSWORD}/" "$ENV_FILE"
sed -i "s|^DATABASE_CONNECTION_STRING=.*|DATABASE_CONNECTION_STRING=Host=postgres;Port=5432;Database=dbms_lab;Username=dbms_lab_user;Password=${DB_PASSWORD}|" "$ENV_FILE"
sed -i "s/^JWT_KEY=.*/JWT_KEY=${JWT_KEY}/" "$ENV_FILE"
unset DB_PASSWORD JWT_KEY

chmod 600 "$ENV_FILE"

# Self-checks: no placeholders left, passwords in sync, sane lengths.
if grep -qE '^[A-Z_]+=.*CHANGE_ME' "$ENV_FILE"; then
  echo "ERROR: $ENV_FILE still contains CHANGE_ME placeholders" >&2
  exit 1
fi
pg_from_var="$(grep '^POSTGRES_PASSWORD=' "$ENV_FILE" | cut -d= -f2)"
pg_from_cs="$(grep '^DATABASE_CONNECTION_STRING=' "$ENV_FILE" | sed 's/.*Password=//')"
[[ "$pg_from_var" == "$pg_from_cs" ]] || { echo "ERROR: POSTGRES_PASSWORD and DATABASE_CONNECTION_STRING passwords differ" >&2; exit 1; }
[[ ${#pg_from_var} -ge 32 ]] || { echo "ERROR: generated DB password is suspiciously short" >&2; exit 1; }
jwt_len="$(grep '^JWT_KEY=' "$ENV_FILE" | cut -d= -f2 | tr -d '[:space:]' | wc -c)"
[[ "$jwt_len" -ge 32 ]] || { echo "ERROR: JWT_KEY must be at least 32 bytes" >&2; exit 1; }

echo "OK: $ENV_FILE created (mode 600), secrets generated, passwords in sync."
echo "Next: docker compose -f $REPO_DIR/docker-compose.yml up -d --build"
