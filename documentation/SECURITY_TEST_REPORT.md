# Security Test Report – Vandana Wi-Fi Gaming Hub

**Date:** 2026-12-19  
**Environment Verified:** Cloud Linux `x86_64` dev container (`Node v24.22.2`, `sqlite3 3.45.1`).  
**Target Hardware Verification Status:** Physical Banana Pi BPI-M4 checks (`nftables`, `hostapd ap_isolate=1`, `nmap` from passenger phone, `tcpdump` zero-outbound capture, `remote-agent.service` coexistence) are **PENDING** until run on-device.

## Software Security & Privacy Test Matrix

| # | Requirement | Status | Verification Method |
|---|---|---|---|
| 1 | Passenger cannot access SSH | **PENDING (Hardware)** | Configured in `nftables-vandana.conf.template` (`tcp/udp 22 drop`); must verify on Banana Pi with `nmap` from Wi-Fi client |
| 2 | Passenger cannot access management interfaces | **PASS (App) / PENDING (LAN)** | Nginx blocks `/api/internal/*` with `403`; backend requires Bearer token (`403` tested) |
| 3 | Passenger cannot read database files | **PASS** | Automated test: `/data/vandana-gaming.db` returns `403`; `data/` dir mode `0750` |
| 4 | Passenger cannot access diagnostic archives | **PASS** | Automated test: `/var/lib/vandana-gaming/diagnostics/` not served; `/config/`, `/logs/`, `/backups/`, `/backend/`, `/scripts/`, `/network/`, `/deployment/` return `403` |
| 5 | Passenger cannot access restricted ports | **PENDING (Hardware)** | Enforced by `nftables` default-deny input chain; must verify on Banana Pi |
| 6 | App does not send unexpected outbound requests | **PASS (Code + Systemd Config) / PENDING (tcpdump)** | Verified zero `fetch`/`http.request`/`https.request` calls in `backend/`; systemd `IPAddressDeny=any` + `IPAddressAllow=localhost`; `nftables skuid vandana-gaming drop` |
| 7 | App does not load third-party tracking scripts | **PASS** | Automated scan of all `frontend/` & `games/` files confirms zero CDNs, trackers, analytics, or external fonts |
| 8 | App does not create tracking cookies or persistent `localStorage` | **PASS** | Automated test confirms zero `Set-Cookie` headers; code scan confirms zero `localStorage` calls (uses `sessionStorage`) |
| 9 | Player sessions expire | **PASS** | Automated test verifies expired session tokens are rejected |
| 10 | Expired temporary data is deleted | **PASS** | Automated test verifies `purgeExpiredData()` removes expired players & leaderboard rows |
| 11 | WebSocket origin & message validation works | **PASS** | Automated test confirms cross-origin WS upgrade returns `HTTP 403` (anti-CSWSH); malformed JSON/types rejected |
| 12 | Invalid game messages rejected | **PASS** | Automated tests across all 7 engines confirm invalid moves, out-of-turn inputs, and injected scores are rejected/ignored |
| 13 | SQL injection tests pass | **PASS** | Prepared statements (`node:sqlite`) + safe escaped `sqlite3` CLI fallback with `\0` stripping; tested with quotes/SQL meta-chars |
| 14 | XSS tests pass | **PASS** | `sanitizePlayerName` rejects `<script>`, HTML/control chars; strict CSP header verified |
| 15 | Unauthorized admin / room-create requests blocked | **PASS** | `/api/internal/metrics` returns `403` without Bearer token; `POST /api/rooms` returns `401` without valid player session |
| 16 | Game communication continues without internet | **PASS** | Confirmed offline loopback E2E + 20-client load test with zero external network calls |
| 17 | Connect AIRFi remote management unaffected | **PENDING (Hardware)** | Separate service (`remote-agent.service` never modified); verify on Banana Pi after install |
| 18 | Privacy cleanup does not affect active rooms | **PASS** | Automated test verifies active `game_sessions` row remains intact while expired rows are deleted |

## Verified Execution Summary (2026-12-19)

- **`npm test`**: **14 / 14 passed** (381 ms)
- **`npm run test:privacy`**: **8 / 8 passed** (347 ms)
- **`npm run loadtest`**: **20 / 20 WS clients, 5 active rooms, 748 broadcast frames, 91.1 MB RSS, 0 errors**
- **Release package**: `releases/vandana-gaming-v1.0.0.tar.gz` verified with SHA-256 (`vandana-gaming-v1.0.0.sha256`)
