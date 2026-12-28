#!/bin/bash
# Installs Closet on this Mac, Ubuntu computer or Raspberry Pi, and starts it by itself. On Windows, run it inside WSL.
#   ./install.sh            install or update
#   ./install.sh --remove   stop it and remove the login item (your clothes and photos stay in data/)
set -euo pipefail
cd "$(dirname "$0")"; [ "$(uname)" != Linux ] || exec bash deploy/install-linux.sh "$@"
HERE=$(pwd -P); OLD=$(grep -lF "<string>$HERE/src/server.js</string>" "$HOME/Library/LaunchAgents/"*.plist 2>/dev/null | head -1 || true) # already installed from this folder
LABEL=${CLOSET_LABEL:-$([ -n "$OLD" ] && basename "$OLD" .plist || echo app.closet)}; PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"; WAS=$([ -n "$OLD" ] && plutil -extract EnvironmentVariables.PORT raw -o - "$OLD" 2>/dev/null | grep -E '^[0-9]+$' || true); PORT=${CLOSET_PORT:-${WAS:-8841}}; URL=http://localhost:$PORT
stop() { launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true; }
if [ "${1:-}" = "--remove" ]; then
  [ -f "$PLIST" ] || { echo "Closet is not installed from this folder."; exit 1; }
  stop; rm -f "$PLIST"; echo "Closet is stopped. Your data is still in $HERE/data."; exit
fi

[ "$(uname)" = Darwin ] || { echo "Closet needs a Mac or Linux. On Windows, run this inside WSL."; exit 1; }
[ "$(sw_vers -productVersion | cut -d. -f1)" -ge 14 ] || { echo "Closet needs macOS 14 or newer, for removing photo backgrounds."; exit 1; }
NODE=$(command -v node || true); [ -n "$NODE" ] || { echo "Install Node.js 24 or newer from https://nodejs.org, then run this again."; exit 1; }
[ "$("$NODE" -p 'process.versions.node.split(".")[0]')" -ge 24 ] || { echo "Closet needs Node.js 24 or newer. You have $("$NODE" -v). Update it from https://nodejs.org, then run this again."; exit 1; }
xcrun --find swiftc >/dev/null 2>&1 || { echo "Apple's command line tools are needed. Run: xcode-select --install   then run this again."; exit 1; }
case "$HERE/" in "$HOME/Desktop/"*|"$HOME/Documents/"*|"$HOME/Downloads/"*) echo "macOS blocks background apps in Desktop, Documents and Downloads. Move this folder to $HOME/closet, then run this again."; exit 1;; esac
if ! launchctl print "gui/$(id -u)/$LABEL" >/dev/null 2>&1 && curl -s -m 3 -o /dev/null "$URL"; then echo "Something is already using port $PORT. Choose another, for example: CLOSET_PORT=8850 ./install.sh"; exit 1; fi

echo "Getting the parts Closet needs…"; npm ci --omit=dev --no-audit --no-fund --loglevel=error
echo "Building the background remover…"; mkdir -p bin data "$HOME/Library/LaunchAgents"; chmod 700 data; xcrun swiftc -O tools/cutout.swift -o bin/cutout
stop
CLOSET_PORT="$PORT" CLOSET_NODE="$NODE" CLOSET_HERE="$HERE" CLOSET_NAME="$LABEL" "$NODE" -e '
const { CLOSET_NODE: n, CLOSET_HERE: h, CLOSET_NAME: l, CLOSET_PORT: port } = process.env, x = s => "<string>" + s.replace(/&/g, "&amp;").replace(/</g, "&lt;") + "</string>", log = x(h + "/data/closet.log")
console.log(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key>${x(l)}
<key>ProgramArguments</key><array>${x(n)}${x(h + "/src/server.js")}</array>
<key>WorkingDirectory</key>${x(h)}
<key>EnvironmentVariables</key><dict><key>PATH</key>${x(require("path").dirname(n) + ":/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin")}<key>PORT</key>${x(port)}</dict>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/><key>ThrottleInterval</key><integer>15</integer>
<key>StandardOutPath</key>${log}<key>StandardErrorPath</key>${log}
</dict></plist>`)' > "$PLIST"
plutil -lint -s "$PLIST"
for n in 1 2 3 4 5; do launchctl bootstrap "gui/$(id -u)" "$PLIST" 2>/dev/null && break; sleep 1; done
for n in $(seq 20); do curl -s -m 2 "$URL/api/ping" | grep -q '"ok":true' && { echo "Closet is ready: $URL"; [ -n "${CLOSET_QUIET:-}" ] || open "$URL"; exit; }; sleep 1; done
echo "Closet did not start. The reason should be at the end of $HERE/data/closet.log"; exit 1
