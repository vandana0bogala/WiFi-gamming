#!/usr/bin/env bash
# Vandana Network Recovery Script
# Safely stops Vandana AP/DHCP daemons, removes ONLY Vandana nftables tables, and restores
# previous Vandana config files WITHOUT disturbing the Ethernet LAN or remote-agent.service.

set -euo pipefail

BACKUP_DIR="${1:-/var/lib/vandana-gaming/network-backups/latest}"

if [[ $EUID -ne 0 ]]; then
    echo "ERROR: Run as root (sudo)." >&2
    exit 1
fi

echo "Stopping Vandana AP/DHCP processes if running..."
if [[ -f /run/vandana-hostapd.pid ]]; then
    kill "$(cat /run/vandana-hostapd.pid)" 2>/dev/null || true
    rm -f /run/vandana-hostapd.pid
fi
if [[ -f /run/vandana-dnsmasq.pid ]]; then
    kill "$(cat /run/vandana-dnsmasq.pid)" 2>/dev/null || true
    rm -f /run/vandana-dnsmasq.pid
fi

if command -v nft >/dev/null 2>&1; then
    echo "Removing Vandana nftables tables..."
    nft delete table inet vandana_gaming 2>/dev/null || true
    nft delete table ip vandana_nat 2>/dev/null || true
fi

if [[ -f /etc/vandana-gaming/network.conf ]]; then
    # shellcheck disable=SC1090
    source /etc/vandana-gaming/network.conf
    if [[ -n "${AP_INTERFACE:-}" && -n "${AP_GATEWAY_IP:-}" ]]; then
        ip addr del "${AP_GATEWAY_IP}/24" dev "$AP_INTERFACE" 2>/dev/null || true
    fi
fi

if [[ -d "$BACKUP_DIR" ]]; then
    echo "Restoring backed-up files from ${BACKUP_DIR}..."
    [[ -f "${BACKUP_DIR}/hostapd.conf" ]] && cp -a "${BACKUP_DIR}/hostapd.conf" /etc/vandana-gaming/hostapd.conf || true
    [[ -f "${BACKUP_DIR}/dnsmasq.conf" ]] && cp -a "${BACKUP_DIR}/dnsmasq.conf" /etc/vandana-gaming/dnsmasq.conf || true
    [[ -f "${BACKUP_DIR}/vandana-gaming.nft" ]] && cp -a "${BACKUP_DIR}/vandana-gaming.nft" /etc/nftables.d/vandana-gaming.nft || true
    if [[ -f "${BACKUP_DIR}/vandana-gaming" ]]; then
        cp -a "${BACKUP_DIR}/vandana-gaming" /etc/nginx/sites-enabled/vandana-gaming || true
    else
        rm -f /etc/nginx/sites-enabled/vandana-gaming
    fi
    if command -v nginx >/dev/null 2>&1 && nginx -t >/dev/null 2>&1; then
        systemctl reload nginx || true
    fi
fi

echo "Recovery complete. Ethernet connection and remote-agent.service were not modified."
