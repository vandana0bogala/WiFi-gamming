# Dependency Inventory & Supply-Chain Report

**Product:** Vandana Wi-Fi Gaming Hub (`v1.0.0`)  
**Owner:** Vandana  
**SBOM:** [vandana-gaming-sbom.json](../deployment/sbom/vandana-gaming-sbom.json)

## 1. Application Runtime Dependencies (`package.json`)

| Package | Version | Source | Purpose | Vulnerabilities |
|---|---|---|---|---|
| **None (`dependencies`: 0)** | N/A | N/A | Pure Node.js standard library (`node:http`, `node:crypto`, `node:fs`, `node:path`, `node:os`, `node:child_process`, optional `node:sqlite`) | **0 npm dependencies — 0 npm supply-chain surface** |
| **None (`devDependencies`: 0)** | N/A | N/A | Built-in `node:test`, `node:assert`, and native `WebSocket` | **0 dev dependencies** |

## 2. Frontend External Dependencies

| Resource | Status |
|---|---|
| External CDNs (unpkg / jsdelivr / cdnjs) | **NONE** |
| Google Fonts / external fonts | **NONE** (system UI font stack) |
| Analytics / Tracking SDKs (GA, Pixel, Sentry, etc.) | **NONE** |
| Phaser 3 CDN | **NONE** (lightweight local HTML5 Canvas 2D runtime in `games/shared/engine.js`) |
| QR Code generator | **Local pure JS** (`frontend/js/qrcode.js`, ISO/IEC 18004) |
| Sound effects | **Local Web Audio API synthesizer** (`frontend/js/audio.js`) |
| Images / Icons / Game art | **Local original SVGs** (`frontend/assets/*.svg`) |

## 3. Target Operating System Packages (Banana Pi BPI-M4)

| Package | Licence | Purpose | Pinning / Source |
|---|---|---|---|
| `nodejs` (`>= 18 LTS`) | MIT | Backend HTTP/WS server | OS distro repository (pin via apt) |
| `sqlite3` | Public Domain | CLI fallback & cleanup script | OS distro repository |
| `nginx` | BSD-2-Clause | Reverse proxy & `/api/internal/*` block | OS distro repository |
| `hostapd` | BSD-3-Clause | WPA2-PSK AP (`Vandana_Gaming`) | OS distro repository |
| `dnsmasq` | GPL-2.0 / GPL-3.0 | DHCP & local DNS (`quiet-dhcp`) | OS distro repository |
| `nftables` | GPL-2.0 | Default-deny firewall & outbound block | OS distro repository |
| `iw`, `iproute2`, `curl`, `jq`, `tar`, `gzip`, `logrotate`, `usbutils` | Standard OSS | Diagnostics, monitoring, log rotation, E3372 USB detection | OS distro repository |

## 4. Vulnerability Review Note

- Because `package.json` contains **zero** third-party npm packages, `npm audit` has no external package tree to flag.
- OS-level CVEs for `nodejs`, `nginx`, `hostapd`, `dnsmasq`, `sqlite3`, and kernel on the actual Banana Pi BPI-M4 **must** be checked and patched on-device using `apt-get update && apt-get upgrade` during staging.
