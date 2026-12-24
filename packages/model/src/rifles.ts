import type { Action, Barrel, Chassis, Owned, Part, Scope, Suppressor, Trigger } from './parts.js';

/** Chassis, action and trigger: fixed for life. Takes a fixed barrel or QC barrels, per its action. */
export interface RifleBase extends Owned {
  name: string;
  chassisId: string;
  actionId: string;
  triggerId: string;
  /** Serial number of the action: the registered firearm, shared by every rifle built on this base. */
  serial?: string | null;
  /** Date of issue (or purchase or transfer), as on its papers. */
  issuedOn?: string | null;
  notes?: string;
}

export interface Zero {
  distanceYd: number;
  /** Day it was set; null for a zero from before the rifle was logged here. */
  date?: string | null;
  /** Load the zero was set with. Dope belongs to a zero and a load: a new load means a new zero. */
  ammoId?: string | null;
  /** Suppressor on at zero, or null when zeroed without one. */
  suppressorId: string | null;
}

/**
 * A rifle: one base, one barrel, one scope and a suppressor (or none), zeroed together. Sessions,
 * rounds and dope belong to it. Changing the barrel or scope makes a new rifle; swapping the
 * suppressor does not.
 */
export interface Rifle extends Owned {
  name: string;
  baseId: string;
  barrelId: string;
  scopeId: string;
  /** The zero on the rifle now. */
  zero: Zero | null;
  /** Earlier zeros, oldest first, kept so old sessions and their dope stay tied to the zero they were shot on. */
  pastZeros?: Zero[];
  /** Rounds fired on this assembly before it was logged here. */
  roundsBefore?: number | null;
  retired?: boolean;
  notes?: string;
  /** Centre of the bore to centre of the scope, inches: this scope in these rings on this rifle. */
  sightHeightIn?: number | null;
  /** Photos of this rifle as assembled, as stored file ids, first shown first. */
  photos?: string[];
}

export interface Library {
  parts: Part[];
  bases: RifleBase[];
  rifles: Rifle[];
}

export interface AssemblyProblem {
  code: 'missing-part' | 'wrong-kind' | 'barrel-does-not-fit' | 'barrel-in-use' | 'scope-units-missing' | 'no-zero' | 'zero-load-missing';
  message: string;
}

const byId = (lib: Library, id: string) => lib.parts.find((p) => p.id === id);

/**
 * Check a rifle against the library before a session uses it. Problems that block dope (no scope
 * unit, no zero) are reported too; groups can still be measured.
 */
export function checkRifle(lib: Library, rifle: Rifle): AssemblyProblem[] {
  const out: AssemblyProblem[] = [];
  const base = lib.bases.find((b) => b.id === rifle.baseId);
  if (!base) return [{ code: 'missing-part', message: 'The rifle base is not in the library.' }];
  const want: [string, Part['kind'], string][] = [
    [base.chassisId, 'chassis', 'chassis'],
    [base.actionId, 'action', 'action'],
    [base.triggerId, 'trigger', 'trigger'],
    [rifle.barrelId, 'barrel', 'barrel'],
    [rifle.scopeId, 'scope', 'scope'],
  ];
  for (const [id, kind, word] of want) {
    const p = byId(lib, id);
    if (!p) out.push({ code: 'missing-part', message: `The ${word} is not in the library.` });
    else if (p.kind !== kind) out.push({ code: 'wrong-kind', message: `${p.name} is a ${p.kind}, not a ${word}.` });
  }
  if (out.length) return out;
  const action = byId(lib, base.actionId) as Action;
  const barrel = byId(lib, rifle.barrelId) as Barrel;
  const scope = byId(lib, rifle.scopeId) as Scope;
  // A fixed barrel belongs to one rifle; a QC barrel can be in several, one at a time.
  const others = lib.rifles.filter((r) => r.id !== rifle.id && !r.retired && r.barrelId === barrel.id);
  if (action.barrelMount === 'fixed' && others.length)
    out.push({ code: 'barrel-in-use', message: `${barrel.name} is a fixed barrel already in ${others[0].name}.` });
  if (barrel.fits && action.model && !barrel.fits.toLowerCase().includes(action.model.toLowerCase().split(' ')[0]))
    out.push({ code: 'barrel-does-not-fit', message: `${barrel.name} is listed as fitting ${barrel.fits}, not ${action.name}.` });
  if (!scope.unit) out.push({ code: 'scope-units-missing', message: `${scope.name} has no MOA or mil set: groups are measured, but no dope is recorded.` });
  if (!rifle.zero) out.push({ code: 'no-zero', message: 'This rifle has no zero yet: record one before reading dope from it.' });
  else if (!rifle.zero.ammoId) out.push({ code: 'zero-load-missing', message: 'The zero has no load set: set the load it was zeroed with.' });
  return out;
}

/** Every part a round went through when fired from this rifle with this suppressor. */
export function partsFired(lib: Library, rifle: Rifle, suppressorId: string | null): string[] {
  const base = lib.bases.find((b) => b.id === rifle.baseId);
  return [base?.chassisId, base?.actionId, base?.triggerId, rifle.barrelId, rifle.scopeId, suppressorId].filter(
    (x): x is string => !!x,
  );
}

/** The zero in effect on a day: the newest one set on or before it. */
export function zeroAt(rifle: Rifle, date: string): Zero | null {
  const all = [...(rifle.pastZeros ?? []), ...(rifle.zero ? [rifle.zero] : [])];
  let best: Zero | null = null;
  for (const z of all) if (!z.date || z.date <= date) best = z;
  return best ?? all[0] ?? null;
}

/** A stable name for a zero, so dope can be kept per zero. */
export const zeroKey = (z: Zero | null): string => (z ? `${z.date ?? 'before logging'}|${z.distanceYd}|${z.ammoId ?? ''}|${z.suppressorId ?? ''}` : 'no zero');

/** A load other than the one the rifle was zeroed with: its dope is not the zero load's. */
export function loadDiffersFromZero(zero: Zero | null, ammoId: string | null): boolean {
  return !!zero?.ammoId && !!ammoId && zero.ammoId !== ammoId;
}

/** A session with a different suppressor from the zero shifts point of impact: flag it. */
export function suppressorDiffersFromZero(rifle: Rifle, suppressorId: string | null): boolean {
  return !!rifle.zero && (rifle.zero.suppressorId ?? null) !== (suppressorId ?? null);
}

export type { Action, Barrel, Chassis, Scope, Suppressor, Trigger };
