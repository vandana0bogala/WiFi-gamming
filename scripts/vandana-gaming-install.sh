#!/usr/bin/env bash
# Vandana Wi-Fi Gaming Hub – Idempotent Installer
# Usage: sudo bash scripts/vandana-gaming-install.sh [--skip-apt] [--with-network]
#
# Safety guarantees:
# - Never disables or modifies remote-agent.service
# - Never overwrites existing /etc/vandana-gaming/* configuration files
# - Does NOT activate hostapd/dnsmasq/nftables unless --with-network is explicitly passed

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
VERSION="$(tr -d '[:space:]' < "${SRC_ROOT}/VERSION" 2>/dev/null || echo 1.0.0)"

BASE_DIR="/opt/vandana-gaming"
RELEASES_DIR="${BASE_DIR}/releases"
RELEASE_DIR="${RELEASES_DIR}/v${VERSION}"
CURRENT_LINK="${BASE_DIR}/current"
ETC_DIR="/etc/vandana-gaming"
DATA_DIR="/var/lib/vandana-gaming"
LOG_DIR="/var/log/vandana-gaming"
SERVICE_USER="vandana-gaming"
REPORT_FILE="${DATA_DIR}/install-report.txt"

SKIP_APT=0
WITH_NETWORK=0
for arg in "$@"; do
    case "$arg" in
        --skip-apt) SKIP_APT=1 ;;
        --with-network) WITH_NETWORK=1 ;;
        *) echo "Unknown flag: $arg" >&2; exit 1 ;;
    esac
done

if [[ $EUID -ne 0 ]]; then
    echo "ERROR: Please run as root: sudo bash $0" >&2
    exit 1
fi

echo "=== Vandana Wi-Fi Gaming Hub Installer v${VERSION} ==="

OS_NAME="$(grep '^PRETTY_NAME=' /etc/os-release 2>/dev/null | cut -d= -f2- | tr -d '"' || echo unknown)"
ARCH="$(uname -m)"
KERNEL="$(uname -r)"
MEM_MB="$(awk '/^MemTotal:/ {printf "%d", $2/1024}' /proc/meminfo 2>/dev/null || echo 0)"
DISK_FREE_MB="$(df -Pm /opt 2>/dev/null | awk 'NR==2 {print $4}' || echo 0)"

echo "OS: ${OS_NAME} | Arch: ${ARCH} | Kernel: ${KERNEL} | RAM: ${MEM_MB} MB | Free /opt: ${DISK_FREE_MB} MB"

if [[ "$DISK_FREE_MB" -lt 250 ]]; then
    echo "ERROR: At least 250 MB free disk space is required under /opt (found ${DISK_FREE_MB} MB)." >&2
    exit 1
fi

# Check existing Connect AIRFi remote agent (read-only)
REMOTE_AGENT_STATE="not-present"
if command -v systemctl >/dev/null 2>&1; then
    REMOTE_AGENT_STATE="$(systemctl is-active remote-agent.service 2>/dev/null || echo inactive)"
fi
echo "Existing remote-agent.service state: ${REMOTE_AGENT_STATE} (will NOT be modified)"

# Check Wi-Fi AP capability (informational; does not fail backend install)
AP_CAPABLE="unknown"
if command -v iw >/dev/null 2>&1; then
    if iw list 2>/dev/null | grep -qE '^[[:space:]]*\* AP$'; then
        AP_CAPABLE="yes"
    else
        AP_CAPABLE="no"
    fi
fi
echo "Built-in Wi-Fi AP mode listed: ${AP_CAPABLE}"

# Install OS dependencies if apt-get is available and not skipped
if [[ "$SKIP_APT" -eq 0 ]] && command -v apt-get >/dev/null 2>&1; then
    echo "[1/7] Installing system dependencies..."
    export DEBIAN_FRONTEND=noninteractive
    apt-get update -qq
    apt-get install -y --no-install-recommends \
        sqlite3 nginx hostapd dnsmasq nftables iw iproute2 curl jq tar gzip logrotate usbutils ca-certificates
    if ! command -v node >/dev/null 2>&1; then
        apt-get install -y --no-install-recommends nodejs
    fi
else
    echo "[1/7] Skipping apt dependency installation (--skip-apt or non-Debian host)."
fi

NODE_BIN="$(command -v node || true)"
if [[ -z "$NODE_BIN" ]]; then
    echo "ERROR: Node.js (>= 18) is required but not installed." >&2
    exit 1
fi
NODE_MAJOR="$("$NODE_BIN" -p 'parseInt(process.versions.node.split(".")[0], 10)')"
if [[ "$NODE_MAJOR" -lt 18 ]]; then
    echo "ERROR: Node.js >= 18 required (found $("$NODE_BIN" -v))." >&2
    exit 1
fi

echo "[2/7] Creating service account and directories..."
if ! id "$SERVICE_USER" >/dev/null 2>&1; then
    useradd --system --no-create-home --shell /usr/sbin/nologin "$SERVICE_USER"
fi
mkdir -p "$RELEASES_DIR" "$ETC_DIR" "$DATA_DIR" "$LOG_DIR"

echo "[3/7] Installing release files to ${RELEASE_DIR}..."
mkdir -p "$RELEASE_DIR"
tar -C "$SRC_ROOT" \
    --exclude='.git' \
    --exclude='releases' \
    --exclude='data' \
    --exclude='logs' \
    --exclude='backups' \
    --exclude='*.db' \
    -cf - . | tar -C "$RELEASE_DIR" -xf -

find "$RELEASE_DIR" -type f -name '*.sh' -exec chmod 755 {} +
ln -sfn "$RELEASE_DIR" "$CURRENT_LINK"

echo "[4/7] Preparing configuration templates (preserving existing configs)..."
if [[ ! -f "${ETC_DIR}/vandana-gaming.env" ]]; then
    cp "${CURRENT_LINK}/config/vandana-gaming.env.example" "${ETC_DIR}/vandana-gaming.env"
    chmod 640 "${ETC_DIR}/vandana-gaming.env"
    chown root:"$SERVICE_USER" "${ETC_DIR}/vandana-gaming.env"
fi
if [[ ! -f "${ETC_DIR}/network.conf" ]]; then
    cp "${CURRENT_LINK}/config/network.conf.example" "${ETC_DIR}/network.conf"
    chmod 600 "${ETC_DIR}/network.conf"
fi
if [[ ! -f "${ETC_DIR}/e3372-policy.conf" ]]; then
    cp "${CURRENT_LINK}/network/stage-b-e3372/e3372-policy.conf.example" "${ETC_DIR}/e3372-policy.conf"
    chmod 640 "${ETC_DIR}/e3372-policy.conf"
fi

chown -R "${SERVICE_USER}:${SERVICE_USER}" "$DATA_DIR" "$LOG_DIR"
chmod 750 "$DATA_DIR" "$LOG_DIR"
chown -R root:root "$RELEASE_DIR"

echo "[5/7] Installing systemd units and logrotate policy..."
if command -v systemctl >/dev/null 2>&1; then
    sed "s|/usr/bin/node|${NODE_BIN}|g" "${CURRENT_LINK}/deployment/systemd/vandana-gaming.service" \
        > /etc/systemd/system/vandana-gaming.service
    cp "${CURRENT_LINK}/deployment/systemd/vandana-gaming-monitor.service" /etc/systemd/system/vandana-gaming-monitor.service
    cp "${CURRENT_LINK}/deployment/systemd/vandana-gaming-network.service" /etc/systemd/system/vandana-gaming-network.service
    cp "${CURRENT_LINK}/deployment/systemd/vandana-privacy-cleanup.service" /etc/systemd/system/vandana-privacy-cleanup.service
    cp "${CURRENT_LINK}/deployment/systemd/vandana-privacy-cleanup.timer" /etc/systemd/system/vandana-privacy-cleanup.timer
    systemctl daemon-reload
    systemctl enable vandana-gaming.service vandana-gaming-monitor.service vandana-privacy-cleanup.timer
    systemctl restart vandana-gaming.service vandana-gaming-monitor.service
    systemctl start vandana-privacy-cleanup.timer
fi
if [[ -d /etc/logrotate.d ]]; then
    cp "${CURRENT_LINK}/deployment/logrotate/vandana-gaming" /etc/logrotate.d/vandana-gaming
fi

if [[ "$WITH_NETWORK" -eq 1 ]]; then
    echo "[6/7] Applying passenger Wi-Fi network configuration (--with-network)..."
    bash "${CURRENT_LINK}/network/vandana-network-apply.sh"
    if command -v systemctl >/dev/null 2>&1; then
        systemctl enable vandana-gaming-network.service
    fi
else
    echo "[6/7] Skipping AP network activation (edit ${ETC_DIR}/network.conf and run network/vandana-network-apply.sh after Wi-Fi audit)."
fi

echo "[7/7] Running post-install health check..."
sleep 2
HEALTH_STATUS="skipped"
if bash "${CURRENT_LINK}/scripts/vandana-gaming-health.sh" >/dev/null 2>&1; then
    HEALTH_STATUS="PASS"
else
    HEALTH_STATUS="FAIL"
fi

cat > "$REPORT_FILE" <<EOF
Vandana Wi-Fi Gaming Hub Installation Report
Timestamp: $(date -u '+%Y-%m-%dT%H:%M:%SZ')
Version: ${VERSION}
Install Path: ${CURRENT_LINK} -> ${RELEASE_DIR}
OS: ${OS_NAME}
Architecture: ${ARCH}
Kernel: ${KERNEL}
Node.js: $("$NODE_BIN" -v)
RAM (MB): ${MEM_MB}
Free /opt (MB): ${DISK_FREE_MB}
Built-in Wi-Fi AP Capable: ${AP_CAPABLE}
remote-agent.service: ${REMOTE_AGENT_STATE}
Health Check: ${HEALTH_STATUS}
EOF
chown "${SERVICE_USER}:${SERVICE_USER}" "$REPORT_FILE" || true

cat "$REPORT_FILE"
[[ "$HEALTH_STATUS" == "PASS" ]] || echo "WARNING: Health check returned FAIL — run scripts/vandana-gaming-status.sh for details."
