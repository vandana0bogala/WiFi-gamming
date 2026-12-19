# 06 – Operations, Monitoring, Diagnostics & Security

## 1. Systemd Services

| Service | Purpose | Enabled by Default? | Restart Policy |
|---|---|---|---|
| `vandana-gaming.service` | Node.js HTTP + WebSocket multiplayer backend (`127.0.0.1:3000`, `MemoryMax=384M`) | Yes | `always`, 3s |
| `vandana-gaming-monitor.service` | Writes atomic telemetry JSON every 30s (`MemoryMax=64M`, `Nice=15`) | Yes | `always`, 10s |
| `vandana-gaming-network.service` | Opt-in AP/DHCP/nftables setup (`vandana-network-apply.sh`) | No (manual opt-in after Phase 2 audit) | oneshot |
| `remote-agent.service` | Existing Connect AIRFi management agent | **Untouched** | Existing |

## 2. Monitoring Snapshot (`/var/lib/vandana-gaming/telemetry.json`)

Updated every 30 seconds by `monitoring/vandana-monitor.sh` using atomic temp-file rename (minimal flash wear):
- `loadAvg1m`, `memTotalMb`, `memAvailableMb`, `diskUsedPct`, `cpuTempC`
- `apInterface`, `wifiClientCount`
- `backendStatus`, `backendRestarts`
- `ethernetState`, `e3372Present`
- Embedded `backendHealth` (`uptimeSec`, `wsConnections`, `onlinePlayers`, `rooms`, `memoryMb`)

## 3. Security Controls Implemented

1. **WPA2-PSK CCMP only** (no WEP/TKIP; no hardcoded passphrase in Git; `chmod 600` on rendered `hostapd.conf`).
2. **Passenger network isolation** (`ap_isolate=1`, dedicated `nftables` table blocking SSH/mgmt ports, Nginx bound exclusively to `192.168.50.1:80`, `/api/internal/*` denied with `403`).
3. **Server-authoritative gaming**: All scores, physics, laps, quiz answer checks (`correctIndex` hidden during active questions), and Tic-Tac-Toe turn validation happen strictly on the server. Client-supplied scores are ignored.
4. **Session authentication**: CSPRNG opaque tokens stored only as SHA-256 hashes in SQLite, verified via `crypto.timingSafeEqual`, with configurable expiry (`VANDANA_SESSION_TTL_MS`).
5. **Input & transport hygiene**: Strict player-name sanitization, XSS-safe DOM (`textContent`), CSP & security headers, HTTP & WebSocket sliding-window rate limiters, 16 KB max WS frame size, `SO_NODELAY`.
6. **Secret-free logs & diagnostics**: Automatic regex redaction in `backend/server/logger.js`, `vandana-gaming-diagnostics.sh`, and `vandana-gaming-collect-logs.sh`. Passenger DHCP leases (`dnsmasq.leases`) and SQLite player tables are never included in diagnostic archives.
7. **Flash longevity**: Logrotate (`daily`, `rotate 7`, `maxsize 10M`, `compress`), SQLite `WAL` mode + periodic checkpoint, retention of last 3 release builds and last 5 diagnostic archives.
