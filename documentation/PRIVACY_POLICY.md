# Privacy Policy – Vandana Wi-Fi Gaming Hub

**Product Owner:** Vandana (Independent Personal Project)  
**Product:** Vandana Wi-Fi Gaming Hub (`v1.0.0`)  
**Target Platform:** Banana Pi BPI-M4 (2GB RAM)

## 1. Zero Data-Mining Commitment

Vandana Wi-Fi Gaming Hub is built on **privacy-by-design**, **local-first processing**, and **strict data minimisation**. The gaming server does **not** collect, profile, mine, sell, share, or transmit passenger personal information.

## 2. What We Never Collect

- Real names, phone numbers, email addresses, or contact lists
- Photos, camera feeds, or microphone recordings
- Device identifiers, MAC addresses (at application level), IMEI, SIM data, or advertising IDs
- Browser fingerprints, browsing history, or websites visited
- Location, movement, or cross-session passenger profiles
- Tracking cookies, advertising SDKs, Google Analytics, Facebook Pixel, or hidden telemetry

## 3. Minimum Temporary Information Processed

Only the technical data needed to run live local multiplayer rounds is processed:

- A randomly generated temporary player ID (`p_<csprng>`)
- An optional player nickname explicitly chosen by the passenger (e.g. `Roadster_42`)
- Current temporary game room ID, game state, round score, and WebSocket connection state
- Transient network metadata used in memory only by the OS/HTTP rate limiter (never stored in player histories)

All session storage in the browser uses **`sessionStorage`** (automatically cleared when the tab closes). **No cookies** are set.

## 4. Local-Only Operation

All portal assets, games, WebSockets, rooms, scores, and leaderboards operate **entirely inside the local bus Wi-Fi LAN (`192.168.50.0/24`)**. Zero gameplay data is transmitted to cloud servers, analytics services, or third parties.

## 5. Automatic Deletion

- Disconnected player sessions are deleted automatically after a short timeout (default **10 minutes**).
- Expired leaderboard round entries (containing **no** persistent `player_id`) are deleted automatically after **4 hours** (configurable via `VANDANA_LEADERBOARD_TTL_MS`).
- Anonymous aggregate session counts are purged after **24 hours**.
- Manual cleanup is available anytime via `sudo bash scripts/privacy-cleanup.sh` (runs hourly via `vandana-privacy-cleanup.timer`).

## 6. Disclaimer

This document describes the technical privacy architecture implemented in the software. It does not constitute legal advice or a formal regulatory-compliance certification.
