# 01 – Hardware and OS Compatibility Report

> **Status: PENDING ON-DEVICE BANANA PI BPI-M4 AUDIT**  
> This development session is running inside an isolated **cloud Linux `x86_64` container** (GitHub Codespace / sandbox), **not** directly on the physical Banana Pi BPI-M4 hardware. No Banana Pi hardware specs, Wi-Fi chipset models, kernel drivers, or `remote-agent.service` internals have been assumed or fabricated.

## 1. Inspected Development Environment Findings (Actual Output)

The Phase 1 inspection commands were executed in the current workspace on **2026-12-19**:

| Property | Observed Value (Dev Container) |
|---|---|
| OS | Ubuntu 24.04.5 LTS (Noble Numbat) |
| Kernel | `6.8.0-1073-azure` (`#82~22.04.1-Ubuntu SMP`) |
| Architecture | `x86_64` |
| CPU | 2 vCPU, AMD EPYC 7763 64-Core Processor |
| RAM | 7.8 GiB total (5.4 GiB available, 0B swap) |
| Storage | Overlay root 32G (18G free); `/tmp` 44G (40G free) |
| Network | Loopback only (`lo 127.0.0.1/8 ::1/128`); no Ethernet/Wi-Fi in sandbox |
| Wireless tools | `iw`: **not installed** |
| USB tools | `lsusb`: **not installed** |
| `systemd` | **Not running** in container (`remote-agent.service` cannot be queried here) |
| Installed runtimes | `node v24.22.2` (with built-in `node:sqlite`), `npm 11.19.1`, `python3 3.14.2`, `sqlite3 3.45.1`, `git`, `tar`, `sha256sum` |
| Missing target binaries | `nginx`, `hostapd`, `dnsmasq` (installed on target Banana Pi during deployment) |

### Existing Git Repository Findings
- Branch: `main` (tracking `origin/main`)
- Status at inspection: clean working tree
- Commits at inspection: `77c36e3 Initial commit`
- Existing files: `README.md` (14 bytes: `# WiFi-gamming`)

## 2. Target Hardware Facts Still Required from the Real Banana Pi BPI-M4

Run the read-only audit script directly on your Banana Pi BPI-M4 via **Connect AIRFi remote shell** or SSH **before** applying any AP or network changes:

```bash
bash diagnostics/vandana-hardware-audit.sh --output /tmp/vandana-bpi-audit.txt
```

Capture and record these exact fields in the table below:

| Field | Banana Pi BPI-M4 Actual Value | Source Command |
|---|---|---|
| Exact board revision / DT model | *PENDING* | `/proc/device-tree/model` |
| SoC & CPU architecture (`aarch64` / `armv7l`) | *PENDING* | `lscpu`, `uname -m` |
| Linux distribution & version | *PENDING* | `cat /etc/os-release` |
| Kernel version | *PENDING* | `uname -a` |
| Total RAM & swap | *PENDING* | `free -h` |
| Storage type (eMMC vs microSD) & free space | *PENDING* | `lsblk`, `df -h` |
| Built-in Wi-Fi chipset & USB/SDIO modalias | *PENDING* | `/sys/class/net/*/device/modalias` |
| Wi-Fi kernel driver | *PENDING* | `/sys/class/net/*/device/driver` |
| Wi-Fi interface name (e.g., `wlan0`) | *PENDING* | `iw dev` |
| AP mode supported? | *PENDING* | `iw list` (`* AP`) |
| Supported bands (2.4 GHz / 5 GHz) & channels | *PENDING* | `iw list` |
| Regulatory domain | *PENDING* | `iw reg get` |
| Active Ethernet interface & subnet | *PENDING* | `ip -br addr`, `ip route` |
| Active network manager | *PENDING* | `systemctl is-active NetworkManager systemd-networkd dhcpcd` |
| Active firewall (`nftables` / `ufw` / `iptables`) | *PENDING* | `nft list ruleset`, `ufw status` |
| `hostapd` / `dnsmasq` / `nginx` / `node` / `sqlite3` versions | *PENDING* | Audit section 7 |
| `remote-agent.service` definition & user | *PENDING* | `systemctl cat remote-agent.service` |
| Huawei E3372 attached? | *No (expected Stage A)* | `lsusb` |

## 3. Known Development Risks (Banana Pi BPI-M4 Class Hardware)

1. **Built-in Wi-Fi AP driver stability & client cap**: Depending on the installed board revision and vendor kernel, the onboard SDIO/USB Wi-Fi driver may have limited `hostapd` compatibility, restricted 5 GHz AP DFS channels, or firmware limits below 20 concurrent stations. **Do not assume 20-client AP stability until verified with `iw list` and a live soak test.**
2. **Simultaneous dual-band AP**: Most single-radio chipsets cannot run 2.4 GHz and 5 GHz APs simultaneously. Default template targets single-radio **2.4 GHz (`hw_mode=g`, channel 1/6/11)** for maximum Android/iOS compatibility and cabin penetration.
3. **2 GB RAM budget**: Installing heavy stacks or native build toolchains can trigger OOM pressure. This product uses **zero external Node.js npm dependencies**, SQLite in WAL mode, and strict systemd memory caps (`MemoryMax=384M` for the backend).
4. **microSD / eMMC write wear**: Continuous SQLite writes or verbose logs shorten flash lifespan. Logs are rotated aggressively with size limits, telemetry overwrites a single JSON snapshot, and SQLite runs in `WAL` + `synchronous=NORMAL` mode with periodic checkpointing.
5. **Subnet overlap**: Ethernet office/dev LANs often use `192.168.1.0/24` or `192.168.0.0/24`, and Huawei E3372 HiLink modems default to `192.168.8.0/24`. The passenger hotspot uses **`192.168.50.0/24`** specifically to avoid collisions, but this must still be verified against `ip route` on the target device.
6. **Undocumented Connect AIRFi agent behavior**: Never overwrite or disable `remote-agent.service`. Inspect its actual unit file and supported file-transfer/shell capabilities first.
7. **Node.js version mismatch on target**: This dev container runs Node 24 (`node:sqlite` built in). Older Ubuntu/Armbian images may ship Node 18/20. Our database adapter automatically falls back to the `sqlite3` CLI when `node:sqlite` is unavailable, so no native C++ compilation (`node-gyp`) is required.

## 4. Required Target Dependencies (Banana Pi BPI-M4)

Core packages installed by `scripts/vandana-gaming-install.sh`:
- `nodejs` (>= 18 LTS recommended; >= 22 uses built-in `node:sqlite`)
- `sqlite3` (CLI fallback + diagnostics inspection)
- `nginx` (reverse proxy, static compression, WebSocket upgrade, captive-portal endpoints, admin-path blocking)
- `hostapd` (WPA2-PSK access point — only enabled after `iw list` confirms AP mode)
- `dnsmasq` (DHCP `192.168.50.100–199` + local DNS `play.vandana.local`)
- `nftables` (passenger isolation & optional NAT)
- `iw`, `iproute2`, `curl`, `jq`, `tar`, `gzip`, `logrotate`, `usbutils`
