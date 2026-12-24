# SharpshooterLog: notes for Claude

## Rules that keep every decision reversible
1. Raw inputs (screenshots, Xero CSVs, typed values, phone readings) are stored as captured and never overwritten.
2. Results are rebuilt from raw inputs by the engine, never edited. Every stored result carries `ENGINE_VERSION`.
3. Corrections are inputs: overrides (label, idx, pin, shots, dialE, dialW, matchIdx) sit beside the read or carried value.
4. Code computes every number. Claude reads screenshots and writes plain-English explanations, never a figure.
5. Every record has an owner id; row-level security limits each person to their own rows.

## Domain rules
- Dope is elevation only. Elevation is dialled and carries forward to the next group until changed.
  Wind is a hold: per group, never dialled, never carried, never part of the dope.
- Dope is the dial for a distance and the day's air, from the dope card (ballistic, trued by records).
  A group gives its **right dial** = elevation dialled − where it landed (ShotMarker `y`), ± vertical SD / √shots.
  A day's right dial at a distance is the mean of its groups; it checks the dope and trues the card.
  Say "right dial" for a group or a day, and "dope" only for the card.
- A session can mix loads: each group has its own load (session default otherwise). Velocity, ladder and
  expected group size are per load and never mixed across loads.
- A zero records the load it was made with; a new load or re-zero makes a new zero and the old one moves
  to `pastZeros`. Dope belongs to a (zero, load) pair.
- Dope cards (ballistic come-ups) are calculated once per rifle + load and stored for reuse. The change-load
  guide uses recorded dope first, then a card trued by records, then the card alone; goal: within 1 MOA.
- A rifle = rifle base (chassis + action + trigger, fixed for life) + barrel + scope + suppressor or none,
  zeroed together. Changing barrel or scope makes a new rifle; swapping the suppressor does not.
- Serial number and date of issue belong to the rifle base (the action is the serialised firearm); photos to
  each rifle. A pistol is one record: maker, model, links, serial, date of issue, photos, and notes with photos.
- Ammo: factory loads and hand loads (recipe: powder, charge, primer, brass, COAL/CBTO, jump), listed by
  calibre and maker. Cloning makes a new lot, batch or ladder step; each load keeps its own groups and speed.
- Barrels are consumables with a rated life in rounds. Every round counts on each part it went through.
- Parts are library records: editable, cloneable (specs copied; rounds, zero and dope never), with a link
  to the maker's product page (`source: 'retailer'` until a maker page is found).

## Screenshot reader
- `packages/reader` reads ShotMarker screenshots with code (Tesseract for text), never a model. A read with any
  failed check is a draft for the person to check; a value it can't see is flagged, never guessed.
- `packages/reader/test/fixtures/expected.json` holds what each screenshot shows, typed by eye. If a change alters
  a read, bump `READER_VERSION`. The app pins Tesseract's engine build (not "relaxed SIMD") so reads match everywhere.

## Engine changes
- `packages/engine/test/golden.test.ts` pins the engine to the prototype's numbers. If a change is meant to
  alter a number, bump `ENGINE_VERSION` and update the golden file in the same commit, saying why.
- Monte Carlo uses a fixed seed so results repeat exactly.

## Commands
- `npm test`: all tests (Vitest)
- `npm run typecheck`: TypeScript project build
