# Closet

A personal dresser that runs on your own Mac. Photograph your clothes, and it picks an outfit each day from your calendar, the weather and what you wore recently. You can talk to the stylist, see an outfit on your own photo, and use it from your phone.

Each person gets their own profile, with their own clothes, photos, sizes, calendar and AI.

Free to use. No API keys come with it: you connect your own AI account, or use it without one.

**[Step-by-step guide in English and Tamil](https://jarviszomine.github.io/closet/)** ([PDF](docs/Closet_App_Guide_English_Tamil.pdf))

## Install

You need a Mac with macOS 14 or newer, [Node.js](https://nodejs.org) 24 or newer, and Apple's command line tools (`xcode-select --install`).

```bash
git clone https://github.com/jarviszomine/closet.git ~/closet
cd ~/closet
./install.sh
```

It opens http://localhost:8841 when it is ready, and starts by itself whenever you log in. Keep the folder out of Desktop, Documents and Downloads, because macOS blocks background apps there.

To update later:

```bash
cd ~/closet && git pull && ./install.sh
```

There is no Windows version.

## Connect your AI

The app asks during setup. You can change it later in **You**. Each profile uses only its own connection. The accounts already signed in on the Mac can be chosen only at the Mac itself.

| | What you need | Styles you | Try-on pictures |
|---|---|---|---|
| ChatGPT | Your ChatGPT account. You sign in on OpenAI's page with a one-time code | Yes | Yes, within your plan's limits |
| Gemini | A Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey) | Yes | Yes, with billing turned on |
| OpenRouter | A key from [OpenRouter](https://openrouter.ai/settings/keys) with some credit | Yes | Yes |
| Claude | Claude Code, signed in on this Mac | Yes | No |

- **A Google AI Pro or Ultra plan does not work here.** Google does not open those plans to other apps, so Gemini needs an API key.
- **In the UK, EEA and Switzerland, Google's terms ask for a paid Gemini key.** With a free key, Google may also use what you send to improve its products.
- **ChatGPT sign-in uses OpenAI's own Codex program.** You may need to turn on device code sign-in in ChatGPT, under Settings, Security. It is for your personal use of your own plan. OpenAI recommends API keys for automated work.
- **Without an AI**, you still get a daily outfit from the built-in rules.

## Use it on your phone

Install [Tailscale](https://tailscale.com) on the Mac and the phone, signed in to the same account. Then on the Mac:

```bash
./deploy/serve.sh
```

Open the address it prints on your phone, then Share, **Add to Home Screen**. The camera and alerts need this address.

Anyone on your Tailscale network can open every profile. There are no passwords.

## Where your things are kept

- **Clothes, photos and chat** stay in `data/` on your Mac. A copy is made each night in `backups/`, for seven days.
- **Keys** are kept in the Mac's Keychain. ChatGPT sign-ins are kept in that profile's folder. Neither is backed up or shown again.
- **Sent to the AI you connect:** clothes photos and details, your messages, what you told it to remember, and the weather. For a try-on picture, also your photo.
- **Never sent to an AI:** your name, calendar link or event names. Only a general label is sent, such as "work around 9:00".
- **Never share your own `data/`, `backups/` or `private/` folders.** Git already ignores them.

To keep a second copy on another drive, put the drive's path in `deploy/backup-copy.txt`, for example `/Volumes/Backup`.

## Delete a profile

In **You**, at the bottom. It removes that person's clothes, photos, chat and AI connections, from the backups too. If a second backup drive is not connected, its copy goes at the next nightly backup made with it plugged in.

## Remove the app

```bash
./install.sh --remove
```

Your data stays in the folder until you delete it. To take AI keys and calendar links out of the Keychain, delete each profile in the app first. One key for sending alerts, named `closet-push`, stays there until you remove it in Keychain Access.

## For developers

`npm test` runs the tests. `CLOSET_DATA=/some/folder PORT=8842 CLOSET_NO_JOBS=1 npm start` runs a second copy with its own data.

## Licence

[MIT](LICENSE), free to use, change and share. The cartoon characters (`web/pal-*.webp`) are the exception: one is drawn from a real person, so use them only as part of this app.
