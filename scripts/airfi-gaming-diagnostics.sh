#!/usr/bin/env bash
# AIRFi Gaming Hub – Diagnostic Archive Generator
# Produces a timestamped .tar.gz bundle suitable for download via Connect AIRFi Files.
# STRICTLY redacts Wi-Fi passphrases, tokens, secrets, passwords, and SIM credentials.

set -euo pipefail

OUT_DIR="${1:-/var/lib/airfi-gaming/diagnostics}"
TS="$(date -u '+%Y%m%dT%H%M%SZ')"
STAGE="$(mktemp -d /tmp/airfi-diag.XXXXXX)"
ARCHIVE="${OUT_DIR}/airfi-diagnostics-${TS}.tar.gz"

cleanup() { rm -rf "$STAGE"; }
trap cleanup EXIT

redact_stream() {
    sed -E \
        -e 's/(Bearer[[:space:]]+)[A-Za-z0-9._~+\/=-]+/\1[REDACTED]/Ig' \
        -e 's/(wpa_passphrase[[:space:]]*[=:][[:space:]]*).*/\1[REDACTED]/Ig' \
        -e 's/(AP_WPA_PASSPHRASE[[:space:]]*[=:][[:space:]]*).*/\1[REDACTED]/Ig' \
        -e 's/(TOKEN|SECRET|PASSWORD|PASS|PIN|PUK|API_KEY|AUTHORIZATION)([[:space:]]*[=:][[:space:]]*).*/\1\2[REDACTED]/Ig'
}

mkdir -p "$OUT_DIR" "${STAGE}/diag"
D="${STAGE}/diag"

{
    echo "AIRFi Gaming Hub Diagnostic Bundle"
    echo "Generated UTC: ${TS}"
    echo "Hostname: $(hostname 2>/dev/null || echo unknown)"
    echo "Installed Version: $(cat /opt/airfi-gaming/current/VERSION 2>/dev/null || cat "$(dirname "$0")/../VERSION" 2>/dev/null || echo unknown)"
    echo "Kernel: $(uname -a)"
} > "${D}/summary.txt"

cat /etc/os-release > "${D}/os-release.txt" 2>&1 || true
lscpu > "${D}/lscpu.txt" 2>&1 || true
free -h > "${D}/memory.txt" 2>&1 || true
df -h > "${D}/disk.txt" 2>&1 || true
ip -br addr > "${D}/ip-addr.txt" 2>&1 || true
ip -4 route > "${D}/ip-route.txt" 2>&1 || true
ss -tuln > "${D}/ports.txt" 2>&1 || true

if command -v iw >/dev/null 2>&1; then
    iw dev > "${D}/iw-dev.txt" 2>&1 || true
    iw reg get > "${D}/iw-reg.txt" 2>&1 || true
    iw list > "${D}/iw-list.txt" 2>&1 || true
fi
if command -v lsusb >/dev/null 2>&1; then
    lsusb > "${D}/lsusb.txt" 2>&1 || true
fi

if command -v systemctl >/dev/null 2>&1; then
    for svc in airfi-gaming.service airfi-gaming-monitor.service airfi-gaming-network.service nginx remote-agent.service; do
        systemctl status "$svc" --no-pager 2>&1 | redact_stream > "${D}/service-${svc}.txt" || true
    done
    journalctl -u airfi-gaming.service -u airfi-gaming-monitor.service -n 300 --no-pager 2>&1 | redact_stream > "${D}/journal-airfi.log" || true
fi

if [[ -d /var/log/airfi-gaming ]]; then
    mkdir -p "${D}/app-logs"
    for f in /var/log/airfi-gaming/*.log; do
        [[ -f "$f" ]] && tail -n 300 "$f" | redact_stream > "${D}/app-logs/$(basename "$f")" || true
    done
fi

if [[ -f /var/lib/airfi-gaming/telemetry.json ]]; then
    cp /var/lib/airfi-gaming/telemetry.json "${D}/telemetry.json" || true
fi
if [[ -f /var/lib/airfi-gaming/wan-status.json ]]; then
    cp /var/lib/airfi-gaming/wan-status.json "${D}/wan-status.json" || true
fi
if [[ -f /etc/airfi-gaming/airfi-gaming.env ]]; then
    redact_stream < /etc/airfi-gaming/airfi-gaming.env > "${D}/config-env-redacted.txt" || true
fi
if [[ -f /etc/airfi-gaming/network.conf ]]; then
    redact_stream < /etc/airfi-gaming/network.conf > "${D}/network-conf-redacted.txt" || true
fi

# Never bundle dnsmasq.leases (passenger MACs/hostnames) or SQLite player tables
tar -czf "$ARCHIVE" -C "$STAGE" diag
# Retain only last 5 diagnostic archives to protect flash storage
ls -1t "${OUT_DIR}"/airfi-diagnostics-*.tar.gz 2>/dev/null | tail -n +6 | xargs -r rm -f || true

echo "Diagnostic archive created: ${ARCHIVE}"
