// The engine must give the prototype's numbers for the two real sessions it was built on.
// golden-prototype.json was dumped from the Shot Analysis prototype after the elevation-only dope change.
import { describe, expect, it } from 'vitest';
import { analyseSession, type SessionResult } from '../src/index.js';
import { readJSON, session1205, session1213 } from './load.js';

const golden = readJSON('golden-prototype.json');
const close = (a: number | null | undefined, b: number | null, digits = 5) => {
  if (b == null) expect(a == null || !Number.isFinite(a)).toBe(true);
  else expect(a).toBeCloseTo(b, digits);
};

function compare(R: SessionResult, G: any) {
  expect(R.loads).toHaveLength(1);
  const A = R.loads[0].stats;
  expect(A.n).toBe(G.n);
  for (const k of ['sm', 'ssd', 'csd', 'r', 'k', 'kb', 'kUse', 'other', 'oUse', 'hAvg', 'vAvg', 'hRms'] as const)
    close(A[k] as number, G[k]);
  expect(A.df).toBe(G.df);
  const pos = (h: { n: number }) => {
    const si = A.strings.findIndex((s) => s.holes.some((x) => x === h));
    return [si, h.n];
  };
  expect(A.warm!.map(pos)).toEqual(G.warm);
  expect(A.flyers!.map(pos)).toEqual(G.flyers);
  expect(R.groups.length).toBe(G.strings.length);
  R.groups.forEach((g, i) => {
    const gs = G.strings[i];
    expect(g.label).toBe(gs.label);
    expect(g.stats.s.t).toBe(gs.t);
    expect(g.stats.reads.map((r) => r.tt)).toEqual(gs.reads);
    expect(g.stats.candidates[g.stats.matchIdx].map).toEqual(gs.match);
    close(g.stats.size, gs.size);
    close(g.stats.vm, gs.vm, 4);
    close(g.stats.vsd, gs.vsd, 4);
    close(g.expected!.med, gs.exp.med, 4);
    close(g.expected!.p10, gs.exp.p10, 4);
    close(g.expected!.p90, gs.exp.p90, 4);
    expect(g.dial.e).toBe(gs.dE);
    expect(g.dial.w).toBe(gs.dW);
  });
  expect(R.blanks.map((b) => b.reads.map((r) => r.tt))).toEqual(G.blanks);
  expect(R.assignment.extra.length).toBe(G.extra);
  expect(R.loads[0].ladder!.lines.map((l) => l.label)).toEqual(G.ladder.map((l: any) => l.lab));
  R.loads[0].ladder!.lines.forEach((l, i) => {
    close(l.h, G.ladder[i].h);
    close(l.v, G.ladder[i].v);
    close(l.p, G.ladder[i].p, 5);
    close(l.med, G.ladder[i].med, 4);
  });
}

describe('matches the prototype', () => {
  it('2026-12-05, FGM 140 SMK', () => {
    const R = analyseSession(session1205());
    compare(R, golden.demo);
    expect(R.rounds).toBe(20); // 19 readings plus the shot the Xero missed
  });

  it('2026-12-13, Hornady 147 ELD Match', () => {
    const R = analyseSession(session1213());
    compare(R, golden.s147);
    expect(R.rounds).toBe(20); // three groups and one placeholder of five
    expect(R.groups.filter((g) => g.duplicateLabel).map((g) => g.label)).toEqual(['#6', '#6']);
  });
});
