#!/usr/bin/env bash
# AIRFi Network Recovery Script
# Safely stops AIRFi AP/DHCP daemons, removes ONLY AIRFi nftables tables, and restores
# previous AIRFi config files WITHOUT disturbing the Ethernet LAN or remote-agent.service.

set -euo pipefail

BACKUP_DIR="${1:-/var/lib/airfi-gaming/network-backups/latest}"

if [[ $EUID -ne 0 ]]; then
    echo "ERROR: Run as root (sudo)." >&2
    exit 1
fi

echo "Stopping AIRFi AP/DHCP processes if running..."
if [[ -f /run/airfi-hostapd.pid ]]; then
    kill "$(cat /run/airfi-hostapd.pid)" 2>/dev/null || true
    rm -f /run/airfi-hostapd.pid
fi
if [[ -f /run/airfi-dnsmasq.pid ]]; then
    kill "$(cat /run/airfi-dnsmasq.pid)" 2>/dev/null || true
    rm -f /run/airfi-dnsmasq.pid
fi

if command -v nft >/dev/null 2>&1; then
    echo "Removing AIRFi nftables tables..."
    nft delete table inet airfi_gaming 2>/dev/null || true
    nft delete table ip airfi_nat 2>/dev/null || true
fi

if [[ -f /etc/airfi-gaming/network.conf ]]; then
    # shellcheck disable=SC1090
    source /etc/airfi-gaming/network.conf
    if [[ -n "${AP_INTERFACE:-}" && -n "${AP_GATEWAY_IP:-}" ]]; then
        ip addr del "${AP_GATEWAY_IP}/24" dev "$AP_INTERFACE" 2>/dev/null || true
    fi
fi

if [[ -d "$BACKUP_DIR" ]]; then
    echo "Restoring backed-up files from ${BACKUP_DIR}..."
    [[ -f "${BACKUP_DIR}/hostapd.conf" ]] && cp -a "${BACKUP_DIR}/hostapd.conf" /etc/airfi-gaming/hostapd.conf || true
    [[ -f "${BACKUP_DIR}/dnsmasq.conf" ]] && cp -a "${BACKUP_DIR}/dnsmasq.conf" /etc/airfi-gaming/dnsmasq.conf || true
    [[ -f "${BACKUP_DIR}/airfi-gaming.nft" ]] && cp -a "${BACKUP_DIR}/airfi-gaming.nft" /etc/nftables.d/airfi-gaming.nft || true
    if [[ -f "${BACKUP_DIR}/airfi-gaming" ]]; then
        cp -a "${BACKUP_DIR}/airfi-gaming" /etc/nginx/sites-enabled/airfi-gaming || true
    else
        rm -f /etc/nginx/sites-enabled/airfi-gaming
    fi
    if command -v nginx >/dev/null 2>&1 && nginx -t >/dev/null 2>&1; then
        systemctl reload nginx || true
    fi
fi

echo "Recovery complete. Ethernet connection and remote-agent.service were not modified."
