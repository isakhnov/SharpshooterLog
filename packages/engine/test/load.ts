// Turn the stored fixtures into engine inputs, the same way the prototype loaded them.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseXero, stringFromRead, type SessionInput, type StringInput, type XeroRead } from '../src/index.js';

const fx = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
export const readJSON = <T = any>(name: string): T => JSON.parse(readFileSync(fx(name), 'utf8'));

/** 2026-12-05: Federal GM 140 SMK, four ShotMarker screenshots and the Xero CSV. */
export function session1205(): SessionInput {
  const f = readJSON('2026-12-05-session.json');
  const reads = parseXero(readFileSync(fx('2026-12-05-xero.csv'), 'utf8'));
  const strings: StringInput[] = f.screens.map((d: any, i: number) => {
    const s = stringFromRead(d.p, `s${i + 1}`);
    s.holes = d.holes.map(([n, x, y, score]: [number, number, number, string]) => ({ n, x, y, score }));
    s.note = f.notes[i];
    s.tech = !!f.notes[i];
    return s;
  });
  return { distanceYd: f.distanceYd, vDownrange: f.vDownrange, unit: 'MOA', reads, strings };
}

/** 2026-12-13: Hornady 147 ELD Match, three screenshots (one untimed), one chrono group with no screenshot. */
export function session1213(): SessionInput {
  const f = readJSON('2026-12-13-session.json');
  const reads: XeroRead[] = f.reads.map((r: any, i: number) => ({ n: i + 1, v: r.v, t: r.t, tt: r.tt }));
  const strings: StringInput[] = f.strings.map((s: any) => ({
    id: s.id,
    name: s.name,
    t: s.t,
    score: s.score,
    hand: s.hand,
    note: s.note,
    tech: s.tech,
    panel: s.panel,
    holes: s.holes,
  }));
  return { distanceYd: f.dist, vDownrange: f.vd, unit: 'MOA', reads, strings };
}
