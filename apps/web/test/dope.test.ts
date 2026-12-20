import { describe, expect, it } from 'vitest';
import { FACTORY_AMMO } from '../src/store/ammo';
import { calculateCard, cardAt, guide } from '../src/lib/dope';

const smk = FACTORY_AMMO.find((a) => a.id === 'f-fgm140smk')!;
const eld = FACTORY_AMMO.find((a) => a.id === 'f-h147eldm')!;
const card = (a: typeof smk, fps: number) => calculateCard({ ammo: a, mv: { fps, source: 't' }, sightHeightIn: 1.5, zeroYd: 100 })!;

describe('dope cards', () => {
  it('are calculated once with their inputs, and read between rows', () => {
    const c = card(eld, 2714);
    expect(c.inputs).toMatchObject({ mvFps: 2714, bc: 0.351, model: 'G7', zeroYd: 100 });
    expect(cardAt(c, 100)).toBeCloseTo(0, 3);
    const m = cardAt(c, 650)!;
    expect(m).toBeGreaterThan(cardAt(c, 600)!);
    expect(m).toBeLessThan(cardAt(c, 700)!);
    expect(cardAt(c, 1200)).toBeNull();
  });
});

describe('changing load', () => {
  const to = card(eld, 2714);
  const from = card(smk, 2733);
  const base = {
    yards: [300, 600],
    cardTo: (yd: number) => cardAt(to, yd),
    cardFrom: (yd: number) => cardAt(from, yd),
    mvSpread: () => 0.1,
  };
  it('uses what was recorded with the new load as it is', () => {
    const r = guide({ ...base, recordedTo: (yd) => (yd === 600 ? { moa: 12.73, se: 0.15, groups: 3 } : null), recordedFrom: () => null, zero: { kind: 're-zero' } });
    expect(r[1]).toMatchObject({ yd: 600, dial: 12.73, basis: 'recorded with this load', withinGoal: true });
    expect(r[0].basis).toBe('card trued by this load');
  });
  it('else trues the new load’s card by the old load’s record against its card', () => {
    const r = guide({ ...base, recordedTo: () => null, recordedFrom: (yd) => (yd === 600 ? { moa: 13.25, se: 0.13, groups: 1 } : null), zero: { kind: 're-zero' } });
    const k = 13.25 / cardAt(from, 600)!;
    expect(r[1]).toMatchObject({ basis: 'card trued by the old load', withinGoal: true });
    expect(r[1].dial).toBeCloseTo(cardAt(to, 600)! * k, 10);
    expect(r[1].dial).toBeLessThan(13.25);
    // The same factor carries to ranges with no record, so the column stays smooth.
    expect(r[0].dial).toBeCloseTo(cardAt(to, 300)! * k, 10);
  });
  it('trues by the new load’s own record when it has one, ahead of the old load', () => {
    const r = guide({
      ...base,
      yards: [300, 600, 800],
      cardTo: (yd) => cardAt(to, yd),
      recordedTo: (yd) => (yd === 600 ? { moa: 12.73, se: 0.15, groups: 3 } : null),
      recordedFrom: (yd) => (yd === 600 ? { moa: 13.25, se: 0.13, groups: 1 } : null),
      zero: { kind: 'checked', centreUp: 0.5 },
    });
    expect(r[2].basis).toBe('card trued by this load');
    expect(r[2].dial).toBeCloseTo((cardAt(to, 800)! * 12.73) / cardAt(to, 600)!, 10);
  });
  it('takes off the centre of a check group at the zero range', () => {
    const args = { ...base, recordedTo: () => null, recordedFrom: (yd: number) => (yd === 600 ? { moa: 13.25, se: 0.13, groups: 1 } : null) };
    const a = guide({ ...args, zero: { kind: 're-zero' } });
    const b = guide({ ...args, zero: { kind: 'checked', centreUp: 0.6 } });
    expect(b[1].dial).toBeCloseTo(a[1].dial - 0.6, 10);
  });
  it('never counts an unchecked zero as inside the 1 MOA goal', () => {
    const r = guide({ ...base, recordedTo: () => null, recordedFrom: () => ({ moa: 13, se: 0.1, groups: 3 }), zero: { kind: 'unchecked', ballisticShift: 0.2 } });
    expect(r.every((x) => !x.withinGoal)).toBe(true);
  });
});
