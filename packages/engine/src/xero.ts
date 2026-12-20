import { lowerMedian, toSec } from './stats.js';
import type { XeroRead } from './types.js';

export function splitCSV(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (const ch of line) {
    if (ch === '"') {
      q = !q;
      continue;
    }
    if (ch === ',' && !q) {
      out.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

/** Read a Garmin Xero CSV export. Columns are found by header name, so column order may change. */
export function parseXero(text: string): XeroRead[] {
  const lines = text.replace(/\uFEFF/g, '').split(/\r?\n/);
  const hi = lines.findIndex((l) => /speed/i.test(l) && /(#|shot)/i.test(l));
  if (hi < 0) throw new Error('No header row with Shot # and Speed');
  const h = splitCSV(lines[hi]).map((s) => s.toLowerCase());
  const ci = (re: RegExp) => h.findIndex((c) => re.test(c));
  const iN = ci(/^#|shot\s*#|^shot$/);
  const iV = ci(/speed/);
  const iT = ci(/time/);
  const iC = ci(/cold/);
  const iNo = ci(/note/);
  const mps = /mps|m\/s/i.test(h[iV] || '');
  const reads: XeroRead[] = [];
  for (const l of lines.slice(hi + 1)) {
    const r = splitCSV(l);
    if (!/^\d+$/.test(r[iN] || '')) break;
    let v = parseFloat(String(r[iV]).replace(/,/g, ''));
    if (mps) v *= 3.28084;
    reads.push({
      n: +r[iN],
      v,
      t: toSec(r[iT]),
      tt: r[iT] || '',
      cold: /y|true|1/i.test(r[iC] || ''),
      note: r[iNo] || '',
    });
  }
  if (!reads.length) throw new Error('No shot rows found');
  return reads;
}

/** Split readings into chrono groups at pauses longer than max(120 s, 5 × the median gap). */
export function clusters(reads: readonly XeroRead[]): XeroRead[][] {
  if (!reads.length) return [];
  const g: number[] = [];
  for (let i = 1; i < reads.length; i++) {
    const a = reads[i].t;
    const b = reads[i - 1].t;
    g.push(a != null && b != null ? a - b : 0);
  }
  const med = lowerMedian(g) || 10;
  const cut = Math.max(120, 5 * med);
  const out: XeroRead[][] = [[reads[0]]];
  g.forEach((d, i) => {
    if (d > cut) out.push([]);
    out[out.length - 1].push(reads[i + 1]);
  });
  return out;
}
