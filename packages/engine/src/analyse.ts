import { candidates, type MatchCandidate } from './match.js';
import { simulateGroups, type GroupSizeDistribution } from './montecarlo.js';
import { corr, mean, num, sd, spread } from './stats.js';
import type { StringInput, XeroRead } from './types.js';

export type ShotFlag = 'warm' | 'flyer';

export interface ShotResult {
  n: number;
  x: number;
  y: number;
  /** Offsets from the group centre, MOA. */
  dx: number;
  dy: number;
  read: XeroRead | null;
  /** Velocity minus the string mean, fps. */
  dv: number | null;
  /** The reading was placed on this hole by inference (the Xero missed a shot). */
  inferred: boolean;
  /** The Xero has no reading for this hole. */
  missed: boolean;
  /** Rank by speed in the group, 1 = fastest. */
  speedRank: number | null;
  flags: ShotFlag[];
  /** Height left after removing the velocity effect, MOA. */
  residual: number | null;
}

export interface StringResult {
  s: StringInput;
  reads: XeroRead[];
  candidates: MatchCandidate[];
  matchIdx: number;
  holes: ShotResult[];
  /** Readings used (at most one per hole). */
  nv: number;
  vm: number;
  vsd: number;
  ves: number;
  /** Horizontal and vertical SD and size, MOA (from the ShotMarker panel when printed). */
  h: number;
  v: number;
  size: number;
  /** Vertical not explained by velocity in this string, MOA. */
  other: number;
}

export interface SessionStats {
  ready: boolean;
  strings: StringResult[];
  /** Shots with a velocity reading. */
  n: number;
  hAvg: number;
  vAvg: number;
  hRms: number;
  distanceYd: number;
  /** Ballistic estimate, from muzzle and downrange velocity. */
  tof?: number;
  drop?: number;
  /** MOA of height per fps, from ballistics. */
  kb?: number;
  sm?: number;
  ssd?: number;
  ses?: number;
  warm?: ShotResult[];
  flyers?: ShotResult[];
  clean?: number[];
  cm?: number;
  csd?: number;
  ces?: number;
  /** Velocity–height correlation and its 95% range. */
  r?: number;
  r2?: number;
  rLo?: number;
  rHi?: number;
  /** Measured MOA of height per fps. */
  k?: number;
  df?: number;
  sy?: number;
  sv?: number;
  /** Pooled vertical not from velocity, MOA. */
  other?: number;
  /** Slope and non-velocity vertical used for predictions, and where the slope came from. */
  kUse?: number;
  kSrc?: 'measured slope' | 'ballistic estimate';
  oUse?: number;
}

export interface AnalyseOptions {
  distanceYd?: number | null;
  vDownrange?: number | null;
  inclinationDeg?: number | null;
}

/** Per-string and session statistics: velocities matched to holes, flags, slope and its split. */
export function analyse(assigned: readonly { s: StringInput; reads: XeroRead[] }[], opt: AnalyseOptions = {}): SessionStats {
  const strs: StringResult[] = assigned.map(({ s, reads }) => {
    const cands = candidates(s.holes, reads);
    const matchIdx = Math.min(s.overrides?.matchIdx || 0, cands.length - 1);
    const m = cands[matchIdx].map;
    const cy = mean(s.holes.map((h) => h.y));
    const cx = mean(s.holes.map((h) => h.x));
    const holes: ShotResult[] = s.holes.map((h) => ({
      n: h.n,
      x: h.x,
      y: h.y,
      dy: h.y - cy,
      dx: h.x - cx,
      read: null,
      dv: null,
      inferred: false,
      missed: false,
      speedRank: null,
      flags: [],
      residual: null,
    }));
    m.forEach((hi, ri) => (holes[hi].read = reads[ri]));
    const vs = reads.slice(0, holes.length).map((r) => r.v);
    const vm = vs.length ? mean(vs) : NaN;
    holes.forEach((h) => {
      if (h.read) h.dv = h.read.v - vm;
    });
    if (reads.length && reads.length < holes.length)
      holes.forEach((h) => {
        if (!h.read) h.missed = true;
        else if (cands.length > 1) h.inferred = true;
      });
    holes.forEach((h) => {
      if (h.read) h.speedRank = 1 + holes.filter((o) => o.read && o.read.v > (h.read as XeroRead).v).length;
    });
    return {
      s,
      reads,
      candidates: cands,
      matchIdx,
      holes,
      nv: vs.length,
      vm,
      vsd: sd(vs),
      ves: vs.length ? Math.max(...vs) - Math.min(...vs) : NaN,
      h: num(s.panel.xsd) ?? sd(holes.map((h) => h.x)),
      v: num(s.panel.ysd) ?? sd(holes.map((h) => h.y)),
      size: num(s.panel.size) ?? spread(holes),
      other: NaN,
    };
  });

  const shots: { s: StringResult; h: ShotResult }[] = [];
  strs.forEach((s) => s.holes.forEach((h) => h.read && shots.push({ s, h })));
  const all = shots.map((o) => (o.h.read as XeroRead).v);
  const n = shots.length;
  const D = opt.distanceYd || 600;
  const A: SessionStats = {
    ready: false,
    strings: strs,
    n,
    hAvg: mean(strs.map((s) => s.h).filter(Number.isFinite)),
    vAvg: mean(strs.map((s) => s.v).filter(Number.isFinite)),
    hRms: Math.sqrt(mean(strs.map((s) => s.h ** 2).filter(Number.isFinite))),
    distanceYd: D,
  };
  const v0 = n ? mean(all) : null;
  const vd = opt.vDownrange;
  if (v0 && vd && vd > 0 && vd < v0) {
    const Dft = D * 3;
    A.tof = (Dft * (v0 / vd - 1)) / (v0 * Math.log(v0 / vd));
    A.drop = ((0.5 * 32.174 * A.tof ** 2 * 12) / ((D / 100) * 1.0472)) * Math.cos(((opt.inclinationDeg || 0) * Math.PI) / 180);
    A.kb = (2 * A.drop) / v0;
  }
  if (n < 3) return A;

  A.ready = true;
  A.sm = mean(all);
  A.ssd = sd(all);
  A.ses = Math.max(...all) - Math.min(...all);
  const sm = A.sm;
  const ssd = A.ssd;
  const v = (o: { h: ShotResult }) => (o.h.read as XeroRead).v;
  const ord = shots.slice().sort((a, b) => ((a.h.read as XeroRead).t ?? 0) - ((b.h.read as XeroRead).t ?? 0));
  A.warm = [];
  for (const o of ord.slice(0, 2)) {
    if (v(o) < sm - 1.5 * ssd) {
      A.warm.push(o.h);
      o.h.flags.push('warm');
    } else break;
  }
  const flyers = shots.filter((o) => !o.h.flags.length && Math.abs(v(o) - o.s.vm) > 2 * ssd);
  flyers.forEach((o) => o.h.flags.push('flyer'));
  A.flyers = flyers.map((o) => o.h);
  A.clean = shots.filter((o) => !o.h.flags.length).map(v);
  A.cm = mean(A.clean);
  A.csd = sd(A.clean);
  A.ces = Math.max(...A.clean) - Math.min(...A.clean);
  const X = shots.map((o) => o.h.dv as number);
  const Y = shots.map((o) => o.h.dy);
  const r = corr(X, Y);
  A.r = r;
  A.r2 = r * r;
  const k = X.reduce((a, x, i) => a + x * Y[i], 0) / X.reduce((a, x) => a + x * x, 0);
  A.k = k;
  A.df = Math.max(1, n - strs.filter((s) => s.nv).length);
  A.sy = Math.sqrt(Y.reduce((a, y) => a + y * y, 0) / A.df);
  A.sv = Math.sqrt(X.reduce((a, x) => a + x * x, 0) / A.df);
  A.other = Math.sqrt(Math.max(0, A.sy ** 2 - (k * A.sv) ** 2));
  const z = Math.atanh(r);
  const se = 1 / Math.sqrt(Math.max(1, n - 3));
  A.rLo = Math.tanh(z - 1.96 * se);
  A.rHi = Math.tanh(z + 1.96 * se);
  // The measured slope is trusted only with enough shots and a clear correlation.
  const trust = n >= 10 && r >= 0.5;
  A.kUse = trust ? k : (A.kb ?? k);
  A.kSrc = trust ? 'measured slope' : 'ballistic estimate';
  A.oUse =
    n >= 10 ? (trust ? A.other : Math.max(0.05, Math.sqrt(Math.max(0, A.sy ** 2 - (A.kUse * A.sv) ** 2)))) : 0.19;
  shots.forEach((o) => (o.h.residual = o.h.dy - k * (o.h.dv as number)));
  strs.forEach((s) => {
    const rs = shots.filter((o) => o.s === s).map((o) => o.h.residual as number);
    s.other = rs.length > 2 ? Math.sqrt(rs.reduce((a, x) => a + x * x, 0) / (rs.length - 1)) : NaN;
  });
  return A;
}

export type Verdict = 'better' | 'as expected' | 'worse';

export interface GroupExpectation extends GroupSizeDistribution {
  /** Expected horizontal and vertical SD, MOA. */
  eh: number;
  ev: number;
  verdict: Verdict;
}

/**
 * Expected size of one group: 20,000 simulated five-shot groups from the group's own velocity SD (or
 * the session's clean SD), the session's slope and non-velocity vertical, and its horizontal.
 */
export function expectGroup(A: SessionStats, s: StringResult): GroupExpectation | null {
  if (!A.ready) return null;
  const gsd = s.nv > 1 ? s.vsd : (A.csd as number);
  const ev = Math.sqrt((A.oUse as number) ** 2 + ((A.kUse as number) * (gsd || 0)) ** 2);
  const eh = A.hRms;
  const E = simulateGroups(eh, ev, 20000);
  const verdict: Verdict = s.size > E.p90 ? 'worse' : s.size < E.p10 ? 'better' : 'as expected';
  return { ...E, eh, ev, verdict };
}

export interface LadderLine {
  label: string;
  sub: string;
  h: number;
  v: number;
  /** Chance of a five-shot group under 0.5 MOA, and the median size. */
  p: number;
  med: number;
}

export interface Ladder {
  lines: LadderLine[];
  /** Why there is no ammo line, when there is none. */
  ammoNote: string;
}

/** What-if ladder: each line keeps the changes above it. */
export function ladder(A: SessionStats, n = 200000): Ladder | null {
  if (!A.ready) return null;
  const L: Omit<LadderLine, 'p' | 'med'>[] = [{ label: 'Now', sub: "average of this session's groups", h: A.hAvg, v: A.vAvg }];
  const tech = A.strings.filter((s) => s.s.tech);
  const hT = tech.length ? mean(tech.map((s) => s.h)) : A.hAvg;
  const techLine = tech.length > 0 && hT < A.hAvg;
  if (techLine) L.push({ label: 'Technique change, every string', sub: 'horizontal of the marked strings', h: hT, v: A.vAvg });
  const h2 = Math.min(hT, A.hAvg);
  const k = A.kUse as number;
  const o = A.oUse as number;
  const vAt = (x: number) => Math.sqrt(o ** 2 + (k * x) ** 2);
  const csd = A.csd as number;
  for (const [x, sub] of [
    [10, 'good factory lot'],
    [8, 'exceptional factory lot'],
  ] as const) {
    if (csd > x + 0.5) L.push({ label: `+ ammo at ${x} fps SD`, sub, h: h2, v: vAt(x) });
  }
  const vA = csd > 8.5 ? 8 : csd;
  const ammoNote = L.length === (techLine ? 2 : 1) ? `No ammo line: this session's velocity SD is already ${csd.toFixed(1)} fps.` : '';
  const vP = Math.sqrt(0.01 + (k * vA) ** 2);
  L.push({ label: '+ non-velocity vertical to 0.10', sub: `${vA.toFixed(0)} fps ammo and a steadier bag`, h: Math.max(h2, 0.08), v: vP });
  if (h2 > 0.16) L.push({ label: '+ horizontal to 0.15', sub: 'better wind calls and a consistent hold', h: 0.15, v: vP });
  return {
    lines: L.map((l) => {
      const m = simulateGroups(l.h, l.v, n);
      return { ...l, p: m.p, med: m.med };
    }),
    ammoNote,
  };
}
