#!/usr/bin/env bash
# Vandana Hardware, OS, Wi-Fi & Connect AIRFi Remote Agent Audit Script
# Non-destructive: read-only inspection only. Does NOT modify system configuration,
# install packages, restart services, or print Wi-Fi passphrases / secrets.
#
# Run on the actual Banana Pi BPI-M4 via Connect AIRFi remote shell or SSH:
#   bash diagnostics/vandana-hardware-audit.sh
# Optional: save output to a file:
#   bash diagnostics/vandana-hardware-audit.sh | tee /tmp/vandana-bpi-audit.txt

set -u

OUT_FILE=""
if [[ "${1:-}" == "--output" && -n "${2:-}" ]]; then
    OUT_FILE="$2"
    mkdir -p "$(dirname "$OUT_FILE")"
    exec > >(tee "$OUT_FILE") 2>&1
fi

section() {
    printf '\n==================== %s ====================\n' "$1"
}

run_cmd() {
    local label="$1"
    shift
    printf '\n--- %s ---\n' "$label"
    if command -v "$1" >/dev/null 2>&1; then
        "$@" 2>&1 || printf '[exit %d]\n' "$?"
    else
        printf '[command not installed: %s]\n' "$1"
    fi
}

printf 'Vandana Wi-Fi Gaming Hub — Banana Pi BPI-M4 Hardware & OS Audit\n'
printf 'Timestamp (UTC): %s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
printf 'Hostname: %s\n' "$(hostname 2>/dev/null || echo unknown)"

section "1. BOARD, CPU & OS"
if [[ -r /proc/device-tree/model ]]; then
    printf 'Device-tree model: %s\n' "$(tr -d '\0' < /proc/device-tree/model)"
else
    printf 'Device-tree model: [not available]\n'
fi
if [[ -r /proc/device-tree/compatible ]]; then
    printf 'Compatible: %s\n' "$(tr '\0' ' ' < /proc/device-tree/compatible)"
fi
run_cmd "OS Release" cat /etc/os-release
run_cmd "Kernel" uname -a
run_cmd "Architecture" uname -m
run_cmd "CPU Info" lscpu
run_cmd "Memory" free -h
run_cmd "Disk Usage" df -h
run_cmd "Block Devices (eMMC / microSD)" lsblk -o NAME,SIZE,TYPE,TRAN,RO,MOUNTPOINTS

section "2. THERMAL ZONES"
if compgen -G "/sys/class/thermal/thermal_zone*" >/dev/null; then
    for tz in /sys/class/thermal/thermal_zone*; do
        t_type="$(cat "$tz/type" 2>/dev/null || echo unknown)"
        t_temp="$(cat "$tz/temp" 2>/dev/null || echo N/A)"
        printf '%s (%s): %s\n' "$(basename "$tz")" "$t_type" "$t_temp"
    done
else
    printf 'No thermal zones exposed.\n'
fi

section "3. NETWORK INTERFACES & ROUTES"
run_cmd "Interfaces" ip -br addr
run_cmd "IPv4 Routes" ip -4 route
run_cmd "IPv6 Routes" ip -6 route
run_cmd "DNS (/etc/resolv.conf)" cat /etc/resolv.conf
run_cmd "Listening Ports" ss -tulnp

section "4. NETWORK MANAGEMENT & FIREWALL"
for svc in NetworkManager systemd-networkd dhcpcd netplan wpa_supplicant hostapd dnsmasq nftables ufw iptables nginx; do
    if command -v systemctl >/dev/null 2>&1; then
        state="$(systemctl is-enabled "$svc" 2>/dev/null || echo not-found)"
        active="$(systemctl is-active "$svc" 2>/dev/null || echo inactive)"
        printf '%-20s enabled=%-12s active=%s\n' "$svc" "$state" "$active"
    fi
done
if command -v nft >/dev/null 2>&1; then
    run_cmd "nftables ruleset" nft list ruleset
fi
if command -v ufw >/dev/null 2>&1; then
    run_cmd "ufw status" ufw status verbose
fi

section "5. WI-FI HARDWARE, DRIVER & AP MODE CAPABILITY"
run_cmd "iw dev" iw dev
run_cmd "iw reg get" iw reg get
if command -v iw >/dev/null 2>&1; then
    printf '\n--- iw list (modes, combinations, bands) ---\n'
    iw list 2>&1 | awk '
        /^Wiphy / {print}
        /Supported interface modes:/,/^[^ \t]/ {print}
        /valid interface combinations:/,/^[^ \t]/ {print}
        /Band [0-9]+:/ {print}
        /Frequencies:/ {print; count=0; next}
        /MHz \[/ {if (count<30) {print; count++}}
        /software interface modes/ {print}
    ' || true
else
    printf 'iw not installed — cannot confirm AP mode yet. Install `iw` before configuring hostapd.\n'
fi
printf '\n--- Wireless kernel drivers ---\n'
for net in /sys/class/net/*; do
    if [[ -d "$net/wireless" || -d "$net/phy80211" ]]; then
        iface="$(basename "$net")"
        drv="$(readlink -f "$net/device/driver" 2>/dev/null | xargs -r basename || echo unknown)"
        mod="$(cat "$net/device/modalias" 2>/dev/null || echo unknown)"
        printf 'iface=%s driver=%s modalias=%s\n' "$iface" "$drv" "$mod"
    fi
done
run_cmd "rfkill list" rfkill list

section "6. USB DEVICES (FUTURE HUAWEI E3372 CHECK)"
run_cmd "lsusb" lsusb
run_cmd "usb-modeswitch version" usb_modeswitch --version
printf 'Checking for Huawei vendor 12d1...\n'
if command -v lsusb >/dev/null 2>&1; then
    lsusb | grep -iE '12d1|huawei' || printf 'No Huawei USB modem currently attached (expected in Stage A).\n'
fi

section "7. REQUIRED RUNTIME BINARIES"
for bin in node npm sqlite3 nginx hostapd dnsmasq nft iptables jq tar sha256sum curl python3; do
    if command -v "$bin" >/dev/null 2>&1; then
        ver="$("$bin" --version 2>&1 | head -n 1 || "$bin" -v 2>&1 | head -n 1 || echo present)"
        printf '%-12s FOUND    %s (%s)\n' "$bin" "$(command -v "$bin")" "$ver"
    else
        printf '%-12s MISSING\n' "$bin"
    fi
done

section "8. CONNECT AIRFI REMOTE AGENT INSPECTION (NON-SENSITIVE)"
if command -v systemctl >/dev/null 2>&1; then
    run_cmd "remote-agent.service status" systemctl status remote-agent.service --no-pager
    printf '\n--- remote-agent.service unit definition (secret lines redacted) ---\n'
    systemctl cat remote-agent.service --no-pager 2>&1 | sed -E 's/(TOKEN|SECRET|PASSWORD|PASS|KEY|AUTH)=.*/\1=[REDACTED]/Ig' || true
else
    printf 'systemctl not available in this environment.\n'
fi

section "9. COMPATIBILITY SUMMARY HEURISTIC"
AP_OK="UNKNOWN"
if command -v iw >/dev/null 2>&1; then
    if iw list 2>/dev/null | grep -qE '^[[:space:]]*\* AP$'; then
        AP_OK="YES (AP listed in iw list — still verify stability & hostapd)"
    else
        AP_OK="NO (AP mode not listed in iw list — inspect driver / consider USB AP adapter)"
    fi
fi
printf 'Built-in Wi-Fi AP mode listed: %s\n' "$AP_OK"
printf 'Audit complete. No system settings were modified.\n'
if [[ -n "$OUT_FILE" ]]; then
    printf 'Report saved to: %s\n' "$OUT_FILE"
fi
