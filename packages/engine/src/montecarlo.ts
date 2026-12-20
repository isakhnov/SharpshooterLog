/** Seeded generator (mulberry32), so every run of the engine gives the same numbers. */
export function rng(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface GroupSizeDistribution {
  /** Share of groups under `limit`. */
  p: number;
  med: number;
  p10: number;
  p90: number;
}

/**
 * Simulate `n` five-shot groups with horizontal SD `h` and vertical SD `v` (MOA) and return the
 * distribution of group size (extreme spread).
 */
export function simulateGroups(h: number, v: number, n = 200000, limit = 0.5): GroupSizeDistribution {
  const u = rng(12345);
  const g = () => Math.sqrt(-2 * Math.log(u() || 1e-12)) * Math.cos(6.283185307 * u());
  const xs = new Float64Array(5);
  const ys = new Float64Array(5);
  const sz = new Float32Array(n);
  let under = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < 5; i++) {
      xs[i] = g() * h;
      ys[i] = g() * v;
    }
    let m = 0;
    for (let a = 0; a < 5; a++)
      for (let b = a + 1; b < 5; b++) {
        const d = (xs[a] - xs[b]) ** 2 + (ys[a] - ys[b]) ** 2;
        if (d > m) m = d;
      }
    m = Math.sqrt(m);
    sz[j] = m;
    if (m < limit) under++;
  }
  sz.sort();
  return { p: under / n, med: sz[n >> 1], p10: sz[Math.floor(n * 0.1)], p90: sz[Math.floor(n * 0.9)] };
}
