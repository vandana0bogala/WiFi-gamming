# Network Security & Outbound Restrictions – Vandana Wi-Fi Gaming Hub

## 1. Passenger Subnet & Isolation

- **Passenger Wi-Fi SSID**: `Vandana_Gaming` (WPA2-PSK, CCMP only, WPS disabled, `ap_isolate=1`)
- **Passenger subnet**: `192.168.50.0/24`
- **Gateway / Portal**: `192.168.50.1` (`http://play.vandana.local`)
- **DHCP pool**: `192.168.50.100–192.168.50.199` (`quiet-dhcp` enabled — no MAC/hostname logging)

> **Important hardware check:** On the actual Banana Pi BPI-M4, verify with two real smartphones that `ap_isolate=1` blocks **phone-to-phone** traffic while still allowing **phone-to-`192.168.50.1`** portal & WebSocket gameplay.

## 2. Firewall Allowlist (`network/nftables-vandana.conf.template`)

Dedicated tables (`inet vandana_gaming`, `ip vandana_nat`) isolate passengers without flushing existing host/management rules:

- **Allowed from passenger AP (`input_passenger`)**:
  - `UDP 67, 68` (DHCP)
  - `UDP/TCP 53` (local DNS only)
  - `TCP 80` (Nginx gaming portal on `192.168.50.1` only)
  - `ICMP` ping to gateway
  - `ct state established,related`
- **Explicitly blocked from passenger AP**:
  - `TCP/UDP 22, 8080, 8443, 9090` (SSH & management ports)
  - All other host ports (including backend port `3000` directly)
  - AP-to-AP forwarding (`forward_passenger` drop)

## 3. Default-Deny Outbound Policy for Gaming Application

| Component | Permitted Outbound Destinations | Purpose |
|---|---|---|
| `vandana-gaming.service` (Node.js backend) | **`lo` (`127.0.0.1` / `::1`) ONLY** | Enforced by **both** systemd (`IPAddressDeny=any`, `IPAddressAllow=localhost`) **and** `nftables` (`meta skuid "vandana-gaming" drop`). Zero internet access! |
| `vandana-gaming-monitor.service` | `127.0.0.1:3000/api/health` | Local health snapshot only |
| `remote-agent.service` (optional external Connect AIRFi channel) | Separate authorized management destination over Ethernet / future E3372 | Isolated from passenger LAN & gaming app |
| Passenger Wi-Fi NAT (`ENABLE_WAN_NAT`) | Optional (`1` = share WAN, `0` = offline gaming-only) | Explicit operator toggle; gaming works identically when `0` or unplugged |

## 4. Known Network Security Considerations

- **Plain HTTP on local bus LAN**: `http://192.168.50.1` uses HTTP (not HTTPS) because offline browsers reject self-signed certificates without internet PKI. Mitigations: WPA2-PSK wireless encryption, `ap_isolate=1`, zero PII/passwords/payments processed, strict CSP & sessionStorage tokens.
- **ARP spoofing protection**: On Banana Pi deployment, test enabling `ebtables`/`nft` bridge/ARP inspection only if supported by the verified kernel/driver.
- **WPA2 passphrase hygiene**: Never store real passphrases in Git; generate a strong unique passphrase (12+ chars) in `/etc/vandana-gaming/network.conf` (`chmod 600`), avoiding `|` and `&` characters (used as `sed` delimiter in `vandana-network-apply.sh`).
