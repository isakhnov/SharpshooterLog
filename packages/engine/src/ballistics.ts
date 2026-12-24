// Point-mass trajectory for planning a change of load. Imperial units throughout: feet, seconds,
// inches of sight height, yards of range, MOA of angle. No wind, no spin drift, no incline: the
// output is elevation only, as dope is.
//
// The drag model is the standard one used by py-ballisticcalc and js-ballistics: the bullet slows
// at Cd(Mach) × 2.08551e-4 / BC × air density ratio × speed, Cd from the G1 or G7 table.
// test/ballistics.test.ts checks it against js-ballistics for four loads out to 1000 yd.
import { G1, G7 } from './dragTables.js';

export type DragModel = 'G1' | 'G7';

export interface BallisticLoad {
  bc: number;
  model: DragModel;
  /** Muzzle velocity in this rifle, fps. */
  mvFps: number;
  /**
   * A BC multiplier that varies with Mach, as [mach, scale] points (linear between, flat outside):
   * matches the drag curve of a solver that measured this bullet, such as Hornady's 4DOF.
   */
  bcByMach?: readonly (readonly [number, number])[] | null;
}

/** The BC multiplier at a Mach number. */
export function bcScaleAt(curve: BallisticLoad['bcByMach'], mach: number): number {
  if (!curve?.length) return 1;
  const c = [...curve].sort((a, b) => a[0] - b[0]);
  if (mach <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++)
    if (mach <= c[i][0]) return c[i - 1][1] + ((c[i][1] - c[i - 1][1]) * (mach - c[i - 1][0])) / (c[i][0] - c[i - 1][0]);
  return c[c.length - 1][1];
}

export interface Rig {
  /** Centre of the bore to centre of the scope, inches. */
  sightHeightIn: number;
  zeroYd: number;
}

/** Air at the range. Defaults are the standard atmosphere at sea level. */
export interface Air {
  tempF?: number | null;
  /** Station pressure (not corrected to sea level), inHg. */
  pressureInHg?: number | null;
}

export const MOA_PER_RAD = 10800 / Math.PI;
const G = 32.17405;
const STD_T = 59;
const STD_P = 29.92;

/** Standard station pressure at an altitude, inHg, for when only the altitude is known. */
export const pressureAtAltitude = (ft: number) => STD_P * (1 - 6.8754e-6 * ft) ** 5.2559;

function airOf(air: Air = {}) {
  const t = air.tempF ?? STD_T;
  const p = air.pressureInHg ?? STD_P;
  const R = t + 459.67;
  return { density: (p / STD_P) * ((STD_T + 459.67) / R), sound: 49.0223 * Math.sqrt(R) };
}

function cd(table: readonly (readonly [number, number])[], mach: number): number {
  if (mach <= table[0][0]) return table[0][1];
  const last = table[table.length - 1];
  if (mach >= last[0]) return last[1];
  let lo = 0;
  let hi = table.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (table[mid][0] <= mach) lo = mid;
    else hi = mid;
  }
  const [m0, c0] = table[lo];
  const [m1, c1] = table[hi];
  return c0 + ((c1 - c0) * (mach - m0)) / (m1 - m0);
}

interface Point {
  yd: number;
  /** Height relative to the line of sight, inches (negative is below). */
  heightIn: number;
  fps: number;
  timeS: number;
}

/** Fly the bullet at a bore angle (radians above the line of sight) and sample it at each range. */
function fly(load: BallisticLoad, rig: Rig, air: Air, bore: number, yards: readonly number[]): Point[] {
  const { density, sound } = airOf(air);
  const table = load.model === 'G7' ? G7 : G1;
  const k = (density * 2.08551e-4) / load.bc;
  const targets = yards.map((y) => y * 3).sort((a, b) => a - b);
  const out: Point[] = [];
  let x = 0;
  let y = -rig.sightHeightIn / 12;
  let vx = load.mvFps * Math.cos(bore);
  let vy = load.mvFps * Math.sin(bore);
  let t = 0;
  const acc = (ux: number, uy: number) => {
    const v = Math.hypot(ux, uy);
    const m = v / sound;
    const d = (k * cd(table, m) * v) / (load.bcByMach ? bcScaleAt(load.bcByMach, m) : 1);
    return [-d * ux, -d * uy - G] as const;
  };
  let i = 0;
  const dt = 0.0005;
  while (i < targets.length && t < 10) {
    // Runge-Kutta 4 on velocity; position from the averaged velocity.
    const [a1x, a1y] = acc(vx, vy);
    const [a2x, a2y] = acc(vx + (a1x * dt) / 2, vy + (a1y * dt) / 2);
    const [a3x, a3y] = acc(vx + (a2x * dt) / 2, vy + (a2y * dt) / 2);
    const [a4x, a4y] = acc(vx + a3x * dt, vy + a3y * dt);
    const nvx = vx + ((a1x + 2 * a2x + 2 * a3x + a4x) * dt) / 6;
    const nvy = vy + ((a1y + 2 * a2y + 2 * a3y + a4y) * dt) / 6;
    const k1x = vx;
    const k2x = vx + (a1x * dt) / 2;
    const k3x = vx + (a2x * dt) / 2;
    const k4x = vx + a3x * dt;
    const k1y = vy;
    const k2y = vy + (a1y * dt) / 2;
    const k3y = vy + (a2y * dt) / 2;
    const k4y = vy + a3y * dt;
    const nx = x + ((k1x + 2 * k2x + 2 * k3x + k4x) * dt) / 6;
    const ny = y + ((k1y + 2 * k2y + 2 * k3y + k4y) * dt) / 6;
    while (i < targets.length && nx >= targets[i]) {
      const f = (targets[i] - x) / (nx - x);
      out.push({
        yd: targets[i] / 3,
        heightIn: (y + f * (ny - y)) * 12,
        fps: Math.hypot(vx + f * (nvx - vx), vy + f * (nvy - vy)),
        timeS: t + f * dt,
      });
      i++;
    }
    x = nx;
    y = ny;
    vx = nvx;
    vy = nvy;
    t += dt;
  }
  return out;
}

/** Bore angle above the line of sight that puts this load on the aim point at the zero range. */
export function boreAngle(load: BallisticLoad, rig: Rig, air: Air = {}): number {
  const h = (a: number) => fly(load, rig, air, a, [rig.zeroYd])[0]?.heightIn ?? NaN;
  // Height at the zero range is nearly linear in the angle, so a secant search lands in a few flights.
  let a0 = 0;
  let h0 = h(a0);
  let a1 = 0.002;
  let h1 = h(a1);
  for (let n = 0; n < 20 && Number.isFinite(h1) && Math.abs(h1) > 1e-7 && h1 !== h0; n++) {
    const a2 = a1 - (h1 * (a1 - a0)) / (h1 - h0);
    a0 = a1;
    h0 = h1;
    a1 = a2;
    h1 = h(a1);
  }
  if (Number.isFinite(h1) && Math.abs(h1) < 1e-4) return a1;
  // Out of reach for the secant (a very long zero): bisect.
  let lo = 0;
  let hi = 0.02;
  for (let n = 0; n < 60; n++) {
    const mid = (lo + hi) / 2;
    if ((h(mid) || -1e9) > 0) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

export interface ComeUp {
  yd: number;
  /** Elevation to dial, MOA up. */
  moa: number;
  heightIn: number;
  fps: number;
  /** Time of flight, s. */
  timeS: number;
  /** Speed over the speed of sound in that air. */
  mach: number;
}

/** Speed of sound in this air, fps. */
export const soundFps = (air: Air = {}) => airOf(air).sound;

/**
 * Elevation to dial at each range. Pass `bore` to fly from another load's zero (the rifle not
 * re-zeroed); leave it out to use this load's own zero.
 */
export function comeUps(load: BallisticLoad, rig: Rig, yards: readonly number[], air: Air = {}, bore?: number): ComeUp[] {
  const a = bore ?? boreAngle(load, rig, air);
  return fly(load, rig, air, a, yards).map((p) => ({
    yd: p.yd,
    moa: -Math.atan(p.heightIn / (p.yd * 36)) * MOA_PER_RAD,
    heightIn: p.heightIn,
    fps: p.fps,
    timeS: p.timeS,
    mach: p.fps / airOf(air).sound,
  }));
}

/**
 * Wind drift by the lag rule (Didion): a full-value crosswind moves the bullet by the wind's speed
 * times the time it lags behind flight in a vacuum, t − range / muzzle velocity. Inches.
 */
export const windDriftIn = (c: Pick<ComeUp, 'yd' | 'timeS'>, mvFps: number, windMph: number) =>
  windMph * (5280 / 3600) * (c.timeS - (c.yd * 3) / mvFps) * 12;

export interface LoadChangeRow {
  yd: number;
  /** Predicted elevation for the load you shot, on its own zero. */
  fromPredicted: number;
  /** Predicted elevation for the new load, on the zero that will be on the rifle. */
  toPredicted: number;
  /** Predicted change from the old load to the new, MOA. */
  change: number;
  /** Your recorded dope with the old load here, if any. */
  recorded: number | null;
  /** Dial for the new load: recorded + change where recorded, else predicted. */
  dial: number;
  basis: 'recorded + change' | 'predicted';
  toFps: number;
}

export interface LoadChange {
  rows: LoadChangeRow[];
  /**
   * When the rifle is not re-zeroed: how far the new load lands from the aim point at the zero
   * range, MOA (positive is high), from ballistics alone. Barrel harmonics can move it further.
   */
  zeroShift: number | null;
}

/**
 * Guide the dial before shooting a new load. With `reZero`, the new load gets its own zero and the
 * change is the difference between the two loads' come-ups. Without it, the new load flies from the
 * old load's zero, so the change also carries the shift at the zero range. Recorded dope with the
 * old load trues the result: what the rifle and scope really did, plus the predicted difference.
 */
export function loadChange(o: {
  from: BallisticLoad;
  to: BallisticLoad;
  rig: Rig;
  yards: readonly number[];
  air?: Air;
  reZero: boolean;
  recorded?: ReadonlyMap<number, number>;
}): LoadChange {
  const air = o.air ?? {};
  const fromBore = boreAngle(o.from, o.rig, air);
  const A = comeUps(o.from, o.rig, o.yards, air, fromBore);
  const B = comeUps(o.to, o.rig, o.yards, air, o.reZero ? undefined : fromBore);
  const zeroShift = o.reZero ? null : -comeUps(o.to, o.rig, [o.rig.zeroYd], air, fromBore)[0].moa;
  const rows = A.map((a, i) => {
    const b = B[i];
    const change = b.moa - a.moa;
    const rec = o.recorded?.get(a.yd) ?? null;
    return {
      yd: a.yd,
      fromPredicted: a.moa,
      toPredicted: b.moa,
      change,
      recorded: rec,
      dial: rec != null ? rec + change : b.moa,
      basis: rec != null ? ('recorded + change' as const) : ('predicted' as const),
      toFps: b.fps,
    };
  });
  return { rows, zeroShift };
}
