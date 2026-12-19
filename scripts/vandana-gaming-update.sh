#!/usr/bin/env bash
# Vandana Wi-Fi Gaming Hub – Safe Atomic Update with Automatic Rollback
# Usage: sudo bash scripts/vandana-gaming-update.sh /path/to/vandana-gaming-vX.Y.Z.tar.gz

set -euo pipefail

PKG="${1:-}"
BASE_DIR="/opt/vandana-gaming"
RELEASES_DIR="${BASE_DIR}/releases"
CURRENT_LINK="${BASE_DIR}/current"
PREVIOUS_LINK="${BASE_DIR}/previous"
ETC_DIR="/etc/vandana-gaming"

if [[ $EUID -ne 0 ]]; then
    echo "ERROR: Run as root (sudo)." >&2
    exit 1
fi
if [[ -z "$PKG" || ! -f "$PKG" ]]; then
    echo "Usage: sudo bash $0 /path/to/vandana-gaming-vX.Y.Z.tar.gz" >&2
    exit 1
fi

# Verify SHA-256 checksum if sidecar file is present
if [[ -f "${PKG}.sha256" ]]; then
    echo "[1/5] Verifying SHA-256 checksum..."
    (cd "$(dirname "$PKG")" && sha256sum -c "$(basename "$PKG").sha256")
else
    echo "[1/5] No .sha256 sidecar found; skipping checksum verification."
fi

TMP_STAGE="$(mktemp -d /tmp/vandana-update.XXXXXX)"
cleanup() { rm -rf "$TMP_STAGE"; }
trap cleanup EXIT

echo "[2/5] Extracting release package..."
tar -xzf "$PKG" -C "$TMP_STAGE"
EXTRACTED_ROOT="$(find "$TMP_STAGE" -maxdepth 2 -name VERSION -printf '%h\n' | head -n 1)"
if [[ -z "$EXTRACTED_ROOT" || ! -f "${EXTRACTED_ROOT}/backend/server/index.js" ]]; then
    echo "ERROR: Invalid release archive (missing VERSION or backend/server/index.js)." >&2
    exit 1
fi

NEW_VERSION="$(tr -d '[:space:]' < "${EXTRACTED_ROOT}/VERSION")"
NEW_RELEASE_DIR="${RELEASES_DIR}/v${NEW_VERSION}-$(date -u '+%Y%m%dT%H%M%SZ')"
OLD_TARGET="$(readlink -f "$CURRENT_LINK" 2>/dev/null || true)"

echo "[3/5] Staging v${NEW_VERSION} at ${NEW_RELEASE_DIR}..."
mkdir -p "$NEW_RELEASE_DIR"
cp -a "${EXTRACTED_ROOT}/." "$NEW_RELEASE_DIR/"
find "$NEW_RELEASE_DIR" -type f -name '*.sh' -exec chmod 755 {} +
chown -R root:root "$NEW_RELEASE_DIR"

if [[ -n "$OLD_TARGET" && -d "$OLD_TARGET" ]]; then
    ln -sfn "$OLD_TARGET" "$PREVIOUS_LINK"
fi
ln -sfn "$NEW_RELEASE_DIR" "$CURRENT_LINK"

# Update systemd unit files (never touching remote-agent.service or /etc/vandana-gaming/* configs)
NODE_BIN="$(command -v node)"
if command -v systemctl >/dev/null 2>&1; then
    echo "[4/5] Reloading systemd units and restarting gaming services..."
    sed "s|/usr/bin/node|${NODE_BIN}|g" "${CURRENT_LINK}/deployment/systemd/vandana-gaming.service" \
        > /etc/systemd/system/vandana-gaming.service
    cp "${CURRENT_LINK}/deployment/systemd/vandana-gaming-monitor.service" /etc/systemd/system/vandana-gaming-monitor.service
    systemctl daemon-reload
    systemctl restart vandana-gaming.service vandana-gaming-monitor.service
fi

echo "[5/5] Verifying health of v${NEW_VERSION}..."
sleep 2
if bash "${CURRENT_LINK}/scripts/vandana-gaming-health.sh" >/dev/null 2>&1; then
    echo "SUCCESS: Updated to Vandana Wi-Fi Gaming Hub v${NEW_VERSION}."
    # Retain only the 3 most recent release directories to preserve eMMC/microSD space
    ls -1dt "${RELEASES_DIR}"/v* 2>/dev/null | tail -n +4 | xargs -r rm -rf || true
else
    echo "ERROR: Health check failed after update! Rolling back automatically..." >&2
    if [[ -n "$OLD_TARGET" && -d "$OLD_TARGET" ]]; then
        bash "${OLD_TARGET}/scripts/vandana-gaming-rollback.sh"
    fi
    exit 1
fi
