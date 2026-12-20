import type { Action, Barrel, Chassis, Owned, Part, Scope, Suppressor, Trigger } from './parts.js';

/** Chassis, action and trigger: fixed for life. Takes a fixed barrel or QC barrels, per its action. */
export interface RifleBase extends Owned {
  name: string;
  chassisId: string;
  actionId: string;
  triggerId: string;
  notes?: string;
}

export interface Zero {
  distanceYd: number;
  date?: string | null;
  /** Load the zero was set with, if known. */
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
  zero: Zero | null;
  /** Rounds fired on this assembly before it was logged here. */
  roundsBefore?: number | null;
  retired?: boolean;
  notes?: string;
}

export interface Library {
  parts: Part[];
  bases: RifleBase[];
  rifles: Rifle[];
}

export interface AssemblyProblem {
  code: 'missing-part' | 'wrong-kind' | 'barrel-does-not-fit' | 'barrel-in-use' | 'scope-units-missing' | 'no-zero';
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
  return out;
}

/** Every part a round went through when fired from this rifle with this suppressor. */
export function partsFired(lib: Library, rifle: Rifle, suppressorId: string | null): string[] {
  const base = lib.bases.find((b) => b.id === rifle.baseId);
  return [base?.chassisId, base?.actionId, base?.triggerId, rifle.barrelId, rifle.scopeId, suppressorId].filter(
    (x): x is string => !!x,
  );
}

/** A session with a different suppressor from the zero shifts point of impact: flag it. */
export function suppressorDiffersFromZero(rifle: Rifle, suppressorId: string | null): boolean {
  return !!rifle.zero && (rifle.zero.suppressorId ?? null) !== (suppressorId ?? null);
}

export type { Action, Barrel, Chassis, Scope, Suppressor, Trigger };
