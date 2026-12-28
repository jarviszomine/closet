# Changes

## 28 December 2026: Linux, Raspberry Pi and Windows (WSL)

Closet used to run only on a Mac. It now also installs on Ubuntu, Raspberry Pi and Windows 11 through WSL.

### New

- **One installer for Mac and Linux.** `bash install.sh` sees which system it is on. On Linux it sets up a background service that starts when the computer is switched on and restarts after a crash.
- **Open it by IP address.** `CLOSET_LAN=1 bash install.sh` lets other devices on the network open `http://COMPUTER-IP:8841`. It is off unless turned on, later updates remember it, and `CLOSET_LAN=0` turns it off.
- **Photo tools for Linux.** They open photos, including iPhone HEIC, turn them upright and remove the background, all on the computer itself. A Raspberry Pi 4 takes about 7 seconds for one photo.
- **Phone access from WSL.** `deploy/serve.sh` uses the Tailscale installed on Windows when there is none inside Ubuntu.

### Changed

- **Keys on Linux** are kept in `data/secrets/`. Only your user can read them, but they are not encrypted. A Mac still uses its Keychain.
- **If the background remover fails,** the photo is kept with its background instead of being refused.
- **Messages in the app** say "computer" instead of "Mac".
- **README** has steps for Ubuntu, Raspberry Pi, WSL and opening by IP.

### Security

- Closet accepts only `localhost`, the Tailscale address and, when network access is on, the computer's own addresses. Any other address gets "This address is not allowed."
- The AI accounts signed in on the computer can be chosen only from that computer. This now checks where the connection comes from, not only the address typed.
- There are still no passwords. With network access on, anyone on the network can open every profile, and the connection is not encrypted.

### Files

| File | Change |
|---|---|
| `install.sh` | Hands over to the Linux installer on Linux |
| `deploy/install-linux.sh` | New: Linux installer and service |
| `deploy/get-model.js` | New: downloads and checks the background remover |
| `deploy/serve.sh` | Works inside WSL |
| `portable/` | New: Linux photo tools and their packages |
| `src/server.js` | Network access setting, allowed addresses, safer "at this computer" check |
| `src/images.js`, `src/tryon.js`, `src/providers.js` | Use the Mac or Linux photo tools as needed |
| `src/keychain.js` | Key storage on Linux |
| `src/connect.js`, `web/*.js` | Wording; `web/sw.js` also refreshes the copy saved on phones |
| `test/images.test.js`, `test/server.test.js` | New tests for photos, key storage and access by IP |
| `README.md`, `package.json`, `.gitignore`, `.gitattributes` | Instructions, description, ignored files, Linux line endings |

### Tested

- **Ubuntu 24.04:** install, update, remove, restart after a crash, photo upload and opening by IP from another machine. 84 tests pass; one is skipped because it runs only on a Mac.
- **Raspberry Pi 4 (2 GB, Debian 13):** install, photo background removal, and opening by IP from another computer.
- **Not tested yet:** WSL, Tailscale on Linux or WSL, and the Mac version after these changes.

### Known limits

- Opened by IP, browsers block the in-app camera, alerts and offline use. Choosing photos works. Use Tailscale for the rest.
- WSL stops soon after its last window closes, and Closet stops with it.
- The PDF and web guide in `docs/` still describe only the Mac.
