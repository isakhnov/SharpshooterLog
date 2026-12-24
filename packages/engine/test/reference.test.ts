import { describe, expect, it } from 'vitest';
import { comeUps, fitDragTo, fitZeroLoad, otherVelocity, pressureAtAltitude, referenceTable, type BallisticLoad } from '../src/index.js';

const eld147: BallisticLoad = { bc: 0.351, model: 'G7', mvFps: 2695 };
const rig = { sightHeightIn: 2.25, zeroYd: 100 };
const air = { tempF: 50, pressureInHg: pressureAtAltitude(100) };

describe('reference dope', () => {
  it("matches Hornady 4DOF's table for the MPA by a BC that varies with Mach", () => {
    // Hornady 4DOF, MPA with Federal 140 SMK: 2721 fps, sight height 2.25", 100 yd zero, 70°F, 0 ft,
    // 29.92 inHg, 1:8. The SMK's book G7 .261 is within 1.2 MOA of it at 1000 yd; the 147 ELD-M's
    // .351 (checked by mistake first) is 4.4 MOA short, and American Gunner's G1 .58 fits poorly.
    const H: [number, number][] = [[200, 1.46], [300, 3.87], [400, 6.72], [500, 9.93], [600, 13.53], [700, 17.53], [800, 21.99], [900, 26.98], [1000, 32.58], [1100, 38.9], [1200, 46.08], [1300, 54.28], [1400, 63.57], [1500, 73.95], [1600, 85.37]];
    const hrig = { sightHeightIn: 2.25, zeroYd: 100 };
    const hair = { tempF: 70, pressureInHg: 29.92 };
    const L: BallisticLoad = { bc: 0.261, model: 'G7', mvFps: 2721 };
    const f = fitDragTo(L, hrig, hair, H.map(([yd, moa]) => ({ yd, moa })));
    expect(Math.abs(comeUps(L, hrig, [1000], hair)[0].moa - 32.58)).toBeLessThan(1.5);
    for (const [, k] of f.bcByMach!) expect(Math.abs(k - 1)).toBeLessThan(0.08);
    expect(f.rms!).toBeLessThan(0.2);
    expect(f.rms!).toBeLessThanOrEqual(f.flatRms!);
    const c = comeUps({ ...L, bcByMach: f.bcByMach }, hrig, H.map((h) => h[0]), hair);
    for (let i = 0; i < H.length; i++) if (H[i][0] <= 1200) expect(Math.abs(c[i].moa - H[i][1])).toBeLessThan(0.35);
  });
  it('fits the muzzle velocity that made the hits', () => {
    const truth = { ...eld147, mvFps: 2640 };
    const hits = [400, 600, 800].map((yd) => ({ yd, moa: comeUps(truth, rig, [yd], air)[0].moa, se: 0.1 }));
    const f = fitZeroLoad(eld147, rig, air, hits);
    expect(Math.abs(f.mvFps - 2640)).toBeLessThanOrEqual(2);
    expect(f.bcScale).toBe(1);
    expect(f.rms!).toBeLessThan(0.02);
  });
  it('keeps a measured velocity and trues the drag to the hits instead', () => {
    const truth = { ...eld147, bc: eld147.bc * 0.9 };
    const hits = [600, 800, 1000].map((yd) => ({ yd, moa: comeUps(truth, rig, [yd], air)[0].moa, se: 0.05 }));
    const f = fitZeroLoad(eld147, rig, air, hits, { mvMeasured: true });
    expect(f.mvFps).toBe(2695);
    expect(Math.abs(f.bcScale - 0.9)).toBeLessThan(0.01);
    expect(f.bcHits).toBe(3);
    // One loose hit moves it only part of the way.
    const one = fitZeroLoad(eld147, rig, air, [{ ...hits[0], se: 0.3 }], { mvMeasured: true });
    expect(one.bcScale).toBeGreaterThan(0.9);
    expect(one.bcScale).toBeLessThan(1);
  });
  it('fits the BC only from hits past 1000 yd, after the velocity', () => {
    const truth = { ...eld147, mvFps: 2650, bc: eld147.bc * 0.95 };
    const hits = [600, 800, 1200, 1400].map((yd) => ({ yd, moa: comeUps(truth, rig, [yd], air)[0].moa, se: 0.1 }));
    const f = fitZeroLoad(eld147, rig, air, hits);
    expect(f.bcHits).toBe(2);
    const t = referenceTable({ zeroLoad: eld147, fit: f, rig, air, hits });
    for (const yd of [1000, 1400, 1800]) {
      const want = comeUps(truth, rig, [yd], air)[0].moa;
      expect(Math.abs(t.rows.find((r) => r.yd === yd)!.moa - want)).toBeLessThan(0.15);
    }
  });
  it('keeps the starting velocity with no hits, and marks every row past the zero an estimate', () => {
    const f = fitZeroLoad(eld147, rig, air, []);
    expect(f.mvFps).toBe(2695);
    const t = referenceTable({ zeroLoad: eld147, fit: f, rig, air });
    expect(t.rows).toHaveLength(18);
    expect(t.rows[0].basis).toBe('zero');
    expect(Math.abs(t.rows[0].moa)).toBeLessThan(0.01);
    expect(t.rows.slice(1).every((r) => r.basis === 'estimate')).toBe(true);
  });
  it('gives wind holds that grow with the wind and match published figures', () => {
    const f = fitZeroLoad(eld147, rig, air, []);
    const r1000 = referenceTable({ zeroLoad: eld147, fit: f, rig, air }).rows.find((r) => r.yd === 1000)!;
    // Hornady 147 ELD-M at 2695 fps: published tables give about 6 MOA for 10 mph at 1000 yd.
    expect(r1000.holds[1]).toBeGreaterThan(5.7);
    expect(r1000.holds[1]).toBeLessThan(6.6);
    expect(r1000.holds[0] * 2).toBeCloseTo(r1000.holds[1], 6);
  });
  it('flies another load from the zero load\'s zero, and marks the transonic rows', () => {
    const f = fitZeroLoad(eld147, rig, air, []);
    const smk: BallisticLoad = { bc: 0.264, model: 'G7', mvFps: 2650 };
    const t = referenceTable({ zeroLoad: eld147, fit: f, rig, air, other: smk });
    expect(t.rows.every((r) => r.basis === 'calculated')).toBe(true);
    expect(t.zeroShift).not.toBeNull();
    expect(Math.abs(t.zeroShift!)).toBeLessThan(0.3);
    expect(t.rows.find((r) => r.yd === 1800)!.transonic).toBe(true);
  });
  it("adds a measured offset at the zero range to another load's own-zero table", () => {
    const f = fitZeroLoad(eld147, rig, air, []);
    const smk: BallisticLoad = { bc: 0.264, model: 'G7', mvFps: 2650 };
    const own = comeUps(smk, rig, [100, 1000], air);
    const t = referenceTable({ zeroLoad: eld147, fit: f, rig, air, other: smk, offsetMoa: 0.5 });
    expect(t.rows[0].moa).toBeCloseTo(own[0].moa + 0.5, 6);
    expect(t.rows[9].moa).toBeCloseTo(own[1].moa + 0.5, 6);
    expect(t.zeroShift).toBe(-0.5);
  });
  it('scales another load\'s velocity by the barrel and the fit', () => {
    expect(otherVelocity({ measuredFps: null, makerFps: 2700, zeroMakerFps: 2695, zeroStartFps: 2660, zeroFittedFps: 2640 })!.fps).toBe(Math.round(2700 * (2660 / 2695) * (2640 / 2660)));
    expect(otherVelocity({ measuredFps: 2600, makerFps: 2700, zeroMakerFps: 2695, zeroStartFps: 2660, zeroFittedFps: 2660 })!.fps).toBe(2600);
  });
});
