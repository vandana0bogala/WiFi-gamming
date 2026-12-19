# 03 – Network Architecture (Stage A & Stage B)

## 1. Design Principle: Passenger LAN Independence

The passenger Wi-Fi subnet (`192.168.50.0/24`) and gaming server (`192.168.50.1` / `play.vandana.local`) are completely decoupled from the WAN interface. Disconnecting Ethernet or the future Huawei E3372 USB 4G modem **never** stops local gameplay, room management, WebSocket communication, or SQLite leaderboards.

## 2. Stage A – Current Development Environment (Active Target)

```text
Existing Ethernet LAN (WAN / Management / Connect AIRFi)
        |
        |  (Untouched IP, default route, DNS, remote-agent.service)
        v
Banana Pi BPI-M4 (2GB RAM)
   ├── Gaming Server (127.0.0.1:3000 -> Nginx bound to 192.168.50.1:80)
   ├── SQLite Database (/var/lib/vandana-gaming/vandana-gaming.db)
   ├── Monitoring Collector (/var/lib/vandana-gaming/telemetry.json)
   └── Built-in Wi-Fi AP (hostapd + dnsmasq, 192.168.50.0/24)
            |
            v
     SSID: Vandana_Gaming (WPA2-PSK, CCMP, ap_isolate=1)
     DHCP: 192.168.50.100–192.168.50.199
            |
            v
     Up to 20 Passenger Smartphones -> http://192.168.50.1 / http://play.vandana.local
```

## 3. Stage B – Future Bus Deployment (Huawei E3372 USB 4G — Prepared / Inactive)

```text
Huawei E3372 USB 4G (Optional WAN)
        |
        v
Banana Pi BPI-M4 (2GB RAM) — Identical software & 192.168.50.0/24 passenger LAN
        |
        v
SSID: Vandana_Gaming -> 20 Passenger Smartphones
```

- **Prepared files:** `network/stage-b-e3372/e3372-policy.conf.example` and `network/stage-b-e3372/vandana-wan-failover.sh`.
- **Safe default:** `E3372_ENABLED=0` and `AUTO_FAILOVER=0`. Route metrics are **never** touched until the modem is physically connected, its exact USB VID:PID mode (`12d1:14dc` HiLink CDC-ECM vs `12d1:1506` Stick) is verified via `lsusb`, and the operator enables it explicitly.
- **No subnet clash:** Huawei E3372 HiLink commonly serves `192.168.8.0/24`; passenger Wi-Fi uses `192.168.50.0/24`.

## 4. Passenger Isolation & Firewall (`nftables`)

`network/nftables-vandana.conf.template` creates dedicated tables (`inet vandana_gaming` and `ip vandana_nat`) **without flushing** the system ruleset or touching `remote-agent.service`:

- **Blocked from passengers:** SSH (`22`), management ports (`8080, 8443, 9090`), all other host input ports, client-to-client forwarding (`ap_isolate=1` + nft drop), and Nginx explicitly denies `/api/internal/*` with `403`.
- **Allowed from passengers:** DHCP (`67/68`), DNS (`53`), HTTP Gaming Portal (`80` on `192.168.50.1`), ICMP ping to gateway.
- **Optional NAT:** Controlled by `ENABLE_WAN_NAT=1` (share internet) or `0` (strictly offline gaming-only hotspot).

## 5. Safe Apply & Recovery

- **Apply:** `sudo bash network/vandana-network-apply.sh` — refuses unedited `REPLACE_*` placeholders, checks `iw list` for `* AP`, checks for subnet overlap against `ip -4 route`, creates a timestamped backup under `/var/lib/vandana-gaming/network-backups/`, and **automatically triggers recovery** on error.
- **Manual recovery:** `sudo bash network/vandana-network-recover.sh` — stops Vandana `hostapd`/`dnsmasq`, removes ONLY Vandana nftables tables, restores previous Vandana configs, and leaves Ethernet & `remote-agent.service` intact.
