#!/usr/bin/env bash
# Vandana Wi-Fi Gaming Hub – Operational Status Overview

set -u

CURRENT_LINK="/opt/vandana-gaming/current"
CONF="/etc/vandana-gaming/network.conf"

VERSION="unknown"
if [[ -f "${CURRENT_LINK}/VERSION" ]]; then
    VERSION="$(tr -d '[:space:]' < "${CURRENT_LINK}/VERSION")"
elif [[ -f "$(dirname "$0")/../VERSION" ]]; then
    VERSION="$(tr -d '[:space:]' < "$(dirname "$0")/../VERSION")"
fi

echo "=== Vandana Wi-Fi Gaming Hub Status (v${VERSION}) ==="
echo "Timestamp: $(date -u '+%Y-%m-%dT%H:%M:%SZ')"
echo "Release: $(readlink -f "$CURRENT_LINK" 2>/dev/null || echo 'local-workspace')"

echo ""
echo "--- Services ---"
if command -v systemctl >/dev/null 2>&1; then
    for svc in vandana-gaming.service vandana-gaming-monitor.service vandana-gaming-network.service nginx remote-agent.service; do
        printf '%-30s %s\n' "$svc" "$(systemctl is-active "$svc" 2>/dev/null || echo inactive)"
    done
else
    echo "systemctl not available."
fi

echo ""
echo "--- Backend Health ---"
if command -v curl >/dev/null 2>&1; then
    curl -sf --max-time 2 http://127.0.0.1:3000/api/health || echo "Backend unreachable on 127.0.0.1:3000"
    echo ""
fi

echo ""
echo "--- Resources ---"
free -h 2>/dev/null || true
df -h / /var/lib/vandana-gaming 2>/dev/null | awk 'NR==1 || !seen[$1]++' || true
if [[ -r /sys/class/thermal/thermal_zone0/temp ]]; then
    raw="$(cat /sys/class/thermal/thermal_zone0/temp)"
    awk "BEGIN {printf \"CPU Temp: %.1f C\n\", ${raw}/1000}"
fi

echo ""
echo "--- Wi-Fi & WAN ---"
AP_INTERFACE=""
if [[ -f "$CONF" ]]; then
    # shellcheck disable=SC1090
    source "$CONF" || true
fi
if [[ -n "$AP_INTERFACE" && "$AP_INTERFACE" != REPLACE_* ]] && command -v iw >/dev/null 2>&1; then
    CLIENTS="$(iw dev "$AP_INTERFACE" station dump 2>/dev/null | grep -c '^Station' || echo 0)"
    echo "AP Interface: ${AP_INTERFACE} | Connected Wi-Fi Clients: ${CLIENTS}"
else
    echo "AP Interface: not configured yet"
fi
if command -v lsusb >/dev/null 2>&1; then
    lsusb | grep -iE '12d1|huawei' || echo "Huawei E3372 USB modem: not connected"
fi
