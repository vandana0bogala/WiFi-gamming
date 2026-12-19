#!/usr/bin/env bash
# Vandana Wi-Fi Gaming Hub – Safe Uninstall Script
# Never modifies remote-agent.service or existing Ethernet configuration.
# Pass --purge-data to also delete SQLite DB, logs, and /etc/vandana-gaming configs.

set -euo pipefail

PURGE=0
if [[ "${1:-}" == "--purge-data" ]]; then
    PURGE=1
fi

if [[ $EUID -ne 0 ]]; then
    echo "ERROR: Run as root (sudo)." >&2
    exit 1
fi

if command -v systemctl >/dev/null 2>&1; then
    systemctl stop vandana-gaming-monitor.service vandana-gaming.service 2>/dev/null || true
    systemctl disable vandana-gaming-monitor.service vandana-gaming.service 2>/dev/null || true
    if systemctl is-enabled vandana-gaming-network.service >/dev/null 2>&1; then
        systemctl stop vandana-gaming-network.service 2>/dev/null || true
        systemctl disable vandana-gaming-network.service 2>/dev/null || true
    fi
    rm -f /etc/systemd/system/vandana-gaming*.service
    systemctl daemon-reload
fi

if [[ -x /opt/vandana-gaming/current/network/vandana-network-recover.sh ]]; then
    bash /opt/vandana-gaming/current/network/vandana-network-recover.sh || true
fi

rm -f /etc/logrotate.d/vandana-gaming
rm -rf /opt/vandana-gaming

if [[ "$PURGE" -eq 1 ]]; then
    rm -rf /etc/vandana-gaming /var/lib/vandana-gaming /var/log/vandana-gaming
    if id vandana-gaming >/dev/null 2>&1; then
        userdel vandana-gaming 2>/dev/null || true
    fi
    echo "Uninstalled Vandana Wi-Fi Gaming Hub and purged data/configuration."
else
    echo "Uninstalled Vandana Wi-Fi Gaming Hub binaries/services. Data & configs retained under /var/lib/vandana-gaming and /etc/vandana-gaming."
fi
