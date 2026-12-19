#!/usr/bin/env bash
# Vandana Stage B WAN Detection & Optional Failover Manager (Ethernet + Huawei E3372)
# Safe by default: if E3372_ENABLED != 1 or no modem is attached, NEVER modifies routes.

set -euo pipefail

POLICY_FILE="/etc/vandana-gaming/e3372-policy.conf"
STATUS_FILE="/var/lib/vandana-gaming/wan-status.json"
DRY_RUN=0

if [[ "${1:-}" == "--check" ]]; then
    DRY_RUN=1
fi

if [[ -f "$POLICY_FILE" ]]; then
    # shellcheck disable=SC1090
    source "$POLICY_FILE"
else
    E3372_ENABLED=0
    AUTO_FAILOVER=0
    WAN_PRIORITY="eth,4g"
    WAN_ETH_INTERFACE=""
    WAN_4G_INTERFACE=""
    WAN_HEALTH_TARGET="1.1.1.1"
fi

detect_huawei_usb() {
    if command -v lsusb >/dev/null 2>&1; then
        lsusb | grep -iE '12d1:(14dc|14db|1506|1f01|1001)' || true
    fi
}

check_internet_via() {
    local iface="$1"
    if [[ -z "$iface" ]] || ! ip link show "$iface" >/dev/null 2>&1; then
        return 1
    fi
    ping -I "$iface" -c 1 -W 2 "$WAN_HEALTH_TARGET" >/dev/null 2>&1
}

MODEM_LINE="$(detect_huawei_usb)"
MODEM_PRESENT="false"
MODEM_MODE="not-connected"
if [[ -n "$MODEM_LINE" ]]; then
    MODEM_PRESENT="true"
    if echo "$MODEM_LINE" | grep -qi '12d1:1f01'; then
        MODEM_MODE="mass-storage-needs-modeswitch"
    elif echo "$MODEM_LINE" | grep -qiE '12d1:(14dc|14db)'; then
        MODEM_MODE="hilink-usb-net"
    elif echo "$MODEM_LINE" | grep -qiE '12d1:(1506|1001)'; then
        MODEM_MODE="stick-serial"
    else
        MODEM_MODE="detected-unknown-mode"
    fi
fi

ETH_OK="false"
LTE_OK="false"
if [[ -n "${WAN_ETH_INTERFACE:-}" ]] && check_internet_via "$WAN_ETH_INTERFACE"; then
    ETH_OK="true"
fi
if [[ "$MODEM_PRESENT" == "true" && -n "${WAN_4G_INTERFACE:-}" ]] && check_internet_via "$WAN_4G_INTERFACE"; then
    LTE_OK="true"
fi

ACTIVE_WAN="none"
if [[ "$ETH_OK" == "true" ]]; then
    ACTIVE_WAN="ethernet"
elif [[ "$LTE_OK" == "true" ]]; then
    ACTIVE_WAN="lte-e3372"
fi

# Note: Route metric switching only runs when explicitly enabled AND modem detected.
if [[ "$DRY_RUN" -eq 0 && "${E3372_ENABLED:-0}" -eq 1 && "${AUTO_FAILOVER:-0}" -eq 1 && "$MODEM_PRESENT" == "true" ]]; then
    if [[ "$ETH_OK" == "true" ]]; then
        ip route replace default dev "$WAN_ETH_INTERFACE" metric "${WAN_METRIC_PRIMARY:-100}" 2>/dev/null || true
    elif [[ "$LTE_OK" == "true" && -n "${WAN_4G_INTERFACE:-}" ]]; then
        ip route replace default dev "$WAN_4G_INTERFACE" metric "${WAN_METRIC_SECONDARY:-200}" 2>/dev/null || true
    fi
fi

mkdir -p "$(dirname "$STATUS_FILE")" 2>/dev/null || true
cat > "$STATUS_FILE" <<EOF
{
  "timestamp": "$(date -u '+%Y-%m-%dT%H:%M:%SZ')",
  "e3372Enabled": $([[ "${E3372_ENABLED:-0}" -eq 1 ]] && echo true || echo false),
  "autoFailover": $([[ "${AUTO_FAILOVER:-0}" -eq 1 ]] && echo true || echo false),
  "wanPriority": "${WAN_PRIORITY:-eth,4g}",
  "modemPresent": ${MODEM_PRESENT},
  "modemMode": "${MODEM_MODE}",
  "ethernetReachable": ${ETH_OK},
  "lteReachable": ${LTE_OK},
  "activeWan": "${ACTIVE_WAN}"
}
EOF

cat "$STATUS_FILE"
