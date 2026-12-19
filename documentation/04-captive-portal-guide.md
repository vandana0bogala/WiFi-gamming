# 04 – Captive Portal Guide & Mobile Browser Limitations

## 1. What Is Implemented Locally

1. **Local DNS resolution (`dnsmasq`)**:
   - `play.vandana.local` → `192.168.50.1`
   - `vandana.local` → `192.168.50.1`
2. **OS captive-portal probe redirects (`backend/api/routes.js`)**:
   - Android: `/generate_24`, `/gen_204` → `302` redirect to `http://192.168.50.1`
   - Apple iOS / macOS: `/hotspot-detect.html`, `/library/test/success.html` → `302` redirect
   - Windows: `/connecttest.txt`, `/ncsi.txt` → `302` redirect
3. **Browser fallback route**: Unknown GET paths (outside `/api/*`) serve the portal `index.html`.
4. **Offline SVG QR Code**: Generated locally by `frontend/js/qrcode.js` (zero external libraries or APIs) on both the Welcome and Lobby screens.

## 2. Real-World Android & iOS Limitations

| Behavior | Android | iOS (iPhone / iPad) |
|---|---|---|
| Captive Network Assistant (CNA) pop-up | Triggers when OS probe does not return HTTP 204 **and** device detects no internet | Triggers when `captive.apple.com/hotspot-detect.html` does not return `Success` |
| WebSocket & `localStorage` inside mini-browser | Some OEM CNA views restrict `localStorage`, audio, or long-lived WebSockets | Safari CNA sheet has reduced viewport and discards session state on dismissal |
| Auto-disconnect when "No Internet" | Android may drop Wi-Fi or keep mobile data active for HTTP requests | iOS Wi-Fi Assist may route traffic over cellular instead of `192.168.50.1` |
| HTTPS-first / HSTS warnings | Modern browsers may attempt `https://` for remembered domains | Never use `.dev`/`.app` HSTS domains; stick to plain `http://192.168.50.1` or `http://play.vandana.local` |

## 3. Recommended Commercial Bus Onboarding

Place a printed **Vandana Gaming Hub seatback/window sticker** with:
1. Wi-Fi name: **`Vandana_Gaming`**
2. Scannable **QR code** encoding `http://192.168.50.1` (printed high-contrast)
3. Manual URL fallback: **`http://192.168.50.1`** or **`http://play.vandana.local`**
4. Short note: *"If games don't load, turn off Mobile Data briefly or open Chrome/Safari."*

> Note: When `ENABLE_WAN_NAT=1` and the bus has working internet, DNS hijacking for external OS probe domains should remain **off** so passengers with internet keep normal connectivity and use the QR code / URL directly.
