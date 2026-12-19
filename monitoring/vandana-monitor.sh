#!/usr/bin/env bash
# Vandana Lightweight Telemetry Collector
# Designed for minimal CPU & flash wear on Banana Pi BPI-M4 2GB RAM:
# atomically rewrites a single JSON snapshot file.

set -u

OUT_FILE="/var/lib/vandana-gaming/telemetry.json"
INTERVAL=0
CONF="/etc/vandana-gaming/network.conf"

if [[ "${1:-}" == "--loop" ]]; then
    INTERVAL="${2:-30}"
elif [[ "${1:-}" == "--output" && -n "${2:-}" ]]; then
    OUT_FILE="$2"
fi

AP_INTERFACE=""
WAN_ETH_INTERFACE=""
if [[ -f "$CONF" ]]; then
    # shellcheck disable=SC1090
    source "$CONF" || true
fi

collect_once() {
    local ts load_avg mem_total_kb mem_avail_kb disk_pct temp_c wifi_clients backend_status restarts wan_eth_state modem_present
    ts="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
    load_avg="$(awk '{print $1}' /proc/loadavg 2>/dev/null || echo 0)"

    mem_total_kb="$(awk '/^MemTotal:/ {print $2}' /proc/meminfo 2>/dev/null || echo 0)"
    mem_avail_kb="$(awk '/^MemAvailable:/ {print $2}' /proc/meminfo 2>/dev/null || echo 0)"

    disk_target="/"
    [[ -d /var/lib/vandana-gaming ]] && disk_target="/var/lib/vandana-gaming"
    disk_pct="$(df -P "$disk_target" 2>/dev/null | awk 'NR==2 {gsub(/%/,"",$5); print $5}' | tr -cd '0-9')"
    [[ -z "$disk_pct" ]] && disk_pct=0

    temp_c="null"
    if [[ -r /sys/class/thermal/thermal_zone0/temp ]]; then
        local raw_t
        raw_t="$(cat /sys/class/thermal/thermal_zone0/temp 2>/dev/null || echo 0)"
        if [[ "$raw_t" =~ ^[0-9]+$ && "$raw_t" -gt 1000 ]]; then
            temp_c="$(awk "BEGIN {printf \"%.1f\", ${raw_t}/1000}")"
        fi
    fi

    wifi_clients=0
    if [[ -n "$AP_INTERFACE" && "$AP_INTERFACE" != REPLACE_* ]] && command -v iw >/dev/null 2>&1; then
        wifi_clients="$(iw dev "$AP_INTERFACE" station dump 2>/dev/null | grep -c '^Station' || echo 0)"
    fi

    backend_status="unknown"
    restarts=0
    if [[ -d /run/systemd/system ]] && command -v systemctl >/dev/null 2>&1; then
        backend_status="$(systemctl is-active vandana-gaming.service 2>/dev/null | head -n 1 || echo inactive)"
        restarts="$(systemctl show vandana-gaming.service -p NRestarts --value 2>/dev/null | tr -cd '0-9')"
        [[ -z "$restarts" ]] && restarts=0
    fi

    wan_eth_state="unknown"
    if [[ -n "$WAN_ETH_INTERFACE" && "$WAN_ETH_INTERFACE" != REPLACE_* && -r "/sys/class/net/${WAN_ETH_INTERFACE}/operstate" ]]; then
        wan_eth_state="$(cat "/sys/class/net/${WAN_ETH_INTERFACE}/operstate")"
    fi

    modem_present="false"
    if command -v lsusb >/dev/null 2>&1 && lsusb 2>/dev/null | grep -qiE '12d1:(14dc|14db|1506|1f01|1001)'; then
        modem_present="true"
    fi

    local health_json="null"
    if command -v curl >/dev/null 2>&1; then
        health_json="$(curl -sf --max-time 2 http://127.0.0.1:3000/api/health 2>/dev/null || echo null)"
    fi

    mkdir -p "$(dirname "$OUT_FILE")" 2>/dev/null || true
    local tmp="${OUT_FILE}.tmp.$$"
    cat > "$tmp" <<EOF
{
  "timestamp": "${ts}",
  "loadAvg1m": ${load_avg},
  "memTotalMb": $(awk "BEGIN {printf \"%.1f\", ${mem_total_kb}/1024}"),
  "memAvailableMb": $(awk "BEGIN {printf \"%.1f\", ${mem_avail_kb}/1024}"),
  "diskUsedPct": ${disk_pct:-0},
  "cpuTempC": ${temp_c},
  "apInterface": "${AP_INTERFACE}",
  "wifiClientCount": ${wifi_clients:-0},
  "backendStatus": "${backend_status}",
  "backendRestarts": ${restarts:-0},
  "ethernetState": "${wan_eth_state}",
  "e3372Present": ${modem_present},
  "backendHealth": ${health_json}
}
EOF
    mv -f "$tmp" "$OUT_FILE"
}

if [[ "$INTERVAL" -gt 0 ]]; then
    while true; do
        collect_once
        sleep "$INTERVAL"
    done
else
    collect_once
    cat "$OUT_FILE"
fi
