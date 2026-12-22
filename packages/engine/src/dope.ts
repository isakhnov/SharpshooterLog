import { groupLabel, parseDial } from './screen.js';
import { num } from './stats.js';
import type { StringInput, Unit, XeroRead } from './types.js';

export const MOA_PER_MIL = 3.4377;

/** Convert MOA to the scope's unit. */
export const toUnit = (moa: number, u: Unit): number => (u === 'mil' ? moa / MOA_PER_MIL : moa);

/** The scope's unit from its click value text ("0.1 mil", "1/4 MOA"). */
export const unitOfClick = (click: string | null | undefined): Unit => (/mil|mrad/i.test(click || '') ? 'mil' : 'MOA');

export type DialSource = 'typed' | 'written on the screenshot' | 'carried' | 'not set';

export interface DialState {
  /** Elevation dialled, scope unit. */
  e: number | null;
  eSrc: DialSource;
  /** Where a carried value came from, such as "#4" or "the 2026-12-13 session". */
  carriedFrom: string | null;
  /** Wind hold, scope unit, left negative. Per group only. */
  w: number | null;
  wSrc: 'typed' | 'written on the screenshot' | null;
}

const has = (x: unknown) => x != null && x !== '';

/**
 * Elevation and hold for each group, in time order. Elevation: typed > written on the screenshot >
 * carried from the group before (or the rifle's last session). Wind is a hold: typed or written for
 * that group only, never carried.
 */
export function dials(
  strings: readonly { s: StringInput; reads: XeroRead[] }[],
  prior: { e: number; src: string } | null = null,
): Map<string, DialState> {
  // A group with no time (typed without one, no readings) goes after the timed ones, in the order it was
  // added: it was shot last as far as we know, so it must not carry its dial back to earlier groups.
  const ord = strings
    .map((x, i) => ({ x, i, t: x.s.t ?? (x.reads.length ? x.reads[x.reads.length - 1].t : null) ?? Infinity }))
    .sort((a, b) => a.t - b.t || a.i - b.i)
    .map((o) => o.x);
  const out = new Map<string, DialState>();
  let cur: { e: number; from: string } | null = prior ? { e: prior.e, from: prior.src } : null;
  let prev: StringInput | null = null;
  for (const { s } of ord) {
    const o = s.overrides || {};
    const pd = s.rE != null || s.rW != null ? { e: s.rE ?? null, w: s.rW ?? null } : parseDial(s.hand);
    let st: DialState;
    if (has(o.dialE)) st = { e: +(o.dialE as number), eSrc: 'typed', carriedFrom: null, w: null, wSrc: null };
    else if (pd.e != null) st = { e: pd.e, eSrc: 'written on the screenshot', carriedFrom: null, w: null, wSrc: null };
    else if (cur) st = { e: cur.e, eSrc: 'carried', carriedFrom: prev ? groupLabel(prev) || prev.name || prev.id : cur.from, w: null, wSrc: null };
    else st = { e: null, eSrc: 'not set', carriedFrom: null, w: null, wSrc: null };
    if (has(o.dialW)) {
      st.w = +(o.dialW as number);
      st.wSrc = 'typed';
    } else if (pd.w != null) {
      st.w = pd.w;
      st.wSrc = 'written on the screenshot';
    }
    out.set(s.id, st);
    if (st.e != null) cur = { e: st.e, from: '' };
    prev = s;
  }
  return out;
}

export interface GroupDope {
  /** Elevation that would have centred the group, scope unit. */
  elevation: number;
  /** Standard error of that value from the group's vertical SD and shot count, scope unit. */
  se: number | null;
  /** Wind hold that would have centred the group, when the hold used is known. Not dope. */
  holdToCentre: number | null;
  /** Group centre relative to the aim point, scope unit. */
  centreUp: number;
  centreRight: number | null;
}

/**
 * True the elevation dope from one group: dialled minus the group's vertical centre. Assumes the aim
 * was held at centre vertically.
 */
export function groupDope(s: StringInput, dial: DialState, shots: number, unit: Unit): GroupDope | null {
  const cy = num(s.panel.y);
  if (dial.e == null || cy == null) return null;
  const cx = num(s.panel.x);
  const ysd = num(s.panel.ysd);
  const n = shots || 5;
  return {
    elevation: dial.e - toUnit(cy, unit),
    se: ysd != null && n > 1 ? toUnit(ysd, unit) / Math.sqrt(n) : null,
    holdToCentre: dial.w != null && cx != null ? dial.w - toUnit(cx, unit) : null,
    centreUp: toUnit(cy, unit),
    centreRight: cx != null ? toUnit(cx, unit) : null,
  };
}

/** Mean dope of several groups at one distance, with the standard error from their spread. */
export function combineDope(values: readonly number[]): { mean: number; se: number | null; n: number } | null {
  if (!values.length) return null;
  const m = values.reduce((a, x) => a + x, 0) / values.length;
  if (values.length < 2) return { mean: m, se: null, n: 1 };
  const s = Math.sqrt(values.reduce((a, x) => a + (x - m) ** 2, 0) / (values.length - 1));
  return { mean: m, se: s / Math.sqrt(values.length), n: values.length };
}
