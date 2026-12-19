#!/usr/bin/env bash
# Vandana Wi-Fi Gaming Hub – Machine-friendly Health Check
# Exits 0 when healthy, non-zero otherwise.

set -euo pipefail

URL="${VANDANA_HEALTH_URL:-http://127.0.0.1:3000/api/health}"

if command -v curl >/dev/null 2>&1; then
    BODY="$(curl -sf --max-time 3 "$URL")"
else
    BODY="$(node -e "fetch('${URL}').then(r=>{if(!r.ok)process.exit(1);return r.text()}).then(t=>console.log(t)).catch(()=>process.exit(1))")"
fi

if ! echo "$BODY" | grep -q '"status":"ok"'; then
    echo "UNHEALTHY: unexpected response: $BODY" >&2
    exit 1
fi

echo "HEALTHY: $BODY"
exit 0
