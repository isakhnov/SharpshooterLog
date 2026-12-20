# SharpshooterLog

One app for rifles, ammunition, dope and shooting results. The phone captures everything at the
range, offline; the server does every calculation once there is signal. Android first, then Mac and
Windows from the same code.

- Plan: [Range Log app plan](https://claude.ai/artifact/BYY6amrgEosttjN6FnZwde)
- Screens: [Range Log screens](https://claude.ai/artifact/L1VqLwM1eZEbE3viGA9ZgK)
- Working prototype: [Shot Analysis](https://claude.ai/artifact/Qbofm1YZkvAFosDbX3eLS1), copied in
  [`prototype/shot-analysis.html`](prototype/shot-analysis.html) as the reference for the analysis

## What is here

| Path | What it is |
| --- | --- |
| `packages/engine` | The analysis engine: Xero CSV parsing, matching screenshots to chrono groups, velocity matched to holes, warm-up and flyer flags, the velocity/vertical split, expected group size by Monte Carlo, the what-if ladder, and elevation dope trued per group. Pure TypeScript, no I/O. |
| `packages/model` | Types for the component library (chassis, action, trigger, barrel, scope, suppressor), rifle bases, zeroed rifles, sessions and loads, with assembly checks. `seed/library.json` holds the two current rifles. |
| `apps/web` | The app: Vite + React, works offline. Sessions, group detail, dope, rifles, parts and loads, sync queue. Uses the engine and model from source. |
| `supabase/migrations` | Postgres schema with an owner on every row and row-level security. |
| `prototype` | The Claude prototype the engine was ported from. |
| `docs/phase-1.md` | What Phase 1 delivers and what is done. |

## Run

```bash
npm install
npm test
npm run typecheck
npm run dev      # the app at http://localhost:5173
npm run build    # static files in apps/web/dist
npm run build:demo -w @sharpshooterlog/web   # try-out: one HTML file in apps/web/dist-demo
```

The try-out build keeps everything in memory (nothing saved; reloading starts over), starts with the
library and the two example sessions, and switches screens inside the page. It runs as a private
artifact: [SharpshooterLog try-out](https://claude.ai/artifact/JFPVK3xSKFVdEgXcyWnoey).

On first run the app seeds the parts library and five factory loads. "Load the two example sessions"
on the Sessions screen adds 2026-12-05 and 2026-12-13, which give the same numbers as the prototype.

The engine's tests check it against numbers dumped from the prototype for the 2026-12-05 and
2026-12-13 sessions (`packages/engine/test/fixtures`).

## Install on Android

Open the [latest release](https://github.com/isakhnov/SharpshooterLog/releases/latest) on the phone and tap the
`sharpshooterlog-X.Y.Z.apk` file. The first time, Android asks to allow installs from the browser. After that, the app's
Settings tab shows "Update available" when a newer release is out: Download, then open the file to install it over
the old one. Your log stays.

Releases: raise `"version"` in `apps/web/package.json` and push to main (or push a tag `vX.Y[.Z]`);
`.github/workflows/android.yml` builds the signed APK, creates the release and attaches it. Every APK is signed with one key, kept only as the `ANDROID_KEYSTORE_BASE64` repository secret
(store and key password `android`, alias `sharpshooterlog`). Keep a copy of the keystore file somewhere safe:
without it, a new key means uninstalling the app (and losing what's on the phone) to install the next one.
