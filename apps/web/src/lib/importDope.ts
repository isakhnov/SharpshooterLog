import { MOA_PER_MIL } from '@sharpshooterlog/engine';

export interface ImportedRows {
  rows: { yd: number; moa: number }[];
  /** The unit the file gave elevation in. */
  unit: 'MOA' | 'mil' | 'in';
  column: string;
}

const split = (l: string) =>
  (l.includes(',') ? l.split(',') : l.includes('\t') ? l.split('\t') : l.includes('|') ? l.split('|') : /^[\s\d.+-]+$/.test(l) ? l.trim().split(/\s+/) : l.trim().split(/\s{2,}/))
    .map((c) => c.replace(/^"|"$/g, '').trim())
    .filter((c, i, a) => c || (i > 0 && i < a.length - 1));

/**
 * Read a come-up table exported from a ballistic calculator (Hornady 4DOF and the like): a header
 * row with a range column and an elevation or drop column, then one row per range. Elevation comes
 * back as MOA up, whatever sign or unit the file used.
 */
export function parseDopeTable(text: string): ImportedRows {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const hi = lines.findIndex((l) => /range|distance|yards?\b|\byds?\b/i.test(l) && /elev|drop|come|moa|mil|mrad/i.test(l));
  if (hi < 0) throw new Error('no header with a range and an elevation column');
  const head = split(lines[hi]);
  const rc = head.findIndex((h) => /range|distance|yards?\b|\byds?\b/i.test(h));
  const pick = (re: RegExp) => head.findIndex((h, i) => i !== rc && re.test(h));
  // Hornady 4DOF: "Total Come Up (MOA)"; others: Elevation, Elev, Come-up.
  let ec = pick(/elev|come/i);
  if (ec < 0) ec = pick(/drop|path|trajectory/i);
  if (ec < 0) ec = pick(/moa|mil|mrad/i);
  if (rc < 0 || ec < 0) throw new Error('no range or elevation column');
  const h = head[ec];
  const unitIn = /mil|mrad/i.test(h) ? 'mil' : /moa/i.test(h) ? 'MOA' : /\bin\b|inch/i.test(h) ? 'in' : /mil|mrad/i.test(lines[hi]) ? 'mil' : 'MOA';
  const metres = /\(m\)|\bmeters?\b|\bmetres?\b/i.test(head[rc]);
  const rows: { yd: number; moa: number }[] = [];
  for (const l of lines.slice(hi + 1)) {
    const c = split(l);
    const r = parseFloat(c[rc]);
    const e = parseFloat(c[ec]);
    if (!Number.isFinite(r) || !Number.isFinite(e)) continue;
    const yd = Math.round(metres ? r / 0.9144 : r);
    if (yd <= 0) continue;
    const v = Math.abs(e);
    const moa = unitIn === 'mil' ? v * MOA_PER_MIL : unitIn === 'in' ? v / ((yd / 100) * 1.0472) : v;
    rows.push({ yd, moa: Math.round(moa * 1000) / 1000 });
  }
  if (rows.length < 3) throw new Error('fewer than 3 rows read');
  return { rows, unit: unitIn, column: h };
}
