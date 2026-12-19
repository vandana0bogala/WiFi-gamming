# Threat Model – Vandana Wi-Fi Gaming Hub

| Threat | Impact | Mitigation Implemented | Residual Risk / Hardware Check |
|---|---|---|---|
| **Silent passenger data mining / telemetry** | High | Zero npm deps, zero CDNs/trackers/cookies, `sessionStorage`, `IPAddressDeny=any`, `nftables skuid vandana-gaming drop`, `quiet-dhcp` | Verify on Banana Pi with `tcpdump` during soak test |
| **Passenger accesses SSH / admin / DB / logs** | Critical | `nftables` passenger drop, Nginx bound to `192.168.50.1:80` denying `/api/internal/*`, strict `serveStaticFile` traversal/symlink/dotfile block, `0750` `data/` | Verify live `nmap` scan from a passenger phone on Banana Pi |
| **Cross-Site WebSocket Hijacking (CSWSH)** | High | `isValidWsOrigin()` rejects cross-site browser `Origin` headers with `HTTP 403` | Low |
| **Score / game-state cheating** | Medium | 100% server-authoritative engines; client scores/coords/timestamps ignored; quiz answers & Word Blitz answers hidden until reveal | Low |
| **Room DoS / DB registration flood** | Medium | `POST /api/rooms` requires valid auth token + `12/min` per-IP limit; `POST /api/players/register` capped at `12/min` per-IP; `maxRooms=12`; `maxWsConnections=32`; `MAX_FRAME_BYTES=16 KB` | Monitor under 20-phone test |
| **XSS via nickname or game input** | High | Strict `sanitizePlayerName` regex, DOM writes via `textContent` (no untrusted `innerHTML`), strict CSP `script-src 'self'` | Low |
| **SQL injection** | High | Prepared statements (`node:sqlite` primary) + strict literal escaping with `\0` stripping (`sqlite3` CLI fallback) | Low |
| **Prototype pollution / malformed JSON** | Medium | `hasDangerousKey()` rejects `__proto__`/`constructor`/`prototype`; `readJsonBody` caps body at `16 KB` | Low |
| **Stolen Wi-Fi / plain-HTTP local sniffing** | Medium | WPA2-PSK CCMP, `ap_isolate=1`, zero PII/passwords/payments on the portal, short-lived opaque tokens | Expected residual risk for offline HTTP hotspot without trusted TLS CA |
| **Long-term retention of player data** | High | Disconnected timeout (`10m`), leaderboard TTL (`4h`, no `player_id`), session retention (`24h`), hourly `vandana-privacy-cleanup.timer` | Low |
| **Supply-chain compromise** | High | Zero runtime npm packages; CycloneDX SBOM; SHA-256 release verification before install/update | Keep OS packages updated on Banana Pi |
