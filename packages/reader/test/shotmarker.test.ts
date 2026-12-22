import { stringFromScreen, type StringInput } from '@sharpshooterlog/engine';
import fs from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import session from '../../engine/test/fixtures/2026-12-13-session.json' with { type: 'json' };
import { parsePanel, readShotMarker, type Ocr, type Reading } from '../src/index.js';
import expected from './fixtures/expected.json' with { type: 'json' };
import { loadPng, nodeOcr } from './node-ocr.js';

type Exp = {
  name: string | null; time: string | null; score: string; shot_scores: string[];
  panel: Record<string, number | null>; flags: string[]; typed?: Record<string, number>; fixture?: string;
};
const files = Object.keys(expected).filter((k) => k.endsWith('.png'));

let ocr: Ocr;
let close: () => Promise<unknown>;
const reads = new Map<string, Reading>();
beforeAll(async () => {
  ({ ocr, close } = await nodeOcr());
  for (const f of files) reads.set(f, await readShotMarker(loadPng(`${__dirname}/fixtures/${f}`), ocr));
}, 240_000);
afterAll(() => close?.());

describe.each(files)('%s', (f) => {
  const e = (expected as unknown as Record<string, Exp>)[f];
  it('reads the bubbles and the score row', () => {
    const r = reads.get(f)!.read!;
    expect({ name: r.name, time: r.time, score: r.score, shot_scores: r.shot_scores }).toEqual({ name: e.name, time: e.time, score: e.score, shot_scores: e.shot_scores });
  });
  it('reads every panel value exactly', () => {
    const r = reads.get(f)!.read! as unknown as Record<string, unknown>;
    expect(Object.fromEntries(Object.keys(e.panel).map((k) => [k, r[k]]))).toEqual(e.panel);
  });
  it('numbers every hole, and flags only what it should', () => {
    const R = reads.get(f)!;
    expect(R.read!.holes!.map((h) => h.n)).toEqual([1, 2, 3, 4, 5]);
    expect(R.flags.length).toBe(e.flags.length);
    e.flags.forEach((s, i) => expect(R.flags[i]).toContain(s));
  });
  if (e.fixture) {
    it('places the holes where the earlier read of this screenshot put them', () => {
      const [name, hand] = e.fixture!.split('|');
      const old = (session.strings as unknown as StringInput[]).find((s) => (s.name ?? '') === name && s.hand === hand)!;
      const s = stringFromScreen({ ...reads.get(f)!.read!, ...e.typed }, 'x');
      for (const h of old.holes) {
        const mine = s.holes.find((m) => m.n === h.n)!;
        expect(Math.abs(mine.x - h.x)).toBeLessThan(0.05);
        expect(Math.abs(mine.y - h.y)).toBeLessThan(0.05);
      }
    });
  }
  it('reads the same every time', async () => {
    const again = await readShotMarker(loadPng(`${__dirname}/fixtures/${f}`), ocr);
    expect(again).toEqual(reads.get(f));
  }, 60_000);
});

describe('panel lines', () => {
  it('rebuilds values from their digits when a decimal point is lost', () => {
    const p = parsePanel(['5 shots', 'x -0.09 moa', 'y 1.13 moa', 'size 0.50 moa', 'w: 0.42 moa', 'h: 0.50 moa', 'mr. 0.23 moa', 'Xsd: 0.17 moa', 'Ysd 0.20 moa', 'Rsd: 0.19 moa', '90+ 0 80 moa', 'v. 1964 fps', 'sd: 18 2 fps', 'es 470 fps']);
    expect(p).toEqual({ shots: 5, x_moa: -0.09, y_moa: 1.13, size_moa: 0.5, width_moa: 0.42, height_moa: 0.5, mr_moa: 0.23, xsd_moa: 0.17, ysd_moa: 0.2, rsd_moa: 0.19, p90_moa: 0.8, v_fps: 1964, sd_fps: 18.2, es_fps: 47 });
  });
  it('places lines whose labels are hidden between their neighbours', () => {
    const p = parsePanel(['5 shots', 'i moa', '0.32 moa', 'size: 0.84 moa']);
    expect(p.y_moa).toBe(0.32);
    expect(p.x_moa).toBeNull();
  });
});
