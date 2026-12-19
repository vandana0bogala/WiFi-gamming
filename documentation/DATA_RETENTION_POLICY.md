# Data Retention Policy – Vandana Wi-Fi Gaming Hub

| Category | Storage | Default Retention | Configurable Via | Deletion Mechanism |
|---|---|---|---|---|
| Disconnected player session (`players` row + RAM) | Memory & SQLite | **10 minutes** after disconnect | `VANDANA_DISCONNECTED_TIMEOUT_MS` | Automatic in-process sweep (5 min) + `scripts/privacy-cleanup.sh` |
| Active session maximum TTL | Memory & SQLite | **4 hours** | `VANDANA_SESSION_TTL_MS` | Automatic sweep + hourly systemd timer |
| Trip leaderboard entries (`session_scores`, no `player_id`) | SQLite | **4 hours** | `VANDANA_LEADERBOARD_TTL_MS` | Automatic sweep + hourly systemd timer |
| Anonymous aggregate game sessions (`game_sessions`) | SQLite | **24 hours** | `VANDANA_SESSION_RETENTION_MS` | Automatic sweep + hourly systemd timer |
| Operational event rows (`system_events`) | SQLite | Max **200** recent rows | Hard cap in DB adapter | FIFO trim on insert + cleanup script |
| Browser session token | Browser `sessionStorage` | **Tab lifetime** | Browser-enforced | Cleared immediately when passenger closes tab |
| Application logs | `/var/log/vandana-gaming/` | **7 days** (max `10M`, compressed) | `deployment/logrotate/vandana-gaming` | `logrotate` + `scripts/privacy-cleanup.sh` |
| Diagnostic archives | `/var/lib/vandana-gaming/diagnostics/` | Last **5** archives / max **7 days** | `VANDANA_DIAG_RETENTION_DAYS` | Generator prune + `scripts/privacy-cleanup.sh` |

## Manual Privacy Cleanup

Run anytime without disrupting active games:

```bash
sudo bash scripts/privacy-cleanup.sh
```

Automated execution is enabled via `vandana-privacy-cleanup.timer` (hourly).
