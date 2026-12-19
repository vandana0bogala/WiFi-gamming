#!/usr/bin/env bash
# AIRFi Gaming Hub – Safe Uninstall Script
# Never modifies remote-agent.service or existing Ethernet configuration.
# Pass --purge-data to also delete SQLite DB, logs, and /etc/airfi-gaming configs.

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
    systemctl stop airfi-gaming-monitor.service airfi-gaming.service 2>/dev/null || true
    systemctl disable airfi-gaming-monitor.service airfi-gaming.service 2>/dev/null || true
    if systemctl is-enabled airfi-gaming-network.service >/dev/null 2>&1; then
        systemctl stop airfi-gaming-network.service 2>/dev/null || true
        systemctl disable airfi-gaming-network.service 2>/dev/null || true
    fi
    rm -f /etc/systemd/system/airfi-gaming*.service
    systemctl daemon-reload
fi

if [[ -x /opt/airfi-gaming/current/network/airfi-network-recover.sh ]]; then
    bash /opt/airfi-gaming/current/network/airfi-network-recover.sh || true
fi

rm -f /etc/logrotate.d/airfi-gaming
rm -rf /opt/airfi-gaming

if [[ "$PURGE" -eq 1 ]]; then
    rm -rf /etc/airfi-gaming /var/lib/airfi-gaming /var/log/airfi-gaming
    if id airfi-gaming >/dev/null 2>&1; then
        userdel airfi-gaming 2>/dev/null || true
    fi
    echo "Uninstalled AIRFi Gaming Hub and purged data/configuration."
else
    echo "Uninstalled AIRFi Gaming Hub binaries/services. Data & configs retained under /var/lib/airfi-gaming and /etc/airfi-gaming."
fi
