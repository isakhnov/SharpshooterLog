// The solver against js-ballistics (py-ballisticcalc's port), standard atmosphere, 100 yd zero.
import { describe, expect, it } from 'vitest';
import { comeUps, loadChange, pressureAtAltitude, type DragModel } from '../src/index.js';
import { readJSON } from './load.js';

const ref = readJSON<{ name: string; bc: number; t: DragModel; mv: number; sh: number; rows: [number, number, number, number][] }[]>(
  'ballistics-reference.json',
);
const yards = [200, 300, 400, 500, 600, 700, 800, 900, 1000];

describe('trajectory', () => {
  for (const c of ref)
    it(`matches js-ballistics: ${c.name}`, () => {
      const got = comeUps({ bc: c.bc, model: c.t, mvFps: c.mv }, { sightHeightIn: c.sh, zeroYd: 100 }, yards);
      for (const g of got) {
        const r = c.rows.find((x) => x[0] === g.yd)!;
        // Measured agreement is within 0.004 MOA and 0.5 fps; allow 0.01 MOA and 2 fps.
        expect(Math.abs(g.moa - -r[1])).toBeLessThan(0.01);
        expect(Math.abs(g.fps - r[3])).toBeLessThan(2);
      }
    });

  it('thinner air drops less', () => {
    const l = { bc: 0.351, model: 'G7' as const, mvFps: 2714 };
    const rig = { sightHeightIn: 1.5, zeroYd: 100 };
    const sea = comeUps(l, rig, [600])[0].moa;
    const high = comeUps(l, rig, [600], { pressureInHg: pressureAtAltitude(5000) })[0].moa;
    expect(high).toBeLessThan(sea);
  });
});

describe('change of load', () => {
  const smk = { bc: 0.261, model: 'G7' as const, mvFps: 2733 };
  const eld = { bc: 0.351, model: 'G7' as const, mvFps: 2714 };
  const rig = { sightHeightIn: 1.5, zeroYd: 100 };
  it('re-zeroed: dial = recorded with the old load + the predicted difference', () => {
    const c = loadChange({ from: smk, to: eld, rig, yards: [300, 600], reZero: true, recorded: new Map([[600, 13.25]]) });
    const r600 = c.rows.find((r) => r.yd === 600)!;
    expect(r600.basis).toBe('recorded + change');
    expect(r600.change).toBeLessThan(0); // the 147 ELD Match drops less than the 140 SMK
    expect(r600.dial).toBeCloseTo(13.25 + r600.change, 10);
    expect(c.rows.find((r) => r.yd === 300)!.basis).toBe('predicted');
    expect(c.zeroShift).toBeNull();
  });
  it('not re-zeroed: the new load is off at the zero range and the change carries it', () => {
    const c = loadChange({ from: smk, to: eld, rig, yards: [100, 600], reZero: false });
    expect(c.zeroShift).not.toBeNull();
    expect(c.rows[0].change).toBeCloseTo(-(c.zeroShift as number), 6);
  });
  it('same load, re-zeroed: no change', () => {
    const c = loadChange({ from: eld, to: eld, rig, yards: [600], reZero: true });
    expect(Math.abs(c.rows[0].change)).toBeLessThan(1e-9);
  });
});
