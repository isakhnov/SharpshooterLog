import { describe, expect, it } from 'vitest';
import { dials } from '../src/dope.js';
import type { StringInput } from '../src/types.js';

const s = (id: string, t: number | null, dialE?: number): { s: StringInput; reads: [] } => ({
  s: { id, t, panel: {} as StringInput['panel'], holes: [], overrides: dialE != null ? { dialE } : {} },
  reads: [],
});

describe('dial order', () => {
  it('puts a group with no time after the timed ones, so it carries forward, not back', () => {
    const d = dials([s('late', null, 13.25), s('a', 100), s('b', 200)], { e: 13.5, src: 'the last session' });
    expect(d.get('a')!.e).toBe(13.5);
    expect(d.get('b')!.e).toBe(13.5);
    expect(d.get('late')!.e).toBe(13.25);
  });
  it('keeps untimed groups in the order they were added', () => {
    const d = dials([s('a', 100, 12), s('x', null, 12.5), s('y', null)], null);
    expect(d.get('y')!.e).toBe(12.5);
    expect(d.get('y')!.carriedFrom).toBeTruthy();
  });
});
