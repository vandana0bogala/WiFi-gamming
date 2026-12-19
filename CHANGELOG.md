# Changelog

All notable changes to the Vandana Wi-Fi Gaming Hub will be documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and Semantic Versioning.

## [1.0.0] - 2026-12-19

### Added
- Independent product ownership and branding for **Vandana Wi-Fi Gaming Hub** (`Vandana_Gaming` SSID, `http://192.168.50.1`, `http://play.vandana.local`), with optional Connect AIRFi deployment isolated under `deployment/remote-management/connect-airfi/`.
- Initial production codebase targeting Banana Pi BPI-M4 2GB RAM.
- Phase 1 inspection findings documenting the cloud `x86_64` development container vs. pending on-device Banana Pi BPI-M4 audit.
- Non-destructive `diagnostics/vandana-hardware-audit.sh` script for actual Banana Pi BPI-M4 hardware, OS, Wi-Fi chipset, driver, AP-mode, storage, network, and `remote-agent.service` inspection.
- Zero-dependency lightweight Node.js backend (`backend/`) with HTTP router, RFC 6455 WebSocket server (with CSWSH `Origin` validation), CSPRNG session tokens, rate limiting, input validation, and structured privacy-safe logging with secret redaction.
- Privacy-by-design SQLite persistence layer (`database/schema.sql` + `backend/services/database.js`) supporting `node:sqlite` (Node 22.5+) with `sqlite3` CLI fallback for ARM Node 18/20 LTS, ephemeral session TTLs, no persistent `player_id` on leaderboards, and automatic expiry cleanup.
- **7 server-authoritative multiplayer games**: Snake Battle (6/room), Mini Racing (6/room), Live Quiz (4/room), Tic-Tac-Toe (2/room), Connect Four (2/room), Word Blitz (6/room, 45-word bank), and Reaction Tap (6/room, server-measured `ms` reflexes).
- Mobile-first **Vandana Wi-Fi Gaming Hub** passenger portal (`frontend/`) with custom SVG banners for all 7 games, zero external CDNs/fonts, quick-pick nicknames, Top-3 leaderboard podium, Web Audio FX toggle, `sessionStorage`-only sessions, zero cookies, live room browser, and offline ISO/IEC 18004 SVG QR code generator (using active host/LAN origin).
- LAN-ready dev mode (`npm run start:lan`, `0.0.0.0:3000` with startup LAN URL logging); production defaults to `127.0.0.1:3000` behind Nginx.
- Security & privacy hardening: strict static-file traversal/symlink/dotfile/allowlist defense, authenticated `POST /api/rooms`, public room & leaderboard privacy, prototype-pollution guards, `IPAddressDeny=any` + `IPAddressAllow=localhost` systemd sandboxing, `nftables skuid vandana-gaming drop`, `quiet-dhcp`, `scripts/privacy-cleanup.sh`, hourly `vandana-privacy-cleanup.timer`, and CycloneDX SBOM (`deployment/sbom/vandana-gaming-sbom.json`).
- Network configuration templates (`network/`) for Stage A (Ethernet WAN + built-in Wi-Fi AP `Vandana_Gaming` on `192.168.50.0/24`) and inactive Stage B (Huawei E3372 USB 4G modem readiness with WAN failover script).
- Systemd unit files (`deployment/systemd/`), logrotate config, and full lifecycle script suite (`scripts/`): install, update, uninstall, status, health, diagnostics, collect-logs, rollback, privacy-cleanup, and reproducible release builder.
- Automated unit/integration, security-boundary, privacy-by-design (`npm run test:privacy`), and 20-client simultaneous WebSocket load tests (`tests/`).
- Complete documentation suite (`documentation/01`–`07` plus `PRIVACY_POLICY.md`, `SECURITY_ARCHITECTURE.md`, `DATA_COLLECTION_INVENTORY.md`, `DATA_RETENTION_POLICY.md`, `NETWORK_SECURITY.md`, `THREAT_MODEL.md`, `SECURITY_TEST_REPORT.md`, and `DEPENDENCY_INVENTORY.md`).
