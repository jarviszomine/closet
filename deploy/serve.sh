#!/bin/bash
# Lets your own Tailscale devices, such as your phone, open Closet. Never public. Stops if the port is public or taken.
set -euo pipefail
command -v tailscale >/dev/null || ! command -v tailscale.exe >/dev/null || tailscale() { tailscale.exe "$@"; } # inside WSL, the one installed on Windows
cd "$(dirname "$0")"; PORT=8445; TARGET=http://127.0.0.1:${CLOSET_PORT:-8841}
HOST=$(tailscale status --json | python3 -c 'import json,sys;print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))')
check() { tailscale serve status --json | python3 -c '
import json,sys
port,host,target=sys.argv[1:]; d=json.load(sys.stdin); k=f"{host}:{port}"
if any(a.endswith(":"+port) and v for a,v in (d.get("AllowFunnel") or {}).items()): sys.exit("Port "+port+" is public. Stopped.")
h=((d.get("Web") or {}).get(k) or {}).get("Handlers")
if h and h != {"/":{"Proxy":target}}: sys.exit("Port "+port+" is used by something else. Stopped.")' "$PORT" "$HOST" "$TARGET"; }
check
tailscale serve --bg --https="$PORT" "$TARGET" >/dev/null
check
echo "$HOST:$PORT" > host.txt
echo "https://$HOST:$PORT"
