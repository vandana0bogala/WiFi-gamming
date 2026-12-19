#!/usr/bin/env bash
# Vandana Wi-Fi Gaming Hub – Compact Log Collector (redacted)

set -euo pipefail

LINES="${1:-200}"
OUT_DIR="/var/lib/vandana-gaming/diagnostics"
TS="$(date -u '+%Y%m%dT%H%M%SZ')"
OUT_FILE="${OUT_DIR}/vandana-logs-${TS}.log"

mkdir -p "$OUT_DIR"

redact_stream() {
    sed -E \
        -e 's/(wpa_passphrase[[:space:]]*[=:][[:space:]]*).*/\1[REDACTED]/Ig' \
        -e 's/(TOKEN|SECRET|PASSWORD|PASS|API_KEY|AUTHORIZATION)([[:space:]]*[=:][[:space:]]*).*/\1\2[REDACTED]/Ig'
}

{
    echo "=== Vandana Wi-Fi Gaming Hub Logs (${TS}, last ${LINES} lines) ==="
    if command -v journalctl >/dev/null 2>&1; then
        echo "--- journalctl: vandana-gaming.service ---"
        journalctl -u vandana-gaming.service -n "$LINES" --no-pager 2>&1 | redact_stream || true
        echo "--- journalctl: vandana-gaming-monitor.service ---"
        journalctl -u vandana-gaming-monitor.service -n 50 --no-pager 2>&1 | redact_stream || true
    fi
    for f in /var/log/vandana-gaming/*.log; do
        if [[ -f "$f" ]]; then
            echo "--- file: $f ---"
            tail -n "$LINES" "$f" | redact_stream || true
        fi
    done
} > "$OUT_FILE"

ls -1t "${OUT_DIR}"/vandana-logs-*.log 2>/dev/null | tail -n +6 | xargs -r rm -f || true
echo "Logs collected: ${OUT_FILE}"
