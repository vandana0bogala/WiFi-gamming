#!/usr/bin/env bash
# Vandana Wi-Fi Gaming Hub – Privacy Cleanup Script
# Safely deletes expired temporary player sessions, expired leaderboard rows,
# old aggregate session records, and expired diagnostic/log archives WITHOUT
# interrupting active game rooms.
#
# Usage:
#   sudo bash scripts/privacy-cleanup.sh
#   sudo bash scripts/privacy-cleanup.sh --db /path/to/vandana-gaming.db

set -euo pipefail

DB_PATH="${VANDANA_DB_PATH:-/var/lib/vandana-gaming/vandana-gaming.db}"
DIAG_DIR="${VANDANA_DIAG_DIR:-/var/lib/vandana-gaming/diagnostics}"
LOG_DIR="${VANDANA_LOG_DIR:-/var/log/vandana-gaming}"
SESSION_RETENTION_HOURS="${VANDANA_SESSION_RETENTION_HOURS:-24}"
DIAG_RETENTION_DAYS="${VANDANA_DIAG_RETENTION_DAYS:-7}"

while [[ $# -gt 0 ]]; do
    case "$1" in
        --db) DB_PATH="${2:-}"; shift 2 ;;
        --diag-dir) DIAG_DIR="${2:-}"; shift 2 ;;
        --log-dir) LOG_DIR="${2:-}"; shift 2 ;;
        *) echo "Unknown option: $1" >&2; exit 1 ;;
    esac
done

NOW_MS="$(date +%s)000"
RETENTION_MS="$(( NOW_MS - SESSION_RETENTION_HOURS * 3600 * 1000 ))"

echo "=== Vandana Privacy Cleanup ($(date -u '+%Y-%m-%dT%H:%M:%SZ')) ==="

if [[ -f "$DB_PATH" ]] && command -v sqlite3 >/dev/null 2>&1; then
    echo "[1/3] Purging expired temporary records from SQLite (active games untouched)..."
    sqlite3 -bail "$DB_PATH" <<SQL
PRAGMA busy_timeout = 5000;
DELETE FROM players WHERE expires_at < ${NOW_MS};
DELETE FROM session_scores WHERE expires_at < ${NOW_MS};
DELETE FROM game_sessions WHERE status != 'active' AND ended_at IS NOT NULL AND ended_at < ${RETENTION_MS};
DELETE FROM system_events WHERE id NOT IN (SELECT id FROM system_events ORDER BY id DESC LIMIT 200);
PRAGMA wal_checkpoint(PASSIVE);
SQL
    echo "SQLite expired records removed."
else
    echo "[1/3] SQLite database not present at ${DB_PATH} or sqlite3 missing (skipped)."
fi

if [[ -d "$DIAG_DIR" ]]; then
    echo "[2/3] Removing diagnostic archives older than ${DIAG_RETENTION_DAYS} days..."
    find "$DIAG_DIR" -type f \( -name 'vandana-diagnostics-*.tar.gz' -o -name 'vandana-logs-*.log' \) -mtime +"$DIAG_RETENTION_DAYS" -delete || true
else
    echo "[2/3] No diagnostic directory at ${DIAG_DIR} (skipped)."
fi

if [[ -d "$LOG_DIR" ]]; then
    echo "[3/3] Removing rotated logs older than ${DIAG_RETENTION_DAYS} days..."
    find "$LOG_DIR" -type f -name '*.gz' -mtime +"$DIAG_RETENTION_DAYS" -delete || true
else
    echo "[3/3] No log directory at ${LOG_DIR} (skipped)."
fi

echo "Privacy cleanup complete. Active rooms and game state were not disrupted."
