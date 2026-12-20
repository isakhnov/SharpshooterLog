import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkRifle, clonePart, partsFired, suppressorDiffersFromZero, PART_KINDS, type Barrel, type Library } from '../src/index.js';

const lib: Library = JSON.parse(readFileSync(new URL('../seed/library.json', import.meta.url), 'utf8'));

describe('seed library', () => {
  it('has a product link and a known kind on every part', () => {
    for (const p of lib.parts) {
      expect(PART_KINDS).toContain(p.kind);
      expect(p.links.length).toBeGreaterThan(0);
      for (const l of p.links) expect(l.url).toMatch(/^https:\/\//);
    }
  });

  it('assembles the MPA with nothing missing', () => {
    expect(checkRifle(lib, lib.rifles[0])).toEqual([]);
  });

  it('flags the Zeus scope as having no units', () => {
    expect(checkRifle(lib, lib.rifles[1]).map((p) => p.code)).toEqual(['scope-units-missing']);
  });

  it('refuses a second rifle on a fixed barrel', () => {
    const copy = { ...lib.rifles[0], id: 'rifle-copy', name: 'Copy' };
    const l2 = { ...lib, rifles: [...lib.rifles, copy] };
    expect(checkRifle(l2, copy).map((p) => p.code)).toContain('barrel-in-use');
  });

  it('lets a QC barrel sit in a second rifle with another scope', () => {
    const r = { ...lib.rifles[1], id: 'rifle-zeus-vortex', scopeId: 'scope-vortex-razor-g3-636' };
    const l2 = { ...lib, rifles: [...lib.rifles, r] };
    expect(checkRifle(l2, r)).toEqual([]);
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
