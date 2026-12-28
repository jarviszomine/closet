# Closet

A personal dresser that runs on your own computer: a Mac, Ubuntu, a Raspberry Pi, or Windows 11 through WSL. Photograph your clothes, and it picks an outfit each day from your calendar, the weather and what you wore recently. You can talk to the stylist, see an outfit on your own photo, and use it from your phone.

Each person gets their own profile, with their own clothes, photos, sizes, calendar and AI.

Free to use. No API keys come with it: you connect your own AI account, or use it without one.

**[Step-by-step guide in English and Tamil](https://jarviszomine.github.io/closet/)** ([PDF](docs/Closet_App_Guide_English_Tamil.pdf))

## Install

- [Ubuntu or Raspberry Pi](#ubuntu-or-raspberry-pi)
- [Windows 11, with WSL](#windows-11-with-wsl)
- [Mac](#mac)

It opens at http://localhost:8841 on the computer it runs on.

### Ubuntu or Raspberry Pi

You need a 64-bit system: Ubuntu 22.04 or newer, or Raspberry Pi OS (64-bit) Bookworm or newer. Allow about 1 GB of free space.

**1. Install Node.js 24, git and curl**

```bash
sudo apt update && sudo apt install -y curl git
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
```

**2. Install Closet**, as your normal user, without `sudo`

```bash
git clone https://github.com/jarviszomine/closet.git ~/closet
cd ~/closet
bash install.sh
```

It starts by itself when the computer is switched on. If the installer prints a `sudo loginctl enable-linger` command, run that too.

**3. Open it.** With a screen, open http://localhost:8841 on the Pi. Without one, run this on your other computer, keep it open, and open http://localhost:8841 there:

```bash
ssh -L 8841:localhost:8841 YOUR-USER@YOUR-PI-ADDRESS
```

**To open it by IP address** from any device on your home network, turn that on once. Later updates remember it:

```bash
cd ~/closet && CLOSET_LAN=1 bash install.sh
```

Then open `http://YOUR-PI-ADDRESS:8841`. There are no passwords, so anyone on your network can open every profile, and the connection is not encrypted. Do this only on a network you trust, and never forward the port on your router. Browsers do not allow the in-app camera, alerts or offline use at this kind of address. To turn it off, run the same command with `CLOSET_LAN=0`.

For everyday use from a phone or another computer, with the camera and alerts, set up [Tailscale](#use-it-on-your-phone).

Useful commands:

```bash
systemctl --user status closet     # is it running?
systemctl --user restart closet    # restart it
tail ~/closet/data/closet.log      # what went wrong?
```

### Windows 11, with WSL

WSL runs Ubuntu inside Windows, so the steps are the same as above.

**1.** Open PowerShell as administrator, run this, and restart Windows if it asks:

```powershell
wsl --install -d Ubuntu
```

**2.** Open **Ubuntu** from the Start menu, choose a username and password, then follow steps 1 and 2 of [Ubuntu or Raspberry Pi](#ubuntu-or-raspberry-pi) in that window. Keep the folder in your Ubuntu home (`~/closet`), not under `/mnt/c` or `/mnt/d`.

**3.** Open http://localhost:8841 in your normal Windows browser.

Keep the Ubuntu window open while you use Closet. Windows shuts WSL down soon after the last window closes, and Closet stops with it. Open Ubuntu again to start it. For morning alerts every day, a Raspberry Pi is the better choice, because it stays on.

If the installer says systemd is not running, put these two lines in `/etc/wsl.conf` inside Ubuntu, run `wsl --shutdown` in PowerShell, then open Ubuntu again:

```ini
[boot]
systemd=true
```

### Mac

You need a Mac with macOS 14 or newer, [Node.js](https://nodejs.org) 24 or newer, and Apple's command line tools (`xcode-select --install`).

```bash
git clone https://github.com/jarviszomine/closet.git ~/closet
cd ~/closet
./install.sh
```

It opens http://localhost:8841 when it is ready, and starts by itself whenever you log in. Keep the folder out of Desktop, Documents and Downloads, because macOS blocks background apps there.

### Update

```bash
cd ~/closet && git pull && bash install.sh
```

## Connect your AI

The app asks during setup. You can change it later in **You**. Each profile uses only its own connection. The accounts already signed in on the computer can be chosen only at that computer, or through the `ssh -L` command above.

| | What you need | Styles you | Try-on pictures |
|---|---|---|---|
| ChatGPT | Your ChatGPT account. You sign in on OpenAI's page with a one-time code | Yes | Yes, within your plan's limits |
| Gemini | A Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey) | Yes | Yes, with billing turned on |
| OpenRouter | A key from [OpenRouter](https://openrouter.ai/settings/keys) with some credit | Yes | Yes |
| Claude | Claude Code, installed and signed in on the same computer (inside Ubuntu, for WSL) | Yes | No |

- **A Google AI Pro or Ultra plan does not work here.** Google does not open those plans to other apps, so Gemini needs an API key.
- **In the UK, EEA and Switzerland, Google's terms ask for a paid Gemini key.** With a free key, Google may also use what you send to improve its products.
- **ChatGPT sign-in uses OpenAI's own Codex program.** You may need to turn on device code sign-in in ChatGPT, under Settings, Security. It is for your personal use of your own plan. OpenAI recommends API keys for automated work.
- **Without an AI**, you still get a daily outfit from the built-in rules.

## Use it on your phone

Install [Tailscale](https://tailscale.com) on the computer and the phone, signed in to the same account. On Linux, also run `sudo tailscale set --operator=$USER` once. On Windows, install Tailscale in Windows, not inside Ubuntu. Then on the computer that runs Closet (in the Ubuntu window, for WSL):

```bash
bash deploy/serve.sh
```

Open the address it prints on your phone, then Share, **Add to Home Screen**. The camera and alerts need this address.

Anyone on your Tailscale network can open every profile. There are no passwords.

## Where your things are kept

- **Clothes, photos and chat** stay in `data/` on your computer. A copy is made each night in `backups/`, for seven days.
- **Keys** are kept in the Keychain on a Mac. On Linux they are in `data/secrets/`, which only your user can read but which is not encrypted, so anyone with the memory card or disk could read them. ChatGPT sign-ins are kept in that profile's folder. Neither is backed up or shown again.
- **Sent to the AI you connect:** clothes photos and details, your messages, what you told it to remember, and the weather. For a try-on picture, also your photo.
- **Never sent to an AI:** your name, calendar link or event names. Only a general label is sent, such as "work around 9:00".
- **Never share your own `data/`, `backups/` or `private/` folders.** Git already ignores them.

To keep a second copy on another drive, put the drive's path in `deploy/backup-copy.txt`, for example `/Volumes/Backup` on a Mac or `/media/pi/Backup` on a Raspberry Pi.

## Delete a profile

In **You**, at the bottom. It removes that person's clothes, photos, chat and AI connections, from the backups too. If a second backup drive is not connected, its copy goes at the next nightly backup made with it plugged in.

## Remove the app

```bash
bash install.sh --remove
```

Your data stays in the folder until you delete it. On a Mac, to take AI keys and calendar links out of the Keychain, delete each profile in the app first. One key for sending alerts, named `closet-push`, stays there until you remove it in Keychain Access.

## For developers

`npm test` runs the tests. `CLOSET_DATA=/some/folder PORT=8842 CLOSET_NO_JOBS=1 npm start` runs a second copy with its own data. On Windows, run both inside WSL.

On Linux, photo backgrounds are removed by [silueta](https://github.com/danielgatis/rembg), a small U-2-Net model that the installer downloads. Photos are processed on your computer.

## Licence

[MIT](LICENSE), free to use, change and share. The cartoon characters (`web/pal-*.webp`) are the exception: one is drawn from a real person, so use them only as part of this app.
