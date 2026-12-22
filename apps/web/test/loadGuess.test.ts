import { describe, expect, it } from 'vitest';
import { guessLoad } from '../src/lib/loadGuess';
import { FACTORY_AMMO } from '../src/store/ammo';

const name = (t: string) => guessLoad(t, FACTORY_AMMO)?.name ?? null;

describe('load from a ShotMarker title or a note', () => {
  it('reads the titles on the 12-13 screenshots', () => {
    expect(name('Mpa H 147')).toBe('Hornady Match 147 gr ELD Match');
    expect(name('Mpa H 140 Eld')).toBe('Hornady Match 140 gr ELD Match');
    expect(name('Mpa hornady 140 eld')).toBe('Hornady Match 140 gr ELD Match');
    expect(name('Mpa fgm berger')).toBe('Federal Gold Medal 140 gr Berger Hybrid');
  });
  it('reads handwriting as typed', () => {
    expect(name('H140 ELD')).toBe('Hornady Match 140 gr ELD Match');
    // Only one load is 147 gr.
    expect(name('M147 #6; 12 3/4 x 1/2 L')).toBe('Hornady Match 147 gr ELD Match');
    expect(name('2026/12/13 FGM Berger 140 Score not adjust and @13 3/4')).toBe('Federal Gold Medal 140 gr Berger Hybrid');
    expect(name('FGM Berger 140 score not adjusted')).toBe('Federal Gold Medal 140 gr Berger Hybrid');
  });
  it('names no load when the words fit more than one', () => {
    expect(name('Mpa H 140')).toBeNull();
    expect(name('FGM 140')).toBeNull();
    expect(name('Mpa')).toBeNull();
  });
});
