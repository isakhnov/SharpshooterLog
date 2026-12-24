import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkRifle, clonePart, loadDiffersFromZero, partsFired, suppressorDiffersFromZero, zeroAt, zeroKey, PART_KINDS, type Barrel, type Library } from '../src/index.js';

const lib: Library = JSON.parse(readFileSync(new URL('../seed/library.json', import.meta.url), 'utf8'));

describe('seed library', () => {
  it('has a product link and a known kind on every part', () => {
    for (const p of lib.parts) {
      expect(PART_KINDS).toContain(p.kind);
      expect(p.links.length).toBeGreaterThan(0);
      for (const l of p.links) expect(l.url).toMatch(/^https:\/\//);
    }
  });

  it('assembles the MPA, zeroed with Federal 140 SMK, with nothing missing', () => {
    expect(lib.rifles[0].zero?.ammoId).toBe('f-fgm140smk');
    expect(checkRifle(lib, lib.rifles[0])).toEqual([]);
    const noLoad = { ...lib.rifles[0], zero: { ...lib.rifles[0].zero!, ammoId: null } };
    expect(checkRifle(lib, noLoad).map((p) => p.code)).toEqual(['zero-load-missing']);
  });

  it('flags the Zeus scope as having no units', () => {
    expect(checkRifle(lib, lib.rifles[1]).map((p) => p.code)).toEqual(['scope-units-missing', 'zero-load-missing']);
  });

  it('refuses a second rifle on a fixed barrel', () => {
    const copy = { ...lib.rifles[0], id: 'rifle-copy', name: 'Copy' };
    const l2 = { ...lib, rifles: [...lib.rifles, copy] };
    expect(checkRifle(l2, copy).map((p) => p.code)).toContain('barrel-in-use');
  });

  it('lets a QC barrel sit in a second rifle with another scope', () => {
    const r = { ...lib.rifles[1], id: 'rifle-zeus-vortex', scopeId: 'scope-vortex-razor-g3-636' };
    const l2 = { ...lib, rifles: [...lib.rifles, r] };
    expect(checkRifle(l2, r).map((p) => p.code)).not.toContain('barrel-in-use');
  });

  it('counts a round on every part it went through', () => {
    expect(partsFired(lib, lib.rifles[1], 'suppressor-cgs-hyperion')).toEqual([
      'chassis-xlr-element-mg',
      'action-terminus-zeus-qc',
      'trigger-triggertech-diamond-zeus',
      'barrel-pbb-zeus-65cm-20',
      'scope-zeiss-636',
      'suppressor-cgs-hyperion',
    ]);
  });

  it('flags a session shot without the zero suppressor', () => {
    expect(suppressorDiffersFromZero(lib.rifles[0], null)).toBe(true);
    expect(suppressorDiffersFromZero(lib.rifles[0], 'suppressor-cgs-hyperion')).toBe(false);
  });

  it('clones a barrel with its specs but not its history', () => {
    const b = { ...(lib.parts.find((p) => p.id === 'barrel-pbb-zeus-65cm-20') as Barrel), roundsBefore: 300, version: 3 };
    const c = clonePart(b, 'barrel-2', '2026-12-21T00:00:00Z', { name: 'PBB carbon 20" #2' });
    expect(c).toMatchObject({ id: 'barrel-2', clonedFrom: b.id, version: 1, calibre: '6.5 Creedmoor', twistIn: 8, name: 'PBB carbon 20" #2' });
    expect(c.roundsBefore).toBeUndefined();
  });
});

describe('zeros', () => {
  const r = {
    ...lib.rifles[0],
    pastZeros: [{ distanceYd: 100, date: null, ammoId: 'f-fgm140smk', suppressorId: 'suppressor-cgs-hyperion' }],
    zero: { distanceYd: 100, date: '2026-12-10', ammoId: 'f-h147eldm', suppressorId: 'suppressor-cgs-hyperion' },
  };
  it('picks the zero in effect on the day', () => {
    expect(zeroAt(r, '2026-12-05')?.ammoId).toBe('f-fgm140smk');
    expect(zeroAt(r, '2026-12-10')?.ammoId).toBe('f-h147eldm');
    expect(zeroAt(r, '2026-12-13')?.ammoId).toBe('f-h147eldm');
    expect(zeroKey(zeroAt(r, '2026-12-05'))).not.toBe(zeroKey(zeroAt(r, '2026-12-13')));
  });
  it('flags a load other than the zero load', () => {
    expect(loadDiffersFromZero(r.zero, 'f-fgm140smk')).toBe(true);
    expect(loadDiffersFromZero(r.zero, 'f-h147eldm')).toBe(false);
    expect(loadDiffersFromZero({ ...r.zero, ammoId: null }, 'f-fgm140smk')).toBe(false);
  });
});
