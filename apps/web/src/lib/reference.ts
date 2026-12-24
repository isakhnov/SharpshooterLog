// Building a rifle's reference dope tables. Every table hangs from the zero: the zero load at its
// zero range. The zero load is fitted to this rifle's hits on that zero (and to a Hornady export for
// its drag, if one is imported); every other load is worked out from its own bullet data, flown
// from the same zero, at a velocity scaled by what the zero load showed this barrel does.
import {
  DRAG_SD,
  ENGINE_VERSION,
  MATCHED_DRAG_SD,
  REF_WINDS,
  combineDope,
  fitDragTo,
  fitZeroLoad,
  otherVelocity,
  pressureAtAltitude,
  referenceTable,
  type Hit,
} from '@sharpshooterlog/engine';
import { suppressorDiffersFromZero, zeroAt, zeroKey, type Rifle } from '@sharpshooterlog/model';
import { OWNER, newId, now } from '../store/db';
import type { Ammo, DopeCard, LocalSession, RefTable, SessionDerived } from '../store/types';
import { ballisticOf, muzzleVelocity, recKey, recordedDope, toMoa } from './dope';

/** The baseline air for reference tables, unless rebuilt with other values. */
export const BASELINE = { tempF: 50, altitudeFt: 100 };

export const airNote = (a: RefTable['air']) => `Baseline ${a.tempF}°F, ${a.altitudeFt} ft (${a.pressureInHg.toFixed(2)} inHg station)`;

/** The zero load's hits on the rifle's current zero: one per session and range, each in its own air. */
export function zeroHits(rifle: Rifle, sessions: LocalSession[], derived: SessionDerived[]): (Hit & { date: string })[] {
  const z = rifle.zero;
  if (!z?.ammoId) return [];
  const zk = zeroKey(z);
  const out: (Hit & { date: string })[] = [];
  for (const s of sessions) {
    if (s.rifleId !== rifle.id || zeroKey(zeroAt(rifle, s.date)) !== zk || suppressorDiffersFromZero(rifle, s.suppressorId)) continue;
    const d = derived.find((x) => x.sessionId === s.id);
    if (!d?.unit) continue;
    const v = d.groups.filter((g) => g.ammoId === z.ammoId && g.elevation != null).map((g) => toMoa(g.elevation as number, d.unit));
    const c = combineDope(v);
    if (!c) continue;
    const c0 = s.conditions;
    const p = c0.pressureInHg ?? (c0.altitudeFt != null ? pressureAtAltitude(c0.altitudeFt) : null);
    out.push({ yd: s.distanceYd, moa: c.mean, se: c.se, date: s.date, air: { tempF: c0.tempF ?? null, pressureInHg: p } });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** The latest Hornady (or other) export stored for this rifle and load. */
export const importedFor = (cards: DopeCard[], rifleId: string, ammoId: string) =>
  cards.filter((c) => c.rifleId === rifleId && c.ammoId === ammoId && c.source === 'imported').sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0] ?? null;

/** What a table needs that the rifle or load doesn't have yet, in plain words. */
export function missingFor(rifle: Rifle, ammo: Ammo[]): string[] {
  const m: string[] = [];
  if (!rifle.zero) m.push('The rifle has no zero recorded.');
  else if (!rifle.zero.ammoId) m.push('The zero has no load set: set the load it was zeroed with on the rifle.');
  if (rifle.sightHeightIn == null) m.push('The rifle has no sight height.');
  const z = ammo.find((a) => a.id === rifle.zero?.ammoId);
  if (z && !z.g7 && !z.g1) m.push(`${z.name} has no BC.`);
  return m;
}

/** A load's drag matched to its Hornady table, if one is imported for this rifle. */
function hornadyCurve(cards: DopeCard[], rifleId: string, ammoId: string, base: { bc: number; model: 'G1' | 'G7' }) {
  const hc = importedFor(cards, rifleId, ammoId);
  if (!hc) return null;
  const f = fitDragTo(
    { ...base, mvFps: hc.inputs.mvFps },
    { sightHeightIn: hc.inputs.sightHeightIn, zeroYd: hc.inputs.zeroYd },
    { tempF: hc.inputs.tempF, pressureInHg: hc.inputs.pressureInHg },
    hc.rows,
  );
  return f.bcByMach ? { curve: f.bcByMach, rms: f.rms, card: hc } : null;
}

export function buildReference(o: {
  rifle: Rifle;
  ammo: Ammo[];
  ammoId: string;
  sessions: LocalSession[];
  derived: SessionDerived[];
  cards: DopeCard[];
  air: { tempF: number; altitudeFt: number };
}): RefTable | { error: string } {
  const { rifle } = o;
  const miss = missingFor(rifle, o.ammo);
  if (miss.length) return { error: miss.join(' ') };
  const z = rifle.zero!;
  const za = o.ammo.find((a) => a.id === z.ammoId)!;
  const start = muzzleVelocity(rifle, za, o.sessions, o.derived);
  if (!start) return { error: `${za.name} has no muzzle velocity: shoot it over the Xero, or enter the maker's figure.` };
  const base = ballisticOf(za, start.fps)!;
  const rig = { sightHeightIn: rifle.sightHeightIn!, zeroYd: z.distanceYd };
  const air = { tempF: o.air.tempF, pressureInHg: pressureAtAltitude(o.air.altitudeFt) };

  // Drag from Hornady's table, when there is one: flown as Hornady flew it.
  const hz = hornadyCurve(o.cards, rifle.id, za.id, base);
  const curve = hz?.curve ?? null;
  const dragRms = hz?.rms ?? null;
  const hc = hz?.card ?? null;
  const zl = { ...base, bcByMach: curve };
  const hits = zeroHits(rifle, o.sessions, o.derived);
  const fit = fitZeroLoad(zl, rig, air, hits, { mvMeasured: start.measured, dragSd: curve ? MATCHED_DRAG_SD : DRAG_SD });

  const isZero = o.ammoId === za.id;
  let other = null;
  let how = start.source;
  let offset: number | null = null;
  let offsetHow: string | null = null;
  if (!isZero) {
    const ta = o.ammo.find((a) => a.id === o.ammoId);
    if (!ta) return { error: 'Load not found.' };
    if (!ta.g7 && !ta.g1) return { error: `${ta.name} has no BC.` };
    const mv = muzzleVelocity(rifle, ta, o.sessions, o.derived);
    const v = otherVelocity({
      measuredFps: mv?.measured ? mv.fps : null,
      makerFps: ta.velocityFps ?? null,
      zeroMakerFps: za.velocityFps ?? null,
      zeroStartFps: start.fps,
      zeroFittedFps: fit.mvFps,
    });
    if (!v) return { error: `${ta.name} has no muzzle velocity.` };
    const ob = ballisticOf(ta, v.fps)!;
    const oh = hornadyCurve(o.cards, rifle.id, ta.id, ob);
    other = { ...ob, bcByMach: oh?.curve ?? null };
    how = v.how + (oh ? `; drag matched to its Hornady table (within ${oh.rms?.toFixed(2)} MOA)` : '');
    // Where it lands at the zero range on this zero, if shot there: the dial that centred it.
    const rec = recordedDope(rifle, o.sessions, o.derived).get(recKey(zeroKey(z), ta.id, z.distanceYd));
    if (rec) {
      offset = rec.moa;
      offsetHow = `measured at ${z.distanceYd} yd on this zero (${rec.groups} group${rec.groups > 1 ? 's' : ''})`;
    }
  } else if (fit.mvHits) how = `fitted to ${fit.mvHits} hit${fit.mvHits > 1 ? 's' : ''}, from ${start.fps} fps (${start.source})`;
  else if (start.measured) how = `${start.source}, kept as measured`;
  const t = referenceTable({ zeroLoad: zl, fit, rig, air, other, hits, winds: REF_WINDS, offsetMoa: offset });
  const a = { ...o.air, pressureInHg: Math.round(air.pressureInHg * 100) / 100 };
  return {
    id: newId('ref'),
    ownerId: OWNER,
    rifleId: rifle.id,
    zeroKey: zeroKey(z),
    ammoId: o.ammoId,
    zeroLoad: isZero,
    air: a,
    note: airNote(a),
    sightHeightIn: rig.sightHeightIn,
    zeroYd: rig.zeroYd,
    winds: REF_WINDS,
    rows: t.rows,
    fit: { ...fit, dragCurve: curve, startFps: start.fps, startSource: start.source, bc: base.bc, model: base.model, dragFrom: hc ? `Hornady export of ${hc.updatedAt.slice(0, 10)}` : null, dragRms },
    flown: { mvFps: t.flown.mvFps, bc: Math.round(t.flown.bc * 10000) / 10000, model: t.flown.model, how },
    zeroShift: t.zeroShift,
    zeroShiftHow: isZero ? null : (offsetHow ?? 'from ballistics alone: shoot it at the zero range to measure it'),
    hits: hits.map((h) => ({ yd: h.yd, moa: Math.round(h.moa * 1000) / 1000, se: h.se ?? null, date: h.date })),
    engineVersion: ENGINE_VERSION,
    createdAt: now(),
    updatedAt: now(),
  };
}

/** Whether the hits have changed since a table was built. */
export const hitsChanged = (t: RefTable, hits: { yd: number; moa: number; date: string }[]) =>
  JSON.stringify(t.hits.map((h) => [h.yd, h.date, h.moa])) !== JSON.stringify(hits.map((h) => [h.yd, h.date, Math.round(h.moa * 1000) / 1000]));
