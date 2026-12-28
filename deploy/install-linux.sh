#!/bin/bash
# Installs Closet on Ubuntu, Debian or a Raspberry Pi. Started by ../install.sh.
set -euo pipefail
cd "$(dirname "$0")/.."; HERE=$(pwd -P); UNITS="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"; UNIT="$UNITS/closet.service"
WAS=$(sed -n 's/^Environment=PORT=\([0-9]*\)$/\1/p' "$UNIT" 2>/dev/null || true); PORT=${CLOSET_PORT:-${WAS:-8841}}; URL=http://localhost:$PORT
LAN=${CLOSET_LAN:-$(sed -n 's/^Environment=CLOSET_LAN=\([01]\)$/\1/p' "$UNIT" 2>/dev/null || true)}; [ "$LAN" = 1 ] || LAN=0 # 1 lets other devices on the network open it by IP
[ "$(id -u)" != 0 ] || { echo "Run this as your normal user, without sudo."; exit 1; }
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
systemctl --user show-environment >/dev/null 2>&1 || { echo "Closet starts through systemd, which is not running for this user. Log in directly or over SSH, not with su or sudo, then run this again."; exit 1; }
if [ "${1:-}" = "--remove" ]; then
  [ -f "$UNIT" ] || { echo "Closet is not installed for this user."; exit 1; }
  systemctl --user disable --now closet.service; rm -f "$UNIT"; systemctl --user daemon-reload; echo "Closet is stopped. Your data is still in $HERE/data."; exit
fi
NODE=$(command -v node || true); [ -n "$NODE" ] || { echo "Install Node.js 24 or newer first. The README shows how. Then run this again."; exit 1; }
[ "$("$NODE" -p 'process.versions.node.split(".")[0]')" -ge 24 ] || { echo "Closet needs Node.js 24 or newer. You have $("$NODE" -v). The README shows how to update it."; exit 1; }
case "$("$NODE" -p process.arch)" in x64|arm64) ;; *) echo "Closet needs a 64-bit system. On a Raspberry Pi, use Raspberry Pi OS (64-bit)."; exit 1;; esac
command -v curl >/dev/null || { echo "curl is needed. Run: sudo apt install -y curl   then run this again."; exit 1; }
if ! systemctl --user is-active -q closet.service && curl -s -m 3 -o /dev/null "$URL"; then echo "Something is already using port $PORT. Choose another, for example: CLOSET_PORT=8850 ./install.sh"; exit 1; fi

echo "Getting the parts Closet needs…"; npm ci --omit=dev --no-audit --no-fund --loglevel=error
echo "Getting the photo tools. This can take a few minutes on a Raspberry Pi…"; (cd portable && ONNXRUNTIME_NODE_INSTALL_CUDA=skip npm ci --omit=dev --no-audit --no-fund --loglevel=error); "$NODE" deploy/get-model.js
mkdir -p data "$UNITS"; chmod 700 data
esc() { printf '%s' "$1" | sed 's/%/%%/g'; }
cat > "$UNIT" <<UNIT
[Unit]
Description=Closet, a personal dresser

[Service]
ExecStart="$(esc "$NODE")" "$(esc "$HERE")/src/server.js"
WorkingDirectory=$(esc "$HERE")
Environment=PORT=$PORT
Environment=CLOSET_LAN=$LAN
Environment="PATH=$(esc "$(dirname "$NODE")"):/usr/local/bin:/usr/bin:/bin"
StandardOutput=append:$(esc "$HERE")/data/closet.log
StandardError=append:$(esc "$HERE")/data/closet.log
UMask=0077
Restart=always
RestartSec=15

[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload; systemctl --user enable -q closet.service; systemctl --user restart closet.service
# Without this it would start only when you log in, not when the computer is switched on.
[ "$(loginctl show-user "$(id -un)" -p Linger --value 2>/dev/null)" = yes ] || loginctl enable-linger 2>/dev/null || echo "To start Closet when the computer is switched on, also run: sudo loginctl enable-linger $(id -un)"
for n in $(seq 40); do curl -s -m 2 "$URL/api/ping" | grep -q '"ok":true' && { echo "Closet is ready: $URL"; [ "$LAN" != 1 ] || echo "On your network: http://$(hostname -I | cut -d" " -f1):$PORT   Anyone on this network can open every profile."; [ -n "${CLOSET_QUIET:-}" ] || [ -z "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ] || xdg-open "$URL" >/dev/null 2>&1 || true; exit 0; }; sleep 1; done
echo "Closet did not start. The reason should be at the end of $HERE/data/closet.log"; exit 1
