#!/usr/bin/env bash
# AIRFi Gaming Hub – Compact Log Collector (redacted)

set -euo pipefail

LINES="${1:-200}"
OUT_DIR="/var/lib/airfi-gaming/diagnostics"
TS="$(date -u '+%Y%m%dT%H%M%SZ')"
OUT_FILE="${OUT_DIR}/airfi-logs-${TS}.log"

mkdir -p "$OUT_DIR"

redact_stream() {
    sed -E \
        -e 's/(wpa_passphrase[[:space:]]*[=:][[:space:]]*).*/\1[REDACTED]/Ig' \
        -e 's/(TOKEN|SECRET|PASSWORD|PASS|API_KEY|AUTHORIZATION)([[:space:]]*[=:][[:space:]]*).*/\1\2[REDACTED]/Ig'
}

{
    echo "=== AIRFi Gaming Hub Logs (${TS}, last ${LINES} lines) ==="
    if command -v journalctl >/dev/null 2>&1; then
        echo "--- journalctl: airfi-gaming.service ---"
        journalctl -u airfi-gaming.service -n "$LINES" --no-pager 2>&1 | redact_stream || true
        echo "--- journalctl: airfi-gaming-monitor.service ---"
        journalctl -u airfi-gaming-monitor.service -n 50 --no-pager 2>&1 | redact_stream || true
    fi
    for f in /var/log/airfi-gaming/*.log; do
        if [[ -f "$f" ]]; then
            echo "--- file: $f ---"
            tail -n "$LINES" "$f" | redact_stream || true
        fi
    done
} > "$OUT_FILE"

ls -1t "${OUT_DIR}"/airfi-logs-*.log 2>/dev/null | tail -n +6 | xargs -r rm -f || true
echo "Logs collected: ${OUT_FILE}"
