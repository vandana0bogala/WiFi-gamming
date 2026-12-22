# 07 – Validation & Hardware Acceptance Test Plan (Phase 10)

> **Important:** Automated software tests and a 20-client local WebSocket simulation have been executed in the dev container (see test output in session logs). **Physical 20-smartphone Wi-Fi performance and 8-hour Banana Pi soak testing MUST be run on the actual BPI-M4 hardware before commercial acceptance.** Do not mark hardware criteria as passed until verified measurements are recorded below.

## 1. Software Verification (Executed in Dev Container)

Run anytime:
```bash
npm test          # REST API, auth, SQLite persistence, room isolation, all 4 games, anti-cheat, QR code
npm run loadtest  # 20 simultaneous WebSocket clients across Snake (6), Racing (6), Quiz (4), XO (2x2)
```

## 2. Physical Banana Pi BPI-M4 Hardware Acceptance Matrix

| # | Test Case | Target Threshold | Actual Measurement | Status |
|---|---|---|---|---|
| 1 | Auto-start after reboot | Portal & backend live within 60s of power-on | Services enabled; reboot test not yet approved/run | PENDING |
| 2 | Passenger Wi-Fi `Vandana_Gaming` | Broadcast active, WPA2 connects cleanly | `wlan0` AP ch 6 active (`hostapd v2.10`); phone connected | PASS (single phone) |
| 3 | 20 concurrent smartphones | 20/20 connected, `station dump` count = 20 | *PENDING* | PENDING |
| 4 | Local portal load time | `< 2s` on mid-range Android & iOS | *PENDING* | PENDING |
| 5 | Concurrent multiplayer (all 4 games) | Snake(6)+Racing(6)+Quiz(4)+XO(2+2) smooth | *PENDING* | PENDING |
| 6 | Room isolation | Closing/errors in Room A do not affect Room B | *PENDING* | PENDING |
| 7 | Offline WAN unplug test | Unplug Ethernet → active games continue uninterrupted | *PENDING* | PENDING |
| 8 | Ethernet WAN present | `remote-agent.service` stays connected; optional NAT works | *PENDING* | PENDING |
| 9 | Process kill auto-recovery | `kill -9` node PID → systemd restarts within 5s | *PENDING* | PENDING |
| 10 | Remote update & rollback | Upload release via Connect AIRFi Files → update → rollback | *PENDING* | PENDING |
| 11 | Diagnostics archive download | Redacted `.tar.gz` generated & contains zero secrets | *PENDING* | PENDING |
| 12 | 8-hour continuous soak test | Zero crashes, CPU `< 75%`, RAM `< 1.2GB`, temp `< 80°C`, minimal WS drops | *PENDING* | PENDING |
| 13 | Cabin RF coverage | Signal usable front, middle, and rear bus rows | *PENDING* | PENDING |
| 14 | Future Stage B E3372 check | Modem detected cleanly when plugged in; portal IP stays `192.168.50.1` | *PENDING* | DEFERRED |
