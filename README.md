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
| `supabase/migrations` | Postgres schema with an owner on every row and row-level security. |
| `prototype` | The Claude prototype the engine was ported from. |
| `docs/phase-1.md` | What Phase 1 delivers and what is done. |

## Run

```bash
npm install
npm test
npm run typecheck
```

The engine's tests check it against numbers dumped from the prototype for the 2026-12-05 and
2026-12-13 sessions (`packages/engine/test/fixtures`).
