# Changelog

All notable changes to the AIRFi Commercial Bus Wi-Fi Gaming Hub will be documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and Semantic Versioning.

## [1.0.0] - 2026-12-19

### Added
- Initial production codebase for AIRFi Commercial Bus Wi-Fi Gaming Hub (Banana Pi BPI-M4 2GB target).
- Phase 1 inspection findings documenting the cloud `x86_64` development container vs. pending on-device Banana Pi BPI-M4 audit.
- Non-destructive `diagnostics/airfi-hardware-audit.sh` script for actual Banana Pi BPI-M4 hardware, OS, Wi-Fi chipset, driver, AP-mode, storage, network, and `remote-agent.service` inspection.
- Zero-dependency lightweight Node.js backend (`backend/`) with HTTP router, RFC 6455 WebSocket server, CSPRNG session tokens, rate limiting, input validation, and structured logging with secret redaction.
- SQLite persistence layer (`database/schema.sql` + `backend/services/database.js`) supporting `node:sqlite` (Node 22.5+) with `sqlite3` CLI fallback for ARM Node 18/20 LTS.
- Server-authoritative multiplayer engines for four initial games: Snake Battle (6 players), Mini Racing (6 players), Live Quiz (4 players), and Tic-Tac-Toe (2 players/match, multiple concurrent rooms).
- Mobile-first AIRFi-branded passenger portal (`frontend/`) with zero external CDNs/fonts, local SVG branding, live room browser, online counts, leaderboard, reconnection handling, and offline SVG QR code generator.
- Lightweight local HTML5 Canvas 2D shared game runtime (`games/shared/engine.js`) with touch controls.
- Network configuration templates (`network/`) for Stage A (Ethernet WAN + built-in Wi-Fi AP `AIRFi_Gaming` on `192.168.50.0/24`) and inactive Stage B (Huawei E3372 USB 4G modem readiness with WAN failover script).
- Systemd unit files (`deployment/systemd/`), logrotate config, and Connect AIRFi deployment manifest template (`deployment/connect-airfi/`).
- Complete lifecycle script suite (`scripts/`): install, update, uninstall, status, health, diagnostics, collect-logs, rollback, and reproducible release builder.
- Lightweight monitoring daemon script (`monitoring/airfi-monitor.sh`).
- Unit/integration test suite and 20-client simultaneous WebSocket load simulation (`tests/`).
- Complete engineering documentation suite (`documentation/01` through `07`).
