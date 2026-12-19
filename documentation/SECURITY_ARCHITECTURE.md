# Security Architecture – Vandana Wi-Fi Gaming Hub

**Product Owner:** Vandana  
**Platform:** Banana Pi BPI-M4 (2GB RAM)

## 1. Layered Defense Model

```text
Passenger Smartphones (192.168.50.100–199)
        │  WPA2-PSK CCMP + ap_isolate=1
        ▼
hostapd / dnsmasq (quiet-dhcp — no MAC/hostname logs)
        │  nftables default-deny input (only TCP 53/80, UDP 53/67/68, ICMP)
        ▼
Nginx Reverse Proxy (192.168.50.1:80 — blocks /api/internal/*)
        │  Loopback only (127.0.0.1:3000)
        ▼
vandana-gaming.service (non-root user, MemoryMax=384M)
   ├── IPAddressDeny=any / IPAddressAllow=localhost  (ZERO outbound internet)
   ├── nftables skuid vandana-gaming output drop     (defense-in-depth)
   ├── CSPRNG opaque tokens (SHA-256 hashed in SQLite)
   ├── Strict WS Origin check (anti-CSWSH) + frame limit (16 KB)
   ├── Server-authoritative game engines (anti-cheat)
   ├── Strict static file allowlist + realpath symlink guard
   └── SQLite WAL (0750 dir, ephemeral TTL rows, zero PII)
```

## 2. Separation from Remote Management

- `remote-agent.service` (optional Connect AIRFi deployment channel) runs **separately** over the WAN/management interface (Ethernet or future Huawei E3372).
- Passengers on `192.168.50.0/24` **cannot** reach SSH (`22`), management ports, `remote-agent.service`, backend port `3000` directly, configuration files, logs, or SQLite files.

## 3. Hardening Controls Implemented in Code

- **Non-root dedicated user**: `vandana-gaming` with `/usr/sbin/nologin` shell.
- **Systemd sandboxing** (`deployment/systemd/vandana-gaming.service`): `IPAddressDeny=any`, `IPAddressAllow=localhost`, `NoNewPrivileges=true`, `PrivateTmp=true`, `PrivateDevices=true`, `ProtectSystem=strict`, `ProtectHome=true`, `ProtectKernelTunables=true`, `ProtectKernelModules=true`, `ProtectControlGroups=true`, `RestrictSUIDSGID=true`, `LockPersonality=true`, `CapabilityBoundingSet=`.
- **HTTP security headers**: Strict CSP (`default-src 'self'; script-src 'self'; form-action 'self'; object-src 'none'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, restrictive `Permissions-Policy` (`geolocation=(), microphone=(), camera=(), usb=(), bluetooth=(), payment=(), interest-cohort=(), browsing-topics=()`).
- **Release integrity**: Reproducible `.tar.gz` archives verified with SHA-256 checksums before installation or update.
