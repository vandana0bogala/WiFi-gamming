# Data Collection Inventory – Vandana Wi-Fi Gaming Hub

| Data Item | Collected? | Purpose | Storage Location | Retention | Contains PII? |
|---|---|---|---|---|---|
| Real name / phone / email / contacts | **NO** | Never collected | None | N/A | No |
| Photos / camera / microphone | **NO** | Blocked via `Permissions-Policy` | None | N/A | No |
| MAC address / IMEI / SIM / Ad ID | **NO** | `quiet-dhcp` enabled; never read by app | None | N/A | No |
| Browser fingerprint / tracking cookies | **NO** | Zero cookies set; zero fingerprinting | None | N/A | No |
| Browsing history / visited URLs | **NO** | Never logged or proxied to analytics | None | N/A | No |
| Optional player nickname | Yes (user-entered) | Display inside active room & short-lived trip leaderboard | Memory + ephemeral SQLite | Session timeout (`10m` disconnected) / Leaderboard TTL (`4h`) | Pseudonymous only |
| Random temporary `player_id` | Yes | Authenticate active WS/room actions | Memory + ephemeral SQLite (never returned on `/api/leaderboard` or `/api/rooms`) | Deleted on disconnect timeout (`10m`) or session expiry | No |
| SHA-256 hash of CSPRNG session token | Yes | Verify active player session (`timingSafeEqual`) | Ephemeral SQLite | Deleted with player session | No |
| Client IP address | Transient only | In-memory sliding-window HTTP rate limiter | Volatile RAM only (pruned every 60s) | Never persisted to SQLite or app logs | Transient network data |
| Aggregate session count (`game_id`, `player_count`, timestamps) | Yes | Operational room counts & system health | SQLite `game_sessions` | `24h` (auto-purged) | No |
| Aggregate host telemetry (CPU, RAM, disk, temp, client count) | Yes | Hardware monitoring & remote diagnostics | `/var/lib/vandana-gaming/telemetry.json` | Single overwritten snapshot | No |
