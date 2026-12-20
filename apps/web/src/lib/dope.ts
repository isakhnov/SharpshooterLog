// Recorded dope per rifle, zero and load, stored dope cards, and the guide for changing load.
// Every figure here comes from recorded groups, a stored card or the engine's trajectory.
import { MOA_PER_MIL, combineDope, comeUps, type BallisticLoad, type Unit } from '@sharpshooterlog/engine';
import { suppressorDiffersFromZero, type Ammo, type Rifle } from '@sharpshooterlog/model';
import type { DopeCard, LocalSession, SessionDerived } from '../store/types';

export const toMoa = (x: number, u: Unit | null) => (u === 'mil' ? x * MOA_PER_MIL : x);
export const fromMoa = (x: number, u: Unit | null) => (u === 'mil' ? x / MOA_PER_MIL : x);

export interface Recorded {
  /** MOA up. */
  moa: number;
  /** Standard error of the mean, MOA (null for one group). */
  se: number | null;
  groups: number;
}

/**
 * Recorded elevation for one rifle, by zero, load and distance, in MOA. Groups shot with a different
 * suppressor from the zero are left out.
 */
export function recordedDope(rifle: Rifle, sessions: LocalSession[], derived: SessionDerived[]): Map<string, Recorded> {
  const vals = new Map<string, number[]>();
  for (const s of sessions) {
    if (s.rifleId !== rifle.id || suppressorDiffersFromZero(rifle, s.suppressorId)) continue;
    const d = derived.find((x) => x.sessionId === s.id);
    if (!d?.unit) continue;
    for (const g of d.groups) {
      if (g.elevation == null || !g.ammoId) continue;
      const k = recKey(d.zeroKey, g.ammoId, s.distanceYd);
      vals.set(k, [...(vals.get(k) ?? []), toMoa(g.elevation, d.unit)]);
    }
  }
  const out = new Map<string, Recorded>();
  for (const [k, v] of vals) {
    const c = combineDope(v)!;
    out.set(k, { moa: c.mean, se: c.se, groups: c.n });
  }
  return out;
}

export const recKey = (zeroKey: string, ammoId: string, yd: number) => `${zeroKey}|${ammoId}|${yd}`;

/** Muzzle velocity of a load in this rifle: measured by the Xero if it has been shot here, else the maker's. */
export function muzzleVelocity(rifle: Rifle, ammo: Ammo, sessions: LocalSession[], derived: SessionDerived[]) {
  let sum = 0;
  let n = 0;
  for (const s of sessions) {
    if (s.rifleId !== rifle.id) continue;
    for (const g of derived.find((x) => x.sessionId === s.id)?.groups ?? [])
      if (g.ammoId === ammo.id && g.vm != null && g.nv > 0) {
        sum += g.vm * g.nv;
        n += g.nv;
      }
  }
  if (n >= 3) return { fps: Math.round(sum / n), source: `measured, ${n} readings in this rifle`, measured: true };
  if (ammo.velocityFps)
    return {
      fps: ammo.velocityFps,
      source: `maker's figure${ammo.testBarrelIn ? `, ${ammo.testBarrelIn}" test barrel` : ''}`,
      measured: false,
    };
  return null;
}

export function ballisticOf(ammo: Ammo, mvFps: number): BallisticLoad | null {
  if (ammo.g7) return { bc: ammo.g7, model: 'G7', mvFps };
  if (ammo.g1) return { bc: ammo.g1, model: 'G1', mvFps };
  return null;
}

export const CARD_YARDS = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];

/** Work out a card once, to be stored and reused. */
export function calculateCard(o: {
  ammo: Ammo;
  mv: { fps: number; source: string };
  sightHeightIn: number;
  zeroYd: number;
  tempF?: number | null;
  pressureInHg?: number | null;
}): Pick<DopeCard, 'rows' | 'inputs'> | null {
  const load = ballisticOf(o.ammo, o.mv.fps);
  if (!load) return null;
  const rig = { sightHeightIn: o.sightHeightIn, zeroYd: o.zeroYd };
  const air = { tempF: o.tempF ?? null, pressureInHg: o.pressureInHg ?? null };
  return {
    rows: comeUps(load, rig, CARD_YARDS, air).map((c) => ({ yd: c.yd, moa: c.moa })),
    inputs: {
      mvFps: o.mv.fps,
      mvSource: o.mv.source,
      bc: load.bc,
      model: load.model,
      sightHeightIn: o.sightHeightIn,
      zeroYd: o.zeroYd,
      tempF: air.tempF,
      pressureInHg: air.pressureInHg,
    },
  };
}

/** A card's value at a range, interpolated between its rows. */
export function cardAt(card: Pick<DopeCard, 'rows'>, yd: number): number | null {
  const r = card.rows;
  if (!r.length || yd < r[0].yd || yd > r[r.length - 1].yd) return null;
  for (let i = 0; i < r.length; i++) {
    if (r[i].yd === yd) return r[i].moa;
    if (r[i].yd > yd) {
      const a = r[i - 1];
      const b = r[i];
      return a.moa + ((b.moa - a.moa) * (yd - a.yd)) / (b.yd - a.yd);
    }
  }
  return null;
}

export type ZeroPlan =
  /** Zero the rifle with the new load first. */
  | { kind: 're-zero' }
  /** Keep the zero; one group with the new load at the zero range, centre in MOA (up +). */
  | { kind: 'checked'; centreUp: number }
  /** Keep the zero without checking it. */
  | { kind: 'unchecked'; ballisticShift: number };

export interface GuideRow {
  yd: number;
  dial: number;
  /** One standard error, MOA. */
  pm: number;
  basis: 'recorded with this load' | 'card trued by this load' | 'card trued by the old load' | 'card only';
  /** Inside the 1 MOA goal at about two standard errors, and nothing unknown at the zero. */
  withinGoal: boolean;
}

/**
 * The dial for the new load at each range.
 *  - Recorded with the new load on this zero: used as it is, no calculation.
 *  - Else the new load's card, trued: scaled by recorded ÷ card where this load has records, else
 *    where the old load has (the old load's record against its own card).
 *  - Else the new load's card alone.
 * Then the zero: re-zeroed needs nothing more; a checked zero subtracts the measured centre; an
 * unchecked zero carries the ballistic shift and is never counted as inside the goal.
 * `mvSpread` is the change in the new load's card for its muzzle velocity uncertainty, by range.
 */
export function guide(o: {
  yards: number[];
  recordedTo: (yd: number) => Recorded | null;
  recordedFrom: (yd: number) => Recorded | null;
  cardTo: (yd: number) => number | null;
  cardFrom: (yd: number) => number | null;
  mvSpread: (yd: number) => number;
  zero: ZeroPlan;
}): GuideRow[] {
  // Truing factors from every range with a record (beyond 200 yd, where small numbers would swamp it).
  const factor = (rec: (yd: number) => Recorded | null, card: (yd: number) => number | null) => {
    const ks: { k: number; se: number; yd: number }[] = [];
    for (const yd of o.yards) {
      const r = rec(yd);
      const c = card(yd);
      if (r && c != null && yd > 200 && c > 0) ks.push({ k: r.moa / c, se: (r.se ?? 0.25) / c, yd });
    }
    return ks;
  };
  const kTo = factor(o.recordedTo, o.cardTo);
  const kFrom = factor(o.recordedFrom, o.cardFrom);
  const nearest = (ks: typeof kTo, yd: number) => ks.slice().sort((a, b) => Math.abs(a.yd - yd) - Math.abs(b.yd - yd))[0];
  const out: GuideRow[] = [];
  for (const yd of o.yards) {
    const rt = o.recordedTo(yd);
    const ct = o.cardTo(yd);
    let dial: number;
    let pm: number;
    let basis: GuideRow['basis'];
    if (rt) {
      dial = rt.moa;
      pm = rt.se ?? 0.25;
      basis = 'recorded with this load';
    } else if (ct != null && (kTo.length || kFrom.length)) {
      const own = kTo.length > 0;
      const k = nearest(own ? kTo : kFrom, yd);
      dial = ct * k.k;
      // The record's spread scaled to this range, the new load's speed (when trued by the other
      // load), and a little for distance from the trued range.
      const far = (Math.abs(yd - k.yd) / 1000) * 0.03 * ct;
      pm = Math.hypot(k.se * ct, own ? 0 : o.mvSpread(yd), far);
      basis = own ? 'card trued by this load' : 'card trued by the old load';
    } else if (ct != null) {
      dial = ct;
      // Without any record the card's absolute error is unknown (scope, air, sight height).
      pm = Math.hypot(o.mvSpread(yd), 0.05 * ct);
      basis = 'card only';
    } else continue;
    // A recorded value with the new load already sits on the zero it was shot on.
    if (basis === 'recorded with this load' || basis === 'card trued by this load') {
      /* nothing */
    } else if (o.zero.kind === 'checked') dial -= o.zero.centreUp;
    else if (o.zero.kind === 'unchecked') dial -= o.zero.ballisticShift;
    const unknownZero = o.zero.kind === 'unchecked' && basis !== 'recorded with this load' && basis !== 'card trued by this load';
    out.push({ yd, dial, pm, basis, withinGoal: !unknownZero && 2 * pm <= 1 });
  }
  return out;
}
