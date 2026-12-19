#!/usr/bin/env bash
# Vandana Wi-Fi Gaming Hub – Rollback to Previous Working Release

set -euo pipefail

BASE_DIR="/opt/vandana-gaming"
CURRENT_LINK="${BASE_DIR}/current"
PREVIOUS_LINK="${BASE_DIR}/previous"

if [[ $EUID -ne 0 ]]; then
    echo "ERROR: Run as root (sudo)." >&2
    exit 1
fi

if [[ ! -L "$PREVIOUS_LINK" && ! -d "$PREVIOUS_LINK" ]]; then
    echo "ERROR: No previous release found at ${PREVIOUS_LINK}." >&2
    exit 1
fi

TARGET="$(readlink -f "$PREVIOUS_LINK")"
if [[ ! -d "$TARGET" || ! -f "${TARGET}/backend/server/index.js" ]]; then
    echo "ERROR: Previous release target ${TARGET} is invalid." >&2
    exit 1
fi

echo "Rolling back ${CURRENT_LINK} -> ${TARGET}..."
ln -sfn "$TARGET" "$CURRENT_LINK"

if command -v systemctl >/dev/null 2>&1; then
    systemctl restart vandana-gaming.service vandana-gaming-monitor.service
fi

sleep 2
if bash "${CURRENT_LINK}/scripts/vandana-gaming-health.sh"; then
    echo "SUCCESS: Rolled back to $(cat "${TARGET}/VERSION" 2>/dev/null || basename "$TARGET")."
else
    echo "ERROR: Rolled back release failed health check!" >&2
    exit 1
fi
