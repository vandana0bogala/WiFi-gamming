# 02 – Wi-Fi Chipset and AP-Mode Validation Procedure (Phase 2)

> **Status (2026-12-22):** Gates 1–3 **PASSED** on the actual Banana Pi BPI-M4 (Realtek RTL8821CU `usb:0bda:c820`, driver `rtw88_8821cu`, `hostapd v2.10`, 2.4 GHz channel 6, SSID `Vandana_Gaming`). Gates 4–5 (bus cabin RF coverage and 20-smartphone concurrent stress testing) remain **PENDING**.

## Gate 1: Verify AP Mode in Kernel Driver

On the Banana Pi BPI-M4:

```bash
iw dev
iw list | sed -n '/Supported interface modes/,/Band/p'
iw list | sed -n '/valid interface combinations/,/^$/p'
```

**Pass criteria:** `* AP` appears under `Supported interface modes`.

## Gate 2: Check Regulatory Domain & Channels

```bash
iw reg get
iw list | grep -E 'MHz \['
```

Set the regulatory domain to match deployment region (`IN` for India):
- Prefer **2.4 GHz** non-overlapping channels **1, 6, or 11** (`2412`, `2437`, `2462` MHz) for universal Android/iOS compatibility and metal bus-body penetration.
- Only select **5 GHz** if `iw list` confirms non-DFS, non-`no IR` AP-usable channels (e.g., 36/40/44/48) **and** driver stability is verified.
- Do **not** assume simultaneous 2.4 GHz + 5 GHz AP operation unless `valid interface combinations` explicitly permits `#{ AP } >= 2`.

## Gate 3: Verify `hostapd` Compatibility & Driver Flags

1. Confirm `hostapd` is installed and unmasked:
   ```bash
   hostapd -v
   systemctl status hostapd --no-pager || true
   ```
2. Ensure `NetworkManager` / `wpa_supplicant` does **not** manage the AP interface (avoid fighting over `wlan0`).
3. Run `hostapd` in foreground debug mode against the generated config for an initial 2-minute smoke test before enabling as a daemon:
   ```bash
   sudo hostapd -dd /etc/vandana-gaming/hostapd.conf
   ```
4. Check `dmesg | tail -n 50` for firmware crashes, SDIO timeouts, or `nl80211` errors.

## Gate 4: Antenna & Cabin Coverage Check

- Verify whether the onboard Wi-Fi uses a PCB trace antenna or an external U.FL/IPEX pigtail antenna.
- Inside a metal commercial bus body, an enclosed steel dashboard/ceiling mount heavily attenuates RF. Test RSSI from the **front, middle, and rear rows** with actual smartphones before deciding whether an external antenna or dedicated AP is needed.

## Gate 5: 20-Client Stress & Stability Check

- Connect 20 smartphones (mix of Android & iOS) simultaneously to `Vandana_Gaming`.
- Monitor `iw dev <ap_iface> station dump | grep -c '^Station'`.
- Verify zero kernel oops, zero AP beacon stalls, and acceptable latency (< 50 ms LAN ping to `192.168.50.1`).

## Fallback Options (ONLY if Built-in Wi-Fi Fails Gates 1–5)

Do **not** purchase hardware before running Gates 1–5 on the existing board. If the built-in chipset lacks AP mode, drops clients below 20, or crashes under `hostapd`, document the exact `dmesg` / `iw list` failure output and evaluate:
1. Updating to a newer Linux kernel / vendor firmware package supporting `nl80211` AP mode on the installed chipset.
2. Adding an external Linux-mainline AP-capable USB Wi-Fi adapter (e.g., dual-band MediaTek `mt76` or Atheros `ath9k_htc` chipset) with high-gain external antenna.
3. Connecting a ruggedized industrial 12V/24V PoE/Ethernet travel AP to the Banana Pi's LAN interface while keeping the Banana Pi as the local gaming server (zero software redesign needed).
