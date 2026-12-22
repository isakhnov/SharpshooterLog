// The app's stored form of a session must give the engine exactly what the golden tests pin.
import { analyseSession } from '@sharpshooterlog/engine';
import { describe, expect, it } from 'vitest';
import { session1205, session1213 } from '../../../packages/engine/test/load';
import { demoSessions } from '../src/lib/demo';
import { priorDialFor, summarise, toInput, inputKey } from '../src/lib/input';

// Loads are left out of the comparison: the app names them, the golden inputs don't.
const strip = (R: ReturnType<typeof analyseSession>) =>
  JSON.parse(JSON.stringify({ g: R.groups.map((g) => [g.label, g.stats.size, g.stats.vm, g.shots, g.expected, g.dope]), s: R.loads.map((l) => [l.stats.k, l.ladder]), r: R.rounds }));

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

describe('loads', () => {
  it('a group can name its own load; statistics split by load', () => {
    const [, b] = demoSessions();
    const mixed = { ...b, groups: b.groups.map((g) => (g.id === 'a' ? { ...g, ammoId: 'f-h140eldm' } : g)) };
    const R = analyseSession(toInput(mixed, 'MOA'));
    expect(R.loads.map((l) => l.load)).toEqual(['f-h140eldm', 'f-h147eldm']);
    const d = summarise(mixed, R, 'MOA', 'k', 'zero-1');
    expect(d.groups.find((g) => g.id === 'a')!.ammoId).toBe('f-h140eldm');
    expect(d.groups.find((g) => g.id === 'b')!.ammoId).toBe('f-h147eldm');
    expect(d.groups.find((g) => g.id === 'b')!.vm).toBeGreaterThan(2700);
    expect(d.zeroKey).toBe('zero-1');
  });
});

describe("a group set back to the session's load", () => {
  it('fires the session load, not a load with no name', async () => {
    const { groupString } = await import('../src/lib/input');
    const g = { id: 'g1', screenshotId: null, read: { y_moa: 0.1, size_moa: 1 } as never, readBy: 'typed' as const, overrides: {}, ammoId: '' };
    expect(groupString(g, 'ammo-147')?.load).toBe('ammo-147');
    expect(groupString({ ...g, ammoId: null }, 'ammo-147')?.load).toBe('ammo-147');
    expect(groupString({ ...g, ammoId: 'ammo-smk' }, 'ammo-147')?.load).toBe('ammo-smk');
  });
});
