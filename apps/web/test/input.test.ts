// The app's stored form of a session must give the engine exactly what the golden tests pin.
import { analyseSession } from '@sharpshooterlog/engine';
import { describe, expect, it } from 'vitest';
import { session1205, session1213 } from '../../../packages/engine/test/load';
import { demoSessions } from '../src/lib/demo';
import { priorDialFor, summarise, toInput, inputKey } from '../src/lib/input';

const strip = (R: ReturnType<typeof analyseSession>) =>
  JSON.parse(JSON.stringify({ g: R.groups.map((g) => [g.label, g.stats.size, g.stats.vm, g.shots, g.expected, g.dope]), s: R.stats.k, l: R.ladder, r: R.rounds }));

describe('captured session to engine input', () => {
  const [a, b] = demoSessions();
  it('12-05 example matches the golden input', () => {
    expect(strip(analyseSession(toInput(a, 'MOA')))).toEqual(strip(analyseSession(session1205())));
  });
  it('13 Dec example matches the golden input', () => {
    expect(strip(analyseSession(toInput(b, 'MOA')))).toEqual(strip(analyseSession(session1213())));
  });
  it('carries the last dial into the next session at the same distance only', () => {
    const inB = toInput({ ...b, groups: b.groups.map((g) => (g.id === 'a' ? { ...g, overrides: { dialE: 12.75 } } : g)) }, 'MOA');
    const d = summarise(b, analyseSession(inB), 'MOA', inputKey(inB));
    expect(d.lastDial).toBe(12.75);
    expect(d.rounds).toBe(20);
    const later = { ...a, id: 'x', date: '2026-12-20' };
    expect(priorDialFor(later, [d])).toEqual({ e: 12.75, src: 'the 2026-12-13 session' });
    expect(priorDialFor({ ...later, distanceYd: 300 }, [d])).toBeNull();
    expect(priorDialFor(a, [d])).toBeNull();
  });
  it('a scope with no unit records no dope', () => {
    const inB = toInput(b, null);
    const d = summarise(b, analyseSession(inB), null, inputKey(inB));
    expect(d.groups.every((g) => g.elevation == null)).toBe(true);
  });
});
