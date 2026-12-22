import { components, mask, type Box, type Comp, type Img, type Mask } from './image.js';

// Colours of ShotMarker's screen, as captured. Each test is loose enough for JPEG/WebP noise.
/** The stats panel: opaque dark blue. */
export const isPanel = (r: number, g: number, b: number) => b - r > 50 && b - g > 25 && r < 110 && b > 115 && b < 185;
/** Lavender bubbles at the top: title, date, score. */
export const isBubble = (r: number, g: number, b: number) => b > 205 && b - r > 15 && b - g > 15 && r > 165 && g > 165;
/** Holes: near-black discs. */
export const isHole = (r: number, g: number, b: number) => Math.max(r, g, b) < 100 && Math.max(r, g, b) - Math.min(r, g, b) < 30;
/** White text, such as the panel's lines and the hole numbers. */
export const isWhite = (r: number, g: number, b: number) => Math.min(r, g, b) > 200;
/** The hole numbers' white, brighter than the discs' light grey rims. */
export const isLabel = (r: number, g: number, b: number) => Math.min(r, g, b) > 232;
/** Black text in the bubbles. */
export const isInk = (r: number, g: number, b: number) => Math.max(r, g, b) < 115;

const inside = (b: Box, x: number, y: number, pad = 0) => x >= b.x0 - pad && x < b.x1 + pad && y >= b.y0 - pad && y < b.y1 + pad;
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Erode then dilate by r (a square), which removes lines thinner than 2r+1 and keeps solid areas. */
function open(m: Mask, r: number): Mask {
  const pass = (src: Uint8Array, keepIf: (n: number) => boolean, horiz: boolean) => {
    const { width: W, height: H } = m;
    const out = new Uint8Array(W * H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let n = 0;
        for (let k = -r; k <= r; k++) {
          const X = horiz ? x + k : x, Y = horiz ? y : y + k;
          if (X >= 0 && Y >= 0 && X < W && Y < H && src[Y * W + X]) n++;
        }
        out[y * W + x] = keepIf(n) ? 1 : 0;
      }
    return out;
  };
  const full = (n: number) => n === 2 * r + 1, any = (n: number) => n > 0;
  let a = pass(m.on, full, true);
  a = pass(a, full, false);
  a = pass(a, any, true);
  a = pass(a, any, false);
  return { ...m, on: a };
}

/**
 * The stats panel and the frame around it: ShotMarker draws the group box in the panel's blue, joined
 * to the panel, with the same top edge, and every hole is inside it. The panel is the solid part:
 * the box's thin lines are opened away, then the columns and rows that are mostly blue are kept.
 */
export function findPanel(im: Img): { panel: Box; frame: Box } | null {
  const raw = mask(im, isPanel);
  const all = components(raw, 2000).sort((a, b) => b.area - a.area)[0];
  if (!all) return null;
  const m = open(raw, 4);
  const c = components(m, 2000).sort((a, b) => b.area - a.area)[0];
  if (!c) return null;
  const W = im.width;
  const cols = new Array(c.x1 - c.x0).fill(0), rows = new Array(c.y1 - c.y0).fill(0);
  for (const p of c.pixels) {
    const x = p % W, y = (p - x) / W;
    cols[x - c.x0]++;
    rows[y - c.y0]++;
  }
  const run = (v: number[], frac: number) => {
    const top = Math.max(...v);
    const peak = v.indexOf(top);
    let a = peak, b = peak;
    while (a > 0 && v[a - 1] >= top * frac) a--;
    while (b < v.length - 1 && v[b + 1] >= top * frac) b++;
    return [a, b + 1];
  };
  const [cx0, cx1] = run(cols, 0.12);
  // Rows: only within the panel's columns.
  const rows2 = new Array(c.y1 - c.y0).fill(0);
  for (const p of c.pixels) {
    const x = p % W, y = (p - x) / W;
    if (x >= c.x0 + cx0 && x < c.x0 + cx1) rows2[y - c.y0]++;
  }
  const [ry0, ry1] = run(rows2, 0.12);
  const panel = { x0: c.x0 + cx0, y0: c.y0 + ry0, x1: c.x0 + cx1, y1: c.y0 + ry1 };
  if (panel.y1 - panel.y0 < (panel.x1 - panel.x0) * 1.2) return null;
  return { panel, frame: { x0: all.x0, y0: all.y0, x1: all.x1, y1: all.y1 } };
}

/** Lavender bubbles, largest first. */
export function findBubbles(im: Img): Box[] {
  const cs = components(mask(im, isBubble), 3000);
  return cs.map((c) => ({ x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1 })).sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
}

export interface Disc {
  x: number;
  y: number;
}

/**
 * Hole centres. Isolated holes set the disc radius; then each dark blob votes for circle centres at
 * that radius from its edge, which separates touching and overlapping holes.
 */
export function findHoles(im: Img, region: Box): { r: number; discs: Disc[] } | null {
  const m = mask(im, isHole, region);
  const blobs = components(m, 200);
  const round = blobs.filter((c) => {
    const w = c.x1 - c.x0, h = c.y1 - c.y0;
    return w > 14 && w / h > 0.85 && w / h < 1.18 && c.area / (w * h) > 0.6;
  });
  if (!round.length) return null;
  const rs = round.map((c) => (c.x1 - c.x0 + c.y1 - c.y0) / 4).sort((a, b) => a - b);
  const r = rs[Math.floor(rs.length / 2)];
  const discs: Disc[] = [];
  const W = im.width;
  for (const c of blobs) {
    if (c.area < Math.PI * r * r * 0.55) continue;
    // Edge pixels of the blob vote for centres r away.
    const set = new Set<number>();
    for (const p of c.pixels) set.add(p);
    const bw = c.x1 - c.x0 + Math.ceil(4 * r), bh = c.y1 - c.y0 + Math.ceil(4 * r);
    const ox = c.x0 - Math.ceil(2 * r), oy = c.y0 - Math.ceil(2 * r);
    const acc = new Float32Array(bw * bh);
    const steps = 90;
    for (const p of c.pixels) {
      const x = p % W, y = (p - x) / W;
      if (set.has(p - 1) && set.has(p + 1) && set.has(p - W) && set.has(p + W)) continue;
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * 2 * Math.PI;
        const X = Math.round(x + r * Math.cos(a)) - ox, Y = Math.round(y + r * Math.sin(a)) - oy;
        if (X >= 0 && Y >= 0 && X < bw && Y < bh) acc[Y * bw + X]++;
      }
    }
    // Smooth over a 5×5 window so a peak isn't split across neighbouring pixels.
    const sm = new Float32Array(bw * bh);
    for (let y = 2; y < bh - 2; y++)
      for (let x = 2; x < bw - 2; x++) {
        let s = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) s += acc[(y + dy) * bw + x + dx];
        sm[y * bw + x] = s;
      }
    // Peaks, strongest first; a centre must sit on a mostly dark disc.
    const darkFrac = (cx: number, cy: number) => {
      let n = 0, d = 0;
      const rr = r * 0.8;
      for (let y = Math.floor(cy - rr); y <= cy + rr; y++)
        for (let x = Math.floor(cx - rr); x <= cx + rr; x++) {
          if ((x - cx) ** 2 + (y - cy) ** 2 > rr * rr) continue;
          n++;
          if (x < 0 || y < 0 || x >= W || y >= im.height) continue;
          if (m.on[y * W + x]) d++;
        }
      return n ? d / n : 0;
    };
    const order = Array.from(sm.keys()).sort((a, b) => sm[b] - sm[a] || a - b);
    const top = sm[order[0]] || 0;
    const mine: Disc[] = [];
    for (const i of order) {
      if (sm[i] < top * 0.45) break;
      const x = (i % bw) + ox, y = Math.floor(i / bw) + oy;
      if ([...discs, ...mine].some((d) => Math.hypot(d.x - x, d.y - y) < r * 0.75)) continue;
      if (darkFrac(x, y) < 0.6) continue;
      mine.push({ x, y });
      if (mine.length > 12) break;
    }
    discs.push(...mine);
  }
  return { r, discs };
}

export interface Label {
  box: Box;
  x: number;
  y: number;
}

/** A hole's number is drawn this many radii straight above it; the latest shot's sits on its disc. */
export const LABEL_ABOVE = 1.8;

/** The label that belongs to each disc, or null. */
export function labelFor(d: Disc, r: number, labels: Label[], where: 'above' | 'on'): Label | null {
  const near = (x: number, y: number) =>
    labels
      .map((l) => ({ l, d: Math.hypot(l.x - x, l.y - y) }))
      .filter((o) => o.d < r * 0.6)
      .sort((a, b) => a.d - b.d)[0]?.l ?? null;
  return where === 'above' ? near(d.x, d.y - LABEL_ABOVE * r) : near(d.x, d.y);
}

/**
 * Hole numbers: white digits with a black outline, about a radius tall. Digits side by side are one
 * number ("10").
 */
export function findLabels(im: Img, r: number, region: Box, panel: Box): Label[] {
  const m = mask(im, isLabel, region);
  const W = im.width;
  const digits = components(m, 12).filter((c) => {
    const w = c.x1 - c.x0, h = c.y1 - c.y0;
    if (h < r * 0.6 || h > r * 1.6 || w > r * 1.3) return false;
    if (overlaps(panel, c)) return false;
    // Outlined: most pixels just outside the digit are near black.
    let n = 0, d = 0;
    const set = new Set(c.pixels);
    const lum = (q: number) => Math.max(im.data[q * 4], im.data[q * 4 + 1], im.data[q * 4 + 2]);
    for (const p of c.pixels)
      for (const s of [-1, 1, -W, W]) {
        if (set.has(p + s)) continue;
        n++;
        if (Math.min(lum(p + s), lum(p + 2 * s), lum(p + 3 * s), lum(p + 4 * s)) < 100) d++;
      }
    return n > 0 && d / n > 0.25;
  });
  digits.sort((a, b) => a.x0 - b.x0);
  const groups: Comp[][] = [];
  for (const c of digits) {
    const g = groups.find((g) => {
      const l = g[g.length - 1];
      return c.x0 - l.x1 < r * 0.35 && c.x0 >= l.x0 && Math.abs((c.y0 + c.y1) / 2 - (l.y0 + l.y1) / 2) < r * 0.3;
    });
    if (g) g.push(c);
    else groups.push([c]);
  }
  return groups.map((g) => {
    const box = { x0: Math.min(...g.map((c) => c.x0)), y0: Math.min(...g.map((c) => c.y0)), x1: Math.max(...g.map((c) => c.x1)), y1: Math.max(...g.map((c) => c.y1)) };
    return { box, x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 };
  });
}

export { inside };
