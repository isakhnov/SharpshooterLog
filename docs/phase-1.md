# Phase 1: the prototype on the phone

**Done when** a real range session (screenshots, the Xero CSV, elevation dials, holds and labels) is
captured offline on the phone, on a rifle assembled from the library, and gives the same analysis and
trued dope as the prototype once synced.

## Steps

- [x] Analysis engine ported from the prototype, pinned to its numbers for 2026-12-05 and 2026-12-13
- [x] Elevation-only dope trued per group, with ± and wind holds kept apart
- [x] Component library types, rifle assembly checks, seed library of the two current rifles
- [x] Database schema with owner rules (checked in an in-memory Postgres)
- [x] Sync through your Google Drive: sign-in (Android and web), change log, raw files, later-change-wins (see `backend.md`)
- [ ] Google Cloud project and OAuth clients (`drive-setup.md`), then the client id into `src/config.ts`
- [ ] Web version on GitHub Pages for Mac and Windows (workflow ready; Pages to be switched on)
- [ ] Snapshots, so a new device doesn't replay every change file
- [x] **Deterministic reading of known formats, no AI needed.** Formats we know are read by code, the same input
      giving the same result every time:
      - Xero CSV: `parseXero`, columns found by header name.
      - ShotMarker screenshot: `packages/reader`, on the phone, offline. The panel, title, time and score row
        are read with Tesseract (shipped with the app); the holes are found as discs, each numbered by the
        label ShotMarker draws 1.8 radii above it (the latest shot's sits on its yellow disc).
      - Checks, any of which turns the read into a draft to check: values read at three sizes must agree; the
        panel against itself (size vs width and height, Rsd from Xsd and Ysd, es ≥ sd); hours 1 to 12; hole
        numbers 1 to N once each; scores adding up to the total; the holes' spread against the panel's size;
        higher-scoring shots nearer the aim. A value partly hidden behind a bubble is flagged, never guessed.
      - Tested value by value on six 2026-12-13 screenshots (`packages/reader/test/fixtures`), and the holes
        against the earlier reads of the same screenshots.
      - Each read records the reader's version (`READER_VERSION`), so a better reader can reread old screenshots.
      - The load is taken from the ShotMarker title ("Mpa H 147", "Mpa fgm berger") when it fits exactly one load.
      - Still to do: handwriting (group number, dial, notes) is not read; it stays typed.
      - Wanted: the 2026-12-05 screenshots and more varied ones (other shot counts, targets, app versions).
- [ ] Claude reader, only as the fallback for what the deterministic reader flags: read a screenshot once; the read is stored as an input
- [x] Web app shell (Vite + React): library screens (rifles, bases, parts with edit and clone, loads)
- [x] Session capture: new session, group cards, screenshots and Xero CSV (file picker or drop), typed panel values, labels, dial and hold, shot counts, placeholders
- [ ] Session capture: camera, and reading screenshots once the server function exists
- [x] Offline store (IndexedDB) and outbox, keyed by record so a resend never duplicates
- [x] Send the outbox to Drive when online, receive other devices' changes
- [x] Android app (Capacitor): share-in for the Xero CSV and screenshots, APK built by CI
- [ ] Google Play: upload key, store listing, internal testing track
- [x] Session report, group, dope and rifle screens (engine runs on the device in a worker for now)
- [x] Loads per group: velocity, ladder and expected size per load; zero records its load, with zero history
- [x] Change-load guide: ballistic solver (G1/G7, checked against js-ballistics), stored dope cards per load, records-based truing, 1 MOA goal
- [ ] Same screens on a second device after sync
- [ ] Gate: one real session captured offline and matched against the prototype

- Reference dope (v0.7.0): static 100–1800 yd tables per rifle, zero and load, MOA or mil, wind holds
  at 5 mph steps, baseline 50°F / 100 ft, rebuilt as new versions; zero load fitted to hits, other
  loads offset from the zero load; Hornady 4DOF tables pasted to match drag. See CLAUDE.md.

## Open questions
- Zeiss model on the Zeus (LRP S3 6-36x56?) and its unit and click value.
- Rated life and rounds already fired for both barrels.
- Sight height for each rifle (the dope cards need it).
- Which load each rifle's current zero was made with.
- Maker product pages for parts linked to a retailer.
- Google Cloud project for the sign-in client; host for the reader function and the Claude API key.
