# Backend design: your Google Drive as the store

Status: sync built 2026-12-20 (`apps/web/src/sync/`); waiting on the Google Cloud setup in `drive-setup.md`.
Snapshots and the screenshot reader are not built yet.

## What the backend has to do

The app already works on its own: every input is kept on the phone (IndexedDB), the engine runs on the
phone, and every change waits in the outbox. The backend has to add only three things:

1. **Keep a copy off the phone**, so a lost or wiped phone loses nothing.
2. **Share the log between devices**: the phone at the range, a Mac or Windows browser at home.
3. **Read screenshots with Claude.** This needs the Claude API key, which must never be on the phone.

Everything else (results, dope, statistics) is rebuilt from the raw inputs by the engine on each device,
so it never needs to be stored or synced (rule 2 in CLAUDE.md).

## Recommendation

- **Storage and sync: a folder in your own Google Drive.** No database, no server that holds data, nothing to pay for.
- **Screenshot reading: one small stateless function** that holds the Claude key. It forwards a screenshot to Claude and returns the values. It stores nothing.
- **Postgres stays the way out.** The schema in `supabase/migrations` is kept, and moving later means replaying the Drive log into it (below).

## Option comparison

| | Google Drive folder | Postgres (Supabase, or any host) | Rayfin (Microsoft Fabric) |
|---|---|---|---|
| What you run | Nothing; a Google Cloud project for the sign-in client only | A database project, sign-in, storage bucket, RLS | A Fabric workspace and capacity |
| Cost | Free within your Drive's space | Free tier, then about $25/month | Fabric capacity pricing |
| Data lives | In your Drive, visible as files | In the provider's database | In a Fabric tenant |
| Offline | Same as now: phone first, sync on signal | Same | Same |
| Queries across sessions | On the device (enough for one shooter's log) | SQL | SQL / data API |
| Several users | Each user's own Drive; share a folder read-only with a coach | Built in (RLS already written) | Built in |
| Maturity | Drive API is long-standing | Mature | Public preview since Build 2026 |
| Fit now | **Best**: matches "no explicit storage" | Good, and ready when needed | Poor: enterprise platform, preview, lock-in |

Rayfin is Microsoft's managed backend (database, sign-in, data APIs, storage, hosting) inside Microsoft
Fabric. It suits a team already on Fabric. For one shooter it adds a tenant and capacity to run, and it is
still in preview, so I would not start there.

## Drive design

### Access

- Sign in with Google, asking only for the **`drive.file`** scope: the app can see only the files it made.
  It is a non-sensitive scope, so it needs only Google's basic app check, not a security review.
- The folder is **visible in My Drive** (`SharpshooterLog/`). You can browse your screenshots and CSVs
  there, and it survives uninstalling the app. (The hidden app-data folder is deleted when the app is
  removed, which is the opposite of what a log needs.)
- Android: Google sign-in through a Capacitor plugin. Mac and Windows: the same web app in a browser, with
  Google's web sign-in. Both use one OAuth client set in a Google Cloud project you own (a one-time setup).

### Folder layout

```
SharpshooterLog/
  README.txt                        what this folder is; do not edit the files by hand
  raw/<sha256>.png|.jpg|.csv        screenshots and Xero exports, exactly as captured, never changed
  log/<time>__<device>__<n>.jsonl   changes, append-only: one file per sync, never edited
  snapshot/<device>-<time>.json.gz  every record at a point in time, to start a new device quickly
```

- **Raw files** are named by their SHA-256 hash, which the app already computes. The same screenshot added
  twice is one file, and an upload is skipped if the name is already there.
- **Change log:** each line is one record as it stands:
  `{"op":"put","store":"sessions","id":"…","at":"2026-12-20T14:30:22Z","device":"pixel-8","record":{…}}`
  (or `"op":"del"`). These are the outbox items, sent with the record's current value.
- **Each device writes only its own files** and never edits a file once written. Two devices can never write
  over each other's files.

### Sync

1. **Send:** when online, write the outbox as one new log file, upload any raw files Drive doesn't have,
   then clear those outbox items. Because items are keyed by record, sending twice is harmless.
2. **Receive:** ask Drive for log files added since the last check (the Drive changes feed), read them, and
   apply each record. Raw files download only when a screen needs them (thumbnails first).
3. **Conflicts:** per record, the later `at` wins, with the device name breaking a tie. For one person this
   is rare (editing the same session on two devices while both are offline). If it becomes a nuisance,
   groups can merge field by field, since overrides already sit beside the read values.
4. **New device:** load the latest snapshot, then the log files after it. Snapshots are written now and then,
   and old log files are kept, so the full history is always there.
5. After applying, the engine rebuilds results on the device, as it does now.

### Screenshot reader

- **What it is:** one function, about 50 lines, run on a serverless host: Cloudflare Workers, Google Cloud
  Run, or similar.
- **What it does:** it receives a screenshot and the caller's Google ID token. It checks the token belongs to
  an allowed Google account, sends the image to Claude, and returns the values ShotMarker printed on it.
- **What it keeps:** nothing. The key lives in the host's secret settings.
- **Its result is an input:** the app saves the read in the session (`readBy: 'claude'`) and syncs it like
  anything else. A screenshot is read once.
- **First, no server at all:** known formats are read deterministically on the phone. The Xero CSV already is.
  ShotMarker prints its table on the image in a fixed layout, so text recognition at known places plus dot
  finding for the holes reads it, the same way every time, offline. The reader function is needed only for
  screenshots that code flags as not fitting the layout. See the task in `phase-1.md`.

### Keeping the door open

- **The data model doesn't change.** Records keep their owner id, ids and `updatedAt`. The app's store already
  sits behind one `Backend` interface, and the outbox doesn't care where it sends.
- **Moving to Postgres:** replay the snapshot and log into the tables in `supabase/migrations`. That's a
  script, not a rewrite. Raw files copy across by hash.
- **More shooters:** each person uses their own Drive, so nothing changes. To show a log to someone, share
  the folder read-only. Shared editing is the point where Postgres would be needed.

## What you would set up

1. **A Google Cloud project with an OAuth client** (Android plus web) and the Drive API turned on. I can write
   the exact steps. Keep the consent screen in "testing" with yourself as the only user until it works.
2. **A host for the reader function and a Claude API key.** I'd suggest Cloudflare Workers or Cloud Run;
   both have free tiers well above one shooter's use.

## Build order

1. Sign-in on Android and the web, and create the Drive folder.
2. Send: outbox → log file, plus raw files.
3. Receive, conflict rule, snapshot, and new-device start.
4. Reader function, and "Read" on waiting groups.
5. Sync screen: last synced, waiting, errors, and "Open the folder in Drive".
