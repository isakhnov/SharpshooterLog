// A rifle's reference dope: one table per load from 100 to 1800 yd, always tied to the zero.
//
// The zero load is fitted to the rifle's own hits: first its muzzle velocity, to the hits out to
// 1000 yd; then, only where there are hits beyond 1000 yd, a scale on its BC. Each hit is predicted
// in the air it was shot in. Other loads are not fitted: they fly from the zero load's bore angle
// (the scope as zeroed), with their own BC, and a muzzle velocity scaled by what the zero load showed
// this barrel does. Wind is a hold, never dialled: holds are given per wind speed, full value.
import { boreAngle, comeUps, windDriftIn, type Air, type BallisticLoad, type Rig } from './ballistics.js';

/** A hit: the elevation that centred a group at a range (its right dial), MOA up. */
export interface Hit {
  yd: number;
  moa: number;
  /** Standard error, MOA; null for one group. */
  se?: number | null;
  /** The air it was shot in; the table's air when not known. */
  air?: Air | null;
}

export interface Fit {
  /** Muzzle velocity that best fits the hits, fps (the starting one when there are none to fit). */
  mvFps: number;
  /** BC multiplier fitted to hits beyond 1000 yd; 1 when there are none. */
  bcScale: number;
  /** Hits used for each step. */
  mvHits: number;
  bcHits: number;
  /** Root-mean-square miss of the fitted model on the hits, MOA. */
  rms: number | null;
}

const MV_RANGE = [0.85, 1.15] as const;
const BC_RANGE = [0.8, 1.2] as const;
const MEASURED_BC_RANGE = [0.7, 1.3] as const;
/** Belief in a book BC before hits, as a standard deviation of its multiplier. */
export const DRAG_SD = 0.1;
/** The same for a drag matched to a measured curve (Hornady 4DOF). */
export const MATCHED_DRAG_SD = 0.05;
const FAR = 1000;
const SE_DEFAULT = 0.15;
const SE_FLOOR = 0.05;

/** Golden-section minimum of a smooth one-humped function on [a, b]. */
function minimise(f: (x: number) => number, a: number, b: number, tol: number): number {
  const g = (Math.sqrt(5) - 1) / 2;
  let c = b - g * (b - a);
  let d = a + g * (b - a);
  let fc = f(c);
  let fd = f(d);
  while (b - a > tol) {
    if (fc < fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - g * (b - a);
      fc = f(c);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + g * (b - a);
      fd = f(d);
    }
  }
  return (a + b) / 2;
}

/** Predicted elevation at each hit for a load, the bore set by zeroing it in the table's air. */
function predict(load: BallisticLoad, rig: Rig, air: Air, hits: Hit[]): number[] {
  const bore = boreAngle(load, rig, air);
  // One flight per air, sampled at every range shot in it.
  const byAir = new Map<string, Hit[]>();
  for (const h of hits) {
    const k = JSON.stringify(h.air ?? null);
    byAir.set(k, [...(byAir.get(k) ?? []), h]);
  }
  const at = new Map<Hit, number>();
  for (const hs of byAir.values()) {
    const c = comeUps(load, rig, [...new Set(hs.map((h) => h.yd))], hs[0].air ?? air, bore);
    for (const h of hs) at.set(h, c.find((x) => x.yd === h.yd)?.moa ?? NaN);
  }
  return hits.map((h) => at.get(h) ?? NaN);
}

function cost(load: BallisticLoad, rig: Rig, air: Air, hits: Hit[]) {
  const p = predict(load, rig, air, hits);
  return hits.reduce((s, h, i) => s + ((p[i] - h.moa) / Math.max(SE_FLOOR, h.se ?? SE_DEFAULT)) ** 2, 0);
}

/** Mach points where the drag match to another solver is fitted. */
export const DRAG_KNOTS = [2.4, 1.6, 1.0] as const;

/**
 * A BC multiplier, varying with Mach, that makes this model match another solver's table (such as
 * Hornady's 4DOF export) flown with the same velocity, air, sight height and zero. A single number
 * can't follow a measured drag curve, so it is fitted at three Mach points, nearest first.
 * Rows inside 200 yd say little about drag.
 */
export function fitDragTo(
  load: BallisticLoad,
  rig: Rig,
  air: Air,
  rows: { yd: number; moa: number }[],
): { bcByMach: [number, number][] | null; rms: number | null; flatRms: number | null } {
  const hits = rows.filter((r) => r.yd >= 200 && Number.isFinite(r.moa)).map((r) => ({ yd: r.yd, moa: r.moa, se: 0.1 }));
  if (hits.length < 2) return { bcByMach: null, rms: null, flatRms: null };
  const rmsOf = (l: BallisticLoad) => {
    const p = predict(l, rig, air, hits);
    return Math.sqrt(hits.reduce((s, h, i) => s + (p[i] - h.moa) ** 2, 0) / hits.length);
  };
  const flat = minimise((s) => cost({ ...load, bcByMach: [[1, s]] }, rig, air, hits), 0.6, 1.4, 0.0005);
  const k = DRAG_KNOTS.map(() => flat);
  const curve = () => DRAG_KNOTS.map((m, i) => [m, Math.round(k[i] * 10000) / 10000] as [number, number]);
  for (let pass = 0; pass < 4; pass++)
    for (let i = 0; i < k.length; i++)
      k[i] = minimise((s) => cost({ ...load, bcByMach: DRAG_KNOTS.map((m, j) => [m, j === i ? s : k[j]] as const) }, rig, air, hits), 0.5, 1.5, 0.0005);
  const c = curve();
  return { bcByMach: c, rms: rmsOf({ ...load, bcByMach: c }), flatRms: rmsOf({ ...load, bcByMach: [[1, flat]] }) };
}

/**
 * Fit the zero load to the rifle's hits. Hits at or inside 1.5× the zero range carry no information.
 * A velocity measured by a chronograph is kept: the hits then true the drag (a BC multiplier),
 * since a Doppler reading is surer than any drag model. Otherwise the hits out to 1000 yd fit the
 * velocity, and hits past 1000 yd, if any, the drag.
 */
export function fitZeroLoad(load: BallisticLoad, rig: Rig, air: Air, hits: Hit[], o: { mvMeasured?: boolean; dragSd?: number } = {}): Fit {
  const use = hits.filter((h) => h.yd > rig.zeroYd * 1.5 && Number.isFinite(h.moa));
  // How far the drag is believed to be off before any hit: a little hit error far out is a large
  // change in drag, so a few hits move it only as far as they are sure.
  const sd = o.dragSd ?? DRAG_SD;
  const prior = (s: number) => ((s - 1) / sd) ** 2;
  if (o.mvMeasured) {
    const k = use.length ? minimise((s) => cost({ ...load, bc: load.bc * s }, rig, air, use) + prior(s), MEASURED_BC_RANGE[0], MEASURED_BC_RANGE[1], 0.0005) : 1;
    const p = predict({ ...load, bc: load.bc * k }, rig, air, use);
    return {
      mvFps: load.mvFps,
      bcScale: Math.round(k * 10000) / 10000,
      mvHits: 0,
      bcHits: use.length,
      rms: use.length ? Math.sqrt(use.reduce((s, h, i) => s + (p[i] - h.moa) ** 2, 0) / use.length) : null,
    };
  }
  const near = use.filter((h) => h.yd <= FAR);
  const far = use.filter((h) => h.yd > FAR);
  let mv = load.mvFps;
  let k = 1;
  // With only far hits, they fit the velocity (the stronger effect) rather than the BC.
  const mvHits = near.length ? near : far;
  const fitMv = (s: number) => minimise((v) => cost({ ...load, mvFps: v, bc: load.bc * s }, rig, air, mvHits), load.mvFps * MV_RANGE[0], load.mvFps * MV_RANGE[1], 0.5);
  if (mvHits.length) mv = fitMv(1);
  // Velocity and BC trade off, so for each BC tried the velocity is fitted again to the near hits;
  // the BC kept is the one that then fits the far hits best.
  if (near.length && far.length) {
    k = minimise((s) => cost({ ...load, mvFps: fitMv(s), bc: load.bc * s }, rig, air, far) + prior(s), BC_RANGE[0], BC_RANGE[1], 0.001);
    mv = fitMv(k);
  }
  mv = Math.round(mv);
  const fitted = { ...load, mvFps: mv, bc: load.bc * k };
  const p = predict(fitted, rig, air, use);
  const rms = use.length ? Math.sqrt(use.reduce((s, h, i) => s + (p[i] - h.moa) ** 2, 0) / use.length) : null;
  return { mvFps: mv, bcScale: Math.round(k * 10000) / 10000, mvHits: mvHits.length, bcHits: near.length && far.length ? far.length : 0, rms };
}

export type RowBasis = 'zero' | 'recorded' | 'trued' | 'estimate' | 'calculated';

export interface RefRow {
  yd: number;
  /** Elevation to dial, MOA up. */
  moa: number;
  /** Hold for each wind speed asked for, MOA, full value (into the wind). */
  holds: number[];
  fps: number;
  mach: number;
  timeS: number;
  /**
   * zero: the zero range; recorded: a hit here; trued: within the hits; estimate: past the last
   * hit; calculated: a load that isn't the zero load, from its bullet data alone.
   */
  basis: RowBasis;
  /** The hit here, MOA, and how far the table is from it. */
  hit?: { moa: number; se: number | null; diff: number } | null;
  /** Below Mach 1.2: drag changes fast, so the numbers are less sure. */
  transonic: boolean;
  subsonic: boolean;
}

export interface Reference {
  rows: RefRow[];
  /** The load as flown: fitted for the zero load, scaled for another. */
  flown: BallisticLoad;
  /** For another load: where it lands at the zero range on the zero load's zero, MOA (+ high), measured or ballistic. */
  zeroShift: number | null;
}

export const REF_YARDS = Array.from({ length: 18 }, (_, i) => (i + 1) * 100);
export const REF_WINDS = [5, 10, 15, 20];

/**
 * The table. For the zero load pass its fit; for another load pass the zero load (fitted) to set the
 * bore, and the other load with its velocity already scaled to this barrel.
 */
export function referenceTable(o: {
  zeroLoad: BallisticLoad;
  fit: Fit;
  rig: Rig;
  air: Air;
  /** Leave out for the zero load's own table. */
  other?: BallisticLoad | null;
  hits?: Hit[];
  yards?: readonly number[];
  winds?: readonly number[];
  /**
   * For another load: where it is known to land at the zero range on the zero load's zero, as the
   * MOA dialled up to centre it there (measured). Its table is then its own-zero table plus this, the
   * same angle at every range. Left out, the offset comes from ballistics alone.
   */
  offsetMoa?: number | null;
}): Reference {
  const yards = o.yards ?? REF_YARDS;
  const winds = o.winds ?? REF_WINDS;
  const zero = { ...o.zeroLoad, mvFps: o.fit.mvFps, bc: o.zeroLoad.bc * o.fit.bcScale };
  const bore = boreAngle(zero, o.rig, o.air);
  const flown = o.other ?? zero;
  const measured = o.other && o.offsetMoa != null;
  // A different bore angle is the same angle at every range: own zero plus the offset.
  const ups = measured
    ? comeUps(flown, o.rig, yards, o.air).map((c) => ({ ...c, moa: c.moa + (o.offsetMoa as number) }))
    : comeUps(flown, o.rig, yards, o.air, bore);
  const hits = o.other ? [] : (o.hits ?? []);
  const maxHit = Math.max(0, ...hits.map((h) => h.yd));
  const rows = ups.map((c): RefRow => {
    const here = hits.filter((h) => h.yd === c.yd);
    const hm = here.length ? here.reduce((s, h) => s + h.moa, 0) / here.length : null;
    const basis: RowBasis = o.other
      ? 'calculated'
      : c.yd === o.rig.zeroYd
        ? 'zero'
        : hm != null
          ? 'recorded'
          : maxHit && c.yd <= maxHit
            ? 'trued'
            : 'estimate';
    return {
      yd: c.yd,
      moa: c.moa,
      // 1 MOA is 1.0472 in at 100 yd.
      holds: winds.map((w) => windDriftIn(c, flown.mvFps, w) / ((c.yd / 100) * 1.0472)),
      fps: c.fps,
      mach: c.mach,
      timeS: c.timeS,
      basis,
      hit: hm != null ? { moa: hm, se: here.length === 1 ? (here[0].se ?? null) : null, diff: c.moa - hm } : null,
      transonic: c.mach < 1.2,
      subsonic: c.mach < 1,
    };
  });
  const zeroShift = !o.other ? null : measured ? -(o.offsetMoa as number) : -comeUps(flown, o.rig, [o.rig.zeroYd], o.air, bore)[0].moa;
  return { rows, flown, zeroShift };
}

/**
 * Muzzle velocity for a load that isn't the zero load: measured in this rifle if it has been, else
 * the maker's scaled by how this barrel ran the zero load (measured ÷ maker's), and in both cases by
 * the zero fit (fitted ÷ starting velocity), which carries what the hits showed.
 */
export function otherVelocity(o: {
  measuredFps: number | null;
  makerFps: number | null;
  zeroMakerFps: number | null;
  zeroStartFps: number;
  zeroFittedFps: number;
}): { fps: number; how: string } | null {
  const fit = o.zeroFittedFps / o.zeroStartFps;
  if (o.measuredFps) return { fps: Math.round(o.measuredFps * fit), how: 'measured in this rifle, × the zero fit' };
  if (!o.makerFps) return null;
  const barrel = o.zeroMakerFps ? o.zeroStartFps / o.zeroMakerFps : 1;
  return { fps: Math.round(o.makerFps * barrel * fit), how: o.zeroMakerFps ? "maker's, × this barrel's speed with the zero load, × the zero fit" : "maker's, × the zero fit" };
}
