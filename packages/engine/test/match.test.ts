import { describe, expect, it } from 'vitest';
import { analyseSession, groupIndex, parseIdx, parseXero, clusters } from '../src/index.js';
import { session1205, session1213 } from './load.js';

describe('Xero CSV', () => {
  it('reads every shot of the 2026-12-05 file', () => {
    const reads = session1205().reads;
    expect(reads).toHaveLength(19);
    expect(reads[0]).toMatchObject({ n: 1, v: 2695.6, tt: '10:51:42' });
    expect(clusters(reads).map((g) => g.length)).toEqual([5, 4, 5, 5]);
  });
  it('converts m/s', () => {
    const r = parseXero('#,Speed (MPS),Time\n1,800,10:00:00\n');
    expect(r[0].v).toBeCloseTo(2624.672, 3);
  });
  it('rejects a file without a speed column', () => {
    expect(() => parseXero('a,b\n1,2')).toThrow(/header/);
  });
});

describe('group numbers', () => {
  it('does not read a bullet weight in the name as a group number', () => {
    expect(parseIdx({ name: 'Mpa H 147', hand: '' })).toBeNull();
    expect(parseIdx({ name: 'Igor mpa 2', hand: '' })).toBe(2);
    expect(parseIdx({ name: '', hand: 'M147 #6; 12 3/4 x 1/2 L' })).toBe(6);
  });
  it('uses the number in a typed label', () => {
    const s = session1213().strings[2];
    expect(groupIndex(s)).toBe(6);
    s.overrides = { label: '#7' };
    expect(groupIndex(s)).toBe(7);
  });
});

describe('matching screenshots to chrono groups', () => {
  it('leaves the 11:12 chrono group as a placeholder when #5 has no screenshot', () => {
    const R = analyseSession(session1213());
    expect(R.blanks).toHaveLength(1);
    expect(R.blanks[0].shots).toBe(5);
    expect(R.assignment.how).toMatch(/1 chrono group\(s\) have no screenshot/);
  });

  it('honours a pin chosen by hand', () => {
    const input = session1213();
    const R0 = analyseSession(input);
    const key = R0.assignment.clusters[1].key; // 11:12
    input.strings.find((s) => s.id === 'a')!.overrides = { pin: key };
    const R = analyseSession(input);
    const g = R.groups.find((x) => x.id === 'a')!;
    expect(g.stats.reads[0].tt).toBe('11:12:10');
    expect(R.blanks.map((b) => b.reads[0].tt)).toEqual(['11:05:35']);
  });

  it('counts a typed shot total toward the rounds', () => {
    const input = session1213();
    input.strings[0].overrides = { shots: 6 };
    expect(analyseSession(input).rounds).toBe(21);
  });

  it('marks the shot the Xero missed on 2026-12-05', () => {
    const R = analyseSession(session1205());
    const g2 = R.groups[1];
    expect(g2.shotsCounted).toEqual({ xero: 4, shotMarker: 5 });
    expect(g2.stats.holes.filter((h) => h.missed).map((h) => h.n)).toEqual([5]);
  });

  it('ranks shots by speed within a group', () => {
    const R = analyseSession(session1213());
    expect(R.groups[1].stats.holes.map((h) => h.speedRank)).toEqual([3, 4, 1, 5, 2]);
  });
});
