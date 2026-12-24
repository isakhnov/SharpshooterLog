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

## Reference dope (Dope → Reference table)
- One static table per rifle, current zero and load, 100–1800 yd by 100: dial (MOA or mil) and full-value
  wind holds at 5/10/15/20 mph (lag rule, no spin drift). Built at a baseline air (50°F, 100 ft) shown as
  a note; rebuilding with other air or new hits makes a new stored `refs` record, old ones are kept.
- Everything hangs from the zero: the zero load at its zero range. The zero load is fitted to its hits on
  this zero (each hit in its own air). A Xero-measured MV is kept and the hits true a drag multiplier,
  held near 1 by a prior (±5% when matched to Hornady, ±10% on a book BC); with only a maker's MV, the hits
  out to 1000 yd fit the MV and hits past 1000 yd the drag. Other loads are never fitted: they fly from the
  zero load's bore angle, with their own BC and an MV scaled by the zero load's (barrel, then fit).
  The rifle is always zeroed with one load: another load's point of impact at the zero range comes from
  ballistics, until it is shot there on this zero; then the measured dial is the offset and its table is
  its own-zero table plus that offset.
- Each load can have its own Hornady table (zeroed at 100 with that load); its drag is matched to it, and
  the page shows Hornady's own-zero number → that number plus the offset.
- A Hornady 4DOF table (pasted or a CSV) sets that load's drag: G7 BC × a multiplier at Mach
  2.4/1.6/1.0 that makes our solver reproduce it in its own inputs. Our solver matches py-ballisticcalc to
  0.01 MOA. The MPA's 4DOF table (Federal 140 SMK, 2721 fps) is seeded as an import; it matches the SMK's book G7 .261 × about 1.04.
- Sight height is a rifle detail (`Rifle.sightHeightIn`, 2.25" on both seed rifles), the scope's as fallback.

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
