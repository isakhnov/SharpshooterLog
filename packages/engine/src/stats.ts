// Small numeric helpers, kept identical to the prototype so results match it exactly.

export const mean = (a: readonly number[]): number => a.reduce((s, x) => s + x, 0) / a.length;

/** Sample standard deviation (n − 1). NaN for fewer than two values. */
export const sd = (a: readonly number[]): number => {
  if (a.length < 2) return NaN;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1));
};

/** Pearson correlation. */
export const corr = (x: readonly number[], y: readonly number[]): number => {
  const mx = mean(x);
  const my = mean(y);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  x.forEach((v, i) => {
    sxy += (v - mx) * (y[i] - my);
    sxx += (v - mx) ** 2;
    syy += (y[i] - my) ** 2;
  });
  return sxy / Math.sqrt(sxx * syy);
};

/** Largest centre-to-centre distance between any two points (group size). */
export const spread = (pts: readonly { x: number; y: number }[]): number => {
  let m = 0;
  for (let a = 0; a < pts.length; a++)
    for (let b = a + 1; b < pts.length; b++)
      m = Math.max(m, Math.hypot(pts[a].x - pts[b].x, pts[a].y - pts[b].y));
  return m;
};

/** Parse a number from a loose value; null when it is not finite. */
export const num = (v: unknown): number | null => {
  const x = parseFloat(String(v));
  return Number.isFinite(x) ? x : null;
};

/** Seconds since midnight from "11:05", "11:05:35" or "1:05 pm". */
export const toSec = (t: unknown): number | null => {
  if (!t) return null;
  const m = String(t).match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (!m) return null;
  let h = +m[1];
  if (m[4]) {
    const pm = /pm/i.test(m[4]);
    if (pm && h < 12) h += 12;
    if (!pm && h === 12) h = 0;
  }
  return h * 3600 + +m[2] * 60 + (+m[3] || 0);
};

/** Median of a list (lower middle for even lengths), as the prototype uses it. */
export const lowerMedian = (a: readonly number[]): number | undefined => {
  const s = a.slice().sort((p, q) => p - q);
  return s[Math.floor((s.length - 1) / 2)];
};
