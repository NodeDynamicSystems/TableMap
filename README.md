# Table Map

A D&D battle map run by a real dungeon master. It works on a laptop with a TV laid flat on the table, on an iPad or iPhone, and for players joining from their own phones.

- **Host a game** and you're the DM. You get a 6-character **invite code**.
- Everyone else opens the app, taps **Join as a player**, types the code and picks their hero.
- A shared iPad or TV on the table can **Join as the table screen**, where anyone can move any hero.
- **Play on this device only** needs no code and no internet.

## What's in here

| Path | What it is |
|---|---|
| `src/app.html` | The whole game (map, monsters, rules, effects, scenes). |
| `src/net.js` | Invite codes, the lobby, and online play through Firebase. |
| `src/config.js` | Your Firebase web settings (leave `null` to play on one device). |
| `src/data/` | Monsters, spells and rules from the SRD 5.1 (CC BY 4.0). |
| `scripts/build.mjs` | Builds everything into `www/`. |
| `ios/` | The iOS app (Capacitor). |
| `firebase/` | Security rules for the online games. |
| `.github/workflows/testflight.yml` | Builds the iOS app and uploads it to TestFlight. |

## Build and try it

```
npm install
npm run build        # makes www/
npm run serve        # open http://localhost:8000
```

On a Mac with Xcode: `npm run ios` then `npm run open`, and press Run.

## TestFlight from GitHub

Every push to `main`, the 1st of every month, or **Actions > TestFlight > Run workflow** builds the app on one of GitHub's Intel Macs and uploads it to TestFlight. Apple signs it during the upload, the same way as DAXMobile.

It needs the same three App Store Connect secrets DAXMobile uses, added to this repo under **Settings > Secrets and variables > Actions**: `ASC_KEY_ID`, `ASC_ISSUER_ID` and `ASC_KEY_P8`. The Team ID (G6XHF7J23T) is already in the workflow. Optional: `FIREBASE_CONFIG` holds the Firebase web config as JSON, for invite codes.

The bundle ID is `com.nodedynamicsystems.tablemap`. The app record has to exist in App Store Connect before the first upload. Each run uses the GitHub run number as the build number.

## Online games (invite codes)

1. console.firebase.google.com > create a project.
2. Project settings > Your apps > add a **Web** app. Copy its `firebaseConfig`.
3. Authentication > Get started > turn on **Anonymous**.
4. Firestore Database > Create database > Rules: paste `firebase/firestore.rules` and Publish.
5. Optional, for uploaded map pictures: Storage > Get started > Rules: paste `firebase/storage.rules`.
6. Put the config in `src/config.js` (or the `FIREBASE_CONFIG` secret) and rebuild.

The device that hosts a game is its DM. If the DM deletes the app, they lose DM rights to that code and simply host a new game; their maps live on their device.
