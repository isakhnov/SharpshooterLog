import type { Ammo } from '../store/types';

/**
 * Words a title or note uses for a load, and the words a load's own name must contain for each:
 * "H 147" means Hornady 147 gr, "FGM Berger" a Federal Gold Medal with a Berger bullet.
 */
const CONCEPTS: { re: RegExp; needs: RegExp }[] = [
  { re: /\bh(?=\s*\d{3}\b)|\bhornady\b/i, needs: /hornady/ },
  { re: /\bfgm\b|\bfederal\b|\bgold medal\b/i, needs: /federal/ },
  { re: /\bberger\b/i, needs: /berger/ },
  { re: /\bsmk\b|\bmatch ?king\b|\bsierra\b/i, needs: /matchking|sierra|smk/ },
  { re: /\beld(-?m)?\b/i, needs: /eld/ },
  { re: /\bbthp\b|\bamerican gunner\b/i, needs: /bthp|american gunner/ },
  { re: /\bhybrid\b/i, needs: /hybrid/ },
  { re: /\ba-?max\b/i, needs: /a-?max/ },
];

const text = (a: Ammo) => `${a.name} ${a.maker ?? ''} ${a.bullet ?? ''} ${a.weightGr ?? ''}`.toLowerCase();

/**
 * The one load a title or note names, or null when it names none or fits more than one. Every word
 * it uses for a load must be in that load's name; words it doesn't know (such as the rifle) are left.
 */
export function guessLoad(words: string | null | undefined, ammo: Ammo[]): Ammo | null {
  const w = String(words ?? '');
  const needs = CONCEPTS.filter((c) => c.re.test(w)).map((c) => c.needs);
  const grains = [...w.matchAll(/(?<![\d.])(\d{2,3})(?:\s*gr)?\b/gi)].map((m) => +m[1]).filter((g) => g >= 20 && g <= 750);
  if (!needs.length && !grains.length) return null;
  const fits = ammo.filter((a) => needs.every((n) => n.test(text(a))) && grains.every((g) => a.weightGr === g || text(a).includes(`${g} gr`)));
  return fits.length === 1 ? fits[0] : null;
}
