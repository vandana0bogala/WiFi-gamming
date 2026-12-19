#!/usr/bin/env bash
# Vandana Wi-Fi Gaming Hub – Reproducible Release Package Builder
# Produces:
#   releases/vandana-gaming-v<version>.tar.gz
#   releases/vandana-gaming-v<version>.sha256

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
VERSION="$(tr -d '[:space:]' < "${ROOT_DIR}/VERSION")"
PKG_NAME="vandana-gaming-v${VERSION}"
OUT_DIR="${ROOT_DIR}/releases"
STAGE="$(mktemp -d /tmp/vandana-release.XXXXXX)"

cleanup() { rm -rf "$STAGE"; }
trap cleanup EXIT

mkdir -p "$OUT_DIR" "${STAGE}/${PKG_NAME}"

# Copy reproducible product tree (excludes .git, runtime data, secrets, logs, previous releases)
tar -C "$ROOT_DIR" \
    --exclude='.git' \
    --exclude='releases' \
    --exclude='data' \
    --exclude='logs' \
    --exclude='backups' \
    --exclude='diagnostics-out' \
    --exclude='node_modules' \
    --exclude='*.db' \
    --exclude='*.db-*' \
    --exclude='config/vandana-gaming.env' \
    --exclude='config/network.conf' \
    --exclude='network/hostapd.conf' \
    --exclude='network/dnsmasq.conf' \
    --exclude='network/nginx-vandana-gaming.conf' \
    --exclude='network/nftables-vandana.conf' \
    -cf - . | tar -C "${STAGE}/${PKG_NAME}" -xf -

find "${STAGE}/${PKG_NAME}" -type f -name '*.sh' -exec chmod 755 {} +

ARCHIVE="${OUT_DIR}/${PKG_NAME}.tar.gz"
CHECKSUM="${OUT_DIR}/${PKG_NAME}.sha256"

# Deterministic tar ordering where supported
if tar --version 2>/dev/null | grep -q 'GNU tar'; then
    tar --sort=name --owner=0 --group=0 --numeric-owner \
        -czf "$ARCHIVE" -C "$STAGE" "$PKG_NAME"
else
    tar -czf "$ARCHIVE" -C "$STAGE" "$PKG_NAME"
fi

(cd "$OUT_DIR" && sha256sum "${PKG_NAME}.tar.gz" > "${PKG_NAME}.sha256")

echo "Built release package:"
echo "  Archive : ${ARCHIVE}"
echo "  Checksum: ${CHECKSUM}"
cat "$CHECKSUM"
