#!/usr/bin/env bash
# Vandana Safe Network Apply Script (Stage A: Ethernet WAN + Built-in Wi-Fi AP)
# Creates a timestamped backup BEFORE changing anything, refuses placeholder values,
# verifies AP mode via `iw list`, preserves the existing Ethernet connection, and rolls
# back automatically if hostapd/dnsmasq/nftables fails to come up.

set -euo pipefail

CONF="/etc/vandana-gaming/network.conf"
APP_DIR="/opt/vandana-gaming/current"
BACKUP_ROOT="/var/lib/vandana-gaming/network-backups"
TS="$(date -u '+%Y%m%dT%H%M%SZ')"
BACKUP_DIR="${BACKUP_ROOT}/${TS}"

if [[ $EUID -ne 0 ]]; then
    echo "ERROR: Run as root (sudo)." >&2
    exit 1
fi

if [[ ! -f "$CONF" ]]; then
    echo "ERROR: $CONF not found. Copy config/network.conf.example and fill in verified interface names." >&2
    exit 1
fi

# shellcheck disable=SC1090
source "$CONF"

# Safety checks — refuse unedited placeholders
for var in AP_INTERFACE WAN_ETH_INTERFACE AP_WPA_PASSPHRASE; do
    val="${!var:-}"
    if [[ -z "$val" || "$val" == REPLACE_* ]]; then
        echo "ERROR: $var is not configured in $CONF." >&2
        exit 1
    fi
done

if [[ "${#AP_WPA_PASSPHRASE}" -lt 8 ]]; then
    echo "ERROR: AP_WPA_PASSPHRASE must be at least 8 characters (12+ recommended)." >&2
    exit 1
fi

if [[ "$AP_INTERFACE" == "$WAN_ETH_INTERFACE" ]]; then
    echo "ERROR: AP_INTERFACE and WAN_ETH_INTERFACE must not be the same interface!" >&2
    exit 1
fi

if ! command -v iw >/dev/null 2>&1; then
    echo "ERROR: 'iw' is not installed. Cannot verify Wi-Fi AP mode." >&2
    exit 1
fi

if ! iw list 2>/dev/null | grep -qE '^[[:space:]]*\* AP$'; then
    echo "ERROR: Built-in Wi-Fi driver does not report AP mode in 'iw list'. Aborting without changes." >&2
    exit 1
fi

if ! ip link show "$AP_INTERFACE" >/dev/null 2>&1; then
    echo "ERROR: Wi-Fi interface '$AP_INTERFACE' does not exist." >&2
    exit 1
fi

# Subnet overlap check against existing Ethernet routes
AP_PREFIX="${AP_GATEWAY_IP%.*}."
if ip -4 route | grep -v "dev ${AP_INTERFACE}" | grep -q "$AP_PREFIX"; then
    echo "ERROR: Passenger subnet ${AP_SUBNET_CIDR} overlaps an existing route! Pick a different subnet." >&2
    exit 1
fi

echo "[1/5] Backing up existing network state to ${BACKUP_DIR}..."
mkdir -p "$BACKUP_DIR"
ip -br addr > "${BACKUP_DIR}/ip-addr.txt" 2>&1 || true
ip -4 route > "${BACKUP_DIR}/ip-route.txt" 2>&1 || true
if command -v nft >/dev/null 2>&1; then
    nft list ruleset > "${BACKUP_DIR}/nft-ruleset.txt" 2>&1 || true
fi
for f in /etc/vandana-gaming/hostapd.conf /etc/vandana-gaming/dnsmasq.conf /etc/nginx/sites-enabled/vandana-gaming /etc/nftables.d/vandana-gaming.nft; do
    if [[ -e "$f" ]]; then
        cp -a "$f" "$BACKUP_DIR/" || true
    fi
done
ln -sfn "$BACKUP_DIR" "${BACKUP_ROOT}/latest"

rollback_on_error() {
    echo "ERROR: Network apply failed — executing recovery script..." >&2
    bash "${APP_DIR}/network/vandana-network-recover.sh" "$BACKUP_DIR" || true
    exit 1
}
trap rollback_on_error ERR

echo "[2/5] Rendering hostapd, dnsmasq, nftables, and nginx configs..."
mkdir -p /etc/vandana-gaming /var/lib/vandana-gaming /var/log/vandana-gaming /etc/nftables.d

sed \
    -e "s|__AP_INTERFACE__|${AP_INTERFACE}|g" \
    -e "s|__AP_SSID__|${AP_SSID}|g" \
    -e "s|__AP_COUNTRY_CODE__|${AP_COUNTRY_CODE}|g" \
    -e "s|__AP_HW_MODE__|${AP_HW_MODE}|g" \
    -e "s|__AP_CHANNEL__|${AP_CHANNEL}|g" \
    -e "s|__AP_MAX_CLIENTS__|${AP_MAX_CLIENTS}|g" \
    -e "s|__AP_WPA_PASSPHRASE__|${AP_WPA_PASSPHRASE}|g" \
    "${APP_DIR}/network/hostapd.conf.template" > /etc/vandana-gaming/hostapd.conf
chmod 600 /etc/vandana-gaming/hostapd.conf

sed \
    -e "s|__AP_INTERFACE__|${AP_INTERFACE}|g" \
    -e "s|__DHCP_RANGE_START__|${DHCP_RANGE_START}|g" \
    -e "s|__DHCP_RANGE_END__|${DHCP_RANGE_END}|g" \
    -e "s|__AP_NETMASK__|${AP_NETMASK}|g" \
    -e "s|__DHCP_LEASE_TIME__|${DHCP_LEASE_TIME}|g" \
    -e "s|__AP_GATEWAY_IP__|${AP_GATEWAY_IP}|g" \
    -e "s|__PORTAL_HOSTNAME__|${PORTAL_HOSTNAME}|g" \
    "${APP_DIR}/network/dnsmasq.conf.template" > /etc/vandana-gaming/dnsmasq.conf

if [[ "${ENABLE_WAN_NAT:-1}" -eq 1 ]]; then
    MGMT_LAN_CIDR="${MGMT_LAN_CIDR:-192.168.1.0/24}"
    FORWARD_RULES="iifname \"${AP_INTERFACE}\" oifname \"${WAN_ETH_INTERFACE}\" ip daddr ${MGMT_LAN_CIDR} drop\n        iifname \"${AP_INTERFACE}\" oifname \"${WAN_ETH_INTERFACE}\" accept\n        iifname \"${WAN_ETH_INTERFACE}\" oifname \"${AP_INTERFACE}\" ct state established,related accept"
    NAT_RULES="oifname \"${WAN_ETH_INTERFACE}\" ip saddr ${AP_SUBNET_CIDR} masquerade"
    sysctl -w net.ipv4.ip_forward=1 >/dev/null
else
    FORWARD_RULES="iifname \"${AP_INTERFACE}\" drop"
    NAT_RULES=""
fi

sed \
    -e "s|__AP_INTERFACE__|${AP_INTERFACE}|g" \
    -e "s|__BLOCKED_PORTS__|${BLOCKED_PASSENGER_PORTS:-22,8080,8443,9090}|g" \
    -e "s|__FORWARD_RULES__|${FORWARD_RULES}|g" \
    -e "s|__NAT_RULES__|${NAT_RULES}|g" \
    "${APP_DIR}/network/nftables-vandana.conf.template" > /etc/nftables.d/vandana-gaming.nft

sed \
    -e "s|__AP_GATEWAY_IP__|${AP_GATEWAY_IP}|g" \
    -e "s|__PORTAL_HOSTNAME__|${PORTAL_HOSTNAME}|g" \
    "${APP_DIR}/network/nginx-vandana-gaming.conf.template" > /etc/nginx/sites-available/vandana-gaming
ln -sfn /etc/nginx/sites-available/vandana-gaming /etc/nginx/sites-enabled/vandana-gaming

echo "[3/5] Assigning gateway IP ${AP_GATEWAY_IP}/24 to ${AP_INTERFACE} (Ethernet untouched)..."
ip link set "$AP_INTERFACE" up
ip addr replace "${AP_GATEWAY_IP}/24" dev "$AP_INTERFACE"

echo "[4/5] Applying isolated nftables tables..."
if command -v nft >/dev/null 2>&1; then
    nft delete table inet vandana_gaming 2>/dev/null || true
    nft delete table ip vandana_nat 2>/dev/null || true
    nft -f /etc/nftables.d/vandana-gaming.nft
fi

echo "[5/5] Validating nginx and starting hostapd/dnsmasq..."
nginx -t
systemctl reload nginx || systemctl restart nginx
hostapd -B -P /run/vandana-hostapd.pid /etc/vandana-gaming/hostapd.conf
dnsmasq -C /etc/vandana-gaming/dnsmasq.conf -x /run/vandana-dnsmasq.pid

trap - ERR
echo "SUCCESS: Vandana_Gaming AP applied on ${AP_INTERFACE} (${AP_GATEWAY_IP}/24). Ethernet ${WAN_ETH_INTERFACE} untouched."
