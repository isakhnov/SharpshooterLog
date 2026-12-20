// Two real sessions from the prototype, so every screen has something to show on first run.
import { parseXero, type Hole, type ScreenRead, type StringInput, type XeroRead } from '@sharpshooterlog/engine';
import s1205 from '@fixtures/2026-12-05-session.json';
import x1205 from '@fixtures/2026-12-05-xero.csv?raw';
import s1213 from '@fixtures/2026-12-13-session.json';
import type { LocalSession } from '../store/types';

const T = '2026-12-20T00:00:00Z';
const hhmmss = (t: number | null) =>
  t == null ? null : [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60].map((x) => String(x).padStart(2, '0')).join(':');

/** A stored string, written back as the screenshot read it came from. */
function readOf(s: StringInput): ScreenRead {
  const p = s.panel;
  return {
    name: s.name || null,
    time: hhmmss(s.t),
    score: s.score || null,
    handwritten: s.hand || null,
    x_moa: p.x, y_moa: p.y, size_moa: p.size, width_moa: p.w, height_moa: p.h, mr_moa: p.mr,
    xsd_moa: p.xsd, ysd_moa: p.ysd, rsd_moa: p.rsd, p90_moa: p.p90, v_fps: p.vt, sd_fps: p.sdt, es_fps: p.est,
  };
}

export const XERO_1205 = x1205;

export function demoSessions(): LocalSession[] {
  const a: LocalSession = {
    id: 'example-2026-12-05',
    ownerId: 'local',
    createdAt: T,
    updatedAt: T,
    date: '2026-12-05',
    rifleId: 'rifle-mpa-bronze',
    ammoId: 'f-fgm140smk',
    suppressorId: 'suppressor-cgs-hyperion',
    distanceYd: s1205.distanceYd,
    vDownrange: s1205.vDownrange,
    conditions: {},
    reads: parseXero(x1205),
    xeroFiles: [],
    groups: (s1205.screens as unknown as { p: ScreenRead; holes: [number, number, number, string][] }[]).map((d, i) => ({
      id: `s${i + 1}`,
      screenshotId: null,
      read: d.p,
      holesMoa: d.holes.map(([n, x, y, score]): Hole => ({ n, x, y, score })),
      readBy: 'example' as const,
      note: s1205.notes[i],
      technique: !!s1205.notes[i],
      overrides: {},
    })),
    blanks: [],
    notes: 'Example: Federal Gold Medal 140 SMK, four screenshots and the Xero file.',
  };
  const reads: XeroRead[] = s1213.reads.map((r: { v: number; t: number; tt: string }, i: number) => ({ n: i + 1, v: r.v, t: r.t, tt: r.tt }));
  const b: LocalSession = {
    id: 'example-2026-12-13',
    ownerId: 'local',
    createdAt: T,
    updatedAt: T,
    date: '2026-12-13',
    rifleId: 'rifle-mpa-bronze',
    ammoId: 'f-h147eldm',
    suppressorId: 'suppressor-cgs-hyperion',
    distanceYd: s1213.dist,
    vDownrange: s1213.vd,
    conditions: { tempF: s1213.temp, source: 'typed' },
    reads,
    xeroFiles: [],
    groups: (s1213.strings as unknown as StringInput[]).map((s) => ({
      id: s.id,
      screenshotId: null,
      read: readOf(s),
      holesMoa: s.holes,
      readBy: 'example' as const,
      note: s.note,
      technique: !!s.tech,
      overrides: {},
    })),
    blanks: [],
    notes: 'Example: Hornady 147 ELD Match, three screenshots and a chrono group with no screenshot.',
  };
  return [a, b];
}
