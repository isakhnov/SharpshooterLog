import { describe, expect, it } from 'vitest';
import { analyseSession, combineDope, parseDial, toUnit } from '../src/index.js';
import { session1213 } from './load.js';

describe('dial and hold from handwriting', () => {
  it('reads elevation and a left hold', () => {
    expect(parseDial('M147 #6; 12 3/4 x 1/2 L')).toEqual({ e: 12.75, w: -0.5 });
  });
  it('reads "@13.5" as elevation', () => {
    expect(parseDial('@13.5').e).toBe(13.5);
  });
  it('leaves a group number alone', () => {
    expect(parseDial('#4')).toEqual({ e: null, w: null });
  });
});

describe('elevation dope trued per group', () => {
  it('uses the dial written on the screenshot', () => {
    const R = analyseSession(session1213());
    const g7 = R.groups[2];
    expect(g7.dial).toMatchObject({ e: 12.75, eSrc: 'written on the screenshot', w: -0.5, wSrc: 'written on the screenshot' });
    expect(g7.dope!.elevation).toBeCloseTo(12.91, 10); // 12.75 dialled, centred 0.16 low
    expect(g7.dope!.se).toBeCloseTo(0.34 / Math.sqrt(5), 10);
    expect(g7.dope!.holdToCentre).toBeCloseTo(-0.47, 10); // 0.47 L
    expect(R.groups[0].dial.e).toBeNull(); // nothing dialled before it
  });

  it('carries elevation forward but never the hold', () => {
    const input = session1213();
    input.strings.find((s) => s.id === 'a')!.overrides = { dialE: 12.75, dialW: -0.25 };
    const R = analyseSession(input);
    const [g4, g6] = R.groups;
    expect(g4.dial).toMatchObject({ e: 12.75, eSrc: 'typed', w: -0.25, wSrc: 'typed' });
    expect(g6.dial).toMatchObject({ e: 12.75, eSrc: 'carried', carriedFrom: '#4', w: null });
    expect(g4.dope!.elevation).toBeCloseTo(12.43, 10);
    expect(g6.dope!.elevation).toBeCloseTo(12.86, 10);
    expect(g6.dope!.holdToCentre).toBeNull();
    const day = combineDope(R.groups.map((g) => g.dope!.elevation));
    expect(day!.mean).toBeCloseTo(12.7333, 4);
    expect(day!.se).toBeCloseTo(0.1524, 4);
  });

  it('converts to mil for a mil scope', () => {
    const input = session1213();
    input.unit = 'mil';
    const R = analyseSession(input);
    expect(R.groups[2].dope!.elevation).toBeCloseTo(12.75 - toUnit(-0.16, 'mil'), 10);
  });

  it('starts from the rifle’s last session when nothing is written', () => {
    const input = session1213();
    input.priorDial = { e: 12.5, src: 'the 2026-12-05 session' };
    const R = analyseSession(input);
    expect(R.groups[0].dial).toMatchObject({ e: 12.5, eSrc: 'carried', carriedFrom: 'the 2026-12-05 session' });
  });
});
