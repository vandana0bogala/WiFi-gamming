# 05 – Connect AIRFi Remote Deployment Guide (Optional External Channel)

> **Ownership & Independence Notice:** **Vandana Wi-Fi Gaming Hub** is an independently developed personal product owned by **Vandana**. It is **not** an official AIRFi or SR Networks product. Connect AIRFi is referenced solely as an optional external remote-management channel used to transfer files and run authorized maintenance commands on compatible devices. All gaming application code, branding, and lifecycle scripts remain completely independent of Connect AIRFi.

> **Verification Statement:** The existing `remote-agent.service` on your actual Banana Pi BPI-M4 was **not accessible** from this cloud development container. This workflow uses **only** standard authorized file-transfer and remote shell execution — it does **not** assume or invent any undocumented Connect AIRFi API endpoints, OTA hooks, or scheduled job features.

## 1. Before First Deployment: Inspect `remote-agent.service`

In Connect AIRFi remote shell (or SSH), run:

```bash
bash diagnostics/vandana-hardware-audit.sh --output /tmp/vandana-bpi-audit.txt
```

Review Section 8 (`remote-agent.service status` and unit definition with secrets redacted) and confirm:
- Working directory and ports used by `remote-agent.service` (ensure no port `3000` or `80` conflict).
- User account running `remote-agent.service`.
- That the agent communicates strictly over the WAN/management interface (Ethernet or future E3372) — never exposed to passengers on `192.168.50.0/24`.

## 2. Build Release Package (Dev Workstation / Antigravity)

```bash
bash scripts/vandana-gaming-build-release.sh
```

Outputs:
- `releases/vandana-gaming-v1.0.0.tar.gz`
- `releases/vandana-gaming-v1.0.0.sha256`

## 3. Remote Deployment Workflow

```text
VS Code / Antigravity (Git repo)
        |
        v
bash scripts/vandana-gaming-build-release.sh
        |
        v
Connect AIRFi Files  ──► Upload .tar.gz + .sha256 to /tmp/ on Banana Pi
        |
        v
Connect AIRFi Remote Shell ──► Run install / update / health / diagnostics commands
        |
        v
Vandana Wi-Fi Gaming Hub live on Banana Pi (remote-agent.service untouched)
```

### First-Time Installation
```bash
cd /tmp
sha256sum -c vandana-gaming-v1.0.0.sha256
tar -xzf vandana-gaming-v1.0.0.tar.gz
cd vandana-gaming-v1.0.0
sudo bash scripts/vandana-gaming-install.sh
```

### Subsequent Remote Updates (with Automatic Rollback)
Upload the new version's `.tar.gz` and `.sha256` to `/tmp/` via Connect AIRFi Files, then execute:
```bash
sudo bash /opt/vandana-gaming/current/scripts/vandana-gaming-update.sh /tmp/vandana-gaming-v1.0.1.tar.gz
```

## 4. Operational Command Cheat Sheet (Remote Shell)

| Operation | Verified Shell Command |
|---|---|
| Check version, services, CPU/RAM/disk/temp, Wi-Fi & E3372 | `sudo bash /opt/vandana-gaming/current/scripts/vandana-gaming-status.sh` |
| Health check (exit code 0 = OK) | `bash /opt/vandana-gaming/current/scripts/vandana-gaming-health.sh` |
| Restart gaming services | `sudo systemctl restart vandana-gaming.service vandana-gaming-monitor.service` |
| Stop gaming services | `sudo systemctl stop vandana-gaming-monitor.service vandana-gaming.service` |
| Read live telemetry snapshot | `cat /var/lib/vandana-gaming/telemetry.json` |
| Check E3372 WAN status (safe read-only) | `sudo bash /opt/vandana-gaming/current/network/stage-b-e3372/vandana-wan-failover.sh --check` |
| Collect redacted logs | `sudo bash /opt/vandana-gaming/current/scripts/vandana-gaming-collect-logs.sh 300` |
| Generate diagnostic archive (download via Connect AIRFi Files) | `sudo bash /opt/vandana-gaming/current/scripts/vandana-gaming-diagnostics.sh` |
| Roll back to previous release | `sudo bash /opt/vandana-gaming/current/scripts/vandana-gaming-rollback.sh` |
| Confirm `remote-agent.service` healthy | `systemctl status remote-agent.service --no-pager` |

## 5. Downloading Diagnostics via Connect AIRFi Files

Run `vandana-gaming-diagnostics.sh`; it prints the exact path under `/var/lib/vandana-gaming/diagnostics/vandana-diagnostics-<UTC>.tar.gz`. Download that file via Connect AIRFi Files. Only the 5 most recent archives are retained to protect eMMC/microSD capacity. All Wi-Fi passphrases, tokens, passwords, and passenger MAC/DHCP leases are excluded or redacted.
