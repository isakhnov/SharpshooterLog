import { mean, toSec } from './stats.js';
import type { Hole, ShotMarkerPanel, StringInput } from './types.js';

/** What the screenshot reader returns for one ShotMarker screenshot (values copied, never estimated). */
export interface ScreenRead {
  name?: string | null;
  time?: string | null;
  score?: string | null;
  shot_scores?: (string | null)[];
  x_moa?: number | null;
  y_moa?: number | null;
  size_moa?: number | null;
  width_moa?: number | null;
  height_moa?: number | null;
  mr_moa?: number | null;
  xsd_moa?: number | null;
  ysd_moa?: number | null;
  rsd_moa?: number | null;
  p90_moa?: number | null;
  v_fps?: number | null;
  sd_fps?: number | null;
  es_fps?: number | null;
  handwritten?: string | null;
  group_no?: number | string | null;
  dial_up?: number | string | null;
  dial_wind?: number | string | null;
  /** Pixel centres of the numbered holes. */
  holes?: { n: number; px: number; py: number }[];
}

export const panelOf = (o: ScreenRead): ShotMarkerPanel => ({
  x: o.x_moa,
  y: o.y_moa,
  size: o.size_moa,
  w: o.width_moa,
  h: o.height_moa,
  mr: o.mr_moa,
  xsd: o.xsd_moa,
  ysd: o.ysd_moa,
  rsd: o.rsd_moa,
  p90: o.p90_moa,
  vt: o.v_fps,
  sdt: o.sd_fps,
  est: o.es_fps,
});

const finiteOrNull = (v: unknown): number | null =>
  v != null && v !== '' && Number.isFinite(+v) ? +v : null;

/** A string from the reader's panel values, before holes are placed. */
export function stringFromRead(o: ScreenRead, id: string): StringInput {
  return {
    id,
    name: String(o.name || ''),
    t: toSec(o.time),
    score: String(o.score || ''),
    hand: String(o.handwritten || ''),
    gno: finiteOrNull(o.group_no),
    rE: finiteOrNull(o.dial_up),
    rW: finiteOrNull(o.dial_wind),
    note: '',
    tech: false,
    panel: panelOf(o),
    holes: [],
  };
}

/**
 * Place holes in MOA from their pixel centres, scaled so the spread matches the panel's width and
 * height and centred on the panel's group centre.
 */
export function stringFromScreen(o: ScreenRead, id: string): StringInput {
  const hs = (o.holes || []).slice().sort((a, b) => a.n - b.n);
  if (hs.length < 2) throw new Error('fewer than 2 holes found');
  const ys = hs.map((h) => h.py);
  const xs = hs.map((h) => h.px);
  const ky = (o.height_moa || 0) / (Math.max(...ys) - Math.min(...ys) || 1);
  const kx = (o.width_moa || 0) / (Math.max(...xs) - Math.min(...xs) || 1);
  const s = stringFromRead(o, id);
  s.holes = hs.map(
    (h, i): Hole => ({
      n: h.n || i + 1,
      x: (+(o.x_moa ?? 0) || 0) + (h.px - mean(xs)) * kx,
      y: (+(o.y_moa ?? 0) || 0) - (h.py - mean(ys)) * ky,
      score: String(o.shot_scores?.[i] ?? ''),
    }),
  );
  return s;
}

/** Group number from "#4" in the handwriting or name, or a trailing small number in the name. */
export function parseIdx(s: Pick<StringInput, 'hand' | 'name'>): number | null {
  const m = (s.hand || '').match(/#\s*(\d{1,3})/) || (s.name || '').match(/#\s*(\d{1,3})/);
  if (m) return +m[1];
  // The look-behind keeps "Mpa H 147" from reading as 47.
  const n = (s.name || '').match(/(?<![\d.])(\d{1,2})\s*$/);
  return n && +n[1] <= 50 ? +n[1] : null;
}

/** The label as read from the screenshot, such as "#6". */
export function readMark(s: StringInput): string {
  if (s.gno != null) return '#' + s.gno;
  const i = parseIdx(s);
  return i != null ? '#' + i : '';
}

/** Label shown for a group: typed label first, else what the screenshot says. */
export function groupLabel(s: StringInput): string {
  const l = s.overrides?.label;
  return l != null && l !== '' ? String(l) : readMark(s);
}

/** Group number used for matching: typed label's number, typed number, written number, parsed number. */
export function groupIndex(s: StringInput): number | null {
  const o = s.overrides || {};
  if (o.label != null && o.label !== '') {
    const m = String(o.label).match(/\d+/);
    return m ? +m[0] : null;
  }
  if (o.idx != null) return +o.idx;
  return s.gno != null ? +s.gno : parseIdx(s);
}

const frac = (w: string | undefined, a: string | undefined, b: string | undefined) =>
  (+(w ?? 0) || 0) + (a ? +a / +(b as string) : 0);

/**
 * Read an elevation dial and a wind hold from handwriting: "12 3/4 x 1/2 L" → 12.75 up, 0.5 L (−0.5).
 * "@13.5" also reads as elevation.
 */
export function parseDial(hand: string | null | undefined): { e: number | null; w: number | null } {
  const h = String(hand || '');
  const o: { e: number | null; w: number | null } = { e: null, w: null };
  const wm =
    h.match(/(?:^|[\s,;x])(?:(\d{1,2})\s+)?(\d)\/(\d{1,2})\s*([LR])\b/i) ||
    h.match(/(?:^|[\s,;x])(\d{1,2}(?:\.\d+)?)()()\s*([LR])\b/i);
  if (wm) o.w = frac(wm[1], wm[2], wm[3]) * (/l/i.test(wm[4]) ? -1 : 1);
  const em =
    h.match(/(?:^|[\s,;@])@?(\d{1,2})\s+(\d)\/(\d{1,2})(?!\d)(?!\s*[LR]\b)/i) ||
    h.match(/@\s*(\d{1,2}(?:\.\d+)?)()()(?![\d/])/);
  if (em) o.e = frac(em[1], em[2], em[3]);
  return o;
}
