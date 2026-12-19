# Vandana Wi-Fi Gaming Hub

**Project Owner:** Vandana (Independent Personal Project)  
**Target Hardware:** Banana Pi BPI-M4 (2GB RAM)  
**Passenger Wi-Fi SSID:** `Vandana_Gaming`  
**Local Gaming Portal:** `http://192.168.50.1` (`http://play.vandana.local`)  
**Current Version:** `1.0.0`

> **Ownership Note:** This is an independently developed product owned and maintained by **Vandana**. Connect AIRFi may be used solely as an optional external remote-management channel for deployment and diagnostics; this is **not** an AIRFi or SR Networks product.

A lightweight, **zero-external-dependency**, offline-first local multiplayer gaming platform engineered for commercial passenger buses. Passengers connect their smartphones to the bus Wi-Fi (`Vandana_Gaming`), open `http://192.168.50.1` (or `http://play.vandana.local`), and play simultaneously with zero app downloads and zero internet required.

> **Current Implementation Status (Honest Engineering Note)**  
> This repository was developed and verified inside a cloud Linux `x86_64` container (not physically connected to the Banana Pi BPI-M4). The complete application stack, network templates, lifecycle scripts, Connect AIRFi deployment workflow, monitoring, diagnostics, release packager, unit tests, and 20-client WebSocket load test are **implemented and tested**. On-device Banana Pi hardware inspection (`diagnostics/vandana-hardware-audit.sh`), built-in Wi-Fi AP verification, physical 20-phone RF testing, and 8-hour soak testing are **ready to run and clearly marked PENDING** in [01-hardware-os-compatibility-report.md](documentation/01-hardware-os-compatibility-report.md) and [07-validation-and-test-plan.md](documentation/07-validation-and-test-plan.md).

## Key Features

- **Zero External Dependencies / Zero CDNs**: Pure Node.js HTTP + RFC 6455 WebSocket server, SQLite (`node:sqlite` on Node 22.5+ with `sqlite3` CLI fallback for ARM Node 18/20), self-hosted HTML5/CSS/JS frontend, and local ISO/IEC 18004 SVG QR code generator.
- **4 Server-Authoritative Multiplayer Games** (configurable in `config/games.json` for 20 passengers):
  - **Snake Battle** (up to 6 players/room)
  - **Mini Racing** (up to 6 players/room, 3-lap circuit)
  - **Live Quiz** (up to 4 players/room, 30 original questions)
  - **Tic-Tac-Toe** (2 players/room, multiple concurrent rooms + auto-match)
- **Anti-Cheat & Security**: Server-computed scores/collisions/answers, CSPRNG SHA-256 hashed session tokens, rate limiting, strict input sanitization, CSP headers, passenger `nftables` isolation, and automatic secret redaction in logs/diagnostics.
- **Stage A & Stage B Network Readiness**:
  - **Stage A (current)**: Preserves wired Ethernet WAN & `remote-agent.service` completely untouched while providing `Vandana_Gaming` AP templates (`192.168.50.0/24`).
  - **Stage B (future)**: Prepared (inactive) Huawei E3372 USB 4G detection & failover script (`network/stage-b-e3372/`).
- **Connect AIRFi Ready**: Uses verified standard file-transfer + remote shell workflows with zero assumed/undocumented APIs.

## Quick Start (Local Development & Testing)

```bash
npm start          # Starts server on http://127.0.0.1:3000
npm test           # Runs automated unit & integration tests
npm run loadtest   # Runs 20-client simultaneous WebSocket load simulation
npm run release    # Builds releases/vandana-gaming-v1.0.0.tar.gz + .sha256
```

## On-Device Banana Pi Deployment Flow

1. **Audit actual hardware first (read-only)**:
   ```bash
   bash diagnostics/vandana-hardware-audit.sh --output /tmp/vandana-bpi-audit.txt
   ```
2. **Build & upload release** via Connect AIRFi Files: `releases/vandana-gaming-v1.0.0.tar.gz` + `.sha256`.
3. **Install** via Connect AIRFi remote shell:
   ```bash
   sudo bash scripts/vandana-gaming-install.sh
   ```
4. **Configure & activate AP** (only after confirming `* AP` in `iw list`):
   - Edit `/etc/vandana-gaming/network.conf` with verified interface names & generated WPA2 passphrase.
   - Run `sudo bash /opt/vandana-gaming/current/network/vandana-network-apply.sh`.
   - Recovery anytime: `sudo bash /opt/vandana-gaming/current/network/vandana-network-recover.sh`.

## Documentation Index

1. [Hardware & OS Compatibility Report](documentation/01-hardware-os-compatibility-report.md)
2. [Wi-Fi Chipset & AP-Mode Validation](documentation/02-wifi-ap-validation.md)
3. [Network Architecture (Stage A & Stage B E3372)](documentation/03-network-architecture.md)
4. [Captive Portal Guide & Limitations](documentation/04-captive-portal-guide.md)
5. [Connect AIRFi Remote Deployment Guide](documentation/05-connect-airfi-deployment.md)
6. [Operations, Monitoring, Diagnostics & Security](documentation/06-operations-monitoring-security.md)
7. [Validation & Hardware Acceptance Test Plan](documentation/07-validation-and-test-plan.md)

## Repository Layout

```text
├── backend/         # HTTP router, RFC 6455 WS hub, auth, rooms, SQLite, 4 game engines
├── frontend/        # Mobile-first Vandana portal, CSS, local QR generator, SVG brand assets
├── games/           # Shared lightweight Canvas 2D runtime + Snake, Racing, Quiz, Tic-Tac-Toe
├── config/          # Runtime env template, games.json, quiz bank, network.conf template
├── database/        # SQLite WAL schema
├── network/         # hostapd, dnsmasq, nginx, nftables templates, apply/recover, Stage B E3372
├── deployment/      # systemd units, logrotate, Connect AIRFi manifest
├── scripts/         # Install, update, uninstall, status, health, diagnostics, logs, rollback, build
├── monitoring/      # Lightweight atomic telemetry collector
├── diagnostics/     # Non-destructive Banana Pi hardware/OS/Wi-Fi/remote-agent audit script
├── tests/           # Unit/integration tests & 20-client WebSocket simulation
└── documentation/   # Engineering docs 01–07
```
