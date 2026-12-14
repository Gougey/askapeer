#!/bin/bash
# Who is using the app right now? Run before any deploy:  scripts/live-activity.sh
#
# The same read-only check as scripts/sql/live-activity.sql, plus whether the operator is among
# those active, so a deploy only stops for *other* members.
#
# ⚠️ The operator's member id lives in ~/.askapeer/me, outside the repo, never in it: the repo is
# public, and an id here would tie a real person to their pseudonymous handle. Without the file
# this is exactly the plain check.
set -euo pipefail
cd "$(dirname "$0")/.."
ME_FILE="${ASKAPEER_ME_FILE:-$HOME/.askapeer/me}"
ME="$(tr -d '[:space:]' < "$ME_FILE" 2>/dev/null || true)"
if [[ ! "$ME" =~ ^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$ ]]; then
  exec scripts/live-db-read.sh scripts/sql/live-activity.sql
fi
SQL="$(mktemp)"
trap 'rm -f "$SQL"' EXIT
cat scripts/sql/live-activity.sql > "$SQL"
cat >> "$SQL" <<SQL
\echo == of those active in the last 30 minutes
select bool_or(member_id = '$ME') filter (where created_at > now() - interval '30 minutes') as you,
       count(distinct member_id) filter (where created_at > now() - interval '30 minutes' and member_id <> '$ME') as others
  from identity.refresh_tokens;
SQL
scripts/live-db-read.sh "$SQL"
