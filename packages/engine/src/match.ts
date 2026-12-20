import { groupIndex } from './screen.js';
import { corr, lowerMedian } from './stats.js';
import { clusters } from './xero.js';
import type { BlankInput, StringInput, XeroRead } from './types.js';

const lastT = (g: readonly XeroRead[]) => g[g.length - 1].t;

/**
 * Order-preserving assignment of screenshots to chrono groups, scored on times and on the group
 * numbers written on the screenshots (which may start above 1 and have gaps).
 * Returns, per screenshot in `rest`, the index into `C` or null.
 */
export function matchStrings(rest: readonly StringInput[], C: readonly XeroRead[][]): (number | null)[] {
  const N = C.length;
  const I = rest.map(groupIndex);
  const t1s = C.map(lastT).filter((x): x is number => x != null);
  const gaps = t1s.slice(1).map((x, i) => x - t1s[i]);
  const gap = gaps.length ? (lowerMedian(gaps) as number) : 600;
  // Untimed screenshots with a number are placed by the nearest numbered, timed one.
  const key = rest.map((s, i) => {
    if (s.t != null) return s.t;
    const Ii = I[i];
    if (Ii != null) {
      let best: number | null = null;
      rest.forEach((r, k) => {
        const Ik = I[k];
        if (r.t != null && Ik != null && (best == null || Math.abs(Ik - Ii) < Math.abs((I[best] as number) - Ii))) best = k;
      });
      if (best != null) return (rest[best].t as number) + (Ii - (I[best] as number)) * gap;
    }
    return -1e9 + i;
  });
  const ord = rest.map((_, i) => i).sort((a, b) => key[a] - key[b] || (I[a] ?? 0) - (I[b] ?? 0) || a - b);
  const Mn = ord.length;
  const known = I.filter((x): x is number => x != null);
  const minI = known.length ? Math.min(...known) : 0;
  const cost = (i: number, j: number, o: number | null) => {
    const s = rest[i];
    let c = 0;
    const t0 = C[j][0].t;
    const t1 = lastT(C[j]);
    if (s.t != null && t0 != null) {
      if (s.t < t0 - 120) c += 20;
      c += Math.abs(s.t - (t1 as number)) / 300;
    }
    const Ii = I[i];
    if (o != null && Ii != null && j !== Ii - minI + o) c += 3;
    return c;
  };
  let best: { c: number; map: (number | null)[] | null } = { c: 1e18, map: null };
  const offsets: (number | null)[] = known.length ? [...Array(N).keys()] : [null];
  for (const o of offsets) {
    const memo = new Map<number, number>();
    const F = (k: number, j: number): number => {
      if (k === Mn) return 0;
      if (j === N) return 10 * (Mn - k);
      const id = k * 1000 + j;
      const hit = memo.get(id);
      if (hit !== undefined) return hit;
      const v = Math.min(F(k, j + 1), cost(ord[k], j, o) + F(k + 1, j + 1), 10 + F(k + 1, j));
      memo.set(id, v);
      return v;
    };
    const tot = F(0, 0) + (o ?? 0) * 1e-6;
    if (tot < best.c) {
      const map: (number | null)[] = Array(rest.length).fill(null);
      let k = 0;
      let j = 0;
      while (k < Mn && j < N) {
        const here = F(k, j);
        if (Math.abs(here - (cost(ord[k], j, o) + F(k + 1, j + 1))) < 1e-9) {
          map[ord[k]] = j;
          k++;
          j++;
        } else if (Math.abs(here - F(k, j + 1)) < 1e-9) j++;
        else k++;
      }
      best = { c: tot, map };
    }
  }
  return best.map as (number | null)[];
}

export interface ChronoCluster {
  /** First reading's time, or its shot number when untimed. */
  key: number;
  t0: string;
  t1: string;
  reads: XeroRead[];
}

export interface Blank extends BlankInput {
  key: number | null;
  /** Time of the last reading, seconds since midnight. */
  t: number | null;
  reads: XeroRead[];
}

export interface Assignment {
  /** Strings in time order (untimed first), each with its chrono readings. */
  strings: { s: StringInput; reads: XeroRead[] }[];
  clusters: ChronoCluster[];
  /** Chrono groups of 3 or more readings with no screenshot, plus manual placeholders. */
  blanks: Blank[];
  /** Stray readings in groups of fewer than 3. */
  extra: XeroRead[];
  /** Pins that no longer point at a free chrono group, by string id. */
  droppedPins: string[];
  how: string;
}

/** Line Xero readings up with screenshot strings. Pins first, then matchStrings. */
export function assign(strings: readonly StringInput[], reads: readonly XeroRead[], oldBlanks: readonly BlankInput[] = []): Assignment {
  const strs = strings.slice().sort((a, b) => (a.t ?? 0) - (b.t ?? 0));
  const res = strs.map((s) => ({ s, reads: [] as XeroRead[] }));
  const manual: Blank[] = oldBlanks.filter((b) => b.manual).map((b) => ({ ...b, key: b.key ?? null, t: null, reads: [] }));
  if (!reads.length || !strs.length)
    return { strings: res, clusters: [], blanks: manual, extra: [], droppedPins: [], how: '' };
  const all = reads.slice().sort((a, b) => (a.t ?? 0) - (b.t ?? 0));
  const groups = clusters(all);
  const clu: ChronoCluster[] = groups.map((g) => ({ key: g[0].t ?? g[0].n, t0: g[0].tt, t1: g[g.length - 1].tt, reads: g }));
  const free = new Set(groups);
  const droppedPins: string[] = [];
  res.forEach((r) => {
    const pin = r.s.overrides?.pin;
    if (pin == null) return;
    const c = clu.find((c) => c.key === pin);
    if (c && free.has(c.reads)) {
      r.reads = c.reads;
      free.delete(c.reads);
    } else droppedPins.push(r.s.id);
  });
  const rest = res.filter((r) => !r.reads.length);
  const C = [...free];
  if (rest.length && C.length) {
    const M = matchStrings(
      rest.map((r) => r.s),
      C,
    );
    M.forEach((j, i) => {
      if (j != null) {
        rest[i].reads = C[j];
        free.delete(C[j]);
      }
    });
  }
  const left = [...free].filter((g) => g.length >= 3).length;
  const useIdx = strs.filter((s) => groupIndex(s) != null).length >= 1;
  const how =
    (groups.length === strs.length
      ? 'split at the pauses between strings'
      : `matched by ${useIdx ? 'the group numbers on the screenshots and ' : ''}time`) +
    (left ? `; ${left} chrono group(s) have no screenshot` : '');
  const blanks: Blank[] = [];
  const extra: XeroRead[] = [];
  for (const g of free) {
    if (g.length >= 3) {
      const key = g[0].t ?? g[0].n;
      const o = oldBlanks.find((b) => b.key === key);
      blanks.push({ ...(o || {}), id: o?.id ?? `blank-${key}`, key, t: g[g.length - 1].t, reads: g });
    } else extra.push(...g);
  }
  return { strings: res, clusters: clu, blanks: [...blanks, ...manual], extra, droppedPins, how };
}

export interface MatchCandidate {
  /** For each reading, the index of the hole it belongs to. */
  map: number[];
  r: number | null;
  why: string;
}

/**
 * When the Xero has fewer readings than holes, list the ways readings can sit on holes. A long pause
 * marks where a shot was missed; otherwise the miss is at an end and the match with the highest
 * velocity-height correlation comes first.
 */
export function candidates(holes: readonly { y: number }[], reads: readonly XeroRead[]): MatchCandidate[] {
  const H = holes.length;
  const R = reads.length;
  if (R >= H)
    return [{ map: reads.slice(0, H).map((_, i) => i), why: R > H ? 'more readings than holes; first ' + H + ' used' : 'one reading per hole', r: null }];
  if (!R) return [{ map: [], why: 'no readings', r: null }];
  const ts = reads.map((r) => r.t);
  const gaps: (number | null)[] = [];
  for (let i = 1; i < R; i++) {
    const a = ts[i];
    const b = ts[i - 1];
    gaps.push(a != null && b != null ? a - b : null);
  }
  const gs = gaps.filter((g): g is number => g != null);
  const med = gs.length ? (lowerMedian(gs) as number) : null;
  const big = gaps.map((g) => g != null && !!med && g > 1.7 * med);
  const res: number[][] = [];
  const pick = (st: number, need: number, acc: number[]) => {
    if (!need) {
      res.push(acc.slice());
      return;
    }
    for (let i = st; i <= H - need; i++) {
      acc.push(i);
      pick(i + 1, need - 1, acc);
      acc.pop();
    }
  };
  pick(0, R, []);
  const ok = res.filter((m) => {
    for (let i = 1; i < R; i++) {
      const sk = m[i] - m[i - 1] - 1;
      if (sk > 0 && !big[i - 1]) return false;
      if (!sk && big[i - 1]) return false;
    }
    return true;
  });
  const list: MatchCandidate[] = (ok.length ? ok : res).map((m) => ({
    map: m,
    r: R > 2 ? corr(m.map((_, i) => reads[i].v), m.map((h) => holes[h].y)) : null,
    why: '',
  }));
  list.sort((a, b) => (b.r ?? -2) - (a.r ?? -2));
  const gt = med ? `intervals ${gs.map((g) => g + ' s').join(', ')}` : 'no times';
  list.forEach((c) => (c.why = big.some(Boolean) ? `placed by a long gap (${gt})` : `even gaps (${gt}): miss at an end; kept highest r`));
  return list;
}
