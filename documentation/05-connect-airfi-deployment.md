# 05 – Connect AIRFi Remote Deployment Guide

> **Verification Statement:** The Connect AIRFi `remote-agent.service` on your actual Banana Pi BPI-M4 was **not accessible** from this cloud development container. This workflow uses **only** standard file-transfer and remote shell execution — it does **not** assume or invent any undocumented Connect AIRFi API endpoints, OTA hooks, or scheduled job features.

## 1. Before First Deployment: Inspect `remote-agent.service`

In Connect AIRFi remote shell (or SSH), run:

```bash
bash diagnostics/airfi-hardware-audit.sh --output /tmp/airfi-bpi-audit.txt
```

Review Section 8 (`remote-agent.service status` and unit definition with secrets redacted) and confirm:
- Working directory and ports used by `remote-agent.service` (ensure no port `3000` or `80` conflict).
- User account running `remote-agent.service`.
- That the agent communicates strictly over the WAN/management interface (Ethernet or future E3372) — never exposed to passengers on `192.168.50.0/24`.

## 2. Build Release Package (Dev Workstation / Antigravity)

```bash
bash scripts/airfi-gaming-build-release.sh
```

Outputs:
- `releases/airfi-gaming-v1.0.0.tar.gz`
- `releases/airfi-gaming-v1.0.0.sha256`

## 3. Remote Deployment Workflow

```text
VS Code / Antigravity (Git repo)
        |
        v
bash scripts/airfi-gaming-build-release.sh
        |
        v
Connect AIRFi Files  ──► Upload .tar.gz + .sha256 to /tmp/ on Banana Pi
        |
        v
Connect AIRFi Remote Shell ──► Run install / update / health / diagnostics commands
        |
        v
AIRFi Gaming Hub live on Banana Pi (remote-agent.service untouched)
```

### First-Time Installation
```bash
cd /tmp
sha256sum -c airfi-gaming-v1.0.0.sha256
tar -xzf airfi-gaming-v1.0.0.tar.gz
cd airfi-gaming-v1.0.0
sudo bash scripts/airfi-gaming-install.sh
```

### Subsequent Remote Updates (with Automatic Rollback)
Upload the new version's `.tar.gz` and `.sha256` to `/tmp/` via Connect AIRFi Files, then execute:
```bash
sudo bash /opt/airfi-gaming/current/scripts/airfi-gaming-update.sh /tmp/airfi-gaming-v1.0.1.tar.gz
```

## 4. Operational Command Cheat Sheet (Remote Shell)

| Operation | Verified Shell Command |
|---|---|
| Check version, services, CPU/RAM/disk/temp, Wi-Fi & E3372 | `sudo bash /opt/airfi-gaming/current/scripts/airfi-gaming-status.sh` |
| Health check (exit code 0 = OK) | `bash /opt/airfi-gaming/current/scripts/airfi-gaming-health.sh` |
| Restart gaming services | `sudo systemctl restart airfi-gaming.service airfi-gaming-monitor.service` |
| Stop gaming services | `sudo systemctl stop airfi-gaming-monitor.service airfi-gaming.service` |
| Read live telemetry snapshot | `cat /var/lib/airfi-gaming/telemetry.json` |
| Check E3372 WAN status (safe read-only) | `sudo bash /opt/airfi-gaming/current/network/stage-b-e3372/airfi-wan-failover.sh --check` |
| Collect redacted logs | `sudo bash /opt/airfi-gaming/current/scripts/airfi-gaming-collect-logs.sh 300` |
| Generate diagnostic archive (download via Connect AIRFi Files) | `sudo bash /opt/airfi-gaming/current/scripts/airfi-gaming-diagnostics.sh` |
| Roll back to previous release | `sudo bash /opt/airfi-gaming/current/scripts/airfi-gaming-rollback.sh` |
| Confirm `remote-agent.service` healthy | `systemctl status remote-agent.service --no-pager` |

## 5. Downloading Diagnostics via Connect AIRFi Files

Run `airfi-gaming-diagnostics.sh`; it prints the exact path under `/var/lib/airfi-gaming/diagnostics/airfi-diagnostics-<UTC>.tar.gz`. Download that file via Connect AIRFi Files. Only the 5 most recent archives are retained to protect eMMC/microSD capacity. All Wi-Fi passphrases, tokens, passwords, and passenger MAC/DHCP leases are excluded or redacted.
